import type { WorkflowStageGuide } from "./workflow-stage-guides";

// Presentation fixtures. These describe the local demo, not generated design files or API results.
// Stable internal ID: inserted visually after Independent Verification without renumbering BOOTS.
export const alloHumanReviewStage = 18;
export const alloHumanReviewData = {
  title: "Human Review", heading: "Does the design match the brief?", activity: "Waiting for a person to review the collection",
  steps: [
    ["Review the collection", "Compare the ten designs with the frozen brief, including angles, poses, racing details and movement clearance."],
    ["Approve or request changes", "Approve the current design or write a specific correction and request Rework. No timer approves creative quality."],
    ["Keep the decision", "Record the decision against this exact version and submission root. Approval without changes removes the unused Rework step."],
  ], gate: "Independent Verification must finish and the current version must have a submission root. Only a person can approve it.",
  output: "A version-bound human approval for Trust Decision, or a correction for Rework.",
};
export const alloCompletionStages = [
  { title: "Escrow Locked", heading: "Secure the design assignment", activity: "Matching the agreed price to the frozen brief", steps: [
    ["Agreed price", "Reserve the selected designer’s 10 TEST_USDC quote within Allo’s 50-unit demonstration budget."],
    ["One assignment", "Associate Shellwear Studio and the ten-outfit collection with the locally frozen plan fingerprint."],
    ["Release condition", "Keep payment locked through delivery, human review and any requested revisions."],
    ["Simulation recorded", "Record a local demonstration reservation. No wallet is contacted and no transaction is broadcast."],
  ], gate: "The frozen plan must exist. Human approval of the current version is required before the payment scene can run.", output: "An illustrated 10 TEST_USDC reservation tied to the design assignment." },
  { title: "Task Assigned", heading: "Merelin reviews the work plan", activity: "Merelin is reading the brief and confirming the design assignment", steps: [
    ["Frozen brief", "Hand over the original prompt, ten distinct outfits, varied angles and poses, shell-cover fit and unobstructed movement."],
    ["Racing identity", "Preserve readable race numbers and fictional sponsor decals as explicit requirements."],
    ["Output package", "Specify ten labelled PNG concepts, editable SVG artwork and PDF notes covering materials, attachment and physical testing limitations."],
    ["Review & revisions", "Include the human review checklist, versioned feedback and return-to-review rule with the 10 TEST_USDC quote and 21-hour estimate."],
  ], gate: "Assignment terms remain those agreed with Shellwear; revisions do not silently change the brief.", output: "Merelin at Shellwear Studio has received, read and accepted the frozen design assignment." },
  { title: "Work in Progress", heading: "Building the racing collection", activity: "Developing ten distinct outfits", steps: [
    ["Shape the shell covers", "Shellwear stands at the bottom of the scene, moving her writing hand and drawing in her notebook. The concept sketches show removable snail shell covers, with the head, foot and tentacles clear."],
    ["Vary the collection", "Ten prebuilt realistic concept illustrations fly smoothly one by one from the notebook and settle above Shellwear. They vary textile construction, cover shape, color, race number, view and pose; the counter advances as each sketch lands. These are scene illustrations, not the deliverable PNG files."],
    ["Add racing details", "Include team identity, race numbers and required sponsor decals. A person assesses the result later; this stage does not preselect approval or correction."],
    ["Prepare the handoff", "List the expected PNG concepts, editable SVG artwork and PDF notes in a local package manifest. This screen does not generate those files."],
  ], gate: "A submission is a version to review, not proof that the design satisfies the brief.", output: "Attempt 1, represented by a demonstration package manifest." },
  { title: "Deliverable Submitted", heading: "A collection ready for review", activity: "Receiving the first submission", steps: [
    ["10 PNG concepts", "The manifest lists concept-01.png through concept-10.png, with a varied view and pose for each concept."],
    ["Editable SVG", "The package includes an entry for racing-collection.svg: the editable artwork expected by the frozen brief."],
    ["Design notes", "The design-notes.pdf entry covers materials, attachment, clearance and pending physical validation."],
    ["Version saved", "Keep the initial manifest as version 1. File presence in this illustrative manifest does not approve creative quality or supply real downloadable artwork."],
  ], gate: "The first submission must reach Human Check; it cannot unlock escrow.", output: "A versioned local manifest of the expected design deliverables." },
  { title: "Cryptographic Commitment", heading: "Bind the submitted version", activity: "Connecting the package to one fingerprint", steps: [
    ["Concept manifest", "Calculate SHA-256 over the ten concept entries, including each filename, view, pose and the version’s sponsor-decals state."],
    ["Editable artwork & notes", "Hash the SVG and PDF manifest entries separately. These are metadata hashes, not hashes of actual design-file bytes."],
    ["Review context", "Hash the frozen plan reference, version number and kept reviewer feedback."],
    ["One Merkle root", "Combine four ordered leaves in pairs, then hash the two binary parent digests into one SHA-256 Merkle root. Calculation occurs in this browser; it is not a backend signature or on-chain proof."],
  ], gate: "Hashing must succeed before the commitment stage completes. A fingerprint identifies content; it does not judge a design.", output: "A real browser-calculated root over the demonstration submission manifest." },
  { title: "Independent Verification", heading: "Check the submission before review", activity: "Checking the manifest and frozen brief reference", steps: [
    ["L1: check the submission details", "Identify the frozen brief, submitted version and browser-calculated manifest root. This is a local demonstration, not a live validator of design-file bytes."],
    ["L2: design requirements", "Compare the manifest with the brief: ten concepts, varied views and poses, and entries for PNG images, editable SVG artwork and PDF notes."],
    ["L3: human review gate", "Prepare fit, movement and racing-detail criteria. A person must decide whether the creative work matches the brief."],
    ["Human review required", "Display the yellow review-required status and reveal Human Review in the sidebar. Escrow remains locked."],
  ], gate: "The manifest root and frozen brief must exist. Technical checks do not approve creative quality.", output: "A request for a separate Human Review, not a forced revision or automatic approval." },
  { title: "Rework", heading: "Same brief. A revised collection.", activity: "Addressing the reviewer’s correction", steps: [
    ["Keep the original", "Keep the previous manifest and its root with the feedback attached to that exact version."],
    ["Apply the correction", "Carry the viewer’s specific correction into a separate example manifest. The animation does not modify the actual illustrations."],
    ["Create a new version", "Create a separate revised manifest and calculate a new root, including the correction notes. The original version is not overwritten."],
    ["Return to a person", "Send the revised package back to Human Review for another human decision. A completed animation is not creative approval."],
  ], gate: "Rework requires a recorded changes request. The new manifest must be hashed successfully before returning to review.", output: "A separately identified revised manifest and its correction history, awaiting human review." },
  { title: "Trust Decision", heading: "Confirm the reviewed result", activity: "Matching the human approval to the submitted version", steps: [
    ["Human approval", "Require the explicit decision already recorded in Human Review. This step does not ask for or invent a second creative verdict."],
    ["Version match", "Match the approval to the current submission root and keep the original and any revised versions."],
    ["No open correction", "Confirm there is no outstanding changes request. Approval without revisions removes the unused Rework step."],
    ["Record the outcome", "Record the demonstration trust decision before allowing the summary and payment workflow."],
  ], gate: "Explicit human approval must match the current version. Payment also requires this trust decision to finish.", output: "A local trust decision based on the version-bound human approval." },
  { title: "Manager Summary", heading: "The result, with its full history", activity: "Preparing the reviewed result", steps: [
    ["Final collection", "Identify the human-approved manifest for ten concepts, editable artwork and notes."],
    ["Correction history", "Include the original submission, changes requests, revised submissions and the final local human decision."],
    ["Payment instruction", "Use the original 10 TEST_USDC quote and Shellwear profile; revision history does not change the amount."],
    ["Practical limitations", "State that this is an illustrative concept workflow. No design files were generated here, and physical fit, weight and attachment still need real testing."],
  ], gate: "An explicit human approval for the current version must exist.", output: "A concise handoff summary linked to the approved manifest and review history." },
  { title: "Escrow Unlocked", heading: "Payment approved", activity: "Matching the reserved amount", steps: [
    ["Recipient", "Check that the illustrated recipient remains Shellwear Studio, the selected designer."],
    ["Amount", "Match the simulated payout to the agreed 10 TEST_USDC quote and reservation."],
    ["Human decision", "Require an explicit approval bound to the current version and its root; a file check or earlier version cannot substitute."],
    ["Payment route", "Finish the local simulated payment animation. No wallet ownership check, signed transaction or real transfer is performed."],
  ], gate: "The scene stays blocked without human approval of the current version.", output: "A local simulation-paid event for 10 TEST_USDC, kept for the final record." },
  { title: "Final Cryptographic Record", heading: "A complete record of the assignment", activity: "Connecting the review and payment history", steps: [
    ["Plan & submissions", "Include the frozen plan hash, original and revised manifests and every calculated submission root."],
    ["Human decisions", "Include changes requests, their notes, version references and final approval."],
    ["Simulated payment", "Include the selected designer, 10 TEST_USDC amount and local simulation-paid state."],
    ["Hash & download", "Calculate a browser SHA-256 digest of the final record. Download record exports that record and its digest as JSON; no blockchain publication occurs."],
  ], gate: "The approved version and completed simulated payment must exist, and final-record hashing must succeed.", output: "Intended result: the final commitment is recorded on the blockchain, while detailed records remain in our internal database, payment ledger and audit history. This demo keeps a downloadable local record; publication and server storage are simulated." },
  { title: "Reputation & Audit", heading: "Good work includes the follow-through", activity: "Recording the reviewed outcome", steps: [
    ["Human-reviewed result", "Carry the explicit human approval of the final approved version into the reputation explanation."],
    ["Rework acknowledged", "Keep any corrections visible. First-attempt approval remains possible; do not invent a revision when none was requested."],
    ["Payment & record", "Show the completed simulation payment and final-record digest as separate milestones."],
    ["Illustrative rating", "Animate Shellwear’s example rating from 4.875 to 4.9. This is presentation data, not a calculated backend reputation change or a new customer review."],
  ], gate: "The final local record must be available. Replaying the scene does not add another reputation event.", output: "An illustrative reputation update with the human review, revision and simulation-payment history kept." },
] as const;

export const alloCompletionGuides: readonly WorkflowStageGuide[] = [...alloCompletionStages, alloHumanReviewData].map(stage => ({
  summary: stage.heading,
  inputs: "The frozen Allo brief, selected Shellwear profile and the preceding local demonstration records.",
  steps: stage.steps.map(([title, description]) => ({ title, description })),
  ...(stage.title === "Deliverable Submitted" ? {} : { gate: stage.gate }),
  output: stage.output,
  ...(stage.title === "Deliverable Submitted" ? {} : {
    note: "This is an interactive local demonstration. Manifests and reviewer observations are examples; no live agent, generated design files, backend verification or blockchain transfer is claimed.",
  }),
}));
