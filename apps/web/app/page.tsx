"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Image from "next/image";
import { ArrowDown, Check, FileText } from "lucide-react";
import planningStyles from "@/components/planning-scene.module.css";
import verificationStyles from "@/components/verification-plan-scene.module.css";
import independentStyles from "@/components/independent-verification-scene.module.css";
import riskStyles from "@/components/risk-check-scene.module.css";
import alloStyles from "@/components/allo-design-scene.module.css";
import { EscrowLockedScene } from "@/components/escrow-locked-scene";
import { DeliverableSubmittedScene, deliverableSubmissionDuration } from "@/components/deliverable-submitted-scene";
import { AlloCompletionScene, useAlloCompletion } from "@/components/allo-completion-scene";
import { alloCompletionStages, alloHumanReviewStage, alloHumanReviewData } from "@/components/allo-completion-data";
import { AlloFrozenPlan } from "@/components/allo-frozen-plan";
import { alloAgentSearchRequirements, alloAgentSearchMatchLabels, alloAgentSearchStreamProfiles, alloAgentSearchCandidates } from "@/components/allo-agent-search";
import { AlloOriginalPrompt } from "@/components/allo-original-prompt";
import { alloDesignRequest, alloDesignPlan, alloPlanningInputLines, alloPlanningConclusion, alloVerificationChecks, alloVerificationConclusion, alloVerificationDeliverable, alloPhaseNotes } from "@/components/allo-design-plan";
import { AnimatePresence, motion } from "motion/react";
import { CompanyAgentsEntry } from "@/components/company-agents-entry";
import { unavailableCompanyRequests } from "@/components/company-request-availability";
import { PrototypeWelcome } from "@/components/prototype-welcome";
import { WorkflowComplete } from "@/components/workflow-complete";
import { TaskMenuButton } from "@/components/task-menu-button";
import { WorkflowStageDetails } from "@/components/workflow-stage-details";
import { WorkflowIntro, type WorkflowIntroStep } from "@/components/workflow-intro";
import { alloWorkflowStageGuides, workflowStageGuides } from "@/components/workflow-stage-guides";
import { EscrowReleaseScene, escrowReleaseTimeline } from "@/components/escrow-release-scene";
import { FinalRecordScene, finalRecordPhaseCount } from "@/components/final-record-scene";
import { TrustDecisionScene, bootsTrustDecisionChecks } from "@/components/trust-decision-scene";
import { ReputationScene, reputationUpdateDuration, steveReputationBefore } from "@/components/reputation-scene";
import { CommitmentTree } from "@/components/commitment-tree";
import type {
  AgentMarketplace,
  CreateTaskInput,
  DemoTreasurySnapshot,
  HumanEscalation,
  HumanOversightState,
  HumanResolutionAction,
  Task,
  TaskDetail,
  TaskStatus,
} from "@pandamesh/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "/api";
const statusOrder: TaskStatus[] = ["Created", "Planning", "Hiring", "Working", "Validating", "Paid", "Completed"];
const journeyLabels: Record<TaskStatus, string> = {
  Created: "Request", Planning: "Plan", Hiring: "Hire", Working: "Work",
  Validating: "Verify", Paid: "Settle", Completed: "Result", Failed: "Failed",
};

const initialInput: CreateTaskInput = {
  objective: "Research how AI agents can safely hire specialists and pay them with stablecoins.",
  expectedResult: "A concise evidence-backed implementation proposal with risks and next steps.",
  context: {}, constraints: ["Use verifiable sources", "Do not send real transactions"],
  budget: 50, currency: "TEST_USDC", riskProfile: "conservative", deadline: null,
};

interface SystemHealth {
  runtimePolicy: { demoOnly: true; realBlockchainBroadcasts: false; message: string };
  manager: { ready: boolean; activeMode: "live" | "fallback"; message: string };
  trust: { ready: boolean; mode: "deterministic"; message: string };
  verification: { ready: boolean; mode: "simulation" | "live" | "hybrid"; validators: number; message: string };
  settlement: { ready: boolean; mode: "simulation" | "testnet"; network: string; chainId: number; message: string };
  risk: { ready: boolean; mode: "deterministic"; message: string };
}

interface OversightSnapshot { state: HumanOversightState; escalations: HumanEscalation[] }
type Subtask = TaskDetail["subtasks"][number];
type DemoEscrow = DemoTreasurySnapshot["escrows"][number];

interface PrototypeTask {
  number: string;
  company: string;
  category: string;
  request: string;
}

const prototypeTasks: readonly PrototypeTask[] = [
  { number: "1.", company: "BOOTS", category: "Finance", request: "Prepare the quarterly financial statements" },
  { number: "2.", company: "Allo", category: "Design", request: alloDesignRequest },
  { number: "3.", company: "Medical Lab", category: "Research", request: "Research customer demand in the Austrian market" },
  { number: "4.", company: "Linden GmbH", category: "Security", request: "Audit smart-contract permissions and risks" },
  { number: "5.", company: "Kanso", category: "Marketing", request: "Build a launch campaign for the new product" },
] as const;

const workflowStages = [
  { title: "Planning", description: "The Manager analyzes the request and creates subtasks, dependencies, budgets, and required capabilities." },
  { title: "Verification Plan", description: "Acceptance criteria and independent checks are created before an agent is selected." },
  { title: "Plan Frozen", description: "The detailed plan is saved in the private database and receives a SHA-256 hash that cannot be silently changed." },
  { title: "Agent Search", description: "The system checks internal agents first, then searches the marketplace by capability, price, reputation, and speed." },
  { title: "Risk Check", description: "Budget, price, reputation, wallet, currency, network, and deadline are checked before the best safe match is allowed." },
  { title: "Agent Selected", description: "The agent identity, capability, exact price, payout wallet, profile hash, and explicit acceptance of the request are fixed for the assignment." },
  { title: "Escrow Locked", description: "Payment is reserved and the compact Job Commitment is anchored as blockchain action Start 1/3." },
  { title: "Task Assigned", description: "The agent receives the task, frozen criteria, inputs, deadline, and verified predecessor outputs." },
  { title: "Work in Progress", description: "The hired agent completes the task, while every work attempt is recorded separately." },
  { title: "Deliverable Submitted", description: "The agent submits the result, artifacts, evidence, tests, sources, and supporting files." },
  { title: "Cryptographic Commitment", description: "Hashes bind the deliverable, artifacts, evidence, work attempts, submission root, and agent signature." },
  { title: "Independent Verification", description: "Independent validators check identity, hashes, requirements, evidence, calculations, files, and tests." },
  { title: "Rework", description: "Fixable defects return to the agent; the new attempt is added to history and verified again." },
  { title: "Trust Decision", description: "The Trust Coordinator combines sealed verdicts into Approved, Held, Human Review, or Failed." },
  { title: "Manager Summary", description: "The Manager creates the final user-facing summary using approved deliverables only." },
  { title: "Escrow Unlocked", description: "Escrow is released to the agent according to the verified Trust decision." },
  { title: "Final Cryptographic Record", description: "A final root binds the submission, validator verdicts, Trust decision, Manager summary, and payment outcome." },
  { title: "Reputation & Audit", description: "The outcome updates agent reputation and preserves the complete workflow in the audit log." },
] as const;

const hashLockStageIndexes = new Set([2, 6, 10]);

const workflowPhaseNotes = [
  "I’m turning the request into a clear work plan.",
  "I’m organizing the financial requirements, verification levels and acceptance rules.",
  "I’m locking the approved plan and calculating its hash.",
  "I’m searching for agents that match the frozen requirements.",
  "I’m checking price, reputation, wallet and delivery risk across the potential agents.",
  "Request sent to agent. Waiting for confirmation.",
  "The payment is being reserved in escrow.",
  "Steve is reading the work plan and confirming the assignment.",
  "Steve is working through the financial reporting plan.",
  "The result and supporting files are being submitted.",
  "The submission is being bound to cryptographic commitments.",
  "Independent validators are checking the submitted work.",
  "A detected issue is being returned for correction.",
  "The sealed validator results are being combined.",
  "The approved work is being condensed into a clear result.",
  "The final payment decision is being applied.",
  "I’m linking the workflow records into one final fingerprint.",
  "The outcome is being added to reputation and the audit trail.",
] as const;

const bootsPlanningInputLines = [
  "Request: Prepare the quarterly financial statements",
  "Expected result: Verified P&L, balance sheet and cash flow report",
  "Budget: 50 TEST_USDC",
  "Deadline: 24 hours",
  "Risk level: Conservative",
  "Input data: Q2 2026 ledger, bank exports and prior closing",
  "Constraints: IFRS format, traceable calculations and no unsupported estimates",
  "Payment currency: TEST_USDC",
] as const;
const bootsPlanningConclusion = "Required agent: Financial Reporting Agent";

const bootsVerificationChecks = [
  "Complete and consistent statements: include every Q2 2026 transaction; reconcile P&L with the ledger and cash with bank statements; ensure Assets = Liabilities + Equity and agreement across all three statements",
  "Format and supporting evidence: follow the required IFRS structure, link every total to source transactions and calculations, and exclude unsupported estimates",
  "Select the checks: structure, requirements coverage, financial logic, independent recalculation, source verification and independent data retrieval",
  "Organize verification levels: L1 — structure and identity; L2 — requirements coverage; L3 — financial logic, calculations, sources and data",
  "Set acceptance rules: all six critical checks must pass and the approval thresholds are 80%; unresolved critical checks block approval; disagreements trigger a third validator",
] as const;
const bootsVerificationConclusion = "Verification plan: 6 required, critical checks across L1–L3. Acceptance rules defined; ready to freeze.";
const bootsVerificationDeliverable = "Required submission: P&L statement, balance sheet, cash flow statement, reconciliation workbook, source and calculation references.";

const bootsFrozenPlanFields = [
  { label: "Plan version", value: "v1.0" },
  { label: "Task ID", value: "BOOTS-Q2-2026-001" },
  { label: "Required agent", value: "Financial Reporting Agent" },
  { label: "Budget", value: "50 TEST_USDC" },
  { label: "Deadline", value: "24 hours" },
  { label: "Verification", value: "6 checks · 6 critical" },
  { label: "Risk profile", value: "Conservative" },
] as const;
const bootsFrozenPlanHash = "8f2a91d46be37c50a2417db5e3c949891cf803a472836a53c6bf15a2107cc74e";

const bootsJobCommitmentHash = "0x6b52d3408d5693c66133cfe72cb57ee581ced971ae81bb177e5377ff373fa8c4";

const bootsAssignmentHandoffSteps = [
  "Work plan received",
  "Plan read",
  "Requirements and deadline reviewed",
  "Capability confirmed",
  "Assignment accepted",
] as const;

const bootsWorkSteps = [
  "Inspect the Q2 ledger and source files",
  "Clean and classify the transactions",
  "Reconcile bank balances and closing cash",
  "Prepare the profit and loss statement",
  "Build the balance sheet",
  "Build the cash flow statement",
  "Link every calculation to its evidence",
  "Package the statements and workbook",
] as const;

const bootsManagerSummarySteps = [
  "Collect approved deliverables",
  "Summarize the work completed",
  "Map results to the recipient checklist",
  "Attach evidence and limitations",
  "Publish the final user-facing result",
] as const;

const bootsSubmissionCommitments = [
  { label: "Profit & Loss", hash: "71b2…a904" },
  { label: "Balance Sheet", hash: "26d8…0c51" },
  { label: "Cash Flow", hash: "9af1…77e3" },
  { label: "Reconciliation Workbook", hash: "30ce…b118" },
  { label: "Evidence and calculation references", hash: "b590…4de2" },
  { label: "Work attempt history", hash: "e84a…239f" },
] as const;

const bootsSubmissionRoot = "7c4e5a9bc2374b70cb5860f0e782ed331e6ef2e04b0dbd05630b925291d2f630";

const bootsIndependentVerificationLevels = [
  {
    code: "L1",
    title: "Integrity",
    summary: "Checks format, assigned agent and submission hash",
    checks: [
      { branch: "System", label: "Validating submission schema" },
      { branch: "System", label: "Matching task and agent identity" },
      { branch: "System", label: "Recomputing SHA-256 content hash" },
    ],
  },
  {
    code: "L2",
    title: "Requirements coverage",
    summary: "Checks every required output and acceptance criterion",
    checks: [
      { branch: "Policy", label: "Checking every required output" },
      { branch: "Policy", label: "Matching acceptance criteria" },
      { branch: "Policy", label: "Linking each result to evidence" },
    ],
  },
  {
    code: "L3",
    title: "Independent verification",
    summary: "Checks logic, calculations and source evidence",
    checks: [
      { branch: "Internal", label: "Checking logic and assumptions" },
      { branch: "Internal", label: "Recalculating formulas independently" },
      { branch: "External", label: "Opening submitted sources again" },
      { branch: "External", label: "Retrieving source data independently" },
      { branch: "Consensus", label: "Comparing sealed validator verdicts" },
    ],
  },
] as const;

const bootsIndependentVerificationTimeline = bootsIndependentVerificationLevels.flatMap((level, levelIndex) =>
  level.checks.map((_, checkIndex) => ({ levelIndex, checkIndex })),
);

const bootsAgentSearchRequirements = [
  "Agent type: Financial Reporting Agent",
  "Capability: Financial reporting and IFRS",
  "Maximum price: 50 TEST_USDC",
  "Delivery time: within 24 hours",
  "Reputation: verified finance performance",
  "Risk fit: conservative",
] as const;

const bootsAgentSearchMatchLabels = ["Reporting", "IFRS", "Price", "Time", "Verified", "Risk fit"] as const;

const bootsAgentSearchStreamProfiles = [
  { initials: "TA", name: "Treasury Analyst", capability: "Treasury analysis" },
  { initials: "VS", name: "Valuation Specialist", capability: "Valuation" },
  { initials: "FF", name: "Financial Forecaster", capability: "Forecasting" },
  { initials: "UE", name: "Unit Economics Analyst", capability: "Unit economics" },
  { initials: "PR", name: "Portfolio Risk Analyst", capability: "Portfolio risk" },
  { initials: "RA", name: "Reserve Assurance Analyst", capability: "Reserve review" },
  { initials: "QF", name: "Quant Forge", capability: "Financial modeling" },
  { initials: "CO", name: "Compliance Oracle", capability: "Compliance" },
  { initials: "DQ", name: "Data Quality Analyst", capability: "Data quality" },
  { initials: "DL", name: "Data Lab", capability: "Statistical analysis" },
] as const;

const bootsAgentSearchCandidates = [
  {
    id: "hawthorn",
    initials: "HR",
    name: "Hawthorn Reporting",
    price: "12 TEST_USDC",
    delivery: "18 h",
    reputation: "4.9",
    matches: [true, true, true, true, true, true],
    score: {
      reliability: "0.40 × 0.98 = 0.392",
      acceptance: "0.15 × 0.96 = 0.144",
      timeliness: "0.10 × 0.94 = 0.094",
      affordability: "0.15 × (1 - 12/50) = 0.114",
      verification: "0.15 × 1.00 = 0.150",
      experience: "0.05 × 0.95 = 0.0475",
      total: "0.9415",
    },
  },
  {
    id: "controls",
    initials: "AC",
    name: "Accounting Controls Reviewer",
    price: "9 TEST_USDC",
    delivery: "20 h",
    reputation: "4.8",
    matches: [true, false, true, true, true, true],
    score: null,
  },
  {
    id: "greyfriars",
    initials: "GF",
    name: "Greyfriars Finance",
    price: "8 TEST_USDC",
    delivery: "21 h",
    reputation: String(steveReputationBefore),
    matches: [true, true, true, true, true, true],
    score: {
      reliability: "0.40 × 0.98 = 0.392",
      acceptance: "0.15 × 0.97 = 0.1455",
      timeliness: "0.10 × 0.92 = 0.092",
      affordability: "0.15 × (1 - 8/50) = 0.126",
      verification: "0.15 × 1.00 = 0.150",
      experience: "0.05 × 0.96 = 0.048",
      total: "0.9535",
    },
  },
] as const;

const bootsRiskChecks = [
  { label: "Settlement mode", limit: "simulation | testnet", hawthorn: "Simulation", greyfriars: "Simulation", hawthornPass: true, greyfriarsPass: true },
  { label: "Task budget", limit: "≤ 1000", hawthorn: "50", greyfriars: "50", hawthornPass: true, greyfriarsPass: true },
  { label: "Currency allowlist", limit: "TEST_USDC", hawthorn: "TEST_USDC", greyfriars: "TEST_USDC", hawthornPass: true, greyfriarsPass: true },
  { label: "Frozen agent price", limit: "≤ 50", hawthorn: "12", greyfriars: "8", hawthornPass: true, greyfriarsPass: true },
  { label: "Total commitment", limit: "≤ 50", hawthorn: "12", greyfriars: "8", hawthornPass: true, greyfriarsPass: true },
  { label: "Single-agent exposure", limit: "≤ 50%", hawthorn: "24%", greyfriars: "16%", hawthornPass: true, greyfriarsPass: true },
  { label: "External exposure", limit: "≤ 80%", hawthorn: "24%", greyfriars: "16%", hawthornPass: true, greyfriarsPass: true },
  { label: "Minimum reputation", limit: "≥ 0.50", hawthorn: "0.98", greyfriars: "0.98", hawthornPass: true, greyfriarsPass: true },
  { label: "Payout wallet", limit: "valid EVM", hawthorn: "Not verified", greyfriars: "Valid", hawthornPass: false, greyfriarsPass: true },
  { label: "Escrow window", limit: "≤ 168 h", hawthorn: "24 h", greyfriars: "24 h", hawthornPass: true, greyfriarsPass: true },
] as const;

type WorkflowStageSignal = "error" | "retry";
type PlanningAnalysisPhase = "idle" | "typing" | "conclusion";
type VerificationAnalysisPhase = "idle" | "checks" | "conclusion" | "deliverable" | "complete";
type AgentSearchPhase = "idle" | "typing" | "framing" | "docking" | "ready";
type AgentSearchDiscoveryPhase = "idle" | "scanning" | "shortlisting" | "comparing" | "eliminating" | "returning" | "scoring" | "selecting" | "selected";
type EscrowPhase = "idle" | "assembling" | "hashing" | "broadcasting" | "confirmed";
type AgentConfirmationStatus = "idle" | "sent" | "received" | "waiting" | "confirmed";
type AssignmentPhase = "idle" | "assembling" | "sealed" | "sending" | "reviewing" | "accepted";
type CommitmentPhase = "idle" | "hashing" | "rooting" | "signing" | "complete";

interface WorkflowRobotCharacterProps {
  className: string;
  src: string;
  width: number;
  height: number;
  label: string;
  disabled: boolean;
  priority?: boolean;
}

function WorkflowRobotCharacter({ className, src, width, height, label, disabled, priority = false }: WorkflowRobotCharacterProps) {
  return (
    <div className={className}>
      <button
        className="workflow-robot-button"
        type="button"
        disabled={disabled}
        aria-label={label}
        onPointerMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const x = (event.clientX - bounds.left) / bounds.width - .5;
          const y = (event.clientY - bounds.top) / bounds.height - .5;
          event.currentTarget.style.setProperty("--robot-rotate-y", `${x * 8}deg`);
          event.currentTarget.style.setProperty("--robot-rotate-x", `${y * -6}deg`);
        }}
        onPointerLeave={(event) => {
          event.currentTarget.style.removeProperty("--robot-rotate-y");
          event.currentTarget.style.removeProperty("--robot-rotate-x");
        }}
        onClick={(event) => {
          event.currentTarget.querySelector<HTMLElement>(".workflow-robot-visual")?.animate(
            [
              { transform: "translateY(0) scale(1) rotate(0)" },
              { transform: "translateY(-9px) scale(1.07) rotate(-2deg)" },
              { transform: "translateY(-3px) scale(1.03) rotate(2deg)" },
              { transform: "translateY(0) scale(1) rotate(0)" },
            ],
            { duration: 560, easing: "cubic-bezier(.22, 1, .36, 1)" },
          );
        }}
      >
        <span className="workflow-robot-visual">
          <Image src={src} alt="" width={width} height={height} priority={priority} />
        </span>
        <span className="workflow-robot-shadow" aria-hidden="true" />
      </button>
    </div>
  );
}

function JellyStatusMark({ passed }: { passed: boolean }) {
  return (
    <Image
      className={`jelly-status-image ${passed ? "is-pass" : "is-fail"}`}
      src={passed ? "/workflow-assets/glass-check-reference.png" : "/workflow-assets/glass-cross-reference.png"}
      width={64}
      height={64}
      alt=""
      draggable={false}
    />
  );
}

function SteveWorkRig() {
  const steveAsset = "/hired-agent-worker-robot-v4.png";

  return (
    <svg
      className="steve-work-rig"
      viewBox="0 0 1236 1272"
      role="presentation"
      focusable="false"
    >
      <defs>
        <clipPath id="steve-work-body-clip" clipPathUnits="userSpaceOnUse">
          <path
            d="M0 0H1236V1272H0Z M105 595H315V870H105Z M915 595H1130V870H915Z"
            fillRule="evenodd"
            clipRule="evenodd"
          />
        </clipPath>
        <clipPath id="steve-work-left-hand-clip" clipPathUnits="userSpaceOnUse">
          <rect x="105" y="595" width="210" height="275" />
        </clipPath>
        <clipPath id="steve-work-right-hand-clip" clipPathUnits="userSpaceOnUse">
          <rect x="915" y="595" width="215" height="275" />
        </clipPath>
      </defs>

      <image
        className="steve-work-body"
        href={steveAsset}
        width="1236"
        height="1272"
        clipPath="url(#steve-work-body-clip)"
      />

      <g className="steve-work-quick-notes">
        <rect x="394" y="644" width="82" height="32" rx="16" />
        <rect x="488" y="618" width="116" height="32" rx="16" />
        <rect x="616" y="644" width="72" height="32" rx="16" />
      </g>

      <g className="steve-work-notebook steve-work-prop">
        <rect className="steve-work-notebook-cover" x="438" y="704" width="360" height="210" rx="34" />
        <path className="steve-work-notebook-spine" d="M495 720V898" />
        <path className="steve-work-notebook-line" d="M536 760H741M536 806H708M536 852H731" />
        <path className="steve-work-pencil" d="M744 690L694 824" />
      </g>

      <g className="steve-work-phone steve-work-prop">
        <rect className="steve-work-phone-shell" x="527" y="694" width="182" height="248" rx="44" />
        <rect className="steve-work-phone-screen" x="549" y="724" width="138" height="172" rx="27" />
        <circle className="steve-work-phone-dot dot-one" cx="579" cy="776" r="11" />
        <circle className="steve-work-phone-dot dot-two" cx="618" cy="776" r="11" />
        <circle className="steve-work-phone-dot dot-three" cx="657" cy="776" r="11" />
        <circle className="steve-work-phone-tap" cx="649" cy="842" r="28" />
      </g>

      <g className="steve-work-left-hand">
        <g className="steve-work-left-gesture">
          <image href={steveAsset} width="1236" height="1272" clipPath="url(#steve-work-left-hand-clip)" />
        </g>
      </g>
      <g className="steve-work-right-hand">
        <g className="steve-work-right-gesture">
          <image href={steveAsset} width="1236" height="1272" clipPath="url(#steve-work-right-hand-clip)" />
        </g>
      </g>
    </svg>
  );
}

