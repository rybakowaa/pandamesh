import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  marketAnalysisSchema,
  onchainAnalysisSchema,
  type MarketAnalysis,
  type OnchainAnalysis,
} from "@pandamesh/shared";
import { createMemoryDatabase, migrate } from "./db.js";
import {
  createManagerRuntime,
  DeterministicManagerPlanner,
  validateManagerPlan,
  type ManagerPlanner,
} from "./manager.js";
import type { MarketAnalyst } from "./market.js";
import type { OnchainAnalyst } from "./onchain.js";
import { ExecutorRegistry, simulatedAgentOutputSchema } from "./executors.js";
import { AgentMatcher } from "./registry.js";
import { Repository } from "./repository.js";
import { createRiskRuntime } from "./risk.js";
import { DeterministicTrustCoordinator } from "./trust.js";
import { VerifiedManagerFinalizer } from "./synthesis.js";
import { VerificationNetwork, VerificationPlanner } from "./verification.js";
import { canTransition, WorkflowRunner } from "./workflow.js";

const input = {
  objective: "Perform market and on-chain due diligence of this token before listing.",
  network: "ethereum" as const,
  contractAddress: "0x1111111111111111111111111111111111111111",
  budget: 50,
  currency: "TEST_USDC" as const,
  riskProfile: "conservative" as const,
};

