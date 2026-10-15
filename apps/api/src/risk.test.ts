import { describe, expect, it } from "vitest";
import type { Agent, Subtask, Task } from "@pandamesh/shared";
import { createRiskRuntime, RiskPolicyEngine } from "./risk.js";

describe("deterministic Risk Policy Engine", () => {
  const engine = new RiskPolicyEngine();

  it("allows an affordable reputable external agent with a payout wallet", () => {
    const decision = engine.evaluateAssignment(task, subtask, externalAgent, 6);
    expect(decision.action).toBe("allow");
    expect(decision.riskScore).toBe(0);
    expect(decision.checks.every((check) => check.outcome === "pass")).toBe(true);
  });

  it("blocks an external agent without a wallet or within-budget price", () => {
    const decision = engine.evaluateAssignment(task, { ...subtask, maxBudget: 3 }, { ...externalAgent, price: 8, walletAddress: null }, 0);
    expect(decision.action).toBe("block");
    expect(decision.checks.find((check) => check.checkId === "subtask-price")?.outcome).toBe("fail");
    expect(decision.checks.find((check) => check.checkId === "payout-wallet")?.outcome).toBe("fail");
  });

  it("routes a low-reputation external candidate to human review", () => {
    const decision = engine.evaluateAssignment(task, subtask, { ...externalAgent, reputation: 0.2 }, 0);
    expect(decision.action).toBe("human_review");
    expect(decision.checks.find((check) => check.checkId === "agent-reputation")?.outcome).toBe("review");
  });

  it("allows only escrow actions on Base Sepolia with test stablecoins", () => {
    const allowed = engine.evaluatePaymentIntent({ action: "escrow_release", network: "base-sepolia", currency: "TEST_USDC", amount: 5, recipient: externalAgent.walletAddress!, escrowId: "job-1" });
    expect(allowed.allowed).toBe(true);

    const blocked = engine.evaluatePaymentIntent({ action: "direct_transfer", network: "ethereum", currency: "USDC", amount: 5, recipient: externalAgent.walletAddress!, escrowId: null });
    expect(blocked.allowed).toBe(false);
    expect(blocked.checks.filter((check) => !check.passed).map((check) => check.checkId)).toEqual(expect.arrayContaining(["escrow-only", "testnet-only", "test-token-only", "escrow-identity"]));
  });

  it("restricts testnet settlement to the MockUSDC implemented by the escrow", () => {
    const runtime = createRiskRuntime({ SETTLEMENT_MODE: "testnet", RISK_ALLOWED_CURRENCIES: "TEST_USDC,TEST_EURC" });
    const decision = runtime.engine.evaluateAssignment({ ...task, currency: "TEST_EURC" }, subtask, externalAgent, 0);

    expect(decision.action).toBe("block");
    expect(decision.checks.find((check) => check.checkId === "currency-allowlist")?.outcome).toBe("fail");
  });
});

const task: Task = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  objective: "Hire an external specialist to inspect the supplied system and return verifiable evidence.",
  expectedResult: "A verified specialist report",
  context: {}, constraints: [], network: null, contractAddress: null,
  budget: 50, currency: "TEST_USDC", deadline: null, riskProfile: "conservative", status: "Hiring",
  createdAt: "2026-08-14T12:00:00.000Z", updatedAt: "2026-08-14T12:00:00.000Z",
};

const subtask: Subtask = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", taskId: task.id, planKey: "specialist", capability: "security.system-review",
  title: "Inspect the supplied system", objective: "Perform a bounded specialist inspection and return verifiable evidence.", priority: 1, maxBudget: 15,
  inputs: [], dependencies: [], requiredOutputs: ["findings", "evidence"], acceptanceCriteria: ["Findings have evidence", "Unknowns are explicit"],
  verificationMethods: ["schema_validation", "human_review"], delegationPolicy: { allowed: false, maxDepth: 0, maxSubagents: 0, maxBudget: 0 },
  status: "Pending", agentId: null, agentName: null, agentSource: null, agreedPrice: null, result: null, deliverableHash: null,
  trustDecision: null, verificationPlan: null, validatorVerdicts: [], riskDecision: null,
  createdAt: "2026-08-14T12:00:00.000Z", updatedAt: "2026-08-14T12:00:00.000Z",
};

const externalAgent: Agent = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", name: "External Security Specialist", description: "Performs bounded security reviews.",
  capabilities: ["security.system-review"], inputSchema: "generic-task-v1", outputSchema: "generic-deliverable-v1",
  verificationMethods: ["schema_validation", "human_review"], tools: [], executorKind: "adaptive_openai", source: "catalog", canDelegate: false,
  price: 8, expectedSeconds: 60, reputation: 0.8, walletAddress: "0x2000000000000000000000000000000000000001", active: true,
};
