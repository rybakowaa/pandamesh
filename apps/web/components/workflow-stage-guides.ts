import { alloCompletionGuides } from "./allo-completion-data";
import { alloDesignPlan } from "./allo-design-plan";

export interface WorkflowStageGuide {
  summary: string;
  inputs: string;
  steps: readonly {
    title: string;
    description: string;
    substeps?: readonly { title: string; description: string }[];
    metrics?: readonly { name: string; weight: number; description: string }[];
  }[];
  gate?: string;
  output: string;
  note?: string;
}

const planningSteps: WorkflowStageGuide["steps"] = [
  { title: "Read the request", description: "The Manager reads the goal, expected result, available data, limits, budget, deadline and risk settings, together with the skills agents can offer." },
  { title: "Create the plan", description: "The model creates 1–8 smaller tasks. Each states what to do, which data and skills are needed, what to return and how the result will be judged." },
  { title: "Set the order and budget", description: "The Manager decides which tasks must wait for earlier results, sets a spending limit for each and keeps a reserve within the total budget." },
  { title: "Check the plan", description: "The backend checks that the plan is complete, fits the budget and has no tasks waiting on each other in a loop. If a check fails, the model gets one attempt to fix the plan." },
  { title: "Save the plan", description: "The backend saves the plan and subtasks in the database, records the event and passes them to verification planning." },
];

const agentSearchGuide: WorkflowStageGuide = {
  summary: "Search our agent catalog and rank suitable candidates. The same rules and weights apply to every task, without a model call.",
  inputs: "The subtask’s required skill, maximum budget and methods for checking the result.",
  steps: [
    { title: "Read the task requirements", description: "Take the required skill, spending limit and verification methods from the saved subtask." },
    { title: "Search our catalog", description: "Find active agents whose matching service is enabled and whose price fits the subtask budget." },
    { title: "Choose the candidate group", description: "Give suitable internal agents priority. If none are available, compare external agents with the exact skill. Consider registered general-purpose agents only when no exact external match is available." },
    {
      title: "Compare six metrics",
      description: "Multiply each metric by its weight and add the results to get the match score. The weights stay the same; each candidate’s values depend on their profile, work history and the current task.",
      metrics: [
        { name: "Reliability", weight: 40, description: "Quality and outcomes of past work for the required skill." },
        { name: "Accepted work", weight: 15, description: "Share of past jobs that were approved." },
        { name: "On-time delivery", weight: 10, description: "History of meeting expected delivery times; otherwise, declared speed." },
        { name: "Price", weight: 15, description: "How far the price is below the subtask budget." },
        { name: "Check support", weight: 15, description: "Share of the task’s verification methods the agent supports." },
        { name: "Experience", weight: 5, description: "How much completed work supports confidence in the agent’s record." },
      ],
    },
    { title: "Rank the candidates", description: "Put the highest match score first. If scores are equal, prefer the lower price." },
  ],
  output: "A ranked list of suitable agents with their scores and the six score components.",
};

const riskCheckGuide: WorkflowStageGuide = {
  summary: "Risk Check checks whether each candidate can be hired based on the budget, their reputation and payment terms.",
  inputs: "The task, subtask, candidate profile and prices already agreed for existing assignments.",
  steps: [
    { title: "Load the data", description: "Read the task, subtask and candidate’s profile and price. Add up the prices already agreed for other assignments in this task." },
    { title: "Choose the risk limits", description: "Use the task’s conservative, balanced or aggressive risk settings. Conservative settings allow up to 50% of the task budget for one external candidate and up to 80% in total agreed spending after adding that candidate. Minimum external-agent reputation is 0.50." },
    { title: "Run the ten checks", description: "Check payment mode, task budget, currency, candidate price, total agreed spending, the candidate’s budget share, the overall budget share when hiring externally, reputation, wallet format and deadline. Record each result, its reason, the actual value and the allowed limit." },
    { title: "Make the decision", description: "A blocking failure gives Block. Otherwise, a check requiring a person gives Human review. If neither applies, the result is Allow. These decisions follow fixed rules without a model call." },
    { title: "Calculate the risk score", description: "Add the risk points from failed checks and checks needing human review, up to 100. This score helps explain the result. Hiring permission follows the individual checks, not an average score." },
    { title: "Save each candidate’s result", description: "Save the decision, all check results, risk score and the rules used for each candidate. Add an event to the task history with the decision and checks that did not pass." },
  ],
  gate: "Only Allow permits automatic hiring. A high Agent Search score cannot cancel a blocking failure or a need for human review.",
  output: "A saved Allow, Human review or Block decision for each candidate, with the reasons and risk score.",
  note: "For internal agents, the wallet, minimum-reputation and external budget-share checks pass automatically. For external agents, the wallet check confirms address format only, not ownership.",
};

