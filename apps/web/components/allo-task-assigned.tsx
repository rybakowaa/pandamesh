import Image from "next/image";

const steps = [
  "Work plan received",
  "Plan read",
  "Requirements and deadline reviewed",
  "Capability confirmed",
  "Assignment accepted",
] as const;

// Same handoff milestones as BOOTS, driven by Allo's pausable workflow clock.
export const alloAssignmentDuration = 9600;
const milestones = [3250, 4000, 5950, 8550, alloAssignmentDuration];

export function AlloTaskAssigned({ elapsed, complete, paused }: { elapsed: number; complete: boolean; paused: boolean }) {
  const count = complete ? steps.length : milestones.filter(time => elapsed >= time).length;
  const phase = ["assembling", "sealed", "sending", "reviewing", "accepted"][Math.min(count, 4)];
  const label = complete ? "Accepted" : ["Receiving", "Reading", "Studying", "Confirming", "Accepting"][Math.min(count, 4)];

  return <section className={`assignment-handoff-analysis assignment-simple assignment-${complete ? "complete" : "running"} assignment-phase-${phase} ${paused ? "planning-paused" : ""}`} aria-label="Merelin receives and accepts the task" data-allo-stage="7">
    <header className="assignment-simple-heading">
      <div><strong>Agent reviews the work plan</strong></div><span>{label}</span>
    </header>
    <div className="assignment-simple-agent">
      <Image src="/allo-designer-robot-standing-v2.png" alt="Merelin, the pink design agent, standing upright" width={1254} height={1254} />
      <div><strong>Merelin</strong><span>Shellwear Studio</span></div>
    </div>
    <ol className="assignment-simple-steps">
      {steps.map((step, index) => <li key={step} className={`${index < count ? "is-complete" : ""} ${index === count && !complete ? "is-active" : ""}`}>
        <span aria-hidden="true" /><p>{step}</p>
      </li>)}
    </ol>
    <div className="assignment-simple-progress">
      <div><strong>{count} of {steps.length}</strong><span>{complete ? "Merelin is ready" : "Merelin is reviewing"}</span></div>
      <div role="progressbar" aria-label="Assignment acceptance progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={count}>
        <span style={{ animation: "none", transform: `scaleX(${complete ? 1 : Math.min(elapsed / alloAssignmentDuration, 1)})` }} />
      </div>
    </div>
  </section>;
}
