"use client";

import { useEffect, useRef } from "react";
import { Check, Download, Fingerprint } from "lucide-react";
import styles from "./final-record-scene.module.css";

// Presentation fixtures for the BOOTS happy path, not records from a live task.
// The first two commitments match the preceding assignment/submission scenes.
const bootsRecords = [
  { label: "Frozen assignment", note: "Plan, criteria and selected agent", hash: "6b52d3408d5693c66133cfe72cb57ee581ced971ae81bb177e5377ff373fa8c4" },
  { label: "Submission & attempts", note: "Result, evidence and work history", hash: "7c4e5a9bc2374b70cb5860f0e782ed331e6ef2e04b0dbd05630b925291d2f630" },
  { label: "Validator verdicts", note: "L1, L2 and L3 · passed", hash: "b0b64eac6ba2a5e124c6d66ed887be06dfbd82313aced2c277a657f0cd9f8a0f" },
  { label: "Trust decision", note: "Approved · release authorized", hash: "ef2dd08bfd60e78403e83f480aa000dd8e1965b93d9e1c01cd863994797f06b2" },
  { label: "Manager summary", note: "Approved deliverables only", hash: "dce83db061ea29f08afa2f77cbb8b1ba6064f39a5424e544b45ae9b2274af804" },
  { label: "Payment receipt", note: "8 TEST_USDC · released to Steve", hash: "6b05d6850ef5e49040402c527368211294f8f1d294cb482868c4127c076eda25" },
] as const;

// Precomputed SHA-256 Merkle root: hash(0x00 || commitment bytes) for leaves,
// hash(0x01 || left || right) for pairs; duplicate the last node at odd levels.
const bootsFinalRoot = "1c2c7c88bd84a6e7b01ffb689f173a9fc5336c7ed995ca28d64f05fab3273dc2";
export const finalRecordPhaseCount = bootsRecords.length + 3;
export interface FinalRecordData {
  records: readonly { label: string; note: string; hash: string }[];
  root: string;
}

interface FinalRecordSceneProps {
  phaseIndex: number;
  complete: boolean;
  paused: boolean;
  allo?: boolean;
  recordData?: FinalRecordData;
  onDownload?: () => void;
  hashError?: boolean;
  onRetry?: () => void;
}