describe("workflow state machine", () => {
  it("migrates the earlier fixed-task database without deleting existing rows", async () => {
    const db = new PGlite("memory://");
    await db.waitReady;
    await db.exec(`
      CREATE TABLE tasks (id UUID PRIMARY KEY, objective TEXT NOT NULL, network TEXT NOT NULL, contract_address TEXT NOT NULL, budget NUMERIC NOT NULL, currency TEXT NOT NULL, deadline TIMESTAMPTZ, risk_profile TEXT NOT NULL, status TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());
      CREATE TABLE agents (id UUID PRIMARY KEY, name TEXT NOT NULL, skill TEXT NOT NULL, price NUMERIC NOT NULL, expected_seconds INTEGER NOT NULL, reputation NUMERIC NOT NULL, wallet_address TEXT, active BOOLEAN NOT NULL DEFAULT TRUE);
      CREATE TABLE subtasks (id UUID PRIMARY KEY, task_id UUID NOT NULL REFERENCES tasks(id), type TEXT NOT NULL, title TEXT NOT NULL, objective TEXT NOT NULL DEFAULT '', priority INTEGER NOT NULL DEFAULT 1, max_budget NUMERIC NOT NULL DEFAULT 0, required_outputs JSONB NOT NULL DEFAULT '[]', acceptance_criteria JSONB NOT NULL DEFAULT '[]', status TEXT NOT NULL, agent_id UUID REFERENCES agents(id), result JSONB, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());
      INSERT INTO tasks (id, objective, network, contract_address, budget, currency, risk_profile, status) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Existing token task', 'ethereum', '0x1111111111111111111111111111111111111111', 10, 'TEST_USDC', 'balanced', 'Completed');
    `);

    await migrate(db);
    const existing = await db.query<{ objective: string; context: Record<string, unknown> }>("SELECT objective, context FROM tasks WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'");
    expect(existing.rows[0]?.objective).toBe("Existing token task");
    await db.query("INSERT INTO tasks (id, objective, budget, currency, risk_profile, status) VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'A generic task without chain context', 5, 'TEST_USDC', 'balanced', 'Created')");
  });

  it("selects fallback mode without an API key and live mode with one", () => {
    const fallback = createManagerRuntime({});
    const live = createManagerRuntime({ OPENAI_API_KEY: "test-key" });

    expect(fallback.status.activeMode).toBe("fallback");
    expect(fallback.status.ready).toBe(true);
    expect(live.status.activeMode).toBe("live");
    expect(live.status.model).toBe("gpt-5.6-terra");
  });

  it("allows only declared transitions", () => {
    expect(canTransition("Created", "Planning")).toBe(true);
    expect(canTransition("Created", "Paid")).toBe(false);
    expect(canTransition("Completed", "Failed")).toBe(false);
  });

  it("runs one persisted mock task from Created to Completed", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    await repository.seedAgents();
    const task = await repository.createTask(input);
    const workflow = new WorkflowRunner(
      repository,
      new DeterministicManagerPlanner(),
      new AgentMatcher(repository),
      new ExecutorRegistry(fixtureMarketAgent, fixtureOnchainAgent, {}),
      new VerificationPlanner(),
      new VerificationNetwork(null, verificationFetch),
      new DeterministicTrustCoordinator(),
      new VerifiedManagerFinalizer(null),
      0,
    );

    await workflow.run(task.id);

    const completed = await repository.getTask(task.id);
    expect(completed?.status).toBe("Completed");
    expect(completed?.subtasks).toHaveLength(2);
    expect(completed?.managerRun?.mode).toBe("fallback");
    expect(completed?.subtasks.map((subtask) => subtask.priority).sort()).toEqual([1, 2]);
    expect(completed?.subtasks.every((subtask) => subtask.status === "Completed")).toBe(true);
    const simulatedResults = completed!.subtasks.map((subtask) => simulatedAgentOutputSchema.parse(subtask.result));
    expect(simulatedResults.every((result) => result.simulation.substantiveResult === false)).toBe(true);
    expect(simulatedResults.every((result) => ["success", "corrected"].includes(result.simulation.scenario))).toBe(true);
    expect(completed?.events.some((event) => event.eventType === "market.data_fetched")).toBe(false);
    expect(completed?.events.some((event) => event.eventType === "onchain.data_fetched")).toBe(false);
    expect(completed?.events.some((event) => event.eventType === "payment.simulated")).toBe(true);
    expect(completed?.subtasks.every((subtask) => subtask.trustDecision?.approved)).toBe(true);
    expect(completed?.subtasks.every((subtask) => subtask.deliverableHash?.startsWith("0x"))).toBe(true);
    expect(completed?.subtasks.every((subtask) => subtask.verificationPlan?.planHash.startsWith("0x"))).toBe(true);
    expect(completed?.subtasks.every((subtask) => subtask.validatorVerdicts.some((verdict) => verdict.branch === "internal"))).toBe(true);
    expect(completed?.subtasks.every((subtask) => subtask.validatorVerdicts.some((verdict) => verdict.branch === "external"))).toBe(true);
    expect(completed?.subtasks.every((subtask) => subtask.riskDecision?.action === "allow")).toBe(true);
    expect(completed?.events.some((event) => event.eventType === "risk.decision")).toBe(true);
    expect(completed?.synthesis?.status).toBe("complete");
    expect(completed?.synthesis?.approvedSources).toHaveLength(2);
    expect(completed?.synthesis?.content.sections).toHaveLength(2);
    expect(completed?.events.some((event) => event.eventType === "manager.summary_completed")).toBe(true);
    const snapshots = await db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM market_data_snapshots");
    const marketRuns = await db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM market_agent_runs");
    const onchainSnapshots = await db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM onchain_data_snapshots");
    const onchainRuns = await db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM onchain_agent_runs");
    expect(snapshots.rows[0]?.count).toBe("0");
    expect(marketRuns.rows[0]?.count).toBe("0");
    expect(onchainSnapshots.rows[0]?.count).toBe("0");
    expect(onchainRuns.rows[0]?.count).toBe("0");
    const demoTreasury = await repository.getDemoTreasury();
    const usdc = demoTreasury.accounts.find((account) => account.currency === "TEST_USDC");
    expect(usdc).toMatchObject({ initialBalance: 10000, availableBalance: 9986, lockedBalance: 0, paidBalance: 14 });
    expect(demoTreasury.escrows).toHaveLength(2);
    expect(demoTreasury.escrows.every((escrow) => escrow.state === "Released")).toBe(true);
    expect(demoTreasury.ledger.map((entry) => entry.action)).toEqual(expect.arrayContaining(["start", "submit", "finalize"]));
    expect(demoTreasury.escrows.every((escrow) => demoTreasury.ledger.filter((entry) => entry.escrowId === escrow.id).length === 3)).toBe(true);
    expect(demoTreasury.ledger.every((entry) => entry.transactionHash.startsWith("0x"))).toBe(true);
    expect(demoTreasury.ledger.every((entry) => entry.simulated && entry.protocolVersion === "2.0")).toBe(true);
    expect(demoTreasury.escrows.every((escrow) => escrow.jobCommitment && escrow.submissionRoot && escrow.finalizationRoot)).toBe(true);
    expect(demoTreasury.escrows.every((escrow) => escrow.agentSignature && escrow.trustSignature)).toBe(true);
    const assignedAgentIds = new Set(completed?.subtasks.map((subtask) => subtask.agentId));
    const assignedAgents = (await repository.listAgents()).filter((agent) => assignedAgentIds.has(agent.id));
    expect(assignedAgents).toHaveLength(2);
    expect(assignedAgents.every((agent) => agent.reputationSummary?.totalJobs === 1)).toBe(true);
    expect(assignedAgents.every((agent) => agent.reputationSummary?.approvedJobs === 1)).toBe(true);
    expect(assignedAgents.every((agent) => (agent.reputationSummary?.confidence ?? 0) > 0)).toBe(true);
    expect(assignedAgents.every((agent) => agent.reputationSummary?.onTimeRate === 1)).toBe(true);
  });

  it("rejects a manager plan that exceeds the task budget", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    const task = await repository.createTask(input);
    const result = await new DeterministicManagerPlanner().createPlan(task);
    result.plan.subtasks[0]!.maxBudget = task.budget;

    expect(() => validateManagerPlan(result.plan, task)).toThrow(/above task budget/);
  });

  it("routes a generic request and simulates permanent-agent activity without payment", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    await repository.seedAgents();
    const task = await repository.createTask({
      objective: "Research current approaches for autonomous agent payments and compare their tradeoffs.",
      expectedResult: "A sourced comparison",
      constraints: ["Use current sources"],
      budget: 20,
      currency: "TEST_USDC",
      riskProfile: "balanced",
    });
    const workflow = new WorkflowRunner(
      repository,
      new DeterministicManagerPlanner(),
      new AgentMatcher(repository),
      new ExecutorRegistry(fixtureMarketAgent, fixtureOnchainAgent, {}),
      new VerificationPlanner(),
      new VerificationNetwork(null, verificationFetch),
      new DeterministicTrustCoordinator(),
      new VerifiedManagerFinalizer(null),
      0,
    );

    await workflow.run(task.id);
    const completed = await repository.getTask(task.id);
    expect(completed?.status).toBe("Completed");
    expect(completed?.subtasks).toHaveLength(1);
    expect(completed?.subtasks[0]?.capability).toBe("general.web-research");
    expect(completed?.subtasks[0]?.agentSource).toBe("internal");
    expect(completed?.subtasks[0]?.agentName).toBe("Research & Data Analyst");
    expect(completed?.subtasks[0]?.agreedPrice).toBe(0);
    expect(completed?.subtasks[0]?.riskDecision?.action).toBe("allow");
    expect(completed?.subtasks[0]?.trustDecision?.paymentRecommendation).toBe("release");
    expect(completed?.events.some((event) => event.eventType === "internal_agent.assigned")).toBe(true);
    expect(completed?.events.some((event) => event.eventType === "payment.not_required")).toBe(true);
    expect(completed?.synthesis?.status).toBe("complete");
    expect(completed?.synthesis?.approvedSources).toHaveLength(1);
    const payments = await db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM payments");
    expect(payments.rows[0]?.count).toBe("0");
  });

  it("hires a matching specialist from the artificial marketplace", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    await repository.seedAgents();
    const task = await repository.createTask({ objective: "Review a fictional policy document for compliance gaps.", context: { simulationScenario: "success" }, budget: 20, currency: "TEST_USDC", riskProfile: "conservative" });
    const customManager: ManagerPlanner = {
      mode: "fallback",
      model: null,
      async createPlan() {
        return {
          mode: "fallback" as const,
          model: null,
          attempts: 1,
          plan: {
            goalSummary: "Hire a capability-specific compliance reviewer for the supplied request.",
            strategy: "Discover an eligible specialist and require human review for subjective acceptance.",
            budgetReserve: 10,
            assumptions: [],
            subtasks: [{
              planKey: "compliance",
              capability: "legal.compliance-review",
              title: "Review compliance requirements",
              objective: "Review the supplied material and identify compliance gaps without inventing legal facts.",
              priority: 1,
              maxBudget: 10,
              inputs: [{ key: "objective", value: task.objective }],
              dependencies: [],
              requiredOutputs: ["identified_gaps", "limitations"],
              acceptanceCriteria: ["The result addresses the supplied material", "Unverified legal conclusions are disclosed"],
              verificationMethods: ["schema_validation", "human_review"],
              delegationPolicy: { allowed: false, maxDepth: 0, maxSubagents: 0, maxBudget: 0 },
            }],
          },
        };
      },
    };
    const baseVerification = new VerificationNetwork(null, verificationFetch);
    const rejectingVerification: Pick<VerificationNetwork, "verify"> = {
      async verify(subtask, deliverable, plan) {
        const verdicts = await baseVerification.verify(subtask, deliverable, plan);
        return verdicts.map((verdict) => verdict.checkId === "requirements"
          ? { ...verdict, status: "fail" as const, score: 0, findings: [{ severity: "critical" as const, message: "Controlled negative scenario rejected the mock requirements packet." }] }
          : verdict);
      },
    };
    const workflow = new WorkflowRunner(repository, customManager, new AgentMatcher(repository), new ExecutorRegistry(fixtureMarketAgent, fixtureOnchainAgent, {}), new VerificationPlanner(), rejectingVerification, new DeterministicTrustCoordinator(), new VerifiedManagerFinalizer(null), 0);

    await workflow.run(task.id);
    const completed = await repository.getTask(task.id);
    expect(completed?.subtasks[0]?.agentSource).toBe("catalog");
    expect(completed?.subtasks[0]?.agentName).toBe("Compliance Oracle");
    expect(completed?.subtasks[0]?.riskDecision?.action).toBe("allow");
    expect(completed?.events.some((event) => event.eventType === "agent.assigned")).toBe(true);
    let demoTreasury = await repository.getDemoTreasury();
    const held = demoTreasury.escrows.find((escrow) => escrow.taskId === task.id);
    expect(held?.state).toBe("Held");
    expect(demoTreasury.accounts.find((account) => account.currency === "TEST_USDC")?.lockedBalance).toBe(7);
    await repository.openDemoDispute(held!.id, "Independent validators disagree about subjective compliance acceptance.");
    demoTreasury = await repository.getDemoTreasury();
    expect(demoTreasury.escrows.find((escrow) => escrow.id === held!.id)?.state).toBe("Disputed");
    expect(demoTreasury.ledger.some((entry) => entry.escrowId === held!.id && entry.action === "dispute")).toBe(true);
    await repository.resolveDemoDispute(held!.id, "refund", "Human resolver found that the acceptance evidence was insufficient.");
    demoTreasury = await repository.getDemoTreasury();
    expect(demoTreasury.escrows.find((escrow) => escrow.id === held!.id)?.state).toBe("Refunded");
    expect(demoTreasury.accounts.find((account) => account.currency === "TEST_USDC"))
      .toMatchObject({ availableBalance: 10000, lockedBalance: 0, paidBalance: 0 });
    expect(demoTreasury.ledger.some((entry) => entry.escrowId === held!.id && entry.action === "refund")).toBe(true);
  });

  it("returns the controlled 10-percent mock defect for one rework and releases payment after correction", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    await repository.seedAgents();
    const task = await repository.createTask({
      objective: "Review a fictional policy document for compliance gaps.",
      context: { simulationScenario: "rework" },
      budget: 20,
      currency: "TEST_USDC",
      riskProfile: "conservative",
    });
    const executors = new ExecutorRegistry(fixtureMarketAgent, fixtureOnchainAgent, {
      OPENAI_API_KEY: "configured-but-must-not-be-used",
      AGENT_EXECUTION_MODE: "simulation",
      SIMULATION_REWORK_RATE_PCT: "10",
    });
    expect(executors.status()).toMatchObject({ mode: "simulation", paidCallsAfterPlanning: false, reworkRatePct: 10 });
    const workflow = new WorkflowRunner(
      repository,
      externalComplianceManager(task.objective),
      new AgentMatcher(repository),
      executors,
      new VerificationPlanner(),
      new VerificationNetwork(null, verificationFetch),
      new DeterministicTrustCoordinator(),
      new VerifiedManagerFinalizer(null),
      0,
    );

    await workflow.run(task.id);
    const completed = await repository.getTask(task.id);
    const result = simulatedAgentOutputSchema.parse(completed?.subtasks[0]?.result);
    expect(result.simulation).toMatchObject({ attempt: 2, scenario: "corrected", issueCode: null });
    expect(completed?.subtasks[0]?.trustDecision?.paymentRecommendation).toBe("release");
    expect(completed?.subtasks[0]?.validatorVerdicts.every((verdict) => verdict.status === "pass")).toBe(true);
    expect(completed?.events.some((event) => event.eventType === "agent.rework_requested" && event.metadata.issueCode === "missing_requirement")).toBe(true);
    expect(completed?.events.some((event) => event.eventType === "agent.rework_completed" && event.metadata.approved === true)).toBe(true);
    expect(completed?.events.some((event) => event.eventType === "validator.verdict" && event.metadata.status === "fail")).toBe(true);
    expect(completed?.events.some((event) => event.eventType === "validator.verdict" && event.metadata.status === "pass")).toBe(true);
    const treasury = await repository.getDemoTreasury();
    const reworkedEscrow = treasury.escrows.find((escrow) => escrow.taskId === task.id);
    expect(reworkedEscrow?.state).toBe("Released");
    expect(reworkedEscrow?.attemptCount).toBe(2);
    expect(reworkedEscrow?.attemptsRoot).toMatch(/^0x[a-f0-9]{64}$/);
  });

  it("times out a stalled hired agent and automatically refunds its locked demo escrow", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    await repository.seedAgents();
    const task = await repository.createTask({ objective: "Review a fictional policy document for compliance gaps.", budget: 20, currency: "TEST_USDC", riskProfile: "conservative" });
    const hangingExecutors: Pick<ExecutorRegistry, "execute"> = {
      async execute() { return await new Promise<never>(() => {}); },
    };
    const workflow = new WorkflowRunner(
      repository,
      externalComplianceManager(task.objective),
      new AgentMatcher(repository),
      hangingExecutors,
      new VerificationPlanner(),
      new VerificationNetwork(null, verificationFetch),
      new DeterministicTrustCoordinator(),
      new VerifiedManagerFinalizer(null),
      0,
      undefined,
      5,
    );

    await expect(workflow.run(task.id)).rejects.toThrow(/execution deadline/);
    const failed = await repository.getTask(task.id);
    expect(failed?.status).toBe("Failed");
    expect(failed?.subtasks[0]?.status).toBe("Failed");
    const treasury = await repository.getDemoTreasury();
    const escrow = treasury.escrows.find((item) => item.taskId === task.id);
    expect(escrow).toMatchObject({ state: "Refunded" });
    expect(escrow?.failureReason).toContain("execution");
    expect(treasury.accounts.find((account) => account.currency === "TEST_USDC")).toMatchObject({ availableBalance: 10000, lockedBalance: 0, paidBalance: 0 });
    expect(failed?.events.some((event) => event.eventType === "demo_escrow.timeout_refunded")).toBe(true);
  });

  it("holds a submitted result when the verification system fails instead of releasing payment", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    await repository.seedAgents();
    const task = await repository.createTask({ objective: "Review a fictional policy document for compliance gaps.", budget: 20, currency: "TEST_USDC", riskProfile: "conservative" });
    const brokenVerification: Pick<VerificationNetwork, "verify"> = {
      async verify() { throw new Error("Independent verifier became unavailable"); },
    };
    const workflow = new WorkflowRunner(
      repository,
      externalComplianceManager(task.objective),
      new AgentMatcher(repository),
      new ExecutorRegistry(fixtureMarketAgent, fixtureOnchainAgent, {}),
      new VerificationPlanner(),
      brokenVerification,
      new DeterministicTrustCoordinator(),
      new VerifiedManagerFinalizer(null),
      0,
    );

    await expect(workflow.run(task.id)).rejects.toThrow(/verifier became unavailable/);
    const failed = await repository.getTask(task.id);
    const treasury = await repository.getDemoTreasury();
    const escrow = treasury.escrows.find((item) => item.taskId === task.id);
    expect(failed?.status).toBe("Failed");
    expect(escrow).toMatchObject({ state: "Refunded" });
    expect(escrow?.failureReason).toContain("verification");
    expect(treasury.accounts.find((account) => account.currency === "TEST_USDC")).toMatchObject({ availableBalance: 10000, lockedBalance: 0, paidBalance: 0 });
    expect(failed?.events.some((event) => event.eventType === "demo_escrow.failure_refunded")).toBe(true);
  });

  it("routes bounded implementation work to the permanent Technical Executor without escrow", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    await repository.seedAgents();
    const task = await repository.createTask({
      objective: "Build a small API client script from the supplied specification and provide test specifications.",
      expectedResult: "A bounded technical artifact with explicit limitations",
      budget: 20,
      currency: "TEST_USDC",
      riskProfile: "balanced",
    });
    const workflow = new WorkflowRunner(
      repository,
      new DeterministicManagerPlanner(),
      new AgentMatcher(repository),
      new ExecutorRegistry(fixtureMarketAgent, fixtureOnchainAgent, {}),
      new VerificationPlanner(),
      new VerificationNetwork(null, verificationFetch),
      new DeterministicTrustCoordinator(),
      new VerifiedManagerFinalizer(null),
      0,
    );

    await workflow.run(task.id);
    const completed = await repository.getTask(task.id);
    const technical = completed?.subtasks[0];
    expect(technical?.capability).toBe("software.implementation");
    expect(technical?.agentSource).toBe("internal");
    expect(technical?.agentName).toBe("Technical Executor");
    expect(technical?.agreedPrice).toBe(0);
    expect(simulatedAgentOutputSchema.parse(technical?.result).simulation.substantiveResult).toBe(false);
    expect(completed?.events.some((event) => event.eventType === "routing.decision" && event.metadata.route === "permanent")).toBe(true);
    expect(completed?.events.some((event) => event.eventType === "payment.not_required")).toBe(true);
    const payments = await db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM payments");
    expect(payments.rows[0]?.count).toBe("0");
  });

  it("blocks assignment before execution when unsafe mainnet settlement is configured", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    await repository.seedAgents();
    const task = await repository.createTask({ objective: "Research public evidence about autonomous payments for agents.", budget: 20, currency: "TEST_USDC", riskProfile: "balanced" });
    const unsafeRisk = createRiskRuntime({ SETTLEMENT_MODE: "mainnet" });
    const workflow = new WorkflowRunner(
      repository,
      new DeterministicManagerPlanner(),
      new AgentMatcher(repository, unsafeRisk.engine),
      new ExecutorRegistry(fixtureMarketAgent, fixtureOnchainAgent, {}),
      new VerificationPlanner(),
      new VerificationNetwork(null, verificationFetch),
      new DeterministicTrustCoordinator(),
      new VerifiedManagerFinalizer(null),
      0,
    );

    await expect(workflow.run(task.id)).rejects.toThrow(/Risk Policy found no auto-approvable agent/);
    const blocked = await repository.getTask(task.id);
    expect(blocked?.status).toBe("Failed");
    expect(blocked?.subtasks[0]?.status).toBe("Pending");
    expect(blocked?.subtasks[0]?.agentId).toBeNull();
    expect(blocked?.subtasks[0]?.riskDecision?.action).toBe("block");
    expect(blocked?.subtasks[0]?.riskDecision?.checks.find((check) => check.checkId === "settlement-configuration")?.outcome).toBe("fail");
    expect(blocked?.events.some((event) => event.eventType === "agent.started")).toBe(false);
  });
});

