import { randomUUID } from "node:crypto";
import {
  riskDecisionSchema,
  type Agent,
  type RiskDecision,
  type RiskProfile,
  type Subtask,
  type Task,
} from "@pandamesh/shared";

const walletPattern = /^0x[a-fA-F0-9]{40}$/;

interface RiskLimits {
  minimumReputation: number;
  maxSingleAgentShare: number;
  maxExternalCommitmentShare: number;
}

export interface RiskPolicyConfig {
  allowedCurrencies: Array<"TEST_USDC" | "TEST_EURC">;
  maxTaskBudget: number;
  maxEscrowHours: number;
  settlementMode: "simulation" | "testnet";
  settlementNetwork: "base-sepolia";
  unsafeSettlementConfiguration: string | null;
}

export interface RiskRuntimeStatus {
  ready: boolean;
  mode: "deterministic";
  policyVersion: "1.0";
  settlementMode: "simulation" | "testnet";
  settlementNetwork: "base-sepolia";
  message: string;
}

export interface PaymentIntent {
  action: "escrow_lock" | "escrow_release" | "escrow_refund" | "direct_transfer";
  network: "base-sepolia" | "base" | "ethereum";
  currency: "TEST_USDC" | "TEST_EURC" | "USDC" | "EURC";
  amount: number;
  recipient: string;
  escrowId: string | null;
}

export interface PaymentIntentDecision {
  allowed: boolean;
  decisionId: string;
  checks: Array<{ checkId: string; passed: boolean; explanation: string }>;
  summary: string;
}

const profileLimits: Record<RiskProfile, RiskLimits> = {
  conservative: { minimumReputation: 0.5, maxSingleAgentShare: 0.5, maxExternalCommitmentShare: 0.8 },
  balanced: { minimumReputation: 0.45, maxSingleAgentShare: 0.65, maxExternalCommitmentShare: 0.9 },
  aggressive: { minimumReputation: 0.35, maxSingleAgentShare: 0.8, maxExternalCommitmentShare: 1 },
};

export function createRiskRuntime(environment: NodeJS.ProcessEnv = process.env): { engine: RiskPolicyEngine; status: RiskRuntimeStatus } {
  const requestedMode = environment.SETTLEMENT_MODE ?? "simulation";
  const unsafeSettlementConfiguration = requestedMode === "simulation" || requestedMode === "testnet" ? null : requestedMode;
  const settlementMode = requestedMode === "testnet" ? "testnet" : "simulation";
  const requestedCurrencies = parseCurrencies(environment.RISK_ALLOWED_CURRENCIES);
  const allowedCurrencies = settlementMode === "testnet"
    ? requestedCurrencies.filter((currency): currency is "TEST_USDC" => currency === "TEST_USDC")
    : requestedCurrencies;
  const config: RiskPolicyConfig = {
    allowedCurrencies: allowedCurrencies.length > 0 ? allowedCurrencies : ["TEST_USDC"],
    maxTaskBudget: positiveNumber(environment.RISK_MAX_TASK_BUDGET, 1000),
    maxEscrowHours: positiveNumber(environment.RISK_MAX_ESCROW_HOURS, 168),
    settlementMode,
    settlementNetwork: "base-sepolia",
    unsafeSettlementConfiguration,
  };
  return {
    engine: new RiskPolicyEngine(config),
    status: {
      ready: unsafeSettlementConfiguration === null,
      mode: "deterministic",
      policyVersion: "1.0",
      settlementMode,
      settlementNetwork: "base-sepolia",
      message: unsafeSettlementConfiguration
        ? `Unsafe settlement mode ${unsafeSettlementConfiguration} requested; every assignment will be blocked`
        : `Deterministic pre-hire policy active; ${settlementMode} settlement restricted to Base Sepolia escrow`,
    },
  };
}

export class RiskPolicyEngine {
  constructor(private readonly config: RiskPolicyConfig = defaultConfig()) {}

