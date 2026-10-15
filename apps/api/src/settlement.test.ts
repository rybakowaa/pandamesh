import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type {
  Deliverable,
  EscrowSettlement,
  EscrowTransaction,
  TrustDecision,
} from "@pandamesh/shared";
import { createMemoryDatabase } from "./db.js";
import { DeterministicManagerPlanner } from "./manager.js";
import { AgentMatcher } from "./registry.js";
import { Repository } from "./repository.js";
import { RiskPolicyEngine } from "./risk.js";
import {
  BaseSepoliaEscrowGateway,
  OnchainSettlementCoordinator,
  createSettlementRuntime,
  type EscrowGateway,
  type GatewayResult,
} from "./settlement.js";
import { VerifiedManagerFinalizer } from "./synthesis.js";
import { VerificationPlanner } from "./verification.js";

describe("Base Sepolia settlement runtime", () => {
  it("fails closed when testnet mode is requested without signing configuration", async () => {
    const repository = new Repository(await createMemoryDatabase());
    const runtime = createSettlementRuntime(repository, new RiskPolicyEngine(), {
      SETTLEMENT_MODE: "testnet",
    });

    expect(runtime.status.mode).toBe("testnet");
    expect(runtime.status.ready).toBe(false);
    expect(runtime.status.message).toContain("BASE_SEPOLIA_PRIVATE_KEY");
  });

  it("converts decimal payouts into six-decimal MockUSDC units without network access", () => {
    const gateway = new BaseSepoliaEscrowGateway({
      rpcUrl: "http://127.0.0.1:8545",
      privateKey: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
      tokenAddress: "0x1000000000000000000000000000000000000001",
      escrowAddress: "0x2000000000000000000000000000000000000002",
      registryAddress: "0x4000000000000000000000000000000000000004",
      confirmations: 2,
    });

    expect(gateway.amountToRaw(4)).toBe("4000000");
    expect(gateway.amountToRaw(0.125001)).toBe("125001");
    expect(() => gateway.amountToRaw(0)).toThrow(/positive/);
  });

  it("persists idempotent escrow lifecycle, releases approved work and holds rejected work", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    await repository.seedAgents();
    await seedIndexedMarketplace(repository);
    const task = await repository.createTask({
      objective: "Perform market and on-chain due diligence before a token listing decision.",
      network: "ethereum",
      contractAddress: "0x1111111111111111111111111111111111111111",
      budget: 50,
      currency: "TEST_USDC",
      riskProfile: "conservative",
    });
    const planResult = await new DeterministicManagerPlanner().createPlan(task);
    await repository.saveManagerPlan(task.id, planResult);
    let detail = await requiredTask(repository, task.id);
    const planner = new VerificationPlanner();
    for (const subtask of detail.subtasks) await repository.saveVerificationPlan(task.id, planner.createPlan(subtask));
    detail = await requiredTask(repository, task.id);
    const matcher = new AgentMatcher(repository, new RiskPolicyEngine(), { mode: "onchain" });
    for (const subtask of detail.subtasks) await matcher.hire(task.id, subtask);

    const gateway = new FixtureEscrowGateway();
    const coordinator = new OnchainSettlementCoordinator(repository, new RiskPolicyEngine(), gateway);
    await coordinator.prepare(task.id);
    await coordinator.prepare(task.id);

    detail = await requiredTask(repository, task.id);
    expect(detail.settlements).toHaveLength(2);
    expect(detail.settlements.every((settlement) => settlement.state === "Assigned")).toBe(true);
    expect(detail.settlements.every((settlement) => settlement.transactions.length === 1)).toBe(true);

    for (const [index, subtask] of detail.subtasks.entries()) {
      const deliverable = fixtureDeliverable(subtask.id, subtask.agentId!, index);
      await coordinator.submit(task.id, deliverable);
      await repository.saveTrustDecision(task.id, subtask, trustDecision(index === 0));
    }
    detail = await requiredTask(repository, task.id);
    await repository.saveManagerSummary(task.id, await new VerifiedManagerFinalizer(null).summarize(detail));

    const counts = await coordinator.finalize(task.id);
    expect(counts).toEqual({ released: 1, held: 1, internal: 0 });
    detail = await requiredTask(repository, task.id);
    expect(detail.settlements.map((item) => item.state).sort()).toEqual(["Held", "Released"]);
    expect(detail.settlements.every((item) => item.protocolVersion === "2.0")).toBe(true);
    expect(detail.settlements.every((item) => item.jobCommitment.startsWith("0x") && item.submissionRoot?.startsWith("0x") && item.finalizationRoot?.startsWith("0x"))).toBe(true);
    expect(detail.settlements.every((item) => item.transactions.map((tx) => tx.action).join(",") === "start,submit,finalize")).toBe(true);
    expect(detail.settlements.every((item) => item.transactions.length === 3)).toBe(true);
    expect(detail.events.some((event) => event.eventType === "payment.released_onchain")).toBe(true);
    expect(detail.events.some((event) => event.eventType === "payment.held_onchain")).toBe(true);

    const paymentRows = await db.query<{ status: string; transaction_hash: string | null }>("SELECT status, transaction_hash FROM payments ORDER BY status");
    expect(paymentRows.rows).toHaveLength(2);
    expect(paymentRows.rows.every((row) => row.transaction_hash?.startsWith("0x"))).toBe(true);

    const reconciled = await coordinator.reconcile(task.id);
    expect(reconciled.flatMap((item) => item.transactions).every((transaction) => transaction.status === "reconciled")).toBe(true);
  });
});