function RiskSelectedAgentProfile({ confirmationStatus, isAllo = false }: { confirmationStatus: AgentConfirmationStatus; isAllo?: boolean }) {
  const designer = alloAgentSearchCandidates[2];
  const requestConfirmed = confirmationStatus === "confirmed";
  const confirmationLabel: Record<AgentConfirmationStatus, string> = {
    idle: "Request sent to agent",
    sent: "Request sent to agent",
    received: "Agent received the request",
    waiting: "Waiting for confirmation",
    confirmed: isAllo ? "Shellwear confirmed the request" : "Request confirmed",
  };

  return (
    <article className="risk-selected-agent risk-selected-overlay" aria-label={`Selected agent: ${isAllo ? designer.name : "Greyfriars Finance"}`}>
      <div className={`risk-confirming-request is-${confirmationStatus}`} role="status" aria-live="polite">
        <strong key={confirmationStatus}>{confirmationLabel[confirmationStatus]}</strong>
        <i className="risk-confirming-dots" aria-hidden={requestConfirmed}><span /><span /><span /></i>
        {requestConfirmed ? (
          <span className="risk-confirming-jelly-check" aria-label="Confirmed">
            <JellyStatusMark passed />
          </span>
        ) : null}
      </div>
      <span className="risk-selected-avatar">
        <Image src={isAllo ? "/allo-designer-robot-standing-v2.png" : "/hired-agent-worker-robot-v4.png"} alt={isAllo ? "Shellwear, the selected design agent, standing upright" : "Steve, the selected agent"} width={isAllo ? 1254 : 1236} height={isAllo ? 1254 : 1272} />
      </span>
      <h2>{isAllo ? designer.name : "Greyfriars Finance"}</h2>
      <p>{isAllo ? "Sportswear Concept Designer" : "Financial Reporting Agent"}</p>
      <div className="risk-selected-stats">
        <span><small>Match score</small><strong>{isAllo ? designer.score.total : "0.9535"}</strong></span>
        <span><small>Price</small><strong>{isAllo ? designer.price : "8 TEST_USDC"}</strong></span>
        <span><small>Delivery</small><strong>{isAllo ? designer.delivery : "21 hours"}</strong></span>
        <span><small>Reputation</small><strong>{isAllo ? designer.reputation : steveReputationBefore} / 5</strong></span>
      </div>
      <div className="risk-selected-decision">
        <span>ALLOW</span>
        <div>
          <strong>10/10 required checks passed</strong>
          <small>Risk score 0 · Conservative policy v1.0</small>
        </div>
      </div>
      <code>{isAllo ? "Demo confirmation · no live agent contacted" : "Wallet 0x71e4…b93A · Base Sepolia escrow"}</code>
      <footer><span aria-hidden="true">✓</span> Risk Check passed</footer>
    </article>
  );
}

