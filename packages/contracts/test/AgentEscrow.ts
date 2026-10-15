import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";
import { keccak256, sha256, toBytes, zeroHash } from "viem";

const { viem, networkHelpers } = await network.create();

const UNIT = 10n ** 6n;
const PAYOUT = 125n * UNIT;
const JOB_ID = sha256(toBytes("pandamesh:job:alpha"));
const SECOND_JOB_ID = sha256(toBytes("pandamesh:job:beta"));
const PROFILE_HASH = sha256(toBytes("agent-profile:researcher:v3"));
const JOB_COMMITMENT = keccak256(toBytes("job-commitment:v2"));
const SUBMISSION_ROOT = keccak256(toBytes("submission-root:v2"));
const VERDICT_ROOT = keccak256(toBytes("verdict-root:v2"));
const FINALIZATION_ROOT = keccak256(toBytes("finalization-root:v2"));
const HOLD_ROOT = keccak256(toBytes("held-finalization-root:v2"));
const DISPUTE_HASH = sha256(toBytes("dispute:source-not-retrievable"));
const RESOLUTION_HASH = keccak256(toBytes("resolution:third-validator-approved"));
const CAPABILITY = "solidity.security-audit";
const CAPABILITY_HASH = keccak256(toBytes(CAPABILITY));
const AGENT_ID = 1n;

const JobState = {
  Assigned: 3,
  Submitted: 4,
  Held: 6,
  Disputed: 7,
  Released: 8,
  Refunded: 9,
} as const;

async function deployFixture() {
  const [owner, resolver, payer, agent, outsider] = await viem.getWalletClients();
  const deadline = BigInt(await networkHelpers.time.latest()) + 3_600n;
  const token = await viem.deployContract("MockUSDC", [owner.account.address, 1_000_000n * UNIT]);
  const registry = await viem.deployContract("AgentRegistry", [owner.account.address]);
  await registry.write.registerAgent(
    ["ipfs://pandamesh-agent-profile", PROFILE_HASH, [CAPABILITY], [PAYOUT]],
    { account: agent.account },
  );
  const escrow = await viem.deployContract("AgentEscrow", [
    token.address,
    registry.address,
    resolver.account.address,
    owner.account.address,
  ]);
  await registry.write.setOutcomeRecorder([escrow.address, true], { account: owner.account });
  await token.write.mint([payer.account.address, 10n * PAYOUT]);
  await token.write.approve([escrow.address, 10n * PAYOUT], { account: payer.account });
  return { owner, resolver, payer, agent, outsider, token, registry, escrow, deadline };
}

type Fixture = Awaited<ReturnType<typeof deployFixture>>;
type JobView = {
  payer: `0x${string}`;
  agent: `0x${string}`;
  agentId: bigint;
  amount: bigint;
  capabilityHash: `0x${string}`;
  jobCommitment: `0x${string}`;
  submissionRoot: `0x${string}`;
  verdictRoot: `0x${string}`;
  finalizationRoot: `0x${string}`;
  deadline: bigint;
  state: number;
  validatorScore: number;
};
type ReputationSummary = {
  totalJobs: bigint;
  approvedJobs: bigint;
  heldJobs: bigint;
  refundedJobs: bigint;
  timedOutJobs: bigint;
  scoreTotal: bigint;
  totalEarned: bigint;
};

async function readJob(context: Fixture, jobId = JOB_ID) {
  return await context.escrow.read.getJob([jobId]) as JobView;
}

async function startJob(context: Fixture, jobId = JOB_ID) {
  return context.escrow.write.startJob(
    [jobId, PAYOUT, context.deadline, AGENT_ID, CAPABILITY_HASH, PROFILE_HASH, JOB_COMMITMENT],
    { account: context.payer.account },
  );
}

async function submitJob(context: Fixture, jobId = JOB_ID) {
  await startJob(context, jobId);
  return context.escrow.write.submitResultRoot([jobId, SUBMISSION_ROOT], { account: context.agent.account });
}