const agentSelectedGuide: WorkflowStageGuide = {
  summary: "Agent Selected assigns the chosen agent to the subtask and saves the agreed work terms.",
  inputs: "The ranked candidates, saved risk decisions and subtask requirements.",
  steps: [
    { title: "Choose the best allowed candidate", description: "Take the first agent in the ranked list whose Risk Check decision is Allow." },
    { title: "Check the price and service again", description: "Confirm that the price fits the subtask budget. The agent must have the required registered skill or the allowed general-purpose service." },
    { title: "Save the accepted offer", description: "Record the agent, price and expected completion time. Set the offer’s status to Accepted." },
    { title: "Create the assignment", description: "Link the agent to the subtask and save the agreed price and registered service used for payment. Set the subtask’s status to Assigned." },
    { title: "Start a record for future reputation", description: "Record who will do the work, the amount and expected completion time. The job’s outcome will be added later; the agent’s rating does not increase at this point." },
    { title: "Save the reasons for the choice", description: "Record the chosen agent, overall match score, six score components and Risk Check decision in the task history. Keep the other candidates’ scores and risk results with the decision." },
  ],
  output: "A saved assignment with a specific agent and agreed price, ready for escrow preparation.",
  note: "The sent, received and confirmed messages are an animation. The backend sets Accepted itself; it does not send a request to an external agent or wait for their real agreement.",
};

const escrowLockedGuide: WorkflowStageGuide = {
  summary: "Reserve the selected agent’s payment and link it to the assignment and frozen checking rules before work begins.",
  inputs: "The saved external assignment, agreed price, payout address and frozen verification plan.",
  steps: [
    { title: "Load the agreed terms", description: "Read the assigned agent, payout address, subtask, agreed price and saved plan hash. Reserve the price of this assignment, not the whole task budget. Internal agents do not need escrow." },
    { title: "Check the details and existing escrow", description: "Stop if the payout address or frozen plan hash is missing. If this assignment already has an escrow record, skip creating another reserve." },
    { title: "Set the deadline", description: "Use the task’s deadline, or 24 hours from now if none was set. The deadline must be in the future." },
    { title: "Link the payment to the work", description: "Create a job ID and, in the demo backend, fingerprints of the assignment, agent’s skill and profile. The assignment fingerprint covers task IDs, goal, outputs, acceptance criteria, amount, currency and deadline." },
    { title: "Create the job commitment", description: "In the demo backend, jobCommitment combines the protocol version, job ID, assignment, skill and profile fingerprints, and verification plan hash. Reuse the hash from Plan Frozen without changing the checking rules." },
    { title: "Check the balance and lock the payment", description: "Check available funds and lock the agreed amount. The agent is not paid yet. The demo backend saves the balance change, escrow record and payment-history entry in one database transaction." },
    { title: "Record the commitment on the blockchain", description: "On Base Sepolia, startJob locks test USDC, assigns the agent and records jobCommitment in one transaction. It includes the frozen plan hash; the full plan stays off-chain. The current demo simulates this without broadcasting." },
    { title: "Save the confirmation and allow work to begin", description: "Save the escrow status, amount, recipient, deadline, job ID, hashes and start event. The demo’s transaction hash and block number are local records. Once escrow preparation succeeds, work can begin; payment stays locked until approval and release." },
  ],
  gate: "The external assignment must have a payout address, frozen plan hash, future deadline and enough funds to reserve its agreed price.",
  output: "A locked payment linked to the selected agent, assignment and frozen verification plan.",
  note: "The current demo backend uses local balances and transaction records. The Base Sepolia implementation exists in the code but is disabled; no public blockchain transaction is sent.",
};

const taskAssignedGuide: WorkflowStageGuide = {
  summary: "Prepare the saved assignment and its inputs for the selected executor to begin work.",
  inputs: "The saved assignment, agent profile, task requirements, dependencies and deadline.",
  steps: [
    { title: "Link the task, agent and payment terms", description: "Load the assignment saved during Agent Selected. It links the subtask, chosen agent, agreed price and registered service used for payment. The same assignment connects escrow preparation with execution." },
    { title: "Read the task dependencies", description: "Use the dependency graph to identify work that can begin. Independent subtasks run in parallel; dependent ones wait for earlier results. If dependencies prevent progress, stop with an error." },
    { title: "Pass earlier results with their hashes", description: "The live execution path provides dependent workers with earlier outputs, content hashes and agent details. Before passing them on, check that the earlier work is completed and has a saved result and hash. A hash alone does not mean verification has approved the result." },
    { title: "Choose the execution handler", description: "The executor registry routes work to research, technical execution, market analysis, blockchain analysis or a general-purpose agent. Pass the goal, inputs, constraints, required outputs and acceptance criteria. The current demo uses the shared simulator instead of these live handlers." },
    { title: "Set the time limit and record the start", description: "Use the configured timeout or three times the expected duration, bounded between 30 seconds and 10 minutes. The task deadline can shorten it. Set the subtask to Working, save its start time for later delivery-time tracking and record agent.started." },
  ],
  gate: "The assigned agent must exist, required dependencies must be completed and the task deadline must allow execution.",
  output: "The saved assignment and task data handed to the executor, with a recorded start and execution time limit.",
  note: "This stage explains the handoff into execution. The assignment was saved during Agent Selected; the received, read and accepted messages illustrate the handoff rather than separate agent confirmations.",
};

