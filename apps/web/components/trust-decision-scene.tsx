"use client";

import { useEffect } from "react";
import { Check, Fingerprint, ScanLine, ShieldCheck, Signature, UsersRound, WalletCards } from "lucide-react";
import styles from "./trust-decision-scene.module.css";

export const bootsTrustDecisionChecks = [
  { title: "Validator signatures", detail: "Every sealed verdict has a valid signer", icon: Signature },
  { title: "Quorum and independence", detail: "Required validator branches responded independently", icon: UsersRound },
  { title: "Critical check results", detail: "No critical verification check failed", icon: ShieldCheck },
  { title: "Evidence consistency", detail: "Verdicts match the committed evidence and hashes", icon: Fingerprint },
  { title: "Settlement policy", detail: "The verified result is eligible for release", icon: WalletCards },
] as const;

export const alloTrustDecisionChecks = [
  { title: "Human approval", detail: "The collection has an explicit human review decision", icon: Signature },
  { title: "Version match", detail: "Approval matches the current submission fingerprint", icon: Fingerprint },
  { title: "Review history", detail: "The original submission and revisions are retained", icon: UsersRound },
  { title: "No open correction", detail: "No requested design changes remain unresolved", icon: ShieldCheck },
  { title: "Settlement policy", detail: "The approved collection is eligible for simulated release", icon: WalletCards },
] as const;

const outcomes = ["Blocked", "Approved", "Human Review", "Failed"] as const;

export function TrustDecisionScene({ status, checkedCount, paused, onPresentationComplete, allo = false, requiredStep, onContinue }: {
  allo?: boolean;
  requiredStep?: string;
  onContinue?: () => void;
  status: "idle" | "running" | "complete";
  checkedCount: number;
  paused: boolean;
  onPresentationComplete: () => void;
}) {
  const checks = allo ? alloTrustDecisionChecks : bootsTrustDecisionChecks;
  const blocked = allo && status === "idle";
  const complete = status === "complete";
  const confirmed = complete ? checks.length : Math.min(checkedCount, checks.length);
  useEffect(() => {
    if (!complete) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finishWithoutMotion = () => { if (media.matches) onPresentationComplete(); };
    finishWithoutMotion();
    media.addEventListener("change", finishWithoutMotion);
    return () => media.removeEventListener("change", finishWithoutMotion);
  }, [complete, onPresentationComplete]);
  return (
    <section className={`${styles.scene} ${complete ? styles.complete : ""} ${paused ? styles.paused : ""}`} data-trust-status={status} data-allo-stage={allo ? 13 : undefined} aria-label="Trust decision based on completed verification">
      <header className={styles.heading}>
        <span>Trust coordinator</span>
        <h2>The final trust check</h2>
        <p>{allo ? "Matching human approval to the submitted collection and its review history." : "Turning sealed validator verdicts into a decision the system can act on."}</p>
      </header>

      <div className={styles.completionRow} aria-hidden={!complete}>
        <span className={styles.completionPill}><Check size={14} />Completed<span>{confirmed} / {checks.length} checks</span></span>
      </div>
      <div className={styles.review} aria-hidden={complete}>
        <div className={styles.reviewInner}>
          <div className={`${styles.decision} ${complete ? styles.approved : ""}`}>
            <div className={styles.seal} aria-hidden="true">
              {complete ? <ShieldCheck size={28} strokeWidth={1.5} /> : <ScanLine size={28} strokeWidth={1.5} />}
            </div>
            <div className={styles.decisionCopy}>
              <strong>{complete ? "All checks verified" : confirmed === checks.length ? "Finalizing the decision" : blocked ? "Awaiting human approval" : "Review in progress"}</strong>
              <p>{allo ? "The approved collection must satisfy every criterion below." : "The evidence must satisfy every criterion below."}</p>
            </div>
          </div>

          <div className={styles.checkHeading}>
            <h3>Decision criteria</h3>
            <span aria-label={`${confirmed} of ${checks.length} checks confirmed`}><b>{confirmed}</b> / {checks.length}</span>
          </div>
          <ol className={styles.checks}>
            {checks.map((check, index) => {
              const done = index < confirmed;
              const active = !complete && status === "running" && index === confirmed;
              const Icon = done ? Check : check.icon;
              return (
                <li key={check.title} data-state={done ? "confirmed" : active ? "checking" : "pending"} aria-current={active ? "step" : undefined}>
                  <span className={styles.checkIcon} aria-hidden="true"><Icon size={16} strokeWidth={done ? 2 : 1.6} /></span>
                  <div className={styles.checkCopy}><strong>{check.title}</strong><p>{check.detail}</p></div>
                  <span className={styles.checkState}>{done ? "Verified" : active ? "Checking" : "Pending"}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <footer className={styles.footer}>
        <span className={styles.outcomesLabel}>Possible decisions</span>
        <div className={styles.outcomes} onAnimationEnd={event => {
          if (complete && event.target === event.currentTarget) onPresentationComplete();
        }}>
          {outcomes.map(outcome => <div className={styles.outcomeSlot} key={outcome} data-selected={complete && outcome === "Approved"} aria-hidden={complete && outcome !== "Approved"}>
            <span className={styles.outcome}><Check className={styles.outcomeCheck} size={22} aria-hidden="true" />{outcome}</span>
          </div>)}
        </div>
        <p className={styles.resultNote} role="status" aria-live="polite">{complete ? <><strong>{allo ? "Collection approved for release" : "Verification passed"}</strong>{allo ? "Simulated release of 10 TEST_USDC authorized. Funds stay in escrow until the release step." : "Escrow release authorized. Funds stay in escrow until the release step."}</> : "Funds stay in escrow while the trust decision is being made."}</p>
        {blocked && onContinue ? <div className={styles.pending}><span>Continue with {requiredStep}.</span><button onClick={onContinue}>Continue</button></div> : null}
      </footer>
    </section>
  );
}
