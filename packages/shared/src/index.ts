import { z } from "zod";

export const taskStatuses = [
  "Created",
  "Planning",
  "Hiring",
  "Working",
  "Validating",
  "Paid",
  "Completed",
  "Failed",
] as const;

export const riskProfiles = ["conservative", "balanced", "aggressive"] as const;
export const managerModes = ["live", "fallback"] as const;
export const evmNetworks = ["ethereum", "base"] as const;
export const verificationMethods = [
  "schema_validation",
  "source_replay",
  "automated_tests",
  "ai_review",
  "human_review",
] as const;
export const deliverableTypes = ["research", "financial_model", "software", "smart_contract", "dataset", "design", "legal_research", "blockchain_analysis", "general"] as const;
export const validatorBranches = ["internal", "external"] as const;
export const verificationLevels = [1, 2, 3] as const;
export const validatorVerdictStatuses = ["pass", "fail", "unknown", "needs_human_review"] as const;
export const permanentAgentStatuses = ["completed", "escalated"] as const;
export const synthesisStatuses = ["complete", "partial", "human_review"] as const;
export const riskCheckOutcomes = ["pass", "fail", "review"] as const;

export const taskStatusSchema = z.enum(taskStatuses);
export const riskProfileSchema = z.enum(riskProfiles);
export const managerModeSchema = z.enum(managerModes);
export const evmNetworkSchema = z.enum(evmNetworks);
export const capabilitySchema = z.string()
  .min(3)
  .max(120)
  .regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/, "Use a namespaced capability such as general.web-research");
export const verificationMethodSchema = z.enum(verificationMethods);
export const deliverableTypeSchema = z.enum(deliverableTypes);
export const validatorBranchSchema = z.enum(validatorBranches);
export const verificationLevelSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export const validatorVerdictStatusSchema = z.enum(validatorVerdictStatuses);
export const permanentAgentStatusSchema = z.enum(permanentAgentStatuses);
export const synthesisStatusSchema = z.enum(synthesisStatuses);
export const riskCheckOutcomeSchema = z.enum(riskCheckOutcomes);

export const marketSourceSchema = z.object({
  provider: z.literal("GeckoTerminal"),
  url: z.string().url(),
  fetchedAt: z.string().datetime(),
});

export const sourcedMarketMetricSchema = z.object({
  value: z.number().finite().nullable(),
  unit: z.string().min(1).max(20),
  source: marketSourceSchema,
  note: z.string().max(300).nullable(),
});

export const marketTradingPairSchema = z.object({
  // Most EVM pools use a 20-byte contract address, while some protocols
  // expose a 32-byte pool identifier through GeckoTerminal.
  poolAddress: z.string().regex(/^0x(?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})$/),
  name: z.string().min(1).max(160),
  dex: z.string().min(1).max(100),
  priceUsd: z.number().finite().nullable(),
  volume24hUsd: z.number().finite().nonnegative().nullable(),
  liquidityUsd: z.number().finite().nonnegative().nullable(),
  priceChange24hPct: z.number().finite().nullable(),
  source: marketSourceSchema,
});

export const marketSignalSchema = z.object({
  severity: z.enum(["info", "warning", "critical"]),
  title: z.string().min(3).max(100),
  explanation: z.string().min(5).max(500),
  evidenceUrls: z.array(z.string().url()).min(1).max(6),
});

export const marketInterpretationSchema = z.object({
  summary: z.string().min(10).max(800),
  riskLevel: z.enum(["low", "medium", "high", "unknown"]),
  riskScore: z.number().int().min(0).max(100),
  confidence: z.number().min(0).max(1),
  signals: z.array(marketSignalSchema).min(1).max(8),
});

