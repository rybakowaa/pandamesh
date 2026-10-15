import Image from "next/image";
import { ArrowRight } from "lucide-react";
import styles from "./allo-manager-summary.module.css";

const steps = [
  "Collect approved racing concepts",
  "Summarize artwork and design notes",
  "Include feedback and revision history",
  "Attach fingerprints and testing limits",
  "Prepare handoff · 10 TEST_USDC",
];
const activities = [
  "Collecting approved concepts",
  "Summarizing the collection",
  "Adding review history",
  "Attaching submission evidence",
  "Finalizing the design handoff",
];

type Props = {
  blocked: boolean;
  complete: boolean;
  elapsed: number;
  paused: boolean;
  requiredStep: string;
  onContinue: () => void;
  hashError: boolean;
  onRetry: () => void;
};

export function AlloManagerSummary({ blocked, complete, elapsed, paused, requiredStep, onContinue, hashError, onRetry }: Props) {
  const progress = blocked ? 0 : complete ? steps.length : Math.min(Math.max(Math.floor((elapsed - 1350) / 900) + 1, 0), steps.length);
  return <section
    className={`manager-summary-analysis manager-summary-${complete ? "complete" : "running"} ${paused ? "planning-paused" : ""}`}
    data-allo-stage="14"
    aria-label="Manager Summary"
  >
    <header className="manager-summary-heading"><strong>Preparing the manager summary</strong></header>
    <div className="manager-summary-body">
      <div className="manager-summary-character" aria-hidden="true">
        <Image src="/cute-workflow-robot-green-bright.png" alt="" width={1199} height={1312} />
        <span />
      </div>
      <div className="manager-summary-copy">
        <div className="manager-summary-status-line"><span>{blocked ? "Awaiting approved collection" : complete ? "Ready to send" : activities[Math.min(progress, activities.length - 1)]}</span></div>
        <ol>{steps.map((step, index) => <li className={index < progress ? "is-complete" : index === progress ? "is-active" : ""} key={step}>
          <span aria-hidden="true"><Image className="jelly-status-image is-pass" src="/workflow-assets/glass-check-reference.png" width={64} height={64} alt="" draggable={false} /></span>
          <p>{step}</p>
        </li>)}</ol>
      </div>
    </div>
    {blocked ? <div className={styles.pending}><span>Finalize after {requiredStep}.</span><button onClick={onContinue}>Continue <ArrowRight size={14} /></button></div> : null}
    {hashError ? <p className={styles.error} role="alert">Could not calculate the fingerprint. <button onClick={onRetry}>Retry</button></p> : null}
  </section>;
}
