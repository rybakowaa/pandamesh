"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { ArrowRight, Check, FileImage, FileText, Fingerprint, MessageSquare, Pencil, ShieldCheck, Star } from "lucide-react";
import { alloCompletionStages, alloHumanReviewStage, alloHumanReviewData } from "./allo-completion-data";
import { EscrowLockedScene } from "./escrow-locked-scene";
import { EscrowReleaseScene, alloEscrowReleaseDuration, alloEscrowReleaseTimeline } from "./escrow-release-scene";
import { AlloTaskAssigned, alloAssignmentDuration } from "./allo-task-assigned";
import { AlloWorkScene, alloWorkDuration, OutfitSketch, preloadAlloOutfits } from "./allo-work-scene";
import { DeliverableSubmittedScene, deliverableSubmissionDuration } from "./deliverable-submitted-scene";
import { AlloCommitmentScene, alloCommitmentDuration } from "./allo-commitment-scene";
import { AlloIndependentVerification, alloIndependentDuration } from "./allo-independent-verification";
import { FinalRecordScene, finalRecordPhaseCount, type FinalRecordData } from "./final-record-scene";
import { alloFinalRecordEntries, buildAlloFinalRecord } from "./allo-final-record";
import { AlloConceptGallery } from "./allo-concept-gallery";
import { TrustDecisionScene, alloTrustDecisionChecks } from "./trust-decision-scene";
import { AlloManagerSummary } from "./allo-manager-summary";
import styles from "./allo-completion-scene.module.css";

