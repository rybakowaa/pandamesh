import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createMemoryDatabase } from "./db.js";
import {
  AgentRegistryIndexer,
  type RegistryChainEvent,
  type RegistryEventSource,
  type RegistryIndexerStatus,
} from "./registry-indexer.js";
import { Repository } from "./repository.js";

describe("Agent Registry indexer", () => {
  it("indexes identities, exact prices and reputation into the searchable marketplace idempotently", async () => {
    const repository = new Repository(await createMemoryDatabase());
    await repository.seedAgents();
    const source = new FixtureRegistrySource();
    const status = fixtureStatus();
    const indexer = new AgentRegistryIndexer(repository, source, 100, 2, status, async () => fixtureProfile());

    await indexer.sync();
    await indexer.sync();
    const marketplace = await indexer.marketplace();
    const indexed = marketplace.agents.find((agent) => agent.registry?.agentId === "1");

    expect(status.ready).toBe(true);
    expect(status.lastIndexedBlock).toBe(101);
    expect(indexed?.name).toBe("Security Sentinel Fixture");
    expect(indexed?.price).toBe(9);
    expect(indexed?.capabilities).toEqual(["solidity.security-audit"]);
    expect(indexed?.walletAddress).toBe("0x2000000000000000000000000000000000000002");
    expect(indexed?.reputation).toBe(0.744);
    expect(indexed?.reputationSummary).toMatchObject({
      totalJobs: 1, approvedJobs: 1, heldJobs: 0, totalEarned: 9,
      reliabilityScore: 0.744, confidence: 0.1813,
    });
    expect(source.eventReads).toBe(1);
  });

  it("fails closed when the previously indexed block is no longer canonical", async () => {
    const repository = new Repository(await createMemoryDatabase());
    const source = new FixtureRegistrySource();
    const status = fixtureStatus();
    const indexer = new AgentRegistryIndexer(repository, source, 100, 2, status, async () => fixtureProfile());
    await indexer.sync();
    source.blockHashes.set(101, hash("replacement-block"));

    await expect(indexer.sync()).rejects.toThrow(/reorg detected/);
    expect(status.ready).toBe(false);
    expect(status.message).toContain("failed closed");
  });
});

class FixtureRegistrySource implements RegistryEventSource {
  readonly chainId = 84532;
  readonly registryAddress = "0x1000000000000000000000000000000000000001";
  readonly blockHashes = new Map([[101, hash("block:101")]]);
  eventReads = 0;

  async verify(): Promise<void> {}
  async getLatestBlock(): Promise<number> { return 103; }
  async getBlockHash(blockNumber: number): Promise<string> { return this.blockHashes.get(blockNumber) ?? hash(`block:${blockNumber}`); }
  async getEvents(): Promise<RegistryChainEvent[]> {
    this.eventReads += 1;
    return [
      { name: "AgentRegistered", agentId: "1", owner: "0x2000000000000000000000000000000000000002", payoutWallet: "0x2000000000000000000000000000000000000002", profileUri: "https://example.test/security.json", profileHash: hash("profile"), blockNumber: 100, logIndex: 0, transactionHash: hash("register") },
      { name: "CapabilitySet", agentId: "1", capabilityHash: hash("capability"), capability: "solidity.security-audit", price: 9, enabled: true, blockNumber: 100, logIndex: 1, transactionHash: hash("capability-tx") },
      { name: "ReputationOutcomeRecorded", agentId: "1", capabilityHash: hash("capability"), jobId: hash("job"), outcome: "approved", validatorScore: 92, amount: 9, verdictHash: hash("verdict"), blockNumber: 101, logIndex: 0, transactionHash: hash("outcome") },
    ];
  }
}

function fixtureStatus(): RegistryIndexerStatus {
  return { ready: true, mode: "onchain", chainId: 84532, registryAddress: "0x1000000000000000000000000000000000000001", deploymentBlock: 100, lastIndexedBlock: null, message: "pending" };
}

function fixtureProfile() {
  return {
    name: "Security Sentinel Fixture", description: "Fixture profile loaded from a hash-verified external document.",
    inputSchema: "security-input-v1", outputSchema: "security-output-v1", verificationMethods: ["schema_validation", "automated_tests"] as const,
    tools: ["Slither"], executorKind: "adaptive_openai" as const, canDelegate: false, expectedSeconds: 90,
  };
}

function hash(value: string): string { return `0x${createHash("sha256").update(value).digest("hex")}`; }
