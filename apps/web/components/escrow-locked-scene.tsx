import styles from "./escrow-locked-scene.module.css";

type Props = {
  status: "idle" | "running" | "complete";
  phase: "idle" | "assembling" | "hashing" | "broadcasting" | "confirmed";
  paused: boolean;
  commitment: string;
  amount?: string;
  allo?: boolean;
};

export function EscrowLockedScene({ status, phase, paused, commitment, amount = "8 TEST_USDC", allo = false }: Props) {
  return (
    <section
      className={`escrow-lock-analysis escrow-${status} escrow-phase-${phase} ${allo ? styles.allo : ""} ${paused ? "planning-paused" : ""}`}
      aria-label={allo ? "Allo design escrow reservation" : "Escrow lock and first blockchain commitment"}
      data-allo-stage={allo ? 6 : undefined}
    >
      <header className="escrow-scene-heading">
        <div>
          <strong>Secure the payment</strong>
        </div>
        <span>{phase === "confirmed" ? "Confirmed" : phase === "broadcasting" ? (allo ? "Recording" : "Broadcasting") : phase === "hashing" ? "Hashing" : "Preparing"}</span>
      </header>

      <div className="escrow-lock-flow">
        <article className="escrow-lock-card">
          <div className="escrow-lock-card-icon" aria-hidden="true">
            <span />
          </div>
          <div className="escrow-lock-card-copy">
            <small>Locked in escrow</small>
            <strong>{amount}</strong>
            <p>{allo ? "Shellwear · 10 racing outfits" : "Reserved for this task"}</p>
          </div>
          <div className="escrow-job-commitment">
            <div>
              <small>{allo ? "Frozen plan" : "Job Commitment"}</small>
              <strong>{allo ? "Design brief linked" : "Task proof created"}</strong>
            </div>
            <code title={commitment}>{commitment.slice(0, 8)}...{commitment.slice(-6)}</code>
          </div>
        </article>

        <div className="escrow-transfer-lane" aria-hidden="true">
          <span className="escrow-transfer-line" />
          <span className="escrow-hash-particle escrow-hash-particle-one">8f</span>
          <span className="escrow-hash-particle escrow-hash-particle-two">2a</span>
          <span className="escrow-hash-particle escrow-hash-particle-three">91</span>
          <span className="escrow-hash-particle escrow-hash-particle-four">d4</span>
          <span className="escrow-hash-particle escrow-hash-particle-five">10</span>
          <span className="escrow-hash-particle escrow-hash-particle-six">7c</span>
          <span className="escrow-hash-particle escrow-hash-particle-seven">c7</span>
          <span className="escrow-hash-particle escrow-hash-particle-eight">4e</span>
        </div>

        <article className="escrow-chain-destination">
          <header>
            <strong>{allo ? "Simulation" : "Blockchain"}</strong>
          </header>
          <div className="escrow-chain-blocks" aria-hidden="true">
            <span /><span /><span />
          </div>
          <div className="escrow-chain-receipt">
            <strong>{allo ? "Reservation recorded" : "Proof confirmed"}</strong>
            <span>{allo ? "Human review required" : "Receipt saved"}</span>
          </div>
        </article>
      </div>

      <footer className="escrow-reality-note">
        <p><b>{amount}</b> → Escrow vault</p>
        <p><b>{allo ? "Frozen plan hash" : "Job Commitment hash"}</b> → {allo ? "Allo assignment" : "Base Sepolia"}</p>
        <span>{allo ? "Payment stays locked through Human Check and Rework." : "Funds locked. Hash receipt confirmed and linked to this task."}</span>
      </footer>
    </section>
  );
}
