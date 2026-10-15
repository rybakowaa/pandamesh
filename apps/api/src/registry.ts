import type { Agent, Subtask } from "@pandamesh/shared";
import { Repository } from "./repository.js";
import { RiskPolicyEngine } from "./risk.js";

export class AgentMatcher {
  constructor(
    private readonly repository: Repository,
    private readonly riskPolicy: RiskPolicyEngine = new RiskPolicyEngine(),
    private readonly marketplace: { mode: "simulation" | "onchain"; sync?: () => Promise<unknown> } = { mode: "simulation" },
  ) {}

  async hire(taskId: string, subtask: Subtask): Promise<Agent> {
    await this.marketplace.sync?.();
    let candidates = await this.repository.findEligibleAgents(subtask.capability, subtask.maxBudget);
    const permanent = candidates.filter((agent) => agent.source === "internal");
    if (permanent.length > 0) candidates = permanent;
    else {
      const external = candidates.filter((agent) => this.marketplace.mode === "simulation" || Boolean(agent.registry));
      const exact = external.filter((agent) => agent.capabilities.includes(subtask.capability));
      candidates = exact.length > 0 ? exact : external.filter((agent) => agent.capabilities.includes("general.adaptive-execution"));
    }
    if (candidates.length === 0) {
      await this.repository.createHumanEscalation({
        dedupeKey: `no-candidate:${subtask.id}`, taskId, subtaskId: subtask.id, category: "manager", severity: "critical",
        title: "Manager could not find a safe marketplace candidate",
        summary: `No eligible agent can provide ${subtask.capability} within budget ${subtask.maxBudget}. Automation stopped before escrow funding.`,
        evidence: { capability: subtask.capability, maxBudget: subtask.maxBudget, marketplaceMode: this.marketplace.mode },
        suggestedActions: ["reviewed", "close"],
      });
      throw new Error(`${this.marketplace.mode === "onchain" ? "On-chain Agent Registry" : "Artificial Agent Marketplace"} has no eligible agent for ${subtask.capability} within budget ${subtask.maxBudget}`);
    }
    const ranked = candidates
      .map((agent) => ({ agent, ranking: scoreAgent(agent, subtask) }))
      .sort((a, b) => b.ranking.total - a.ranking.total || a.agent.price - b.agent.price);
    const task = await this.repository.getTask(taskId);
    if (!task) throw new Error("Task not found during risk-aware agent matching");
    const committed = await this.repository.getCommittedSpend(taskId);
    const evaluated = ranked.map((candidate) => ({ ...candidate, risk: this.riskPolicy.evaluateAssignment(task, subtask, candidate.agent, committed) }));
    for (const candidate of evaluated) await this.repository.saveRiskDecision(taskId, candidate.risk);
    const selectedCandidate = evaluated.find((candidate) => candidate.risk.action === "allow");
    const selected = selectedCandidate?.agent;
    if (!selected) {
      const outcomes = evaluated.map((candidate) => `${candidate.agent.name}: ${candidate.risk.action}`).join(", ");
      await this.repository.createHumanEscalation({
        dedupeKey: `risk-no-approval:${subtask.id}`, taskId, subtaskId: subtask.id, category: "risk", severity: "critical",
        title: "Risk Policy refused automatic hiring",
        summary: `No candidate for ${subtask.capability} was safe enough for automatic assignment. No escrow was funded.`,
        evidence: { capability: subtask.capability, candidates: evaluated.map(({ agent, risk }) => ({ agentId: agent.id, name: agent.name, action: risk.action, riskScore: risk.riskScore })) },
        suggestedActions: ["reviewed", "close"],
      });
      throw new Error(`Risk Policy found no auto-approvable agent for ${subtask.capability}. ${outcomes}`);
    }
    await this.repository.assignAgent(taskId, subtask, selected);
    await this.repository.addEvent(taskId, "routing.decision", selected.source === "internal"
      ? `Routed ${subtask.capability} to permanent ${selected.name}; external hiring was not opened`
      : `Selected ${selected.name} from ${candidates.length} eligible external candidate(s)`, {
      subtaskId: subtask.id,
      capability: subtask.capability,
      selectedAgentId: selected.id,
      route: selected.source === "internal" ? "permanent" : "external",
      selectedScore: selectedCandidate.ranking.total,
      selectedScoreBreakdown: selectedCandidate.ranking.breakdown,
      riskAction: selectedCandidate.risk.action,
      candidates: evaluated.map(({ agent, ranking, risk }) => ({
        agentId: agent.id, price: agent.price, reputation: agent.reputation,
        reputationConfidence: agent.reputationSummary?.confidence ?? 0,
        expectedSeconds: agent.expectedSeconds, score: ranking.total, scoreBreakdown: ranking.breakdown,
        riskAction: risk.action, riskScore: risk.riskScore,
      })),
    });
    return selected;
  }
}

export function scoreAgent(agent: Agent, subtask: Subtask): {
  total: number;
  breakdown: { reliability: number; acceptance: number; timeliness: number; affordability: number; verification: number; experience: number };
} {
  const summary = agent.reputationSummary;
  const reliability = summary?.reliabilityScore ?? agent.reputation;
  const acceptance = summary?.acceptanceRate ?? 0.7;
  const affordability = Math.max(0, 1 - agent.price / subtask.maxBudget);
  const declaredSpeed = 1 / (1 + agent.expectedSeconds / 60);
  const timeliness = summary?.onTimeRate ?? declaredSpeed;
  const verificationCoverage = subtask.verificationMethods.filter((method) => agent.verificationMethods.includes(method)).length
    / Math.max(1, subtask.verificationMethods.length);
  const experience = summary?.confidence ?? 0;
  const breakdown = {
    reliability: round4(reliability * 0.4),
    acceptance: round4(acceptance * 0.15),
    timeliness: round4(timeliness * 0.1),
    affordability: round4(affordability * 0.15),
    verification: round4(verificationCoverage * 0.15),
    experience: round4(experience * 0.05),
  };
  return { total: round4(Object.values(breakdown).reduce((sum, value) => sum + value, 0)), breakdown };
}

function round4(value: number): number { return Math.round(value * 10_000) / 10_000; }