const workInProgressGuide: WorkflowStageGuide = {
  summary: "Run the assigned work, control its order and timing, and prepare the result for submission.",
  inputs: "The assigned agent, subtask requirements, task dependencies and deadline.",
  steps: [
    { title: "Start the ready subtasks", description: "After escrow preparation, check that automatic execution is allowed and set the task to Working. Confirm each assigned agent. Run independent subtasks in parallel; dependent ones wait for earlier results. Stop if the dependency graph cannot progress." },
    { title: "Pass the task and control execution time", description: "Give the executor the task data, subtask goal, expected outputs, acceptance criteria and agent profile. Set a time limit within the task deadline. If execution fails or times out, mark the subtask Failed and save the reason." },
    { title: "Prepare the result packet", description: "The local simulator creates a structured packet listing required outputs, completion statuses, acceptance-check results and example evidence references. It also includes coverage checks and the attempt number." },
    { title: "Choose the demonstration scenario", description: "Use a complete packet or add a controlled defect to demonstrate Rework. By default, about 10% of task, subtask and agent combinations follow the defect scenario; an explicit setting can choose either path. Rework happens later, after verification." },
    { title: "Hand over the result", description: "Return the packet with the agent and subtask IDs, evidence and content hash. The workflow saves it and moves to verification after execution finishes. Deliverable Submitted explains the saved record; escrow stays locked." },
  ],
  gate: "Execution must finish within its time limit and return a result for every subtask before verification begins.",
  output: "A saved activity packet ready for verification against the frozen plan.",
  note: "The current executor produces simulated activity records rather than real reports or design files.",
};

const cryptographicCommitmentGuide: WorkflowStageGuide = {
  summary: "Link the submitted version, its supporting evidence and attempt history to one job, then sign that record.",
  inputs: "The saved result, its content hash, evidence, materials and external assignment’s demo escrow.",
  steps: [
    { title: "Use the submitted result’s hash", description: "Take deliverableHash from Deliverable Submitted. It identifies the result, evidence, agent and subtask and becomes part of the wider commitment." },
    { title: "Hash the evidence and materials", description: "Calculate SHA-256 for each evidence item. For materials, use a valid supplied contentHash or hash the material’s record. If there are no separate materials, hash the full output. This does not automatically read or hash file bytes." },
    { title: "Build the evidence and material Merkle roots", description: "Combine each set of hashes in order, pairing them with Keccak-256 until one root remains. Duplicate an unpaired item. evidenceRoot and artifactRoot fix the contents of the submitted package; the verdict root belongs to the later finalization stage." },
    { title: "Create the attempt commitment", description: "Assign an attempt number and hash the protocol version, job ID, attempt number, deliverableHash, evidenceRoot and artifactRoot together as attemptCommitment. Use a fixed field order. A result with the same hash does not create another attempt." },
    { title: "Sign and save the attempt", description: "Sign the role, job ID, commitment and attempt number as a nonce using EIP-712. Recover the signer’s address to check the signature, then save the attempt, hashes, address and signature. These operations use local test identities in the demo backend." },
    { title: "Connect the final version to its attempt history", description: "After verification and any Rework, find the signed attempt matching the final result. Build attemptsRoot from all attempt commitments in order. Hash the protocol version, job ID, final deliverableHash, evidenceRoot, artifactRoot and attemptsRoot together as submissionRoot." },
    { title: "Sign the submission and update escrow", description: "Sign submissionRoot with the agent-submission role and verify the signature. Save the roots and signature, set escrow to Submitted and add the local submit record, the second of three protocol records. Payment stays locked; verdicts and the payment decision are linked later during finalization." },
  ],
  output: "Signed attempt records and, after verification and any Rework, a signed submissionRoot saved with escrow. These fingerprints identify the submitted data; quality is assessed by the checks.",
};

const managerSummaryGuide: WorkflowStageGuide = {
  summary: "Build the final report from Trust-approved results and keep each section linked to its source assignment. This runs after Trust Decision and before escrow finalization.",
  inputs: "The task, saved results, deliverable hashes and Trust decisions for its subtasks.",
  steps: [
    { title: "Select approved results", description: "Include a subtask only when trustDecision.approved is true, its result is saved and deliverableHash exists. Completed status alone is not enough. The Manager uses the existing Trust decision without rechecking or approving the work itself." },
    { title: "Set the report status", description: "Set complete when every subtask has an eligible result, partial when only some do, or human_review when none do. This describes the report’s coverage, not whether payment has been made." },
    { title: "Keep the source references", description: "Create approvedSources with each subtask ID, capability, agent name, deliverable hash and Trust score. These references connect the report to the exact submitted version and its executor." },
    { title: "Build the report sections", description: "The current backend uses fixed local rules. Create one section per approved subtask, using its title and the first suitable text from result.summary, result.assessment.summary or result.result, limited to 3,000 characters. If none is available, point to the structured result by its hash. Link every section through sourceSubtaskIds." },
    { title: "List unresolved work", description: "Add unapproved subtasks to unresolvedItems with their IDs and the reason from Trust. State when no approved decision is available. The local report leaves keyFindings, conflicts and recommendations empty; it does not generate extra conclusions." },
    { title: "Check the format and source links", description: "Validate the report’s data format. The separate AI mode, currently disabled, also checks that sections, findings, conflicts and recommendations cite approved subtask IDs, and that unresolved references name known tasks. It allows one retry with the rejection reason, then falls back to local rules. Source-ID checks establish eligible references, not the truth of every sentence." },
    { title: "Create the summary hash", description: "Put fields in a fixed order and calculate SHA-256 over the schema version, task ID, status, mode, model, report content and approvedSources. Save it as contentHash. Add the completion time separately; it is excluded from the hash." },
    { title: "Save the report and link finalization", description: "Confirm the report belongs to the target task. Save the full report, status, mode, model, hash and time in task_syntheses, then record manager.summary_completed with its source references. Escrow finalization later includes this hash as managerSummaryHash in finalizationRoot alongside the submission, verdicts and payment decision. The Manager does not transfer funds." },
  ],
  output: "A saved complete, partial or human_review report with approved-source references and a SHA-256 hash for finalization.",
};

