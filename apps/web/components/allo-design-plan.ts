export const alloDesignRequest = "Create 10 different racing outfit designs for snails, shown from different angles and in varied poses";

export const alloPromptIntroduction = "Create a complete racing-equipment concept for Allo’s imaginary snail racing team. Treat this as a serious sportswear design commission for a very unusual athlete: real snail proportions, miniature racing details and a coherent visual identity. The final result should look like equipment designed specifically for snails, not human clothing scaled down or a decorated shell without functional design thinking.";
export const alloPromptTasks = [
  {
    title: "Design the racing equipment",
    description: "Develop a lightweight, removable shell-cover concept that follows the shell’s spiral form. Explain the proposed construction, material choice and attachment method in annotated design notes. Keep the head, tentacles and entire foot unobstructed in every view. Show how the cover would be removed. This is a visual concept only: do not claim animal safety or physical performance, and clearly identify any assumptions that would need specialist review and testing.",
  },
  {
    title: "Build the team’s racing identity",
    description: "Create a coordinated graphic system for the cover, with Allo team styling, a large readable race number and clearly visible fictional sponsor decals. Define a focused colour palette and a clear hierarchy between the team identity, number and sponsors. Make the equipment playful but convincingly race-ready. Sponsor decals are a required part of the brief, not optional decoration; keep their placement and the race number consistent across all views.",
  },
  {
    title: "Create a collection of 10 different designs",
    description: "Create 10 distinct racing outfit designs for snails, not ten copies of the same outfit. Vary the clothing shapes, shell-cover silhouettes, colours, patterns and racing graphics. Show the collection from different angles — front, side, back and three-quarter views — and in varied snail poses. Give every design a clear identifier and present each as a PNG concept image on a clean background, with the equipment, race number and sponsor decals visible.",
  },
  {
    title: "Prepare the editable handoff and design review",
    description: "Deliver editable SVG artwork for the cover pattern, race number and sponsor decals, with clearly named layers. Include a PDF containing the design rationale, material and attachment notes, and a requirement-by-requirement checklist that points to evidence in the submitted views or files. Mark physical testing as pending. The package must be understandable to another designer without additional explanation. Demo scope: a maximum budget of 50 TEST_USDC and a 24-hour deadline.",
  },
] as const;
export const alloDesignPrompt = [alloPromptIntroduction, ...alloPromptTasks.map((task, index) => `${index + 1}. ${task.title}\n${task.description}`)].join("\n\n");

// Presentation brief for the Allo demo, not manufacturing or animal-safety certification.
export const alloDesignPlan = {
  version: "1.3",
  taskId: "ALLO-SNAIL-RACING-001",
  originalPrompt: alloDesignPrompt,
  specialist: "Sportswear Concept Designer Agent",
  budget: "50 TEST_USDC",
  deadline: "24 hours",
  requirements: [
    "10 distinct racing outfit designs, with varied angles and snail poses",
    "Racing gear designed for snails, not humans",
    "Lightweight removable shell cover",
    "Clearly visible race number",
    "Visible fictional sponsor decals on the shell cover",
    "Head, tentacles and foot remain unobstructed in every view",
  ],
  deliverables: ["10 distinct snail racing outfit concept images with varied angles and poses (PNG)", "Editable cover patterns and decals for the collection (SVG)", "Design rationale and material notes (PDF)"],
  creationTasks: [
    { label: "10 different outfits", detail: "Create ten distinct racing looks for snails, not copies of one design." },
    { label: "Different angles", detail: "Show the collection from the front, side, back and three-quarter angles." },
    { label: "Varied poses", detail: "Show the snails stretching forward, turning and resting in different poses." },
    { label: "Clothing variations", detail: "Explore different shell-cover shapes, colours, patterns and racing styles." },
    { label: "Racing details", detail: "Include Allo styling, readable race numbers and fictional sponsor decals." },
    { label: "Final design collection", detail: "Deliver ten labelled PNG concepts, editable SVG artwork and design notes." },
  ],
  checks: [
    { label: "Snail racing equipment", detail: "A human reviewer compares the shell-cover design with Allo’s original brief." },
    { label: "Fit and movement", detail: "Review the removable cover and clearance around the head, tentacles and foot; this is a concept, not a tested product." },
    { label: "Race identity", detail: "Inspect Allo styling, readable race numbers and visible fictional sponsor decals." },
    { label: "Design variety", detail: "Review ten distinct outfits, varied poses and viewing angles; any extra views of one outfit must remain consistent." },
    { label: "Editable design package", detail: "Review the PNG views, layered SVG artwork and PDF design rationale, including material and attachment notes." },
    { label: "Human feedback and revisions", detail: "The reviewer marks prompt mismatches and writes correction notes. The designer revises the work for another human review." },
  ],
  review: {
    mode: "Human Check",
    reviewer: "Allo’s human design reviewer",
    decision: "The reviewer approves the design or requests changes with annotated mismatches and written correction notes. Automated file checks do not approve the creative result.",
    evidence: "Keep the reviewed design version, annotations, correction notes and human decision together.",
  },
  reworkPolicy: "Human-requested changes send the design to Rework. The designer submits a revised version with a response to each comment, then the human reviewer reviews it again. Preserve the original prompt, review criteria, earlier designs and feedback. A new creative requirement is recorded as a brief amendment, not silently inserted into the original prompt.",
} as const;

