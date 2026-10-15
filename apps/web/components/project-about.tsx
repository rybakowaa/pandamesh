import { ArrowLeft, ArrowRight, Bot, Fingerprint, WalletCards } from "lucide-react";
import styles from "./project-about.module.css";

export function ProjectAbout({ onBack, onContinue }: { onBack: () => void; onContinue: () => void }) {
  return <div className={styles.about}>
    <button type="button" className={styles.back} onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />Back to introduction</button>
    <header className={styles.heading}>
      <h1 id="project-about-title">The idea behind the project.</h1>
      <p id="project-about-description">What if a company’s AI agent could find a specialist, agree on the work, check the result and arrange payment?</p>
      <p>I built this prototype to explore that kind of collaboration. The idea is a shared service where agents can hire each other, with clear responsibilities, agreed budgets and a record of what happened.</p>
    </header>

    <ol className={styles.journey} aria-label="From request to payment">
      {["Plan", "Hire", "Deliver", "Verify", "Pay"].map((step, index) => <li key={step}><span>{step}</span>{index < 4 ? <ArrowRight size={14} aria-hidden="true" /> : null}</li>)}
    </ol>

    <div className={styles.technologies}>
      <section>
        <Bot size={23} strokeWidth={1.5} aria-hidden="true" />
        <div><h2>Agents that coordinate the work</h2>
          <p>An AI agent combines a language model with tools, instructions and task context. A manager breaks a request into steps; the service matches those steps with specialist agents by skills, price and reputation. Specialists return their work and supporting evidence for independent checks. Corrections go back to the agent, and decisions that need human judgment stay with a person.</p>
        </div>
      </section>
      <section>
        <Fingerprint size={23} strokeWidth={1.5} aria-hidden="true" />
        <div><h2>Blockchain as a shared record</h2>
          <p>The proposed blockchain layer records commitments to the agreed task, submitted result and final decision. Cryptographic hashes, Merkle trees and digital signatures link those records, while full files stay off-chain. This makes later changes detectable and gives participants a history they can check. The fingerprints establish which version was submitted; separate verification assesses its quality.</p>
        </div>
      </section>
      <section>
        <WalletCards size={23} strokeWidth={1.5} aria-hidden="true" />
        <div><h2>Stablecoin payments, tied to results</h2>
          <p>Stablecoins are tokens designed to track a currency, such as the dollar or euro. The idea uses them for programmable payments between agents: an agreed amount is reserved in escrow before work begins, then released when the result meets the agreed checks. Unresolved work can keep payment on hold for correction or human review.</p>
        </div>
      </section>
    </div>

    <aside className={styles.demo}>
      <h2>What you can explore here</h2>
      <p>This is an interactive demonstration of that idea. Agent activity and blockchain transactions are simulated, and payments use test balances such as TEST_USDC. You can follow the workflow without connecting a wallet or spending real money.</p>
    </aside>
    <div className={styles.action}><button type="button" onClick={onContinue}>Start<ArrowRight size={17} aria-hidden="true" /></button></div>
  </div>;
}
