import { describe, expect, it } from "vitest";
import { calculateReputation, type ReputationObservation } from "./reputation.js";

describe("agent reputation", () => {
  it("uses a prior so one successful job cannot manufacture a perfect reputation", () => {
    const summary = calculateReputation([observation({ outcome: "approved", validatorScore: 1, approvalRating: 100 })]);

    expect(summary.reliabilityScore).toBe(0.76);
    expect(summary.acceptanceRate).toBe(1);
    expect(summary.confidence).toBe(0.1813);
  });

  it("penalizes failures, refunds, timeouts and unresolved disputes", () => {
    const summary = calculateReputation([
      observation({ outcome: "approved", validatorScore: 0.9, approvalRating: 90 }),
      observation({ outcome: "refunded", validatorScore: 0.8 }),
      observation({ outcome: "timed_out", validatorScore: null }),
      observation({ outcome: "failed", validatorScore: null }),
      observation({ outcome: "disputed", validatorScore: 0.7, disputed: true }),
    ]);

    expect(summary).toMatchObject({
      totalJobs: 5,
      approvedJobs: 1,
      refundedJobs: 1,
      timedOutJobs: 1,
      failedJobs: 1,
      disputedJobs: 1,
      acceptanceRate: 0.2,
    });
    expect(summary.reliabilityScore).toBeLessThan(0.5);
  });

  it("measures actual delivery time independently from the declared estimate", () => {
    const summary = calculateReputation([
      observation({ outcome: "approved", startedAt: new Date("2026-01-01T00:00:00Z"), deliveredAt: new Date("2026-01-01T00:01:00Z"), expectedSeconds: 60 }),
      observation({ outcome: "approved", startedAt: new Date("2026-01-01T00:00:00Z"), deliveredAt: new Date("2026-01-01T00:03:00Z"), expectedSeconds: 60 }),
    ]);

    expect(summary.onTimeRate).toBe(0.5);
    expect(summary.averageCompletionSeconds).toBe(120);
  });
});

function observation(overrides: Partial<ReputationObservation>): ReputationObservation {
  return {
    outcome: "approved",
    validatorScore: 0.8,
    approvalRating: 80,
    amount: 10,
    expectedSeconds: 60,
    startedAt: null,
    deliveredAt: null,
    disputed: false,
    ...overrides,
  };
}
