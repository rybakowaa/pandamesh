import { describe, expect, it } from "vitest";
import { managerPlanSchema, type Subtask, type Task } from "@pandamesh/shared";
import { dependencyExecutionContext } from "./execution-context.js";
import { buildManagerPrompt, createManagerRuntime, managerModelOutputSchema, validateManagerPlan } from "./manager.js";

const task: Task = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  objective: "Design an employee onboarding system, compare vendors, estimate cost, and propose an implementation roadmap.",
  expectedResult: "An evidence-backed recommendation and implementation roadmap",
  context: { employees: 350, regions: ["EU", "UK"] },
  constraints: ["Separate verified facts from assumptions"],
  network: null,
  contractAddress: null,
  budget: 60,
  currency: "TEST_USDC",
  deadline: null,
  riskProfile: "balanced",
  status: "Planning",
  createdAt: "2026-08-16T12:00:00.000Z",
  updatedAt: "2026-08-16T12:00:00.000Z",
};

describe("universal live planning", () => {
  it("fails closed instead of silently selecting the deterministic planner when live mode has no key", () => {
    const runtime = createManagerRuntime({ MANAGER_MODE: "live", OPENAI_MODEL: "gpt-5.6-terra" });
    expect(runtime.status).toMatchObject({ requestedMode: "live", activeMode: "live", apiKeyConfigured: false, ready: false });
  });

  it("gives the Manager runtime specialist contracts rather than a fixed scenario", () => {
    const prompt = buildManagerPrompt(task, undefined, [{
      capability: "operations.hr-process-design",
      specialist: "People Operations Architect",
      description: "Designs scalable employee operating processes.",
      price: 9,
      inputContract: "business context and constraints",
      outputContract: "process design with controls",
    }]);
    expect(prompt).toContain(task.objective);
    expect(prompt).toContain("operations.hr-process-design");
    expect(prompt).toContain("People Operations Architect");
    expect(prompt).toContain("Designs scalable employee operating processes");
    expect(prompt).not.toContain("token due diligence");
  });

  it("separates provider JSON shape from strict Manager policy validation", () => {
    const invalidPlan = {
      goalSummary: "short",
      strategy: "short",
      subtasks: [],
      budgetReserve: -1,
      assumptions: [],
    };
    expect(managerModelOutputSchema.safeParse(invalidPlan).success).toBe(true);
    expect(() => managerPlanSchema.parse(invalidPlan)).toThrow();
  });

  it("accepts a newly generated multi-domain dependency graph within policy", () => {
    expect(() => validateManagerPlan({
      goalSummary: "Evaluate onboarding options and turn the evidence into a bounded implementation roadmap.",
      strategy: "Research vendors and operating requirements independently, calculate costs, then create the roadmap from both outputs.",
      subtasks: [
        planned("vendors", "operations.vendor-evaluation", [], 12),
        planned("costs", "finance.cost-modeling", [], 10),
        planned("roadmap", "product.roadmap-planning", ["vendors", "costs"], 16),
      ],
      budgetReserve: 22,
      assumptions: ["Final procurement approval remains with a human."],
    }, task)).not.toThrow();
  });

  it("passes only completed content-addressed predecessor outputs to a dependent worker", () => {
    const vendors = completedSubtask("vendors", "operations.vendor-evaluation", { recommendation: "Vendor A", evidenceCount: 4 });
    const roadmap = pendingSubtask("roadmap", "product.roadmap-planning", ["vendors"]);
    const context = dependencyExecutionContext({ ...task, subtasks: [vendors, roadmap] }, roadmap);
    expect(context).toEqual([expect.objectContaining({
      planKey: "vendors",
      deliverableHash: vendors.deliverableHash,
      output: vendors.result,
    })]);
  });

  it("stops a dependent worker when predecessor output is missing", () => {
    const roadmap = pendingSubtask("roadmap", "product.roadmap-planning", ["vendors"]);
    expect(() => dependencyExecutionContext({ ...task, subtasks: [roadmap] }, roadmap)).toThrow(/Dependency vendors is not a completed content-addressed deliverable/);
  });
});

function planned(planKey: string, capability: string, dependencies: string[], maxBudget: number) {
  return {
    planKey,
    capability,
    title: `Complete ${planKey} work`,
    objective: `Produce the evidence and result required for ${planKey}.`,
    priority: 1,
    maxBudget,
    inputs: [{ key: "objective", value: task.objective }],
    dependencies,
    requiredOutputs: ["structured result", "limitations and confidence"],
    acceptanceCriteria: ["Result addresses the objective", "Claims distinguish evidence from assumptions"],
    verificationMethods: ["schema_validation" as const, "ai_review" as const],
    delegationPolicy: { allowed: false, maxDepth: 0, maxSubagents: 0, maxBudget: 0 },
  };
}

function completedSubtask(planKey: string, capability: string, result: Record<string, unknown>): Subtask {
  return {
    ...pendingSubtask(planKey, capability, []),
    status: "Completed",
    agentId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    agentName: "External Specialist",
    agentSource: "catalog",
    agreedPrice: 8,
    result,
    deliverableHash: `0x${"ab".repeat(32)}`,
  };
}

function pendingSubtask(planKey: string, capability: string, dependencies: string[]): Subtask {
  return {
    id: `${planKey.padEnd(8, "0")}-1111-4111-8111-111111111111`,
    taskId: task.id,
    planKey,
    capability,
    title: `Complete ${planKey} work`,
    objective: `Produce the evidence and result required for ${planKey}.`,
    priority: 1,
    maxBudget: 16,
    inputs: [],
    dependencies,
    requiredOutputs: ["structured result", "limitations and confidence"],
    acceptanceCriteria: ["Result addresses the objective", "Claims distinguish evidence from assumptions"],
    verificationMethods: ["schema_validation", "ai_review"],
    delegationPolicy: { allowed: false, maxDepth: 0, maxSubagents: 0, maxBudget: 0 },
    status: "Pending",
    agentId: null,
    agentName: null,
    agentSource: null,
    agreedPrice: null,
    result: null,
    deliverableHash: null,
    trustDecision: null,
    verificationPlan: null,
    validatorVerdicts: [],
    riskDecision: null,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}