export function FinalRecordScene({ phaseIndex, complete, paused, allo = false, recordData, onDownload, hashError, onRetry }: FinalRecordSceneProps) {
  const records = recordData?.records ?? bootsRecords;
  const finalRoot = recordData?.root ?? bootsFinalRoot;
  const treeScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = treeScrollRef.current;
    if (!container) return;
    const centerTree = () => { container.scrollLeft = Math.max(0, (container.scrollWidth - container.clientWidth) / 2); };
    const observer = new ResizeObserver(centerTree);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);
  const combined = phaseIndex >= records.length + 1 && !!finalRoot;
  const sealed = phaseIndex >= records.length + 2 && !!finalRoot;
  const linkedCount = Math.min(phaseIndex, records.length);
  const activeRecord = records[phaseIndex];
  const status = complete ? "Final record complete" : sealed ? "Sealing the final record" : combined ? "Final root calculated" : activeRecord ? `Linking ${activeRecord.label.toLowerCase()}` : "Combining the commitments";

  return (
    <section className={`${styles.scene} ${allo ? styles.blue : ""} ${paused ? styles.paused : ""}`} aria-label="Final Cryptographic Record" data-allo-stage={allo ? 16 : undefined} data-phase={complete ? "complete" : sealed ? "seal" : combined ? "root" : "collect"}>
      <h2>Final Cryptographic Record</h2>
      <p className={styles.progress} role="status">{complete ? <Check size={16} strokeWidth={2.5} aria-hidden="true" /> : null}{complete ? "All 6 records linked · Completed" : `${linkedCount} / 6 records linked`}</p>

      <div className={styles.records} aria-label="Records included in the final root">
        {records.map((record, index) => {
          const linked = index < linkedCount && !!record.hash;
          const active = index === phaseIndex;
          return (
            <div className={`${styles.record} ${linked ? styles.linked : ""} ${active ? styles.active : ""}`} key={record.label}>
              <span className={styles.marker} aria-hidden="true">{linked ? <Check size={16} strokeWidth={2.5} /> : <Fingerprint size={15} strokeWidth={1.4} />}</span>
              <div><strong><span className={styles.recordLetter}>{String.fromCharCode(65 + index)}</span>{record.label}</strong><span>{record.note}</span></div>
              <div className={styles.recordMeta}>
                <code className={styles.recordHash} title={record.hash}>{record.hash ? `${record.hash.slice(0, 6)}…${record.hash.slice(-6)}` : "Calculating…"}</code>
                <span className={styles.recordState}>{linked ? <Check size={12} strokeWidth={2.5} aria-hidden="true" /> : null}{linked ? "Linked" : active ? "Linking…" : "Pending"}</span>
              </div>
            </div>
          );
        })}
      </div>

      <figure className={`${styles.tree} ${combined ? styles.rootReady : ""} ${sealed ? styles.sealed : ""}`}>
        <div ref={treeScrollRef} className={styles.treeScroll} tabIndex={0} role="region" aria-label="Merkle tree diagram, scroll horizontally on small screens">
          <svg viewBox="0 0 400 320" className={styles.treeDiagram} role="img" aria-label="Six commitment hashes combine in pairs into one final Merkle root">
            <desc>A and B form AB; C and D form CD; E and F form EF. AB and CD combine into ABCD. EF is paired with itself to form EFEF. ABCD and EFEF combine into the final root.</desc>
            <g className={styles.branches} fill="none">
              {[34, 100, 166, 232, 298, 364].map((x, index) => {
                const parentX = [67, 199, 331][Math.floor(index / 2)];
                return <path key={x} className={index < linkedCount ? styles.branchReady : ""} d={`M${x} 273 C${x} 251 ${parentX} 249 ${parentX} 222`} pathLength="1" />;
              })}
              <path className={phaseIndex >= 6 ? styles.branchReady : ""} d="M67 210 C67 179 133 185 133 152" pathLength="1" />
              <path className={phaseIndex >= 6 ? styles.branchReady : ""} d="M199 210 C199 179 133 185 133 152" pathLength="1" />
              <path className={phaseIndex >= 6 ? styles.branchReady : ""} d="M331 210 C299 189 299 177 331 152" pathLength="1" />
              <path className={`${styles.duplicateBranch} ${phaseIndex >= 6 ? styles.branchReady : ""}`} d="M331 210 C363 189 363 177 331 152" pathLength="1" />
              <path className={combined ? styles.branchReady : ""} d="M133 140 C133 108 200 121 200 84" pathLength="1" />
              <path className={combined ? styles.branchReady : ""} d="M331 140 C331 103 200 123 200 84" pathLength="1" />
            </g>

            <g className={`${styles.rootNode} ${combined ? styles.nodeReady : ""}`}>
              <title>{combined ? `Final Merkle root: ${finalRoot}` : "Waiting for all six commitments"}</title>
              <text x="200" y="16" className={styles.rootLabel}>Final Merkle root</text>
              <circle cx="200" cy="57" r="34" className={styles.rootHalo} />
              <circle cx="200" cy="57" r="27" />
              <Fingerprint x="184" y="41" width="32" height="32" strokeWidth={1.3} />
              {sealed ? <g className={styles.sealMark}><circle cx="224" cy="36" r="9" /><Check x="219" y="31" width="10" height="10" strokeWidth={2} /></g> : null}
            </g>

            {[
              { x: 133, y: 146, label: "AB + CD", ready: phaseIndex >= 6 },
              { x: 331, y: 146, label: "EF + EF", ready: phaseIndex >= 6 },
              { x: 67, y: 216, label: "A + B", ready: linkedCount >= 2 },
              { x: 199, y: 216, label: "C + D", ready: linkedCount >= 4 },
              { x: 331, y: 216, label: "E + F", ready: linkedCount >= 6 },
            ].map((node) => (
              <g key={node.label} className={`${styles.hashNode} ${node.ready ? styles.nodeReady : ""}`}>
                <title>SHA-256 parent hash: {node.label}</title>
                <circle cx={node.x} cy={node.y} r="7" />
                {node.ready ? <Check className={styles.nodeCheck} x={node.x - 5} y={node.y - 5} width="10" height="10" strokeWidth={2.5} /> : null}
                <text x={node.x} y={node.y - 14}>{node.label}</text>
              </g>
            ))}
            {records.map((record, index) => (
              <g key={record.label} className={`${styles.leafNode} ${index < linkedCount ? styles.nodeReady : ""}`}>
                <title>{record.label}: {record.hash}</title>
                <circle cx={34 + index * 66} cy="282" r="10" />
                {index < linkedCount ? <Check className={styles.nodeCheck} x={28 + index * 66} y="276" width="12" height="12" strokeWidth={2.5} /> : <text x={34 + index * 66} y="286">{String.fromCharCode(65 + index)}</text>}
                <text x={34 + index * 66} y="307" className={styles.leafHash}>H({String.fromCharCode(65 + index)})</text>
              </g>
            ))}
          </svg>
        </div>
        <figcaption className={styles.treeCaption}>
          <small className={styles.scrollHint}>Scroll sideways to see all branches.</small>
          <span>{combined ? "6 commitments · one SHA-256 root" : `${linkedCount} of 6 commitments linked`}</span>
          <small>EF is paired with itself to complete the tree.</small>
          <code>{combined ? finalRoot : "Waiting for all six commitments…"}</code>
        </figcaption>
      </figure>

      <div className={styles.status} role="status" aria-live="polite" aria-atomic="true">
        <span className={`${styles.statusIcon} ${complete ? styles.statusDone : ""}`} aria-hidden="true">{complete ? <Check size={20} strokeWidth={2.5} /> : <Fingerprint size={21} strokeWidth={1.5} />}</span>
        <div><strong>{status}</strong><span>{complete ? "Ready for the reputation and audit step." : "A change to any linked record changes the final root."}</span></div>
      </div>
      {hashError ? <p className={styles.error} role="alert">The record could not be calculated. <button type="button" onClick={onRetry}>Retry</button></p> : null}
      {complete && onDownload ? <button type="button" className={styles.download} onClick={onDownload}><Download size={14} />Download record</button> : null}
      <p className={styles.note}>Demo record · no on-chain transaction. Private files stay off-chain.</p>
    </section>
  );
}
