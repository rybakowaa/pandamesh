import { describe, expect, it } from "vitest";
import type { Agent, Subtask, ValidatorVerdict, VerificationPlan } from "@pandamesh/shared";
import { buildDeliverable } from "./executors.js";
import { DeterministicTrustCoordinator } from "./trust.js";
import { VerificationNetwork, VerificationPlanner } from "./verification.js";

describe("dynamic verification network", () => {
  it("creates a frozen task-specific plan with internal and external branches", () => {
    const plan = new VerificationPlanner().createPlan(financialSubtask);
    expect(plan.deliverableType).toBe("financial_model");
    expect(plan.planHash).toMatch(/^0x[a-f0-9]{64}$/);
    expect([...new Set(plan.checks.map((check) => check.level))].sort()).toEqual([1, 2, 3]);
    expect(plan.checks.every((check) => check.level >= 1 && check.level <= 3)).toBe(true);
    expect(plan.checks.some((check) => check.branch === "internal" && check.capability === "verification.math-recalculation")).toBe(true);
    expect(plan.checks.some((check) => check.branch === "external" && check.capability === "verification.data-retrieval")).toBe(true);
  });

  it("independently recalculates structured formulas and rejects a wrong result", async () => {
    const plan = new VerificationPlanner().createPlan(financialSubtask);
    const deliverable = buildDeliverable(financialSubtask, worker, {
      summary: "A financial model with one deliberately incorrect multiplication.",
      verificationArtifacts: {
        calculations: [{ label: "revenue", operator: "multiply", operands: [100, 12], submittedValue: 1_250, tolerancePct: 0.1, unit: "USD" }],
        dataQueries: [], tests: [], executions: [],
      },
    }, [{ kind: "url", label: "input-data", uri: "https://example.com/data", value: null }]);
    const verdicts = await new VerificationNetwork(null, reachableFetch).verify(financialSubtask, deliverable, plan);
    const math = verdicts.find((verdict) => verdict.checkId === "math");
    expect(math?.status).toBe("fail");
    expect(math?.findings[0]?.message).toContain("expected 1200");
    const decision = new DeterministicTrustCoordinator().decide(plan, verdicts);
    expect(decision.approved).toBe(false);
    expect(decision.paymentRecommendation).toBe("hold");
  });

  it("fails closed when semantic or external verification cannot be completed", async () => {
    const plan = new VerificationPlanner().createPlan(financialSubtask);
    const deliverable = buildDeliverable(financialSubtask, worker, {
      summary: "A structurally valid model awaiting independent semantic verification.",
      verificationArtifacts: {
        calculations: [{ label: "revenue", operator: "multiply", operands: [100, 12], submittedValue: 1_200, tolerancePct: 0.1, unit: "USD" }],
        dataQueries: [], tests: [], executions: [],
      },
    }, [{ kind: "url", label: "input-data", uri: "https://example.com/data", value: null }]);
    const verdicts = await new VerificationNetwork(null, reachableFetch).verify(financialSubtask, deliverable, plan);
    expect(verdicts.find((verdict) => verdict.checkId === "math")?.status).toBe("pass");
    const decision = new DeterministicTrustCoordinator().decide(plan, verdicts);
    expect(decision.approved).toBe(false);
    expect(decision.paymentRecommendation).toBe("human_review");
  });

  it("rejects any verification plan changed after it was frozen", async () => {
    const plan = new VerificationPlanner().createPlan(financialSubtask);
    plan.approvalPolicy.minimumScore = 0;
    const deliverable = buildDeliverable(financialSubtask, worker, { summary: "Result", verificationArtifacts: { calculations: [], dataQueries: [], tests: [], executions: [] } }, []);
    await expect(new VerificationNetwork(null, reachableFetch).verify(financialSubtask, deliverable, plan)).rejects.toThrow(/plan hash is invalid/);
  });

  it("binds a deliverable hash to the assigned subtask and agent", async () => {
    const output = { summary: "The same simulated artifact body." };
    const evidence = [{ kind: "statement" as const, label: "fixture", uri: null, value: "same" }];
    const first = buildDeliverable(financialSubtask, worker, output, evidence);
    const otherSubtask = { ...financialSubtask, id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" };
    const otherWorker = { ...worker, id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" };
    const second = buildDeliverable(otherSubtask, otherWorker, output, evidence);

    expect(first.contentHash).not.toBe(second.contentHash);

    const forged = { ...first, agentId: otherWorker.id };
    const plan = new VerificationPlanner().createPlan(financialSubtask);
    const verdicts = await new VerificationNetwork(null, reachableFetch).verify(financialSubtask, forged, plan);
    expect(verdicts.find((verdict) => verdict.checkId === "schema")?.status).toBe("fail");
  });

  it("releases payment only when the Approval Rating and every hard gate pass", () => {
    const plan = new VerificationPlanner().createPlan(financialSubtask);
    const decision = new DeterministicTrustCoordinator().decide(plan, passingVerdicts(plan));

    expect(decision.approved).toBe(true);
    expect(decision.paymentRecommendation).toBe("release");
    expect(decision.approvalRating?.total).toBeGreaterThanOrEqual(decision.approvalRating?.threshold ?? 101);
    expect(decision.approvalRating?.hardBlockers).toHaveLength(0);
  });

  it("does not let a duplicate high score hide a critical failure", () => {
    const plan = new VerificationPlanner().createPlan(financialSubtask);
    const verdicts = passingVerdicts(plan);
    const criticalIndex = verdicts.findIndex((verdict) => verdict.critical);
    const failed = verdicts[criticalIndex]!;
    verdicts[criticalIndex] = { ...failed, status: "fail", score: 0, findings: [{ severity: "critical", message: "Independent replay contradicted the submitted result." }] };
    verdicts.push({ ...failed, validatorId: "duplicate-validator", status: "pass", score: 1 });

    const decision = new DeterministicTrustCoordinator().decide(plan, verdicts);
    expect(decision.approved).toBe(false);
    expect(decision.paymentRecommendation).toBe("hold");
    expect(decision.approvalRating?.hardBlockers.map((blocker) => blocker.code))
      .toEqual(expect.arrayContaining(["duplicate_validator_verdict", "critical_check_failed"]));
  });

  it("holds a verdict injected outside the frozen verification plan", () => {
    const plan = new VerificationPlanner().createPlan(financialSubtask);
    const verdicts = passingVerdicts(plan);
    verdicts.push({ ...verdicts[0]!, checkId: "forged-check", validatorId: "forged-validator" });

    const decision = new DeterministicTrustCoordinator().decide(plan, verdicts);
    expect(decision.approved).toBe(false);
    expect(decision.paymentRecommendation).toBe("hold");
    expect(decision.approvalRating?.hardBlockers.some((blocker) => blocker.code === "invalid_verdict_binding")).toBe(true);
  });

  it("requires human review when pass verdicts have insufficient evidence confidence", () => {
    const plan = new VerificationPlanner().createPlan(financialSubtask);
    const decision = new DeterministicTrustCoordinator().decide(plan, passingVerdicts(plan, 0.1));

    expect(decision.approved).toBe(false);
    expect(decision.paymentRecommendation).toBe("human_review");
    expect(decision.approvalRating?.hardBlockers.some((blocker) => blocker.code === "approval_rating_below_threshold")).toBe(true);
  });
});

function passingVerdicts(plan: VerificationPlan, confidence = 0.95): ValidatorVerdict[] {
  return plan.checks.map((check, index) => ({
    schemaVersion: "1.0",
    subtaskId: plan.subtaskId,
    checkId: check.checkId,
    validatorId: `fixture-validator-${index}`,
    capability: check.capability,
    level: check.level,
    branch: check.branch,
    status: "pass",
    score: 0.95,
    critical: check.critical,
    findings: [{ severity: "info", message: "Independent fixture evidence supports this check." }],
    evidence: [{ kind: "test", label: "fixture-evidence", uri: null, value: "passed" }],
    confidence,
    completedAt: "2026-08-15T12:00:00.000Z",
  }));
}

const financialSubtask: Subtask = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  taskId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  planKey: "financial-model",
  capability: "general.data-analysis",
  title: "Build a financial model",
  objective: "Calculate revenue scenarios from independently sourced user, conversion, and price assumptions.",
  priority: 1,
  maxBudget: 10,
  inputs: [], dependencies: [],
  requiredOutputs: ["formula_model", "scenario_results"],
  acceptanceCriteria: ["All formulas are reproducible", "Every external input has a source"],
  verificationMethods: ["schema_validation", "source_replay", "automated_tests"],
  delegationPolicy: { allowed: false, maxDepth: 0, maxSubagents: 0, maxBudget: 0 },
  status: "Working",
  agentId: "11111111-1111-4111-8111-111111111111",
  agentName: "Financial Worker",
  agentSource: "catalog",
  agreedPrice: 5,
  result: null, deliverableHash: null, trustDecision: null, verificationPlan: null, validatorVerdicts: [], riskDecision: null,
  createdAt: "2026-08-13T12:00:00.000Z", updatedAt: "2026-08-13T12:00:00.000Z",
};

const worker: Agent = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Financial Worker",
  description: "Builds financial models.", capabilities: ["general.data-analysis"],
  inputSchema: "generic-task-v1", outputSchema: "generic-deliverable-v1",
  verificationMethods: ["schema_validation", "source_replay", "automated_tests"], tools: [],
  executorKind: "adaptive_openai", source: "catalog", canDelegate: false,
  price: 5, expectedSeconds: 30, reputation: 0.8, walletAddress: null, active: true,
};

const reachableFetch = (async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