  evaluateAssignment(task: Task, subtask: Subtask, agent: Agent, currentlyCommitted: number): RiskDecision {
    const limits = profileLimits[task.riskProfile];
    const external = agent.source !== "internal";
    const projectedCommitment = currentlyCommitted + agent.price;
    const agentShare = task.budget > 0 ? agent.price / task.budget : 1;
    const commitmentShare = task.budget > 0 ? projectedCommitment / task.budget : 1;
    const remainingHours = task.deadline ? (Date.parse(task.deadline) - Date.now()) / 3_600_000 : null;
    const checks: RiskDecision["checks"] = [
      check("settlement-configuration", this.config.unsafeSettlementConfiguration ? "fail" : "pass", "blocker",
        this.config.unsafeSettlementConfiguration ? "Mainnet or unknown settlement configuration is prohibited." : "Settlement is restricted to simulation or Base Sepolia testnet escrow.",
        this.config.unsafeSettlementConfiguration ?? this.config.settlementMode, "simulation|testnet"),
      check("task-budget-limit", task.budget <= this.config.maxTaskBudget ? "pass" : "fail", "blocker",
        task.budget <= this.config.maxTaskBudget ? "Task budget is within the global policy limit." : "Task budget exceeds the global policy limit.",
        String(task.budget), String(this.config.maxTaskBudget)),
      check("currency-allowlist", this.config.allowedCurrencies.includes(task.currency) ? "pass" : "fail", "blocker",
        this.config.allowedCurrencies.includes(task.currency) ? "Settlement currency is allowlisted." : "Settlement currency is not allowlisted.",
        task.currency, this.config.allowedCurrencies.join(",")),
      check("subtask-price", agent.price >= 0 && agent.price <= subtask.maxBudget ? "pass" : "fail", "blocker",
        agent.price <= subtask.maxBudget ? "Agent price fits the frozen subtask budget." : "Agent price exceeds the frozen subtask budget.",
        String(agent.price), String(subtask.maxBudget)),
      check("total-commitment", projectedCommitment <= task.budget ? "pass" : "fail", "blocker",
        projectedCommitment <= task.budget ? "Projected assignments remain within the task budget." : "Projected assignments exceed the task budget.",
        String(projectedCommitment), String(task.budget)),
      check("single-agent-exposure", !external || agentShare <= limits.maxSingleAgentShare ? "pass" : "fail", "blocker",
        !external || agentShare <= limits.maxSingleAgentShare ? "Single-agent exposure is within the selected risk profile." : "Single-agent exposure is too large for the selected risk profile.",
        agentShare.toFixed(4), limits.maxSingleAgentShare.toFixed(4)),
      check("external-commitment-exposure", !external || commitmentShare <= limits.maxExternalCommitmentShare ? "pass" : "fail", "blocker",
        !external || commitmentShare <= limits.maxExternalCommitmentShare ? "External commitments remain within the policy share." : "External commitments exceed the policy share.",
        commitmentShare.toFixed(4), limits.maxExternalCommitmentShare.toFixed(4)),
      check("agent-reputation", !external || agent.reputation >= limits.minimumReputation ? "pass" : "review", "warning",
        !external || agent.reputation >= limits.minimumReputation ? "Agent reputation satisfies the selected risk profile." : "Agent reputation requires human approval.",
        agent.reputation.toFixed(4), limits.minimumReputation.toFixed(4)),
      check("payout-wallet", !external || Boolean(agent.walletAddress && walletPattern.test(agent.walletAddress)) ? "pass" : "fail", "blocker",
        !external || Boolean(agent.walletAddress && walletPattern.test(agent.walletAddress)) ? "A syntactically valid payout wallet is registered." : "External agents require a valid EVM payout wallet.",
        agent.walletAddress, external ? "0x + 40 hex characters" : "not required for internal agents"),
      check("escrow-window", remainingHours === null || (remainingHours > 0 && remainingHours <= this.config.maxEscrowHours) ? "pass" : remainingHours !== null && remainingHours > this.config.maxEscrowHours ? "review" : "fail", remainingHours !== null && remainingHours <= 0 ? "blocker" : "warning",
        remainingHours === null ? "No explicit deadline; the escrow adapter will apply its bounded default window." : remainingHours > 0 && remainingHours <= this.config.maxEscrowHours ? "Requested deadline fits the escrow window." : remainingHours <= 0 ? "Task deadline has already passed." : "Requested escrow window requires human approval.",
        remainingHours === null ? null : remainingHours.toFixed(2), String(this.config.maxEscrowHours)),
    ];
    const hasBlocker = checks.some((item) => item.outcome === "fail" && item.severity === "blocker");
    const needsReview = checks.some((item) => item.outcome === "review");
    const action = hasBlocker ? "block" : needsReview ? "human_review" : "allow";
    const riskScore = Math.min(100, checks.reduce((score, item) => score + (item.outcome === "fail" ? item.severity === "blocker" ? 50 : 25 : item.outcome === "review" ? 15 : 0), 0));
    return riskDecisionSchema.parse({
      schemaVersion: "1.0",
      policyVersion: "1.0",
      taskId: task.id,
      subtaskId: subtask.id,
      agentId: agent.id,
      action,
      riskScore,
      checks,
      policySnapshot: { ...this.config, unsafeSettlementConfiguration: undefined, ...limits },
      summary: action === "allow" ? `${agent.name} passed deterministic pre-hire risk policy.` : action === "human_review" ? `${agent.name} requires human approval before assignment.` : `${agent.name} was blocked by deterministic pre-hire risk policy.`,
      createdAt: new Date().toISOString(),
    });
  }