export const marketAnalysisSchema = z.object({
  schemaVersion: z.literal("1.0"),
  dataProvider: z.literal("GeckoTerminal"),
  analysisMode: z.enum(["ai", "deterministic"]),
  model: z.string().nullable(),
  token: z.object({
    network: z.enum(["ethereum", "base"]),
    contractAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
    name: z.string().min(1).max(160),
    symbol: z.string().min(1).max(50),
  }),
  metrics: z.object({
    priceUsd: sourcedMarketMetricSchema,
    marketCapUsd: sourcedMarketMetricSchema,
    fdvUsd: sourcedMarketMetricSchema,
    volume24hUsd: sourcedMarketMetricSchema,
    liquidityUsd: sourcedMarketMetricSchema,
    priceChange24hPct: sourcedMarketMetricSchema,
  }),
  priceHistory: z.object({
    periodDays: z.number().int().positive(),
    startPriceUsd: z.number().finite().nullable(),
    endPriceUsd: z.number().finite().nullable(),
    changePct: z.number().finite().nullable(),
    candleCount: z.number().int().nonnegative(),
    source: marketSourceSchema,
  }),
  tradingPairs: z.array(marketTradingPairSchema).max(5),
  assessment: marketInterpretationSchema,
  dataGaps: z.array(z.string().min(3).max(300)).max(12),
  sources: z.array(marketSourceSchema).min(1).max(8),
  completedAt: z.string().datetime(),
});

export const onchainSourceSchema = z.object({
  provider: z.enum(["EVM JSON-RPC", "Etherscan"]),
  url: z.string().url(),
  fetchedAt: z.string().datetime(),
  blockNumber: z.number().int().nonnegative().nullable(),
});

export const onchainFindingSchema = z.object({
  severity: z.enum(["info", "warning", "critical"]),
  title: z.string().min(3).max(120),
  explanation: z.string().min(5).max(600),
  evidenceUrls: z.array(z.string().url()).min(1).max(6),
});

export const onchainInterpretationSchema = z.object({
  summary: z.string().min(10).max(900),
  riskLevel: z.enum(["low", "medium", "high", "unknown"]),
  riskScore: z.number().int().min(0).max(100),
  confidence: z.number().min(0).max(1),
  findings: z.array(onchainFindingSchema).min(1).max(10),
});

export const onchainAnalysisSchema = z.object({
  schemaVersion: z.literal("1.0"),
  dataProviders: z.array(z.enum(["EVM JSON-RPC", "Etherscan"])).min(1).max(2),
  analysisMode: z.enum(["ai", "deterministic"]),
  model: z.string().nullable(),
  token: z.object({
    network: z.enum(["ethereum", "base"]),
    contractAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
    name: z.string().max(160).nullable(),
    symbol: z.string().max(50).nullable(),
    decimals: z.number().int().min(0).max(255).nullable(),
    totalSupplyRaw: z.string().regex(/^\d+$/).nullable(),
    totalSupplyFormatted: z.string().nullable(),
  }),
  contract: z.object({
    hasCode: z.boolean(),
    bytecodeSize: z.number().int().nonnegative(),
    sourceVerification: z.enum(["verified", "unverified", "unavailable"]),
    contractName: z.string().max(160).nullable(),
    compilerVersion: z.string().max(160).nullable(),
    source: onchainSourceSchema,
  }),
  control: z.object({
    ownerAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/).nullable(),
    ownerCheck: z.enum(["available", "unavailable"]),
    proxyDetected: z.boolean(),
    proxyStandard: z.enum(["eip1967", "callable", "explorer", "none", "unknown"]),
    implementationAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/).nullable(),
    adminAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/).nullable(),
    paused: z.boolean().nullable(),
    source: onchainSourceSchema,
  }),
  holders: z.object({
    status: z.enum(["available", "unavailable"]),
    holderCount: z.number().int().nonnegative().nullable(),
    topHolders: z.array(z.object({
      address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
      balance: z.string().regex(/^\d+(\.\d+)?$/),
      sharePct: z.number().min(0).max(100).nullable(),
    })).max(10),
    top10SharePct: z.number().min(0).max(100).nullable(),
    source: onchainSourceSchema,
  }),
  recentSupplyEvents: z.object({
    status: z.enum(["available", "unavailable"]),
    lookbackBlocks: z.number().int().nonnegative(),
    mintEvents: z.number().int().nonnegative(),
    burnEvents: z.number().int().nonnegative(),
    source: onchainSourceSchema,
  }),
  assessment: onchainInterpretationSchema,
  dataGaps: z.array(z.string().min(3).max(400)).max(16),
  sources: z.array(onchainSourceSchema).min(1).max(6),
  completedAt: z.string().datetime(),
});