describe("MockUSDC", () => {
  it("uses USDC-like decimals and restricts minting to its owner", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    assert.equal(await context.token.read.symbol(), "mUSDC");
    assert.equal(await context.token.read.decimals(), 6);
    await viem.assertions.revertWithCustomError(
      context.token.write.mint([context.outsider.account.address, UNIT], { account: context.outsider.account }),
      context.token,
      "OwnableUnauthorizedAccount",
    );
  });
});

describe("AgentEscrow v2", () => {
  it("executes the approved normal path in exactly start, submit and finalize transactions", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    const transactionHashes = [];
    transactionHashes.push(await startJob(context));
    assert.equal((await readJob(context)).state, JobState.Assigned);
    transactionHashes.push(await context.escrow.write.submitResultRoot(
      [JOB_ID, SUBMISSION_ROOT], { account: context.agent.account },
    ));
    assert.equal((await readJob(context)).state, JobState.Submitted);
    transactionHashes.push(await context.escrow.write.finalizeJob(
      [JOB_ID, VERDICT_ROOT, FINALIZATION_ROOT, 94, true], { account: context.resolver.account },
    ));

    assert.equal(transactionHashes.length, 3);
    assert.equal(new Set(transactionHashes).size, 3);
    const job = await readJob(context);
    assert.equal(job.state, JobState.Released);
    assert.equal(job.jobCommitment, JOB_COMMITMENT);
    assert.equal(job.submissionRoot, SUBMISSION_ROOT);
    assert.equal(job.verdictRoot, VERDICT_ROOT);
    assert.equal(job.finalizationRoot, FINALIZATION_ROOT);
    assert.equal(job.validatorScore, 94);
    assert.equal(await context.token.read.balanceOf([context.agent.account.address]), PAYOUT);
    assert.equal(await context.escrow.read.totalLocked(), 0n);
    const reputation = await context.registry.read.getReputation([AGENT_ID, CAPABILITY_HASH]) as ReputationSummary;
    assert.equal(reputation.approvedJobs, 1n);
    assert.equal(reputation.scoreTotal, 94n);
    assert.equal(reputation.totalEarned, PAYOUT);
  });

  it("atomically validates the registry, locks funds and assigns the payout wallet", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await viem.assertions.emitWithArgs(
      startJob(context),
      context.escrow,
      "JobStarted",
      [JOB_ID, context.payer.account.address, AGENT_ID, JOB_COMMITMENT],
    );
    const job = await readJob(context);
    assert.equal(job.state, JobState.Assigned);
    assert.equal(job.agent.toLowerCase(), context.agent.account.address.toLowerCase());
    assert.equal(job.capabilityHash, CAPABILITY_HASH);
    assert.equal(await context.token.read.balanceOf([context.escrow.address]), PAYOUT);
    assert.equal(await context.escrow.read.totalLocked(), PAYOUT);
  });

  it("reuses one token preapproval across multiple jobs", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await startJob(context, JOB_ID);
    await startJob(context, SECOND_JOB_ID);
    assert.equal((await readJob(context, SECOND_JOB_ID)).state, JobState.Assigned);
    assert.equal(await context.token.read.balanceOf([context.escrow.address]), 2n * PAYOUT);
  });

  it("fails before job creation when the one-time allowance is insufficient", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await context.token.write.approve([context.escrow.address, 0n], { account: context.payer.account });
    await viem.assertions.revertWithCustomError(startJob(context), context.escrow, "InsufficientPreapproval");
    await viem.assertions.revertWithCustomError(context.escrow.read.getJob([JOB_ID]), context.escrow, "JobNotFound");
  });

  it("rejects duplicate IDs, empty commitments and expired deadlines", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await startJob(context);
    await viem.assertions.revertWithCustomError(startJob(context), context.escrow, "JobAlreadyExists");
    await viem.assertions.revertWithCustomError(
      context.escrow.write.startJob(
        [SECOND_JOB_ID, PAYOUT, context.deadline, AGENT_ID, CAPABILITY_HASH, PROFILE_HASH, zeroHash],
        { account: context.payer.account },
      ),
      context.escrow,
      "EmptyHash",
    );
    const expired = BigInt(await networkHelpers.time.latest());
    await viem.assertions.revertWithCustomError(
      context.escrow.write.startJob(
        [SECOND_JOB_ID, PAYOUT, expired, AGENT_ID, CAPABILITY_HASH, PROFILE_HASH, JOB_COMMITMENT],
        { account: context.payer.account },
      ),
      context.escrow,
      "InvalidDeadline",
    );
  });

  it("rejects unavailable capabilities and mismatched Registry profiles", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    const wrongCapability = keccak256(toBytes("wrong.capability"));
    await viem.assertions.revertWithCustomError(
      context.escrow.write.startJob(
        [JOB_ID, PAYOUT, context.deadline, AGENT_ID, wrongCapability, PROFILE_HASH, JOB_COMMITMENT],
        { account: context.payer.account },
      ),
      context.escrow,
      "CapabilityUnavailable",
    );
    await viem.assertions.revertWithCustomError(
      context.escrow.write.startJob(
        [JOB_ID, PAYOUT, context.deadline, AGENT_ID, CAPABILITY_HASH, VERDICT_ROOT, JOB_COMMITMENT],
        { account: context.payer.account },
      ),
      context.escrow,
      "ProfileHashMismatch",
    );
  });

  it("allows only the assigned wallet to submit directly", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await startJob(context);
    await viem.assertions.revertWithCustomError(
      context.escrow.write.submitResultRoot([JOB_ID, SUBMISSION_ROOT], { account: context.outsider.account }),
      context.escrow,
      "UnauthorizedAgent",
    );
    await context.escrow.write.submitResultRoot([JOB_ID, SUBMISSION_ROOT], { account: context.agent.account });
    assert.equal((await readJob(context)).submissionRoot, SUBMISSION_ROOT);
  });

  it("allows resolver gas relay and marks it explicitly", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await startJob(context);
    await viem.assertions.emitWithArgs(
      context.escrow.write.submitResultRootFor([JOB_ID, SUBMISSION_ROOT], { account: context.resolver.account }),
      context.escrow,
      "SubmissionCommitted",
      [JOB_ID, context.agent.account.address, SUBMISSION_ROOT, true],
    );
    assert.equal((await readJob(context)).state, JobState.Submitted);
  });

  it("restricts relay and finalization to the resolver", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await startJob(context);
    await viem.assertions.revertWithCustomError(
      context.escrow.write.submitResultRootFor([JOB_ID, SUBMISSION_ROOT], { account: context.outsider.account }),
      context.escrow,
      "UnauthorizedResolver",
    );
    await context.escrow.write.submitResultRoot([JOB_ID, SUBMISSION_ROOT], { account: context.agent.account });
    await viem.assertions.revertWithCustomError(
      context.escrow.write.finalizeJob(
        [JOB_ID, VERDICT_ROOT, FINALIZATION_ROOT, 94, true], { account: context.outsider.account },
      ),
      context.escrow,
      "UnauthorizedResolver",
    );
  });

  it("holds a rejected result in the same finalize transaction and allows refund", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    const payerBefore = await context.token.read.balanceOf([context.payer.account.address]);
    await submitJob(context);
    await context.escrow.write.finalizeJob(
      [JOB_ID, VERDICT_ROOT, HOLD_ROOT, 31, false], { account: context.resolver.account },
    );
    assert.equal((await readJob(context)).state, JobState.Held);
    assert.equal(await context.escrow.read.totalLocked(), PAYOUT);
    await context.escrow.write.refundPayment([JOB_ID], { account: context.resolver.account });
    assert.equal((await readJob(context)).state, JobState.Refunded);
    assert.equal(await context.token.read.balanceOf([context.payer.account.address]), payerBefore);
  });

  it("prevents finalization before submission and double settlement", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await startJob(context);
    await viem.assertions.revertWithCustomError(
      context.escrow.write.finalizeJob(
        [JOB_ID, VERDICT_ROOT, FINALIZATION_ROOT, 94, true], { account: context.resolver.account },
      ),
      context.escrow,
      "InvalidState",
    );
    await context.escrow.write.submitResultRoot([JOB_ID, SUBMISSION_ROOT], { account: context.agent.account });
    await context.escrow.write.finalizeJob(
      [JOB_ID, VERDICT_ROOT, FINALIZATION_ROOT, 94, true], { account: context.resolver.account },
    );
    await viem.assertions.revertWithCustomError(
      context.escrow.write.finalizeJob(
        [JOB_ID, VERDICT_ROOT, FINALIZATION_ROOT, 94, true], { account: context.resolver.account },
      ),
      context.escrow,
      "InvalidState",
    );
  });

  it("resolves a dispute and releases funds atomically", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await submitJob(context);
    await context.escrow.write.openDispute([JOB_ID, DISPUTE_HASH], { account: context.payer.account });
    assert.equal((await readJob(context)).state, JobState.Disputed);
    await context.escrow.write.resolveDispute(
      [JOB_ID, true, RESOLUTION_HASH, 88], { account: context.resolver.account },
    );
    assert.equal((await readJob(context)).state, JobState.Released);
    assert.equal(await context.token.read.balanceOf([context.agent.account.address]), PAYOUT);
  });

  it("resolves a dispute and refunds funds atomically", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    const payerBefore = await context.token.read.balanceOf([context.payer.account.address]);
    await submitJob(context);
    await context.escrow.write.openDispute([JOB_ID, DISPUTE_HASH], { account: context.agent.account });
    await context.escrow.write.resolveDispute(
      [JOB_ID, false, RESOLUTION_HASH, 20], { account: context.resolver.account },
    );
    assert.equal((await readJob(context)).state, JobState.Refunded);
    assert.equal(await context.token.read.balanceOf([context.payer.account.address]), payerBefore);
  });

  it("allows timeout refund only for an unsubmitted job after its deadline", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await startJob(context);
    await viem.assertions.revertWithCustomError(
      context.escrow.write.claimTimeoutRefund([JOB_ID], { account: context.payer.account }),
      context.escrow,
      "DeadlineNotPassed",
    );
    await networkHelpers.time.increaseTo(context.deadline + 1n);
    await context.escrow.write.claimTimeoutRefund([JOB_ID], { account: context.payer.account });
    assert.equal((await readJob(context)).state, JobState.Refunded);
    const reputation = await context.registry.read.getReputation([AGENT_ID, CAPABILITY_HASH]) as ReputationSummary;
    assert.equal(reputation.timedOutJobs, 1n);
  });

  it("does not let timeout erase a submitted commitment", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await submitJob(context);
    await networkHelpers.time.increaseTo(context.deadline + 1n);
    await viem.assertions.revertWithCustomError(
      context.escrow.write.claimTimeoutRefund([JOB_ID], { account: context.payer.account }),
      context.escrow,
      "InvalidState",
    );
  });

  it("rejects invalid scores and empty final roots", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await submitJob(context);
    await viem.assertions.revertWithCustomError(
      context.escrow.write.finalizeJob(
        [JOB_ID, VERDICT_ROOT, FINALIZATION_ROOT, 101, true], { account: context.resolver.account },
      ),
      context.escrow,
      "InvalidValidatorScore",
    );
    await viem.assertions.revertWithCustomError(
      context.escrow.write.finalizeJob(
        [JOB_ID, VERDICT_ROOT, zeroHash, 94, true], { account: context.resolver.account },
      ),
      context.escrow,
      "EmptyHash",
    );
  });

  it("rotates resolver without granting the owner settlement power", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await submitJob(context);
    await viem.assertions.revertWithCustomError(
      context.escrow.write.finalizeJob(
        [JOB_ID, VERDICT_ROOT, FINALIZATION_ROOT, 94, true], { account: context.owner.account },
      ),
      context.escrow,
      "UnauthorizedResolver",
    );
    await context.escrow.write.setResolver([context.outsider.account.address], { account: context.owner.account });
    await context.escrow.write.finalizeJob(
      [JOB_ID, VERDICT_ROOT, FINALIZATION_ROOT, 94, true], { account: context.outsider.account },
    );
    assert.equal((await readJob(context)).state, JobState.Released);
  });
});