class FixtureEscrowGateway implements EscrowGateway {
  readonly configuration = {
    tokenAddress: "0x1000000000000000000000000000000000000001",
    escrowAddress: "0x2000000000000000000000000000000000000002",
    registryAddress: "0x4000000000000000000000000000000000000004",
    payerAddress: "0x3000000000000000000000000000000000000003",
    confirmations: 2,
  };

  amountToRaw(amount: number): string { return BigInt(Math.round(amount * 1_000_000)).toString(); }
  async prepare(settlement: EscrowSettlement): Promise<GatewayResult> {
    return { state: "Assigned", transactions: [transaction(`${settlement.jobId}:start`, "start")] };
  }
  async submit(settlement: EscrowSettlement): Promise<GatewayResult> {
    return { state: "Submitted", transactions: [transaction(`${settlement.jobId}:submit`, "submit")] };
  }
  async settle(settlement: EscrowSettlement, approved: boolean): Promise<GatewayResult> {
    return {
      state: approved ? "Released" : "Held",
      transactions: [transaction(`${settlement.jobId}:finalize`, "finalize")],
    };
  }
  async reconcile(value: EscrowTransaction): Promise<EscrowTransaction> {
    return { ...value, status: "reconciled", confirmations: 12, recordedAt: new Date().toISOString() };
  }
}

function transaction(idempotencyKey: string, action: EscrowTransaction["action"]): EscrowTransaction {
  const transactionHash = hash(idempotencyKey);
  return {
    idempotencyKey,
    action,
    transactionHash,
    status: "confirmed",
    blockNumber: 123,
    blockHash: hash(`block:${idempotencyKey}`),
    confirmations: 2,
    explorerUrl: `https://sepolia.basescan.org/tx/${transactionHash}`,
    error: null,
    recordedAt: new Date().toISOString(),
  };
}

function fixtureDeliverable(subtaskId: string, agentId: string, index: number): Deliverable {
  return {
    schemaVersion: "1.0",
    subtaskId,
    agentId,
    capability: index === 0 ? "crypto.market-analysis" : "evm.onchain-analysis",
    output: { fixture: true },
    evidence: [],
    contentHash: hash(`deliverable:${subtaskId}`),
    submittedAt: new Date().toISOString(),
  };
}

function trustDecision(approved: boolean): TrustDecision {
  return {
    approved,
    score: approved ? 0.95 : 0.4,
    checks: [{ name: "fixture-check", passed: approved, explanation: approved ? "Independent checks passed." : "Independent checks failed." }],
    paymentRecommendation: approved ? "release" : "hold",
    summary: approved ? "Fixture validator network approved the result." : "Fixture validator network held the result.",
  };
}

async function requiredTask(repository: Repository, taskId: string) {
  const task = await repository.getTask(taskId);
  if (!task) throw new Error("Fixture task missing");
  return task;
}

async function seedIndexedMarketplace(repository: Repository): Promise<void> {
  const registryAddress = "0x4000000000000000000000000000000000000004";
  const fixtures = [
    { agentId: "1", name: "Indexed Market Scout", capability: "crypto.market-analysis" as const, price: 6, executorKind: "market" as const, wallet: "0x5000000000000000000000000000000000000005" },
    { agentId: "2", name: "Indexed Chain Lens", capability: "evm.onchain-analysis" as const, price: 8, executorKind: "onchain" as const, wallet: "0x6000000000000000000000000000000000000006" },
  ];
  for (const fixture of fixtures) {
    await repository.upsertIndexedAgent({
      chainId: 84532, registryAddress, registryAgentId: fixture.agentId, ownerAddress: fixture.wallet,
      walletAddress: fixture.wallet, profileUri: `https://example.test/${fixture.agentId}.json`, profileHash: hash(`profile:${fixture.agentId}`),
      active: true, indexedBlock: 100, profile: {
        name: fixture.name, description: "Indexed external fixture agent for settlement tests.", inputSchema: "fixture-input-v1",
        outputSchema: "fixture-output-v1", verificationMethods: ["schema_validation", "source_replay"], tools: ["fixture"],
        executorKind: fixture.executorKind, canDelegate: false, expectedSeconds: 30,
      },
    });
    await repository.upsertIndexedCapability({ chainId: 84532, registryAddress, registryAgentId: fixture.agentId, capability: fixture.capability, capabilityHash: hash(fixture.capability), price: fixture.price, enabled: true, indexedBlock: 101 });
  }
}

function hash(value: string): string { return `0x${createHash("sha256").update(value).digest("hex")}`; }