export const managerSubtaskPlanSchema = z.object({
  planKey: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
  capability: capabilitySchema,
  title: z.string().min(5).max(100),
  objective: z.string().min(10).max(500),
  priority: z.number().int().min(1).max(20),
  maxBudget: z.number().positive(),
  inputs: z.array(z.object({
    key: z.string().min(1).max(80),
    value: z.string().max(2000),
  })).max(20),
  dependencies: z.array(z.string().regex(/^[a-z][a-z0-9-]{1,39}$/)).max(8),
  requiredOutputs: z.array(z.string().min(2).max(100)).min(2).max(8),
  acceptanceCriteria: z.array(z.string().min(5).max(200)).min(2).max(8),
  verificationMethods: z.array(verificationMethodSchema).min(1).max(4),
  delegationPolicy: z.object({
    allowed: z.boolean(),
    maxDepth: z.number().int().min(0).max(3),
    maxSubagents: z.number().int().min(0).max(5),
    maxBudget: z.number().nonnegative(),
  }),
});

export const managerPlanSchema = z.object({
  goalSummary: z.string().min(10).max(500),
  strategy: z.string().min(10).max(1000),
  subtasks: z.array(managerSubtaskPlanSchema).min(1).max(8),
  budgetReserve: z.number().nonnegative(),
  assumptions: z.array(z.string().min(3).max(300)).max(8),
});

