import { Check } from "lucide-react";
import { CommitmentTree } from "./commitment-tree";
import styles from "./allo-completion-scene.module.css";
import theme from "./allo-commitment-scene.module.css";

const labels = ["10 outfit concepts", "Editable collection SVG", "Design notes", "Frozen plan & review context"];
const hashStart = 420;
const hashStep = 620;
const rootStart = hashStart + labels.length * hashStep + 380;
const signatureStart = rootStart + 1450;
export const alloCommitmentDuration = signatureStart + 1300;
const short = (hash: string) => hash ? `${hash.slice(0, 10)}…${hash.slice(-10)}` : "Calculating…";

export function AlloCommitmentScene({ elapsed, complete, paused, root, leaves, hashError, retryHash }: {
  elapsed: number; complete: boolean; paused: boolean; root: string; leaves: string[];
  hashError: boolean; retryHash: () => void;
}) {
  const visible = Math.min(labels.length, Math.max(0, Math.floor((elapsed - hashStart) / hashStep) + 1));
  const phase = complete ? "complete" : !root ? "hashing" : elapsed >= signatureStart ? "signing" : elapsed >= rootStart ? "rooting" : "hashing";
  return <section className={`${theme.scene} crypto-commitment-analysis commitment-status-${complete ? "complete" : "running"} commitment-phase-${phase} ${paused ? "planning-paused" : ""}`}
    data-allo-stage="10" aria-label="Design submission commitments combined into a submission root">
    <header className="crypto-commitment-heading"><strong>Locking the submitted work</strong></header>
    <CommitmentTree>
      <div className="crypto-commitment-leaves">
        {labels.map((label, index) => <article className={index < visible && leaves[index] ? "is-hashed" : ""} key={label}>
          <div><strong>{label}</strong><code title={leaves[index]}>{index < visible ? short(leaves[index] ?? "") : "Pending"}</code></div>
          <span>HASHED</span>
        </article>)}
      </div>
      <div className="crypto-commitment-tree" aria-hidden="true" />
      <div className="crypto-submission-root">
        <span className="plan-freeze-lock crypto-root-lock" role="img" aria-label="Submission root locked" />
        <div className="crypto-root-copy"><span>Submission Root</span><strong>All submitted work combined</strong></div>
        <code title={root}>{short(root)}</code>
        <small>{labels.length} commitments combined with SHA-256</small>
      </div>
    </CommitmentTree>
    <footer className="crypto-commitment-signature">
      <div><span>Agent signature · demo</span><strong>Merelin · Shellwear Studio</strong></div>
      <div><span>Protected metadata</span><strong>Frozen plan and review context</strong></div>
      <b><Check className={theme.signatureMark} size={17} strokeWidth={2.5} aria-hidden="true" />Signed</b>
    </footer>
    {hashError ? <div role="alert" className={styles.error}>The fingerprint could not be calculated. <button onClick={retryHash}>Retry</button></div> : null}
  </section>;
}
