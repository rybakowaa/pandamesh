import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import { alloDesignPlan } from "./allo-design-plan";
import styles from "./allo-design-scene.module.css";

export function AlloFrozenPlan({ hash, storage, complete, paused }: { hash: string; storage: "pending" | "local" | "memory" | "error"; complete: boolean; paused: boolean }) {
  const fields = [
    ["Plan version", `v${alloDesignPlan.version}`],
    ["Task ID", alloDesignPlan.taskId],
    ["Original prompt", alloDesignPlan.originalPrompt],
    ["Required agent", alloDesignPlan.specialist],
    ["Budget", alloDesignPlan.budget],
    ["Deadline", alloDesignPlan.deadline],
    ["Collection", "10 different racing outfits"],
    ["Presentation", "Varied angles & poses"],
  ];
  const saved = storage === "local";
  return <section className={`plan-frozen-analysis ${styles.freezeTheme} freeze-${complete ? "complete" : "running"} ${paused ? "planning-paused" : ""}`} aria-label="Allo frozen design brief">
    <p className="plan-freeze-eyebrow">Design collection plan</p>
    <div className="plan-freeze-card">
      {hash ? <span className="plan-freeze-lock" role="img" aria-label="Design plan fingerprint created" /> : null}
      <div className="plan-freeze-fields">
        {fields.map(([label, value], index) => <div className="plan-freeze-field" key={label} style={{ "--freeze-delay": `${180 + index * 230}ms` } as CSSProperties}>
          <span>{index + 1}.</span><small>{label}</small><strong title={value}>{value}</strong>
        </div>)}
      </div>
      <div className="plan-freeze-hash">
        <div><span>SHA-256 commitment</span><strong>{complete ? "Design plan locked" : storage === "error" ? "Hash unavailable" : "Freezing design plan"}</strong></div>
        <code title={hash || undefined}>{hash ? `${hash.slice(0, 8)}…${hash.slice(-8)}` : storage === "error" ? "Reopen Plan Frozen to retry" : "Calculating…"}</code>
        <p>The fingerprint binds the full original prompt and the brief for all 10 designs.</p>
      </div>
      <div className="plan-freeze-storage">
        <span className="plan-freeze-storage-mark" aria-hidden="true">LOCAL</span>
        <div>
          <span>{saved ? "Private browser storage" : storage === "memory" ? "Current session only" : "Local design snapshot"}</span>
          <strong>{saved ? "Design brief saved" : storage === "memory" ? "Browser storage unavailable" : storage === "error" ? "Plan not locked" : "Preparing snapshot"}</strong>
          <code>{saved ? "plan JSON + planHash · no server or chain write" : storage === "memory" ? "Brief and hash held in memory" : storage === "error" ? "Hashing failed; reopen this stage to retry" : "Saving the complete design brief"}</code>
        </div>
        <b>{saved ? <><Check size={13} aria-hidden="true" /> Stored</> : storage === "memory" ? "Session" : storage === "error" ? "Error" : "Pending"}</b>
      </div>
    </div>
  </section>;
}
