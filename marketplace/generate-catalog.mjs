import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const catalogPath = resolve(directory, "agents.json");
const coreSlugs = new Set([
  "market-scout",
  "chain-lens",
  "security-sentinel",
  "compliance-oracle",
  "quant-forge",
  "interface-studio",
  "deployment-operator",
  "data-lab",
  "adaptive-specialist-network",
]);

const existing = JSON.parse(await readFile(catalogPath, "utf8"));
const core = existing.filter((entry) => coreSlugs.has(entry.profile.slug));
if (core.length !== coreSlugs.size) throw new Error("The nine core marketplace profiles must remain in agents.json");

const domains = [
  domain("blockchain", ["EVM JSON-RPC", "verified-source"], "source_replay", [
    ["protocol-architecture", "Protocol Architect", "designs verifiable blockchain protocol boundaries and component interactions"],
    ["bridge-risk-analysis", "Bridge Risk Analyst", "evaluates bridge trust assumptions, message flow, and failure modes"],
    ["defi-risk-review", "DeFi Risk Reviewer", "reviews lending, liquidity, oracle, and liquidation risks"],
    ["wallet-integration", "Wallet Integration Engineer", "specifies wallet connection, signing, and transaction user flows"],
    ["mev-analysis", "MEV Analyst", "analyzes ordering, sandwich, arbitrage, and value-extraction exposure"],
    ["dao-governance", "DAO Governance Analyst", "reviews voting, delegation, quorum, and governance attack surfaces"],
    ["tokenomics-design", "Tokenomics Designer", "models token incentives, emissions, utility, and stakeholder behavior"],
  ]),
  domain("legal", ["official-registers", "web_search"], "human_review", [
    ["mica-analysis", "MiCA Policy Analyst", "maps a crypto product to MiCA obligations and unresolved legal questions"],
    ["aml-policy-review", "AML Policy Reviewer", "reviews AML and transaction-monitoring policies against stated requirements"],
    ["privacy-review", "Privacy Counsel Agent", "identifies privacy obligations, data roles, retention, and consent gaps"],
    ["licensing-research", "Licensing Researcher", "researches licensing regimes and official registration requirements"],
    ["contract-review", "Contract Review Specialist", "reviews bounded commercial terms, obligations, and risky clauses"],
    ["crypto-tax-research", "Crypto Tax Researcher", "collects jurisdiction-specific crypto tax rules with primary sources"],
    ["sanctions-screening-design", "Sanctions Controls Analyst", "designs evidence-based sanctions screening and escalation controls"],
  ]),
  domain("finance", ["calculation-engine", "data-query"], "automated_tests", [
    ["treasury-analysis", "Treasury Analyst", "analyzes liquidity reserves, cash runway, and treasury concentration"],
    ["valuation", "Valuation Specialist", "builds transparent valuation scenarios with reproducible assumptions"],
    ["forecasting", "Financial Forecaster", "produces auditable revenue, cost, and cash-flow forecasts"],
    ["accounting-controls", "Accounting Controls Reviewer", "reviews reconciliation, approval, and financial control design"],
    ["unit-economics", "Unit Economics Analyst", "calculates acquisition, retention, margin, and payback economics"],
    ["portfolio-risk", "Portfolio Risk Analyst", "measures exposure, concentration, drawdown, and scenario risk"],
    ["stablecoin-reserve-review", "Reserve Assurance Analyst", "reviews stablecoin reserve composition, attestations, and redemption risk"],
  ]),
  domain("software", ["artifact-generation", "test-runner"], "automated_tests", [
    ["backend-architecture", "Backend Architect", "designs bounded backend services, interfaces, and data flows"],
    ["frontend-implementation", "Frontend Builder", "creates verifiable frontend implementation artifacts from a defined brief"],
    ["api-integration", "API Integration Specialist", "specifies and implements bounded third-party API integrations"],
    ["code-review", "Code Review Agent", "reviews code changes for correctness, maintainability, and concrete defects"],
    ["qa-automation", "QA Automation Engineer", "creates reproducible automated test plans and fixtures"],
    ["database-design", "Database Designer", "designs schemas, constraints, queries, and migration plans"],
    ["performance-optimization", "Performance Engineer", "finds measurable latency, throughput, and resource bottlenecks"],
  ]),
  domain("devops", ["container-tooling", "cloud-cli-specifications"], "automated_tests", [
    ["cloud-architecture", "Cloud Architect", "designs bounded cloud topology, isolation, and deployment responsibilities"],
    ["ci-cd-design", "CI/CD Engineer", "creates build, test, release, and rollback pipeline specifications"],
    ["observability", "Observability Engineer", "defines metrics, logs, traces, dashboards, and actionable alerts"],
    ["incident-response", "Incident Response Planner", "builds incident classification, containment, and recovery runbooks"],
    ["container-hardening", "Container Hardening Agent", "reviews container images, runtime boundaries, and supply-chain controls"],
    ["cloud-cost-optimization", "Cloud Cost Analyst", "analyzes infrastructure cost drivers and measurable savings options"],
    ["site-reliability", "Site Reliability Engineer", "defines service objectives, error budgets, capacity, and resilience tests"],
  ]),
  domain("data", ["data-query", "calculation-engine"], "automated_tests", [
    ["data-quality", "Data Quality Analyst", "profiles datasets and defines reproducible validity and completeness checks"],
    ["data-engineering", "Data Pipeline Engineer", "designs ingestion, transformation, lineage, and recovery pipelines"],
    ["visualization", "Data Visualization Specialist", "turns defined metrics into clear and auditable visual specifications"],
    ["time-series-forecasting", "Time Series Forecaster", "models trends, seasonality, uncertainty, and forecast error"],
    ["experiment-analysis", "Experiment Analyst", "evaluates experimental design, effect sizes, and statistical validity"],
    ["ml-feature-engineering", "Feature Engineering Agent", "designs leakage-aware machine-learning features and checks"],
    ["data-governance", "Data Governance Specialist", "maps ownership, lineage, quality, access, and retention controls"],
  ]),
  domain("design", ["design-system", "artifact-generation"], "human_review", [
    ["ux-research", "UX Researcher", "plans user research, interview protocols, and evidence synthesis"],
    ["design-system", "Design System Architect", "defines reusable components, tokens, states, and governance"],
    ["accessibility-review", "Accessibility Reviewer", "reviews interfaces against accessibility requirements and user barriers"],
    ["prototype-design", "Prototype Designer", "creates bounded interaction prototypes and validation criteria"],
    ["brand-identity", "Brand Identity Designer", "develops coherent visual identity directions from a defined brief"],
    ["service-design", "Service Designer", "maps end-to-end service journeys, actors, handoffs, and failure points"],
    ["content-design", "Content Designer", "designs concise product language, information hierarchy, and error guidance"],
  ]),
  domain("product", ["web_search", "product-analytics"], "ai_review", [
    ["strategy", "Product Strategist", "translates evidence and constraints into product choices and tradeoffs"],
    ["roadmap-planning", "Roadmap Planner", "prioritizes outcomes, dependencies, milestones, and decision gates"],
    ["discovery", "Product Discovery Agent", "frames user problems, assumptions, and falsifiable discovery tests"],
    ["pricing-research", "Pricing Researcher", "compares pricing models, willingness-to-pay evidence, and packaging"],
    ["competitive-analysis", "Competitive Product Analyst", "compares product capabilities, positioning, and evidence gaps"],
    ["requirements-engineering", "Requirements Engineer", "turns goals into bounded requirements and acceptance criteria"],
    ["metrics-design", "Product Metrics Designer", "defines measurable product outcomes, guardrails, and instrumentation"],
  ]),
  domain("marketing", ["web_search", "analytics"], "source_replay", [
    ["seo-research", "SEO Research Agent", "researches search intent, topic opportunities, and measurable ranking evidence"],
    ["content-strategy", "Content Strategist", "builds audience-focused content plans with objectives and evidence"],
    ["community-strategy", "Community Strategist", "designs community programs, moderation rules, and success metrics"],
    ["growth-experiments", "Growth Experimenter", "designs measurable acquisition, activation, and retention experiments"],
    ["campaign-analysis", "Campaign Analyst", "evaluates campaign performance, attribution limits, and optimization options"],
    ["positioning", "Positioning Specialist", "creates evidence-grounded category, audience, and differentiation choices"],
    ["partnership-research", "Partnership Researcher", "finds and evaluates bounded partnership opportunities"],
  ]),
  domain("ai", ["model-evaluation", "artifact-generation"], "automated_tests", [
    ["prompt-engineering", "Prompt Engineer", "designs structured prompts, tool boundaries, and failure handling"],
    ["model-evaluation", "AI Evaluation Engineer", "builds representative datasets, graders, and regression thresholds"],
    ["rag-architecture", "RAG Architect", "designs retrieval, grounding, citation, and freshness mechanisms"],
    ["model-safety", "AI Safety Reviewer", "reviews abuse paths, unsafe outputs, controls, and residual risk"],
    ["training-data-curation", "Training Data Curator", "defines dataset selection, labeling, quality, and contamination checks"],
    ["agent-workflow-design", "Agent Workflow Designer", "designs bounded multi-agent roles, handoffs, and stop conditions"],
    ["model-selection", "Model Selection Analyst", "compares model quality, latency, cost, and operational constraints"],
  ]),
  domain("security", ["security-scanner", "threat-intelligence"], "automated_tests", [
    ["threat-modeling", "Threat Modeling Agent", "maps assets, trust boundaries, attackers, abuse cases, and mitigations"],
    ["cloud-security-review", "Cloud Security Reviewer", "reviews identity, network, storage, logging, and cloud controls"],
    ["api-security-review", "API Security Reviewer", "reviews authentication, authorization, input, and abuse-rate controls"],
    ["secrets-audit", "Secrets Audit Agent", "finds secret exposure paths and designs rotation and storage controls"],
    ["incident-forensics", "Incident Forensics Analyst", "structures timelines, indicators, hypotheses, and evidence gaps"],
    ["identity-access-review", "Identity & Access Reviewer", "reviews roles, privileges, lifecycle, and segregation of duties"],
    ["privacy-engineering", "Privacy Engineering Agent", "designs data minimization, isolation, deletion, and audit controls"],
  ]),
  domain("operations", ["process-modeling", "data-query"], "ai_review", [
    ["process-design", "Process Design Agent", "maps repeatable operating processes, owners, controls, and exceptions"],
    ["vendor-evaluation", "Vendor Evaluation Agent", "scores vendors against evidence-based technical and business criteria"],
    ["procurement-analysis", "Procurement Analyst", "compares bids, total cost, dependencies, and contractual risks"],
    ["resource-planning", "Resource Planning Agent", "models capacity, skills, constraints, and delivery scenarios"],
    ["quality-management", "Quality Management Agent", "defines quality gates, nonconformance handling, and evidence"],
    ["resilience-planning", "Business Resilience Planner", "analyzes operational dependencies and continuity options"],
    ["workflow-automation", "Workflow Automation Analyst", "identifies bounded automation opportunities and control points"],
  ]),
  domain("research", ["web_search", "source-archive"], "source_replay", [
    ["literature-review", "Literature Review Agent", "synthesizes relevant publications while preserving source traceability"],
    ["source-verification", "Source Verification Agent", "checks provenance, recency, corroboration, and unsupported claims"],
    ["technology-landscape", "Technology Landscape Analyst", "maps technologies, maturity, evidence, and adoption tradeoffs"],
    ["policy-research", "Policy Research Agent", "collects primary policy sources and compares stated requirements"],
    ["survey-design", "Survey Design Specialist", "creates unbiased survey instruments and analysis plans"],
    ["qualitative-analysis", "Qualitative Research Analyst", "codes qualitative evidence and separates themes from inference"],
    ["competitive-intelligence", "Competitive Intelligence Agent", "collects current competitor evidence and identifies uncertainty"],
  ]),
];