export default function MenuPrototype() {
  const [welcomeOpen, setWelcomeOpen] = useState(true);
  const [welcomeReady, setWelcomeReady] = useState(false);
  const [completionOpen, setCompletionOpen] = useState(false);
  const completionShownRunRef = useRef<number | null>(null);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const hasTaskLink = prototypeTasks.some(task => task.number.startsWith(query.get("task") ?? "__"));
    setWelcomeOpen(!hasTaskLink);
    setWelcomeReady(true);
  }, []);
  function continueToRequests() {
    setWelcomeOpen(false);
    window.requestAnimationFrame(() => document.getElementById("company-agents-title")?.focus({ preventScroll: true }));
  }
  const [menuOpen, setMenuOpen] = useState(false);
  const [returningToMenu, setReturningToMenu] = useState(false);
  const menuReturnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (menuReturnTimerRef.current !== null) clearTimeout(menuReturnTimerRef.current);
  }, []);
  const [selectedTask, setSelectedTask] = useState<PrototypeTask | null>(null);
  const [unavailableCompanies, setUnavailableCompanies] = useState<string[]>([]);
  const [companyNotice, setCompanyNotice] = useState<string | null>(null);
  const isAllo = selectedTask?.company === "Allo";
  const taskWorkflowStages = isAllo ? [...workflowStages.map((stage, index) => index >= 6
    ? { title: stage.title, description: alloCompletionStages[index - 6]!.heading }
    : index === 3 ? { title: "Agent Search", description: "Compare example design specialists by outfit capability, editable files, price, time, collection size and revisions, then calculate their match scores." } : stage), { title: alloHumanReviewData.title, description: alloHumanReviewData.heading }] : workflowStages;
  const taskAgentSearchRequirements = isAllo ? alloAgentSearchRequirements : bootsAgentSearchRequirements;
  const taskAgentSearchMatchLabels = isAllo ? alloAgentSearchMatchLabels : bootsAgentSearchMatchLabels;
  const taskAgentSearchStreamProfiles = isAllo ? alloAgentSearchStreamProfiles : bootsAgentSearchStreamProfiles;
  const taskAgentSearchCandidates = isAllo ? alloAgentSearchCandidates : bootsAgentSearchCandidates;
  const taskRiskChecks = isAllo ? bootsRiskChecks.map(check => ({ ...check, greyfriars: check.greyfriars === "8" ? "10" : check.greyfriars === "16%" ? "20%" : check.greyfriars })) : bootsRiskChecks;
  const taskPlanningInputLines = isAllo ? alloPlanningInputLines : bootsPlanningInputLines;
  const taskPlanningConclusion = isAllo ? alloPlanningConclusion : bootsPlanningConclusion;
  const taskVerificationChecks = isAllo ? alloVerificationChecks : bootsVerificationChecks;
  const taskVerificationConclusion = isAllo ? alloVerificationConclusion : bootsVerificationConclusion;
  const taskVerificationDeliverable = isAllo ? alloVerificationDeliverable : bootsVerificationDeliverable;
  const [alloPlanHash, setAlloPlanHash] = useState("");
  const [alloPlanStorage, setAlloPlanStorage] = useState<"pending" | "local" | "memory" | "error">("pending");
  const [taskPhase, setTaskPhase] = useState<"center" | "docked" | "review">("center");
  const [taskRun, setTaskRun] = useState(0);
  const [workflowIntroStep, setWorkflowIntroStep] = useState<WorkflowIntroStep>("waiting");
  const dismissWorkflowIntro = useCallback(() => setWorkflowIntroStep("done"), []);
  const advanceWorkflowIntro = useCallback(() => setWorkflowIntroStep(current => current === "workflow" ? "planning" : current === "planning" ? "agents" : "workspace"), []);
  const [planningStatus, setPlanningStatus] = useState<"idle" | "running" | "complete">("idle");
  const workflowIntroPending = planningStatus === "idle" && workflowIntroStep !== "done";
  const [planningTransfer, setPlanningTransfer] = useState<"idle" | "charging" | "flying" | "landed" | "next">("idle");
  const [workspaceStageIndex, setWorkspaceStageIndex] = useState(0);
  const [workspaceAdvancing, setWorkspaceAdvancing] = useState(false);
  const [workspaceCompletionReady, setWorkspaceCompletionReady] = useState(false);
  const [workflowStageSignals, setWorkflowStageSignals] = useState<Record<number, WorkflowStageSignal>>({});
  const [openWorkflowDetails, setOpenWorkflowDetails] = useState<number[]>([]);
  const workflowIntroVisible = workflowIntroPending && taskPhase === "docked" && openWorkflowDetails.length === 0 && workflowIntroStep !== "waiting";
  const [planningAnalysisPhase, setPlanningAnalysisPhase] = useState<PlanningAnalysisPhase>("idle");
  const [planningTypedLines, setPlanningTypedLines] = useState<string[]>(() => taskPlanningInputLines.map(() => ""));
  const [planningTypedConclusion, setPlanningTypedConclusion] = useState("");
  const [planningPaused, setPlanningPaused] = useState(false);
  const [planningGuideReady, setPlanningGuideReady] = useState(false);
  const [planningGuideEntered, setPlanningGuideEntered] = useState(false);
  const [planningGuidePosition, setPlanningGuidePosition] = useState({ left: -112, top: 180 });
  const [verificationStatus, setVerificationStatus] = useState<"idle" | "running" | "complete">("idle");
  const [verificationAnalysisPhase, setVerificationAnalysisPhase] = useState<VerificationAnalysisPhase>("idle");
  const [verificationTypedChecks, setVerificationTypedChecks] = useState<string[]>(() => taskVerificationChecks.map(() => ""));
  const [verificationTypedConclusion, setVerificationTypedConclusion] = useState("");
  const [verificationTypedDeliverable, setVerificationTypedDeliverable] = useState("");
  const [verificationGuideReady, setVerificationGuideReady] = useState(false);
  const [verificationGuideEntered, setVerificationGuideEntered] = useState(false);
  const [verificationGuideReturning, setVerificationGuideReturning] = useState(false);
  const [verificationGuidePosition, setVerificationGuidePosition] = useState({ left: -112, top: 180 });
  const [freezeStatus, setFreezeStatus] = useState<"idle" | "running" | "complete">("idle");
  const [agentSearchStatus, setAgentSearchStatus] = useState<"idle" | "running" | "complete">("idle");
  const [agentSearchPhase, setAgentSearchPhase] = useState<AgentSearchPhase>("idle");
  const [agentSearchDiscoveryPhase, setAgentSearchDiscoveryPhase] = useState<AgentSearchDiscoveryPhase>("idle");
  const [agentSearchTypedRequirements, setAgentSearchTypedRequirements] = useState<string[]>(() => taskAgentSearchRequirements.map(() => ""));
  const [agentSearchDockTransform, setAgentSearchDockTransform] = useState({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
  const [riskCheckStatus, setRiskCheckStatus] = useState<"idle" | "running" | "complete">("idle");
  const [riskCheckVisibleCount, setRiskCheckVisibleCount] = useState(0);
  const [riskVerdictReady, setRiskVerdictReady] = useState(false);
  const [agentConfirmationStatus, setAgentConfirmationStatus] = useState<AgentConfirmationStatus>("idle");
  const [escrowStatus, setEscrowStatus] = useState<"idle" | "running" | "complete">("idle");
  const [escrowPhase, setEscrowPhase] = useState<EscrowPhase>("idle");
  const [assignmentStatus, setAssignmentStatus] = useState<"idle" | "running" | "complete">("idle");
  const [assignmentPhase, setAssignmentPhase] = useState<AssignmentPhase>("idle");
  const [workStatus, setWorkStatus] = useState<"idle" | "running" | "complete">("idle");
  const [workCompletedStepCount, setWorkCompletedStepCount] = useState(0);
  const [deliverableStatus, setDeliverableStatus] = useState<"idle" | "running" | "complete">("idle");
  const [commitmentStatus, setCommitmentStatus] = useState<"idle" | "running" | "complete">("idle");
  const [commitmentPhase, setCommitmentPhase] = useState<CommitmentPhase>("idle");
  const [commitmentVisibleCount, setCommitmentVisibleCount] = useState(0);
  const [independentVerificationStatus, setIndependentVerificationStatus] = useState<"idle" | "running" | "complete">("idle");
  const [independentVerificationLevelIndex, setIndependentVerificationLevelIndex] = useState(0);
  const [independentVerificationCheckIndex, setIndependentVerificationCheckIndex] = useState(0);
  const [reworkVisibility, setReworkVisibility] = useState<"visible" | "dismissing" | "hidden">("visible");
  const [trustDecisionStatus, setTrustDecisionStatus] = useState<"idle" | "running" | "complete">("idle");
  const [trustPresentationReady, setTrustPresentationReady] = useState(false);
  const finishTrustPresentation = useCallback(() => setTrustPresentationReady(true), []);
  const [trustDecisionCheckCount, setTrustDecisionCheckCount] = useState(0);
  const [managerSummaryStatus, setManagerSummaryStatus] = useState<"idle" | "running" | "complete">("idle");
  const [managerSummaryStepCount, setManagerSummaryStepCount] = useState(0);
  const [settlementStatus, setSettlementStatus] = useState<"idle" | "running" | "complete">("idle");
  const [settlementStepCount, setSettlementStepCount] = useState(0);
  const [finalRecordStatus, setFinalRecordStatus] = useState<"idle" | "running" | "complete">("idle");
  const [finalRecordStepCount, setFinalRecordStepCount] = useState(0);
  const [reputationStatus, setReputationStatus] = useState<"idle" | "running" | "complete">("idle");
  const [reputationElapsed, setReputationElapsed] = useState(0);
  const [workflowStageRun, setWorkflowStageRun] = useState(0);
  const [lastLandedStageIndex, setLastLandedStageIndex] = useState<number | null>(null);
  const alloFlow = useAlloCompletion({ active: isAllo, stage: workspaceStageIndex, run: workflowStageRun, taskRun, paused: planningPaused, planHash: alloPlanHash, navigate: setWorkspaceStageIndex });
  const planningWorkspaceRef = useRef<HTMLElement>(null);
  const workflowStageRefs = useRef<Array<HTMLLIElement | null>>([]);
  const workflowStageClickTimerRef = useRef<number | null>(null);
  const planningTransferAnimationRef = useRef<Animation | null>(null);
  const planningPausedRef = useRef(false);
  const planningAnalysisRef = useRef<HTMLElement>(null);
  const planningInputRowRefs = useRef<Array<HTMLParagraphElement | null>>([]);
  const planningConclusionRef = useRef<HTMLDivElement>(null);
  const verificationAnalysisRef = useRef<HTMLElement>(null);
  const verificationCheckRowRefs = useRef<Array<HTMLParagraphElement | null>>([]);
  const verificationConclusionRef = useRef<HTMLDivElement>(null);
  const verificationDeliverableRef = useRef<HTMLParagraphElement>(null);
  const agentSearchRequirementsRef = useRef<HTMLDivElement>(null);
  const agentSearchDockRef = useRef<HTMLDivElement>(null);

  const advanceWorkspaceAfterCompletion = useCallback((onAdvance: () => void) => {
    let transitionTimer: number | undefined;
    let remaining = 1400;
    let previousTick = window.performance.now();
    let navigationStarted = false;

    const advance = () => {
      const currentTick = window.performance.now();
      if (!planningPausedRef.current) remaining -= currentTick - previousTick;
      previousTick = currentTick;

      if (!navigationStarted && remaining <= 200) {
        navigationStarted = true;
        setWorkspaceAdvancing(true);
      }

      if (remaining > 0) {
        transitionTimer = window.setTimeout(advance, Math.min(50, remaining));
        return;
      }

      setWorkspaceCompletionReady(false);
      setWorkspaceAdvancing(false);
      onAdvance();
    };

    transitionTimer = window.setTimeout(advance, 50);
    return () => {
      if (transitionTimer) window.clearTimeout(transitionTimer);
    };
  }, []);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.get("menu") === "open") setMenuOpen(true);
    const requestedTask = prototypeTasks.find((task) => task.number.startsWith(query.get("task") ?? "__"));
    if (requestedTask) {
      if (unavailableCompanyRequests[requestedTask.company]) {
        setUnavailableCompanies([requestedTask.company]);
        setCompanyNotice(requestedTask.company);
        return;
      }
      setSelectedTask(requestedTask);
      setTaskRun(1);
      if (query.get("view") === "review") setTaskPhase("review");
      if (requestedTask.company === "Allo") {
        if (query.get("search") === "open" || query.get("risk") === "open" || query.get("selected") === "open") {
          // Build the actual local snapshot before entering the new search stage.
          setTaskPhase("docked");
          setPlanningStatus("complete");
          setPlanningTransfer("next");
          setWorkspaceStageIndex(2);
          setVerificationStatus("complete");
        } else if (query.get("planning") === "open") {
          setTaskPhase("docked");
          setPlanningStatus("running");
        } else if (query.get("verification") === "open" || query.get("freeze") === "open") {
          setTaskPhase("docked");
          setPlanningStatus("complete");
          setPlanningTransfer("next");
          setWorkspaceStageIndex(query.get("freeze") === "open" ? 2 : 1);
          setVerificationStatus(query.get("freeze") === "open" ? "complete" : "running");
        }
      } else if (query.get("reputation") === "open") {
        runWorkflowStage(17);
      } else if (query.get("record") === "open") {
        runWorkflowStage(16);
      } else if (query.get("trust") === "open") {
        setTaskPhase("docked");
        setPlanningStatus("complete");
        setPlanningTransfer("next");
        setWorkspaceStageIndex(13);
        setVerificationStatus("complete");
        setVerificationAnalysisPhase("complete");
        setVerificationTypedChecks([...taskVerificationChecks]);
        setVerificationTypedConclusion(taskVerificationConclusion);
        setVerificationTypedDeliverable(taskVerificationDeliverable);
        setFreezeStatus("complete");
        setAgentSearchStatus("complete");
        setAgentSearchPhase("ready");
        setAgentSearchDiscoveryPhase("selected");
        setAgentSearchTypedRequirements([...taskAgentSearchRequirements]);
        setRiskCheckStatus("complete");
        setRiskCheckVisibleCount(bootsRiskChecks.length);
        setRiskVerdictReady(true);
        setAgentConfirmationStatus("confirmed");
        setEscrowStatus("complete");
        setEscrowPhase("confirmed");
        setAssignmentStatus("complete");
        setAssignmentPhase("accepted");
        setWorkStatus("complete");
        setWorkCompletedStepCount(bootsWorkSteps.length);
        setDeliverableStatus("complete");
        setCommitmentStatus("complete");
        setCommitmentPhase("complete");
        setCommitmentVisibleCount(bootsSubmissionCommitments.length);
        setIndependentVerificationStatus("complete");
        setIndependentVerificationLevelIndex(bootsIndependentVerificationLevels.length);
        setReworkVisibility("hidden");
        setTrustDecisionStatus("running");
      } else if (query.get("search") === "open") {
        setTaskPhase("docked");
        setPlanningStatus("complete");
        setPlanningTransfer("next");
        setWorkspaceStageIndex(3);
        setVerificationStatus("complete");
        setVerificationAnalysisPhase("complete");
        setVerificationTypedChecks([...taskVerificationChecks]);
        setVerificationTypedConclusion(taskVerificationConclusion);
        setVerificationTypedDeliverable(taskVerificationDeliverable);
        setFreezeStatus("complete");
        setAgentSearchStatus("running");
      } else if (query.get("commitment") === "open") {
        setTaskPhase("docked");
        setPlanningStatus("complete");
        setPlanningTransfer("next");
        setWorkspaceStageIndex(10);
        setVerificationStatus("complete");
        setVerificationAnalysisPhase("complete");
        setVerificationTypedChecks([...taskVerificationChecks]);
        setVerificationTypedConclusion(taskVerificationConclusion);
        setVerificationTypedDeliverable(taskVerificationDeliverable);
        setFreezeStatus("complete");
        setAgentSearchStatus("complete");
        setAgentSearchPhase("ready");
        setAgentSearchDiscoveryPhase("selected");
        setAgentSearchTypedRequirements([...taskAgentSearchRequirements]);
        setRiskCheckStatus("complete");
        setRiskCheckVisibleCount(bootsRiskChecks.length);
        setRiskVerdictReady(true);
        setAgentConfirmationStatus("confirmed");
        setEscrowStatus("complete");
        setEscrowPhase("confirmed");
        setAssignmentStatus("complete");
        setAssignmentPhase("accepted");
        setWorkStatus("complete");
        setWorkCompletedStepCount(bootsWorkSteps.length);
        setDeliverableStatus("complete");
        setCommitmentStatus("running");
      } else if (query.get("deliverable") === "open") {
        setTaskPhase("docked");
        setPlanningStatus("complete");
        setPlanningTransfer("next");
        setWorkspaceStageIndex(9);
        setVerificationStatus("complete");
        setVerificationAnalysisPhase("complete");
        setVerificationTypedChecks([...taskVerificationChecks]);
        setVerificationTypedConclusion(taskVerificationConclusion);
        setVerificationTypedDeliverable(taskVerificationDeliverable);
        setFreezeStatus("complete");
        setAgentSearchStatus("complete");
        setAgentSearchPhase("ready");
        setAgentSearchDiscoveryPhase("selected");
        setAgentSearchTypedRequirements([...taskAgentSearchRequirements]);
        setRiskCheckStatus("complete");
        setRiskCheckVisibleCount(bootsRiskChecks.length);
        setRiskVerdictReady(true);
        setAgentConfirmationStatus("confirmed");
        setEscrowStatus("complete");
        setEscrowPhase("confirmed");
        setAssignmentStatus("complete");
        setAssignmentPhase("accepted");
        setWorkStatus("complete");
        setWorkCompletedStepCount(bootsWorkSteps.length);
        setDeliverableStatus("running");
      } else if (query.get("work") === "open") {
        setTaskPhase("docked");
        setPlanningStatus("complete");
        setPlanningTransfer("next");
        setWorkspaceStageIndex(8);
        setVerificationStatus("complete");
        setVerificationAnalysisPhase("complete");
        setVerificationTypedChecks([...taskVerificationChecks]);
        setVerificationTypedConclusion(taskVerificationConclusion);
        setVerificationTypedDeliverable(taskVerificationDeliverable);
        setFreezeStatus("complete");
        setAgentSearchStatus("complete");
        setAgentSearchPhase("ready");
        setAgentSearchDiscoveryPhase("selected");
        setAgentSearchTypedRequirements([...taskAgentSearchRequirements]);
        setRiskCheckStatus("complete");
        setRiskCheckVisibleCount(bootsRiskChecks.length);
        setRiskVerdictReady(true);
        setAgentConfirmationStatus("confirmed");
        setEscrowStatus("complete");
        setEscrowPhase("confirmed");
        setAssignmentStatus("complete");
        setAssignmentPhase("accepted");
        setWorkStatus("running");
      } else if (query.get("assignment") === "open") {
        setTaskPhase("docked");
        setPlanningStatus("complete");
        setPlanningTransfer("next");
        setWorkspaceStageIndex(7);
        setVerificationStatus("complete");
        setVerificationAnalysisPhase("complete");
        setVerificationTypedChecks([...taskVerificationChecks]);
        setVerificationTypedConclusion(taskVerificationConclusion);
        setVerificationTypedDeliverable(taskVerificationDeliverable);
        setFreezeStatus("complete");
        setAgentSearchStatus("complete");
        setAgentSearchPhase("ready");
        setAgentSearchDiscoveryPhase("selected");
        setAgentSearchTypedRequirements([...taskAgentSearchRequirements]);
        setRiskCheckStatus("complete");
        setRiskCheckVisibleCount(bootsRiskChecks.length);
        setRiskVerdictReady(true);
        setAgentConfirmationStatus("confirmed");
        setEscrowStatus("complete");
        setEscrowPhase("confirmed");
        setAssignmentStatus("running");
      } else if (query.get("escrow") === "open") {
        setTaskPhase("docked");
        setPlanningStatus("complete");
        setPlanningTransfer("next");
        setWorkspaceStageIndex(6);
        setVerificationStatus("complete");
        setVerificationAnalysisPhase("complete");
        setVerificationTypedChecks([...taskVerificationChecks]);
        setVerificationTypedConclusion(taskVerificationConclusion);
        setVerificationTypedDeliverable(taskVerificationDeliverable);
        setFreezeStatus("complete");
        setAgentSearchStatus("complete");
        setAgentSearchPhase("ready");
        setAgentSearchDiscoveryPhase("selected");
        setAgentSearchTypedRequirements([...taskAgentSearchRequirements]);
        setRiskCheckStatus("complete");
        setRiskCheckVisibleCount(bootsRiskChecks.length);
        setRiskVerdictReady(true);
        setEscrowStatus("running");
      } else if (query.get("verification") === "open") {
        setTaskPhase("docked");
        setPlanningStatus("complete");
        setPlanningTransfer("next");
        setWorkspaceStageIndex(1);
        setVerificationStatus("running");
      } else if (query.get("planning") === "open") {
        setTaskPhase("docked");
        setPlanningStatus("running");
      }
    }

    const errorStage = Number(query.get("issue"));
    const retryStage = Number(query.get("retry"));
    const initialSignals: Record<number, WorkflowStageSignal> = {};
    if (Number.isInteger(errorStage) && errorStage >= 1 && errorStage <= workflowStages.length) {
      initialSignals[errorStage - 1] = "error";
    }
    if (Number.isInteger(retryStage) && retryStage >= 1 && retryStage <= workflowStages.length) {
      initialSignals[retryStage - 1] = "retry";
    }
    setWorkflowStageSignals(initialSignals);
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  useEffect(() => () => {
    if (workflowStageClickTimerRef.current !== null) {
      window.clearTimeout(workflowStageClickTimerRef.current);
    }
  }, []);

  useEffect(() => {
    if (!selectedTask) return;
    const dockTimer = window.setTimeout(() => setTaskPhase("docked"), 2_000);
    return () => window.clearTimeout(dockTimer);
  }, [selectedTask, taskRun]);

  useEffect(() => {
    if (!selectedTask || taskPhase !== "docked" || planningStatus !== "idle" || workflowIntroStep !== "waiting") return;
    const timer = window.setTimeout(() => setWorkflowIntroStep("workflow"), 1100);
    return () => window.clearTimeout(timer);
  }, [selectedTask, taskPhase, planningStatus, workflowIntroStep]);

  useEffect(() => {
    if (planningStatus !== "running") return;

    setPlanningAnalysisPhase("typing");
    setPlanningTypedLines(taskPlanningInputLines.map(() => ""));
    setPlanningTypedConclusion("");
    setPlanningPaused(false);
    setPlanningGuideReady(false);
    setPlanningGuideEntered(false);
    planningPausedRef.current = false;

    let typingTimer: number | undefined;
    let completeTimer: number | undefined;
    let guideRevealTimer: number | undefined;
    let guideArrivalTimer: number | undefined;

    const completePlanning = () => {
      planningPausedRef.current = false;
      setPlanningPaused(false);
      setPlanningStatus("complete");
    };

    const waitBeforeCompleting = (remainingMs: number) => {
      if (planningPausedRef.current) {
        completeTimer = window.setTimeout(() => waitBeforeCompleting(remainingMs), 50);
        return;
      }
      if (remainingMs <= 0) {
        completePlanning();
        return;
      }
      completeTimer = window.setTimeout(() => waitBeforeCompleting(remainingMs - 50), 50);
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPlanningGuideReady(true);
      setPlanningGuideEntered(true);
      setPlanningTypedLines([...taskPlanningInputLines]);
      setPlanningTypedConclusion(taskPlanningConclusion);
      setPlanningAnalysisPhase("conclusion");
      waitBeforeCompleting(1_600);
      return () => window.clearTimeout(completeTimer);
    }

    let lineIndex = 0;
    let characterIndex = 0;
    let conclusionCharacterIndex = 0;

    const typeNextConclusionCharacter = () => {
      if (planningPausedRef.current) {
        typingTimer = window.setTimeout(typeNextConclusionCharacter, 50);
        return;
      }
      conclusionCharacterIndex += 1;
      setPlanningTypedConclusion(taskPlanningConclusion.slice(0, conclusionCharacterIndex));

      if (conclusionCharacterIndex < taskPlanningConclusion.length) {
        typingTimer = window.setTimeout(typeNextConclusionCharacter, 16);
      } else {
        waitBeforeCompleting(1_500);
      }
    };

    const typeNextCharacter = () => {
      if (planningPausedRef.current) {
        typingTimer = window.setTimeout(typeNextCharacter, 50);
        return;
      }
      if (lineIndex >= taskPlanningInputLines.length) {
        setPlanningAnalysisPhase("conclusion");
        typingTimer = window.setTimeout(typeNextConclusionCharacter, 380);
        return;
      }

      const fullLine = taskPlanningInputLines[lineIndex] ?? "";
      characterIndex += 1;
      const currentLineIndex = lineIndex;
      const currentCharacterIndex = characterIndex;
      setPlanningTypedLines((current) => {
        const next = [...current];
        next[currentLineIndex] = fullLine.slice(0, currentCharacterIndex);
        return next;
      });

      if (characterIndex < fullLine.length) {
        typingTimer = window.setTimeout(typeNextCharacter, 11);
      } else {
        lineIndex += 1;
        characterIndex = 0;
        typingTimer = window.setTimeout(typeNextCharacter, 340);
      }
    };

    guideRevealTimer = window.setTimeout(() => setPlanningGuideReady(true), 90);
    guideArrivalTimer = window.setTimeout(() => setPlanningGuideEntered(true), 820);
    typingTimer = window.setTimeout(typeNextCharacter, 960);
    return () => {
      if (typingTimer) window.clearTimeout(typingTimer);
      if (completeTimer) window.clearTimeout(completeTimer);
      if (guideRevealTimer) window.clearTimeout(guideRevealTimer);
      if (guideArrivalTimer) window.clearTimeout(guideArrivalTimer);
    };
  }, [planningStatus, workflowStageRun]);

  useEffect(() => {
    if (planningStatus !== "complete" || workspaceStageIndex !== 0 || !workspaceCompletionReady) return;
    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(1);
      setPlanningTransfer("next");
    });
  }, [advanceWorkspaceAfterCompletion, planningStatus, workspaceCompletionReady, workspaceStageIndex]);

  useEffect(() => {
    if (planningTransfer !== "landed" || lastLandedStageIndex === null || lastLandedStageIndex >= 3) return;
    const showNextStageTimer = window.setTimeout(() => setPlanningTransfer("next"), 560);
    return () => window.clearTimeout(showNextStageTimer);
  }, [lastLandedStageIndex, planningTransfer]);

  useEffect(() => {
    if (workspaceStageIndex !== 1 || planningTransfer !== "next" || verificationStatus !== "idle") return;
    const startVerificationTimer = window.setTimeout(() => setVerificationStatus("running"), 520);
    return () => window.clearTimeout(startVerificationTimer);
  }, [planningTransfer, verificationStatus, workspaceStageIndex]);

  useEffect(() => {
    if (verificationStatus !== "running") return;

    setVerificationAnalysisPhase("checks");
    setVerificationTypedChecks(taskVerificationChecks.map(() => ""));
    setVerificationTypedConclusion("");
    setVerificationTypedDeliverable("");
    setVerificationGuideReady(false);
    setVerificationGuideEntered(false);
    setVerificationGuideReturning(false);

    let sequenceTimer: number | undefined;
    let guideRevealTimer: number | undefined;
    let guideArrivalTimer: number | undefined;
    let checkIndex = 0;
    let characterIndex = 0;
    let conclusionCharacterIndex = 0;
    let deliverableCharacterIndex = 0;

    const schedule = (callback: () => void, delay: number) => {
      sequenceTimer = window.setTimeout(() => {
        if (planningPausedRef.current) {
          schedule(callback, 50);
          return;
        }
        callback();
      }, delay);
    };

    const completeVerification = () => {
      planningPausedRef.current = false;
      setPlanningPaused(false);
      setVerificationAnalysisPhase("complete");
      setVerificationStatus("complete");
    };

    const typeDeliverable = () => {
      deliverableCharacterIndex += 1;
      setVerificationTypedDeliverable(taskVerificationDeliverable.slice(0, deliverableCharacterIndex));
      if (deliverableCharacterIndex < taskVerificationDeliverable.length) {
        schedule(typeDeliverable, 6);
      } else {
        setVerificationGuideReturning(true);
        schedule(completeVerification, 900);
      }
    };

    const typeConclusion = () => {
      conclusionCharacterIndex += 1;
      setVerificationTypedConclusion(taskVerificationConclusion.slice(0, conclusionCharacterIndex));
      if (conclusionCharacterIndex < taskVerificationConclusion.length) {
        schedule(typeConclusion, 8);
      } else {
        schedule(() => {
          setVerificationAnalysisPhase("deliverable");
          schedule(typeDeliverable, 300);
        }, 360);
      }
    };

    const typeCheck = () => {
      if (checkIndex >= taskVerificationChecks.length) {
        setVerificationAnalysisPhase("conclusion");
        schedule(typeConclusion, 320);
        return;
      }

      const fullCheck = taskVerificationChecks[checkIndex] ?? "";
      characterIndex += 1;
      const currentCheckIndex = checkIndex;
      const currentCharacterIndex = characterIndex;
      setVerificationTypedChecks((current) => {
        const next = [...current];
        next[currentCheckIndex] = fullCheck.slice(0, currentCharacterIndex);
        return next;
      });

      if (characterIndex < fullCheck.length) {
        schedule(typeCheck, 5);
      } else {
        checkIndex += 1;
        characterIndex = 0;
        schedule(typeCheck, 175);
      }
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVerificationGuideReady(true);
      setVerificationGuideEntered(true);
      setVerificationTypedChecks([...taskVerificationChecks]);
      setVerificationTypedConclusion(taskVerificationConclusion);
      setVerificationTypedDeliverable(taskVerificationDeliverable);
      setVerificationAnalysisPhase("complete");
      setVerificationGuideReturning(false);
      schedule(completeVerification, 900);
      return () => {
        if (sequenceTimer) window.clearTimeout(sequenceTimer);
      };
    }

    guideRevealTimer = window.setTimeout(() => setVerificationGuideReady(true), 160);
    guideArrivalTimer = window.setTimeout(() => setVerificationGuideEntered(true), 760);
    sequenceTimer = window.setTimeout(typeCheck, 840);

    return () => {
      if (sequenceTimer) window.clearTimeout(sequenceTimer);
      if (guideRevealTimer) window.clearTimeout(guideRevealTimer);
      if (guideArrivalTimer) window.clearTimeout(guideArrivalTimer);
    };
  }, [verificationStatus, workflowStageRun]);

  useEffect(() => {
    if (workspaceStageIndex !== 1 || verificationStatus !== "complete" || freezeStatus !== "idle" || !workspaceCompletionReady) return;
    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(2);
      setPlanningTransfer("next");
    });
  }, [advanceWorkspaceAfterCompletion, freezeStatus, verificationStatus, workspaceCompletionReady, workspaceStageIndex]);

  useEffect(() => {
    if (workspaceStageIndex !== 2 || planningTransfer !== "next" || freezeStatus !== "idle") return;
    const startFreezeTimer = window.setTimeout(() => setFreezeStatus("running"), 520);
    return () => window.clearTimeout(startFreezeTimer);
  }, [freezeStatus, planningTransfer, workspaceStageIndex]);

  useEffect(() => {
    if (!isAllo || freezeStatus !== "running") return;
    let cancelled = false;
    setAlloPlanHash("");
    setAlloPlanStorage("pending");
    const serializedPlan = JSON.stringify(alloDesignPlan);
    async function commitDesignBrief() {
      try {
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(serializedPlan));
        if (cancelled) return;
        const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
        setAlloPlanHash(hash);
        try {
          localStorage.setItem(`pandamesh:allo:design-plan:v${alloDesignPlan.version}`, JSON.stringify({ serializedPlan, hash }));
          setAlloPlanStorage("local");
        } catch {
          setAlloPlanStorage("memory");
        }
      } catch {
        if (!cancelled) setAlloPlanStorage("error");
      }
    }
    void commitDesignBrief();
    return () => { cancelled = true; };
  }, [isAllo, freezeStatus, workflowStageRun]);

  useEffect(() => {
    if (freezeStatus !== "running") return;
    if (isAllo && (!alloPlanHash || alloPlanStorage === "pending" || alloPlanStorage === "error")) return;

    let completionTimer: number | undefined;
    const waitUntilFrozen = (remainingMs: number) => {
      if (planningPausedRef.current) {
        completionTimer = window.setTimeout(() => waitUntilFrozen(remainingMs), 50);
        return;
      }
      if (remainingMs <= 0) {
        setFreezeStatus("complete");
        return;
      }
      completionTimer = window.setTimeout(() => waitUntilFrozen(remainingMs - 50), 50);
    };

    waitUntilFrozen(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 500 : 3_700);
    return () => {
      if (completionTimer) window.clearTimeout(completionTimer);
    };
  }, [freezeStatus, workflowStageRun, isAllo, alloPlanHash, alloPlanStorage]);

  useEffect(() => {
    if (workspaceStageIndex !== 2 || freezeStatus !== "complete" || !workspaceCompletionReady) return;
    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(3);
      setPlanningTransfer("next");
    });
  }, [advanceWorkspaceAfterCompletion, freezeStatus, workspaceCompletionReady, workspaceStageIndex, isAllo]);

  useEffect(() => {
    if (workspaceStageIndex !== 3 || planningTransfer !== "next" || agentSearchStatus !== "idle") return;
    const startAgentSearchTimer = window.setTimeout(() => setAgentSearchStatus("running"), 520);
    return () => window.clearTimeout(startAgentSearchTimer);
  }, [agentSearchStatus, planningTransfer, workspaceStageIndex]);

  useEffect(() => {
    if (agentSearchStatus !== "running") return;

    setAgentSearchPhase("typing");
    setAgentSearchDiscoveryPhase("idle");
    setAgentSearchTypedRequirements(taskAgentSearchRequirements.map(() => ""));
    setAgentSearchDockTransform({ x: 0, y: 0, scaleX: 1, scaleY: 1 });

    let sequenceTimer: number | undefined;
    let lineIndex = 0;
    let characterIndex = 0;

    const schedule = (callback: () => void, delay: number) => {
      let remaining = delay;
      let previousTick = window.performance.now();
      const tick = () => {
        const now = window.performance.now();
        if (!planningPausedRef.current) remaining -= now - previousTick;
        previousTick = now;
        if (remaining <= 0) {
          callback();
          return;
        }
        sequenceTimer = window.setTimeout(tick, Math.min(50, remaining));
      };
      sequenceTimer = window.setTimeout(tick, Math.min(50, remaining));
    };

    const dockRequirements = () => {
      const source = agentSearchRequirementsRef.current;
      const target = agentSearchDockRef.current;

      if (source && target) {
        const sourceBounds = source.getBoundingClientRect();
        const targetBounds = target.getBoundingClientRect();
        setAgentSearchDockTransform({
          x: targetBounds.left + (targetBounds.width / 2) - (sourceBounds.left + (sourceBounds.width / 2)),
          y: targetBounds.top + (targetBounds.height / 2) - (sourceBounds.top + (sourceBounds.height / 2)),
          scaleX: targetBounds.width / sourceBounds.width,
          scaleY: targetBounds.height / sourceBounds.height,
        });
      }

      setAgentSearchPhase("docking");
      schedule(() => {
        setAgentSearchPhase("ready");
        schedule(() => {
          setAgentSearchDiscoveryPhase("scanning");
          schedule(() => {
            setAgentSearchDiscoveryPhase("shortlisting");
            schedule(() => {
              setAgentSearchDiscoveryPhase("comparing");
              schedule(() => {
                setAgentSearchDiscoveryPhase("eliminating");
                schedule(() => {
                  setAgentSearchDiscoveryPhase("returning");
                  schedule(() => {
                    setAgentSearchDiscoveryPhase("scoring");
                    schedule(() => {
                      setAgentSearchDiscoveryPhase("selecting");
                      schedule(() => {
                        if (isAllo) setAgentSearchDiscoveryPhase("selected");
                        setAgentSearchStatus("complete");
                      }, 1_050);
                    }, 7_900);
                  }, 950);
                }, 1_200);
              }, 1_450);
            }, 3_050);
          }, 1_050);
        }, 420);
      }, 920);
    };

    const typeRequirement = () => {
      if (lineIndex >= taskAgentSearchRequirements.length) {
        setAgentSearchPhase("framing");
        schedule(dockRequirements, 900);
        return;
      }

      const fullRequirement = taskAgentSearchRequirements[lineIndex] ?? "";
      characterIndex += 1;
      const currentLineIndex = lineIndex;
      const currentCharacterIndex = characterIndex;
      setAgentSearchTypedRequirements((current) => {
        const next = [...current];
        next[currentLineIndex] = fullRequirement.slice(0, currentCharacterIndex);
        return next;
      });

      if (characterIndex < fullRequirement.length) {
        schedule(typeRequirement, 7);
      } else {
        lineIndex += 1;
        characterIndex = 0;
        schedule(typeRequirement, 190);
      }
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setAgentSearchTypedRequirements([...taskAgentSearchRequirements]);
      setAgentSearchPhase("ready");
      setAgentSearchDiscoveryPhase(isAllo ? "selected" : "selecting");
      setAgentSearchStatus("complete");
      return;
    }

    schedule(typeRequirement, 520);
    return () => {
      if (sequenceTimer) window.clearTimeout(sequenceTimer);
    };
  }, [agentSearchStatus, workflowStageRun, taskAgentSearchRequirements, isAllo]);

  useEffect(() => {
    if (workspaceStageIndex !== 3 || agentSearchStatus !== "complete" || riskCheckStatus !== "idle" || !workspaceCompletionReady) return;

    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(4);
      setRiskCheckVisibleCount(0);
      setRiskVerdictReady(false);
      setRiskCheckStatus("running");
    });
  }, [advanceWorkspaceAfterCompletion, agentSearchStatus, riskCheckStatus, workspaceCompletionReady, workspaceStageIndex, isAllo]);

  useEffect(() => {
    if (riskCheckStatus !== "running") return;

    let sequenceTimer: number | undefined;
    let checkIndex = 0;
    const schedule = (callback: () => void, delay: number) => {
      let remaining = delay;
      let previousTick = window.performance.now();
      const tick = () => {
        const now = window.performance.now();
        if (!planningPausedRef.current) remaining -= now - previousTick;
        previousTick = now;
        if (remaining <= 0) {
          callback();
          return;
        }
        sequenceTimer = window.setTimeout(tick, Math.min(50, remaining));
      };
      sequenceTimer = window.setTimeout(tick, Math.min(50, remaining));
    };

    const revealNextCheck = () => {
      checkIndex += 1;
      setRiskCheckVisibleCount(checkIndex);
      if (checkIndex < bootsRiskChecks.length) {
        schedule(revealNextCheck, 650);
      } else {
        schedule(() => {
          setRiskVerdictReady(true);
          schedule(() => setRiskCheckStatus("complete"), 1_200);
        }, 700);
      }
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setRiskCheckVisibleCount(bootsRiskChecks.length);
      schedule(() => {
        setRiskVerdictReady(true);
        schedule(() => setRiskCheckStatus("complete"), 500);
      }, 350);
    } else {
      schedule(revealNextCheck, 500);
    }

    return () => {
      if (sequenceTimer) window.clearTimeout(sequenceTimer);
    };
  }, [riskCheckStatus, workflowStageRun]);

  useEffect(() => {
    if (workspaceStageIndex !== 4 || riskCheckStatus !== "complete" || agentConfirmationStatus !== "idle" || escrowStatus !== "idle" || !workspaceCompletionReady) return;

    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(5);
      setAgentConfirmationStatus("sent");
    });
  }, [advanceWorkspaceAfterCompletion, agentConfirmationStatus, escrowStatus, riskCheckStatus, workspaceCompletionReady, workspaceStageIndex, isAllo]);

  useEffect(() => {
    if (workspaceStageIndex !== 5 || escrowStatus !== "idle") return;

    const sequence: Partial<Record<AgentConfirmationStatus, { next: AgentConfirmationStatus; duration: number }>> = {
      sent: { next: "received", duration: 3_200 },
      received: { next: "waiting", duration: 1_600 },
      waiting: { next: "confirmed", duration: 1_500 },
    };
    const activeStep = sequence[agentConfirmationStatus];
    if (!activeStep) return;

    let confirmationTimer: number | undefined;
    let remaining = activeStep.duration;
    let previousTick = window.performance.now();
    const waitForConfirmation = () => {
      const currentTick = window.performance.now();
      if (!planningPausedRef.current) remaining -= currentTick - previousTick;
      previousTick = currentTick;

      if (remaining <= 0) {
        setAgentConfirmationStatus(activeStep.next);
        return;
      }
      confirmationTimer = window.setTimeout(waitForConfirmation, Math.min(50, remaining));
    };

    confirmationTimer = window.setTimeout(waitForConfirmation, 50);
    return () => {
      if (confirmationTimer) window.clearTimeout(confirmationTimer);
    };
  }, [agentConfirmationStatus, escrowStatus, workflowStageRun, workspaceStageIndex]);

  useEffect(() => {
    if (workspaceStageIndex !== 5 || agentConfirmationStatus !== "confirmed" || escrowStatus !== "idle" || !workspaceCompletionReady) return;

    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(6);
      setPlanningTransfer("next");
      if (!isAllo) setEscrowStatus("running");
    });
  }, [advanceWorkspaceAfterCompletion, agentConfirmationStatus, escrowStatus, workspaceCompletionReady, workspaceStageIndex, isAllo]);

  useEffect(() => {
    if (escrowStatus !== "running") return;

    let sequenceTimer: number | undefined;
    const schedule = (callback: () => void, delay: number) => {
      sequenceTimer = window.setTimeout(() => {
        if (planningPausedRef.current) {
          schedule(callback, 50);
          return;
        }
        callback();
      }, delay);
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setEscrowPhase("confirmed");
      sequenceTimer = window.setTimeout(() => setEscrowStatus("complete"), 500);
      return () => {
        if (sequenceTimer) window.clearTimeout(sequenceTimer);
      };
    }

    setEscrowPhase("assembling");
    schedule(() => {
      setEscrowPhase("hashing");
      schedule(() => {
        setEscrowPhase("broadcasting");
        schedule(() => {
          setEscrowPhase("confirmed");
          schedule(() => setEscrowStatus("complete"), 950);
        }, 2_050);
      }, 1_050);
    }, 1_250);

    return () => {
      if (sequenceTimer) window.clearTimeout(sequenceTimer);
    };
  }, [escrowStatus, workflowStageRun]);

  useEffect(() => {
    if (workspaceStageIndex !== 6 || escrowStatus !== "complete" || assignmentStatus !== "idle" || !workspaceCompletionReady) return;

    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(7);
      setPlanningTransfer("next");
      setAssignmentStatus("running");
    });
  }, [advanceWorkspaceAfterCompletion, assignmentStatus, escrowStatus, workspaceCompletionReady, workspaceStageIndex]);

  useEffect(() => {
    if (isAllo || assignmentStatus !== "running") return;

    let sequenceTimer: number | undefined;
    const schedule = (callback: () => void, delay: number) => {
      sequenceTimer = window.setTimeout(() => {
        if (planningPausedRef.current) {
          schedule(callback, 50);
          return;
        }
        callback();
      }, delay);
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setAssignmentPhase("accepted");
      sequenceTimer = window.setTimeout(() => setAssignmentStatus("complete"), 500);
      return () => {
        if (sequenceTimer) window.clearTimeout(sequenceTimer);
      };
    }

    setAssignmentPhase("assembling");
    schedule(() => {
      setAssignmentPhase("sealed");
      schedule(() => {
        setAssignmentPhase("sending");
        schedule(() => {
          setAssignmentPhase("reviewing");
          schedule(() => {
            setAssignmentPhase("accepted");
            schedule(() => setAssignmentStatus("complete"), 1_050);
          }, 2_600);
        }, 1_950);
      }, 750);
    }, 3_250);

    return () => {
      if (sequenceTimer) window.clearTimeout(sequenceTimer);
    };
  }, [assignmentStatus, workflowStageRun, isAllo]);

  useEffect(() => {
    if (isAllo || workspaceStageIndex !== 7 || assignmentStatus !== "complete" || workStatus !== "idle" || !workspaceCompletionReady) return;

    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(8);
      setPlanningTransfer("next");
      setWorkStatus("running");
    });
  }, [advanceWorkspaceAfterCompletion, assignmentStatus, workStatus, workspaceCompletionReady, workspaceStageIndex, isAllo]);

  useEffect(() => {
    if (workStatus !== "running") return;

    setWorkCompletedStepCount(0);

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setWorkCompletedStepCount(bootsWorkSteps.length);
      const reducedMotionTimer = window.setTimeout(() => setWorkStatus("complete"), 500);
      return () => window.clearTimeout(reducedMotionTimer);
    }

    let progressTimer: number | undefined;
    let activeElapsed = 0;
    let previousTick = window.performance.now();
    let lastCompletedCount = 0;
    const stepDuration = 1_600;
    const completionHold = 700;

    const updateWork = () => {
      const currentTick = window.performance.now();
      if (!planningPausedRef.current) activeElapsed += currentTick - previousTick;
      previousTick = currentTick;

      const completedCount = Math.min(Math.floor(activeElapsed / stepDuration), bootsWorkSteps.length);
      if (completedCount !== lastCompletedCount) {
        lastCompletedCount = completedCount;
        setWorkCompletedStepCount(completedCount);
      }

      if (activeElapsed >= (bootsWorkSteps.length * stepDuration) + completionHold) {
        setWorkStatus("complete");
        return;
      }

      progressTimer = window.setTimeout(updateWork, 50);
    };

    progressTimer = window.setTimeout(updateWork, 50);
    return () => {
      if (progressTimer) window.clearTimeout(progressTimer);
    };
  }, [workStatus, workflowStageRun]);

  useEffect(() => {
    if (workspaceStageIndex !== 8 || workStatus !== "complete" || deliverableStatus !== "idle" || !workspaceCompletionReady) return;

    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(9);
      setPlanningTransfer("next");
      setDeliverableStatus("running");
    });
  }, [advanceWorkspaceAfterCompletion, deliverableStatus, workStatus, workspaceCompletionReady, workspaceStageIndex]);

  useEffect(() => {
    if (deliverableStatus !== "running") return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const reducedMotionTimer = window.setTimeout(() => setDeliverableStatus("complete"), 500);
      return () => window.clearTimeout(reducedMotionTimer);
    }

    let sequenceTimer: number | undefined;
    let activeElapsed = 0;
    let previousTick = window.performance.now();
    const sequenceDuration = deliverableSubmissionDuration;

    const updateDeliverable = () => {
      const currentTick = window.performance.now();
      if (!planningPausedRef.current) activeElapsed += currentTick - previousTick;
      previousTick = currentTick;

      if (activeElapsed >= sequenceDuration) {
        setDeliverableStatus("complete");
        return;
      }

      sequenceTimer = window.setTimeout(updateDeliverable, 50);
    };

    sequenceTimer = window.setTimeout(updateDeliverable, 50);
    return () => {
      if (sequenceTimer) window.clearTimeout(sequenceTimer);
    };
  }, [deliverableStatus, workflowStageRun]);

  useEffect(() => {
    if (workspaceStageIndex !== 9 || deliverableStatus !== "complete" || commitmentStatus !== "idle" || !workspaceCompletionReady) return;

    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(10);
      setPlanningTransfer("next");
      setCommitmentStatus("running");
    });
  }, [advanceWorkspaceAfterCompletion, commitmentStatus, deliverableStatus, workspaceCompletionReady, workspaceStageIndex]);

  useEffect(() => {
    if (commitmentStatus !== "running") return;

    setCommitmentVisibleCount(0);
    setCommitmentPhase("hashing");

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCommitmentVisibleCount(bootsSubmissionCommitments.length);
      setCommitmentPhase("complete");
      const reducedMotionTimer = window.setTimeout(() => setCommitmentStatus("complete"), 500);
      return () => window.clearTimeout(reducedMotionTimer);
    }

    let sequenceTimer: number | undefined;
    let activeElapsed = 0;
    let previousTick = window.performance.now();
    let lastVisibleCount = 0;
    let lastPhase: CommitmentPhase = "hashing";
    const hashStart = 420;
    const hashStep = 620;
    const rootStart = hashStart + (bootsSubmissionCommitments.length * hashStep) + 380;
    const signatureStart = rootStart + 1_450;
    const completeAt = signatureStart + 1_300;

    const updateCommitment = () => {
      const currentTick = window.performance.now();
      if (!planningPausedRef.current) activeElapsed += currentTick - previousTick;
      previousTick = currentTick;

      const visibleCount = Math.min(
        Math.max(Math.floor((activeElapsed - hashStart) / hashStep) + 1, 0),
        bootsSubmissionCommitments.length,
      );
      if (visibleCount !== lastVisibleCount) {
        lastVisibleCount = visibleCount;
        setCommitmentVisibleCount(visibleCount);
      }

      const nextPhase: CommitmentPhase = activeElapsed >= signatureStart
        ? "signing"
        : activeElapsed >= rootStart
          ? "rooting"
          : "hashing";
      if (nextPhase !== lastPhase) {
        lastPhase = nextPhase;
        setCommitmentPhase(nextPhase);
      }

      if (activeElapsed >= completeAt) {
        setCommitmentPhase("complete");
        setCommitmentStatus("complete");
        return;
      }

      sequenceTimer = window.setTimeout(updateCommitment, 50);
    };

    sequenceTimer = window.setTimeout(updateCommitment, 50);
    return () => {
      if (sequenceTimer) window.clearTimeout(sequenceTimer);
    };
  }, [commitmentStatus, workflowStageRun]);

  useEffect(() => {
    if (
      workspaceStageIndex !== 10
      || commitmentStatus !== "complete"
      || independentVerificationStatus !== "idle"
      || !workspaceCompletionReady
    ) return;

    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(11);
      setPlanningTransfer("next");
      setIndependentVerificationStatus("running");
    });
  }, [
    advanceWorkspaceAfterCompletion,
    commitmentStatus,
    independentVerificationStatus,
    workspaceCompletionReady,
    workspaceStageIndex,
  ]);

  useEffect(() => {
    if (independentVerificationStatus !== "running") return;

    setIndependentVerificationLevelIndex(0);
    setIndependentVerificationCheckIndex(0);

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setIndependentVerificationLevelIndex(bootsIndependentVerificationLevels.length);
      const reducedMotionTimer = window.setTimeout(() => setIndependentVerificationStatus("complete"), 500);
      return () => window.clearTimeout(reducedMotionTimer);
    }

    let sequenceTimer: number | undefined;
    let activeElapsed = 0;
    let previousTick = window.performance.now();
    let activeTimelineIndex = 0;
    const stepDuration = 1_050;
    const completionHold = 720;

    const updateIndependentVerification = () => {
      const currentTick = window.performance.now();
      if (!planningPausedRef.current) activeElapsed += currentTick - previousTick;
      previousTick = currentTick;

      const nextTimelineIndex = Math.min(
        Math.floor(activeElapsed / stepDuration),
        bootsIndependentVerificationTimeline.length - 1,
      );
      if (nextTimelineIndex !== activeTimelineIndex) {
        activeTimelineIndex = nextTimelineIndex;
        const activeStep = bootsIndependentVerificationTimeline[activeTimelineIndex];
        if (activeStep) {
          setIndependentVerificationLevelIndex(activeStep.levelIndex);
          setIndependentVerificationCheckIndex(activeStep.checkIndex);
        }
      }

      if (activeElapsed >= (bootsIndependentVerificationTimeline.length * stepDuration) + completionHold) {
        setIndependentVerificationLevelIndex(bootsIndependentVerificationLevels.length);
        setIndependentVerificationCheckIndex(0);
        setIndependentVerificationStatus("complete");
        return;
      }

      sequenceTimer = window.setTimeout(updateIndependentVerification, 50);
    };

    sequenceTimer = window.setTimeout(updateIndependentVerification, 50);
    return () => {
      if (sequenceTimer) window.clearTimeout(sequenceTimer);
    };
  }, [independentVerificationStatus, workflowStageRun]);

  useEffect(() => {
    if (independentVerificationStatus !== "complete") {
      setReworkVisibility("visible");
      return;
    }

    setOpenWorkflowDetails((current) => current.filter((stageIndex) => stageIndex !== 12));
    if (workspaceStageIndex === 13) {
      setReworkVisibility("hidden");
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setReworkVisibility("hidden");
      return;
    }

    setReworkVisibility("dismissing");
    const removalTimer = window.setTimeout(() => setReworkVisibility("hidden"), 620);
    return () => window.clearTimeout(removalTimer);
  }, [independentVerificationStatus, workspaceStageIndex]);

  useEffect(() => {
    if (
      workspaceStageIndex !== 11
      || independentVerificationStatus !== "complete"
      || reworkVisibility !== "hidden"
      || trustDecisionStatus !== "idle"
      || !workspaceCompletionReady
    ) return;

    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(13);
      setPlanningTransfer("next");
      setTrustDecisionStatus("running");
    });
  }, [
    advanceWorkspaceAfterCompletion,
    independentVerificationStatus,
    reworkVisibility,
    trustDecisionStatus,
    workspaceCompletionReady,
    workspaceStageIndex,
  ]);

  useEffect(() => {
    if (trustDecisionStatus !== "running") return;

    setTrustPresentationReady(false);
    setTrustDecisionCheckCount(0);

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTrustDecisionCheckCount(bootsTrustDecisionChecks.length);
      const reducedMotionTimer = window.setTimeout(() => setTrustDecisionStatus("complete"), 500);
      return () => window.clearTimeout(reducedMotionTimer);
    }

    let sequenceTimer: number | undefined;
    let activeElapsed = 0;
    let previousTick = window.performance.now();
    let lastVisibleCount = 0;
    const checkDuration = 1_020;
    const verdictHold = 1_000;

    const updateTrustDecision = () => {
      const currentTick = window.performance.now();
      if (!planningPausedRef.current) activeElapsed += currentTick - previousTick;
      previousTick = currentTick;

      const visibleCount = Math.min(
        Math.floor(activeElapsed / checkDuration),
        bootsTrustDecisionChecks.length,
      );
      if (visibleCount !== lastVisibleCount) {
        lastVisibleCount = visibleCount;
        setTrustDecisionCheckCount(visibleCount);
      }

      if (activeElapsed >= (bootsTrustDecisionChecks.length * checkDuration) + verdictHold) {
        setTrustDecisionCheckCount(bootsTrustDecisionChecks.length);
        setTrustDecisionStatus("complete");
        return;
      }

      sequenceTimer = window.setTimeout(updateTrustDecision, 50);
    };

    sequenceTimer = window.setTimeout(updateTrustDecision, 50);
    return () => {
      if (sequenceTimer) window.clearTimeout(sequenceTimer);
    };
  }, [trustDecisionStatus, workflowStageRun]);

  useEffect(() => {
    if (workspaceStageIndex !== 14 || managerSummaryStatus !== "running") return;
    setManagerSummaryStepCount(0);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setManagerSummaryStepCount(bootsManagerSummarySteps.length);
      const timer = window.setTimeout(() => setManagerSummaryStatus("complete"), 450);
      return () => window.clearTimeout(timer);
    }
    let sequenceTimer: number | undefined;
    let activeElapsed = 0;
    let previousTick = window.performance.now();
    let lastStepCount = 0;
    const flightDuration = 1_350;
    const stepDuration = 900;
    const completionHold = 700;

    const updateManagerSummary = () => {
      const currentTick = window.performance.now();
      if (!planningPausedRef.current) activeElapsed += currentTick - previousTick;
      previousTick = currentTick;

      const nextStepCount = Math.min(
        Math.max(Math.floor((activeElapsed - flightDuration) / stepDuration) + 1, 0),
        bootsManagerSummarySteps.length,
      );
      if (nextStepCount !== lastStepCount) {
        lastStepCount = nextStepCount;
        setManagerSummaryStepCount(nextStepCount);
      }

      if (activeElapsed >= flightDuration + (bootsManagerSummarySteps.length * stepDuration) + completionHold) {
        setManagerSummaryStepCount(bootsManagerSummarySteps.length);
        setManagerSummaryStatus("complete");
        return;
      }

      sequenceTimer = window.setTimeout(updateManagerSummary, 50);
    };

    sequenceTimer = window.setTimeout(updateManagerSummary, 50);
    return () => {
      if (sequenceTimer) window.clearTimeout(sequenceTimer);
    };
  }, [managerSummaryStatus, workspaceStageIndex, workflowStageRun]);

  useEffect(() => {
    if (workspaceStageIndex !== 13 || trustDecisionStatus !== "complete" || !workspaceCompletionReady || !trustPresentationReady) return;
    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(14);
      setPlanningTransfer("next");
      setManagerSummaryStatus("running");
    });
  }, [advanceWorkspaceAfterCompletion, trustDecisionStatus, trustPresentationReady, workspaceCompletionReady, workspaceStageIndex]);

  useEffect(() => {
    if (workspaceStageIndex !== 14 || managerSummaryStatus !== "complete" || !workspaceCompletionReady) return;
    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(15);
      setPlanningTransfer("next");
      setSettlementStatus("running");
    });
  }, [advanceWorkspaceAfterCompletion, managerSummaryStatus, workspaceCompletionReady, workspaceStageIndex]);

  useEffect(() => {
    if (workspaceStageIndex !== 15 || settlementStatus !== "running") return;
    setSettlementStepCount(0);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setSettlementStepCount(escrowReleaseTimeline.length);
      const timer = window.setTimeout(() => setSettlementStatus("complete"), 500);
      return () => window.clearTimeout(timer);
    }
    let sequenceTimer: number | undefined;
    let activeElapsed = 0;
    let previousTick = window.performance.now();
    let lastStepCount = 0;
    const duration = escrowReleaseTimeline.reduce((total, phase) => total + phase.duration, 0);
    const updateSettlement = () => {
      const currentTick = window.performance.now();
      if (!planningPausedRef.current) activeElapsed += currentTick - previousTick;
      previousTick = currentTick;
      let phaseEnd = 0;
      let nextStepCount = escrowReleaseTimeline.findIndex((phase) => {
        phaseEnd += phase.duration;
        return activeElapsed < phaseEnd;
      });
      if (nextStepCount < 0) nextStepCount = escrowReleaseTimeline.length;
      if (nextStepCount !== lastStepCount) {
        lastStepCount = nextStepCount;
        setSettlementStepCount(nextStepCount);
      }
      if (activeElapsed >= duration) {
        setSettlementStepCount(escrowReleaseTimeline.length);
        setSettlementStatus("complete");
        return;
      }
      sequenceTimer = window.setTimeout(updateSettlement, 50);
    };
    sequenceTimer = window.setTimeout(updateSettlement, 50);
    return () => {
      if (sequenceTimer) window.clearTimeout(sequenceTimer);
    };
  }, [settlementStatus, workspaceStageIndex, workflowStageRun]);

  useEffect(() => {
    if (workspaceStageIndex !== 15 || settlementStatus !== "complete" || !workspaceCompletionReady) return;
    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(16);
      setPlanningTransfer("next");
      setFinalRecordStatus("running");
    });
  }, [advanceWorkspaceAfterCompletion, settlementStatus, workspaceCompletionReady, workspaceStageIndex]);

  useEffect(() => {
    if (workspaceStageIndex !== 16 || finalRecordStatus !== "running") return;
    setFinalRecordStepCount(0);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setFinalRecordStepCount(finalRecordPhaseCount);
      setFinalRecordStatus("complete");
      return;
    }
    let activeElapsed = 0;
    let previousTick = window.performance.now();
    const timer = window.setInterval(() => {
      const now = window.performance.now();
      if (!planningPausedRef.current) activeElapsed += now - previousTick;
      previousTick = now;
      const phase = Math.min(Math.floor(activeElapsed / 1_500), finalRecordPhaseCount);
      setFinalRecordStepCount(phase);
      if (phase === finalRecordPhaseCount) {
        window.clearInterval(timer);
        setFinalRecordStatus("complete");
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [finalRecordStatus, workspaceStageIndex, workflowStageRun]);

  useEffect(() => {
    if (workspaceStageIndex !== 16 || finalRecordStatus !== "complete" || !workspaceCompletionReady) return;
    return advanceWorkspaceAfterCompletion(() => {
      setWorkspaceStageIndex(17);
      setPlanningTransfer("next");
      setReputationStatus("running");
    });
  }, [advanceWorkspaceAfterCompletion, finalRecordStatus, workspaceCompletionReady, workspaceStageIndex]);

  useEffect(() => {
    if (workspaceStageIndex !== 17 || reputationStatus !== "running") return;
    setReputationElapsed(0);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setReputationElapsed(reputationUpdateDuration);
      setReputationStatus("complete");
      return;
    }
    let elapsed = 0;
    let previousTick = window.performance.now();
    const timer = window.setInterval(() => {
      const now = window.performance.now();
      if (!planningPausedRef.current) elapsed = Math.min(elapsed + now - previousTick, reputationUpdateDuration);
      previousTick = now;
      setReputationElapsed(elapsed);
      if (elapsed === reputationUpdateDuration) {
        window.clearInterval(timer);
        setReputationStatus("complete");
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [reputationStatus, workspaceStageIndex, workflowStageRun]);

  function openTask(task: PrototypeTask | null) {
    setCompletionOpen(false);
    if (task && unavailableCompanyRequests[task.company]) {
      const company = task.company;
      setUnavailableCompanies(current => current.includes(company) ? current : [...current, company]);
      setCompanyNotice(company);
      setMenuOpen(false);
      if (!selectedTask) return;
      task = null;
    } else if (task) {
      setCompanyNotice(null);
    }
    setAlloPlanHash("");
    setAlloPlanStorage("pending");
    if (menuReturnTimerRef.current !== null) {
      clearTimeout(menuReturnTimerRef.current);
      menuReturnTimerRef.current = null;
    }
    setReturningToMenu(false);
    if (workflowStageClickTimerRef.current !== null) {
      window.clearTimeout(workflowStageClickTimerRef.current);
      workflowStageClickTimerRef.current = null;
    }
    setTaskPhase("center");
    setWorkflowIntroStep("waiting");
    setSelectedTask(task);
    setTaskRun((value) => value + 1);
    setPlanningStatus("idle");
    setPlanningTransfer("idle");
    setWorkspaceStageIndex(0);
    setWorkspaceAdvancing(false);
    setWorkspaceCompletionReady(false);
    setWorkflowStageSignals({});
    setOpenWorkflowDetails([]);
    setPlanningAnalysisPhase("idle");
    setPlanningTypedLines(taskPlanningInputLines.map(() => ""));
    setPlanningTypedConclusion("");
    setPlanningPaused(false);
    setPlanningGuideReady(false);
    setPlanningGuideEntered(false);
    setPlanningGuidePosition({ left: -112, top: 180 });
    setVerificationStatus("idle");
    setVerificationAnalysisPhase("idle");
    setVerificationTypedChecks(taskVerificationChecks.map(() => ""));
    setVerificationTypedConclusion("");
    setVerificationTypedDeliverable("");
    setVerificationGuideReady(false);
    setVerificationGuideEntered(false);
    setVerificationGuideReturning(false);
    setVerificationGuidePosition({ left: -112, top: 180 });
    setFreezeStatus("idle");
    setAgentSearchStatus("idle");
    setAgentSearchPhase("idle");
    setAgentSearchDiscoveryPhase("idle");
    setAgentSearchTypedRequirements(taskAgentSearchRequirements.map(() => ""));
    setAgentSearchDockTransform({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
    setRiskCheckStatus("idle");
    setRiskCheckVisibleCount(0);
    setRiskVerdictReady(false);
    setAgentConfirmationStatus("idle");
    setEscrowStatus("idle");
    setEscrowPhase("idle");
    setAssignmentStatus("idle");
    setAssignmentPhase("idle");
    setWorkStatus("idle");
    setWorkCompletedStepCount(0);
    setDeliverableStatus("idle");
    setCommitmentStatus("idle");
    setCommitmentPhase("idle");
    setCommitmentVisibleCount(0);
    setIndependentVerificationStatus("idle");
    setIndependentVerificationLevelIndex(0);
    setIndependentVerificationCheckIndex(0);
    setReworkVisibility("visible");
    setTrustDecisionStatus("idle");
    setTrustDecisionCheckCount(0);
    setManagerSummaryStatus("idle");
    setManagerSummaryStepCount(0);
    setSettlementStatus("idle");
    setSettlementStepCount(0);
    setFinalRecordStatus("idle");
    setFinalRecordStepCount(0);
    setReputationStatus("idle");
    setReputationElapsed(0);
    setWorkflowStageRun(0);
    setLastLandedStageIndex(null);
    planningPausedRef.current = false;
    setMenuOpen(false);
  }

  function startPlanning() {
    setCompletionOpen(false);
    completionShownRunRef.current = null;
    setWorkspaceStageIndex(0);
    setWorkspaceAdvancing(false);
    setWorkspaceCompletionReady(false);
    setPlanningTransfer("idle");
    setPlanningAnalysisPhase("idle");
    setPlanningTypedLines(taskPlanningInputLines.map(() => ""));
    setPlanningTypedConclusion("");
    setPlanningPaused(false);
    setPlanningGuideReady(false);
    setPlanningGuideEntered(false);
    setPlanningGuidePosition({ left: -112, top: 180 });
    setVerificationStatus("idle");
    setVerificationAnalysisPhase("idle");
    setVerificationTypedChecks(taskVerificationChecks.map(() => ""));
    setVerificationTypedConclusion("");
    setVerificationTypedDeliverable("");
    setVerificationGuideReady(false);
    setVerificationGuideEntered(false);
    setVerificationGuideReturning(false);
    setVerificationGuidePosition({ left: -112, top: 180 });
    setFreezeStatus("idle");
    setAgentSearchStatus("idle");
    setAgentSearchPhase("idle");
    setAgentSearchDiscoveryPhase("idle");
    setAgentSearchTypedRequirements(taskAgentSearchRequirements.map(() => ""));
    setAgentSearchDockTransform({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
    setRiskCheckStatus("idle");
    setRiskCheckVisibleCount(0);
    setRiskVerdictReady(false);
    setAgentConfirmationStatus("idle");
    setEscrowStatus("idle");
    setEscrowPhase("idle");
    setAssignmentStatus("idle");
    setAssignmentPhase("idle");
    setWorkStatus("idle");
    setWorkCompletedStepCount(0);
    setDeliverableStatus("idle");
    setCommitmentStatus("idle");
    setCommitmentPhase("idle");
    setCommitmentVisibleCount(0);
    setIndependentVerificationStatus("idle");
    setIndependentVerificationLevelIndex(0);
    setIndependentVerificationCheckIndex(0);
    setReworkVisibility("visible");
    setTrustDecisionStatus("idle");
    setTrustDecisionCheckCount(0);
    setManagerSummaryStatus("idle");
    setManagerSummaryStepCount(0);
    setSettlementStatus("idle");
    setSettlementStepCount(0);
    setFinalRecordStatus("idle");
    setFinalRecordStepCount(0);
    setReputationStatus("idle");
    setReputationElapsed(0);
    setWorkflowStageRun((current) => current + 1);
    setLastLandedStageIndex(null);
    planningPausedRef.current = false;
    setPlanningStatus("running");
  }

  function togglePlanningPaused() {
    setPlanningPaused((current) => {
      const next = !current;
      planningPausedRef.current = next;
      return next;
    });
  }

  function openWorkflowDetail(index: number) {
    if (workflowIntroPending) setWorkflowIntroStep("agents");
    setOpenWorkflowDetails((current) => {
      return [...current.filter(stage => stage !== index).slice(-2), index];
    });
  }

  function closeWorkflowDetail(index: number) {
    setOpenWorkflowDetails((current) => current.filter((stageIndex) => stageIndex !== index));
  }

  function handleWorkflowStageClick(index: number) {
    if (workflowIntroPending) return;
    if (workflowStageClickTimerRef.current !== null) {
      window.clearTimeout(workflowStageClickTimerRef.current);
    }
    workflowStageClickTimerRef.current = window.setTimeout(() => {
      workflowStageClickTimerRef.current = null;
      runWorkflowStage(index);
    }, 220);
  }

  function handleWorkflowStageDoubleClick(index: number) {
    if (workflowStageClickTimerRef.current !== null) {
      window.clearTimeout(workflowStageClickTimerRef.current);
      workflowStageClickTimerRef.current = null;
    }
    openWorkflowDetail(index);
  }

  function runWorkflowStage(index: number) {
    if (index < 0 || index > (isAllo ? alloHumanReviewStage : 17) || (!isAllo && index === 12)) return;
    if (isAllo && index <= 11) alloFlow.reset();
    if (isAllo && index === alloHumanReviewStage) alloFlow.restartHumanReview();
    if (isAllo && index >= 3 && (!alloPlanHash || alloPlanStorage === "pending" || alloPlanStorage === "error")) {
      runWorkflowStage(2);
      return;
    }
    if (isAllo && index <= 2) {
      setAlloPlanHash("");
      setAlloPlanStorage("pending");
    }

    planningTransferAnimationRef.current?.cancel();
    planningTransferAnimationRef.current = null;
    planningPausedRef.current = false;
    setPlanningPaused(false);
    setTaskPhase("docked");
    setWorkspaceAdvancing(false);
    setWorkspaceCompletionReady(false);
    setWorkspaceStageIndex(index);
    setWorkflowStageRun((current) => current + 1);
    setLastLandedStageIndex(null);
    setRiskCheckStatus("idle");
    setRiskCheckVisibleCount(0);
    setRiskVerdictReady(false);
    setAgentConfirmationStatus("idle");
    setEscrowStatus("idle");
    setEscrowPhase("idle");
    setAssignmentStatus("idle");
    setAssignmentPhase("idle");
    setWorkStatus("idle");
    setWorkCompletedStepCount(0);
    setDeliverableStatus("idle");
    setCommitmentStatus("idle");
    setCommitmentPhase("idle");
    setCommitmentVisibleCount(0);
    setIndependentVerificationStatus("idle");
    setIndependentVerificationLevelIndex(0);
    setIndependentVerificationCheckIndex(0);
    setReworkVisibility("visible");
    setTrustDecisionStatus("idle");
    setTrustDecisionCheckCount(0);
    setManagerSummaryStatus("idle");
    setManagerSummaryStepCount(0);
    setSettlementStatus("idle");
    setSettlementStepCount(0);
    setFinalRecordStatus("idle");
    setFinalRecordStepCount(0);
    setReputationStatus("idle");
    setReputationElapsed(0);

    setWorkflowStageSignals((current) => {
      if (current[index] !== "error") return current;
      return { ...current, [index]: "retry" };
    });

    if (index === 0) {
      setPlanningTransfer("idle");
      setPlanningAnalysisPhase("idle");
      setPlanningTypedLines(taskPlanningInputLines.map(() => ""));
      setPlanningTypedConclusion("");
      setPlanningGuideReady(false);
      setPlanningGuideEntered(false);
      setPlanningGuidePosition({ left: -112, top: 180 });
      setPlanningStatus("running");
      setVerificationStatus("idle");
      setVerificationAnalysisPhase("idle");
      setVerificationTypedChecks(taskVerificationChecks.map(() => ""));
      setVerificationTypedConclusion("");
      setVerificationTypedDeliverable("");
      setVerificationGuideReady(false);
      setVerificationGuideEntered(false);
      setVerificationGuideReturning(false);
      setFreezeStatus("idle");
      setAgentSearchStatus("idle");
      setAgentSearchPhase("idle");
      setAgentSearchDiscoveryPhase("idle");
      setAgentSearchTypedRequirements(taskAgentSearchRequirements.map(() => ""));
      setAgentSearchDockTransform({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
      return;
    }

    setPlanningTransfer("next");
    setPlanningStatus("complete");
    setPlanningAnalysisPhase("conclusion");
    setPlanningTypedLines([...taskPlanningInputLines]);
    setPlanningTypedConclusion(taskPlanningConclusion);
    setPlanningGuideReady(false);
    setPlanningGuideEntered(false);

    if (index === 1) {
      setVerificationStatus("running");
      setVerificationAnalysisPhase("idle");
      setVerificationTypedChecks(taskVerificationChecks.map(() => ""));
      setVerificationTypedConclusion("");
      setVerificationTypedDeliverable("");
      setVerificationGuideReady(false);
      setVerificationGuideEntered(false);
      setVerificationGuideReturning(false);
      setVerificationGuidePosition({ left: -112, top: 180 });
      setFreezeStatus("idle");
      setAgentSearchStatus("idle");
      setAgentSearchPhase("idle");
      setAgentSearchDiscoveryPhase("idle");
      setAgentSearchTypedRequirements(taskAgentSearchRequirements.map(() => ""));
      setAgentSearchDockTransform({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
      return;
    }

    setVerificationStatus("complete");
    setVerificationAnalysisPhase("complete");
    setVerificationTypedChecks([...taskVerificationChecks]);
    setVerificationTypedConclusion(taskVerificationConclusion);
    setVerificationTypedDeliverable(taskVerificationDeliverable);
    setVerificationGuideReady(false);
    setVerificationGuideEntered(false);
    setVerificationGuideReturning(false);
    if (index === 2) {
      setFreezeStatus("running");
      setAgentSearchStatus("idle");
      setAgentSearchPhase("idle");
      setAgentSearchDiscoveryPhase("idle");
      setAgentSearchTypedRequirements(taskAgentSearchRequirements.map(() => ""));
      setAgentSearchDockTransform({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
      return;
    }

    setFreezeStatus("complete");
    if (index === 3) {
      setAgentSearchStatus("running");
      setAgentSearchPhase("idle");
      setAgentSearchDiscoveryPhase("idle");
      setAgentSearchTypedRequirements(taskAgentSearchRequirements.map(() => ""));
      setAgentSearchDockTransform({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
      return;
    }

    setAgentSearchStatus("complete");
    setAgentSearchPhase("ready");
    setAgentSearchDiscoveryPhase("selected");
    setAgentSearchTypedRequirements([...taskAgentSearchRequirements]);
    setAgentSearchDockTransform({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
    if (index === 4) {
      setRiskCheckStatus("running");
      return;
    }

    setRiskCheckStatus("complete");
    setRiskCheckVisibleCount(bootsRiskChecks.length);
    setRiskVerdictReady(true);
    if (index === 5) {
      setAgentConfirmationStatus("sent");
      return;
    }

    setAgentConfirmationStatus("confirmed");
    if (isAllo) return;
    if (index === 6) {
      setEscrowStatus("running");
      return;
    }

    setEscrowStatus("complete");
    setEscrowPhase("confirmed");
    if (index === 7) {
      setAssignmentStatus("running");
      return;
    }

    setAssignmentStatus("complete");
    setAssignmentPhase("accepted");
    if (index === 8) {
      setWorkStatus("running");
      return;
    }

    setWorkStatus("complete");
    setWorkCompletedStepCount(bootsWorkSteps.length);
    if (index === 9) {
      setDeliverableStatus("running");
      return;
    }

    setDeliverableStatus("complete");
    if (index === 10) {
      setCommitmentStatus("running");
      return;
    }

    setCommitmentStatus("complete");
    setCommitmentPhase("complete");
    setCommitmentVisibleCount(bootsSubmissionCommitments.length);
    if (index === 11) {
      setIndependentVerificationStatus("running");
      return;
    }

    setIndependentVerificationStatus("complete");
    setIndependentVerificationLevelIndex(bootsIndependentVerificationLevels.length);
    setReworkVisibility("hidden");
    if (index === 13) {
      setTrustDecisionStatus("running");
      return;
    }

    setTrustDecisionStatus("complete");
    setTrustDecisionCheckCount(bootsTrustDecisionChecks.length);
    if (index === 14) {
      setManagerSummaryStatus("running");
      return;
    }

    setManagerSummaryStatus("complete");
    setManagerSummaryStepCount(bootsManagerSummarySteps.length);
    if (index === 15) {
      setSettlementStatus("running");
      return;
    }
    setSettlementStatus("complete");
    setSettlementStepCount(escrowReleaseTimeline.length);
    if (index === 16) {
      setFinalRecordStatus("running");
      return;
    }
    setFinalRecordStatus("complete");
    setFinalRecordStepCount(finalRecordPhaseCount);
    setReputationStatus("running");
  }

  const reworkSkipped = isAllo ? alloFlow.reworkSkipped : reworkVisibility === "hidden";
  const visibleWorkflowStages = taskWorkflowStages.map((stage, index) => ({ stage, index }))
    .filter(({ index }) => !(reworkSkipped && index === 12) && !(isAllo && index === alloHumanReviewStage && !alloFlow.session.independentVerified))
    .sort((a, b) => (a.index === alloHumanReviewStage ? 11.5 : a.index) - (b.index === alloHumanReviewStage ? 11.5 : b.index));
  const currentDisplayIndex = visibleWorkflowStages.findIndex(({ index }) => index === workspaceStageIndex);
  const humanReviewRequired = isAllo && alloFlow.session.independentVerified && !alloFlow.approved;
  const previousWorkspaceStage = isAllo && workspaceStageIndex >= 11
    ? taskWorkflowStages[workspaceStageIndex === alloHumanReviewStage ? (alloFlow.version.number > 1 ? 12 : 11) : workspaceStageIndex === 13 ? alloHumanReviewStage : visibleWorkflowStages[currentDisplayIndex - 1]?.index ?? 10]?.title
    : workspaceStageIndex === 0
    ? "Task"
    : workspaceStageIndex === 13 && reworkVisibility === "hidden"
      ? taskWorkflowStages[11]?.title
      : taskWorkflowStages[workspaceStageIndex - 1]?.title;
  const currentWorkspaceStage = taskWorkflowStages[workspaceStageIndex]?.title;
  const isComparingAgentCoefficients = workspaceStageIndex === 3 && (
    agentSearchDiscoveryPhase === "shortlisting"
    || agentSearchDiscoveryPhase === "comparing"
    || agentSearchDiscoveryPhase === "eliminating"
    || agentSearchDiscoveryPhase === "returning"
    || agentSearchDiscoveryPhase === "scoring"
    || agentSearchDiscoveryPhase === "selecting"
  );
  const currentPhaseNote = isAllo
    ? workspaceStageIndex >= 6
      ? workspaceStageIndex === alloHumanReviewStage ? "A person is checking the designs against Allo’s brief." : workspaceStageIndex === 15 ? "Unlocking the escrow." : workspaceStageIndex === 13 ? "I’m checking the human approval before the trust decision." : workspaceStageIndex === 12 ? "Shellwear is revising the collection from the reviewer’s notes." : alloCompletionStages[workspaceStageIndex - 6]!.activity
      : workspaceStageIndex === 5
      ? agentConfirmationStatus === "confirmed" ? "Shellwear confirmed the design assignment. The collection brief and terms are agreed." : "I’m sending Shellwear the 10-design brief and waiting for the designer’s confirmation."
      : workspaceStageIndex === 4
      ? riskCheckStatus === "complete" ? "Shellwear Studio passed all ten checks. The assignment can proceed." : "I’m checking the designers’ price, reputation, payout wallet and delivery risk."
      : workspaceStageIndex === 3
      ? agentSearchStatus === "complete" ? "Shellwear Studio is the strongest match. Risk Check comes next."
        : isComparingAgentCoefficients ? "I’m comparing the designers’ coefficients for this brief." : "I’m looking for a designer for Allo’s snail racing collection."
      : freezeStatus === "complete" ? "The design brief is locked. I’m preparing the designer search." : alloPhaseNotes[workspaceStageIndex] ?? alloPhaseNotes[0]
    : isComparingAgentCoefficients
    ? "I’m comparing the agents’ coefficients to find the stronger match."
    : workspaceStageIndex === 17
      ? reputationStatus === "complete" ? "Steve’s reputation is updated. The task is complete." : "I’m updating Steve’s reputation from the verified work."
    : workspaceStageIndex === 16 && finalRecordStatus === "complete"
      ? "The final record is complete and ready for audit."
    : workflowPhaseNotes[workspaceStageIndex] ?? "I’m preparing the next verified step.";
  const riskChecksComplete = riskVerdictReady;
  const nextWorkspaceStageIndex = isAllo && workspaceStageIndex >= 6 ? alloFlow.nextStage ?? -1 : workspaceStageIndex === 11 && reworkSkipped
    ? 13
    : workspaceStageIndex + 1;
  const nextWorkspaceStage = taskWorkflowStages[nextWorkspaceStageIndex]?.title;
  const assignmentCompletedStepCount = assignmentStatus === "complete"
    ? bootsAssignmentHandoffSteps.length
    : assignmentPhase === "accepted"
      ? 4
      : assignmentPhase === "reviewing"
        ? 3
        : assignmentPhase === "sending"
          ? 2
          : assignmentPhase === "sealed"
            ? 1
            : 0;
  const activePlanningLineIndex = planningAnalysisPhase === "typing"
    ? planningTypedLines.findIndex((line, index) => line.length < (taskPlanningInputLines[index]?.length ?? 0))
    : -1;
  const planningGuideTargetKey = planningAnalysisPhase === "conclusion"
    ? "conclusion"
    : `input-${activePlanningLineIndex >= 0 ? activePlanningLineIndex : taskPlanningInputLines.length - 1}`;
  const activeVerificationCheckIndex = verificationAnalysisPhase === "checks"
    ? verificationTypedChecks.findIndex((line, index) => line.length < (taskVerificationChecks[index]?.length ?? 0))
    : -1;
  const verificationGuideTargetKey = verificationAnalysisPhase === "conclusion"
    ? "conclusion"
    : verificationAnalysisPhase === "deliverable" || verificationAnalysisPhase === "complete"
      ? "deliverable"
      : `check-${activeVerificationCheckIndex >= 0 ? activeVerificationCheckIndex : taskVerificationChecks.length - 1}`;
  const activeAgentSearchRequirementIndex = agentSearchPhase === "typing"
    ? agentSearchTypedRequirements.findIndex((line, index) => line.length < (taskAgentSearchRequirements[index]?.length ?? 0))
    : -1;
  const currentWorkflowStatus = isAllo && workspaceStageIndex >= 6 ? alloFlow.status : workspaceStageIndex === 0
    ? planningStatus
    : workspaceStageIndex === 1
      ? verificationStatus
      : workspaceStageIndex === 2
        ? freezeStatus
        : workspaceStageIndex === 3
          ? agentSearchStatus
          : workspaceStageIndex === 4
            ? riskCheckStatus
            : workspaceStageIndex === 5
              ? agentConfirmationStatus === "confirmed" ? "complete" : agentConfirmationStatus === "waiting" || (isAllo && agentConfirmationStatus !== "idle") ? "running" : "idle"
              : workspaceStageIndex === 6
                ? escrowStatus
                : workspaceStageIndex === 7
                  ? assignmentStatus
                  : workspaceStageIndex === 8
                    ? workStatus
                    : workspaceStageIndex === 9
                      ? deliverableStatus
                      : workspaceStageIndex === 10
                        ? commitmentStatus
                        : workspaceStageIndex === 11
                          ? independentVerificationStatus
                          : workspaceStageIndex === 13
                            ? trustDecisionStatus
                            : workspaceStageIndex === 14
                              ? managerSummaryStatus
                              : workspaceStageIndex === 15
                                ? settlementStatus
                                : workspaceStageIndex === 16
                                  ? finalRecordStatus
                                  : workspaceStageIndex === 17
                                    ? reputationStatus
                                    : "idle";
  useEffect(() => {
    if (!isAllo || workspaceStageIndex < 6 || alloFlow.nextStage === null || !alloFlow.complete) return;
    if (workspaceStageIndex === 13 && !alloFlow.trustPresentationReady) return;
    const nextStage = alloFlow.nextStage;
    return advanceWorkspaceAfterCompletion(() => setWorkspaceStageIndex(nextStage));
  }, [isAllo, workspaceStageIndex, alloFlow.complete, alloFlow.nextStage, alloFlow.trustPresentationReady, advanceWorkspaceAfterCompletion, workflowStageRun]);

  const completedWorkflowStages = Math.min((isAllo ? currentDisplayIndex : workspaceStageIndex) + (currentWorkflowStatus === "complete" ? 1 : 0), isAllo ? visibleWorkflowStages.length : workflowStages.length);
  useEffect(() => {
    if (!selectedTask || workspaceStageIndex !== 17 || currentWorkflowStatus !== "complete"
      || planningPaused || completionShownRunRef.current === taskRun) return;
    const timer = window.setTimeout(() => {
      completionShownRunRef.current = taskRun;
      setCompletionOpen(true);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [selectedTask, workspaceStageIndex, currentWorkflowStatus, planningPaused, taskRun]);
  const taskProgressStyle = {
    "--task-progress": completedWorkflowStages / (isAllo ? visibleWorkflowStages.length : workflowStages.length),
  } as CSSProperties;

  useEffect(() => {
    setWorkspaceCompletionReady(currentWorkflowStatus === "complete");
  }, [currentWorkflowStatus, workflowStageRun, workspaceStageIndex]);

  useEffect(() => {
    if (planningStatus === "idle" || workspaceStageIndex !== 0) return;

    const frame = window.requestAnimationFrame(() => {
      const analysis = planningAnalysisRef.current;
      const isConclusion = planningAnalysisPhase === "conclusion";
      const lineIndex = activePlanningLineIndex >= 0
        ? activePlanningLineIndex
        : taskPlanningInputLines.length - 1;
      const target = isConclusion
        ? planningConclusionRef.current
        : planningInputRowRefs.current[lineIndex];

      if (!analysis || !target) return;
      const analysisBounds = analysis.getBoundingClientRect();
      const targetBounds = target.getBoundingClientRect();

      setPlanningGuidePosition(isConclusion
        ? {
            left: targetBounds.left - analysisBounds.left + 14,
            top: targetBounds.top - analysisBounds.top - 8,
          }
        : {
            left: Math.max(22, targetBounds.left - analysisBounds.left - 24),
            top: targetBounds.top - analysisBounds.top + (targetBounds.height / 2),
          });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [activePlanningLineIndex, planningAnalysisPhase, planningStatus, workspaceStageIndex]);

  useEffect(() => {
    if (verificationStatus === "idle" || workspaceStageIndex !== 1) return;

    const frame = window.requestAnimationFrame(() => {
      const analysis = verificationAnalysisRef.current;
      const checkIndex = activeVerificationCheckIndex >= 0
        ? activeVerificationCheckIndex
        : taskVerificationChecks.length - 1;
      const target = verificationAnalysisPhase === "conclusion"
        ? verificationConclusionRef.current
        : verificationAnalysisPhase === "deliverable" || verificationAnalysisPhase === "complete"
          ? verificationDeliverableRef.current
          : verificationCheckRowRefs.current[checkIndex];

      if (!analysis || !target) return;
      const analysisBounds = analysis.getBoundingClientRect();
      const targetBounds = target.getBoundingClientRect();
      const guideWidth = analysis.querySelector<HTMLElement>(".verification-blue-guide")?.getBoundingClientRect().width ?? 36;
      setVerificationGuidePosition(verificationAnalysisPhase === "conclusion"
        ? {
            left: Math.max((guideWidth / 2) + 4, targetBounds.left - analysisBounds.left - 3),
            top: targetBounds.top - analysisBounds.top + (targetBounds.height / 2),
          }
        : {
            left: Math.max((guideWidth / 2) + 4, targetBounds.left - analysisBounds.left - 24),
            top: targetBounds.top - analysisBounds.top + (targetBounds.height / 2),
          });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [activeVerificationCheckIndex, verificationAnalysisPhase, verificationStatus, workspaceStageIndex]);

  return (
    <>
    <AnimatePresence>
      {welcomeOpen && !selectedTask ? <PrototypeWelcome key="prototype-welcome" companies={prototypeTasks.map(task => task.company)} ready={welcomeReady} onContinue={continueToRequests} /> : null}
      {completionOpen && selectedTask ? <WorkflowComplete key="workflow-complete" company={selectedTask.company}
        onProject={() => setCompletionOpen(false)}
        onMenu={() => {
          planningTransferAnimationRef.current?.cancel();
          planningTransferAnimationRef.current = null;
          openTask(null);
          window.history.replaceState(null, "", window.location.pathname);
        }} /> : null}
    </AnimatePresence>
    <main inert={(welcomeOpen && !selectedTask) || completionOpen} className={`menu-prototype ${welcomeOpen && !selectedTask ? "welcome-is-open" : ""} ${completionOpen ? "completion-is-open" : ""} ${menuOpen ? "menu-is-open" : ""} ${selectedTask ? "has-task" : "entry-mode"} ${returningToMenu ? "menu-returning" : ""}`}>
      <TaskMenuButton disabled={returningToMenu} onClick={() => {
        if (!selectedTask || menuReturnTimerRef.current !== null) return;
        const finishReturn = () => {
          planningTransferAnimationRef.current?.cancel();
          planningTransferAnimationRef.current = null;
          openTask(null);
          window.history.replaceState(null, "", window.location.pathname);
        };
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          finishReturn();
          return;
        }
        planningPausedRef.current = true;
        setPlanningPaused(true);
        planningTransferAnimationRef.current?.pause();
        setMenuOpen(false);
        setReturningToMenu(true);
        menuReturnTimerRef.current = setTimeout(finishReturn, 320);
      }} />
      <button
        className="menu-trigger"
        type="button"
        aria-label={menuOpen ? "Close task menu" : "Open task menu"}
        aria-expanded={menuOpen}
        aria-controls="task-menu"
        onClick={() => setMenuOpen((value) => !value)}
      >
        <span />
        <span />
      </button>

      {!selectedTask ? (
        <CompanyAgentsEntry tasks={prototypeTasks} onSelect={openTask} unavailableCompanies={unavailableCompanies} noticeCompany={companyNotice} onDismissNotice={() => setCompanyNotice(null)} />
      ) : null}

      {selectedTask ? (
        <section className={`task-animation-stage ${workflowIntroVisible ? `workflow-intro-${workflowIntroStep}` : ""} ${isAllo ? alloStyles.theme : ""} phase-${taskPhase} ${planningStatus !== "idle" ? "planning-active" : ""} ${workspaceStageIndex === 9 ? "manager-deliverable-active" : ""} ${workspaceStageIndex === 14 ? "manager-summary-active" : ""} ${verificationStatus === "running" && verificationGuideReady && !verificationGuideReturning ? "verification-guide-away" : ""} planning-transfer-${planningTransfer}`} key={`${selectedTask.company}-${taskRun}`} aria-live="polite">
          {workflowIntroVisible ? <WorkflowIntro step={workflowIntroStep} onNext={advanceWorkflowIntro} onDismiss={dismissWorkflowIntro} /> : null}
          <div className="company-orb">
            <strong>{selectedTask.company}</strong>
          </div>

          <button
            className="task-review-backdrop"
            type="button"
            aria-label="Close full task"
            aria-hidden={taskPhase !== "review"}
            tabIndex={taskPhase === "review" ? 0 : -1}
            onClick={() => setTaskPhase("docked")}
          />

          <div className="animated-task">
            {taskPhase !== "docked" ? <span className="animated-task-label">Request</span> : null}
            <button
              className="animated-task-pill"
              type="button"
              disabled={taskPhase === "center" || workflowIntroPending}
              aria-label={taskPhase === "docked" ? "Show full task" : "Hide full task"}
              aria-expanded={taskPhase === "review"}
              onClick={() => setTaskPhase(taskPhase === "docked" ? "review" : "docked")}
            >
              <span className="task-progress-fill" style={taskProgressStyle} aria-hidden="true" />
              <span className="animated-task-copy">
                <strong>{taskPhase !== "docked" ? selectedTask.request : "Task"}</strong>
                {taskPhase !== "docked" ? <small>{selectedTask.category}</small> : null}
              </span>
            </button>
          </div>

          <div className="phase-message-variants" aria-live="polite">
            <article className="phase-message-preview phase-message-bubble">
              <span className="phase-message-avatar" aria-hidden="true">
                <Image src="/cute-workflow-robot-green-bright.png" alt="" width={1199} height={1312} />
              </span>
              <p>{workspaceStageIndex === 15 ? "Unlocking the escrow." : currentPhaseNote}</p>
            </article>
          </div>

          <ol className="workflow-stage-list" aria-label="Task workflow">
            <AnimatePresence initial={false}>
              {visibleWorkflowStages
                .map(({ stage, index }, displayIndex) => {
              const workflowSignal = workflowStageSignals[index];
              const hasStageVisualization = isAllo ? index <= alloHumanReviewStage : index <= 11 || (index >= 13 && index <= 17);
              const activeStageStatus = currentWorkflowStatus;
              const progressClass = planningStatus !== "idle"
                ? (isAllo ? displayIndex < currentDisplayIndex || (index === 12 && alloFlow.version.number > 1 && !alloFlow.session.pending) : index < workspaceStageIndex)
                  ? "stage-complete"
                  : index === workspaceStageIndex
                    ? planningTransfer === "charging" || planningTransfer === "flying"
                      ? "stage-receiving"
                      : activeStageStatus === "running"
                        ? "stage-running"
                        : activeStageStatus === "complete" ? "stage-complete" : "stage-current"
                    : undefined
                : undefined;
              const displayedProgressClass = index === 3 && agentSearchStatus === "complete" && riskCheckStatus !== "complete"
                ? "stage-provisional"
                : progressClass;
              const stageHashLocked = hashLockStageIndexes.has(index) && (
                (isAllo ? displayIndex < currentDisplayIndex : index < workspaceStageIndex)
                || (index === workspaceStageIndex && activeStageStatus === "complete")
              );
              const stageClass = [
                workflowSignal ? `stage-${workflowSignal}` : displayedProgressClass,
                lastLandedStageIndex === index && (planningTransfer === "landed" || planningTransfer === "next") ? "stage-just-landed" : undefined,
                stageHashLocked ? "stage-hash-locked" : undefined,
                index === 12 && reworkVisibility === "dismissing" ? "stage-rework-dismissing" : undefined,
                hasStageVisualization ? "stage-selectable" : "stage-awaiting-visualization",
                humanReviewRequired && (index === 11 || index === alloHumanReviewStage) ? "stage-human-required" : undefined,
              ].filter(Boolean).join(" ");
              const signalLabel = workflowSignal === "error"
                ? "Error"
                : workflowSignal === "retry" ? "Rework in progress" : "No issue";

              return (
                <motion.li
                  className={stageClass}
                  data-stage-index={index}
                  key={stage.title}
                  layout="position"
                  initial={false}
                  animate={{ opacity: 1, x: 0, scaleY: 1 }}
                  exit={{ opacity: 0, x: -18, scaleY: .76 }}
                  transition={{ duration: .42, ease: [.22, 1, .36, 1] }}
                  ref={(node) => { workflowStageRefs.current[index] = node; }}
                  role="button"
                  tabIndex={workflowIntroPending ? workflowIntroStep === "planning" && index === 0 ? 0 : -1 : isAllo && !hasStageVisualization ? -1 : 0}
                  aria-label={workflowIntroPending ? `${stage.title}. Double-click or press Enter to explore this stage.` : isAllo && !hasStageVisualization ? `${stage.title}. Not implemented yet.` : hasStageVisualization
                    ? `${stage.title}. ${signalLabel}. Click to run. Double-click to open the detailed instruction.`
                    : `${stage.title}. Double-click to open the detailed instruction.`}
                  aria-disabled={isAllo && !hasStageVisualization}
                  onClick={() => { if (!isAllo || hasStageVisualization) handleWorkflowStageClick(index); }}
                  onDoubleClick={() => { if (!isAllo || hasStageVisualization) handleWorkflowStageDoubleClick(index); }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    if (isAllo && !hasStageVisualization) return;
                    if (workflowIntroPending || event.shiftKey || !hasStageVisualization) {
                      openWorkflowDetail(index);
                      return;
                    }
                    runWorkflowStage(index);
                  }}
                >
                  <span>{displayIndex + 1}.</span>
                  <span>
                    <strong>{stage.title}</strong>
                    <span className="workflow-stage-description">
                      <small>{stage.description}</small>
                    </span>
                  </span>
                  {hashLockStageIndexes.has(index) ? <span className="workflow-stage-lock" aria-hidden="true" /> : null}
                </motion.li>
              );
              })}
            </AnimatePresence>
          </ol>

          {openWorkflowDetails.length ? (
            <WorkflowStageDetails
              openStages={openWorkflowDetails}
              stages={taskWorkflowStages}
              guides={isAllo ? alloWorkflowStageGuides : workflowStageGuides}
              company={isAllo ? "Allo" : "BOOTS"}
              reworkSkipped={reworkSkipped}
              stageOrder={isAllo ? visibleWorkflowStages.map(({ index }) => index) : undefined}
              onClose={closeWorkflowDetail}
            />
          ) : null}

          <WorkflowRobotCharacter
            className="workflow-robot workflow-robot-side workflow-robot-side-left"
            src="/cute-workflow-robot-red-bright.png"
            width={1199}
            height={1312}
            label="Play with the red workflow assistant"
            disabled={taskPhase !== "docked" || workflowIntroPending}
          />
          <WorkflowRobotCharacter
            className="workflow-robot workflow-robot-main"
            src="/cute-workflow-robot-green-bright.png"
            width={1199}
            height={1312}
            label="Play with the main workflow assistant"
            disabled={taskPhase !== "docked" || workflowIntroPending}
            priority
          />
          <WorkflowRobotCharacter
            className="workflow-robot workflow-robot-side workflow-robot-side-right"
            src="/cute-workflow-robot-blue-bright.png"
            width={1195}
            height={1316}
            label="Play with the blue workflow assistant"
            disabled={taskPhase !== "docked" || workflowIntroPending}
          />

          {(selectedTask.company === "BOOTS" || isAllo) ? (
            <button
              className={`planning-start-button ${planningPaused ? "is-paused" : ""}`}
              type="button"
              disabled={taskPhase !== "docked" || workflowIntroPending}
              aria-pressed={planningStatus === "idle" ? undefined : planningPaused}
              onClick={planningStatus === "idle" ? startPlanning : togglePlanningPaused}
            >
              {isAllo && planningStatus === "idle" ? "Continue" : planningStatus === "idle" ? "Start" : planningPaused ? "Continue" : "Pause"}
            </button>
          ) : null}

          {(selectedTask.company === "BOOTS" || isAllo || (workflowIntroVisible && workflowIntroStep === "workspace")) ? (
            <aside
              className="planning-workspace"
              key={`workflow-stage-${workflowStageRun}`}
              ref={planningWorkspaceRef}
              aria-hidden={planningStatus === "idle" ? !(workflowIntroVisible && workflowIntroStep === "workspace") : planningTransfer === "landed"}
            >
              <header className={`workspace-section-header ${workspaceAdvancing ? "is-advancing" : ""}`}>
                <div className="workspace-section-heading">
                  <h2 className={humanReviewRequired && workspaceStageIndex === 11 ? "is-human-required" : currentWorkflowStatus === "complete" ? "is-complete" : undefined}>
                    <span>{currentWorkspaceStage}</span>
                    <Check size={15} strokeWidth={2} aria-hidden="true" />
                  </h2>
                  <span
                    className={`workspace-section-status ${humanReviewRequired && (workspaceStageIndex === 11 || workspaceStageIndex === alloHumanReviewStage) ? "is-human-required" : currentWorkflowStatus === "complete" ? "is-done" : ""}`}
                    role="status"
                    aria-atomic="true"
                  >
                    <span>{planningStatus === "idle" ? "Ready" : humanReviewRequired && (workspaceStageIndex === 11 || workspaceStageIndex === alloHumanReviewStage) ? "Human review required" : currentWorkflowStatus === "complete" ? "Done" : isAllo && workspaceStageIndex === 14 && alloFlow.blocked ? "Draft summary" : isAllo && workspaceStageIndex >= 6 && (alloFlow.waiting || alloFlow.blocked) ? "Awaiting human review" : "In progress"}</span>
                  </span>
                </div>
                <div className="workspace-section-neighbors">
                  <span title={previousWorkspaceStage}>{previousWorkspaceStage}</span>
                  {nextWorkspaceStage ? <span title={`Next: ${nextWorkspaceStage}`}>Next: {nextWorkspaceStage}</span> : null}
                </div>
              </header>
              {workflowIntroVisible && workflowIntroStep === "workspace" ? (
                <div className="workflow-intro-workspace-preview">
                  <span>Ready to begin</span>
                  <p>The actions, progress and result of Planning will appear here.</p>
                </div>
              ) : null}
              {isAllo && workspaceStageIndex < 2 ? <AlloOriginalPrompt onRead={() => { if (!planningPaused) togglePlanningPaused(); }} /> : null}
              {workspaceStageIndex === 0 ? (
                <section
                  className={`planning-analysis ${planningStyles.analysis} analysis-${planningAnalysisPhase} ${planningPaused ? "planning-paused" : ""}`}
                  ref={planningAnalysisRef}
                  aria-label="Manager request analysis"
                >
                  <div
                    className={`planning-blue-guide ${planningGuideReady ? "is-active" : ""} ${planningGuideEntered ? "has-entered" : ""} ${planningAnalysisPhase === "conclusion" ? "is-conclusion" : ""} ${planningTransfer !== "idle" ? "is-returning" : ""}`}
                    style={{
                      "--planning-guide-left": `${planningGuidePosition.left}px`,
                      "--planning-guide-top": `${planningGuidePosition.top}px`,
                    } as CSSProperties}
                    aria-hidden="true"
                  >
                    <span className="planning-blue-guide-visual workflow-guide-hop" key={planningGuideTargetKey}>
                      <Image src={isAllo ? "/cute-workflow-robot-red-bright.png" : "/cute-workflow-robot-blue-bright.png"} alt="" width={1195} height={1316} />
                    </span>
                    <span className="planning-blue-guide-shadow" />
                  </div>
                  <header className={planningStyles.heading}>
                    <div><span>Task brief</span><span>{planningTypedLines.filter((line, index) => line.length >= (taskPlanningInputLines[index]?.length ?? Infinity)).length} / {taskPlanningInputLines.length}</span></div>
                    <h2>Understanding the request</h2>
                    <div className={planningStyles.progress} aria-hidden="true">
                      {taskPlanningInputLines.map((line, index) => <span key={line} className={(planningTypedLines[index]?.length ?? 0) >= line.length ? planningStyles.done : activePlanningLineIndex === index ? planningStyles.active : ""} />)}
                    </div>
                  </header>
                  <div className="planning-input-frame">
                    <div className="planning-input-list">
                      {taskPlanningInputLines.map((line, index) => {
                        const separator = line.indexOf(": ");
                        const value = (planningTypedLines[index] ?? "").slice(separator + 2);
                        const complete = (planningTypedLines[index]?.length ?? 0) >= line.length;
                        return (
                        <p
                          className={`planning-input-row ${planningTypedLines[index] ? "has-copy" : ""} ${activePlanningLineIndex === index ? "is-typing" : ""} ${(planningTypedLines[index]?.length ?? 0) >= line.length ? "is-visited" : ""}`}
                          key={line}
                          ref={(node) => { planningInputRowRefs.current[index] = node; }}
                        >
                          <span className={planningStyles.marker} aria-hidden="true">{complete ? <Check size={12} strokeWidth={2} /> : String(index + 1).padStart(2, "0")}</span>
                          <span className={planningStyles.label}>{line.slice(0, separator)}</span>
                          <span className={`${planningStyles.value} ${activePlanningLineIndex === index ? planningStyles.typing : ""}`}>{value || <span className={planningStyles.placeholder} aria-hidden="true" />}</span>
                        </p>
                        );
                      })}
                    </div>
                  </div>
                  <span className="planning-analysis-divider" aria-hidden="true" />
                  <div className="planning-agent-conclusion" ref={planningConclusionRef} aria-label={taskPlanningConclusion}>
                    <span className="planning-conclusion-outline" aria-hidden="true">
                      <span className="planning-conclusion-stroke planning-conclusion-stroke-top" />
                      <span className="planning-conclusion-stroke planning-conclusion-stroke-left" />
                      <span className="planning-conclusion-stroke planning-conclusion-stroke-right" />
                      <span className="planning-conclusion-stroke planning-conclusion-stroke-bottom-left" />
                      <span className="planning-conclusion-stroke planning-conclusion-stroke-bottom-right" />
                    </span>
                    <div className={planningStyles.conclusionCopy}>
                      <span>Required specialist</span>
                      <p className={planningAnalysisPhase === "conclusion" && planningTypedConclusion.length < taskPlanningConclusion.length ? "is-typing" : ""}>
                        {planningTypedConclusion.slice("Required agent: ".length)}
                      </p>
                    </div>
                  </div>
                </section>
              ) : null}
              {workspaceStageIndex === 1 ? (
                <section
                  className={`verification-analysis ${verificationStyles.analysis} verification-phase-${verificationAnalysisPhase} ${planningPaused ? "planning-paused" : ""}`}
                  ref={verificationAnalysisRef}
                  aria-label={isAllo ? "Verification plan for the Allo snail racing design" : "Verification plan for the BOOTS financial reporting task"}
                >
                  <div
                    className={`planning-blue-guide verification-blue-guide ${verificationGuideReady ? "is-active" : ""} ${verificationGuideEntered ? "has-entered" : ""} ${verificationGuideReturning ? "is-returning" : ""}`}
                    style={{
                      "--planning-guide-left": `${verificationGuidePosition.left}px`,
                      "--planning-guide-top": `${verificationGuidePosition.top}px`,
                    } as CSSProperties}
                    aria-hidden="true"
                  >
                    <span className="planning-blue-guide-visual workflow-guide-hop" key={verificationGuideTargetKey}>
                      <Image src={isAllo ? "/cute-workflow-robot-red-bright.png" : "/cute-workflow-robot-blue-bright.png"} alt="" width={1195} height={1316} />
                    </span>
                    <span className="planning-blue-guide-shadow" />
                  </div>

                  <header className={planningStyles.heading}>
                    <div>
                      <span>Verification criteria</span>
                      <span>{`${verificationTypedChecks.filter((check, index) => check.length >= (taskVerificationChecks[index]?.length ?? Infinity)).length} / ${taskVerificationChecks.length}`}</span>
                    </div>
                    <h2>Designing the checks</h2>
                    <div className={planningStyles.progress} style={{ gridTemplateColumns: `repeat(${taskVerificationChecks.length}, 1fr)` }} aria-hidden="true">
                      {taskVerificationChecks.map((check, index) => (
                        <span key={check} className={(verificationTypedChecks[index]?.length ?? 0) >= check.length ? planningStyles.done : activeVerificationCheckIndex === index ? planningStyles.active : ""} />
                      ))}
                    </div>
                  </header>

                  <div className="verification-check-list">
                    {taskVerificationChecks.map((check, index) => {
                      const typedCheck = verificationTypedChecks[index] ?? "";
                      const isComplete = typedCheck.length >= check.length;
                      const separator = check.indexOf(": ");
                      return (
                        <p
                          className={`verification-check-row ${typedCheck ? "has-copy" : ""} ${activeVerificationCheckIndex === index ? "is-typing" : ""} ${isComplete ? "is-complete" : ""}`}
                          key={check}
                          ref={(node) => { verificationCheckRowRefs.current[index] = node; }}
                        >
                          <span className={verificationStyles.marker} aria-hidden="true">{isComplete ? <Check size={12} strokeWidth={2} /> : String(index + 1).padStart(2, "0")}</span>
                          <span className={verificationStyles.checkCopy}>
                            <span className={verificationStyles.label}>{check.slice(0, separator)}</span>
                            <span className={verificationStyles.detail}>{typedCheck.slice(separator + 2) || <span className={planningStyles.placeholder} aria-hidden="true" />}</span>
                          </span>
                        </p>
                      );
                    })}
                  </div>

                  <span className="verification-section-divider verification-divider-one" aria-hidden="true">
                    <ArrowDown size={17} strokeWidth={1.8} />
                  </span>

                  <div className="verification-summary-frame">
                    <div className="verification-conclusion" ref={verificationConclusionRef}>
                      <span className={verificationStyles.summaryLabel}>Verification plan</span>
                      <p className={verificationAnalysisPhase === "conclusion" && verificationTypedConclusion.length < taskVerificationConclusion.length ? "is-typing" : ""}>
                        {verificationTypedConclusion.slice("Verification plan: ".length)}
                      </p>
                    </div>

                    <div className="verification-deliverable">
                      <span className={verificationStyles.summaryLabel}>Required submission</span>
                      <p ref={verificationDeliverableRef} className={verificationAnalysisPhase === "deliverable" && verificationTypedDeliverable.length < taskVerificationDeliverable.length ? "is-typing" : ""}>
                        {verificationTypedDeliverable.slice("Required submission: ".length)}
                      </p>
                    </div>
                  </div>
                </section>
              ) : null}
              {workspaceStageIndex === 2 && isAllo ? <AlloFrozenPlan hash={alloPlanHash} storage={alloPlanStorage} complete={freezeStatus === "complete"} paused={planningPaused} /> : null}
              {workspaceStageIndex === 2 && !isAllo ? (
                <section
                  className={`plan-frozen-analysis freeze-${freezeStatus} ${planningPaused ? "planning-paused" : ""}`}
                  aria-label="Frozen cryptographic plan commitment"
                >
                  <p className="plan-freeze-eyebrow">Canonical plan fields</p>
                  <div className="plan-freeze-card">
                    <span className="plan-freeze-lock" role="img" aria-label="Plan locked" />
                    <div className="plan-freeze-fields">
                      {bootsFrozenPlanFields.map((field, index) => (
                        <div
                          className="plan-freeze-field"
                          key={field.label}
                          style={{ "--freeze-delay": `${180 + (index * 230)}ms` } as CSSProperties}
                        >
                          <span>{index + 1}.</span>
                          <small>{field.label}</small>
                          <strong>{field.value}</strong>
                        </div>
                      ))}
                    </div>
                    <div className="plan-freeze-hash">
                      <div>
                        <span>SHA-256 commitment</span>
                        <strong>Plan locked</strong>
                      </div>
                      <code title={bootsFrozenPlanHash}>{bootsFrozenPlanHash.slice(0, 8)}…{bootsFrozenPlanHash.slice(-8)}</code>
                      <p>Only this compact hash will enter Job Commitment at Escrow</p>
                    </div>
                    <div className="plan-freeze-storage">
                      <span className="plan-freeze-storage-mark" aria-hidden="true">DB</span>
                      <div>
                        <span>Private PandaMesh database</span>
                        <strong>Detailed plan saved</strong>
                        <code>verification_plans / plan JSON + planHash</code>
                      </div>
                      <b><JellyStatusMark passed /> Stored</b>
                    </div>
                  </div>
                </section>
              ) : null}
              {workspaceStageIndex === 3 || workspaceStageIndex === 4 ? (
                <section
                  className={`agent-search-analysis search-phase-${agentSearchPhase} discovery-${agentSearchDiscoveryPhase} risk-${riskCheckStatus} ${planningPaused ? "planning-paused" : ""}`}
                  style={{
                    "--agent-search-dock-x": `${agentSearchDockTransform.x}px`,
                    "--agent-search-dock-y": `${agentSearchDockTransform.y}px`,
                    "--agent-search-dock-scale-x": agentSearchDockTransform.scaleX,
                    "--agent-search-dock-scale-y": agentSearchDockTransform.scaleY,
                  } as CSSProperties}
                  aria-label="Agent search requirements"
                >
                  <div className="agent-search-docked-pill" ref={agentSearchDockRef}>
                    <strong>Requirements</strong>
                  </div>
                  <span className="agent-search-destination">
                    <strong>Search</strong>
                    <small>{agentSearchDiscoveryPhase === "selected" ? "Complete" : agentSearchDiscoveryPhase !== "idle" ? "Scanning" : ""}</small>
                  </span>

                  <div className="agent-search-requirements-card" ref={agentSearchRequirementsRef}>
                    <div className="agent-search-requirements-copy" aria-live="polite">
                      {taskAgentSearchRequirements.map((requirement, index) => {
                        const typedRequirement = agentSearchTypedRequirements[index] ?? "";
                        return (
                          <p
                            className={`agent-search-requirement ${typedRequirement ? "has-copy" : ""} ${activeAgentSearchRequirementIndex === index ? "is-typing" : ""}`}
                            key={requirement}
                          >
                            {typedRequirement}
                          </p>
                        );
                      })}
                    </div>
                  </div>

                  <div className="agent-profile-stream" aria-hidden="true">
                    <div className="agent-profile-stream-track">
                      {[...taskAgentSearchStreamProfiles, ...taskAgentSearchStreamProfiles].map((profile, index) => (
                        <div className="agent-stream-profile" key={`${profile.name}-${index}`}>
                          <span>{profile.initials}</span>
                          <div>
                            <strong>{profile.name}</strong>
                            <small>{profile.capability}</small>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="agent-candidate-stage" aria-live="polite">
                    {taskAgentSearchCandidates.map((candidate, candidateIndex) => (
                      <article
                        className={`agent-candidate-card candidate-${["hawthorn", "controls", "greyfriars"][candidateIndex]} ${candidateIndex === 1 ? "candidate-rejected" : ""} ${candidateIndex === 2 ? "candidate-winner" : ""}`}
                        key={candidate.id}
                        style={{ "--candidate-delay": `${candidateIndex * 850}ms` } as CSSProperties}
                      >
                        <header>
                          <span>{candidate.initials}</span>
                          <div>
                            <strong>{candidate.name}</strong>
                            <small>{candidate.matches.filter(Boolean).length}/6 requirements</small>
                          </div>
                        </header>
                        <div className="agent-candidate-metrics">
                          <span><small>Price</small><strong>{candidate.price}</strong></span>
                          <span><small>Time</small><strong>{candidate.delivery}</strong></span>
                          <span><small>Rep.</small><strong>{candidate.reputation}</strong></span>
                        </div>
                        <div className="agent-candidate-matches">
                          {taskAgentSearchMatchLabels.map((label, matchIndex) => (
                            <span className={candidate.matches[matchIndex] ? "is-match" : "is-mismatch"} key={label}>
                              <i aria-hidden="true" />{label}
                            </span>
                          ))}
                        </div>
                        {candidate.score ? (
                          <div className="agent-candidate-score">
                            <p>K = .40 Rel + .15 Acc + .10 Time + .15 Aff + .15 Ver + .05 Exp</p>
                            <span><small>Rel</small><code>{candidate.score.reliability}</code></span>
                            <span><small>Acc</small><code>{candidate.score.acceptance}</code></span>
                            <span><small>Time</small><code>{candidate.score.timeliness}</code></span>
                            <span><small>Aff</small><code>{candidate.score.affordability}</code></span>
                            <span><small>Ver</small><code>{candidate.score.verification}</code></span>
                            <span><small>Exp</small><code>{candidate.score.experience}</code></span>
                            <strong>K = {candidate.score.total}</strong>
                          </div>
                        ) : null}
                        {candidateIndex === 1 ? <p className="agent-rejection-reason">{isAllo ? "No editable SVG files" : "Missing IFRS output"}</p> : null}
                        {candidateIndex === 2 ? <p className="agent-winner-reason">Best value, K = {candidate.score?.total}</p> : null}
                      </article>
                    ))}
                  </div>

                  <p className="agent-search-selection-note" role="status">
                    {isAllo ? "Preferred match" : "Selected"}: <strong>{taskAgentSearchCandidates[2].name}</strong>
                  </p>

                  <div className={`risk-check-stage ${riskStyles.scene} ${isAllo ? riskStyles.allo : ""}`} aria-live="polite">
                    <div className="risk-comparison-content">
                      <header className={planningStyles.heading}>
                        <div><span>Conservative policy</span><span>{riskCheckVisibleCount} / {bootsRiskChecks.length}</span></div>
                        <h2>Comparing the finalists</h2>
                        <div className={planningStyles.progress} style={{ gridTemplateColumns: `repeat(${bootsRiskChecks.length}, 1fr)` }} aria-hidden="true">
                          {bootsRiskChecks.map((check, index) => <span key={check.label} className={index < riskCheckVisibleCount ? planningStyles.done : index === riskCheckVisibleCount && riskCheckStatus === "running" ? planningStyles.active : ""} />)}
                        </div>
                      </header>
                      <div className="risk-finalists">
                        <article className={`risk-finalist risk-finalist-secondary ${riskChecksComplete ? "is-rejected" : ""}`}>
                          <span className={riskStyles.avatar}><Image src="/hawthorn-reporting-robot-v1.png" alt={isAllo ? "Motionwear robot" : "Hawthorn Reporting robot"} width={60} height={60} /></span>
                          <div>
                            <strong>{taskAgentSearchCandidates[0].name}</strong>
                            <small>K = 0.9415 · 12 TEST_USDC</small>
                          </div>
                          <em>{riskChecksComplete ? "Rejected" : "Candidate A"}</em>
                        </article>
                        <article className={`risk-finalist risk-finalist-primary ${riskChecksComplete ? "is-selected" : ""}`}>
                          <span className={riskStyles.avatar}><Image src={isAllo ? "/allo-designer-robot-standing-v2.png" : "/hired-agent-worker-robot-v4.png"} alt={isAllo ? "Shellwear design robot standing upright with pencil and sketchbook" : "Steve"} width={60} height={60} /></span>
                          <div>
                            <strong>{taskAgentSearchCandidates[2].name}</strong>
                            <small>K = {taskAgentSearchCandidates[2].score.total} · {taskAgentSearchCandidates[2].price}</small>
                          </div>
                          <em>{riskChecksComplete ? "Best match" : "Candidate B"}</em>
                        </article>
                      </div>

                      <div className="risk-check-table">
                        {taskRiskChecks.map((check, index) => (
                          <div className={`risk-check-row ${index < riskCheckVisibleCount ? "is-checked" : ""} ${index === riskCheckVisibleCount - 1 && riskCheckStatus === "running" ? riskStyles.current : ""}`} key={check.label}>
                            <i className={`risk-check-agent-left ${check.hawthornPass ? "is-pass" : "is-fail"}`} aria-label={`${taskAgentSearchCandidates[0].name}: ${check.hawthornPass ? "Passed" : "Blocked"}`}>
                              <b><JellyStatusMark passed={check.hawthornPass} /></b><small>{check.hawthorn}</small>
                            </i>
                            <span>
                              <strong>{check.label}</strong>
                              <small>Limit {check.limit}</small>
                            </span>
                            <i className={`risk-check-agent-right ${check.greyfriarsPass ? "is-pass" : "is-fail"}`} aria-label={`${taskAgentSearchCandidates[2].name}: ${check.greyfriarsPass ? "Passed" : "Blocked"}`}>
                              <small>{check.greyfriars}</small><b><JellyStatusMark passed={check.greyfriarsPass} /></b>
                            </i>
                          </div>
                        ))}
                      </div>
                    </div>

                  </div>
                </section>
              ) : null}
              {workspaceStageIndex === 5 && riskCheckStatus === "complete" ? (
                <section className={`agent-selected-analysis ${isAllo && planningPaused ? "planning-paused" : ""}`} aria-label="Selected agent confirmation">
                  <RiskSelectedAgentProfile confirmationStatus={agentConfirmationStatus} isAllo={isAllo} />
                </section>
              ) : null}
              {isAllo && workspaceStageIndex >= 6 ? <AlloCompletionScene key={`${workspaceStageIndex}-${workflowStageRun}`} stage={workspaceStageIndex} flow={alloFlow} paused={planningPaused} planHash={alloPlanHash} /> : null}
              {!isAllo && workspaceStageIndex === 6 ? (
                <EscrowLockedScene status={escrowStatus} phase={escrowPhase} paused={planningPaused} commitment={bootsJobCommitmentHash} />
              ) : null}
              {!isAllo && workspaceStageIndex === 7 ? (
                <section
                  className={`assignment-handoff-analysis assignment-simple assignment-${assignmentStatus} assignment-phase-${assignmentPhase} ${planningPaused ? "planning-paused" : ""}`}
                  aria-label="Agent receives and accepts the task"
                >
                  <header className="assignment-simple-heading">
                    <div>
                      <strong>Agent reviews the work plan</strong>
                    </div>
                    <span>
                      {assignmentStatus === "complete"
                        ? "Accepted"
                        : assignmentPhase === "accepted"
                          ? "Accepting"
                        : assignmentPhase === "reviewing"
                          ? "Confirming"
                          : assignmentPhase === "sending"
                            ? "Studying"
                            : assignmentPhase === "sealed"
                              ? "Reading"
                              : "Receiving"}
                    </span>
                  </header>

                  <div className="assignment-simple-agent">
                    <Image
                      src="/hired-agent-worker-robot-v4.png"
                      alt=""
                      width={1236}
                      height={1272}
                    />
                    <div>
                      <strong>Steve</strong>
                      <span>Greyfriars Finance</span>
                    </div>
                  </div>

                  <ol className="assignment-simple-steps">
                    {bootsAssignmentHandoffSteps.map((step, index) => (
                      <li
                        className={`${index < assignmentCompletedStepCount ? "is-complete" : ""} ${index === assignmentCompletedStepCount && assignmentStatus !== "complete" ? "is-active" : ""}`}
                        key={step}
                      >
                        <span aria-hidden="true" />
                        <p>{step}</p>
                      </li>
                    ))}
                  </ol>

                  <div className="assignment-simple-progress">
                    <div>
                      <strong>{assignmentCompletedStepCount} of {bootsAssignmentHandoffSteps.length}</strong>
                      <span>{assignmentStatus === "complete" ? "Steve is ready" : "Steve is reviewing"}</span>
                    </div>
                    <div role="progressbar" aria-label="Assignment acceptance progress" aria-valuemin={0} aria-valuemax={bootsAssignmentHandoffSteps.length} aria-valuenow={assignmentCompletedStepCount}>
                      <span />
                    </div>
                  </div>
                </section>
              ) : null}
              {!isAllo && workspaceStageIndex === 8 ? (
                <section
                  className={`agent-work-analysis work-${workStatus} ${planningPaused ? "planning-paused" : ""}`}
                  aria-label="Hired agent work progress"
                >
                  <header className="agent-work-heading">
                    <div>
                      <strong>Preparing BOOTS financial statements</strong>
                    </div>
                  </header>

                  <ol className="agent-work-step-list">
                    {bootsWorkSteps.map((step, index) => (
                      <li
                        className={index < workCompletedStepCount
                          ? "is-complete"
                          : index === workCompletedStepCount && workStatus === "running" ? "is-active" : ""}
                        key={step}
                      >
                        <span aria-hidden="true">
                          <JellyStatusMark passed />
                        </span>
                        <p>{step}</p>
                      </li>
                    ))}
                  </ol>

                  <div className="agent-work-character" aria-hidden="true">
                    <SteveWorkRig />
                    <span className="agent-work-shadow" />
                  </div>

                  <footer className="agent-work-progress">
                    <div>
                      <strong>{workCompletedStepCount} of {bootsWorkSteps.length} complete</strong>
                      <span>{workStatus === "complete" ? "Deliverables ready" : "Steve is working"}</span>
                    </div>
                    <div
                      className="agent-work-progress-track"
                      role="progressbar"
                      aria-label="Financial statement preparation progress"
                      aria-valuemin={0}
                      aria-valuemax={bootsWorkSteps.length}
                      aria-valuenow={workCompletedStepCount}
                    >
                      <span />
                    </div>
                  </footer>
                </section>
              ) : null}
              {!isAllo && workspaceStageIndex === 9 ? (
                <DeliverableSubmittedScene status={deliverableStatus} paused={planningPaused} />
              ) : null}
              {!isAllo && workspaceStageIndex === 10 ? (
                <section
                  className={`crypto-commitment-analysis commitment-status-${commitmentStatus} commitment-phase-${commitmentPhase} ${planningPaused ? "planning-paused" : ""}`}
                  aria-label="Submitted files combined into a signed cryptographic root"
                >
                  <header className="crypto-commitment-heading">
                    <strong>Locking the submitted work</strong>
                  </header>

                  <CommitmentTree>
                    <div className="crypto-commitment-leaves">
                      {bootsSubmissionCommitments.map((item, index) => (
                        <article
                          className={index < commitmentVisibleCount ? "is-hashed" : ""}
                          key={item.label}
                        >
                          <FileText className="crypto-file-icon" size={17} strokeWidth={1.5} aria-hidden="true" />
                          <div>
                            <strong>{item.label}</strong>
                            <code>{item.hash}</code>
                          </div>
                          <span><Check size={11} strokeWidth={2} aria-hidden="true" /> Hashed</span>
                        </article>
                      ))}
                    </div>

                    <div className="crypto-commitment-tree" aria-hidden="true" />

                    <div className="crypto-submission-root">
                      <span className="plan-freeze-lock crypto-root-lock" role="img" aria-label="Submission root locked" />
                      <div className="crypto-root-copy">
                        <span>Submission Root</span>
                        <strong>All submitted work combined</strong>
                      </div>
                      <code title={bootsSubmissionRoot}>{bootsSubmissionRoot.slice(0, 10)}…{bootsSubmissionRoot.slice(-10)}</code>
                      <small>{bootsSubmissionCommitments.length} commitments combined with SHA-256</small>
                    </div>
                  </CommitmentTree>

                  <footer className="crypto-commitment-signature">
                    <div>
                      <span>Agent signature</span>
                      <strong>Steve · 0x71e4…b93A</strong>
                    </div>
                    <div>
                      <span>Protected metadata</span>
                      <strong>Signer address and submission time</strong>
                    </div>
                    <b><JellyStatusMark passed /> Signed</b>
                  </footer>

                </section>
              ) : null}
              {!isAllo && workspaceStageIndex === 11 ? (
                <section
                  className={`independent-verification-analysis ${independentStyles.scene} independent-verification-${independentVerificationStatus} ${planningPaused ? "planning-paused" : ""}`}
                  aria-label="Independent verification across levels L1, L2 and L3"
                >
                  <header className="independent-verification-heading">
                    <strong>Verifying the submitted work</strong>
                    <span>Each level must pass before the final verdict</span>
                    <div className={independentStyles.overview} aria-hidden="true">
                      {bootsIndependentVerificationLevels.map((level, index) => {
                        const done = independentVerificationStatus === "complete" || index < independentVerificationLevelIndex;
                        const progress = done ? 100 : index === independentVerificationLevelIndex ? (independentVerificationCheckIndex + 1) / level.checks.length * 100 : 0;
                        return <span key={level.code}><i className={done ? independentStyles.done : undefined} style={{ width: `${progress}%` }} /></span>;
                      })}
                    </div>
                  </header>

                  <ol className="independent-verification-levels">
                    {bootsIndependentVerificationLevels.map((level, levelIndex) => {
                      const levelComplete = independentVerificationStatus === "complete"
                        || levelIndex < independentVerificationLevelIndex;
                      const levelActive = independentVerificationStatus === "running"
                        && levelIndex === independentVerificationLevelIndex;
                      const activeCheck = levelActive
                        ? level.checks[independentVerificationCheckIndex]
                        : undefined;
                      const isL3 = level.code === "L3";
                      const internalComplete = levelComplete
                        || (levelActive && independentVerificationCheckIndex >= 2);
                      const externalComplete = levelComplete
                        || (levelActive && independentVerificationCheckIndex >= 4);

                      return (
                        <li
                          className={levelComplete ? "is-complete" : levelActive ? "is-active" : "is-pending"}
                          key={level.code}
                        >
                          <span className="independent-verification-level-code">{level.code}</span>
                          <div className="independent-verification-level-copy">
                            <strong>{level.title}</strong>
                            <span>{level.summary}</span>
                            {isL3 ? (
                              <div className="independent-verification-branches" aria-label="L3 validator branches">
                                <span className={internalComplete ? "is-complete" : activeCheck?.branch === "Internal" ? "is-active" : ""}>
                                  Internal
                                </span>
                                <span className={externalComplete ? "is-complete" : activeCheck?.branch === "External" ? "is-active" : ""}>
                                  External
                                </span>
                              </div>
                            ) : null}
                          </div>

                          <div className="independent-verification-level-status" aria-live={levelActive ? "polite" : "off"}>
                            {levelComplete ? (
                              <div className="independent-verification-passed">
                                <JellyStatusMark passed />
                                <strong>Verified</strong>
                              </div>
                            ) : levelActive && activeCheck ? (
                              <div
                                className="independent-verification-checking"
                                key={`${level.code}-${independentVerificationCheckIndex}`}
                              >
                                <i className="independent-verification-scan-mark" aria-hidden="true" />
                                <div>
                                  <small>{activeCheck.branch}</small>
                                  <strong>{activeCheck.label}</strong>
                                </div>
                              </div>
                            ) : (
                              <span className="independent-verification-waiting">Waiting</span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>

                  <footer className="independent-verification-result" aria-live="polite">
                    {independentVerificationStatus === "complete" ? (
                      <>
                        <JellyStatusMark passed />
                        <div>
                          <strong>All verification levels passed</strong>
                          <span>The submission is ready for the next decision.</span>
                        </div>
                      </>
                    ) : (
                      <div>
                        <strong>Verification in progress</strong>
                        <span>Running level {Math.min(independentVerificationLevelIndex + 1, bootsIndependentVerificationLevels.length)} of {bootsIndependentVerificationLevels.length}</span>
                      </div>
                    )}
                  </footer>
                </section>
              ) : null}
              {!isAllo && workspaceStageIndex === 13 ? (
                <TrustDecisionScene key={workflowStageRun} status={trustDecisionStatus} checkedCount={trustDecisionCheckCount} paused={planningPaused} onPresentationComplete={finishTrustPresentation} />
              ) : null}
              {!isAllo && workspaceStageIndex === 14 ? (
                <section
                  className={`manager-summary-analysis manager-summary-${managerSummaryStatus} ${planningPaused ? "planning-paused" : ""}`}
                  aria-label="Manager prepares the final user-facing summary"
                >
                  <header className="manager-summary-heading">
                    <strong>Preparing the manager summary</strong>
                  </header>
                  <div className="manager-summary-body">
                    <div className="manager-summary-character" aria-hidden="true">
                      <Image src="/cute-workflow-robot-green-bright.png" alt="" width={1199} height={1312} />
                      <span />
                    </div>
                    <div className="manager-summary-copy">
                    <div className="manager-summary-status-line">
                      <span>
                        {managerSummaryStatus === "complete"
                          ? "Ready to send"
                          : managerSummaryStepCount === 0
                            ? "Collecting approved work"
                            : managerSummaryStepCount === 1
                              ? "Writing completed work"
                              : managerSummaryStepCount === 2
                                ? "Checking recipient checklist"
                                : managerSummaryStepCount === 3
                                  ? "Adding evidence"
                                  : "Finalizing limitations"}
                      </span>
                    </div>
                    <ol>
                      {bootsManagerSummarySteps.map((step, index) => (
                        <li className={index < managerSummaryStepCount ? "is-complete" : index === managerSummaryStepCount ? "is-active" : ""} key={step}>
                          <span aria-hidden="true"><JellyStatusMark passed /></span>
                          <p>{step}</p>
                        </li>
                      ))}
                    </ol>
                    </div>
                  </div>
                </section>
              ) : null}
              {!isAllo && workspaceStageIndex === 15 ? (
                <EscrowReleaseScene
                  key={`escrow-release-${workflowStageRun}`}
                  phaseIndex={settlementStepCount}
                  complete={settlementStatus === "complete"}
                  paused={planningPaused}
                  commitment={bootsJobCommitmentHash}
                />
              ) : null}
              {!isAllo && workspaceStageIndex === 16 ? (
                <FinalRecordScene
                  key={`final-record-${workflowStageRun}`}
                  phaseIndex={finalRecordStepCount}
                  complete={finalRecordStatus === "complete"}
                  paused={planningPaused}
                />
              ) : null}
              {!isAllo && workspaceStageIndex === 17 ? (
                <ReputationScene
                  key={`reputation-${workflowStageRun}`}
                  elapsed={reputationElapsed}
                  complete={reputationStatus === "complete"}
                />
              ) : null}
            </aside>
          ) : null}
        </section>
      ) : null}

      <button
        className="menu-backdrop"
        type="button"
        aria-label="Close task menu"
        tabIndex={menuOpen ? 0 : -1}
        onClick={() => setMenuOpen(false)}
      />

      <aside className="task-drawer" id="task-menu" aria-hidden={!menuOpen}>
        <div className="drawer-heading">
          <span>Tasks</span>
          <small>02 open requests</small>
        </div>
        <nav className="prototype-task-list" aria-label="Tasks">
          {prototypeTasks.map((task) => (
            <button type="button" key={task.number} onClick={() => openTask(task)}>
              <span className="prototype-task-number">{task.number}</span>
              <span className="prototype-task-copy">
                <strong>{task.company}</strong>
                <small>{task.category}</small>
              </span>
              <span className="prototype-task-arrow" aria-hidden="true">↗</span>
            </button>
          ))}
        </nav>
      </aside>
    </main>
    </>
  );
}

function OperationsDashboard() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [form, setForm] = useState<CreateTaskInput>(initialInput);
  const [composerOpen, setComposerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [marketplace, setMarketplace] = useState<AgentMarketplace | null>(null);
  const [treasury, setTreasury] = useState<DemoTreasurySnapshot | null>(null);
  const [oversight, setOversight] = useState<OversightSnapshot | null>(null);

  const loadTasks = useCallback(async () => {
    const response = await fetch(`${API_URL}/tasks`, { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load tasks");
    const next = (await response.json()) as Task[];
    setTasks(next);
    setSelectedId((current) => current && next.some((task) => task.id === current) ? current : next[0]?.id ?? null);
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    const response = await fetch(`${API_URL}/tasks/${id}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load task details");
    setDetail((await response.json()) as TaskDetail);
  }, []);

  const loadSupportingData = useCallback(async () => {
    const responses = await Promise.all([
      fetch(`${API_URL}/health`, { cache: "no-store" }),
      fetch(`${API_URL}/registry/agents`, { cache: "no-store" }),
      fetch(`${API_URL}/demo/treasury`, { cache: "no-store" }),
      fetch(`${API_URL}/oversight/escalations`, { cache: "no-store" }),
    ]);
    if (!responses.every((response) => response.ok)) throw new Error("Could not load system state");
    const [nextHealth, nextMarketplace, nextTreasury, nextOversight] = await Promise.all([
      responses[0]!.json() as Promise<SystemHealth>,
      responses[1]!.json() as Promise<AgentMarketplace>,
      responses[2]!.json() as Promise<DemoTreasurySnapshot>,
      responses[3]!.json() as Promise<OversightSnapshot>,
    ]);
    setHealth(nextHealth); setMarketplace(nextMarketplace); setTreasury(nextTreasury); setOversight(nextOversight);
  }, []);

  useEffect(() => {
    void Promise.all([loadTasks(), loadSupportingData()]).catch((reason) => setError(String(reason)));
  }, [loadSupportingData, loadTasks]);

  useEffect(() => {
    if (!selectedId) { setDetail(null); return; }
    void loadDetail(selectedId).catch((reason) => setError(String(reason)));
    const timer = window.setInterval(() => {
      void Promise.all([loadTasks(), loadDetail(selectedId), loadSupportingData()]).catch((reason) => setError(String(reason)));
    }, 1500);
    return () => window.clearInterval(timer);
  }, [loadDetail, loadSupportingData, loadTasks, selectedId]);

  async function createAndRun(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(null);
    try {
      const createResponse = await fetch(`${API_URL}/tasks`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
      const created = (await createResponse.json()) as Task & { error?: string };
      if (!createResponse.ok) throw new Error(created.error ?? "Task creation failed");
      setSelectedId(created.id); setComposerOpen(false);
      const runResponse = await fetch(`${API_URL}/tasks/${created.id}/run`, { method: "POST" });
      if (!runResponse.ok) {
        const body = (await runResponse.json()) as { error?: string };
        throw new Error(body.error ?? "Workflow start failed");
      }
      await Promise.all([loadTasks(), loadDetail(created.id)]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function mutateEscrow(escrowId: string, action: "refund" | "timeout-refund" | "dispute" | "resolve", body?: Record<string, string>) {
    setError(null);
    const response = await fetch(`${API_URL}/demo/escrows/${escrowId}/${action}`, {
      method: "POST", headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined,
    });
    const result = (await response.json()) as DemoTreasurySnapshot & { error?: string };
    if (!response.ok) throw new Error(result.error ?? "Escrow action failed");
    setTreasury(result); if (selectedId) await loadDetail(selectedId);
  }

  async function mutateOversight(path: string, body?: Record<string, string>) {
    const response = await fetch(`${API_URL}${path}`, { method: "POST", headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const result = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(result.error ?? "Oversight action failed");
    await loadSupportingData();
  }

  async function resolveEscalation(id: string, action: HumanResolutionAction) {
    const notes: Record<HumanResolutionAction, string> = {
      keep_hold: "Human operator requires funds to remain held.", refund: "Human operator returned eligible escrow funds.",
      reviewed: "Human operator reviewed the available evidence.", close: "Human operator safely closed the incident.",
    };
    await mutateOversight(`/oversight/escalations/${id}/resolve`, { action, note: notes[action] });
  }

  async function toggleEmergencyStop() {
    const active = oversight?.state.emergencyStop ?? false;
    if (!active && !window.confirm("Stop new automation and halt active workflows at their next safe checkpoint?")) return;
    await mutateOversight(active ? "/oversight/emergency-stop/clear" : "/oversight/emergency-stop", {
      reason: active ? "Human operator cleared the emergency stop." : "Human operator activated the emergency stop.",
    });
  }

  const taskEscrows = useMemo(() => detail && treasury ? treasury.escrows.filter((escrow) => escrow.taskId === detail.id) : [], [detail, treasury]);
  const account = treasury?.accounts.find((item) => item.currency === (detail?.currency ?? "TEST_USDC"));
  const unresolvedIncidents = oversight?.escalations.filter((item) => item.status !== "resolved") ?? [];

  return (
    <main className="app-page">
      <header className="app-header">
        <div className="brand"><span className="brand-symbol" aria-hidden="true">P</span><div><strong>PandaMesh</strong><small>Trusted agent work & payment</small></div></div>
        <div className="header-center"><span className="mode-pill"><i /> Simulation</span><span>No wallet · no gas · no real funds</span></div>
        <div className="header-actions"><a href="/PandaMesh-full-system-guide-ru.pdf" target="_blank">System guide</a><button className="primary-button compact" type="button" onClick={() => setComposerOpen((value) => !value)}>{composerOpen ? "Close" : "New task"}</button></div>
      </header>

      {error ? <div className="alert" role="alert">{error}</div> : null}

      <div className="page-grid">
        <aside className="run-sidebar">
          <div className="sidebar-heading"><span>Runs</span><b>{tasks.length}</b></div>
          <div className="run-list">
            {tasks.length ? tasks.map((task) => (
              <button className={`run-item ${task.id === selectedId ? "selected" : ""}`} key={task.id} type="button" onClick={() => { setSelectedId(task.id); setComposerOpen(false); }}>
                <span className={`run-state state-${task.status.toLowerCase()}`} /><span><strong>{shortText(task.objective, 44)}</strong><small>{task.budget} {task.currency}</small></span><em>{humanStatus(task.status)}</em>
              </button>
            )) : <p className="quiet-copy">Your first run will appear here.</p>}
          </div>
          <div className="sidebar-foot"><span><small>Available</small><strong>{account?.availableBalance.toLocaleString() ?? "-"}</strong></span><span><small>Human review</small><strong>{unresolvedIncidents.length}</strong></span></div>
        </aside>

        <section className="content-column">
          {composerOpen || !detail ? <TaskComposer form={form} setForm={setForm} busy={busy} onSubmit={createAndRun} /> : null}
          {detail ? (
            <>
              <TaskHeader task={detail} health={health} />
              <Journey task={detail} />
              <section className="overview-grid" aria-label="Task overview"><WorkOverview task={detail} /><TrustOverview task={detail} /><FundsOverview task={detail} account={account} escrows={taskEscrows} /></section>
              <ProtocolOverview task={detail} escrows={taskEscrows} />
              {detail.synthesis ? <SummaryOverview task={detail} /> : null}
              <section className="details-stack" aria-label="Detailed task information">
                <Disclosure title="Plan & deliverables" meta={`${detail.subtasks.length} assignments`}><PlanAndDeliverables task={detail} /></Disclosure>
                <Disclosure title="Verification & risk" meta={`${validatorCount(detail)} sealed verdicts`}><VerificationDetails task={detail} /></Disclosure>
                <Disclosure title="Crypto commitments & treasury" meta={taskEscrows.length ? `${taskEscrows.length} escrows` : "No external payment"}>
                  {treasury ? <CryptoDetails snapshot={treasury} task={detail} escrows={taskEscrows} onRefund={(id) => void mutateEscrow(id, "refund").catch(showError(setError))} onTimeout={(id) => void mutateEscrow(id, "timeout-refund").catch(showError(setError))} onDispute={(id) => void mutateEscrow(id, "dispute", { reason: "Independent validators disagree with the payment decision." }).catch(showError(setError))} onResolve={(id, outcome) => void mutateEscrow(id, "resolve", { outcome, reason: `Human resolver selected ${outcome}.` }).catch(showError(setError))} /> : <p className="quiet-copy">Treasury is loading.</p>}
                </Disclosure>
                <Disclosure title="Agent marketplace" meta={`${marketplace?.agents.filter((agent) => agent.source !== "internal").length ?? 0} specialists`}>{marketplace ? <MarketplaceDetails marketplace={marketplace} task={detail} /> : <p className="quiet-copy">Marketplace is loading.</p>}</Disclosure>
                <Disclosure title="Audit & human oversight" meta={`${detail.events.length} events · ${unresolvedIncidents.length} open cases`}>
                  <AuditDetails task={detail} oversight={oversight} onEmergencyStop={() => void toggleEmergencyStop().catch(showError(setError))} onAcknowledge={(id) => void mutateOversight(`/oversight/escalations/${id}/acknowledge`).catch(showError(setError))} onResolve={(id, action) => void resolveEscalation(id, action).catch(showError(setError))} />
                </Disclosure>
              </section>
            </>
          ) : <section className="empty-state"><span className="empty-mark" aria-hidden="true">01</span><h1>Start with one clear objective.</h1><p>The Manager will plan the work, hire only the specialists it needs, verify every result and settle payment through simulated escrow.</p></section>}
        </section>
      </div>
    </main>
  );
}

function TaskComposer({ form, setForm, busy, onSubmit }: { form: CreateTaskInput; setForm: (value: CreateTaskInput) => void; busy: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return (
    <section className="composer-card">
      <div className="composer-intro"><span className="kicker">NEW TASK</span><h1>What should the agent network accomplish?</h1><p>Describe the outcome. Planning is the only stage that may use a paid model; execution, verification and settlement remain local.</p></div>
      <form className="composer-form" onSubmit={onSubmit}>
        <label className="wide-field">Objective<textarea rows={4} value={form.objective} onChange={(event) => setForm({ ...form, objective: event.target.value })} /></label>
        <label className="wide-field">Expected result<textarea rows={2} value={form.expectedResult ?? ""} onChange={(event) => setForm({ ...form, expectedResult: event.target.value || undefined })} /></label>
        <label>Budget<input type="number" min="1" max="1000" value={form.budget} onChange={(event) => setForm({ ...form, budget: Number(event.target.value) })} /></label>
        <label>Stablecoin<select value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value as CreateTaskInput["currency"] })}><option>TEST_USDC</option><option>TEST_EURC</option></select></label>
        <label>Risk<select value={form.riskProfile} onChange={(event) => setForm({ ...form, riskProfile: event.target.value as CreateTaskInput["riskProfile"] })}><option value="conservative">Conservative</option><option value="balanced">Balanced</option><option value="aggressive">Aggressive</option></select></label>
        <label>Network<select value={form.network ?? ""} onChange={(event) => setForm({ ...form, network: event.target.value ? event.target.value as NonNullable<CreateTaskInput["network"]> : undefined })}><option value="">Not applicable</option><option value="ethereum">Ethereum</option><option value="base">Base</option></select></label>
        {form.network ? <label className="wide-field">Contract address<input placeholder="0x…" spellCheck={false} value={form.contractAddress ?? ""} onChange={(event) => setForm({ ...form, contractAddress: event.target.value || undefined })} /></label> : null}
        <label className="wide-field">Constraints<input value={(form.constraints ?? []).join(", ")} onChange={(event) => setForm({ ...form, constraints: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })} /></label>
        <button className="primary-button launch-button" disabled={busy} type="submit">{busy ? "Starting…" : "Plan and run task"}<span aria-hidden="true">→</span></button>
      </form>
    </section>
  );
}

function TaskHeader({ task, health }: { task: TaskDetail; health: SystemHealth | null }) {
  return <section className="task-hero"><div><span className="kicker">ACTIVE WORKFLOW · {task.id.slice(0, 8)}</span><h1>{task.objective}</h1><p>{task.expectedResult ?? "The Manager will return a grounded result from verified work."}</p></div><div className="hero-status"><span className={`status-badge state-${task.status.toLowerCase()}`}>{humanStatus(task.status)}</span><small>{health?.manager.activeMode === "live" ? "Live Manager plan" : "Deterministic Manager plan"}</small></div></section>;
}

function Journey({ task }: { task: TaskDetail }) {
  return <nav className="journey" aria-label="Workflow progress">{statusOrder.map((status, index) => { const reached = isReached(task.status, status); const current = task.status === status; return <div className={`${reached ? "reached" : ""} ${current ? "current" : ""}`} key={status}><span>{reached && !current ? "✓" : index + 1}</span><small>{journeyLabels[status]}</small></div>; })}</nav>;
}

function WorkOverview({ task }: { task: TaskDetail }) {
  return <article className="overview-card work-card"><CardHeading number="01" label="Work plan" meta={`${task.subtasks.length} assignments`} />{task.subtasks.length ? <div className="assignment-list">{task.subtasks.map((subtask) => <div className="assignment-row" key={subtask.id}><span className={`agent-avatar ${subtask.agentSource === "internal" ? "internal" : "external"}`}>{initials(subtask.agentName ?? subtask.capability)}</span><span><strong>{subtask.agentName ?? "Finding specialist"}</strong><small>{subtask.title}</small></span><em>{subtask.agentSource === "internal" ? "Free" : `${subtask.agreedPrice ?? subtask.maxBudget}`}</em></div>)}</div> : <div className="card-empty"><span>-</span><p>The workflow stopped before assignments were created.</p></div>}</article>;
}

function TrustOverview({ task }: { task: TaskDetail }) {
  const decisions = task.subtasks.map((subtask) => subtask.trustDecision).filter(Boolean);
  const approved = decisions.filter((decision) => decision?.approved).length;
  const held = decisions.filter((decision) => decision && !decision.approved).length;
  const scores = decisions.map((decision) => decision!.score);
  const average = scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length * 100) : null;
  const state = held ? "hold" : decisions.length === task.subtasks.length && decisions.length ? "release" : "pending";
  return <article className="overview-card trust-card"><CardHeading number="02" label="Trust decision" meta={`${validatorCount(task)} verdicts`} /><div className={`decision-orb decision-${state}`}><strong>{average ?? "-"}</strong><span>{average === null ? "waiting" : "score"}</span></div><div className="decision-copy"><strong>{state === "release" ? "Approved for payment" : state === "hold" ? "Payment held" : "Verification in progress"}</strong><p>{approved} approved · {held} held · critical checks cannot be overridden</p></div></article>;
}

function FundsOverview({ task, account, escrows }: { task: TaskDetail; account?: DemoTreasurySnapshot["accounts"][number]; escrows: DemoEscrow[] }) {
  const taskLocked = escrows.filter((escrow) => ["Locked", "Submitted", "Held", "Disputed"].includes(escrow.state)).reduce((sum, escrow) => sum + escrow.amount, 0);
  const taskPaid = escrows.filter((escrow) => escrow.state === "Released").reduce((sum, escrow) => sum + escrow.amount, 0);
  return <article className="overview-card funds-card"><CardHeading number="03" label="Escrow" meta="Simulated funds" /><div className="funds-total"><strong>{taskPaid || taskLocked || 0}</strong><span>{task.currency}</span></div><div className="funds-split"><span><small>Task locked</small><b>{taskLocked}</b></span><span><small>Task paid</small><b>{taskPaid}</b></span><span><small>Treasury available</small><b>{account?.availableBalance.toLocaleString() ?? "-"}</b></span></div>{!escrows.length ? <p className="card-note">Internal work needs no escrow payment.</p> : null}</article>;
}

function ProtocolOverview({ task, escrows }: { task: TaskDetail; escrows: DemoEscrow[] }) {
  const hasExternal = task.subtasks.some((subtask) => subtask.agentSource && subtask.agentSource !== "internal");
  const internalOnly = task.subtasks.length > 0 && task.subtasks.every((subtask) => subtask.agentSource === "internal");
  const inactiveLabel = internalOnly ? "Not needed" : "Not started";
  const steps = [
    { number: "01", title: "Start", note: "Create · validate · fund · assign", done: escrows.length > 0, root: escrows[0]?.jobCommitment },
    { number: "02", title: "Submit", note: "Commit result & work attempts", done: escrows.length > 0 && escrows.every((escrow) => Boolean(escrow.submissionRoot)), root: escrows[0]?.submissionRoot },
    { number: "03", title: "Finalize", note: "Bind verdict · release or hold", done: escrows.length > 0 && escrows.every((escrow) => Boolean(escrow.finalizationRoot)), root: escrows[0]?.finalizationRoot },
  ];
  return <section className="protocol-card"><div className="protocol-heading"><div><span className="kicker">CHEAP PROTOCOL V2</span><h2>Three compact actions per external job</h2></div><span>Simulated · 0 gas</span></div><div className="protocol-path">{steps.map((step, index) => <article className={`${step.done ? "done" : ""} ${internalOnly ? "not-needed" : ""}`} key={step.title}><div><span>{!hasExternal ? "-" : step.done ? "✓" : step.number}</span><small>{!hasExternal ? inactiveLabel : step.done ? "Committed" : "Awaiting"}</small></div><strong>{step.title}</strong><p>{step.note}</p><code>{step.root ? shortHash(step.root) : "No commitment yet"}</code>{index < steps.length - 1 ? <i aria-hidden="true">→</i> : null}</article>)}</div></section>;
}

function SummaryOverview({ task }: { task: TaskDetail }) {
  const summary = task.synthesis!;
  return <section className="summary-card"><div className="summary-heading"><div><span className="kicker">MANAGER · FINAL RESULT</span><h2>{summary.content.title}</h2></div><span>{humanStatus(summary.status)}</span></div><p className="summary-lead">{summary.content.executiveSummary}</p>{summary.content.keyFindings.length ? <div className="finding-row">{summary.content.keyFindings.slice(0, 3).map((item) => <span key={item.finding}><i />{item.finding}</span>)}</div> : null}<small>Built only from {summary.approvedSources.length} approved deliverables · {shortHash(summary.contentHash)}</small></section>;
}

function Disclosure({ title, meta, children }: { title: string; meta: string; children: React.ReactNode }) {
  return <details className="disclosure"><summary><span>{title}</span><small>{meta}</small><i aria-hidden="true">＋</i></summary><div className="disclosure-body">{children}</div></details>;
}

function PlanAndDeliverables({ task }: { task: TaskDetail }) {
  return <div className="detail-list">{task.subtasks.map((subtask) => <article className="detail-assignment" key={subtask.id}><div className="detail-title"><div><span>{subtask.capability}</span><h3>{subtask.title}</h3></div><em>{subtask.status}</em></div><p>{subtask.objective}</p><div className="detail-columns"><div><strong>Required outputs</strong>{subtask.requiredOutputs.map((item) => <span key={item}>✓ {item}</span>)}</div><div><strong>Acceptance</strong>{subtask.acceptanceCriteria.map((item) => <span key={item}>· {item}</span>)}</div></div><div className="hash-line"><span>Frozen verification plan</span><code>{subtask.verificationPlan?.planHash ?? "Awaiting plan"}</code></div>{subtask.result ? <div className="deliverable-preview"><strong>Deliverable</strong><p>{resultSummary(subtask)}</p><code>{subtask.deliverableHash ?? "No hash"}</code></div> : null}</article>)}</div>;
}

function VerificationDetails({ task }: { task: TaskDetail }) {
  return <div className="verification-detail-list">{task.subtasks.map((subtask) => <article className="verification-detail" key={subtask.id}><div className="detail-title"><div><span>{subtask.capability}</span><h3>{subtask.title}</h3></div><em className={subtask.trustDecision?.approved ? "pass" : ""}>{subtask.trustDecision ? subtask.trustDecision.paymentRecommendation : "Waiting"}</em></div><div className="check-table">{(subtask.verificationPlan?.checks ?? []).map((check) => { const verdict = subtask.validatorVerdicts.find((item) => item.checkId === check.checkId); return <div key={check.checkId}><span className={`check-dot check-${verdict?.status ?? "pending"}`} /><span><strong>{check.description}</strong><small>L{check.level} · {check.branch} · {check.critical ? "critical" : "standard"}</small></span><em>{verdict ? humanStatus(verdict.status) : "Pending"}</em><b>{verdict ? `${Math.round(verdict.confidence * 100)}%` : "-"}</b></div>; })}</div>{subtask.trustDecision ? <p className="trust-explanation">{subtask.trustDecision.summary}</p> : null}{subtask.riskDecision ? <div className={`risk-line risk-${subtask.riskDecision.action}`}><strong>Risk Policy · {subtask.riskDecision.action}</strong><span>{subtask.riskDecision.summary}</span><b>{subtask.riskDecision.riskScore}/100</b></div> : null}</article>)}</div>;
}

function CryptoDetails({ snapshot, task, escrows, onRefund, onTimeout, onDispute, onResolve }: { snapshot: DemoTreasurySnapshot; task: TaskDetail; escrows: DemoEscrow[]; onRefund: (id: string) => void; onTimeout: (id: string) => void; onDispute: (id: string) => void; onResolve: (id: string, outcome: "release" | "refund") => void }) {
  const ids = new Set(escrows.map((escrow) => escrow.id)); const ledger = snapshot.ledger.filter((entry) => ids.has(entry.escrowId));
  return <div className="crypto-details"><p className="simulation-note"><strong>Simulation is explicit.</strong> Hashes and signatures are real; wallets, blocks, balances and transactions are local test data.</p>{escrows.length ? <div className="escrow-detail-list">{escrows.map((escrow) => <article className="escrow-detail" key={escrow.id}><div className="detail-title"><div><span>{escrow.amount} {escrow.currency}</span><h3>{escrow.agentName}</h3></div><em className={`escrow-${escrow.state.toLowerCase()}`}>{escrow.state}</em></div><div className="commitment-grid"><HashCell label="Job commitment" value={escrow.jobCommitment} /><HashCell label="Submission root" value={escrow.submissionRoot} /><HashCell label="Attempts Merkle root" value={escrow.attemptsRoot} /><HashCell label="Verdict root" value={escrow.verdictRoot} /><HashCell label="Manager summary" value={escrow.managerSummaryHash} /><HashCell label="Finalization root" value={escrow.finalizationRoot} /></div><div className="signature-line"><span>Agent signature <b>{escrow.agentSignerAddress ? shortAddress(escrow.agentSignerAddress) : "awaiting"}</b></span><span>Trust signature <b>{escrow.trustSignerAddress ? shortAddress(escrow.trustSignerAddress) : "awaiting"}</b></span><span>Attempts <b>{escrow.attemptCount}</b></span></div><div className="escrow-actions">{escrow.state === "Held" ? <><button type="button" onClick={() => onRefund(escrow.id)}>Refund</button><button type="button" onClick={() => onDispute(escrow.id)}>Open dispute</button></> : null}{escrow.state === "Disputed" ? <><button type="button" onClick={() => onResolve(escrow.id, "refund")}>Resolve: refund</button><button className="release" type="button" onClick={() => onResolve(escrow.id, "release")}>Resolve: release</button></> : null}{escrow.state === "Locked" && Date.parse(escrow.deadline) < Date.now() ? <button type="button" onClick={() => onTimeout(escrow.id)}>Timeout refund</button> : null}</div></article>)}</div> : <p className="quiet-copy">{task.subtasks.every((subtask) => subtask.agentSource === "internal") ? "All work is internal, so no escrow is needed." : "Escrow will appear when the external assignment starts."}</p>}{ledger.length ? <div className="ledger-table"><div><strong>Action</strong><strong>Commitment</strong><strong>Receipt</strong><strong>Block</strong></div>{ledger.map((entry) => <div key={entry.id}><span>{entry.action}</span><code>{shortHash(entry.commitmentHash ?? entry.transactionHash)}</code><code>{shortHash(entry.transactionHash)}</code><span>{entry.blockNumber}</span></div>)}</div> : null}</div>;
}

function MarketplaceDetails({ marketplace, task }: { marketplace: AgentMarketplace; task: TaskDetail }) {
  const hiredIds = new Set(task.subtasks.map((subtask) => subtask.agentId).filter(Boolean)); const external = marketplace.agents.filter((agent) => agent.source !== "internal");
  const visible = [...external].sort((left, right) => Number(hiredIds.has(right.id)) - Number(hiredIds.has(left.id))).slice(0, 12);
  return <div><p className="section-intro">The Manager matches capability, price, reputation and verification coverage. The contract later rechecks settlement-critical identity fields.</p><div className="market-grid">{visible.map((agent) => <article className={hiredIds.has(agent.id) ? "hired" : ""} key={agent.id}><div><span>{initials(agent.name)}</span><strong>{agent.name}</strong><em>{hiredIds.has(agent.id) ? "Hired" : `${agent.price} TEST`}</em></div><p>{agent.description}</p><small>{agent.capabilities.slice(0, 2).join(" · ")}</small><div className="agent-stats"><span>Reliability <b>{Math.round(agent.reputation * 100)}%</b></span><span>Speed <b>{agent.expectedSeconds}s</b></span><span>Registry <b>{agent.registry ? "Verified" : "Simulated"}</b></span></div></article>)}</div>{external.length > visible.length ? <p className="quiet-copy centered">Showing 12 of {external.length} specialists.</p> : null}</div>;
}

function AuditDetails({ task, oversight, onEmergencyStop, onAcknowledge, onResolve }: { task: TaskDetail; oversight: OversightSnapshot | null; onEmergencyStop: () => void; onAcknowledge: (id: string) => void; onResolve: (id: string, action: HumanResolutionAction) => void }) {
  const incidents = oversight?.escalations.filter((item) => item.status !== "resolved" && (!item.taskId || item.taskId === task.id)) ?? [];
  return <div className="audit-layout"><section><div className="subsection-heading"><h3>Audit trail</h3><span>{task.events.length} events</span></div><div className="audit-list">{task.events.slice().reverse().map((event) => <div key={event.id}><i /><span><strong>{humanStatus(event.eventType)}</strong><p>{event.message}</p></span><time>{new Date(event.createdAt).toLocaleTimeString()}</time></div>)}</div></section><section><div className="subsection-heading"><h3>Human oversight</h3><button className={oversight?.state.emergencyStop ? "active" : ""} type="button" onClick={onEmergencyStop}>{oversight?.state.emergencyStop ? "Clear emergency stop" : "Emergency stop"}</button></div>{incidents.length ? <div className="incident-list">{incidents.map((incident) => <article key={incident.id}><div><span>{incident.severity}</span><strong>{incident.title}</strong></div><p>{incident.summary}</p><div>{incident.status === "open" ? <button type="button" onClick={() => onAcknowledge(incident.id)}>Acknowledge</button> : null}{incident.suggestedActions.map((action) => <button type="button" key={action} onClick={() => onResolve(incident.id, action)}>{humanStatus(action)}</button>)}</div></article>)}</div> : <p className="oversight-clear">No unresolved incidents for this task.</p>}</section></div>;
}

function CardHeading({ number, label, meta }: { number: string; label: string; meta: string }) { return <div className="card-heading"><span>{number}</span><strong>{label}</strong><small>{meta}</small></div>; }
function HashCell({ label, value }: { label: string; value: string | null }) { return <span><small>{label}</small><code>{value ?? "Awaiting commitment"}</code></span>; }
function validatorCount(task: TaskDetail): number { return task.subtasks.reduce((sum, subtask) => sum + subtask.validatorVerdicts.length, 0); }

function resultSummary(subtask: Subtask): string {
  if (!subtask.result) return "No deliverable yet.";
  if (typeof subtask.result.summary === "string") return subtask.result.summary;
  const assessment = subtask.result.assessment;
  if (assessment && typeof assessment === "object" && "summary" in assessment && typeof assessment.summary === "string") return assessment.summary;
  const simulation = subtask.result.simulation;
  if (simulation && typeof simulation === "object" && "activity" in simulation && typeof simulation.activity === "string") return simulation.activity;
  return "Structured deliverable stored and content-addressed for verification.";
}

function isReached(current: TaskStatus, candidate: TaskStatus): boolean { return current !== "Failed" && statusOrder.indexOf(current) >= statusOrder.indexOf(candidate); }
function initials(value: string): string { return value.split(/[\s.-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "AI"; }
function shortText(value: string, limit: number): string { return value.length > limit ? `${value.slice(0, limit).trim()}…` : value; }
function shortHash(value: string): string { return value.length > 20 ? `${value.slice(0, 10)}…${value.slice(-6)}` : value; }
function shortAddress(value: string): string { return value.length > 14 ? `${value.slice(0, 7)}…${value.slice(-5)}` : value; }
function humanStatus(value: string): string { return value.replaceAll("_", " ").replaceAll(".", " · ").replace(/\b\w/g, (letter) => letter.toUpperCase()); }
function showError(setError: (value: string | null) => void) { return (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)); }