  evaluatePaymentIntent(intent: PaymentIntent): PaymentIntentDecision {
    const checks = [
      paymentCheck("escrow-only", intent.action !== "direct_transfer", "Direct transfers are prohibited; funds must move through escrow."),
      paymentCheck("testnet-only", intent.network === "base-sepolia", "Only Base Sepolia settlement is allowed."),
      paymentCheck("test-token-only", this.config.allowedCurrencies.includes(intent.currency as "TEST_USDC" | "TEST_EURC"), "Only allowlisted test stablecoins are allowed."),
      paymentCheck("positive-amount", Number.isFinite(intent.amount) && intent.amount > 0 && intent.amount <= this.config.maxTaskBudget, "Payment amount must be positive and within the global limit."),
      paymentCheck("recipient-wallet", walletPattern.test(intent.recipient), "A valid EVM recipient wallet is required."),
      paymentCheck("escrow-identity", Boolean(intent.escrowId), "An escrow identifier is required for every settlement action."),
      paymentCheck("safe-configuration", this.config.unsafeSettlementConfiguration === null, "Unsafe settlement configuration blocks every transaction."),
    ];
    const allowed = checks.every((item) => item.passed);
    return { allowed, decisionId: randomUUID(), checks, summary: allowed ? "Payment intent is allowed by deterministic escrow policy." : "Payment intent is blocked by deterministic escrow policy." };
  }
}

function check(checkId: string, outcome: "pass" | "fail" | "review", severity: "info" | "warning" | "blocker", explanation: string, actual: string | null, limit: string | null): RiskDecision["checks"][number] {
  return { checkId, outcome, severity, explanation, actual, limit };
}

function paymentCheck(checkId: string, passed: boolean, rule: string) { return { checkId, passed, explanation: passed ? rule.replace(/prohibited|Only|must|required|blocks/, "Policy condition satisfied:") : rule }; }
function positiveNumber(value: string | undefined, fallback: number): number { const parsed = Number(value); return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback; }
function parseCurrencies(value: string | undefined): Array<"TEST_USDC" | "TEST_EURC"> {
  const parsed = (value ?? "TEST_USDC,TEST_EURC").split(",").map((item) => item.trim()).filter((item): item is "TEST_USDC" | "TEST_EURC" => item === "TEST_USDC" || item === "TEST_EURC");
  return parsed.length ? [...new Set(parsed)] : ["TEST_USDC", "TEST_EURC"];
}
function defaultConfig(): RiskPolicyConfig { return { allowedCurrencies: ["TEST_USDC", "TEST_EURC"], maxTaskBudget: 1000, maxEscrowHours: 168, settlementMode: "simulation", settlementNetwork: "base-sepolia", unsafeSettlementConfiguration: null }; }