function externalComplianceManager(objective: string): ManagerPlanner {
  return {
    mode: "fallback",
    model: null,
    async createPlan() {
      return {
        mode: "fallback" as const,
        model: null,
        attempts: 1,
        plan: {
          goalSummary: "Hire a capability-specific compliance reviewer.",
          strategy: "Hire externally and require independent verification.",
          budgetReserve: 10,
          assumptions: [],
          subtasks: [{
            planKey: "compliance",
            capability: "legal.compliance-review",
            title: "Review compliance requirements",
            objective,
            priority: 1,
            maxBudget: 10,
            inputs: [{ key: "objective", value: objective }],
            dependencies: [],
            requiredOutputs: ["identified_gaps", "limitations"],
            acceptanceCriteria: ["The result addresses the supplied material", "Unverified legal conclusions are disclosed"],
            verificationMethods: ["schema_validation", "human_review"],
            delegationPolicy: { allowed: false, maxDepth: 0, maxSubagents: 0, maxBudget: 0 },
          }],
        },
      };
    },
  };
}

// Keep freshness validation deterministic as the calendar advances.
const fetchedAt = new Date().toISOString();
const tokenUrl = "https://api.geckoterminal.com/api/v2/networks/eth/tokens/0x1111111111111111111111111111111111111111?include=top_pools";
const fixtureResult: MarketAnalysis = marketAnalysisSchema.parse({
  schemaVersion: "1.0",
  dataProvider: "GeckoTerminal",
  analysisMode: "deterministic",
  model: null,
  token: {
    network: "ethereum",
    contractAddress: input.contractAddress,
    name: "Fixture Token",
    symbol: "FIX",
  },
  metrics: {
    priceUsd: sourced(1),
    marketCapUsd: sourced(10_000_000),
    fdvUsd: sourced(12_000_000),
    volume24hUsd: sourced(500_000),
    liquidityUsd: sourced(2_000_000),
    priceChange24hPct: sourced(2, "percent"),
  },
  priceHistory: {
    periodDays: 7,
    startPriceUsd: 0.95,
    endPriceUsd: 1,
    changePct: 5.263,
    candleCount: 8,
    source: { provider: "GeckoTerminal", url: tokenUrl, fetchedAt },
  },
  tradingPairs: [],
  assessment: {
    summary: "Fixture token has observable market data for the workflow integration test.",
    riskLevel: "low",
    riskScore: 15,
    confidence: 0.8,
    signals: [{
      severity: "info",
      title: "Observable market",
      explanation: "Fixture market data is available for deterministic testing.",
      evidenceUrls: [tokenUrl],
    }],
  },
  dataGaps: [],
  sources: [{ provider: "GeckoTerminal", url: tokenUrl, fetchedAt }],
  completedAt: fetchedAt,
});