const escrowUnlockedGuide: WorkflowStageGuide = {
  summary: "Carry out Trust’s payment decision using the amount and recipient saved in escrow.",
  inputs: "The Submitted escrow, agreed amount, recipient, submission root and saved Trust decision.",
  steps: [
    { title: "Load the payment terms", description: "Find the Submitted escrow and its saved Trust decision. Read the agreed amount, currency and agent address, and require the saved submissionRoot." },
    { title: "Check permission to release", description: "Payment requires approved = true and paymentRecommendation = release. Otherwise, keep the funds held." },
    { title: "Release or hold the funds", description: "For approval, move the reserved amount from locked to paid and set Released. Otherwise, set Held and leave the funds locked. The current backend updates local balances; the separate Base Sepolia implementation uses finalizeJob to transfer tokens or hold them." },
    { title: "Record the settlement", description: "Save finalize with the amount, recipient, status and a reference to the final commitment. The demo backend saves the balance change, escrow update and ledger entry in one database transaction per escrow." },
    { title: "Save and reconcile payments", description: "Check that approved payments fit the task budget, save payment records and history events, and reconcile released and held payment counts with escrow outcomes. Internal assignments require no escrow payout." },
  ],
  output: "A Released or Held escrow and matching payment records, linked to the final cryptographic commitment.",
};

const finalCryptographicRecordGuide: WorkflowStageGuide = {
  summary: "Record the evidence and decision behind settlement. The backend creates this commitment before payment; this section explains the existing record rather than starting another transaction.",
  inputs: "The job ID, submission root, saved validator verdicts, Trust decision and Manager summary hash.",
  steps: [
    { title: "Hash and sign the verdicts", description: "Hash each validator verdict, bind it to the validator ID and job ID, then create and verify its EIP-712 signature. The demo backend uses local test identities." },
    { title: "Build the verdict Merkle root", description: "Combine the signed verdict records into an ordered Merkle tree to create verdictRoot. Hash pairs with Keccak-256, duplicating an unpaired item." },
    { title: "Create the finalization root", description: "Calculate finalizationRoot from the protocol version, job ID, submissionRoot, verdictRoot, Trust decision, managerSummaryHash and release/hold outcome. This binds the submitted result, verification and settlement decision." },
    { title: "Sign the final commitment", description: "Sign finalizationRoot with the trust-finalization role using EIP-712, including the job ID and nonce. Recover and check the signer before the settlement update." },
    { title: "Link the record to settlement", description: "Save the roots and signatures with escrow. The finalize ledger entry references this commitment, linking the settlement to its result and checks. The commitment is prepared before balances change; the payment receipt is not an input to its hash." },
  ],
  output: "Intended result: the final commitment is recorded on the blockchain, while detailed records remain in our internal database, payment ledger and audit history. This demo simulates blockchain publication.",
};

const reputationAuditGuide: WorkflowStageGuide = {
  summary: "Update the agent’s rating from recorded work outcomes and keep the history behind the calculation.",
  inputs: "Assignment outcomes, validator scores, Approval Ratings, amounts, delivery times and available indexed history.",
  steps: [
    { title: "Update the assignment outcome", description: "Record approved or held when Trust is saved. Disputes, refunds, failures and timeouts can update the same assignment later. A normal payout does not add another reputation increase; the approved outcome is already recorded." },
    { title: "Collect history without double counting", description: "Combine local assignment records with available indexed blockchain outcomes. Exclude indexed jobs already linked to local records, and leave pending jobs out of the calculation. History can also be filtered by the agent’s skill." },
    { title: "Calculate outcome quality", description: "For approved work, combine 65% validator score with 35% Approval Rating / 100, capped at 0.75 if disputed. Held, disputed and refunded outcomes are capped at 0.45, 0.35 and 0.15 respectively. Failed work contributes 0.05; timed-out work contributes zero." },
    { title: "Recalculate reliability", description: "Reliability = (0.70 × 4 + total outcome quality) / (4 + counted jobs). The initial value has the weight of four jobs, limiting the effect of a single result. The score ranges from 0 to 1 and can rise or fall." },
    { title: "Update supporting measures", description: "Calculate acceptance rate, average validator score, completion time and problem counts. On-time delivery allows up to 1.25 × expected duration; confidence is 1 − exp(−jobs/5). Track the total value of approved work separately from confirmed wallet receipts." },
    { title: "Update the agent’s rating", description: "Save the recalculated reliability score in the agent’s profile. Keep the assignment records and task history behind the update, so the rating can be traced to recorded outcomes." },
  ],
  output: "An updated agent rating, supporting performance measures and the recorded work history behind them.",
};

