// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

/// @title AgentRegistry
/// @notice On-chain source of truth for PandaMesh agent identity, payout wallet,
///         profile commitments, capability prices, and verified job outcomes.
/// @dev Rich profile documents remain off-chain behind profileURI. Search is
///      performed by an event indexer; settlement-critical fields stay on-chain.
contract AgentRegistry is Ownable, EIP712 {
    enum Outcome {
        None,
        Approved,
        Held,
        Refunded,
        TimedOut
    }

    struct AgentRecord {
        address owner;
        address payoutWallet;
        string profileURI;
        bytes32 profileHash;
        bool active;
        uint64 registeredAt;
        uint64 updatedAt;
    }

    struct CapabilityRecord {
        string name;
        uint256 price;
        bool enabled;
    }

    struct ReputationSummary {
        uint64 totalJobs;
        uint64 approvedJobs;
        uint64 heldJobs;
        uint64 refundedJobs;
        uint64 timedOutJobs;
        uint64 scoreTotal;
        uint256 totalEarned;
    }

    struct JobOutcome {
        uint256 agentId;
        bytes32 capabilityHash;
        Outcome outcome;
        uint8 validatorScore;
        uint256 amount;
        bytes32 verdictHash;
    }

    bytes32 private constant PAYOUT_WALLET_TYPEHASH = keccak256(
        "SetPayoutWallet(uint256 agentId,address payoutWallet,uint256 nonce,uint256 deadline)"
    );
    bytes32 private constant REGISTER_AGENT_TYPEHASH = keccak256(
        "RegisterAgent(address agentOwner,bytes32 profileURIHash,bytes32 profileHash,bytes32 capabilitiesHash,uint256 nonce,uint256 deadline)"
    );

    uint256 public nextAgentId = 1;
    mapping(uint256 agentId => AgentRecord record) private agents;
    mapping(uint256 agentId => bytes32[] hashes) private capabilityHashes;
    mapping(uint256 agentId => mapping(bytes32 capabilityHash => CapabilityRecord capability)) private capabilities;
    mapping(uint256 agentId => uint256 nonce) public payoutWalletNonces;
    mapping(address agentOwner => uint256 nonce) public registrationNonces;
    mapping(address recorder => bool authorized) public outcomeRecorders;
    mapping(uint256 agentId => mapping(bytes32 capabilityHash => ReputationSummary summary)) private reputation;
    mapping(bytes32 jobId => JobOutcome outcome) private outcomes;

    error ZeroAddress();
    error EmptyHash();
    error EmptyURI();
    error InvalidCapability();
    error InvalidArrayLengths();
    error InvalidPrice();
    error InvalidScore();
    error InvalidOutcome();
    error AgentNotFound(uint256 agentId);
    error UnauthorizedAgentOwner(address caller);
    error UnauthorizedOutcomeRecorder(address caller);
    error SignatureExpired(uint256 deadline);
    error InvalidWalletSignature();
    error JobAgentMismatch(bytes32 jobId, uint256 expectedAgentId, uint256 suppliedAgentId);
    error JobCapabilityMismatch(bytes32 jobId, bytes32 expectedCapabilityHash, bytes32 suppliedCapabilityHash);
    error InvalidOutcomeTransition(Outcome previousOutcome, Outcome nextOutcome);

    event AgentRegistered(
        uint256 indexed agentId,
        address indexed owner,
        address indexed payoutWallet,
        string profileURI,
        bytes32 profileHash
    );
    event AgentProfileUpdated(uint256 indexed agentId, string profileURI, bytes32 profileHash);
    event AgentStatusUpdated(uint256 indexed agentId, bool active);
    event AgentPayoutWalletUpdated(uint256 indexed agentId, address indexed previousWallet, address indexed newWallet);
    event CapabilitySet(
        uint256 indexed agentId,
        bytes32 indexed capabilityHash,
        string capability,
        uint256 price,
        bool enabled
    );
    event OutcomeRecorderUpdated(address indexed recorder, bool authorized);
    event ReputationOutcomeRecorded(
        uint256 indexed agentId,
        bytes32 indexed capabilityHash,
        bytes32 indexed jobId,
        Outcome outcome,
        uint8 validatorScore,
        uint256 amount,
        bytes32 verdictHash
    );

    constructor(address initialOwner)
        Ownable(initialOwner)
        EIP712("PandaMesh Agent Registry", "1")
    {
        if (initialOwner == address(0)) revert ZeroAddress();
    }

    modifier onlyAgentOwner(uint256 agentId) {
        AgentRecord storage agent = _getAgent(agentId);
        if (agent.owner != msg.sender) revert UnauthorizedAgentOwner(msg.sender);
        _;
    }

    function registerAgent(
        string calldata profileURI,
        bytes32 profileHash,
        string[] calldata capabilityNames,
        uint256[] calldata prices
    ) external returns (uint256 agentId) {
        return _registerAgent(msg.sender, profileURI, profileHash, capabilityNames, prices);
    }

    /// @notice Lets a marketplace sponsor registration gas while the synthetic or
    ///         remote agent proves control of its identity and payout wallet.
    function registerAgentFor(
        address agentOwner,
        string calldata profileURI,
        bytes32 profileHash,
        string[] calldata capabilityNames,
        uint256[] calldata prices,
        uint256 deadline,
        bytes calldata signature
    ) external returns (uint256 agentId) {
        if (agentOwner == address(0)) revert ZeroAddress();
        if (block.timestamp > deadline) revert SignatureExpired(deadline);
        uint256 nonce = registrationNonces[agentOwner]++;
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(
            REGISTER_AGENT_TYPEHASH,
            agentOwner,
            keccak256(bytes(profileURI)),
            profileHash,
            keccak256(abi.encode(capabilityNames, prices)),
            nonce,
            deadline
        )));
        if (!SignatureChecker.isValidSignatureNow(agentOwner, digest, signature)) {
            revert InvalidWalletSignature();
        }
        return _registerAgent(agentOwner, profileURI, profileHash, capabilityNames, prices);
    }

    function _registerAgent(
        address agentOwner,
        string calldata profileURI,
        bytes32 profileHash,
        string[] calldata capabilityNames,
        uint256[] calldata prices
    ) private returns (uint256 agentId) {
        if (bytes(profileURI).length == 0) revert EmptyURI();
        if (profileHash == bytes32(0)) revert EmptyHash();
        if (capabilityNames.length == 0 || capabilityNames.length != prices.length) {
            revert InvalidArrayLengths();
        }

        agentId = nextAgentId++;
        uint64 timestamp = uint64(block.timestamp);
        agents[agentId] = AgentRecord({
            owner: agentOwner,
            payoutWallet: agentOwner,
            profileURI: profileURI,
            profileHash: profileHash,
            active: true,
            registeredAt: timestamp,
            updatedAt: timestamp
        });

        emit AgentRegistered(agentId, agentOwner, agentOwner, profileURI, profileHash);
        for (uint256 index = 0; index < capabilityNames.length; index++) {
            _setCapability(agentId, capabilityNames[index], prices[index], true);
        }
    }

    function updateProfile(
        uint256 agentId,
        string calldata profileURI,
        bytes32 profileHash
    ) external onlyAgentOwner(agentId) {
        if (bytes(profileURI).length == 0) revert EmptyURI();
        if (profileHash == bytes32(0)) revert EmptyHash();
        AgentRecord storage agent = agents[agentId];
        agent.profileURI = profileURI;
        agent.profileHash = profileHash;
        agent.updatedAt = uint64(block.timestamp);
        emit AgentProfileUpdated(agentId, profileURI, profileHash);
    }

    function setAgentActive(uint256 agentId, bool active) external onlyAgentOwner(agentId) {
        AgentRecord storage agent = agents[agentId];
        agent.active = active;
        agent.updatedAt = uint64(block.timestamp);
        emit AgentStatusUpdated(agentId, active);
    }

    function setCapability(
        uint256 agentId,
        string calldata capability,
        uint256 price,
        bool enabled
    ) external onlyAgentOwner(agentId) {
        _setCapability(agentId, capability, price, enabled);
        agents[agentId].updatedAt = uint64(block.timestamp);
    }

    /// @notice Rotates payout custody only after the new wallet proves control.
    function setPayoutWallet(
        uint256 agentId,
        address newWallet,
        uint256 deadline,
        bytes calldata signature
    ) external onlyAgentOwner(agentId) {
        if (newWallet == address(0)) revert ZeroAddress();
        if (block.timestamp > deadline) revert SignatureExpired(deadline);
        uint256 nonce = payoutWalletNonces[agentId]++;
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(
            PAYOUT_WALLET_TYPEHASH,
            agentId,
            newWallet,
            nonce,
            deadline
        )));
        if (!SignatureChecker.isValidSignatureNow(newWallet, digest, signature)) {
            revert InvalidWalletSignature();
        }

        AgentRecord storage agent = agents[agentId];
        address previousWallet = agent.payoutWallet;
        agent.payoutWallet = newWallet;
        agent.updatedAt = uint64(block.timestamp);
        emit AgentPayoutWalletUpdated(agentId, previousWallet, newWallet);
    }

    function setOutcomeRecorder(address recorder, bool authorized) external onlyOwner {
        if (recorder == address(0)) revert ZeroAddress();
        outcomeRecorders[recorder] = authorized;
        emit OutcomeRecorderUpdated(recorder, authorized);
    }

    function recordOutcome(
        uint256 agentId,
        bytes32 capabilityHash,
        bytes32 jobId,
        uint8 outcomeValue,
        uint8 validatorScore,
        uint256 amount,
        bytes32 verdictHash
    ) external {
        if (!outcomeRecorders[msg.sender]) revert UnauthorizedOutcomeRecorder(msg.sender);
        _getAgent(agentId);
        if (!capabilities[agentId][capabilityHash].enabled) revert InvalidCapability();
        if (jobId == bytes32(0) || verdictHash == bytes32(0)) revert EmptyHash();
        if (validatorScore > 100) revert InvalidScore();
        if (outcomeValue == 0 || outcomeValue > uint8(Outcome.TimedOut)) revert InvalidOutcome();

        Outcome nextOutcome = Outcome(outcomeValue);
        JobOutcome storage previous = outcomes[jobId];
        ReputationSummary storage summary = reputation[agentId][capabilityHash];
        if (previous.outcome == Outcome.None) {
            summary.totalJobs++;
            summary.scoreTotal += validatorScore;
        } else {
            if (previous.agentId != agentId) {
                revert JobAgentMismatch(jobId, previous.agentId, agentId);
            }
            if (previous.capabilityHash != capabilityHash) {
                revert JobCapabilityMismatch(jobId, previous.capabilityHash, capabilityHash);
            }
            if (!_validTransition(previous.outcome, nextOutcome)) {
                revert InvalidOutcomeTransition(previous.outcome, nextOutcome);
            }
            _removeOutcome(summary, previous.outcome, previous.amount);
            summary.scoreTotal = summary.scoreTotal - previous.validatorScore + validatorScore;
        }

        _addOutcome(summary, nextOutcome, amount);
        outcomes[jobId] = JobOutcome({
            agentId: agentId,
            capabilityHash: capabilityHash,
            outcome: nextOutcome,
            validatorScore: validatorScore,
            amount: amount,
            verdictHash: verdictHash
        });
        emit ReputationOutcomeRecorded(agentId, capabilityHash, jobId, nextOutcome, validatorScore, amount, verdictHash);
    }

    function getAgent(uint256 agentId) external view returns (AgentRecord memory) {
        return _getAgent(agentId);
    }

    function getCapabilities(uint256 agentId) external view returns (bytes32[] memory) {
        _getAgent(agentId);
        return capabilityHashes[agentId];
    }

    function getCapability(
        uint256 agentId,
        bytes32 capabilityHash
    ) external view returns (CapabilityRecord memory) {
        _getAgent(agentId);
        return capabilities[agentId][capabilityHash];
    }

    function getSettlementTerms(
        uint256 agentId,
        bytes32 capabilityHash
    ) external view returns (
        address payoutWallet,
        bytes32 profileHash,
        uint256 price,
        bool active,
        bool capabilityEnabled
    ) {
        AgentRecord storage agent = agents[agentId];
        if (agent.owner == address(0)) revert AgentNotFound(agentId);
        CapabilityRecord storage capability = capabilities[agentId][capabilityHash];
        return (agent.payoutWallet, agent.profileHash, capability.price, agent.active, capability.enabled);
    }

    function getReputation(
        uint256 agentId,
        bytes32 capabilityHash
    ) external view returns (ReputationSummary memory) {
        _getAgent(agentId);
        return reputation[agentId][capabilityHash];
    }

    function getJobOutcome(bytes32 jobId) external view returns (JobOutcome memory) {
        return outcomes[jobId];
    }

    function _setCapability(
        uint256 agentId,
        string calldata capability,
        uint256 price,
        bool enabled
    ) private {
        uint256 length = bytes(capability).length;
        if (length == 0 || length > 96) revert InvalidCapability();
        if (price == 0) revert InvalidPrice();
        bytes32 capabilityHash = keccak256(bytes(capability));
        CapabilityRecord storage existing = capabilities[agentId][capabilityHash];
        if (bytes(existing.name).length == 0) capabilityHashes[agentId].push(capabilityHash);
        capabilities[agentId][capabilityHash] = CapabilityRecord({ name: capability, price: price, enabled: enabled });
        emit CapabilitySet(agentId, capabilityHash, capability, price, enabled);
    }

    function _getAgent(uint256 agentId) private view returns (AgentRecord storage agent) {
        agent = agents[agentId];
        if (agent.owner == address(0)) revert AgentNotFound(agentId);
    }

    function _validTransition(Outcome previous, Outcome next) private pure returns (bool) {
        if (previous == next) return true;
        return previous == Outcome.Held && (next == Outcome.Approved || next == Outcome.Refunded);
    }

    function _addOutcome(ReputationSummary storage summary, Outcome outcome, uint256 amount) private {
        if (outcome == Outcome.Approved) {
            summary.approvedJobs++;
            summary.totalEarned += amount;
        } else if (outcome == Outcome.Held) {
            summary.heldJobs++;
        } else if (outcome == Outcome.Refunded) {
            summary.refundedJobs++;
        } else if (outcome == Outcome.TimedOut) {
            summary.timedOutJobs++;
        }
    }

    function _removeOutcome(ReputationSummary storage summary, Outcome outcome, uint256 amount) private {
        if (outcome == Outcome.Approved) {
            summary.approvedJobs--;
            summary.totalEarned -= amount;
        } else if (outcome == Outcome.Held) {
            summary.heldJobs--;
        } else if (outcome == Outcome.Refunded) {
            summary.refundedJobs--;
        } else if (outcome == Outcome.TimedOut) {
            summary.timedOutJobs--;
        }
    }
}