const correction = "Add visible fictional sponsor decals to all ten shell-cover concepts and the editable SVG. Keep race numbers readable and movement areas clear.";
const views = ["Front", "Side", "Back", "Three-quarter", "Side", "Front", "Three-quarter", "Back", "Side", "Three-quarter"];
const poses = ["Ready", "Racing", "Turning", "Starting", "Stretching", "Finishing", "Climbing", "Resting", "Accelerating", "Turning"];
type Version = { number: number; response: string; root: string; leaves: string[] };
type Review = { version: number; root: string; decision: "changes_requested" | "approved"; note: string };
type Session = { versions: Version[]; reviews: Review[]; pending: Review | null; independentVerified: boolean; trustDecided: boolean; approvedRoot: string; paid: boolean; record: string; recordHash: string; finalRecordData: FinalRecordData | null };
const newSession = (): Session => ({ versions: [{ number: 1, response: "Initial collection submitted for human review", root: "", leaves: [] }], reviews: [], pending: null, independentVerified: false, trustDecided: false, approvedRoot: "", paid: false, record: "", recordHash: "", finalRecordData: null });
const durations = [5600, alloAssignmentDuration, alloWorkDuration, deliverableSubmissionDuration, alloCommitmentDuration, alloIndependentDuration, 8400, 6100, 6400, alloEscrowReleaseDuration, finalRecordPhaseCount * 1500, 7600];
const shortHash = (value: string) => value ? `${value.slice(0, 12)}…${value.slice(-8)}` : "Calculating…";
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
const sha = async (value: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
async function parentHash(left: string, right: string) {
  const bytes = Uint8Array.from((left + right).match(/.{2}/g)!, pair => parseInt(pair, 16));
  return hex(await crypto.subtle.digest("SHA-256", bytes));
}
function manifest(version: Version, planHash: string, reviews: Review[]) {
  return [
    { kind: "concepts", entries: views.map((view, i) => ({ file: `concept-${String(i + 1).padStart(2, "0")}.png`, view, pose: poses[i], sponsorDecals: "Required by the brief; assessed in Human Review" })) },
    { kind: "artwork", file: "racing-collection.svg", version: version.number, response: version.response },
    { kind: "notes", file: "design-notes.pdf", version: version.number, physicalTesting: "pending" },
    { kind: "review-context", planHash, version: version.number, response: version.response, reviews: reviews.filter(review => review.version < version.number) },
  ];
}

export function useAlloCompletion({ active, stage, run, taskRun, paused, planHash, navigate }: {
  active: boolean; stage: number; run: number; taskRun: number; paused: boolean; planHash: string; navigate: (stage: number) => void;
}) {
  const [session, setSession] = useState<Session>(newSession);
  const [clock, setClock] = useState({ stage: -1, run: -1, ms: 0 });
  const [hashError, setHashError] = useState(false);
  const [workArtworkReady, setWorkArtworkReady] = useState(false);
  const [retry, setRetry] = useState(0);
  const [trustPresentationReady, setTrustPresentationReady] = useState(false);
  const finishTrustPresentation = useCallback(() => setTrustPresentationReady(true), []);
  useEffect(() => { setTrustPresentationReady(false); }, [stage, run, taskRun]);
  const version = session.versions[session.versions.length - 1]!;
  const elapsed = clock.stage === stage && clock.run === run ? clock.ms : 0;
  const duration = stage === alloHumanReviewStage ? 1500 : durations[stage - 6] ?? 6400;
  const ready = elapsed >= duration;
  const approved = !!version.root && session.approvedRoot === version.root && !session.pending;
  const blocked = !planHash || (stage === 12 && !session.pending && version.number === 1)
    || (stage === alloHumanReviewStage && (!session.independentVerified || !!session.pending))
    || (stage === 13 && !approved)
    || (stage >= 14 && stage <= 17 && (!approved || !session.trustDecided))
    || ((stage === 16 || stage === 17) && !session.paid) || (stage === 17 && !session.recordHash);

  useEffect(() => { setSession(newSession()); setHashError(false); }, [taskRun]);
  useEffect(() => {
    if (active && stage === 11 && ready && version.root && !paused && !hashError) {
      setSession(current => current.independentVerified ? current : { ...current, independentVerified: true });
    }
    if (active && stage === 13 && ready && approved && !paused) {
      setSession(current => current.trustDecided ? current : { ...current, trustDecided: true });
    }
  }, [active, stage, ready, version.root, paused, hashError, approved]);
  useEffect(() => {
    if (!active || stage < 5) return;
    let cancelled = false;
    preloadAlloOutfits().then(() => { if (!cancelled) setWorkArtworkReady(true); });
    return () => { cancelled = true; };
  }, [active, stage]);
  useEffect(() => {
    if (!active || stage < 6 || blocked || paused || ready || (stage === 8 && !workArtworkReady)) return;
    let previous = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const delta = Math.min(now - previous, 200);
      previous = now;
      setClock(current => ({ stage, run, ms: Math.min(duration, (current.stage === stage && current.run === run ? current.ms : 0) + delta) }));
    }, 50);
    return () => clearInterval(timer);
  }, [active, stage, run, paused, blocked, ready, duration, workArtworkReady]);

  useEffect(() => {
    if (!active || stage < 10 || version.root || hashError) return;
    let cancelled = false;
    (async () => {
      const leaves = await Promise.all(manifest(version, planHash, session.reviews).map(entry => sha(JSON.stringify(entry))));
      const root = await parentHash(await parentHash(leaves[0]!, leaves[1]!), await parentHash(leaves[2]!, leaves[3]!));
      if (!cancelled) setSession(current => ({ ...current, versions: current.versions.map(item => item.number === version.number ? { ...item, leaves, root } : item) }));
    })().catch(() => { if (!cancelled) setHashError(true); });
    return () => { cancelled = true; };
  }, [active, stage, version, planHash, session.reviews, hashError, retry]);

  useEffect(() => {
    if (!active || stage !== 12 || !ready || !session.pending || paused) return;
    setSession(current => current.pending ? { ...current, pending: null, versions: [...current.versions, { number: version.number + 1, response: current.pending.note, root: "", leaves: [] }] } : current);
  }, [active, stage, ready, session.pending, version.number, paused]);

  useEffect(() => {
    if (active && stage === 15 && ready && approved && !paused) setSession(current => current.paid ? current : { ...current, paid: true });
  }, [active, stage, ready, approved, paused]);

  useEffect(() => {
    if (!active || stage !== 16 || !session.paid || !approved || session.recordHash || hashError || paused) return;
    let cancelled = false;
    const source = { mode: "local-presentation", task: "ALLO-SNAIL-RACING-001", planHash, designer: "Shellwear Studio", versions: session.versions.map(item => ({ ...item, manifest: manifest(item, planHash, session.reviews) })), reviews: session.reviews, approvedRoot: session.approvedRoot, payment: { mode: "simulation", amount: 10, currency: "TEST_USDC", paid: true } };
    buildAlloFinalRecord(source).then(result => { if (!cancelled) setSession(current => ({ ...current, ...result })); }).catch(() => { if (!cancelled) setHashError(true); });
    return () => { cancelled = true; };
  }, [active, stage, session, planHash, approved, hashError, retry, paused]);

  const waiting = !blocked && ready && stage === alloHumanReviewStage && !approved;
  const complete = !blocked && ready && !hashError && (stage === 10 ? !!version.root : stage === 11 ? session.independentVerified : stage === 12 ? !session.pending && version.number > 1 && !!version.root : stage === alloHumanReviewStage ? approved : stage === 13 ? session.trustDecided : stage === 15 ? session.paid : stage === 16 ? !!session.recordHash : true);
  const reworkSkipped = approved && !session.reviews.some(review => review.decision === "changes_requested");
  const nextStage = stage === 11 || stage === 12 ? alloHumanReviewStage : stage === alloHumanReviewStage ? (approved ? 13 : null) : stage === 17 ? null : stage + 1;
  function requestChanges(note: string) {
    if (paused || blocked || approved || !ready || !version.root || !note.trim() || stage !== alloHumanReviewStage) return;
    const review: Review = { version: version.number, root: version.root, decision: "changes_requested", note: note.trim() };
    setSession(current => ({ ...current, reviews: [...current.reviews, review], pending: review, approvedRoot: "", trustDecided: false, paid: false, record: "", recordHash: "", finalRecordData: null }));
    setClock({ stage: -1, run: -1, ms: 0 });
    navigate(12);
  }
  function approve() {
    if (paused || !ready || blocked || stage !== alloHumanReviewStage || !version.root || approved) return;
    setSession(current => ({ ...current, approvedRoot: version.root, reviews: [...current.reviews, { version: version.number, root: version.root, decision: "approved", note: "Design approved by the viewer in Human Review in the local demo." }] }));
  }
  function reset() { setSession(newSession()); setHashError(false); setClock({ stage: -1, run: -1, ms: 0 }); }
  function restartHumanReview() {
    // Replaying this stage asks for a fresh decision, while retaining the collection and review history.
    setSession(current => ({ ...current, approvedRoot: "", trustDecided: false, paid: false, record: "", recordHash: "", finalRecordData: null }));
    setClock({ stage: -1, run: -1, ms: 0 });
  }
  const requiredStage = !planHash ? 2 : !session.independentVerified ? 11 : session.pending ? 12 : !approved ? alloHumanReviewStage : !session.trustDecided ? 13 : !session.paid ? 15 : 16;
  const requiredStep = requiredStage === 2 ? "Planning" : requiredStage === alloHumanReviewStage ? alloHumanReviewData.title : alloCompletionStages[requiredStage - 6]!.title;
  function resumeRequired() { navigate(requiredStage); }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ record: JSON.parse(session.record), serializedRecord: session.record, sha256: session.recordHash }, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = "allo-design-audit.json"; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return { trustPresentationReady, finishTrustPresentation, session, version, workArtworkReady, approved, blocked, waiting, complete, ready, elapsed, duration, nextStage, reworkSkipped, hashError, retryHash: () => { setHashError(false); setRetry(value => value + 1); }, requestChanges, approve, reset, restartHumanReview, resumeRequired, requiredStep, download, status: complete ? "complete" as const : "running" as const };
}