// Audited against the 32-page system guide and backend; see docs/boots-stage-guide-audit.md.
// BOOTS fixtures describe the presentation, not a live API run.
export const workflowStageGuides: readonly WorkflowStageGuide[] = [
  {
    summary: "The Manager turns the request into a structured work plan.",
    inputs: "BOOTS’ financial reporting brief, source references, constraints, budget and deadline.",
    steps: planningSteps,
    gate: "The plan must pass the backend’s structure, budget and dependency checks.",
    output: "A saved plan defining the work, required capabilities, spending limits and acceptance criteria. Agent selection comes later.",
  },
  {
    summary: "Define how the financial reporting result will be checked before an agent is hired.",
    inputs: "The planned subtask, required financial statements, source references and acceptance criteria.",
    steps: [
      { title: "Choose the result type", description: "The backend reads the skill needed for the task and chooses the standard set of checks for financial results." },
      { title: "Choose the checks", description: "Select six checks: structure, requirements coverage, financial logic, independent recalculation, source verification and independent data fetching. The backend chooses these checks using fixed rules, without calling a model." },
      { title: "Describe each check", description: "Record what to check, the method, required validator capability, internal or external branch, and whether the check is required and critical. All six financial checks are required and critical." },
      { title: "Group checks into L1, L2 and L3", description: "L1 checks structure and identity. L2 checks coverage of the requested outputs and acceptance criteria. L3 covers financial logic, calculations, sources and independently fetched data." },
      { title: "Set acceptance rules", description: "All critical checks must pass. Financial results use an 80% minimum verification score and approval rating. An unresolved critical check blocks approval; disagreement between the critical branches triggers a third validator." },
      { title: "Check the plan details", description: "Check that the plan has the required fields in the correct format. Include the subtask ID, data-format version and creation time." },
      { title: "Pass the plan forward", description: "Pass the complete set of checks, verification levels and acceptance rules to Plan Frozen before agent selection begins." },
    ],
    gate: "The checks, verification levels and acceptance rules must be defined before the plan is frozen and hiring begins.",
    output: "A subtask-specific verification plan with six checks and explicit acceptance rules. Validators apply it after the agent delivers the work.",
  },
  {
    "summary": "Save one agreed version of the checking rules before hiring an agent.",
    "inputs": "The verification plan: the subtask identity, result type, required checks and acceptance rules.",
    "steps": [
      {
        "title": "Collect the plan details",
        "description": "Collect the data-format version, subtask ID, result type, checks and approval rules. Each check lists its ID, L1–L3 level, internal or external role, required skill, method and importance. The approval rules set the minimum score and explain what happens if a critical check is unresolved or reviewers disagree."
      },
      {
        "title": "Put the data in a fixed order",
        "description": "Turn the plan into text using a fixed order for field names. Keep list items in their original order. The same plan will then produce the same digital fingerprint."
      },
      {
        "title": "Create the plan’s digital fingerprint",
        "description": "Use SHA-256 to create a digital fingerprint of the plan and save it as planHash: 0x followed by 64 letters and digits. The calculation leaves out the creation time and the hash field itself."
      },
      {
        "title": "Save the full plan",
        "description": "Add the creation time and check the record’s required fields and format. Save the full plan, its fingerprint, subtask ID and creation time in the database. A failed check stops the workflow. Each subtask has one saved verification plan."
      },
      {
        "title": "Record that the plan is frozen",
        "description": "Add a “plan frozen” event to the task history. Include the subtask ID, result type, plan fingerprint and the number of checks in each group and level."
      }
    ],
    "gate": "Every subtask must have a saved verification plan and a recorded freeze event before hiring begins.",
    "output": "The complete verification plan and its SHA-256 fingerprint, saved before hiring. The same plan is used for the original delivery and rework; its fingerprint and subtask identity are checked before verification."
  },
  {
    ...agentSearchGuide,
    summary: "Search our agent catalog for BOOTS’ financial reporting task and rank suitable candidates using the same six metrics and weights, without a model call.",
    output: "A ranked list of suitable financial reporting agents with their scores and the six score components.",
  },
  {
    ...riskCheckGuide,
    inputs: "BOOTS’ reporting task, candidate profiles and prices, and amounts already agreed for the task.",
    output: "A saved Allow, Human review or Block decision for each financial reporting candidate, with the reasons and risk score.",
  },
  {
    ...agentSelectedGuide,
    summary: "Agent Selected assigns the chosen financial reporting agent to BOOTS’ subtask and saves the agreed work terms.",
    output: "A saved financial reporting assignment with the chosen agent and agreed price, ready for escrow preparation.",
  },
  {
    ...escrowLockedGuide,
    summary: "Reserve payment for BOOTS’ financial reports and link it to the selected agent, reporting assignment and frozen checking rules.",
    inputs: "The saved reporting assignment, agreed price, payout address and frozen financial verification plan.",
    output: "A locked payment linked to the reporting assignment and frozen plan. BOOTS illustrates Steve’s 8 TEST_USDC quote within a 50 TEST_USDC task budget; API runs use the saved assignment price.",
  },
  {
    ...taskAssignedGuide,
    summary: "Prepare BOOTS’ reporting assignment and source requirements for the selected executor to begin work.",
    inputs: "The saved reporting assignment, agent profile, financial output requirements, acceptance criteria, dependencies and deadline.",
    output: "BOOTS’ reporting requirements handed to the executor, with a recorded start and execution time limit.",
  },
  {
    ...workInProgressGuide,
    summary: "Run BOOTS’ reporting assignment, control execution order and timing, and prepare the result for submission.",
    inputs: "The assigned reporting agent, required financial outputs, acceptance criteria, dependencies and deadline.",
    output: "A saved activity packet covering BOOTS’ reporting requirements, ready for verification against the frozen plan.",
  },
  {
    "summary": "Record one identifiable mock deliverable before verification.",
    "inputs": "The simulated worker’s output, evidence record and assignment identity.",
    "steps": [
      {
        "title": "Prepare the submission record",
        "description": "The backend includes subtaskId, agentId, capability, output, evidence and submission time."
      },
      {
        "title": "Calculate the content hash",
        "description": "SHA-256 binds subtaskId, agentId, capability, output and evidence. Changing these fields requires a different content hash."
      },
      {
        "title": "Save the delivered result",
        "description": "The repository stores the deliverable, updates the delivered timestamp used for reputation, and records deliverable.submitted."
      },
      {
        "title": "Keep the external agent’s attempt",
        "description": "For a demo escrow, the repository also records attempt number, deliverable hash, evidence/artifact roots, attempt commitment and a local EIP-712 signature."
      },
      {
        "title": "Separate delivery from approval",
        "description": "The workflow proceeds to validation. Saving a deliverable does not approve payment. The separate protocol submit entry is made after the verification/rework cycle."
      }
    ],
    "output": "A saved mock deliverable and, for an external demo assignment, a signed attempt record.",
  },
  {
    ...cryptographicCommitmentGuide,
    summary: "Link BOOTS’ submitted reporting result, supporting evidence and attempt history to the job, then sign that record.",
    inputs: "The saved reporting result, its content hash, evidence, materials and demo escrow.",
  },
  {
    "summary": "Check BOOTS’ reporting result against the frozen plan and save separate verdicts for Trust.",
    "inputs": "The frozen Verification Plan, assigned subtask and saved deliverable.",
    "steps": [
      {
        "title": "Verify the plan and select validators",
        "description": "Check the frozen plan hash and matching task IDs. Select validators by skill and internal/external role; missing validators stop verification. Run checks in parallel: L1–L3 describe responsibilities, not execution order."
      },
      {
        "title": "L1: structure and integrity",
        "description": "Check required fields, evidence format, assigned agent, subtask and service. Recalculate the result’s SHA-256 hash and compare it with the saved hash. Mismatches fail the check."
      },
      {
        "title": "L2: requirements coverage",
        "description": "Compare the result with every requested financial output and acceptance criterion. The demo requires matching completed outputs and passed criteria, each with an evidence reference."
      },
      {
        title: "L3: specialist checks",
        description: "Split the financial checks between internal and external validator roles. L3 is a verification level, not a third validator.",
        substeps: [
          { title: "Internal checks", description: "Check financial logic, assumptions, units and consistency. Independently recalculate the supplied calculations and compare the results within the stated tolerances." },
          { title: "External checks", description: "Check whether the sources support the submitted claims. Retrieve source data independently and compare it with the inputs and values supplied by the agent." },
        ],
      },
      {
        "title": "Resolve disagreement between branches",
        "description": "If one critical branch fully passes and the other does not, request an arbitrator. If unavailable, record human review needed. Arbitration cannot automatically cancel a failed critical check."
      },
      {
        "title": "Save each verdict and pass results to Trust",
        "description": "Save each check’s identity, level, branch, status, score, confidence, findings, evidence and time. Record the verdicts and pass them to Trust; Rework may follow. Payment stays locked."
      }
    ],
    "gate": "The financial_model plan contains six required critical checks. Any unresolved critical result prevents automatic approval; simulation pass does not certify accounting correctness.",
    "output": "Stored validator verdicts for Trust and, on a controlled defect, the rework path.",
    "note": "Independent math, source replay and data fetching describe live-capable validator roles. In the current enforced simulation they validate mock coverage instead."
  },
  {
    "summary": "Return a controlled defective packet to the same simulated agent and verify a corrected attempt.",
    "inputs": "A first attempt marked rework_required and the verdicts produced by its missing requirement.",
    "steps": [
      {
        "title": "Find the simulated error",
        "description": "The simulator marks the first required output missing, removes its evidenceRef and fails the corresponding acceptance/coverage markers."
      },
      {
        "title": "Keep payment locked",
        "description": "The workflow records agent.rework_requested. It does not release escrow for the failed first attempt."
      },
      {
        "title": "Run attempt two",
        "description": "The same assigned agent receives the same subtask. The simulator returns scenario = corrected without changing the frozen verification plan."
      },
      {
        "title": "Keep attempt commitments",
        "description": "Both attempts remain in simulation_delivery_attempts and contribute, in attempt-number order, to attemptsRoot."
      },
      {
        "title": "Verify and decide again",
        "description": "L1–L3 run on the corrected packet and Trust is recalculated. Current verdict rows are updated by check and validator; audit events keep the earlier outcome, rather than a separate immutable full-verdict archive for every attempt."
      },
      {
        "title": "Continue only after the new decision",
        "description": "The workflow records agent.rework_completed and submits the final packet to escrow. Release still requires the resulting approved decision."
      }
    ],
    "gate": "The implemented controlled scenario has one automatic correction. It does not provide an unlimited real-document editing loop.",
    "output": "A corrected mock deliverable, preserved attempt commitments and updated verification results.",
    "note": "The successful BOOTS presentation skips Rework. Both the defect and its correction are simulated; no real reporting file is edited."
  },
  {
    "summary": "Combine the recorded verdicts into the deterministic decision displayed as Payment approved on success.",
    "inputs": "The frozen plan and separately recorded validator verdicts.",
    "steps": [
      {
        "title": "Check that results match the plan",
        "description": "Match subtask, check ID, capability, level, branch and critical flag to the plan. Trust also recognizes only its specifically authorized arbitration record."
      },
      {
        "title": "Reject missing or duplicated checks",
        "description": "Required checks must be present. Duplicate check verdicts, duplicate arbitration and invalid bindings are hard blockers even when scores are high."
      },
      {
        "title": "Require internal and external checks to pass",
        "description": "Every critical internal and external check must pass. A critical fail, unknown or needs_human_review cannot be averaged away."
      },
      {
        "title": "Calculate Approval Rating",
        "description": "Required critical verdicts have weight 2; other required verdicts have weight 1. Approval Rating combines 50% verification score, 30% evidence confidence and 20% completeness."
      },
      {
        "title": "Check the minimum score",
        "description": "The financial_model threshold is 80/100. Both verification score and Approval Rating must meet the frozen threshold, with no hard blockers."
      },
      {
        "title": "Return the payment recommendation",
        "description": "The backend returns approved plus release, hold or human_review. Payment approved is the successful UI label, not a receipt. Failed is not a fourth paymentRecommendation value."
      },
      {
        "title": "Sign during finalization",
        "description": "Trust.decide performs deterministic plan and verdict checks; it does not itself verify EIP-712 signatures. The repository later signs validator attestations and the finalization root with local simulation identities."
      }
    ],
    "gate": "Payment requires approved = true and paymentRecommendation = release. Human Oversight cannot override a factual critical failure.",
    "output": "A saved Trust decision with score, components, hard blockers, warnings and payment recommendation.",
    "note": "The current demo’s validators and signers run locally. This stage does not establish independent external-provider identities or certify a real financial report."
  },
  {
    ...managerSummaryGuide,
    summary: "Build BOOTS’ final summary from Trust-approved reporting results and link each section to its source assignment. This runs before escrow finalization.",
    inputs: "BOOTS’ reporting task, saved result packets, deliverable hashes and Trust decisions.",
  },
  {
    ...escrowUnlockedGuide,
    summary: "Carry out Trust’s decision for BOOTS’ reporting payment using the amount and recipient saved in escrow.",
    steps: escrowUnlockedGuide.steps.map((step, index) => index === 1 ? {
      ...step,
      description: "Payment requires approved = true and paymentRecommendation = release. Otherwise, keep the funds held. BOOTS illustrates Steve’s agreed 8 TEST_USDC payment; API runs use the saved escrow amount.",
    } : step),
  },
  {
    ...finalCryptographicRecordGuide,
    summary: "Record the reporting result, verification and decision behind BOOTS’ settlement. The backend creates this commitment before payment; this section explains the existing record.",
    inputs: "BOOTS’ job ID, reporting submission root, validator verdicts, Trust decision and Manager summary hash.",
  },
  {
    ...reputationAuditGuide,
    summary: "Update the reporting agent’s rating from BOOTS’ recorded outcome and the agent’s work history.",
    inputs: "BOOTS’ reporting assignment outcome, Trust scores, timing and amount, together with the agent’s recorded history.",
  }
];