const fixtureMarketAgent: MarketAnalyst = {
  mode: "fallback",
  model: null,
  async analyze() {
    return {
      result: fixtureResult,
      mode: "fallback",
      model: null,
      raw: {
        provider: "GeckoTerminal",
        networkId: "eth",
        contractAddress: input.contractAddress,
        fetchedAt,
        sourceUrls: [tokenUrl],
        tokenResponse: { fixture: true },
        ohlcvResponse: { fixture: true },
        ohlcvError: null,
      },
    };
  },
};

const rpcUrl = "https://ethereum-rpc.publicnode.com";
const fixtureOnchainResult: OnchainAnalysis = onchainAnalysisSchema.parse({
  schemaVersion: "1.0",
  dataProviders: ["EVM JSON-RPC"],
  analysisMode: "deterministic",
  model: null,
  token: {
    network: "ethereum",
    contractAddress: input.contractAddress,
    name: "Fixture Token",
    symbol: "FIX",
    decimals: 18,
    totalSupplyRaw: "1000000000000000000000000",
    totalSupplyFormatted: "1000000.0",
  },
  contract: {
    hasCode: true,
    bytecodeSize: 2000,
    sourceVerification: "unavailable",
    contractName: null,
    compilerVersion: null,
    source: onchainSource(),
  },
  control: {
    ownerAddress: null,
    ownerCheck: "unavailable",
    proxyDetected: false,
    proxyStandard: "none",
    implementationAddress: null,
    adminAddress: null,
    paused: null,
    source: onchainSource(),
  },
  holders: {
    status: "unavailable",
    holderCount: null,
    topHolders: [],
    top10SharePct: null,
    source: onchainSource(),
  },
  recentSupplyEvents: {
    status: "available",
    lookbackBlocks: 20000,
    mintEvents: 0,
    burnEvents: 0,
    source: onchainSource(),
  },
  assessment: {
    summary: "Fixture token has reproducible RPC evidence for the workflow integration test.",
    riskLevel: "medium",
    riskScore: 34,
    confidence: 0.66,
    findings: [{
      severity: "warning",
      title: "Explorer enrichment unavailable",
      explanation: "Fixture deliberately omits explorer enrichment for deterministic testing.",
      evidenceUrls: [rpcUrl],
    }],
  },
  dataGaps: ["Etherscan enrichment is not configured."],
  sources: [onchainSource()],
  completedAt: fetchedAt,
});

