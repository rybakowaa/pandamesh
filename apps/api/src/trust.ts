import {
  trustDecisionSchema,
  type TrustDecision,
  type ValidatorVerdict,
  type VerificationPlan,
} from "@pandamesh/shared";

export interface TrustCoordinator {
  readonly name: string;
  decide(plan: VerificationPlan, verdicts: ValidatorVerdict[]): TrustDecision;
}

export class DeterministicTrustCoordinator implements TrustCoordinator {
  readonly name = "PandaMesh Trust Coordinator";

  decide(plan: VerificationPlan, verdicts: ValidatorVerdict[]): TrustDecision {
    const plannedById = new Map(plan.checks.map((check) => [check.checkId, check]));
    const seen = new Set<string>();
    const duplicateCheckIds = new Set<string>();
    const invalidVerdicts: ValidatorVerdict[] = [];
    const validVerdicts: ValidatorVerdict[] = [];
    const arbitrationVerdicts: ValidatorVerdict[] = [];
    for (const verdict of verdicts) {
      const authorizedArbitration = plan.approvalPolicy.disagreement === "third_validator"
        && verdict.subtaskId === plan.subtaskId
        && verdict.checkId === "disagreement-arbitration"
        && verdict.validatorId === "verification-arbitrator"
        && verdict.capability === "verification.disagreement-arbitration"
        && verdict.level === 3
        && verdict.branch === "external";
      if (authorizedArbitration) {
        arbitrationVerdicts.push(verdict);
        continue;
      }
      const check = plannedById.get(verdict.checkId);
      const boundToPlan = check
        && verdict.subtaskId === plan.subtaskId
        && verdict.level === check.level
        && verdict.branch === check.branch
        && verdict.capability === check.capability
        && verdict.critical === check.critical;
      if (!boundToPlan) {
        invalidVerdicts.push(verdict);
        continue;
      }
      if (seen.has(verdict.checkId)) duplicateCheckIds.add(verdict.checkId);
      seen.add(verdict.checkId);
      validVerdicts.push(verdict);
    }

    const plannedRequired = plan.checks.filter((check) => check.required);
    const verdictByCheck = new Map<string, ValidatorVerdict>();
    for (const verdict of validVerdicts) {
      const existing = verdictByCheck.get(verdict.checkId);
      if (!existing || verdictRisk(verdict.status) > verdictRisk(existing.status)) verdictByCheck.set(verdict.checkId, verdict);
    }
    const missing = plannedRequired.filter((check) => !verdictByCheck.has(check.checkId));
    const critical = plan.checks.filter((check) => check.critical).flatMap((check) => verdictByCheck.get(check.checkId) ?? []);
    const criticalFailure = critical.some((verdict) => verdict.status === "fail");
    const criticalUnresolved = critical.some((verdict) => ["unknown", "needs_human_review"].includes(verdict.status)) || missing.some((check) => check.critical);
    const internalCritical = plan.checks.filter((check) => check.critical && check.branch === "internal");
    const externalCritical = plan.checks.filter((check) => check.critical && check.branch === "external");
    const internalConfirmed = internalCritical.length > 0 && internalCritical.every((check) => verdictByCheck.get(check.checkId)?.status === "pass");
    const externalConfirmed = externalCritical.length > 0 && externalCritical.every((check) => verdictByCheck.get(check.checkId)?.status === "pass");
    const requiredVerdicts = plannedRequired.flatMap((check) => verdictByCheck.get(check.checkId) ?? []);
    const weightFor = (verdict: ValidatorVerdict) => plannedById.get(verdict.checkId)?.critical ? 2 : 1;
    const totalWeight = requiredVerdicts.reduce((sum, verdict) => sum + weightFor(verdict), 0);
    const weightedScore = totalWeight
      ? requiredVerdicts.reduce((sum, verdict) => sum + verdict.score * weightFor(verdict), 0) / totalWeight
      : 0;
    const weightedConfidence = totalWeight
      ? requiredVerdicts.reduce((sum, verdict) => sum + verdict.confidence * weightFor(verdict), 0) / totalWeight
      : 0;
    const completeness = plannedRequired.length > 0 ? requiredVerdicts.length / plannedRequired.length : 0;
    const threshold = Math.round(plan.approvalPolicy.minimumScore * 100);
    const components = {
      verification: Math.round(weightedScore * 100),
      evidenceConfidence: Math.round(weightedConfidence * 100),
      completeness: Math.round(completeness * 100),
    };
    const total = Math.round(components.verification * 0.5 + components.evidenceConfidence * 0.3 + components.completeness * 0.2);
    const hardBlockers: Array<{ code: string; message: string }> = [];
    if (invalidVerdicts.length > 0) hardBlockers.push({ code: "invalid_verdict_binding", message: `${invalidVerdicts.length} verdict(s) do not match the frozen verification plan.` });
    if (arbitrationVerdicts.length > 1) hardBlockers.push({ code: "duplicate_arbitration_verdict", message: "More than one arbitration verdict was submitted." });
    if (duplicateCheckIds.size > 0) hardBlockers.push({ code: "duplicate_validator_verdict", message: `Duplicate verdicts detected for: ${[...duplicateCheckIds].join(", ")}.` });
    if (missing.length > 0) hardBlockers.push({ code: "missing_required_check", message: `Missing required checks: ${missing.map((check) => check.checkId).join(", ")}.` });
    if (criticalFailure) hardBlockers.push({ code: "critical_check_failed", message: "At least one critical check failed." });
    if (criticalUnresolved) hardBlockers.push({ code: "critical_check_unresolved", message: "At least one critical check is unknown or requires human review." });
    if (!internalConfirmed) hardBlockers.push({ code: "internal_branch_unconfirmed", message: "The internal critical verification branch is not fully confirmed." });
    if (!externalConfirmed) hardBlockers.push({ code: "external_branch_unconfirmed", message: "The external critical verification branch is not fully confirmed." });
    if (weightedScore < plan.approvalPolicy.minimumScore) hardBlockers.push({ code: "verification_below_threshold", message: `Verification score ${components.verification} is below ${threshold}.` });
    if (total < threshold) hardBlockers.push({ code: "approval_rating_below_threshold", message: `Approval Rating ${total} is below ${threshold}.` });
    const warnings: string[] = [];
    const nonCriticalProblems = requiredVerdicts.filter((verdict) => !verdict.critical && verdict.status !== "pass");
    if (nonCriticalProblems.length > 0) warnings.push(`${nonCriticalProblems.length} non-critical check(s) did not pass.`);
    if (components.evidenceConfidence < 70) warnings.push("Validator evidence confidence is below 70.");
    if (arbitrationVerdicts.length > 0) warnings.push("Internal and external validators disagreed; an arbitrator was invoked.");
    const approved = hardBlockers.length === 0;
    const paymentRecommendation = approved ? "release" as const
      : criticalFailure ? "hold" as const
        : invalidVerdicts.length > 0 || duplicateCheckIds.size > 0 ? "hold" as const
          : criticalUnresolved || missing.length > 0 || !internalConfirmed || !externalConfirmed || total < threshold ? "human_review" as const
          : "hold" as const;
    const checks = validVerdicts.slice(0, 12).map((verdict) => ({
      name: `${verdict.branch}:${verdict.checkId}`,
      passed: verdict.status === "pass",
      explanation: verdict.findings[0]?.message ?? `${verdict.validatorId} returned ${verdict.status}`,
    }));
    if (checks.length === 0) checks.push({ name: "validator_network", passed: false, explanation: "No independent validator verdicts were recorded." });
    return trustDecisionSchema.parse({
      approved,
      score: Math.round(weightedScore * 100) / 100,
      checks,
      paymentRecommendation,
      approvalRating: { total, threshold, components, hardBlockers, warnings },
      summary: approved
        ? `Approval Rating ${total}/100 passed the ${threshold} threshold; all frozen critical checks passed across both branches.`
        : criticalFailure
          ? `Approval Rating ${total}/100. A critical validator rejected the deliverable, so payment remains held.`
          : `Approval Rating ${total}/100 did not clear the ${threshold} threshold and all hard gates; payment remains held.`,
    });
  }
}

function verdictRisk(status: ValidatorVerdict["status"]): number {
  if (status === "fail") return 3;
  if (status === "needs_human_review") return 2;
  if (status === "unknown") return 1;
  return 0;
}

export function createTrustRuntime(): { coordinator: TrustCoordinator; status: { ready: true; mode: "deterministic"; name: string; message: string } } {
  const coordinator = new DeterministicTrustCoordinator();
  return { coordinator, status: { ready: true, mode: "deterministic", name: coordinator.name, message: "Aggregates sealed internal and external verdicts; cannot override failed critical checks" } };
}