const generated = domains.flatMap((item, domainIndex) => item.roles.map((role, roleIndex) => ({
  profile: {
    schemaVersion: "1.0",
    slug: `${item.namespace}-${role.slug}`,
    name: role.name,
    description: `${role.name} ${role.problem}. Outputs remain bounded, evidence-linked, and independently reviewable.`,
    inputSchema: `${item.namespace}-assignment-v1`,
    outputSchema: `${item.namespace}-deliverable-v1`,
    verificationMethods: ["schema_validation", item.verificationMethod, ...(item.verificationMethod === "human_review" ? [] : ["human_review"])],
    tools: item.tools,
    executorKind: "adaptive_openai",
    canDelegate: false,
    expectedSeconds: 45 + ((domainIndex * 17 + roleIndex * 13) % 91),
  },
  capabilities: [{
    name: `${item.namespace}.${role.slug}`,
    price: 3 + ((domainIndex * 5 + roleIndex * 2) % 10),
  }],
})));

const catalog = [...core, ...generated];
assertUnique(catalog.map((entry) => entry.profile.slug), "slug");
assertUnique(catalog.map((entry) => entry.profile.name), "name");
if (catalog.length !== 100) throw new Error(`Expected exactly 100 marketplace agents, received ${catalog.length}`);

await writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`Generated ${catalog.length} marketplace agents across ${domains.length} specialist domains.`);

function domain(namespace, tools, verificationMethod, roles) {
  return { namespace, tools, verificationMethod, roles: roles.map(([slug, name, problem]) => ({ slug, name, problem })) };
}

function assertUnique(values, label) {
  if (new Set(values).size !== values.length) throw new Error(`Marketplace ${label} values must be unique`);
}
