"use client";

import Image from "next/image";
import { ArrowUpRight, Check, Star } from "lucide-react";
import styles from "./reputation-scene.module.css";

// Presentation values for the BOOTS demo, not a customer review or live rating.
export const steveReputationBefore = 4.875;
export const steveReputationAfter = 4.9;
const checks = [
  { title: "Work verified", detail: "Independent checks passed", result: "Verified", explanation: "Confirming that the submitted work passed independent verification." },
  { title: "Trust decision", detail: "Release approved", result: "Approved", explanation: "Confirming the signed approval of the completed work." },
  { title: "Agent payment", detail: "8 TEST_USDC received", result: "Confirmed", explanation: "Checking the receipt for Steve’s completed payment." },
  { title: "Final record", detail: "Merkle root saved", result: "Recorded", explanation: "Linking the task outcome to the final cryptographic record." },
] as const;
const checkDuration = 1_800;
const ratingStart = checks.length * checkDuration;
export const reputationUpdateDuration = ratingStart + 2_800 + 1_400;

export function ReputationScene({ elapsed, complete }: { elapsed: number; complete: boolean }) {
  const confirmedCount = complete ? checks.length : Math.min(checks.length, Math.floor(elapsed / checkDuration));
  const activeCheck = checks[confirmedCount];
  const progress = complete ? 1 : Math.min(1, Math.max(0, (elapsed - ratingStart) / 2_800));
  const rating = steveReputationBefore + (steveReputationAfter - steveReputationBefore) * progress;
  const phase = complete ? "complete" : progress === 1 ? "saving" : elapsed >= ratingStart ? "updating" : "checking";
  const status = complete ? "Reputation updated" : phase === "saving" ? "Saving the reputation update" : phase === "updating" ? "All checks confirmed · updating rating" : `Checking: ${activeCheck?.title.toLowerCase() ?? "task outcome"}`;

  return (
    <section className={styles.scene} aria-label="Steve’s reputation update" data-reputation-phase={phase}>
      <header className={styles.profile}>
        <Image src="/hired-agent-worker-robot-v4.png" alt="Steve" width={1236} height={1272} />
        <div><h2>Steve</h2><p>Greyfriars Finance</p></div>
      </header>

      <div className={styles.rating}>
        <span className={styles.label}><Star size={14} strokeWidth={1.5} aria-hidden="true" /> Reputation score</span>
        <p className={styles.value} aria-live="off" aria-label={`Reputation ${progress === 1 ? "4.9" : rating.toFixed(3)} out of 5`}>
          <strong>{progress === 1 ? "4.9" : rating.toFixed(3)}</strong><span>/ 5</span>
        </p>
        <div className={styles.change}>
          <span>Previous <b>4.875</b></span>
          <span className={styles.increase} style={{ visibility: progress === 1 ? "visible" : "hidden" }}>
            <ArrowUpRight size={14} aria-hidden="true" /> +0.025
          </span>
        </div>
      </div>

      <div className={styles.task}>
        <div className={styles.taskHeading}>
          <div><span>BOOTS</span><strong>Quarterly financial statements</strong></div>
          <span>{confirmedCount} / {checks.length}</span>
        </div>
        <ol className={styles.checks} aria-label="Verified task outcomes">
          {checks.map((check, index) => {
            const confirmed = index < confirmedCount;
            const active = !confirmed && index === confirmedCount;
            return (
              <li key={check.title} data-state={confirmed ? "confirmed" : active ? "checking" : "pending"}>
                <span className={styles.checkMark} aria-hidden="true">{confirmed ? <Check size={14} strokeWidth={1.8} /> : <i />}</span>
                <div><strong>{check.title}</strong><small>{check.detail}</small></div>
                <span className={styles.checkResult}>{confirmed ? check.result : active ? "Checking…" : "Pending"}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <footer className={styles.status} role="status" aria-live="polite" aria-atomic="true">
        <strong>{complete ? <Check size={15} aria-hidden="true" /> : null}{status}</strong>
        <p>{activeCheck ? activeCheck.explanation : complete ? "Verified BOOTS work has been added to Steve’s record." : "Four confirmed outcomes contribute to Steve’s reputation."}</p>
      </footer>
    </section>
  );
}