export const alloWorkflowStageGuides: readonly WorkflowStageGuide[] = [
  {
    summary: "The Manager turns the request into a structured work plan.",
    inputs: "Allo’s racing-snail design brief, required deliverables, constraints, budget and deadline.",
    steps: planningSteps,
    gate: "The plan must pass the backend’s structure, budget and dependency checks.",
    output: "A saved plan defining the work, required capabilities, spending limits and acceptance criteria. Agent selection comes later.",
    note: "This scene illustrates the backend process with a scripted Allo example; playing it does not call the Manager API.",
  },
  {
    summary: "Define how the design collection will be checked before an agent is hired.",
    inputs: "Allo’s planned design subtask, original brief, required PNG/SVG/PDF files and acceptance criteria.",
    steps: [
      { title: "Choose the result type", description: "The backend reads the skill needed for the task and chooses the standard set of checks for design results." },
      { title: "Choose the checks", description: "Select four checks: structure, requirements coverage, file availability and independent opening or rendering with human review. The backend chooses these checks using fixed rules, without calling a model." },
      { title: "Describe each check", description: "Record the method, required validator capability and internal or external branch. All four checks are required; structure, requirements coverage and file availability are critical." },
      { title: "Group checks into L1, L2 and L3", description: "L1 checks structure and identity. L2 checks the requested outputs and acceptance criteria. L3 covers file availability and independent opening or rendering with human review." },
      { title: "Set acceptance rules", description: "All critical checks must pass. Design results use a 75% minimum verification score and approval rating. Unresolved critical checks block approval; branch disagreements trigger a third validator. Allo’s creative decision belongs to the later Human Check." },
      { title: "Check the plan details", description: "Check that the plan has the required fields in the correct format. Include the subtask ID, data-format version and creation time." },
      { title: "Pass the plan forward", description: "Pass the complete set of checks, verification levels and acceptance rules to Plan Frozen before agent selection begins." },
    ],
    gate: "The checks, verification levels and acceptance rules must be defined before the plan is frozen and hiring begins.",
    output: "A design verification plan with four required checks, three critical, and explicit acceptance rules. The delivered collection is reviewed later.",
  },
  {
    ...workflowStageGuides[2]!,
    inputs: "The design verification plan: the subtask identity, design result type, four required checks, three critical checks and acceptance rules.",
  },
  {
    ...agentSearchGuide,
    summary: "Search our agent catalog for Allo’s design task and rank suitable candidates using the same six metrics and weights, without a model call.",
    output: "A ranked list of suitable design agents with their scores and the six score components.",
  },
  {
    ...riskCheckGuide,
    inputs: "Allo’s design task, candidate profiles and prices, and amounts already agreed for the task.",
    output: "A saved Allow, Human review or Block decision for each design candidate, with the reasons and risk score.",
  },
  {
    ...agentSelectedGuide,
    summary: "Agent Selected assigns the chosen design agent to Allo’s subtask and saves the agreed work terms.",
    output: "A saved design assignment with the chosen agent and agreed price, ready for escrow preparation.",
  },
  {
    ...escrowLockedGuide,
    summary: "Reserve payment for Allo’s design collection and link it to the selected designer, design assignment and frozen checking rules.",
    inputs: "The saved design assignment, agreed price, payout address and frozen design verification plan.",
    output: "A locked payment linked to the design assignment and frozen plan. Allo illustrates Shellwear Studio’s 10 TEST_USDC quote within a 50 TEST_USDC task budget; API runs use the saved assignment price.",
  },
  {
    ...taskAssignedGuide,
    summary: "Prepare Allo’s design assignment and collection requirements for the selected executor to begin work.",
    inputs: "The saved design assignment, designer profile, collection requirements, acceptance criteria, dependencies and deadline.",
    output: "Allo’s design requirements handed to the executor, with a recorded start and execution time limit.",
  },
  {
    ...workInProgressGuide,
    summary: "Run Allo’s design assignment, control execution order and timing, and prepare the result for submission.",
    inputs: "The assigned designer, required collection outputs, acceptance criteria, dependencies and deadline.",
    output: "A saved activity packet covering Allo’s design requirements, ready for verification against the frozen plan.",
  },
  {
    ...workflowStageGuides[9]!,
    summary: "Save one identifiable version of Allo’s design result before verification.",
    inputs: "The design executor’s output, evidence record and assignment identity.",
    output: "A saved design result packet and, for an external demo assignment, a signed attempt record.",
  },
  {
    ...cryptographicCommitmentGuide,
    summary: "Link Allo’s submitted design result, supporting evidence and attempt history to the job, then sign that record.",
    inputs: "The saved design result, its content hash, evidence, materials and demo escrow.",
  },
  {
    ...workflowStageGuides[11]!,
    summary: "Check Allo’s design result against the frozen plan and save separate verdicts. Creative approval belongs to Human Review.",
    steps: workflowStageGuides[11]!.steps.map((step, index) => index === 1 ? {
      ...step,
      description: "Check required fields, evidence format, assigned designer, subtask and service. Recalculate the result’s SHA-256 hash and compare it with the saved hash. Mismatches fail the check.",
    } : index === 2 ? {
      ...step,
      description: "Compare the result with the collection requirements, expected PNG/SVG/PDF outputs and acceptance criteria. The demo requires matching completed outputs and passed criteria, each with an evidence reference.",
    } : index === 3 ? {
      title: "L3: specialist checks",
      description: "The design plan uses external roles for L3. L3 is a verification level, not a third validator.",
      substeps: [
        { title: "Internal checks", description: "Allo has no separate internal L3 checks. Internal validators cover structure and integrity at L1 and design requirements at L2." },
        { title: "External checks", description: "Check material availability and opening/replay evidence. The live handler supports HTTP replay, not a full design renderer. Creative quality goes to Human Review." },
      ],
    } : step),
    gate: "The design plan has four required checks, three of them critical. Unresolved critical checks block automatic approval; creative approval belongs to Human Review.",
    output: "Stored design verification verdicts for Trust, with creative review handled separately by a person.",
    note: "The current demo runs internal and external roles locally. L2 and L3 check simulated requirement coverage, evidence references and test results rather than real design files.",
  },
  ...alloCompletionGuides.slice(6, 8),
  {
    ...managerSummaryGuide,
    summary: "Build Allo’s final summary from Trust-approved design results and link each section to its source assignment. This runs before escrow finalization.",
    inputs: "Allo’s design task, saved result packets, deliverable hashes and Trust decisions.",
    output: "A saved design summary with status, approved-source references and a SHA-256 hash for finalization. The backend function does not receive the Allo scene’s human-review history as a separate input.",
  },
  {
    ...escrowUnlockedGuide,
    summary: "Carry out Trust’s decision for Allo’s design payment using the amount and recipient saved in escrow.",
    steps: escrowUnlockedGuide.steps.map((step, index) => index === 1 ? {
      ...step,
      description: "Payment requires approved = true and paymentRecommendation = release. Otherwise, keep the funds held. Allo illustrates Shellwear Studio’s 10 TEST_USDC payment. The interface also requires approval of the current design version; the backend uses the stored Trust decision.",
    } : step),
  },
  {
    ...finalCryptographicRecordGuide,
    summary: "Record the design result, verification and decision behind Allo’s settlement. The backend creates this commitment before payment; this section explains the existing record.",
    inputs: "Allo’s job ID, design submission root, validator verdicts, Trust decision and Manager summary hash.",
  },
  {
    ...reputationAuditGuide,
    summary: "Update the design agent’s rating from Allo’s recorded outcome and the agent’s work history.",
    inputs: "Allo’s design assignment outcome, Trust scores, timing and amount, together with the agent’s recorded history.",
  },
  ...alloCompletionGuides.slice(12),
];
