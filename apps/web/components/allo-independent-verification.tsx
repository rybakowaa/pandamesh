"use client";

import Image from "next/image";
import { MessageSquare } from "lucide-react";
import shared from "./independent-verification-scene.module.css";
import styles from "./allo-independent-verification.module.css";

export const alloIndependentDuration = 9000;
const levels = [
  { code: "L1", title: "Submission integrity", summary: "Checks the brief reference, version and manifest hash", checks: [
    { branch: "Manifest", label: "Matching the frozen design brief and version" },
    { branch: "Manifest", label: "Checking the submission fingerprint" },
  ] },
  { code: "L2", title: "Design requirements", summary: "Checks 10 concepts, views and required file entries", checks: [
    { branch: "Collection", label: "Counting ten distinct concept entries" },
    { branch: "Collection", label: "Checking varied viewing angles and poses" },
    { branch: "Package", label: "Checking PNG, editable SVG and design notes" },
  ] },
  { code: "L3", title: "Human review gate", summary: "Prepares fit, movement and racing details for human review", checks: [
    { branch: "Fit & clearance", label: "Preparing the fit and movement review criteria" },
    { branch: "Racing details", label: "Preparing race number and identity criteria" },
    { branch: "Racing details", label: "Requesting a person to check the designs" },
  ] },
] as const;
const offsets = [0, 2, 5];

// L1/L2 illustrate manifest checks. L3 requests a separate human decision;
// it never decides whether the design passes or needs a revision.
export function AlloIndependentVerification({ elapsed, paused, ready, root, hashError, retryHash }: {
  elapsed: number; paused: boolean; ready: boolean; root: string;
  hashError: boolean; retryHash: () => void;
}) {
  const checksReady = ready && !!root && !hashError;
  const tick = Math.min(root && !hashError ? 7 : 1, Math.floor(elapsed / 1000));
  const levelIndex = tick < 2 ? 0 : tick < 5 ? 1 : 2;
  return <section className={`independent-verification-analysis ${shared.scene} ${styles.allo} ${paused ? "planning-paused" : ""}`} data-allo-stage="11" aria-label="Allo design verification across L1, L2 and L3">
    <header className="independent-verification-heading">
      <strong>Verifying the design collection</strong>
      <span>Version 1 · frozen brief and human review criteria</span>
      <div className={shared.overview} aria-hidden="true">{levels.map((level, index) => {
        const done = index < levelIndex;
        const progress = done || checksReady ? 100 : index === levelIndex ? (tick - offsets[index]! + 1) / level.checks.length * 100 : 0;
        return <span key={level.code}><i className={done ? shared.done : checksReady ? styles.attention : undefined} style={{ width: `${progress}%` }} /></span>;
      })}</div>
    </header>
    <ol className="independent-verification-levels">{levels.map((level, index) => {
      const done = index < levelIndex;
      const active = index === levelIndex;
      const check = active ? level.checks[tick - offsets[index]!] : undefined;
      const needsReview = index === 2 && checksReady;
      return <li key={level.code} className={needsReview ? styles.needsReview : done ? "is-complete" : active ? "is-active" : "is-pending"}>
        <span className="independent-verification-level-code">{level.code}</span>
        <div className="independent-verification-level-copy"><strong>{level.title}</strong><span>{level.summary}</span>
          {index === 2 ? <div className="independent-verification-branches" aria-label="Human design review criteria">
            <span className={needsReview ? styles.flagged : active && tick === 5 ? "is-active" : ""}>Fit & clearance</span>
            <span className={needsReview ? styles.flagged : active && tick >= 6 ? "is-active" : ""}>Racing details</span>
          </div> : null}
        </div>
        <div className="independent-verification-level-status" aria-live={active ? "polite" : "off"}>
          {needsReview ? <div className={styles.revision}><MessageSquare size={17} /><div><small>Creative approval</small><strong>Human review required</strong></div></div>
            : done ? <div className="independent-verification-passed"><Image className="jelly-status-image is-pass" src="/workflow-assets/glass-check-reference.png" width={64} height={64} alt="" draggable={false} /><strong>Verified</strong></div>
            : active && check ? <div className="independent-verification-checking"><i className="independent-verification-scan-mark" aria-hidden="true" /><div><small>{check.branch}</small><strong>{check.label}</strong></div></div>
            : <span className="independent-verification-waiting">Waiting</span>}
        </div>
      </li>;
    })}</ol>
    <footer className={styles.reviewFooter}>
      <div className={`${styles.verdict} ${checksReady ? styles.required : ""}`} role="status"><MessageSquare size={17} /><strong>{checksReady ? "Human review required" : "Verification in progress"}</strong></div>
      <p>{checksReady ? "Continue to Human Review. A person can approve the collection or request changes. Escrow stays locked." : "The collection is compared with the brief. Creative approval stays with Allo’s human reviewer."}</p>
      {hashError ? <div role="alert">The submission fingerprint is unavailable. <button onClick={retryHash}>Retry</button></div> : null}
    </footer>
  </section>;
}
