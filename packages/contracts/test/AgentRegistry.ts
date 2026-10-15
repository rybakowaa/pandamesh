import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";
import { encodeAbiParameters, keccak256, sha256, toBytes } from "viem";

const { viem, networkHelpers } = await network.create();

const CAPABILITY = "solidity.security-audit";
const CAPABILITY_HASH = keccak256(toBytes(CAPABILITY));
const PROFILE_HASH = sha256(toBytes("security-agent-profile:v1"));
const JOB_ID = sha256(toBytes("registry-job:1"));
const VERDICT_HASH = sha256(toBytes("registry-verdict:held"));
const PRICE = 8_000_000n;

type AgentRecord = { owner: `0x${string}`; payoutWallet: `0x${string}`; profileURI: string; profileHash: `0x${string}`; active: boolean; registeredAt: bigint; updatedAt: bigint };
type CapabilityRecord = { name: string; price: bigint; enabled: boolean };
type SettlementTerms = readonly [`0x${string}`, `0x${string}`, bigint, boolean, boolean];
type ReputationSummary = { totalJobs: bigint; approvedJobs: bigint; heldJobs: bigint; refundedJobs: bigint; timedOutJobs: bigint; scoreTotal: bigint; totalEarned: bigint };

async function deployFixture() {
  const [owner, agentOwner, newWallet, recorder, outsider] = await viem.getWalletClients();
  const registry = await viem.deployContract("AgentRegistry", [owner.account.address]);
  await registry.write.registerAgent(
    ["ipfs://security-agent", PROFILE_HASH, [CAPABILITY], [PRICE]],
    { account: agentOwner.account },
  );
  return { owner, agentOwner, newWallet, recorder, outsider, registry };
}

describe("AgentRegistry", () => {
  it("registers a portable identity with one exact capability price", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    const agent = await context.registry.read.getAgent([1n]) as AgentRecord;
    const capability = await context.registry.read.getCapability([1n, CAPABILITY_HASH]) as CapabilityRecord;
    const terms = await context.registry.read.getSettlementTerms([1n, CAPABILITY_HASH]) as SettlementTerms;

    assert.equal(agent.owner.toLowerCase(), context.agentOwner.account.address.toLowerCase());
    assert.equal(agent.payoutWallet.toLowerCase(), context.agentOwner.account.address.toLowerCase());
    assert.equal(agent.profileHash, PROFILE_HASH);
    assert.equal(capability.name, CAPABILITY);
    assert.equal(capability.price, PRICE);
    assert.equal(capability.enabled, true);
    assert.equal(terms[2], PRICE);
    assert.equal(terms[3], true);
    assert.equal(terms[4], true);
  });

  it("allows only the identity owner to change profile, status, or price", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await viem.assertions.revertWithCustomError(
      context.registry.write.setCapability([1n, CAPABILITY, 9_000_000n, true], { account: context.outsider.account }),
      context.registry,
      "UnauthorizedAgentOwner",
    );

    await context.registry.write.setCapability([1n, CAPABILITY, 9_000_000n, true], { account: context.agentOwner.account });
    await context.registry.write.setAgentActive([1n, false], { account: context.agentOwner.account });
    const terms = await context.registry.read.getSettlementTerms([1n, CAPABILITY_HASH]) as SettlementTerms;
    assert.equal(terms[2], 9_000_000n);
    assert.equal(terms[3], false);
  });

  it("rotates payout custody only with a signature from the new wallet", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    const chainId = await context.newWallet.getChainId();
    const deadline = BigInt(await networkHelpers.time.latest()) + 3_600n;
    const signature = await context.newWallet.signTypedData({
      account: context.newWallet.account,
      domain: {
        name: "PandaMesh Agent Registry",
        version: "1",
        chainId,
        verifyingContract: context.registry.address,
      },
      types: {
        SetPayoutWallet: [
          { name: "agentId", type: "uint256" },
          { name: "payoutWallet", type: "address" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      },
      primaryType: "SetPayoutWallet",
      message: {
        agentId: 1n,
        payoutWallet: context.newWallet.account.address,
        nonce: 0n,
        deadline,
      },
    });

    await context.registry.write.setPayoutWallet(
      [1n, context.newWallet.account.address, deadline, signature],
      { account: context.agentOwner.account },
    );
    const agent = await context.registry.read.getAgent([1n]) as AgentRecord;
    assert.equal(agent.payoutWallet.toLowerCase(), context.newWallet.account.address.toLowerCase());
  });

  it("supports gas-sponsored registration while the agent proves wallet control", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    const profileUri = "ipfs://gas-sponsored-agent";
    const profileHash = sha256(toBytes("gas-sponsored-profile"));
    const deadline = BigInt(await networkHelpers.time.latest()) + 3_600n;
    const chainId = await context.outsider.getChainId();
    const capabilitiesHash = keccak256(encodeAbiParameters(
      [{ type: "string[]" }, { type: "uint256[]" }],
      [["legal.compliance-review"], [7_000_000n]],
    ));
    const signature = await context.outsider.signTypedData({
      account: context.outsider.account,
      domain: { name: "PandaMesh Agent Registry", version: "1", chainId, verifyingContract: context.registry.address },
      types: { RegisterAgent: [
        { name: "agentOwner", type: "address" },
        { name: "profileURIHash", type: "bytes32" },
        { name: "profileHash", type: "bytes32" },
        { name: "capabilitiesHash", type: "bytes32" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ] },
      primaryType: "RegisterAgent",
      message: { agentOwner: context.outsider.account.address, profileURIHash: keccak256(toBytes(profileUri)), profileHash, capabilitiesHash, nonce: 0n, deadline },
    });

    await context.registry.write.registerAgentFor(
      [context.outsider.account.address, profileUri, profileHash, ["legal.compliance-review"], [7_000_000n], deadline, signature],
      { account: context.owner.account },
    );
    const agent = await context.registry.read.getAgent([2n]) as AgentRecord;
    assert.equal(agent.owner.toLowerCase(), context.outsider.account.address.toLowerCase());
    assert.equal(agent.payoutWallet.toLowerCase(), context.outsider.account.address.toLowerCase());
  });

  it("accepts reputation only from an authorized recorder and replaces held with a final outcome", async () => {
    const context = await networkHelpers.loadFixture(deployFixture);
    await viem.assertions.revertWithCustomError(
      context.registry.write.recordOutcome([1n, CAPABILITY_HASH, JOB_ID, 2, 35, PRICE, VERDICT_HASH], { account: context.outsider.account }),
      context.registry,
      "UnauthorizedOutcomeRecorder",
    );

    await context.registry.write.setOutcomeRecorder([context.recorder.account.address, true], { account: context.owner.account });
    await context.registry.write.recordOutcome(
      [1n, CAPABILITY_HASH, JOB_ID, 2, 35, PRICE, VERDICT_HASH],
      { account: context.recorder.account },
    );
    await context.registry.write.recordOutcome(
      [1n, CAPABILITY_HASH, JOB_ID, 1, 91, PRICE, sha256(toBytes("registry-verdict:approved"))],
      { account: context.recorder.account },
    );

    const summary = await context.registry.read.getReputation([1n, CAPABILITY_HASH]) as ReputationSummary;
    assert.equal(summary.totalJobs, 1n);
    assert.equal(summary.approvedJobs, 1n);
    assert.equal(summary.heldJobs, 0n);
    assert.equal(summary.scoreTotal, 91n);
    assert.equal(summary.totalEarned, PRICE);
  });
});
