// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IAgentRegistry} from "./interfaces/IAgentRegistry.sol";

/// @title AgentEscrow
/// @notice Three-transaction escrow for one externally assigned agent job.
/// @dev Normal path:
///      1. payer startJob(): create + registry validation + funding + assignment;
///      2. agent submitResultRoot(), or resolver submitResultRootFor() after off-chain signature verification;
///      3. resolver finalizeJob(): bind verdict/finalization roots + release or hold.
///      The payment-token allowance is a one-time setup transaction and is not repeated per job.
contract AgentEscrow is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // Legacy numeric positions are intentionally retained for indexer compatibility.
    enum JobState {
        None,
        Created,
        Funded,
        Assigned,
        Submitted,
        Approved,
        Held,
        Disputed,
        Released,
        Refunded
    }

    struct Job {
        address payer;
        address agent;
        uint256 agentId;
        uint256 amount;
        bytes32 capabilityHash;
        bytes32 jobCommitment;
        bytes32 submissionRoot;
        bytes32 verdictRoot;
        bytes32 finalizationRoot;
        uint64 deadline;
        JobState state;
        uint8 validatorScore;
    }

    IERC20 public immutable paymentToken;
    IAgentRegistry public immutable agentRegistry;
    address public resolver;
    uint256 public totalLocked;

    mapping(bytes32 jobId => Job job) private jobs;

    error ZeroAddress();
    error ZeroValue();
    error EmptyHash();
    error JobAlreadyExists(bytes32 jobId);
    error JobNotFound(bytes32 jobId);
    error InvalidState(bytes32 jobId, JobState currentState);
    error UnauthorizedPayer(address caller);
    error UnauthorizedAgent(address caller);
    error UnauthorizedResolver(address caller);
    error UnauthorizedDisputant(address caller);
    error InvalidDeadline(uint64 deadline);
    error DeadlinePassed(uint64 deadline);
    error DeadlineNotPassed(uint64 deadline);
    error InsufficientPreapproval(uint256 required, uint256 allowance);
    error UnsupportedFeeOnTransferToken(uint256 expected, uint256 received);
    error AgentInactive(uint256 agentId);
    error CapabilityUnavailable(uint256 agentId, bytes32 capabilityHash);
    error RegistryPriceMismatch(uint256 registeredPrice, uint256 escrowAmount);
    error ProfileHashMismatch(bytes32 registeredHash, bytes32 suppliedHash);
    error InvalidValidatorScore(uint8 score);

    event ResolverUpdated(address indexed previousResolver, address indexed newResolver);
    event JobStarted(
        bytes32 indexed jobId,
        address indexed payer,
        uint256 indexed agentId,
        bytes32 jobCommitment
    );
    event SubmissionCommitted(
        bytes32 indexed jobId,
        address indexed agent,
        bytes32 submissionRoot,
        bool relayed
    );
    event JobFinalized(
        bytes32 indexed jobId,
        bool released,
        bytes32 verdictRoot,
        bytes32 finalizationRoot,
        uint8 validatorScore
    );
    event PaymentHeld(bytes32 indexed jobId, bytes32 finalizationRoot);
    event PaymentReleased(
        bytes32 indexed jobId,
        address indexed agent,
        uint256 amount,
        bytes32 submissionRoot,
        bytes32 finalizationRoot
    );
    event DisputeOpened(bytes32 indexed jobId, address indexed openedBy, bytes32 reasonHash);
    event DisputeResolved(bytes32 indexed jobId, bool releaseToAgent, bytes32 resolutionHash);
    event PaymentRefunded(
        bytes32 indexed jobId,
        address indexed payer,
        uint256 amount,
        bytes32 verdictRoot,
        bool timeout
    );
    event ReputationRecordingFailed(bytes32 indexed jobId, uint256 indexed agentId, uint8 outcome, bytes reason);

    constructor(IERC20 token, IAgentRegistry registry, address initialResolver, address initialOwner)
        Ownable(initialOwner)
    {
        if (
            address(token) == address(0) ||
            address(registry) == address(0) ||
            initialResolver == address(0) ||
            initialOwner == address(0)
        ) revert ZeroAddress();

        paymentToken = token;
        agentRegistry = registry;
        resolver = initialResolver;
    }

    modifier onlyResolver() {
        if (msg.sender != resolver) revert UnauthorizedResolver(msg.sender);
        _;
    }

    function setResolver(address newResolver) external onlyOwner {
        if (newResolver == address(0)) revert ZeroAddress();
        address previousResolver = resolver;
        resolver = newResolver;
        emit ResolverUpdated(previousResolver, newResolver);
    }

    /// @notice Atomically creates, validates, funds and assigns a job.
    /// @dev The payer pre-approves the escrow once. Insufficient allowance fails before any job is created.
    function startJob(
        bytes32 jobId,
        uint256 amount,
        uint64 deadline,
        uint256 agentId,
        bytes32 capabilityHash,
        bytes32 agentProfileHash,
        bytes32 jobCommitment
    ) external nonReentrant {
        if (
            jobId == bytes32(0) ||
            capabilityHash == bytes32(0) ||
            agentProfileHash == bytes32(0) ||
            jobCommitment == bytes32(0)
        ) revert EmptyHash();
        if (amount == 0 || agentId == 0) revert ZeroValue();
        if (deadline <= block.timestamp) revert InvalidDeadline(deadline);
        if (jobs[jobId].state != JobState.None) revert JobAlreadyExists(jobId);

        address agent = _validatedAgent(agentId, capabilityHash, agentProfileHash, amount);

        uint256 allowance = paymentToken.allowance(msg.sender, address(this));
        if (allowance < amount) revert InsufficientPreapproval(amount, allowance);

        jobs[jobId] = Job({
            payer: msg.sender,
            agent: agent,
            agentId: agentId,
            amount: amount,
            capabilityHash: capabilityHash,
            jobCommitment: jobCommitment,
            submissionRoot: bytes32(0),
            verdictRoot: bytes32(0),
            finalizationRoot: bytes32(0),
            deadline: deadline,
            state: JobState.Assigned,
            validatorScore: 0
        });
        totalLocked += amount;

        uint256 balanceBefore = paymentToken.balanceOf(address(this));
        paymentToken.safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = paymentToken.balanceOf(address(this)) - balanceBefore;
        if (received != amount) revert UnsupportedFeeOnTransferToken(amount, received);

        emit JobStarted(jobId, msg.sender, agentId, jobCommitment);
    }

    /// @notice Lets the assigned payout wallet submit the result commitment directly.
    function submitResultRoot(bytes32 jobId, bytes32 submissionRoot) external {
        Job storage job = _getJob(jobId);
        if (msg.sender != job.agent) revert UnauthorizedAgent(msg.sender);
        _submitResultRoot(jobId, job, submissionRoot, false);
    }

    /// @notice Lets the resolver pay gas after verifying the agent's EIP-712 signature off-chain.
    /// @dev Signature verification remains off-chain to minimize per-job gas. The relayed flag is auditable.
    function submitResultRootFor(bytes32 jobId, bytes32 submissionRoot) external onlyResolver {
        Job storage job = _getJob(jobId);
        _submitResultRoot(jobId, job, submissionRoot, true);
    }

    function _submitResultRoot(
        bytes32 jobId,
        Job storage job,
        bytes32 submissionRoot,
        bool relayed
    ) private {
        if (submissionRoot == bytes32(0)) revert EmptyHash();
        _requireState(jobId, job, JobState.Assigned);
        if (block.timestamp > job.deadline) revert DeadlinePassed(job.deadline);
        job.submissionRoot = submissionRoot;
        job.state = JobState.Submitted;
        emit SubmissionCommitted(jobId, job.agent, submissionRoot, relayed);
    }

    /// @notice Atomically binds Trust commitments and releases or holds payment.
    function finalizeJob(
        bytes32 jobId,
        bytes32 verdictRoot,
        bytes32 finalizationRoot,
        uint8 validatorScore,
        bool releaseToAgent
    ) external onlyResolver nonReentrant {
        if (verdictRoot == bytes32(0) || finalizationRoot == bytes32(0)) revert EmptyHash();
        if (validatorScore > 100) revert InvalidValidatorScore(validatorScore);

        Job storage job = _getJob(jobId);
        _requireState(jobId, job, JobState.Submitted);
        job.verdictRoot = verdictRoot;
        job.finalizationRoot = finalizationRoot;
        job.validatorScore = validatorScore;

        if (releaseToAgent) {
            _release(jobId, job);
        } else {
            job.state = JobState.Held;
            emit JobFinalized(jobId, false, verdictRoot, finalizationRoot, validatorScore);
            emit PaymentHeld(jobId, finalizationRoot);
            _recordOutcome(jobId, job, 2);
        }
    }

    function openDispute(bytes32 jobId, bytes32 reasonHash) external {
        if (reasonHash == bytes32(0)) revert EmptyHash();
        Job storage job = _getJob(jobId);
        if (msg.sender != job.payer && msg.sender != job.agent) revert UnauthorizedDisputant(msg.sender);
        if (job.state != JobState.Submitted && job.state != JobState.Held) {
            revert InvalidState(jobId, job.state);
        }
        job.state = JobState.Disputed;
        emit DisputeOpened(jobId, msg.sender, reasonHash);
    }

    /// @notice Resolves a dispute and transfers funds in the same exceptional-path transaction.
    function resolveDispute(
        bytes32 jobId,
        bool releaseToAgent,
        bytes32 resolutionHash,
        uint8 validatorScore
    ) external onlyResolver nonReentrant {
        if (resolutionHash == bytes32(0)) revert EmptyHash();
        if (validatorScore > 100) revert InvalidValidatorScore(validatorScore);
        Job storage job = _getJob(jobId);
        _requireState(jobId, job, JobState.Disputed);
        job.verdictRoot = resolutionHash;
        job.finalizationRoot = resolutionHash;
        job.validatorScore = validatorScore;
        emit DisputeResolved(jobId, releaseToAgent, resolutionHash);
        if (releaseToAgent) _release(jobId, job);
        else _refund(jobId, job, false);
    }

    function refundPayment(bytes32 jobId) external onlyResolver nonReentrant {
        Job storage job = _getJob(jobId);
        _requireState(jobId, job, JobState.Held);
        _refund(jobId, job, false);
    }

    function claimTimeoutRefund(bytes32 jobId) external nonReentrant {
        Job storage job = _getJob(jobId);
        if (msg.sender != job.payer) revert UnauthorizedPayer(msg.sender);
        if (block.timestamp <= job.deadline) revert DeadlineNotPassed(job.deadline);
        _requireState(jobId, job, JobState.Assigned);
        _refund(jobId, job, true);
    }

    function getJob(bytes32 jobId) external view returns (Job memory) {
        return _getJob(jobId);
    }

    function getJobState(bytes32 jobId) external view returns (JobState) {
        return jobs[jobId].state;
    }

    function _release(bytes32 jobId, Job storage job) private {
        job.state = JobState.Released;
        totalLocked -= job.amount;
        paymentToken.safeTransfer(job.agent, job.amount);
        emit JobFinalized(jobId, true, job.verdictRoot, job.finalizationRoot, job.validatorScore);
        emit PaymentReleased(jobId, job.agent, job.amount, job.submissionRoot, job.finalizationRoot);
        _recordOutcome(jobId, job, 1);
    }

    function _refund(bytes32 jobId, Job storage job, bool timeout) private {
        if (timeout && job.verdictRoot == bytes32(0)) {
            job.verdictRoot = keccak256(abi.encodePacked("PANDAMESH_TIMEOUT", jobId));
            job.finalizationRoot = job.verdictRoot;
        }
        job.state = JobState.Refunded;
        totalLocked -= job.amount;
        paymentToken.safeTransfer(job.payer, job.amount);
        emit PaymentRefunded(jobId, job.payer, job.amount, job.verdictRoot, timeout);
        _recordOutcome(jobId, job, timeout ? 4 : 3);
    }

    function _recordOutcome(bytes32 jobId, Job storage job, uint8 outcome) private {
        try agentRegistry.recordOutcome(
            job.agentId,
            job.capabilityHash,
            jobId,
            outcome,
            job.validatorScore,
            job.amount,
            job.verdictRoot
        ) {} catch (bytes memory reason) {
            emit ReputationRecordingFailed(jobId, job.agentId, outcome, reason);
        }
    }

    function _validatedAgent(
        uint256 agentId,
        bytes32 capabilityHash,
        bytes32 agentProfileHash,
        uint256 amount
    ) private view returns (address agent) {
        bytes32 registeredProfileHash;
        uint256 registeredPrice;
        bool active;
        bool capabilityEnabled;
        (agent, registeredProfileHash, registeredPrice, active, capabilityEnabled) =
            agentRegistry.getSettlementTerms(agentId, capabilityHash);
        if (!active) revert AgentInactive(agentId);
        if (!capabilityEnabled) revert CapabilityUnavailable(agentId, capabilityHash);
        if (registeredPrice != amount) revert RegistryPriceMismatch(registeredPrice, amount);
        if (registeredProfileHash != agentProfileHash) {
            revert ProfileHashMismatch(registeredProfileHash, agentProfileHash);
        }
        if (agent == address(0)) revert ZeroAddress();
    }

    function _getJob(bytes32 jobId) private view returns (Job storage job) {
        job = jobs[jobId];
        if (job.state == JobState.None) revert JobNotFound(jobId);
    }

    function _requireState(bytes32 jobId, Job storage job, JobState expected) private view {
        if (job.state != expected) revert InvalidState(jobId, job.state);
    }
}