type Flow = ReturnType<typeof useAlloCompletion>;
function Designer({ large = false }: { large?: boolean }) {
  return <div className={`${styles.designer} ${large ? styles.large : ""}`}><Image src="/allo-designer-robot-v1.png" alt="Shellwear designer with a pencil and notebook" width={230} height={230} /><strong>Shellwear Studio</strong><span>Sportswear Concept Designer</span></div>;
}
function Package({ revised = false, review = false }: { revised?: boolean; review?: boolean }) {
  return <div className={styles.package}>
    {review ? <AlloConceptGallery /> : <article><FileImage /><strong>10 concepts</strong><span>PNG · varied views & poses</span></article>}
    <article><Pencil /><strong>Editable artwork</strong><span>SVG · {revised ? "decals revised" : "racing collection"}</span></article>
    <article><FileText /><strong>Design notes</strong><span>PDF · fit, materials & attachment</span></article>
  </div>;
}
function Root({ value, label = "Merkle root" }: { value: string; label?: string }) {
  return <div className={styles.fingerprint}><Fingerprint size={19} /><span><small>{label}</small><code title={value}>{shortHash(value)}</code></span></div>;
}

export function AlloCompletionScene({ stage, flow, paused, planHash }: { stage: number; flow: Flow; paused: boolean; planHash: string }) {
  const [note, setNote] = useState("");
  const data = stage === alloHumanReviewStage ? alloHumanReviewData : alloCompletionStages[stage - 6]!;
  const visible = Math.min(data.steps.length, Math.floor(flow.elapsed / (flow.duration / (data.steps.length + 1))));
  const revised = flow.version.number > 1;
  const activity = data.steps[visible]?.[0];
  const reviewNote = flow.session.pending?.note ?? [...flow.session.reviews].reverse().find(review => review.decision === "changes_requested")?.note ?? correction;
  if (stage === 14) return <AlloManagerSummary
    blocked={flow.blocked} complete={flow.complete} elapsed={flow.elapsed} paused={paused}
    requiredStep={flow.requiredStep} onContinue={flow.resumeRequired}
    hashError={flow.hashError} onRetry={flow.retryHash}
  />;
  if (stage === 13) return <TrustDecisionScene allo
    status={flow.blocked ? "idle" : flow.status}
    checkedCount={flow.blocked ? 0 : Math.min(Math.floor(flow.elapsed / 1020), alloTrustDecisionChecks.length)}
    paused={paused} onPresentationComplete={flow.finishTrustPresentation}
    requiredStep={flow.requiredStep} onContinue={flow.resumeRequired}
  />;
  if (flow.blocked) return <section className={styles.scene}><div className={styles.blocked}><MessageSquare size={36} /><h2>Human review comes first</h2><p>{stage === 12 ? "Send the reviewer’s correction before starting Rework." : "Complete Human Review and Trust Decision before continuing to payment and the final record."}</p><button onClick={flow.resumeRequired}>Continue the review <ArrowRight size={15} /></button></div></section>;
  if (stage === 6) return <EscrowLockedScene allo amount="10 TEST_USDC" status={flow.status} phase={flow.complete ? "confirmed" : flow.elapsed < 1100 ? "assembling" : flow.elapsed < 2350 ? "hashing" : flow.elapsed < 4750 ? "broadcasting" : "confirmed"} paused={paused} commitment={planHash} />;
  if (stage === 7) return <AlloTaskAssigned elapsed={flow.elapsed} complete={flow.complete} paused={paused} />;
  if (stage === 8) return <AlloWorkScene elapsed={flow.elapsed} paused={paused || !flow.workArtworkReady} complete={flow.complete} />;
  if (stage === 9) return <DeliverableSubmittedScene allo status={flow.status} paused={paused} pictures={
    ["back", "middle", "front"].map((layer, index) => <span className={`deliverable-sheet deliverable-sheet-${layer}`} key={layer}>
      <svg viewBox="0 0 64 64" focusable="false">
        <rect width="64" height="64" rx="2" fill={["#eaf2f6", "#edf3f0", "#eaf4fb"][index]} />
        <g transform="translate(0 6)"><OutfitSketch index={[4, 3, 0][index]!} /></g>
      </svg>
    </span>)
  } />;
  if (stage === 10) return <AlloCommitmentScene elapsed={flow.elapsed} complete={flow.complete} paused={paused} root={flow.version.root} leaves={flow.version.leaves} hashError={flow.hashError} retryHash={flow.retryHash} />;
  if (stage === 11) return <AlloIndependentVerification elapsed={flow.elapsed} paused={paused} ready={flow.ready} root={flow.version.root} hashError={flow.hashError} retryHash={flow.retryHash} />;
  if (stage === 15) {
    let phaseEnd = 0;
    const activePhase = alloEscrowReleaseTimeline.findIndex(phase => {
      phaseEnd += phase.duration;
      return flow.elapsed < phaseEnd;
    });
    return <EscrowReleaseScene allo phaseIndex={flow.complete || activePhase < 0 ? alloEscrowReleaseTimeline.length : activePhase} complete={flow.complete} paused={paused} commitment={flow.version.root} />;
  }
  if (stage === 16) return <FinalRecordScene allo
    phaseIndex={Math.min(Math.floor(flow.elapsed / 1500), finalRecordPhaseCount)}
    complete={flow.complete} paused={paused}
    recordData={flow.session.finalRecordData ?? { records: alloFinalRecordEntries, root: "" }}
    onDownload={flow.download} hashError={flow.hashError} onRetry={flow.retryHash}
  />;
  return <section className={`${styles.scene} ${paused ? styles.paused : ""}`} data-allo-stage={stage} aria-label={data.title}>
    <header className={styles.heading}><span>{data.heading}</span><p>{flow.complete ? (stage === 17 ? "The review and revision history is retained." : "This step is complete.") : flow.waiting ? "The decision stays with the human reviewer." : activity ?? data.activity}</p></header>
    <div className={styles.content}>
      {stage === alloHumanReviewStage ? <>
        <div className={styles.reviewHeader}><span className={flow.approved ? styles.reviewBadge : styles.humanRequiredBadge}><MessageSquare size={16} />{flow.approved ? "Approved by a human" : "Human review required"}</span><span>Version {flow.version.number}</span></div>
        <Package revised={revised} review />
        <div className={styles.feedback}><small>{revised ? "Previous correction" : "Review against the original brief"}</small><p>{revised ? reviewNote : "Check all ten outfits, their views and poses, race numbers, sponsor decals, and clear movement areas."}</p></div>
        <Root value={flow.version.root} label={`Reviewing version ${flow.version.number}`} />
        <div className={styles.decision}>
          <button disabled={!flow.ready || paused || flow.approved || !flow.version.root} onClick={flow.approve}>Approve design <Check size={16} /></button>
          <label htmlFor="allo-review-note">Or describe the changes needed</label>
          <textarea id="allo-review-note" value={note} onChange={event => setNote(event.target.value)} placeholder="Write a specific correction…" rows={2} maxLength={1500} disabled={flow.approved || paused} />
          <button className={styles.secondary} disabled={!flow.ready || paused || !note.trim() || flow.approved || !flow.version.root} onClick={() => { flow.requestChanges(note); setNote(""); }}>Request changes <Pencil size={14} /></button>
        </div>
        <p className={styles.caption}>Local demo: this decision records your review; it does not run an image analysis.</p>
      </> : null}


      {stage === 12 ? <><div className={styles.rework}><Designer /><div><span className={styles.eyebrow}>REVIEWER’S NOTE</span><p>{reviewNote}</p><div className={styles.versions}><span>v{flow.session.pending?.version ?? flow.version.number - 1}<small>Retained</small></span><ArrowRight size={22} /><span>v{flow.session.pending ? flow.version.number + 1 : flow.version.number}<small>{flow.complete ? "Ready for review" : "Revising"}</small></span></div></div></div><Package revised /><Root value={flow.version.root} label={flow.session.pending ? "Original version retained" : "Revised version fingerprint"} /></> : null}
      {stage === 17 ? <><Designer large /><div className={styles.rating}><Star size={20} /><span className={flow.complete ? styles.oldRating : ""}>4.875</span><ArrowRight size={20} /><strong>{flow.complete ? "4.9" : "…"}</strong><small>Illustrative reputation update</small></div><div className={styles.milestones}>{["Human approval recorded", "Revision history retained", "Simulation payment complete", "Final record available"].map((label, i) => <div key={label} className={i < visible ? styles.revealed : ""}><ShieldCheck size={20} /><span>{label}</span></div>)}</div></> : null}
    </div>
    {![11, 13, 17, alloHumanReviewStage].includes(stage) ? <ol className={styles.steps}>{data.steps.map(([title], i) => <li key={title} className={i < visible ? styles.done : i === visible ? styles.current : ""}><span>{i < visible ? <Check size={14} /> : String(i + 1).padStart(2, "0")}</span><p>{title}</p></li>)}</ol> : null}
    {flow.hashError ? <div role="alert" className={styles.error}>The fingerprint could not be calculated. <button onClick={flow.retryHash}>Retry</button></div> : null}
  </section>;
}