export const createTaskSchema = z.object({
  objective: z.string().trim().min(10).max(1000),
  expectedResult: z.string().trim().min(3).max(1000).optional(),
  context: z.record(z.string(), z.unknown()).optional(),
  constraints: z.array(z.string().trim().min(3).max(300)).max(20).optional(),
  network: evmNetworkSchema.optional(),
  contractAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/, "Enter a valid EVM contract address").optional(),
  budget: z.coerce.number().positive().max(1000),
  currency: z.enum(["TEST_USDC", "TEST_EURC"]),
  deadline: z.string().datetime().nullable().optional(),
  riskProfile: riskProfileSchema,
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type TaskStatus = z.infer<typeof taskStatusSchema>;
export type Capability = z.infer<typeof capabilitySchema>;
export type RiskProfile = z.infer<typeof riskProfileSchema>;
export type ManagerMode = z.infer<typeof managerModeSchema>;
export type EvmNetwork = z.infer<typeof evmNetworkSchema>;
export type VerificationMethod = z.infer<typeof verificationMethodSchema>;
export type DeliverableType = z.infer<typeof deliverableTypeSchema>;
export type ValidatorBranch = z.infer<typeof validatorBranchSchema>;
export type ManagerPlan = z.infer<typeof managerPlanSchema>;
export type ManagerSubtaskPlan = z.infer<typeof managerSubtaskPlanSchema>;
export type MarketSource = z.infer<typeof marketSourceSchema>;
export type SourcedMarketMetric = z.infer<typeof sourcedMarketMetricSchema>;
export type MarketTradingPair = z.infer<typeof marketTradingPairSchema>;
export type MarketInterpretation = z.infer<typeof marketInterpretationSchema>;
export type MarketAnalysis = z.infer<typeof marketAnalysisSchema>;
export type OnchainSource = z.infer<typeof onchainSourceSchema>;
export type OnchainInterpretation = z.infer<typeof onchainInterpretationSchema>;
export type OnchainAnalysis = z.infer<typeof onchainAnalysisSchema>;

export interface Task {
  id: string;
  objective: string;
  expectedResult: string | null;
  context: Record<string, unknown>;
  constraints: string[];
  network: EvmNetwork | null;
  contractAddress: string | null;
  budget: number;
  currency: "TEST_USDC" | "TEST_EURC";
  deadline: string | null;
  riskProfile: RiskProfile;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Subtask {
  id: string;
  taskId: string;
  planKey: string;
  capability: Capability;
  title: string;
  objective: string;
  priority: number;
  maxBudget: number;
  inputs: Array<{ key: string; value: string }>;
  dependencies: string[];
  requiredOutputs: string[];
  acceptanceCriteria: string[];
  verificationMethods: VerificationMethod[];
  delegationPolicy: {
    allowed: boolean;
    maxDepth: number;
    maxSubagents: number;
    maxBudget: number;
  };
  status: "Pending" | "Assigned" | "Working" | "Completed" | "Failed";
  agentId: string | null;
  agentName: string | null;
  agentSource: "internal" | "catalog" | "discovered" | null;
  agreedPrice: number | null;
  result: Record<string, unknown> | null;
  deliverableHash: string | null;
  trustDecision: TrustDecision | null;
  verificationPlan: VerificationPlan | null;
  validatorVerdicts: ValidatorVerdict[];
  riskDecision: RiskDecision | null;
  createdAt: string;
  updatedAt: string;
}

export interface ManagerRun {
  id: string;
  taskId: string;
  mode: ManagerMode;
  model: string | null;
  goalSummary: string;
  strategy: string;
  budgetReserve: number;
  assumptions: string[];
  attempts: number;
  createdAt: string;
}

export interface TaskEvent {
  id: number;
  taskId: string;
  eventType: string;
  message: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export type EscrowLifecycleState =
  | "Preparing"
  | "Created"
  | "Funded"
  | "Assigned"
  | "Submitted"
  | "Approved"
  | "Held"
  | "Disputed"
  | "Released"
  | "Refunded"
  | "Failed";

export type EscrowTransactionStatus =
  | "submitted"
  | "confirmed"
  | "reverted"
  | "orphaned"
  | "reconciled";

export interface EscrowTransaction {
  idempotencyKey: string;
  action: "start" | "submit" | "finalize" | "approve_token" | "create" | "fund" | "assign" | "approve" | "hold" | "release" | "refund" | "reconcile";
  transactionHash: string | null;
  status: EscrowTransactionStatus;
  blockNumber: number | null;
  blockHash: string | null;
  confirmations: number;
  explorerUrl: string | null;
  error: string | null;
  recordedAt: string;
}

export interface EscrowSettlement {
  id: string;
  taskId: string;
  subtaskId: string;
  assignmentId: string;
  jobId: string;
  protocolVersion: "2.0";
  mode: "testnet";
  network: "base-sepolia";
  chainId: 84532;
  currency: "TEST_USDC";
  tokenAddress: string;
  escrowAddress: string;
  agentRegistryAddress: string;
  registryAgentId: string;
  payerAddress: string;
  agentAddress: string;
  amount: number;
  amountRaw: string;
  state: EscrowLifecycleState;
  verificationPlanHash: string;
  capabilityHash: string;
  agentProfileHash: string;
  jobCommitment: string;
  deliverableHash: string | null;
  submissionRoot: string | null;
  verdictHash: string | null;
  managerSummaryHash: string | null;
  finalizationRoot: string | null;
  transactions: EscrowTransaction[];
  createdAt: string;
  updatedAt: string;
}

export interface Agent {
  id: string;
  name: string;
  description: string;
  capabilities: Capability[];
  inputSchema: string;
  outputSchema: string;
  verificationMethods: VerificationMethod[];
  tools: string[];
  executorKind: "market" | "onchain" | "research_data" | "technical" | "adaptive_openai";
  source: "internal" | "catalog" | "discovered";
  canDelegate: boolean;
  price: number;
  expectedSeconds: number;
  reputation: number;
  walletAddress: string | null;
  active: boolean;
  registry?: {
    chainId: number;
    address: string;
    agentId: string;
    ownerAddress: string;
    profileUri: string;
    profileHash: string;
    indexedBlock: number;
  } | null;
  reputationSummary?: {
    totalJobs: number;
    approvedJobs: number;
    heldJobs: number;
    refundedJobs: number;
    timedOutJobs: number;
    failedJobs: number;
    disputedJobs: number;
    averageValidatorScore: number | null;
    totalEarned: number;
    acceptanceRate: number | null;
    onTimeRate: number | null;
    averageCompletionSeconds: number | null;
    reliabilityScore: number;
    confidence: number;
  } | null;
}

export interface AgentMarketplace {
  mode: "simulation" | "onchain";
  ready: boolean;
  chainId: number;
  registryAddress: string | null;
  lastIndexedBlock: number | null;
  message: string;
  agents: Agent[];
}

export type HumanEscalationCategory = "manager" | "risk" | "execution" | "verification" | "settlement" | "registry" | "system";
export type HumanEscalationSeverity = "warning" | "critical" | "emergency";
export type HumanEscalationStatus = "open" | "acknowledged" | "resolved";
export type HumanResolutionAction = "keep_hold" | "refund" | "reviewed" | "close";

export interface HumanEscalation {
  id: string;
  dedupeKey: string;
  taskId: string | null;
  subtaskId: string | null;
  escrowId: string | null;
  category: HumanEscalationCategory;
  severity: HumanEscalationSeverity;
  status: HumanEscalationStatus;
  title: string;
  summary: string;
  evidence: Record<string, unknown>;
  suggestedActions: HumanResolutionAction[];
  resolutionAction: HumanResolutionAction | null;
  resolutionNote: string | null;
  createdAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
}

export interface HumanOversightState {
  emergencyStop: boolean;
  reason: string | null;
  updatedAt: string;
}

export interface DemoTreasuryAccount {
  currency: "TEST_USDC" | "TEST_EURC";
  initialBalance: number;
  availableBalance: number;
  lockedBalance: number;
  paidBalance: number;
}

export interface DemoEscrow {
  id: string;
  taskId: string;
  subtaskId: string;
  assignmentId: string;
  agentId: string;
  agentName: string;
  agentAddress: string;
  amount: number;
  currency: "TEST_USDC" | "TEST_EURC";
  state: "Locked" | "Submitted" | "Held" | "Disputed" | "Released" | "Refunded";
  jobId: string;
  protocolVersion: "1.0" | "2.0";
  simulation: true;
  verificationPlanHash: string;
  assignmentHash: string | null;
  capabilityHash: string | null;
  agentProfileHash: string | null;
  jobCommitment: string | null;
  deliverableHash: string | null;
  evidenceRoot: string | null;
  artifactRoot: string | null;
  attemptsRoot: string | null;
  attemptCount: number;
  submissionRoot: string | null;
  agentSignerAddress: string | null;
  agentSignature: string | null;
  verdictHash: string | null;
  verdictRoot: string | null;
  managerSummaryHash: string | null;
  finalizationRoot: string | null;
  trustSignerAddress: string | null;
  trustSignature: string | null;
  validatorAttestations: Array<{
    validatorId: string;
    verdictHash: string;
    signer: string;
    signature: string;
  }>;
  disputeReasonHash: string | null;
  resolutionHash: string | null;
  failureReason: string | null;
  deadline: string;
  createdAt: string;
  updatedAt: string;
}

export interface DemoLedgerEntry {
  id: number;
  escrowId: string;
  taskId: string;
  action: "start" | "submit" | "finalize" | "lock" | "release" | "hold" | "dispute" | "refund";
  protocolVersion: "1.0" | "2.0";
  simulated: true;
  commitmentHash: string | null;
  amount: number;
  currency: "TEST_USDC" | "TEST_EURC";
  fromAccount: string;
  toAccount: string;
  transactionHash: string;
  blockNumber: number;
  createdAt: string;
}

export interface DemoTreasurySnapshot {
  mode: "simulation";
  network: "PandaMesh Demo Chain";
  chainId: 31337;
  disclaimer: string;
  accounts: DemoTreasuryAccount[];
  escrows: DemoEscrow[];
  ledger: DemoLedgerEntry[];
}

const replayCalculationSchema = z.object({
  label: z.string().min(1).max(160),
  operator: z.enum(["add", "subtract", "multiply", "divide", "percentage"]),
  operands: z.array(z.number().finite()).min(1).max(20),
  submittedValue: z.number().finite(),
  tolerancePct: z.number().min(0).max(100),
  unit: z.string().max(40).nullable(),
});

const replayDataQuerySchema = z.object({
  label: z.string().min(1).max(160),
  url: z.string().url(),
  jsonPath: z.string().min(1).max(300),
  expectedValue: z.string().max(1000),
  comparison: z.enum(["exact", "numeric"]),
  tolerancePct: z.number().min(0).max(100),
});

export const verificationArtifactsSchema = z.object({
  calculations: z.array(replayCalculationSchema).max(20),
  dataQueries: z.array(replayDataQuerySchema).max(20),
  tests: z.array(z.object({ name: z.string().min(1).max(160), passed: z.boolean(), details: z.string().max(1000) })).max(20),
  executions: z.array(z.object({ name: z.string().min(1).max(160), uri: z.string().max(2000).nullable(), expectedOutcome: z.string().min(1).max(1000) })).max(12),
});

export const researchDataAnalysisSchema = z.object({
  schemaVersion: z.literal("1.0"),
  status: permanentAgentStatusSchema,
  model: z.string().nullable(),
  summary: z.string().min(10).max(1200),
  collectedData: z.array(z.object({
    label: z.string().min(2).max(160),
    value: z.string().min(1).max(3000),
    unit: z.string().max(50).nullable(),
    sourceUrl: z.string().url().nullable(),
    fetchedAt: z.string().datetime().nullable(),
    relevance: z.string().min(3).max(500),
  })).max(30),
  findings: z.array(z.object({
    title: z.string().min(3).max(160),
    analysis: z.string().min(5).max(1200),
    supportingDataLabels: z.array(z.string().min(1).max(160)).max(12),
    confidence: z.number().min(0).max(1),
  })).max(12),
  sources: z.array(z.object({
    title: z.string().min(2).max(200),
    url: z.string().url(),
    supports: z.string().min(3).max(500),
  })).max(16),
  dataGaps: z.array(z.string().min(3).max(500)).max(12),
  conflicts: z.array(z.string().min(3).max(500)).max(12),
  confidence: z.number().min(0).max(1),
  escalation: z.object({
    required: z.boolean(),
    reasons: z.array(z.string().min(3).max(500)).max(8),
    specialistCapabilities: z.array(capabilitySchema).max(6),
  }),
  verificationArtifacts: verificationArtifactsSchema,
});

export const technicalExecutionSchema = z.object({
  schemaVersion: z.literal("1.0"),
  status: permanentAgentStatusSchema,
  model: z.string().nullable(),
  summary: z.string().min(10).max(1200),
  artifacts: z.array(z.object({
    name: z.string().min(1).max(200),
    kind: z.enum(["code", "script", "configuration", "data", "patch", "test_specification"]),
    language: z.string().max(80).nullable(),
    content: z.string().min(1).max(16000),
    contentHash: z.string().regex(/^0x[a-f0-9]{64}$/).nullable(),
  })).max(8),
  operations: z.array(z.object({
    kind: z.enum(["api_request", "rpc_request", "data_transformation", "test", "build"]),
    description: z.string().min(3).max(600),
    status: z.enum(["planned", "not_executed", "failed"]),
    evidence: z.string().max(2000).nullable(),
  })).max(16),
  tests: z.array(z.object({
    name: z.string().min(1).max(160),
    status: z.enum(["not_run", "failed"]),
    details: z.string().max(1000),
  })).max(20),
  limitations: z.array(z.string().min(3).max(500)).max(12),
  escalation: z.object({
    required: z.boolean(),
    reasons: z.array(z.string().min(3).max(500)).max(8),
    specialistCapabilities: z.array(capabilitySchema).max(6),
  }),
  verificationArtifacts: verificationArtifactsSchema,
});

export type ResearchDataAnalysis = z.infer<typeof researchDataAnalysisSchema>;
export type TechnicalExecution = z.infer<typeof technicalExecutionSchema>;

const groundedSynthesisSectionSchema = z.object({
  heading: z.string().min(3).max(160),
  content: z.string().min(10).max(3000),
  sourceSubtaskIds: z.array(z.string().uuid()).min(1).max(8),
});

export const synthesisContentSchema = z.object({
  title: z.string().min(5).max(200),
  executiveSummary: z.string().min(10).max(1800),
  sections: z.array(groundedSynthesisSectionSchema).max(12),
  keyFindings: z.array(z.object({
    finding: z.string().min(5).max(900),
    importance: z.enum(["low", "medium", "high", "critical"]),
    sourceSubtaskIds: z.array(z.string().uuid()).min(1).max(8),
  })).max(16),
  conflicts: z.array(z.object({
    description: z.string().min(5).max(900),
    sourceSubtaskIds: z.array(z.string().uuid()).min(1).max(8),
  })).max(10),
  unresolvedItems: z.array(z.object({
    description: z.string().min(5).max(900),
    subtaskId: z.string().uuid().nullable(),
    reason: z.string().min(3).max(600),
  })).max(16),
  recommendations: z.array(z.object({
    action: z.string().min(5).max(700),
    rationale: z.string().min(5).max(900),
    sourceSubtaskIds: z.array(z.string().uuid()).min(1).max(8),
  })).max(12),
});

export const taskSynthesisSchema = z.object({
  schemaVersion: z.literal("1.0"),
  taskId: z.string().uuid(),
  status: synthesisStatusSchema,
  mode: z.enum(["ai", "deterministic"]),
  model: z.string().nullable(),
  content: synthesisContentSchema,
  approvedSources: z.array(z.object({
    subtaskId: z.string().uuid(),
    capability: capabilitySchema,
    agentName: z.string().min(1).max(160),
    deliverableHash: z.string().regex(/^0x[a-f0-9]{64}$/),
    trustScore: z.number().min(0).max(1),
  })).max(8),
  contentHash: z.string().regex(/^0x[a-f0-9]{64}$/),
  completedAt: z.string().datetime(),
});

export type SynthesisContent = z.infer<typeof synthesisContentSchema>;
export type TaskSynthesis = z.infer<typeof taskSynthesisSchema>;

export const riskDecisionSchema = z.object({
  schemaVersion: z.literal("1.0"),
  policyVersion: z.literal("1.0"),
  taskId: z.string().uuid(),
  subtaskId: z.string().uuid(),
  agentId: z.string().uuid(),
  action: z.enum(["allow", "block", "human_review"]),
  riskScore: z.number().int().min(0).max(100),
  checks: z.array(z.object({
    checkId: z.string().regex(/^[a-z][a-z0-9-]{1,59}$/),
    outcome: riskCheckOutcomeSchema,
    severity: z.enum(["info", "warning", "blocker"]),
    explanation: z.string().min(3).max(500),
    actual: z.string().max(300).nullable(),
    limit: z.string().max(300).nullable(),
  })).min(1).max(20),
  policySnapshot: z.object({
    settlementMode: z.enum(["simulation", "testnet"]),
    settlementNetwork: z.literal("base-sepolia"),
    allowedCurrencies: z.array(z.enum(["TEST_USDC", "TEST_EURC"])).min(1).max(2),
    maxTaskBudget: z.number().positive(),
    maxEscrowHours: z.number().positive(),
    minimumReputation: z.number().min(0).max(1),
    maxSingleAgentShare: z.number().min(0).max(1),
    maxExternalCommitmentShare: z.number().min(0).max(1),
  }),
  summary: z.string().min(5).max(600),
  createdAt: z.string().datetime(),
});

export type RiskDecision = z.infer<typeof riskDecisionSchema>;

export const evidenceItemSchema = z.object({
  kind: z.enum(["url", "rpc", "artifact", "test", "statement"]),
  label: z.string().min(1).max(160),
  uri: z.string().max(2000).nullable(),
  value: z.string().max(4000).nullable(),
});

export const deliverableSchema = z.object({
  schemaVersion: z.literal("1.0"),
  subtaskId: z.string().uuid(),
  agentId: z.string().uuid(),
  capability: capabilitySchema,
  output: z.record(z.string(), z.unknown()),
  evidence: z.array(evidenceItemSchema).max(30),
  contentHash: z.string().regex(/^0x[a-f0-9]{64}$/),
  submittedAt: z.string().datetime(),
});

export const trustDecisionSchema = z.object({
  approved: z.boolean(),
  score: z.number().min(0).max(1),
  checks: z.array(z.object({
    name: z.string().min(2).max(100),
    passed: z.boolean(),
    explanation: z.string().min(3).max(400),
  })).min(1).max(12),
  paymentRecommendation: z.enum(["release", "hold", "human_review"]),
  approvalRating: z.object({
    total: z.number().int().min(0).max(100),
    threshold: z.number().int().min(0).max(100),
    components: z.object({
      verification: z.number().int().min(0).max(100),
      evidenceConfidence: z.number().int().min(0).max(100),
      completeness: z.number().int().min(0).max(100),
    }),
    hardBlockers: z.array(z.object({
      code: z.string().regex(/^[a-z][a-z0-9_]{2,79}$/),
      message: z.string().min(3).max(400),
    })).max(20),
    warnings: z.array(z.string().min(3).max(400)).max(20),
  }).optional(),
  summary: z.string().min(5).max(600),
}).superRefine((decision, context) => {
  if (decision.approved !== (decision.paymentRecommendation === "release")) {
    context.addIssue({
      code: "custom",
      path: ["paymentRecommendation"],
      message: "Only an approved Trust decision may recommend release",
    });
  }
  if (decision.approvalRating && decision.approved && decision.approvalRating.hardBlockers.length > 0) {
    context.addIssue({
      code: "custom",
      path: ["approvalRating", "hardBlockers"],
      message: "An approved Trust decision cannot contain hard blockers",
    });
  }
});

export const verificationCheckSchema = z.object({
  checkId: z.string().regex(/^[a-z][a-z0-9-]{1,59}$/),
  level: verificationLevelSchema,
  branch: validatorBranchSchema,
  capability: capabilitySchema,
  description: z.string().min(5).max(400),
  required: z.boolean(),
  critical: z.boolean(),
  method: verificationMethodSchema,
});

export const verificationPlanSchema = z.object({
  schemaVersion: z.literal("1.0"),
  subtaskId: z.string().uuid(),
  deliverableType: deliverableTypeSchema,
  checks: z.array(verificationCheckSchema).min(2).max(12),
  approvalPolicy: z.object({
    allCriticalChecksMustPass: z.boolean(),
    minimumScore: z.number().min(0).max(1),
    unknownCriticalCheck: z.literal("hold"),
    disagreement: z.enum(["third_validator", "human_review"]),
  }),
  planHash: z.string().regex(/^0x[a-f0-9]{64}$/),
  createdAt: z.string().datetime(),
});

export const validatorManifestSchema = z.object({
  validatorId: z.string().regex(/^[a-z][a-z0-9-]{2,79}$/),
  name: z.string().min(3).max(120),
  branch: validatorBranchSchema,
  capabilities: z.array(capabilitySchema).min(1).max(12),
  mode: z.enum(["deterministic", "live", "hybrid"]),
  tools: z.array(z.string().min(1).max(100)).max(12),
  independent: z.literal(true),
});

export const validatorVerdictSchema = z.object({
  schemaVersion: z.literal("1.0"),
  subtaskId: z.string().uuid(),
  checkId: z.string().regex(/^[a-z][a-z0-9-]{1,59}$/),
  validatorId: z.string().regex(/^[a-z][a-z0-9-]{2,79}$/),
  capability: capabilitySchema,
  level: verificationLevelSchema,
  branch: validatorBranchSchema,
  status: validatorVerdictStatusSchema,
  score: z.number().min(0).max(1),
  critical: z.boolean(),
  findings: z.array(z.object({
    severity: z.enum(["info", "warning", "critical"]),
    message: z.string().min(3).max(600),
  })).max(12),
  evidence: z.array(evidenceItemSchema).max(20),
  confidence: z.number().min(0).max(1),
  completedAt: z.string().datetime(),
});

export type Deliverable = z.infer<typeof deliverableSchema>;
export type TrustDecision = z.infer<typeof trustDecisionSchema>;
export type VerificationPlan = z.infer<typeof verificationPlanSchema>;
export type VerificationCheck = z.infer<typeof verificationCheckSchema>;
export type VerificationLevel = z.infer<typeof verificationLevelSchema>;
export type ValidatorManifest = z.infer<typeof validatorManifestSchema>;
export type ValidatorVerdict = z.infer<typeof validatorVerdictSchema>;

export interface TaskDetail extends Task {
  managerRun: ManagerRun | null;
  subtasks: Subtask[];
  synthesis: TaskSynthesis | null;
  settlements: EscrowSettlement[];
  events: TaskEvent[];
}

export interface ApiError {
  error: string;
  details?: unknown;
}
