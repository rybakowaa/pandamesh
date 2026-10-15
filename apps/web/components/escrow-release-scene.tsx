"use client";

import Image from "next/image";
import { ArrowRight, Check, ReceiptText } from "lucide-react";
import styles from "./escrow-release-scene.module.css";

// Presentation-only timeline for the BOOTS simulation. No payment is broadcast.
export const escrowReleaseTimeline = [
  { id: "verdict", duration: 1_500, title: "Payment approved", detail: "The signed Trust decision authorizes release." },
  { id: "recipient", duration: 2_000, title: "Matching the recipient", detail: "Compare the payout wallet with Steve’s registered wallet." },
  { id: "amount", duration: 2_000, title: "Matching the reserved amount", detail: "Check that 8 TEST_USDC matches the price and reserved funds." },
  { id: "network", duration: 2_000, title: "Checking the payment route", detail: "Verify TEST_USDC and the agreed Base Sepolia network." },
  { id: "commitment", duration: 2_000, title: "Linking the approved task", detail: "Match the payment to the frozen task commitment." },
  { id: "unlock", duration: 1_300, title: "Unlocking the escrow", detail: "All payment details match. The reserve can be released." },
  { id: "transfer", duration: 2_000, title: "Sending the agent payment", detail: "8 TEST_USDC moves from escrow to Steve." },
  { id: "receipt", duration: 1_200, title: "Recording the payment", detail: "Link the payment receipt and ledger entry to the task." },
] as const;

const alloReleaseDetails = {
  verdict: "The human approval and Trust decision authorize release.",
  recipient: "Match Merelin at Shellwear Studio to the selected designer.",
  amount: "Check that 10 TEST_USDC matches the price and reserved funds.",
  network: "Confirm the agreed TEST_USDC payment in this local simulation.",
  commitment: "Match the payment to the exact collection approved in Human Review.",
  unlock: "All payment details match. The reserve can be released.",
  transfer: "10 TEST_USDC moves from escrow to Merelin.",
  receipt: "Link the simulated payment receipt to the approved collection.",
};
export const alloEscrowReleaseTimeline = escrowReleaseTimeline.map(phase => ({ ...phase, detail: alloReleaseDetails[phase.id] }));
export const alloEscrowReleaseDuration = alloEscrowReleaseTimeline.reduce((total, phase) => total + phase.duration, 0);

interface EscrowReleaseSceneProps {
  phaseIndex: number;
  complete: boolean;
  paused: boolean;
  commitment: string;
  allo?: boolean;
}

function EscrowReleaseActivity({ phaseIndex, complete, paused, allo }: Omit<EscrowReleaseSceneProps, "commitment">) {
  const timeline = allo ? alloEscrowReleaseTimeline : escrowReleaseTimeline;
  const phase = timeline[Math.min(phaseIndex, timeline.length - 1)] ?? timeline[0]!;
  return (
    <p
      className={`${styles.activityCopy} ${paused ? styles.paused : ""}`}
      key={complete ? "complete" : phase.id}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <strong>{complete ? "Payment complete" : phase.title}</strong>
      <span>{complete ? `${allo ? "Merelin" : "Steve"} has received the simulated payment.` : phase.detail}</span>
    </p>
  );
}

export function PaymentApprovedBadge() {
  return (
    <span className={styles.approvalLabel}>
      <Check size={15} strokeWidth={2} aria-hidden="true" />
      <strong>Payment approved</strong>
    </span>
  );
}