const fixtureOnchainAgent: OnchainAnalyst = {
  mode: "fallback",
  model: null,
  async analyze() {
    return {
      result: fixtureOnchainResult,
      mode: "fallback",
      model: null,
      raw: {
        providers: ["EVM JSON-RPC"],
        network: "ethereum",
        chainId: 1,
        contractAddress: input.contractAddress,
        fetchedAt,
        blockNumber: 20_000_000,
        sourceUrls: [rpcUrl],
        rpcCalls: [{ method: "eth_getCode", params: [input.contractAddress, "latest"], result: "0x1234", error: null }],
        explorer: { configured: false, sourceResponse: null, sourceError: null, holdersResponse: null, holdersError: null },
      },
    };
  },
};

function sourced(value: number, unit = "USD") {
  return {
    value,
    unit,
    source: { provider: "GeckoTerminal" as const, url: tokenUrl, fetchedAt },
    note: null,
  };
}

function onchainSource() {
  return { provider: "EVM JSON-RPC" as const, url: rpcUrl, fetchedAt, blockNumber: 20_000_000 };
}

const verificationFetch = (async (_input: string | URL | Request, init?: RequestInit) => {
  if (init?.method === "POST") return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x1234" }), { status: 200, headers: { "content-type": "application/json" } });
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
