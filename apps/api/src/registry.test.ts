import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Capability } from "@pandamesh/shared";
import { createMemoryDatabase } from "./db.js";
import { AgentMatcher } from "./registry.js";
import { Repository } from "./repository.js";
import { RiskPolicyEngine } from "./risk.js";
import { VerificationPlanner } from "./verification.js";

describe("on-chain Agent Matcher", () => {
  it("prefers an exact Registry capability and records the registered adaptive capability for fallback settlement", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    await repository.seedAgents();
    await seedAgent(repository, "1", "Exact Security Agent", "solidity.security-audit", 9);
    await seedAgent(repository, "2", "Adaptive Registry Agent", "general.adaptive-execution", 4);

    const task = await repository.createTask({
      objective: "Complete two specialist reviews with verifiable evidence.",
      budget: 100,
      currency: "TEST_USDC",
      riskProfile: "balanced",
    });
    await insertSubtask(db, task.id, EXACT_SUBTASK, "solidity.security-audit");
    await insertSubtask(db, task.id, FALLBACK_SUBTASK, "legal.tax-opinion");

    const exactSubtask = await repository.getSubtask(EXACT_SUBTASK);
    const fallbackSubtask = await repository.getSubtask(FALLBACK_SUBTASK);
    if (!exactSubtask || !fallbackSubtask) throw new Error("Matcher fixture subtasks are missing");
    const planner = new VerificationPlanner();
    await repository.saveVerificationPlan(task.id, planner.createPlan(exactSubtask));
    await repository.saveVerificationPlan(task.id, planner.createPlan(fallbackSubtask));

    const matcher = new AgentMatcher(repository, new RiskPolicyEngine(), { mode: "onchain" });
    const exact = await matcher.hire(task.id, exactSubtask);
    const fallback = await matcher.hire(task.id, fallbackSubtask);

    expect(exact.registry?.agentId).toBe("1");
    expect(fallback.registry?.agentId).toBe("2");
    expect(fallback.source).toBe("catalog");

    const candidates = await repository.listExternalSettlementCandidates(task.id);
    expect(candidates.find((candidate) => candidate.subtaskId === EXACT_SUBTASK)?.capability)
      .toBe("solidity.security-audit");
    expect(candidates.find((candidate) => candidate.subtaskId === FALLBACK_SUBTASK)?.capability)
      .toBe("general.adaptive-execution");
  });

  it("fails closed instead of inventing an unregistered testnet agent", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    await repository.seedAgents();
    const task = await repository.createTask({
      objective: "Request a capability absent from the on-chain marketplace.",
      budget: 100,
      currency: "TEST_USDC",
      riskProfile: "balanced",
    });
    await insertSubtask(db, task.id, FALLBACK_SUBTASK, "legal.tax-opinion");
    const subtask = await repository.getSubtask(FALLBACK_SUBTASK);
    if (!subtask) throw new Error("Matcher fixture subtask is missing");

    const matcher = new AgentMatcher(repository, new RiskPolicyEngine(), { mode: "onchain" });
    await expect(matcher.hire(task.id, subtask)).rejects.toThrow(/no eligible agent/);
    expect((await repository.listAgents()).some((agent) => agent.source === "discovered")).toBe(false);
  });
});

const REGISTRY = "0x4000000000000000000000000000000000000004";
const EXACT_SUBTASK = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const FALLBACK_SUBTASK = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

async function seedAgent(
  repository: Repository,
  agentId: string,
  name: string,
  capability: Capability,
  price: number,
): Promise<void> {
  const wallet = `0x${agentId.padStart(40, "0")}`;
  await repository.upsertIndexedAgent({
    chainId: 84532,
    registryAddress: REGISTRY,
    registryAgentId: agentId,
    ownerAddress: wallet,
    walletAddress: wallet,
    profileUri: `https://example.test/${agentId}.json`,
    profileHash: hash(`profile:${agentId}`),
    active: true,
    indexedBlock: 100,
    profile: {
      name,
      description: "Indexed test agent with a hash-verified marketplace profile.",
      inputSchema: "generic-task-v1",
      outputSchema: "generic-deliverable-v1",
      verificationMethods: ["schema_validation", "human_review"],
      tools: ["fixture"],
      executorKind: "adaptive_openai",
      canDelegate: capability === "general.adaptive-execution",
      expectedSeconds: 60,
    },
  });
  await repository.upsertIndexedCapability({
    chainId: 84532,
    registryAddress: REGISTRY,
    registryAgentId: agentId,
    capability,
    capabilityHash: hash(capability),
    price,
    enabled: true,
    indexedBlock: 101,
  });
}

async function insertSubtask(
  db: Awaited<ReturnType<typeof createMemoryDatabase>>,
  taskId: string,
  subtaskId: string,
  capability: Capability,
): Promise<void> {
  await db.query(
    `INSERT INTO subtasks
      (id, task_id, plan_key, capability, title, objective, priority, max_budget,
       required_outputs, acceptance_criteria, verification_methods, status)
     VALUES ($1,$2,$3,$4,$5,$6,1,15,'["report"]'::jsonb,
       '["Evidence is explicit"]'::jsonb,'["schema_validation","human_review"]'::jsonb,'Pending')`,
    [subtaskId, taskId, capability, capability, `Execute ${capability}`, `Deliver ${capability} evidence`],
  );
}

function hash(value: string): string {
  return `0x${createHash("sha256").update(value).digest("hex")}`;
}