export const alloPlanningInputLines = [
  "Wearer: A racing snail, not a human athlete",
  "Shell cover: Lightweight and removable",
  "Race number: Large, readable and consistent across views",
  "Sponsor decals: Fictional sponsor marks on the shell cover",
  "Constraints: Keep the foot, head and tentacles clear; concept only",
  "Deliverables: 10 different outfits, varied angles and poses, editable SVG and design notes",
  `Budget: ${alloDesignPlan.budget} · demo funds`,
  `Deadline: ${alloDesignPlan.deadline}`,
] as const;
export const alloVerificationChecks = [
  "Complete and consistent designs: ten distinct snail racing outfits, varied angles and poses, removable shell covers, clear movement areas, Allo styling, readable race numbers and sponsor decals",
  "Files and supporting evidence: ten labelled PNG concepts, editable SVG artwork and PDF design notes; show how each requirement is met and mark physical testing as pending",
  "Select the checks: structure, requirements coverage, file availability and independent opening or rendering with human review",
  "Organize verification levels: L1 — structure and identity; L2 — requirements coverage; L3 — file availability and review of the delivered designs",
  "Set acceptance rules: all three critical checks must pass; verification and approval thresholds are 75%; unresolved critical checks block approval; branch disagreements trigger a third validator; Allo’s creative decision goes to Human Check",
] as const;
export const alloPlanningConclusion = `Required agent: ${alloDesignPlan.specialist}`;
export const alloVerificationConclusion = "Verification plan: 4 required checks, 3 critical, across L1–L3. Acceptance rules defined; ready to freeze.";
export const alloVerificationDeliverable = "Required submission: 10 labelled PNG concepts, editable SVG artwork and PDF design notes with requirement references.";
export const alloPhaseNotes = [
  "I’m turning this unusual prompt into a precise design brief.",
  "I’m organizing the design requirements, verification levels and acceptance rules.",
  "I’m locking the design brief and the Human Check → Rework → human approval process.",
] as const;
export const alloStageDetails = [
  { summary: "Turn Allo’s racing-snail prompt into a design brief.", steps: [...alloDesignPlan.requirements, "Demo terms: 50 TEST_USDC maximum and a 24-hour deadline."], output: "Brief for a Sportswear Concept Designer Agent." },
  { summary: "Define how the design collection will be checked.", steps: alloVerificationChecks, output: alloVerificationConclusion },
  { summary: "Freeze the original design brief and human review process.", steps: ["Serialize the design brief, review criteria, human decision rules and revision policy.", "Calculate a real SHA-256 digest in the browser.", "Store the full snapshot and digest locally when browser storage is available. No server or chain write."], output: "Versioned design brief with a SHA-256 fingerprint. Agent Search is the next implementation step." },
];
