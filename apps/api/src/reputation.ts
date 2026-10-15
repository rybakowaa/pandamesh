import type { Agent } from "@pandamesh/shared";

export type ReputationOutcome = "pending" | "approved" | "held" | "disputed" | "refunded" | "timed_out" | "failed";

export interface ReputationObservation {
  outcome: ReputationOutcome;
  validatorScore: number | null;
  approvalRating: number | null;
  amount: number;
  expectedSeconds: number;
  startedAt: Date | null;
  deliveredAt: Date | null;
  disputed: boolean;
}

export function calculateReputation(
  observations: ReputationObservation[],
  prior = 0.7,
): NonNullable<Agent["reputationSummary"]> {
  const jobs = observations.filter((item) => item.outcome !== "pending");
  const count = (outcome: ReputationOutcome) => jobs.filter((item) => item.outcome === outcome).length;
  const approvedJobs = count("approved");
  const heldJobs = count("held");
  const refundedJobs = count("refunded");
  const timedOutJobs = count("timed_out");
  const failedJobs = count("failed");
  const disputedJobs = jobs.filter((item) => item.disputed || item.outcome === "disputed").length;
  const scored = jobs.filter((item) => item.validatorScore !== null);
  const completed = jobs.flatMap((item) => item.startedAt && item.deliveredAt
    ? [{ seconds: Math.max(0, (item.deliveredAt.getTime() - item.startedAt.getTime()) / 1_000), expected: item.expectedSeconds }]
    : []);
  const quality = jobs.reduce((sum, item) => sum + outcomeQuality(item), 0);
  const priorStrength = 4;
  const reliabilityScore = round4((prior * priorStrength + quality) / (priorStrength + jobs.length));

  return {
    totalJobs: jobs.length,
    approvedJobs,
    heldJobs,
    refundedJobs,
    timedOutJobs,
    failedJobs,
    disputedJobs,
    averageValidatorScore: scored.length ? round4(scored.reduce((sum, item) => sum + item.validatorScore!, 0) / scored.length) : null,
    totalEarned: roundMoney(jobs.filter((item) => item.outcome === "approved").reduce((sum, item) => sum + item.amount, 0)),
    acceptanceRate: jobs.length ? round4(approvedJobs / jobs.length) : null,
    onTimeRate: completed.length ? round4(completed.filter((item) => item.seconds <= item.expected * 1.25).length / completed.length) : null,
    averageCompletionSeconds: completed.length ? Math.round(completed.reduce((sum, item) => sum + item.seconds, 0) / completed.length) : null,
    reliabilityScore,
    confidence: round4(1 - Math.exp(-jobs.length / 5)),
  };
}

function outcomeQuality(item: ReputationObservation): number {
  const validator = clamp(item.validatorScore ?? 0);
  const approval = clamp((item.approvalRating ?? Math.round(validator * 100)) / 100);
  if (item.outcome === "approved") {
    const verified = validator * 0.65 + approval * 0.35;
    return clamp(item.disputed ? Math.min(verified, 0.75) : verified);
  }
  if (item.outcome === "held") return Math.min(validator, 0.45);
  if (item.outcome === "disputed") return Math.min(validator, 0.35);
  if (item.outcome === "refunded") return Math.min(validator, 0.15);
  if (item.outcome === "failed") return 0.05;
  return 0;
}

function clamp(value: number): number { return Math.max(0, Math.min(1, value)); }
function round4(value: number): number { return Math.round(value * 10_000) / 10_000; }
function roundMoney(value: number): number { return Math.round(value * 1_000_000) / 1_000_000; }