export function EscrowReleaseScene({ phaseIndex, complete, paused, commitment, allo = false }: EscrowReleaseSceneProps) {
  const phase = escrowReleaseTimeline[Math.min(phaseIndex, escrowReleaseTimeline.length - 1)] ?? escrowReleaseTimeline[0];
  const unlocked = phaseIndex >= 5;
  const received = phaseIndex >= 7;
  const amount = allo ? "10" : "8";
  const fields = [
    { id: "recipient", label: allo ? "Recipient" : "Recipient wallet", value: allo ? "Merelin" : "0x71e4…b93A", note: allo ? "Shellwear Studio" : "Steve / Greyfriars Finance", matched: "Agent matched", phaseIndex: 1 },
    { id: "amount", label: "Amount", value: `${amount} TEST_USDC`, note: "Agreed price = reserved funds", matched: "Amount matched", phaseIndex: 2 },
    { id: "network", label: "Payment route", value: "TEST_USDC", note: allo ? "Local simulation" : "Base Sepolia", matched: "Route matched", phaseIndex: 3 },
    { id: "commitment", label: allo ? "Approved submission" : "Task commitment", value: `${commitment.slice(0, 8)}…${commitment.slice(-6)}`, note: allo ? "Human-approved collection" : "Frozen BOOTS assignment", matched: "Task linked", phaseIndex: 4 },
  ];

  return (
    <section
      className={`${styles.scene} ${allo ? styles.allo : ""} ${paused ? styles.paused : ""}`}
      data-phase={complete ? "complete" : phase.id}
      data-allo-stage={allo ? 15 : undefined}
      aria-label="Escrow Unlocked: simulated agent payment"
    >
      <div className={styles.approval}>
        <PaymentApprovedBadge />
      </div>

      <div className={`${styles.payment} ${phaseIndex > 0 ? styles.revealed : ""}`} aria-hidden={phaseIndex === 0}>
        <div className={styles.flow}>
          <div className={`${styles.account} ${unlocked ? styles.unlocked : ""}`}>
            <div className={styles.escrowLock} aria-hidden="true"><span className={`workflow-stage-lock ${styles.escrowLockIcon}`} /></div>
            <span>Task escrow</span>
            <strong>{received ? "0" : amount}<small> TEST_USDC</small></strong>
            {unlocked ? <small>{received ? "Released" : "Unlocked"}</small> : null}
          </div>

          <div className={styles.lane} aria-hidden="true">
            <span className={styles.laneLine} />
            <ArrowRight size={18} strokeWidth={1.5} />
          </div>

          <div className={`${styles.account} ${received ? styles.received : ""}`}>
            <div className={styles.agent}>
              <Image src={allo ? "/allo-designer-robot-standing-v2.png" : "/hired-agent-worker-robot-v4.png"} alt={allo ? "Merelin, the hired design agent" : "Steve, the hired finance agent"} width={allo ? 1254 : 1236} height={allo ? 1254 : 1272} />
            </div>
            <span>{allo ? "Merelin" : "Steve"}</span>
            <strong>{received ? `+${amount}` : "0"}<small> TEST_USDC</small></strong>
            {received ? <small>Payment received</small> : null}
          </div>

          {phase.id === "transfer" && !complete ? (
            <div className={styles.transfer} aria-hidden="true"><span>{amount}</span> TEST_USDC</div>
          ) : null}
        </div>

        <div className={styles.activity}>
          <EscrowReleaseActivity phaseIndex={phaseIndex} complete={complete} paused={paused} allo={allo} />
        </div>

        <dl className={styles.details} aria-label="Payment details">
          {fields.map((field) => {
            const matched = phaseIndex > field.phaseIndex;
            const active = phaseIndex === field.phaseIndex;
            return (
              <div key={field.id} className={`${styles.field} ${active ? styles.scanning : ""} ${matched ? styles.matched : ""}`}>
                <dt>{field.label}</dt>
                <dd>
                  <strong title={field.id === "commitment" ? commitment : undefined}>{field.value}</strong>
                  <span>{field.note}</span>
                  <small>{matched ? field.matched : active ? "Comparing details…" : "Pending"}</small>
                </dd>
              </div>
            );
          })}
        </dl>

        <footer className={`${styles.receipt} ${received ? styles.receiptVisible : ""}`} aria-hidden={!received}>
          <ReceiptText size={25} strokeWidth={1.4} aria-hidden="true" />
          <div>
            <strong>{complete ? "Payment receipt saved" : "Saving payment receipt…"}</strong>
            <span>{complete ? "Linked to the task and recorded in the demo ledger." : "Recording this simulated transfer."}</span>
          </div>
          <span className={styles.stamp}>{complete ? "Recorded" : "Saving"}</span>
        </footer>
      </div>
    </section>
  );
}
