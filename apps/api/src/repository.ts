import { createHash, randomUUID } from "node:crypto";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import type {
  Agent,
  Capability,
  CreateTaskInput,
  Deliverable,
  DemoTreasurySnapshot,
  EscrowSettlement,
  HumanEscalation,
  HumanEscalationCategory,
  HumanEscalationSeverity,
  HumanOversightState,
  HumanResolutionAction,
  ManagerRun,
  RiskDecision,
  Subtask,
  Task,
  TaskDetail,
  TaskEvent,
  TaskStatus,
  TaskSynthesis,
  TrustDecision,
  ValidatorVerdict,
  VerificationPlan,
  VerificationMethod,
} from "@pandamesh/shared";
import type { ManagerPlanResult } from "./manager.js";
import type { MarketAgentExecution } from "./market.js";
import type { OnchainAgentExecution } from "./onchain.js";
import { loadMarketplaceCatalog } from "./marketplace-catalog.js";
import { calculateReputation, type ReputationObservation, type ReputationOutcome } from "./reputation.js";
import {
  orderedMerkleRoot,
  protocolHash,
  sha256Content,
  signSimulationCommitment,
  SIMULATION_PROTOCOL_VERSION,
  verifySimulationCommitment,
} from "./simulation-crypto.js";

type InterruptedTaskStatus = "Planning" | "Hiring" | "Working" | "Validating" | "Paid";

interface TaskRow {
  id: string; objective: string; expected_result: string | null; context: Record<string, unknown>; constraints: string[];
  network: Task["network"]; contract_address: string | null; budget: string; currency: Task["currency"];
  deadline: Date | null; risk_profile: Task["riskProfile"]; status: TaskStatus; created_at: Date; updated_at: Date;
}

interface SubtaskRow {
  id: string; task_id: string; plan_key: string; capability: Capability; title: string; objective: string;
  priority: number; max_budget: string; inputs: Subtask["inputs"]; dependencies: string[]; required_outputs: string[];
  acceptance_criteria: string[]; verification_methods: VerificationMethod[]; delegation_policy: Subtask["delegationPolicy"];
  status: Subtask["status"]; agent_id: string | null; result: Record<string, unknown> | null;
  agent_name?: string | null; agent_source?: Agent["source"] | null; agreed_price?: string | null;
  created_at: Date; updated_at: Date;
}

interface ManagerRunRow {
  id: string; task_id: string; mode: ManagerRun["mode"]; model: string | null; goal_summary: string; strategy: string;
  budget_reserve: string; assumptions: string[]; attempts: number; created_at: Date;
}

interface TaskEventRow { id: number; task_id: string; event_type: string; message: string; metadata: Record<string, unknown>; created_at: Date; }

interface AgentRow {
  id: string; name: string; description: string; capabilities: Capability[]; input_schema: string; output_schema: string;
  verification_methods: VerificationMethod[]; tools: string[]; executor_kind: Agent["executorKind"]; source: Agent["source"];
  can_delegate: boolean; price: string; expected_seconds: number; reputation: string; wallet_address: string | null; active: boolean;
  registry_chain_id: number | null; registry_address: string | null; registry_agent_id: string | null;
  owner_address: string | null; profile_uri: string | null; profile_hash: string | null; indexed_block: string | null;
}

interface RegistryIndexStateRow {
  chain_id: number; registry_address: string; deployment_block: string; last_indexed_block: string | null;
  last_indexed_block_hash: string | null; updated_at: Date;
}

interface LocalReputationRow {
  outcome: ReputationOutcome; validator_score: string | null; approval_rating: number | null;
  amount: string; expected_seconds: number; started_at: Date | null; delivered_at: Date | null;
  disputed: boolean; chain_job_id: string | null;
}

interface IndexedReputationRow {
  job_id: string; outcome: Exclude<ReputationOutcome, "pending" | "disputed" | "failed">;
  validator_score: number; amount: string;
}

interface ValidationRow { subtask_id: string; details: TrustDecision; }
interface DeliverableRow { subtask_id: string; content_hash: string; }
interface VerificationPlanRow { subtask_id: string; plan: VerificationPlan; }
interface ValidatorVerdictRow { subtask_id: string; verdict: ValidatorVerdict; }
interface TaskSynthesisRow { report: TaskSynthesis; }
interface RiskDecisionRow { subtask_id: string; decision: RiskDecision; }
interface EscrowSettlementRow {
  id: string; task_id: string; subtask_id: string; assignment_id: string; job_id: string;
  protocol_version: "2.0";
  mode: "testnet"; network: "base-sepolia"; chain_id: 84532; currency: "TEST_USDC";
  token_address: string; escrow_address: string; payer_address: string; agent_address: string;
  agent_registry_address: string; registry_agent_id: string; capability_hash: string;
  amount: string; amount_raw: string; state: EscrowSettlement["state"];
  verification_plan_hash: string; agent_profile_hash: string; job_commitment: string; deliverable_hash: string | null;
  submission_root: string | null; verdict_hash: string | null; manager_summary_hash: string | null;
  finalization_root: string | null; transactions: EscrowSettlement["transactions"];
  created_at: Date; updated_at: Date;
}

interface DemoTreasuryAccountRow {
  currency: Task["currency"];
  initial_balance: string;
  available_balance: string;
  locked_balance: string;
  paid_balance: string;
}

interface DemoEscrowRow {
  id: string; task_id: string; subtask_id: string; assignment_id: string; agent_id: string;
  agent_name: string; agent_address: string; amount: string; currency: Task["currency"];
  state: "Locked" | "Submitted" | "Held" | "Disputed" | "Released" | "Refunded";
  job_id: string; protocol_version: "1.0" | "2.0"; verification_plan_hash: string;
  assignment_hash: string | null; capability_hash: string | null; agent_profile_hash: string | null; job_commitment: string | null;
  deliverable_hash: string | null; evidence_root: string | null; artifact_root: string | null; attempts_root: string | null;
  submission_root: string | null; agent_signer_address: string | null; agent_signature: string | null;
  verdict_hash: string | null; verdict_root: string | null; manager_summary_hash: string | null; finalization_root: string | null;
  trust_signer_address: string | null; trust_signature: string | null;
  validator_attestations: Array<{ validatorId: string; verdictHash: string; signer: string; signature: string }>;
  attempt_count?: number;
  dispute_reason_hash: string | null; resolution_hash: string | null;
  failure_reason: string | null; deadline: Date; created_at: Date; updated_at: Date;
}

interface DemoLedgerRow {
  id: string; escrow_id: string; task_id: string; action: DemoTreasurySnapshot["ledger"][number]["action"];
  protocol_version: "1.0" | "2.0"; commitment_hash: string | null; simulated: true;
  amount: string; currency: Task["currency"]; from_account: string; to_account: string;
  transaction_hash: string; block_number: string; created_at: Date;
}

interface SimulationAttemptRow {
  attempt_number: number; deliverable_hash: string; evidence_root: string; artifact_root: string;
  attempt_commitment: string; signer_address: string; signature: string; created_at: Date;
}

interface HumanEscalationRow {
  id: string; dedupe_key: string; task_id: string | null; subtask_id: string | null; escrow_id: string | null;
  category: HumanEscalationCategory; severity: HumanEscalationSeverity; status: HumanEscalation["status"];
  title: string; summary: string; evidence: Record<string, unknown>; suggested_actions: HumanResolutionAction[];
  resolution_action: HumanResolutionAction | null; resolution_note: string | null; created_at: Date;
  acknowledged_at: Date | null; resolved_at: Date | null;
}

export interface ExternalSettlementCandidate {
  assignmentId: string;
  subtaskId: string;
  agentId: string;
  agentName: string;
  agentAddress: string;
  amount: number;
  verificationPlanHash: string;
  registryAgentId: string | null;
  registryAddress: string | null;
  profileHash: string | null;
  capability: Capability;
}

export interface IndexedAgentProfile {
  name: string;
  description: string;
  inputSchema: string;
  outputSchema: string;
  verificationMethods: VerificationMethod[];
  tools: string[];
  executorKind: Agent["executorKind"];
  canDelegate: boolean;
  expectedSeconds: number;
}

export interface RegistryIndexState {
  chainId: number;
  registryAddress: string;
  deploymentBlock: number;
  lastIndexedBlock: number | null;
  lastIndexedBlockHash: string | null;
}

const registeredAgents: Agent[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "PandaMesh Market Agent",
    description: "Contract-address-matched market, liquidity, volume, and price evidence.",
    capabilities: ["crypto.market-analysis"], inputSchema: "evm-token-context-v1", outputSchema: "market-analysis-v1",
    verificationMethods: ["schema_validation", "source_replay"], tools: ["GeckoTerminal"], executorKind: "market", source: "catalog", canDelegate: false,
    price: 6, expectedSeconds: 20, reputation: 0.82, walletAddress: "0x1000000000000000000000000000000000000101", active: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Chain Lens",
    description: "EVM contract state, ownership, supply, proxy, holders, and event evidence.",
    capabilities: ["evm.onchain-analysis"], inputSchema: "evm-token-context-v1", outputSchema: "onchain-analysis-v1",
    verificationMethods: ["schema_validation", "source_replay"], tools: ["EVM JSON-RPC", "Etherscan"], executorKind: "onchain", source: "catalog", canDelegate: false,
    price: 8, expectedSeconds: 30, reputation: 0.87, walletAddress: "0x1000000000000000000000000000000000000102", active: true,
  },
  {
    id: "44444444-4444-4444-8444-444444444444",
    name: "Research & Data Analyst",
    description: "Permanent internal agent limited to relevant data collection and analysis.",
    capabilities: ["general.research-data", "general.web-research"], inputSchema: "bounded-research-assignment-v1", outputSchema: "research-data-analysis-v1",
    verificationMethods: ["schema_validation", "source_replay", "ai_review"], tools: ["web_search"], executorKind: "research_data", source: "internal", canDelegate: false,
    price: 0, expectedSeconds: 60, reputation: 0.8, walletAddress: null, active: true,
  },
  {
    id: "55555555-5555-4555-8555-555555555555",
    name: "Technical Executor",
    description: "Permanent internal agent for bounded code, scripts, configuration, transformations, API/RPC definitions, and test specifications.",
    capabilities: ["software.implementation", "software.api-integration", "data.transformation", "evm.rpc-operation"], inputSchema: "bounded-technical-assignment-v1", outputSchema: "technical-execution-v1",
    verificationMethods: ["schema_validation", "automated_tests", "human_review"], tools: ["artifact_generation"], executorKind: "technical", source: "internal", canDelegate: false,
    price: 0, expectedSeconds: 75, reputation: 0.8, walletAddress: null, active: true,
  },
];

export class Repository {
  constructor(private readonly db: PGlite) {}

  async seedAgents(): Promise<void> {
    for (const agent of registeredAgents) await this.upsertAgent(agent);
    for (const entry of await loadMarketplaceCatalog()) {
      const id = catalogAgentUuid(entry.profile.slug);
      await this.upsertAgent({
        id,
        name: entry.profile.name,
        description: entry.profile.description,
        capabilities: entry.capabilities.map((capability) => capability.name),
        inputSchema: entry.profile.inputSchema,
        outputSchema: entry.profile.outputSchema,
        verificationMethods: entry.profile.verificationMethods,
        tools: entry.profile.tools,
        executorKind: entry.profile.executorKind,
        source: "catalog",
        canDelegate: entry.profile.canDelegate,
        price: entry.capabilities[0]!.price,
        expectedSeconds: entry.profile.expectedSeconds,
        reputation: 0.7,
        walletAddress: syntheticWallet(id),
        active: true,
      });
      for (const capability of entry.capabilities) {
        await this.db.query(
          "UPDATE agent_capability_listings SET price=$3 WHERE agent_id=$1 AND capability=$2",
          [id, capability.name, capability.price],
        );
      }
    }
    await this.db.query("UPDATE agents SET active=FALSE WHERE source='discovered'");
  }

  async listAgents(): Promise<Agent[]> {
    const result = await this.db.query<AgentRow>("SELECT * FROM agents WHERE active = TRUE ORDER BY source = 'internal' DESC, reputation DESC, name");
    return Promise.all(result.rows.map((row) => this.mapAgentWithReputation(row)));
  }

  async createTask(input: CreateTaskInput): Promise<Task> {
    const id = randomUUID();
    const context = input.context ?? {};
    const contextNetwork = context.network === "ethereum" || context.network === "base" ? context.network : null;
    const contextAddress = typeof context.contractAddress === "string" && /^0x[a-fA-F0-9]{40}$/.test(context.contractAddress) ? context.contractAddress : null;
    const network = input.network ?? contextNetwork;
    const contractAddress = input.contractAddress ?? contextAddress;
    const normalizedContext = { ...context, ...(network ? { network } : {}), ...(contractAddress ? { contractAddress } : {}) };
    const result = await this.db.query<TaskRow>(
      `INSERT INTO tasks
        (id, objective, expected_result, context, constraints, network, contract_address, budget, currency, deadline, risk_profile, status)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, $9, $10, $11, 'Created') RETURNING *`,
      [id, input.objective, input.expectedResult ?? null, JSON.stringify(normalizedContext), JSON.stringify(input.constraints ?? []), network, contractAddress, input.budget, input.currency, input.deadline ?? null, input.riskProfile],
    );
    await this.addEvent(id, "task.created", "Universal task request created", { objective: input.objective, expectedResult: input.expectedResult ?? null, context: normalizedContext, budget: input.budget, currency: input.currency });
    return mapTask(result.rows[0]!);
  }

  async listTasks(): Promise<Task[]> {
    const result = await this.db.query<TaskRow>("SELECT * FROM tasks ORDER BY created_at DESC");
    return result.rows.map(mapTask);
  }

  async listInterruptedTasks(): Promise<Array<{ id: string; status: InterruptedTaskStatus }>> {
    const result = await this.db.query<{ id: string; status: InterruptedTaskStatus }>(
      "SELECT id,status FROM tasks WHERE status IN ('Planning','Hiring','Working','Validating','Paid') ORDER BY created_at",
    );
    return result.rows;
  }

  async getTask(id: string): Promise<TaskDetail | null> {
    const taskResult = await this.db.query<TaskRow>("SELECT * FROM tasks WHERE id = $1", [id]);
    const task = taskResult.rows[0];
    if (!task) return null;
    const [subtasksResult, eventsResult, managerRunResult, validationsResult, deliverablesResult, plansResult, verdictsResult, synthesisResult, riskResult, settlementsResult] = await Promise.all([
      this.db.query<SubtaskRow>(
        `SELECT s.*, a.name AS agent_name, a.source AS agent_source, ass.agreed_price
         FROM subtasks s LEFT JOIN agents a ON a.id = s.agent_id LEFT JOIN assignments ass ON ass.subtask_id = s.id
         WHERE s.task_id = $1 ORDER BY s.priority, s.created_at`, [id]),
      this.db.query<TaskEventRow>("SELECT * FROM task_events WHERE task_id = $1 ORDER BY id", [id]),
      this.db.query<ManagerRunRow>("SELECT * FROM manager_runs WHERE task_id = $1 ORDER BY created_at DESC LIMIT 1", [id]),
      this.db.query<ValidationRow>(`SELECT v.subtask_id, v.details FROM validations v JOIN subtasks s ON s.id = v.subtask_id WHERE s.task_id = $1 AND v.validator_type = 'trust_agent' ORDER BY v.created_at`, [id]),
      this.db.query<DeliverableRow>(`SELECT d.subtask_id, d.content_hash FROM deliverables d JOIN subtasks s ON s.id = d.subtask_id WHERE s.task_id = $1`, [id]),
      this.db.query<VerificationPlanRow>(`SELECT p.subtask_id, p.plan FROM verification_plans p JOIN subtasks s ON s.id = p.subtask_id WHERE s.task_id = $1`, [id]),
      this.db.query<ValidatorVerdictRow>(`SELECT v.subtask_id, v.verdict FROM validator_verdicts v JOIN subtasks s ON s.id = v.subtask_id WHERE s.task_id = $1 ORDER BY v.created_at`, [id]),
      this.db.query<TaskSynthesisRow>(`SELECT report FROM task_syntheses WHERE task_id = $1`, [id]),
      this.db.query<RiskDecisionRow>(
        `SELECT r.subtask_id, r.decision FROM risk_decisions r JOIN subtasks s ON s.id = r.subtask_id
         WHERE s.task_id = $1 ORDER BY (r.agent_id = s.agent_id) ASC, r.created_at`,
        [id],
      ),
      this.db.query<EscrowSettlementRow>("SELECT * FROM escrow_settlements WHERE task_id = $1 ORDER BY created_at", [id]),
    ]);
    const trust = new Map(validationsResult.rows.map((row) => [row.subtask_id, row.details]));
    const hashes = new Map(deliverablesResult.rows.map((row) => [row.subtask_id, row.content_hash]));
    const plans = new Map(plansResult.rows.map((row) => [row.subtask_id, row.plan]));
    const riskDecisions = new Map<string, RiskDecision>();
    for (const row of riskResult.rows) riskDecisions.set(row.subtask_id, row.decision);
    const verdicts = new Map<string, ValidatorVerdict[]>();
    for (const row of verdictsResult.rows) verdicts.set(row.subtask_id, [...(verdicts.get(row.subtask_id) ?? []), row.verdict]);
    return {
      ...mapTask(task),
      managerRun: managerRunResult.rows[0] ? mapManagerRun(managerRunResult.rows[0]) : null,
      subtasks: subtasksResult.rows.map((row) => mapSubtask(row, hashes.get(row.id) ?? null, trust.get(row.id) ?? null, plans.get(row.id) ?? null, verdicts.get(row.id) ?? [], riskDecisions.get(row.id) ?? null)),
      synthesis: synthesisResult.rows[0]?.report ?? null,
      settlements: settlementsResult.rows.map(mapEscrowSettlement),
      events: eventsResult.rows.map(mapTaskEvent),
    };
  }

  async getSubtask(id: string): Promise<Subtask | null> {
    const result = await this.db.query<SubtaskRow>(
      `SELECT s.*, a.name AS agent_name, a.source AS agent_source, ass.agreed_price
       FROM subtasks s LEFT JOIN agents a ON a.id = s.agent_id LEFT JOIN assignments ass ON ass.subtask_id = s.id WHERE s.id = $1`, [id]);
    return result.rows[0] ? mapSubtask(result.rows[0], null, null, null, [], null) : null;
  }

  async getAgent(id: string): Promise<Agent | null> {
    const result = await this.db.query<AgentRow>("SELECT * FROM agents WHERE id = $1", [id]);
    return result.rows[0] ? this.mapAgentWithReputation(result.rows[0]) : null;
  }

  async listExternalSettlementCandidates(taskId: string): Promise<ExternalSettlementCandidate[]> {
    const result = await this.db.query<{
      assignment_id: string; subtask_id: string; agent_id: string; agent_name: string;
      wallet_address: string | null; agreed_price: string; plan_hash: string | null; capability: Capability;
      registry_agent_id: string | null; registry_address: string | null; profile_hash: string | null;
    }>(
      `SELECT ass.id AS assignment_id, s.id AS subtask_id, ag.id AS agent_id,
              ag.name AS agent_name, ag.wallet_address, ass.agreed_price, vp.plan_hash,
              ass.settlement_capability AS capability,
              ag.registry_agent_id, ag.registry_address, ag.profile_hash
       FROM assignments ass
       JOIN subtasks s ON s.id = ass.subtask_id
       JOIN agents ag ON ag.id = ass.agent_id
       LEFT JOIN verification_plans vp ON vp.subtask_id = s.id
       WHERE s.task_id = $1 AND ag.source <> 'internal'
       ORDER BY s.priority, s.created_at`,
      [taskId],
    );
    return result.rows.map((row) => {
      if (!row.wallet_address) throw new Error(`External agent ${row.agent_id} has no payout wallet`);
      if (!row.plan_hash) throw new Error(`Subtask ${row.subtask_id} has no frozen verification plan`);
      return {
        assignmentId: row.assignment_id,
        subtaskId: row.subtask_id,
        agentId: row.agent_id,
        agentName: row.agent_name,
        agentAddress: row.wallet_address,
        amount: Number(row.agreed_price),
        verificationPlanHash: row.plan_hash,
        registryAgentId: row.registry_agent_id,
        registryAddress: row.registry_address,
        profileHash: row.profile_hash,
        capability: row.capability,
      };
    });
  }

  async getEscrowSettlementBySubtask(subtaskId: string): Promise<EscrowSettlement | null> {
    const result = await this.db.query<EscrowSettlementRow>("SELECT * FROM escrow_settlements WHERE subtask_id = $1", [subtaskId]);
    return result.rows[0] ? mapEscrowSettlement(result.rows[0]) : null;
  }

  async saveEscrowSettlement(settlement: EscrowSettlement): Promise<void> {
    await this.db.query(
      `INSERT INTO escrow_settlements
        (id,task_id,subtask_id,assignment_id,job_id,protocol_version,mode,network,chain_id,currency,token_address,escrow_address,agent_registry_address,registry_agent_id,payer_address,agent_address,amount,amount_raw,state,verification_plan_hash,capability_hash,agent_profile_hash,job_commitment,deliverable_hash,submission_root,verdict_hash,manager_summary_hash,finalization_root,transactions,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29::jsonb,$30,$31)
       ON CONFLICT (subtask_id) DO UPDATE SET
         state=EXCLUDED.state,deliverable_hash=EXCLUDED.deliverable_hash,submission_root=EXCLUDED.submission_root,
         verdict_hash=EXCLUDED.verdict_hash,manager_summary_hash=EXCLUDED.manager_summary_hash,finalization_root=EXCLUDED.finalization_root,
         transactions=EXCLUDED.transactions,updated_at=EXCLUDED.updated_at`,
      [settlement.id, settlement.taskId, settlement.subtaskId, settlement.assignmentId, settlement.jobId,
        settlement.protocolVersion, settlement.mode, settlement.network, settlement.chainId, settlement.currency, settlement.tokenAddress,
        settlement.escrowAddress, settlement.agentRegistryAddress, settlement.registryAgentId, settlement.payerAddress, settlement.agentAddress, settlement.amount,
        settlement.amountRaw, settlement.state, settlement.verificationPlanHash, settlement.capabilityHash, settlement.agentProfileHash,
        settlement.jobCommitment, settlement.deliverableHash, settlement.submissionRoot, settlement.verdictHash,
        settlement.managerSummaryHash, settlement.finalizationRoot, JSON.stringify(settlement.transactions),
      settlement.createdAt, settlement.updatedAt],
    );
    await this.db.query(
      "UPDATE agent_reputation_records SET chain_job_id=$2,updated_at=NOW() WHERE assignment_id=$1",
      [settlement.assignmentId, settlement.jobId],
    );
  }

  async recordOnchainPayment(settlement: EscrowSettlement): Promise<void> {
    const lastTransaction = [...settlement.transactions].reverse().find((item) => item.action === "finalize" || item.action === "release" || item.action === "hold");
    await this.db.query(
      `INSERT INTO payments (id, task_id, assignment_id, amount, currency, status, transaction_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (assignment_id) WHERE assignment_id IS NOT NULL DO UPDATE SET
         status=EXCLUDED.status,transaction_hash=EXCLUDED.transaction_hash`,
      [randomUUID(), settlement.taskId, settlement.assignmentId, settlement.amount, settlement.currency,
        settlement.state, lastTransaction?.transactionHash ?? null],
    );
  }

  async prepareDemoEscrows(taskId: string): Promise<void> {
    const task = await this.getTask(taskId);
    if (!task) throw new Error("Task not found while preparing demo escrow");
    const candidates = await this.listExternalSettlementCandidates(taskId);
    const deadline = demoEscrowDeadline(task);
    for (const candidate of candidates) {
      const existing = await this.db.query<{ id: string }>("SELECT id FROM demo_escrows WHERE assignment_id=$1", [candidate.assignmentId]);
      if (existing.rows[0]) continue;
      const escrowId = randomUUID();
      const demoJobId = demoHash(`job:${candidate.assignmentId}`);
      const subtask = task.subtasks.find((item) => item.id === candidate.subtaskId);
      if (!subtask) throw new Error(`Subtask ${candidate.subtaskId} is missing from task ${taskId}`);
      const assignmentHash = protocolHash({
        taskId, subtaskId: subtask.id, assignmentId: candidate.assignmentId, objective: subtask.objective,
        requiredOutputs: subtask.requiredOutputs, acceptanceCriteria: subtask.acceptanceCriteria,
        amount: candidate.amount, currency: task.currency, deadline,
      });
      const capabilityHash = protocolHash({ capability: candidate.capability });
      const agentProfileHash = candidate.profileHash ?? protocolHash({
        agentId: candidate.agentId, agentName: candidate.agentName, payoutAddress: candidate.agentAddress,
      });
      const jobCommitment = protocolHash({
        protocolVersion: SIMULATION_PROTOCOL_VERSION, jobId: demoJobId, assignmentHash, capabilityHash,
        agentProfileHash, verificationPlanHash: candidate.verificationPlanHash,
      });
      await this.db.transaction(async (transaction) => {
        const balance = await transaction.query<{ available_balance: string }>(
          `UPDATE demo_treasury_accounts
           SET available_balance=available_balance-$2,locked_balance=locked_balance+$2,updated_at=NOW()
           WHERE currency=$1 AND available_balance >= $2 RETURNING available_balance`,
          [task.currency, candidate.amount],
        );
        if (!balance.rows[0]) throw new Error(`Demo treasury has insufficient ${task.currency} for ${candidate.amount}`);
        await transaction.query(
          `INSERT INTO demo_escrows
            (id,task_id,subtask_id,assignment_id,agent_id,agent_name,agent_address,amount,currency,state,job_id,
             protocol_version,verification_plan_hash,assignment_hash,capability_hash,agent_profile_hash,job_commitment,deadline)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'Locked',$10,'2.0',$11,$12,$13,$14,$15,$16)`,
          [escrowId, taskId, candidate.subtaskId, candidate.assignmentId, candidate.agentId, candidate.agentName,
            candidate.agentAddress, candidate.amount, task.currency, demoJobId, candidate.verificationPlanHash,
            assignmentHash, capabilityHash, agentProfileHash, jobCommitment, deadline],
        );
        await insertDemoLedger(transaction, {
          escrowId, taskId, action: "start", amount: candidate.amount, currency: task.currency, commitmentHash: jobCommitment,
          fromAccount: "PandaMesh Demo Treasury", toAccount: `Escrow ${demoJobId.slice(0, 10)}`,
        });
      });
      await this.addEvent(taskId, "demo_protocol.job_started", `${candidate.amount} ${task.currency} locked and assignment committed in simulated transaction 1/3`, {
        subtaskId: candidate.subtaskId, escrowId, jobId: demoJobId, jobCommitment, simulation: true, protocolVersion: SIMULATION_PROTOCOL_VERSION,
      });
    }
  }

  async submitDemoEscrow(taskId: string, deliverable: Deliverable): Promise<void> {
    const result = await this.db.query<DemoEscrowRow>("SELECT * FROM demo_escrows WHERE subtask_id=$1", [deliverable.subtaskId]);
    const escrow = result.rows[0];
    if (!escrow) return;
    if (escrow.deliverable_hash === deliverable.contentHash) return;
    if (escrow.state !== "Locked") throw new Error(`Demo escrow ${escrow.id} cannot accept a result in ${escrow.state}`);
    const attempts = await this.db.query<SimulationAttemptRow>(
      "SELECT * FROM simulation_delivery_attempts WHERE subtask_id=$1 ORDER BY attempt_number", [deliverable.subtaskId],
    );
    const selectedAttempt = attempts.rows.find((attempt) => attempt.deliverable_hash === deliverable.contentHash);
    if (!selectedAttempt) throw new Error("Final deliverable has no signed simulation attempt");
    const attemptsRoot = orderedMerkleRoot(attempts.rows.map((attempt) => attempt.attempt_commitment));
    const submissionRoot = protocolHash({
      protocolVersion: SIMULATION_PROTOCOL_VERSION, jobId: escrow.job_id, deliverableHash: deliverable.contentHash,
      evidenceRoot: selectedAttempt.evidence_root, artifactRoot: selectedAttempt.artifact_root, attemptsRoot,
    });
    const agentSignature = await signSimulationCommitment({
      role: "agent-submission", identity: escrow.agent_id, jobId: escrow.job_id, commitment: submissionRoot, nonce: attempts.rows.length,
    });
    if (!verifySimulationCommitment({ role: "agent-submission", jobId: escrow.job_id, commitment: submissionRoot,
      signature: agentSignature, expectedSigner: agentSignature.signer })) throw new Error("Simulated agent signature verification failed");
    await this.db.transaction(async (transaction) => {
      await transaction.query(
        `UPDATE demo_escrows SET state='Submitted',deliverable_hash=$2,evidence_root=$3,artifact_root=$4,attempts_root=$5,
         submission_root=$6,agent_signer_address=$7,agent_signature=$8,updated_at=NOW() WHERE id=$1`,
        [escrow.id, deliverable.contentHash, selectedAttempt.evidence_root, selectedAttempt.artifact_root, attemptsRoot,
          submissionRoot, agentSignature.signer, agentSignature.signature],
      );
      await insertDemoLedger(transaction, {
        escrowId: escrow.id, taskId, action: "submit", amount: 0, currency: escrow.currency, commitmentHash: submissionRoot,
        fromAccount: escrow.agent_name, toAccount: `Escrow ${escrow.job_id.slice(0, 10)}`,
      });
    });
    await this.addEvent(taskId, "demo_protocol.result_submitted", "Signed deliverable commitment recorded in simulated transaction 2/3", {
      subtaskId: deliverable.subtaskId, escrowId: escrow.id, deliverableHash: deliverable.contentHash,
      evidenceRoot: selectedAttempt.evidence_root, artifactRoot: selectedAttempt.artifact_root, attemptsRoot,
      submissionRoot, agentSigner: agentSignature.signer, simulation: true, protocolVersion: SIMULATION_PROTOCOL_VERSION,
    });
  }

  async finalizeDemoEscrows(taskId: string): Promise<{ released: number; held: number; internal: number }> {
    const task = await this.getTask(taskId);
    if (!task) throw new Error("Task not found while finalizing demo escrow");
    const result = await this.db.query<DemoEscrowRow & { trust_decision: TrustDecision }>(
      `SELECT escrow.*, validation.details AS trust_decision
       FROM demo_escrows escrow
       JOIN validations validation ON validation.subtask_id=escrow.subtask_id AND validation.validator_type='trust_agent'
       WHERE escrow.task_id=$1 AND escrow.state='Submitted'`, [taskId],
    );
    let released = 0;
    let held = 0;
    const summary = await this.db.query<TaskSynthesisRow>("SELECT report FROM task_syntheses WHERE task_id=$1", [taskId]);
    const managerSummaryHash = summary.rows[0]?.report.contentHash ?? sha256Content({ taskId, status: "summary-unavailable" });
    for (const escrow of result.rows) {
      const approved = escrow.trust_decision.approved && escrow.trust_decision.paymentRecommendation === "release";
      const nextState = approved ? "Released" : "Held";
      if (!escrow.submission_root) throw new Error(`Demo escrow ${escrow.id} has no submission root`);
      const verdictRows = await this.db.query<ValidatorVerdictRow>(
        "SELECT subtask_id,verdict FROM validator_verdicts WHERE subtask_id=$1 ORDER BY created_at,validator_id", [escrow.subtask_id],
      );
      const validatorAttestations: DemoEscrowRow["validator_attestations"] = [];
      const attestationCommitments: string[] = [];
      for (const row of verdictRows.rows) {
        const verdictHash = protocolHash(row.verdict);
        const attestationCommitment = protocolHash({ verdictHash, validatorId: row.verdict.validatorId, jobId: escrow.job_id });
        const signed = await signSimulationCommitment({
          role: "validator-verdict", identity: row.verdict.validatorId, jobId: escrow.job_id,
          commitment: attestationCommitment, nonce: row.verdict.level,
        });
        if (!verifySimulationCommitment({ role: "validator-verdict", jobId: escrow.job_id, commitment: attestationCommitment,
          signature: signed, expectedSigner: signed.signer })) throw new Error("Simulated validator signature verification failed");
        validatorAttestations.push({ validatorId: row.verdict.validatorId, verdictHash, signer: signed.signer, signature: signed.signature });
        attestationCommitments.push(protocolHash({ attestationCommitment, signer: signed.signer, signature: signed.signature }));
      }
      const verdictRoot = orderedMerkleRoot(attestationCommitments);
      const finalizationRoot = protocolHash({
        protocolVersion: SIMULATION_PROTOCOL_VERSION, jobId: escrow.job_id, submissionRoot: escrow.submission_root,
        verdictRoot, trustDecision: escrow.trust_decision, managerSummaryHash, settlement: approved ? "release" : "hold",
      });
      const trustSignature = await signSimulationCommitment({
        role: "trust-finalization", identity: "trust-coordinator", jobId: escrow.job_id, commitment: finalizationRoot, nonce: 1,
      });
      if (!verifySimulationCommitment({ role: "trust-finalization", jobId: escrow.job_id, commitment: finalizationRoot,
        signature: trustSignature, expectedSigner: trustSignature.signer })) throw new Error("Simulated Trust signature verification failed");
      await this.db.transaction(async (transaction) => {
        if (approved) {
          const balance = await transaction.query(
            `UPDATE demo_treasury_accounts
             SET locked_balance=locked_balance-$2,paid_balance=paid_balance+$2,updated_at=NOW()
             WHERE currency=$1 AND locked_balance >= $2 RETURNING currency`, [escrow.currency, Number(escrow.amount)],
          );
          if (!balance.rows[0]) throw new Error(`Demo treasury locked balance is inconsistent for ${escrow.id}`);
        }
        await transaction.query(
          `UPDATE demo_escrows SET state=$2,verdict_hash=$3,verdict_root=$3,manager_summary_hash=$4,finalization_root=$5,
           trust_signer_address=$6,trust_signature=$7,validator_attestations=$8::jsonb,updated_at=NOW() WHERE id=$1`,
          [escrow.id, nextState, verdictRoot, managerSummaryHash, finalizationRoot, trustSignature.signer,
            trustSignature.signature, JSON.stringify(validatorAttestations)],
        );
        await insertDemoLedger(transaction, {
          escrowId: escrow.id, taskId, action: "finalize", commitmentHash: finalizationRoot,
          amount: approved ? Number(escrow.amount) : 0, currency: escrow.currency,
          fromAccount: `Escrow ${escrow.job_id.slice(0, 10)}`,
          toAccount: approved ? escrow.agent_address : "Trust hold",
        });
      });
      if (approved) released += 1;
      else held += 1;
      await this.addEvent(taskId, "demo_protocol.finalized",
        approved ? `${escrow.amount} ${escrow.currency} released in simulated transaction 3/3` : `${escrow.amount} ${escrow.currency} held in simulated transaction 3/3`,
        { escrowId: escrow.id, verdictRoot, managerSummaryHash, finalizationRoot, trustSigner: trustSignature.signer,
          settlement: approved ? "release" : "hold", simulation: true, protocolVersion: SIMULATION_PROTOCOL_VERSION });
    }
    const counts = await this.recordApprovedPayments(taskId);
    if (counts.released !== released || counts.held !== held) throw new Error("Demo escrow and payment counts diverged");
    return counts;
  }

  async refundDemoEscrow(escrowId: string): Promise<void> {
    const result = await this.db.query<DemoEscrowRow>("SELECT * FROM demo_escrows WHERE id=$1", [escrowId]);
    const escrow = result.rows[0];
    if (!escrow) throw new Error("Demo escrow not found");
    if (escrow.state !== "Held") throw new Error(`Only a held demo escrow can be refunded; received ${escrow.state}`);
    await this.db.transaction(async (transaction) => {
      const balance = await transaction.query(
        `UPDATE demo_treasury_accounts
         SET locked_balance=locked_balance-$2,available_balance=available_balance+$2,updated_at=NOW()
         WHERE currency=$1 AND locked_balance >= $2 RETURNING currency`, [escrow.currency, Number(escrow.amount)],
      );
      if (!balance.rows[0]) throw new Error(`Demo treasury locked balance is inconsistent for ${escrow.id}`);
      await transaction.query("UPDATE demo_escrows SET state='Refunded',updated_at=NOW() WHERE id=$1", [escrow.id]);
      await insertDemoLedger(transaction, {
        escrowId: escrow.id, taskId: escrow.task_id, action: "refund", amount: Number(escrow.amount), currency: escrow.currency,
        fromAccount: `Escrow ${escrow.job_id.slice(0, 10)}`, toAccount: "PandaMesh Demo Treasury",
      });
    });
    await this.updateReputationByAssignment(escrow.assignment_id, "refunded");
    const escalations = await this.db.query<{ id: string }>("SELECT id FROM human_escalations WHERE escrow_id=$1 AND status <> 'resolved'", [escrow.id]);
    for (const escalation of escalations.rows) await this.resolveHumanEscalation(escalation.id, "refund", "Human returned the held escrow to the treasury.");
    await this.addEvent(escrow.task_id, "demo_escrow.refunded", `${escrow.amount} ${escrow.currency} returned to the simulated treasury`, { escrowId, simulation: true });
  }

  async failDemoEscrows(taskId: string, failure: { phase: string; reason: string; timeout: boolean }): Promise<{ refunded: number; held: number }> {
    const result = await this.db.query<DemoEscrowRow>("SELECT * FROM demo_escrows WHERE task_id=$1 AND state IN ('Locked','Submitted') ORDER BY created_at", [taskId]);
    let refunded = 0;
    let held = 0;
    for (const escrow of result.rows) {
      const failureReason = `${failure.phase}: ${failure.reason}`.slice(0, 1000);
      const failureHash = demoHash(`failure:${escrow.id}:${failureReason}`);
      if (escrow.state === "Locked") {
        await this.db.transaction(async (transaction) => {
          const balance = await transaction.query(
            `UPDATE demo_treasury_accounts
             SET locked_balance=locked_balance-$2,available_balance=available_balance+$2,updated_at=NOW()
             WHERE currency=$1 AND locked_balance >= $2 RETURNING currency`, [escrow.currency, Number(escrow.amount)],
          );
          if (!balance.rows[0]) throw new Error(`Demo treasury locked balance is inconsistent for ${escrow.id}`);
          await transaction.query("UPDATE demo_escrows SET state='Refunded',verdict_hash=$2,failure_reason=$3,updated_at=NOW() WHERE id=$1 AND state='Locked'", [escrow.id, failureHash, failureReason]);
          await insertDemoLedger(transaction, {
            escrowId: escrow.id, taskId, action: "refund", amount: Number(escrow.amount), currency: escrow.currency,
            fromAccount: `Escrow ${escrow.job_id.slice(0, 10)}`, toAccount: failure.timeout ? "Timeout refund" : "Failure refund",
          });
        });
        await this.updateReputationByAssignment(escrow.assignment_id, failure.timeout ? "timed_out" : "failed");
        refunded += 1;
        await this.addEvent(taskId, failure.timeout ? "demo_escrow.timeout_refunded" : "demo_escrow.failure_refunded",
          `${escrow.amount} ${escrow.currency} returned because no verifiable result was submitted`, { escrowId: escrow.id, failureHash, phase: failure.phase, simulation: true });
      } else {
        await this.db.transaction(async (transaction) => {
          await transaction.query("UPDATE demo_escrows SET state='Held',verdict_hash=$2,failure_reason=$3,updated_at=NOW() WHERE id=$1 AND state='Submitted'", [escrow.id, failureHash, failureReason]);
          await insertDemoLedger(transaction, {
            escrowId: escrow.id, taskId, action: "hold", amount: 0, currency: escrow.currency,
            fromAccount: `Escrow ${escrow.job_id.slice(0, 10)}`, toAccount: "Failure hold",
          });
        });
        await this.updateReputationByAssignment(escrow.assignment_id, "held");
        held += 1;
        await this.addEvent(taskId, "demo_escrow.failure_held", `${escrow.amount} ${escrow.currency} held because verification could not finish safely`, {
          escrowId: escrow.id, failureHash, phase: failure.phase, simulation: true,
        });
      }
    }
    return { refunded, held };
  }

  async claimDemoTimeoutRefund(escrowId: string, now = new Date()): Promise<void> {
    const result = await this.db.query<DemoEscrowRow>("SELECT * FROM demo_escrows WHERE id=$1", [escrowId]);
    const escrow = result.rows[0];
    if (!escrow) throw new Error("Demo escrow not found");
    if (escrow.state !== "Locked") throw new Error(`Timeout refund requires a locked escrow without a submitted result; received ${escrow.state}`);
    if (escrow.deadline.getTime() >= now.getTime()) throw new Error("Demo escrow deadline has not passed");
    const failureReason = "execution_timeout: The frozen escrow deadline passed without a deliverable";
    const failureHash = demoHash(`failure:${escrow.id}:${failureReason}`);
    await this.db.transaction(async (transaction) => {
      const claimed = await transaction.query(
        "UPDATE demo_escrows SET state='Refunded',verdict_hash=$2,failure_reason=$3,updated_at=NOW() WHERE id=$1 AND state='Locked' AND deadline < $4 RETURNING id",
        [escrow.id, failureHash, failureReason, now.toISOString()],
      );
      if (!claimed.rows[0]) throw new Error("Demo escrow is no longer eligible for timeout refund");
      const balance = await transaction.query(
        `UPDATE demo_treasury_accounts SET locked_balance=locked_balance-$2,available_balance=available_balance+$2,updated_at=NOW()
         WHERE currency=$1 AND locked_balance >= $2 RETURNING currency`, [escrow.currency, Number(escrow.amount)],
      );
      if (!balance.rows[0]) throw new Error(`Demo treasury locked balance is inconsistent for ${escrow.id}`);
      await insertDemoLedger(transaction, {
        escrowId: escrow.id, taskId: escrow.task_id, action: "refund", amount: Number(escrow.amount), currency: escrow.currency,
        fromAccount: `Escrow ${escrow.job_id.slice(0, 10)}`, toAccount: "Timeout refund",
      });
    });
    await this.updateReputationByAssignment(escrow.assignment_id, "timed_out");
    await this.addEvent(escrow.task_id, "demo_escrow.timeout_refunded", `${escrow.amount} ${escrow.currency} returned after the deadline passed without a result`, { escrowId, failureHash, simulation: true });
    await this.createHumanEscalation({
      dedupeKey: `execution-timeout:${escrow.id}`, taskId: escrow.task_id, subtaskId: escrow.subtask_id, escrowId: escrow.id,
      category: "execution", severity: "critical", title: "Agent missed the frozen delivery deadline",
      summary: "Escrow was refunded automatically; a human should inspect the agent and decide whether follow-up is needed.",
      evidence: { failureHash, deadline: escrow.deadline.toISOString(), automaticRefund: true }, suggestedActions: ["reviewed", "close"],
    });
  }

  async openDemoDispute(escrowId: string, reason: string): Promise<void> {
    const result = await this.db.query<DemoEscrowRow>("SELECT * FROM demo_escrows WHERE id=$1", [escrowId]);
    const escrow = result.rows[0];
    if (!escrow) throw new Error("Demo escrow not found");
    if (escrow.state !== "Held") throw new Error(`Only a held demo escrow can be disputed; received ${escrow.state}`);
    const reasonHash = demoHash(`dispute:${escrow.id}:${reason}`);
    await this.db.transaction(async (transaction) => {
      await transaction.query("UPDATE demo_escrows SET state='Disputed',dispute_reason_hash=$2,updated_at=NOW() WHERE id=$1 AND state='Held'", [escrow.id, reasonHash]);
      await insertDemoLedger(transaction, {
        escrowId: escrow.id, taskId: escrow.task_id, action: "dispute", amount: 0, currency: escrow.currency,
        fromAccount: "Escrow parties", toAccount: "Human resolver",
      });
    });
    await this.updateReputationByAssignment(escrow.assignment_id, "disputed", { disputed: true });
    await this.addEvent(escrow.task_id, "demo_escrow.disputed", "Held payment entered human dispute resolution", { escrowId, reasonHash, simulation: true });
    await this.createHumanEscalation({
      dedupeKey: `escrow-dispute:${escrow.id}`, taskId: escrow.task_id, subtaskId: escrow.subtask_id, escrowId: escrow.id,
      category: "settlement", severity: "critical", title: "Escrow dispute requires a human resolver",
      summary: reason, evidence: { reasonHash, amount: Number(escrow.amount), currency: escrow.currency },
      suggestedActions: ["keep_hold", "refund", "reviewed"],
    });
  }

  async resolveDemoDispute(escrowId: string, outcome: "release" | "refund", reason: string): Promise<void> {
    const result = await this.db.query<DemoEscrowRow>("SELECT * FROM demo_escrows WHERE id=$1", [escrowId]);
    const escrow = result.rows[0];
    if (!escrow) throw new Error("Demo escrow not found");
    if (escrow.state !== "Disputed") throw new Error(`Only a disputed demo escrow can be resolved; received ${escrow.state}`);
    if (outcome === "release") {
      const validation = await this.db.query<{ details: TrustDecision }>(
        "SELECT details FROM validations WHERE subtask_id=$1 AND validator_type='trust_agent' ORDER BY created_at DESC LIMIT 1",
        [escrow.subtask_id],
      );
      const decision = validation.rows[0]?.details;
      const nonOverridable = new Set(["critical_check_failed", "invalid_verdict_binding", "duplicate_validator_verdict", "duplicate_arbitration_verdict"]);
      if (!decision || decision.paymentRecommendation !== "human_review") {
        throw new Error("Human release is allowed only for an explicit human-review Trust decision");
      }
      if (decision.approvalRating?.hardBlockers.some((blocker) => nonOverridable.has(blocker.code))) {
        throw new Error("A factual critical failure or invalid validator commitment cannot be overridden by dispute resolution");
      }
    }
    const resolutionHash = demoHash(`resolution:${escrow.id}:${outcome}:${reason}`);
    await this.db.transaction(async (transaction) => {
      const balance = outcome === "release"
        ? await transaction.query(
          `UPDATE demo_treasury_accounts SET locked_balance=locked_balance-$2,paid_balance=paid_balance+$2,updated_at=NOW()
           WHERE currency=$1 AND locked_balance >= $2 RETURNING currency`, [escrow.currency, Number(escrow.amount)])
        : await transaction.query(
          `UPDATE demo_treasury_accounts SET locked_balance=locked_balance-$2,available_balance=available_balance+$2,updated_at=NOW()
           WHERE currency=$1 AND locked_balance >= $2 RETURNING currency`, [escrow.currency, Number(escrow.amount)]);
      if (!balance.rows[0]) throw new Error(`Demo treasury locked balance is inconsistent for ${escrow.id}`);
      await transaction.query("UPDATE demo_escrows SET state=$2,resolution_hash=$3,updated_at=NOW() WHERE id=$1 AND state='Disputed'", [escrow.id, outcome === "release" ? "Released" : "Refunded", resolutionHash]);
      await insertDemoLedger(transaction, {
        escrowId: escrow.id, taskId: escrow.task_id, action: outcome, amount: Number(escrow.amount), currency: escrow.currency,
        fromAccount: `Escrow ${escrow.job_id.slice(0, 10)}`, toAccount: outcome === "release" ? escrow.agent_address : "PandaMesh Demo Treasury",
      });
      if (outcome === "release") {
        await transaction.query(
          `INSERT INTO payments (id,task_id,assignment_id,amount,currency,status)
           VALUES ($1,$2,$3,$4,$5,'DisputeReleased')
           ON CONFLICT (assignment_id) WHERE assignment_id IS NOT NULL DO UPDATE SET status='DisputeReleased'`,
          [randomUUID(), escrow.task_id, escrow.assignment_id, Number(escrow.amount), escrow.currency],
        );
      }
    });
    await this.updateReputationByAssignment(escrow.assignment_id, outcome === "release" ? "approved" : "refunded", { disputed: true });
    await this.addEvent(escrow.task_id, `demo_escrow.dispute_${outcome}d`, `Human resolver chose ${outcome} for the disputed demo escrow`, { escrowId, resolutionHash, simulation: true });
    const escalations = await this.db.query<{ id: string }>("SELECT id FROM human_escalations WHERE escrow_id=$1 AND status <> 'resolved'", [escrow.id]);
    for (const escalation of escalations.rows) {
      await this.resolveHumanEscalation(escalation.id, outcome === "refund" ? "refund" : "reviewed", reason);
    }
  }

  async getDemoTreasury(): Promise<DemoTreasurySnapshot> {
    const [accounts, escrows, ledger] = await Promise.all([
      this.db.query<DemoTreasuryAccountRow>("SELECT * FROM demo_treasury_accounts ORDER BY currency"),
      this.db.query<DemoEscrowRow>(
        `SELECT escrow.*,
          (SELECT COUNT(*)::int FROM simulation_delivery_attempts attempt WHERE attempt.subtask_id=escrow.subtask_id) AS attempt_count
         FROM demo_escrows escrow ORDER BY escrow.created_at DESC`,
      ),
      this.db.query<DemoLedgerRow>("SELECT * FROM demo_ledger_entries ORDER BY id DESC LIMIT 100"),
    ]);
    return {
      mode: "simulation",
      network: "PandaMesh Demo Chain",
      chainId: 31337,
      disclaimer: "Cryptography is real, but identities, funds, blocks, receipts, and transactions are simulated locally. Nothing is sent to a blockchain.",
      accounts: accounts.rows.map((row) => ({
        currency: row.currency, initialBalance: Number(row.initial_balance), availableBalance: Number(row.available_balance),
        lockedBalance: Number(row.locked_balance), paidBalance: Number(row.paid_balance),
      })),
      escrows: escrows.rows.map(mapDemoEscrow),
      ledger: ledger.rows.map((row) => ({
        id: Number(row.id), escrowId: row.escrow_id, taskId: row.task_id, action: row.action,
        protocolVersion: row.protocol_version, simulated: true, commitmentHash: row.commitment_hash,
        amount: Number(row.amount), currency: row.currency, fromAccount: row.from_account, toAccount: row.to_account,
        transactionHash: row.transaction_hash, blockNumber: Number(row.block_number), createdAt: row.created_at.toISOString(),
      })),
    };
  }

  async createHumanEscalation(input: {
    dedupeKey: string; taskId?: string | null; subtaskId?: string | null; escrowId?: string | null;
    category: HumanEscalationCategory; severity: HumanEscalationSeverity; title: string; summary: string;
    evidence?: Record<string, unknown>; suggestedActions: HumanResolutionAction[];
  }): Promise<HumanEscalation> {
    const result = await this.db.query<HumanEscalationRow>(
      `INSERT INTO human_escalations
        (id,dedupe_key,task_id,subtask_id,escrow_id,category,severity,title,summary,evidence,suggested_actions)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb)
       ON CONFLICT (dedupe_key) DO UPDATE SET evidence=EXCLUDED.evidence,summary=EXCLUDED.summary,updated_at=NOW()
       RETURNING *`,
      [randomUUID(), input.dedupeKey, input.taskId ?? null, input.subtaskId ?? null, input.escrowId ?? null,
        input.category, input.severity, input.title, input.summary, JSON.stringify(input.evidence ?? {}), JSON.stringify(input.suggestedActions)],
    );
    const escalation = mapHumanEscalation(result.rows[0]!);
    if (input.taskId) {
      await this.addEvent(input.taskId, "human_oversight.escalated", input.summary, {
        escalationId: escalation.id, category: input.category, severity: input.severity,
        subtaskId: input.subtaskId ?? null, escrowId: input.escrowId ?? null,
      });
    }
    return escalation;
  }

  async listHumanEscalations(): Promise<HumanEscalation[]> {
    const result = await this.db.query<HumanEscalationRow>(
      `SELECT * FROM human_escalations
       ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'acknowledged' THEN 1 ELSE 2 END,
                CASE severity WHEN 'emergency' THEN 0 WHEN 'critical' THEN 1 ELSE 2 END,created_at DESC
       LIMIT 200`,
    );
    return result.rows.map(mapHumanEscalation);
  }

  async getHumanEscalation(id: string): Promise<HumanEscalation | null> {
    const result = await this.db.query<HumanEscalationRow>("SELECT * FROM human_escalations WHERE id=$1", [id]);
    return result.rows[0] ? mapHumanEscalation(result.rows[0]) : null;
  }

  async acknowledgeHumanEscalation(id: string): Promise<HumanEscalation> {
    const result = await this.db.query<HumanEscalationRow>(
      `UPDATE human_escalations SET status='acknowledged',acknowledged_at=COALESCE(acknowledged_at,NOW()),updated_at=NOW()
       WHERE id=$1 AND status='open' RETURNING *`, [id],
    );
    if (!result.rows[0]) throw new Error("Only an open escalation can be acknowledged");
    return mapHumanEscalation(result.rows[0]);
  }

  async resolveHumanEscalation(id: string, action: HumanResolutionAction, note: string): Promise<HumanEscalation> {
    const result = await this.db.query<HumanEscalationRow>(
      `UPDATE human_escalations SET status='resolved',resolution_action=$2,resolution_note=$3,
         acknowledged_at=COALESCE(acknowledged_at,NOW()),resolved_at=NOW(),updated_at=NOW()
       WHERE id=$1 AND status <> 'resolved' RETURNING *`, [id, action, note],
    );
    if (!result.rows[0]) throw new Error("Escalation is already resolved or does not exist");
    const escalation = mapHumanEscalation(result.rows[0]);
    if (escalation.taskId) await this.addEvent(escalation.taskId, "human_oversight.resolved", `Human resolved escalation with ${action}`, { escalationId: id, action, note });
    return escalation;
  }

  async getHumanOversightState(): Promise<HumanOversightState> {
    const result = await this.db.query<{ emergency_stop: boolean; reason: string | null; updated_at: Date }>("SELECT emergency_stop,reason,updated_at FROM human_oversight_state WHERE id=1");
    const row = result.rows[0]!;
    return { emergencyStop: row.emergency_stop, reason: row.reason, updatedAt: row.updated_at.toISOString() };
  }

  async setEmergencyStop(active: boolean, reason: string): Promise<HumanOversightState> {
    await this.db.query("UPDATE human_oversight_state SET emergency_stop=$1,reason=$2,updated_at=NOW() WHERE id=1", [active, reason]);
    if (active) {
      await this.createHumanEscalation({
        dedupeKey: `emergency-stop:${Date.now()}`, category: "system", severity: "emergency",
        title: "Global automation emergency stop activated", summary: reason,
        evidence: { activatedAt: new Date().toISOString() }, suggestedActions: ["reviewed", "close"],
      });
    }
    return this.getHumanOversightState();
  }

  async assertAutomationAllowed(): Promise<void> {
    const state = await this.getHumanOversightState();
    if (state.emergencyStop) throw new Error(`Human Oversight emergency stop is active: ${state.reason ?? "no reason supplied"}`);
  }

  async setTaskStatus(id: string, status: TaskStatus, message: string): Promise<void> {
    await this.db.query("UPDATE tasks SET status = $2, updated_at = NOW() WHERE id = $1", [id, status]);
    await this.addEvent(id, "task.status_changed", message, { status });
  }

  async addEvent(taskId: string, eventType: string, message: string, metadata: Record<string, unknown> = {}): Promise<void> {
    await this.db.query(`INSERT INTO task_events (task_id, event_type, message, metadata) VALUES ($1, $2, $3, $4::jsonb)`, [taskId, eventType, message, JSON.stringify(metadata)]);
  }

  async saveManagerPlan(taskId: string, result: ManagerPlanResult): Promise<void> {
    const runId = randomUUID();
    await this.db.query(
      `INSERT INTO manager_runs (id, task_id, mode, model, goal_summary, strategy, budget_reserve, assumptions, attempts, plan)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10::jsonb)`,
      [runId, taskId, result.mode, result.model, result.plan.goalSummary, result.plan.strategy, result.plan.budgetReserve, JSON.stringify(result.plan.assumptions), result.attempts, JSON.stringify(result.plan)],
    );
    for (const definition of result.plan.subtasks) {
      await this.db.query(
        `INSERT INTO subtasks
          (id, task_id, plan_key, capability, title, objective, priority, max_budget, inputs, dependencies, required_outputs, acceptance_criteria, verification_methods, delegation_policy, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb, $13::jsonb, $14::jsonb, 'Pending')`,
        [randomUUID(), taskId, definition.planKey, definition.capability, definition.title, definition.objective, definition.priority, definition.maxBudget, JSON.stringify(definition.inputs), JSON.stringify(definition.dependencies), JSON.stringify(definition.requiredOutputs), JSON.stringify(definition.acceptanceCriteria), JSON.stringify(definition.verificationMethods), JSON.stringify(definition.delegationPolicy)],
      );
    }
    await this.addEvent(taskId, "manager.plan_created", `${result.mode === "live" ? "AI" : "Fallback"} Manager created ${result.plan.subtasks.length} runtime subtask(s)`, {
      managerRunId: runId, mode: result.mode, model: result.model, attempts: result.attempts, budgetReserve: result.plan.budgetReserve,
      subtasks: result.plan.subtasks.map(({ planKey, capability, dependencies, maxBudget }) => ({ planKey, capability, dependencies, maxBudget })),
    });
    const uncertainCapabilities = result.plan.subtasks
      .filter((item) => ["general.problem-solving", "general.content-synthesis"].includes(item.capability))
      .map((item) => item.capability);
    if (result.attempts > 1 || uncertainCapabilities.length > 0) {
      await this.createHumanEscalation({
        dedupeKey: `manager-plan:${taskId}`, taskId, category: "manager", severity: "warning",
        title: "Manager plan needs operator visibility",
        summary: result.attempts > 1
          ? `Manager needed ${result.attempts} attempts to produce a policy-valid plan.`
          : `Manager used broad capability ${uncertainCapabilities.join(", ")} because no more precise intent was established.`,
        evidence: { attempts: result.attempts, uncertainCapabilities, mode: result.mode },
        suggestedActions: ["reviewed", "close"],
      });
    }
  }

  async findEligibleAgents(capability: Capability, maxBudget: number): Promise<Agent[]> {
    const result = await this.db.query<AgentRow>(
      `SELECT a.*, listing.price
       FROM agents a
       JOIN agent_capability_listings listing ON listing.agent_id = a.id
       WHERE a.active = TRUE AND listing.enabled = TRUE
         AND (listing.capability = $1 OR (a.source <> 'internal' AND listing.capability = 'general.adaptive-execution'))
         AND listing.price <= $2
       ORDER BY (listing.capability = $1) DESC, a.reputation DESC`,
      [capability, maxBudget],
    );
    return Promise.all(result.rows.map((row) => this.mapAgentWithReputation(row, capability)));
  }

  async upsertIndexedAgent(input: {
    chainId: number; registryAddress: string; registryAgentId: string; ownerAddress: string; walletAddress: string;
    profileUri: string; profileHash: string; active: boolean; indexedBlock: number; profile: IndexedAgentProfile;
  }): Promise<Agent> {
    const id = registryAgentUuid(input.chainId, input.registryAddress, input.registryAgentId);
    await this.db.query(
      `INSERT INTO agents
        (id,name,description,skill,capabilities,input_schema,output_schema,verification_methods,tools,executor_kind,source,can_delegate,price,expected_seconds,reputation,wallet_address,active,registry_chain_id,registry_address,registry_agent_id,owner_address,profile_uri,profile_hash,indexed_block)
       VALUES ($1,$2,$3,NULL,'[]'::jsonb,$4,$5,$6::jsonb,$7::jsonb,$8,'catalog',$9,0,$10,0.5,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,input_schema=EXCLUDED.input_schema,output_schema=EXCLUDED.output_schema,verification_methods=EXCLUDED.verification_methods,tools=EXCLUDED.tools,executor_kind=EXCLUDED.executor_kind,can_delegate=EXCLUDED.can_delegate,wallet_address=EXCLUDED.wallet_address,active=EXCLUDED.active,owner_address=EXCLUDED.owner_address,profile_uri=EXCLUDED.profile_uri,profile_hash=EXCLUDED.profile_hash,indexed_block=EXCLUDED.indexed_block`,
      [id, input.profile.name, input.profile.description, input.profile.inputSchema, input.profile.outputSchema, JSON.stringify(input.profile.verificationMethods), JSON.stringify(input.profile.tools), input.profile.executorKind, input.profile.canDelegate, input.profile.expectedSeconds, input.walletAddress, input.active, input.chainId, input.registryAddress.toLowerCase(), input.registryAgentId, input.ownerAddress, input.profileUri, input.profileHash, input.indexedBlock],
    );
    const row = await this.db.query<AgentRow>("SELECT * FROM agents WHERE id = $1", [id]);
    return this.mapAgentWithReputation(row.rows[0]!);
  }

  async upsertIndexedCapability(input: {
    chainId: number; registryAddress: string; registryAgentId: string; capability: Capability;
    capabilityHash: string; price: number; enabled: boolean; indexedBlock: number;
  }): Promise<void> {
    const id = registryAgentUuid(input.chainId, input.registryAddress, input.registryAgentId);
    await this.db.query(
      `INSERT INTO agent_capability_listings (agent_id,capability,capability_hash,price,enabled,indexed_block)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (agent_id,capability) DO UPDATE SET capability_hash=EXCLUDED.capability_hash,price=EXCLUDED.price,enabled=EXCLUDED.enabled,indexed_block=EXCLUDED.indexed_block`,
      [id, input.capability, input.capabilityHash, input.price, input.enabled, input.indexedBlock],
    );
    await this.refreshAgentCapabilities(id);
  }

  async findIndexedCapability(chainId: number, registryAddress: string, registryAgentId: string, capabilityHash: string): Promise<Capability | null> {
    const id = registryAgentUuid(chainId, registryAddress, registryAgentId);
    const result = await this.db.query<{ capability: Capability }>(
      "SELECT capability FROM agent_capability_listings WHERE agent_id=$1 AND capability_hash=$2", [id, capabilityHash],
    );
    return result.rows[0]?.capability ?? null;
  }

  async updateIndexedAgent(input: {
    chainId: number; registryAddress: string; registryAgentId: string; indexedBlock: number;
    active?: boolean; walletAddress?: string; profileUri?: string; profileHash?: string; profile?: IndexedAgentProfile;
  }): Promise<void> {
    const id = registryAgentUuid(input.chainId, input.registryAddress, input.registryAgentId);
    const current = await this.db.query<AgentRow>("SELECT * FROM agents WHERE id = $1", [id]);
    if (!current.rows[0]) throw new Error(`Indexed agent ${input.registryAgentId} is missing its registration event`);
    const profile = input.profile;
    await this.db.query(
      `UPDATE agents SET active=COALESCE($2,active),wallet_address=COALESCE($3,wallet_address),profile_uri=COALESCE($4,profile_uri),profile_hash=COALESCE($5,profile_hash),name=COALESCE($6,name),description=COALESCE($7,description),input_schema=COALESCE($8,input_schema),output_schema=COALESCE($9,output_schema),verification_methods=COALESCE($10::jsonb,verification_methods),tools=COALESCE($11::jsonb,tools),executor_kind=COALESCE($12,executor_kind),can_delegate=COALESCE($13,can_delegate),expected_seconds=COALESCE($14,expected_seconds),indexed_block=$15 WHERE id=$1`,
      [id, input.active ?? null, input.walletAddress ?? null, input.profileUri ?? null, input.profileHash ?? null, profile?.name ?? null, profile?.description ?? null, profile?.inputSchema ?? null, profile?.outputSchema ?? null, profile ? JSON.stringify(profile.verificationMethods) : null, profile ? JSON.stringify(profile.tools) : null, profile?.executorKind ?? null, profile?.canDelegate ?? null, profile?.expectedSeconds ?? null, input.indexedBlock],
    );
  }

  async upsertIndexedOutcome(input: {
    chainId: number; registryAddress: string; registryAgentId: string; capability: Capability;
    capabilityHash: string; jobId: string; outcome: "approved" | "held" | "refunded" | "timed_out";
    validatorScore: number; amount: number; verdictHash: string; transactionHash: string; blockNumber: number; logIndex: number;
  }): Promise<void> {
    const id = registryAgentUuid(input.chainId, input.registryAddress, input.registryAgentId);
    await this.db.query(
      `INSERT INTO agent_reputation_outcomes (registry_address,job_id,agent_id,capability,capability_hash,outcome,validator_score,amount,verdict_hash,transaction_hash,block_number,log_index)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (registry_address,job_id) DO UPDATE SET outcome=EXCLUDED.outcome,validator_score=EXCLUDED.validator_score,amount=EXCLUDED.amount,verdict_hash=EXCLUDED.verdict_hash,transaction_hash=EXCLUDED.transaction_hash,block_number=EXCLUDED.block_number,log_index=EXCLUDED.log_index,updated_at=NOW()`,
      [input.registryAddress.toLowerCase(), input.jobId, id, input.capability, input.capabilityHash, input.outcome, input.validatorScore, input.amount, input.verdictHash, input.transactionHash, input.blockNumber, input.logIndex],
    );
    const summary = await this.getReputationSummary(id);
    await this.db.query("UPDATE agents SET reputation=$2 WHERE id=$1", [id, summary.reliabilityScore]);
  }

  async getRegistryIndexState(chainId: number, registryAddress: string, deploymentBlock: number): Promise<RegistryIndexState> {
    const address = registryAddress.toLowerCase();
    await this.db.query(
      `INSERT INTO agent_registry_index_state (chain_id,registry_address,deployment_block) VALUES ($1,$2,$3)
       ON CONFLICT (registry_address) DO NOTHING`, [chainId, address, deploymentBlock],
    );
    const result = await this.db.query<RegistryIndexStateRow>("SELECT * FROM agent_registry_index_state WHERE registry_address=$1", [address]);
    const row = result.rows[0]!;
    return { chainId: row.chain_id, registryAddress: row.registry_address, deploymentBlock: Number(row.deployment_block), lastIndexedBlock: row.last_indexed_block === null ? null : Number(row.last_indexed_block), lastIndexedBlockHash: row.last_indexed_block_hash };
  }

  async saveRegistryIndexState(state: RegistryIndexState): Promise<void> {
    await this.db.query(
      `UPDATE agent_registry_index_state SET last_indexed_block=$2,last_indexed_block_hash=$3,updated_at=NOW() WHERE registry_address=$1`,
      [state.registryAddress.toLowerCase(), state.lastIndexedBlock, state.lastIndexedBlockHash],
    );
  }

  async getCommittedSpend(taskId: string): Promise<number> {
    const result = await this.db.query<{ total: string }>(
      `SELECT COALESCE(SUM(a.agreed_price), 0)::text AS total FROM assignments a JOIN subtasks s ON s.id = a.subtask_id WHERE s.task_id = $1`,
      [taskId],
    );
    return Number(result.rows[0]?.total ?? 0);
  }

  async saveRiskDecision(taskId: string, decision: RiskDecision): Promise<void> {
    if (decision.taskId !== taskId) throw new Error("Risk decision task identity does not match persistence target");
    await this.db.query(
      `INSERT INTO risk_decisions (id, task_id, subtask_id, agent_id, action, risk_score, decision)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
       ON CONFLICT (subtask_id, agent_id) DO UPDATE SET action=EXCLUDED.action,risk_score=EXCLUDED.risk_score,decision=EXCLUDED.decision,created_at=NOW()`,
      [randomUUID(), taskId, decision.subtaskId, decision.agentId, decision.action, decision.riskScore, JSON.stringify(decision)],
    );
    await this.addEvent(taskId, "risk.decision", decision.summary, {
      subtaskId: decision.subtaskId,
      agentId: decision.agentId,
      action: decision.action,
      riskScore: decision.riskScore,
      failedChecks: decision.checks.filter((item) => item.outcome !== "pass").map((item) => item.checkId),
    });
  }

  async registerDiscoveredAgent(capability: Capability, maxBudget: number): Promise<Agent> {
    const price = roundMoney(Math.max(0.01, Math.min(maxBudget, 4)));
    const id = randomUUID();
    const agent: Agent = {
      id, name: `Discovered ${humanCapability(capability)} Specialist`,
      description: `Dynamically discovered adaptive executor for ${capability}.`, capabilities: [capability],
      inputSchema: "generic-task-v1", outputSchema: "generic-deliverable-v1", verificationMethods: ["schema_validation", "ai_review"],
      tools: ["web_search"], executorKind: "adaptive_openai", source: "discovered", canDelegate: true,
      price, expectedSeconds: 90, reputation: 0.5, walletAddress: syntheticWallet(id), active: true,
    };
    await this.upsertAgent(agent);
    return agent;
  }

  async assignAgent(taskId: string, subtask: Subtask, agent: Agent): Promise<void> {
    if (agent.price > subtask.maxBudget) throw new Error(`${agent.name} costs ${agent.price}, above ${subtask.maxBudget} subtask budget`);
    const settlementCapability = agent.capabilities.includes(subtask.capability)
      ? subtask.capability
      : agent.capabilities.includes("general.adaptive-execution")
        ? "general.adaptive-execution"
        : null;
    if (!settlementCapability) throw new Error(`${agent.name} has no registered settlement capability for ${subtask.capability}`);
    await this.db.query(`INSERT INTO bids (id, subtask_id, agent_id, price, expected_seconds, status) VALUES ($1, $2, $3, $4, $5, 'Accepted')`, [randomUUID(), subtask.id, agent.id, agent.price, agent.expectedSeconds]);
    const assignmentId = randomUUID();
    await this.db.query(`INSERT INTO assignments (id, subtask_id, agent_id, agreed_price, settlement_capability) VALUES ($1, $2, $3, $4, $5)`, [assignmentId, subtask.id, agent.id, agent.price, settlementCapability]);
    await this.db.query(
      `INSERT INTO agent_reputation_records
        (assignment_id,agent_id,task_id,subtask_id,capability,amount,expected_seconds)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [assignmentId, agent.id, taskId, subtask.id, subtask.capability, agent.price, agent.expectedSeconds],
    );
    await this.db.query("UPDATE subtasks SET agent_id = $2, status = 'Assigned', updated_at = NOW() WHERE id = $1", [subtask.id, agent.id]);
    const eventType = agent.source === "internal" ? "internal_agent.assigned" : agent.source === "discovered" ? "agent.discovered" : "agent.assigned";
    const action = agent.source === "internal" ? "assigned without external hire" : "hired";
    await this.addEvent(taskId, eventType, `${agent.name} ${action} for ${subtask.capability}`, {
      subtaskId: subtask.id, agentId: agent.id, capability: subtask.capability, settlementCapability,
      price: agent.price, reputation: agent.reputation, source: agent.source,
    });
  }

  async markSubtaskWorking(taskId: string, subtaskId: string): Promise<void> {
    await this.db.query("UPDATE subtasks SET status = 'Working', updated_at = NOW() WHERE id = $1", [subtaskId]);
    await this.db.query("UPDATE agent_reputation_records SET started_at=COALESCE(started_at,NOW()),updated_at=NOW() WHERE subtask_id=$1", [subtaskId]);
    await this.addEvent(taskId, "agent.started", "Assigned agent started capability execution", { subtaskId });
  }

  async markSubtaskFailed(taskId: string, subtaskId: string, reason: string): Promise<void> {
    await this.db.query("UPDATE subtasks SET status='Failed',updated_at=NOW() WHERE id=$1 AND status <> 'Completed'", [subtaskId]);
    await this.updateReputationBySubtask(subtaskId, "failed");
    await this.addEvent(taskId, "agent.failed", reason.slice(0, 1000), { subtaskId });
  }

  async saveDeliverable(taskId: string, deliverable: Deliverable): Promise<void> {
    await this.db.query(
      `INSERT INTO deliverables (id, subtask_id, agent_id, capability, output, evidence, content_hash, submitted_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)
       ON CONFLICT (subtask_id) DO UPDATE SET
         agent_id=EXCLUDED.agent_id,capability=EXCLUDED.capability,output=EXCLUDED.output,evidence=EXCLUDED.evidence,
         content_hash=EXCLUDED.content_hash,submitted_at=EXCLUDED.submitted_at,created_at=NOW()`,
      [randomUUID(), deliverable.subtaskId, deliverable.agentId, deliverable.capability, JSON.stringify(deliverable.output), JSON.stringify(deliverable.evidence), deliverable.contentHash, deliverable.submittedAt],
    );
    await this.db.query("UPDATE subtasks SET status = 'Completed', result = $2::jsonb, updated_at = NOW() WHERE id = $1", [deliverable.subtaskId, JSON.stringify(deliverable.output)]);
    await this.db.query(
      "UPDATE agent_reputation_records SET delivered_at=$2,updated_at=NOW() WHERE subtask_id=$1",
      [deliverable.subtaskId, deliverable.submittedAt],
    );
    await this.recordSimulationAttempt(taskId, deliverable);
    await this.addEvent(taskId, "deliverable.submitted", "Agent submitted a content-addressed deliverable", { subtaskId: deliverable.subtaskId, agentId: deliverable.agentId, capability: deliverable.capability, contentHash: deliverable.contentHash, evidenceCount: deliverable.evidence.length });
  }

  private async recordSimulationAttempt(taskId: string, deliverable: Deliverable): Promise<void> {
    const escrowResult = await this.db.query<DemoEscrowRow>("SELECT * FROM demo_escrows WHERE subtask_id=$1", [deliverable.subtaskId]);
    const escrow = escrowResult.rows[0];
    if (!escrow) return;
    const duplicate = await this.db.query<{ id: string }>(
      "SELECT id FROM simulation_delivery_attempts WHERE subtask_id=$1 AND deliverable_hash=$2", [deliverable.subtaskId, deliverable.contentHash],
    );
    if (duplicate.rows[0]) return;
    const count = await this.db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM simulation_delivery_attempts WHERE subtask_id=$1", [deliverable.subtaskId],
    );
    const attemptNumber = Number(count.rows[0]?.count ?? 0) + 1;
    const evidenceRoot = orderedMerkleRoot(deliverable.evidence.map((evidence) => sha256Content(evidence)));
    const artifactRoot = orderedMerkleRoot(artifactContentLeaves(deliverable.output));
    const attemptCommitment = protocolHash({
      protocolVersion: SIMULATION_PROTOCOL_VERSION, jobId: escrow.job_id, attemptNumber,
      deliverableHash: deliverable.contentHash, evidenceRoot, artifactRoot,
    });
    const signature = await signSimulationCommitment({
      role: "agent-attempt", identity: escrow.agent_id, jobId: escrow.job_id, commitment: attemptCommitment, nonce: attemptNumber,
    });
    if (!verifySimulationCommitment({ role: "agent-attempt", jobId: escrow.job_id, commitment: attemptCommitment,
      signature, expectedSigner: signature.signer })) throw new Error("Simulated attempt signature verification failed");
    await this.db.query(
      `INSERT INTO simulation_delivery_attempts
        (id,task_id,subtask_id,attempt_number,deliverable_hash,evidence_root,artifact_root,attempt_commitment,signer_address,signature)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [randomUUID(), taskId, deliverable.subtaskId, attemptNumber, deliverable.contentHash, evidenceRoot, artifactRoot,
        attemptCommitment, signature.signer, signature.signature],
    );
    await this.addEvent(taskId, "demo_protocol.attempt_signed", `Agent attempt ${attemptNumber} sealed off-chain with SHA-256, Merkle roots, and EIP-712`, {
      subtaskId: deliverable.subtaskId, attemptNumber, deliverableHash: deliverable.contentHash,
      evidenceRoot, artifactRoot, attemptCommitment, signer: signature.signer, simulation: true,
    });
  }

  async saveVerificationPlan(taskId: string, plan: VerificationPlan): Promise<void> {
    await this.db.query(
      `INSERT INTO verification_plans (id, subtask_id, deliverable_type, plan, plan_hash, created_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
      [randomUUID(), plan.subtaskId, plan.deliverableType, JSON.stringify(plan), plan.planHash, plan.createdAt],
    );
    await this.addEvent(taskId, "verification.plan_frozen", `Verification plan frozen with ${plan.checks.length} independent checks`, {
      subtaskId: plan.subtaskId,
      deliverableType: plan.deliverableType,
      planHash: plan.planHash,
      internalChecks: plan.checks.filter((check) => check.branch === "internal").length,
      externalChecks: plan.checks.filter((check) => check.branch === "external").length,
      verificationLevels: [1, 2, 3].map((level) => ({ level, checks: plan.checks.filter((check) => check.level === level).length })),
    });
  }

  async saveValidatorVerdicts(taskId: string, verdicts: ValidatorVerdict[]): Promise<void> {
    for (const verdict of verdicts) {
      await this.db.query(
        `INSERT INTO validator_verdicts (id, subtask_id, check_id, validator_id, branch, capability, status, score, critical, verdict)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
         ON CONFLICT (subtask_id,check_id,validator_id) DO UPDATE SET
           branch=EXCLUDED.branch,capability=EXCLUDED.capability,status=EXCLUDED.status,score=EXCLUDED.score,
           critical=EXCLUDED.critical,verdict=EXCLUDED.verdict,created_at=NOW()`,
        [randomUUID(), verdict.subtaskId, verdict.checkId, verdict.validatorId, verdict.branch, verdict.capability, verdict.status, verdict.score, verdict.critical, JSON.stringify(verdict)],
      );
      await this.addEvent(taskId, "validator.verdict", `${verdict.validatorId} returned ${verdict.status} for ${verdict.checkId}`, {
        subtaskId: verdict.subtaskId, validatorId: verdict.validatorId, checkId: verdict.checkId, level: verdict.level, branch: verdict.branch,
        status: verdict.status, score: verdict.score, critical: verdict.critical,
      });
    }
  }

  async saveManagerSummary(taskId: string, summary: TaskSynthesis): Promise<void> {
    if (summary.taskId !== taskId) throw new Error("Manager summary task identity does not match persistence target");
    await this.db.query(
      `INSERT INTO task_syntheses (id, task_id, status, mode, model, report, content_hash, created_at)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)`,
      [randomUUID(), taskId, summary.status, summary.mode, summary.model, JSON.stringify(summary), summary.contentHash, summary.completedAt],
    );
    await this.addEvent(taskId, "manager.summary_completed", `Manager Agent produced a ${summary.status} grounded final summary`, {
      mode: summary.mode,
      model: summary.model,
      contentHash: summary.contentHash,
      approvedSources: summary.approvedSources.map((source) => ({ subtaskId: source.subtaskId, deliverableHash: source.deliverableHash })),
    });
  }

  async saveTrustDecision(taskId: string, subtask: Subtask, decision: TrustDecision): Promise<void> {
    await this.db.query(
      `INSERT INTO validations (id, subtask_id, validator_type, approved, score, details) VALUES ($1, $2, 'trust_agent', $3, $4, $5::jsonb)`,
      [randomUUID(), subtask.id, decision.approved, decision.score, JSON.stringify(decision)],
    );
    if (subtask.agentId) {
      await this.db.query(`INSERT INTO reputation_events (id, agent_id, task_id, skill, outcome, score) VALUES ($1, $2, $3, $4, $5, $6)`, [randomUUID(), subtask.agentId, taskId, subtask.capability, decision.approved ? "approved" : "held", decision.score]);
      await this.updateReputationBySubtask(subtask.id, decision.approved ? "approved" : "held", {
        validatorScore: decision.score,
        approvalRating: decision.approvalRating?.total ?? null,
      });
    }
    await this.addEvent(taskId, "trust.decision", decision.summary, { subtaskId: subtask.id, approved: decision.approved, score: decision.score, paymentRecommendation: decision.paymentRecommendation });
    if (!decision.approved) {
      const linkedEscrow = await this.db.query<{ id: string }>("SELECT id FROM demo_escrows WHERE subtask_id=$1", [subtask.id]);
      const hardBlockers = decision.approvalRating?.hardBlockers ?? [];
      await this.createHumanEscalation({
        dedupeKey: `trust-decision:${subtask.id}`, taskId, subtaskId: subtask.id,
        escrowId: linkedEscrow.rows[0]?.id ?? null, category: "verification",
        severity: hardBlockers.length > 0 || decision.paymentRecommendation === "hold" ? "critical" : "warning",
        title: decision.paymentRecommendation === "hold" ? "Verification blocked payment" : "Result requires human judgment",
        summary: decision.summary,
        evidence: { score: decision.score, paymentRecommendation: decision.paymentRecommendation, hardBlockers },
        suggestedActions: subtask.agentSource === "internal" ? ["reviewed", "close"] : ["keep_hold", "refund", "reviewed"],
      });
    }
  }

  async recordApprovedPayments(taskId: string): Promise<{ released: number; held: number; internal: number }> {
    const task = await this.getTask(taskId);
    if (!task) throw new Error("Task not found while recording payments");
    const rows = await this.db.query<{ assignment_id: string; agreed_price: string; approved: boolean; source: Agent["source"]; trust_decision: TrustDecision }>(
      `SELECT a.id AS assignment_id, a.agreed_price, v.approved, v.details AS trust_decision, ag.source
       FROM assignments a JOIN subtasks s ON s.id = a.subtask_id
       JOIN agents ag ON ag.id = a.agent_id
       JOIN validations v ON v.subtask_id = s.id AND v.validator_type = 'trust_agent'
       WHERE s.task_id = $1`, [taskId]);
    const external = rows.rows.filter((row) => row.source !== "internal");
    const internal = rows.rows.length - external.length;
    const releasable = external.filter((row) => row.approved && row.trust_decision.paymentRecommendation === "release");
    const total = releasable.reduce((sum, row) => sum + Number(row.agreed_price), 0);
    if (total > task.budget + 0.000001) throw new Error(`Approved payments ${total} exceed task budget ${task.budget}`);
    for (const row of releasable) {
      await this.db.query(`INSERT INTO payments (id, task_id, assignment_id, amount, currency, status) VALUES ($1, $2, $3, $4, $5, 'Simulated')`, [randomUUID(), taskId, row.assignment_id, row.agreed_price, task.currency]);
    }
    const held = external.length - releasable.length;
    const eventType = releasable.length ? "payment.simulated" : held ? "payment.held" : "payment.not_required";
    const message = releasable.length
      ? `${releasable.length} verified external assignment payment(s) simulated`
      : held
        ? "All external payments held by Trust Agent"
        : `${internal} permanent internal assignment(s) required no escrow payment`;
    await this.addEvent(taskId, eventType, message, { releasedAssignments: releasable.length, heldAssignments: held, internalAssignments: internal, amount: total, currency: task.currency });
    return { released: releasable.length, held, internal };
  }

  async saveMarketExecution(taskId: string, subtaskId: string, execution: MarketAgentExecution): Promise<void> {
    const snapshotId = randomUUID(); const runId = randomUUID();
    await this.db.query(`INSERT INTO market_data_snapshots (id, subtask_id, provider, network_id, contract_address, source_urls, raw_payload, fetched_at) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)`, [snapshotId, subtaskId, execution.raw.provider, execution.raw.networkId, execution.raw.contractAddress, JSON.stringify(execution.raw.sourceUrls), JSON.stringify(execution.raw), execution.raw.fetchedAt]);
    await this.db.query(`INSERT INTO market_agent_runs (id, subtask_id, snapshot_id, mode, model, status, output) VALUES ($1,$2,$3,$4,$5,'Completed',$6::jsonb)`, [runId, subtaskId, snapshotId, execution.mode, execution.model, JSON.stringify(execution.result)]);
    await this.addEvent(taskId, "market.data_fetched", "Market executor collected contract-address-matched GeckoTerminal evidence", { subtaskId, snapshotId, sourceUrls: execution.raw.sourceUrls });
  }

  async saveOnchainExecution(taskId: string, subtaskId: string, execution: OnchainAgentExecution): Promise<void> {
    const snapshotId = randomUUID(); const runId = randomUUID();
    await this.db.query(`INSERT INTO onchain_data_snapshots (id, subtask_id, providers, chain_id, contract_address, source_urls, raw_payload, block_number, fetched_at) VALUES ($1,$2,$3::jsonb,$4,$5,$6::jsonb,$7::jsonb,$8,$9)`, [snapshotId, subtaskId, JSON.stringify(execution.raw.providers), execution.raw.chainId, execution.raw.contractAddress, JSON.stringify(execution.raw.sourceUrls), JSON.stringify(execution.raw), execution.raw.blockNumber, execution.raw.fetchedAt]);
    await this.db.query(`INSERT INTO onchain_agent_runs (id, subtask_id, snapshot_id, mode, model, status, output) VALUES ($1,$2,$3,$4,$5,'Completed',$6::jsonb)`, [runId, subtaskId, snapshotId, execution.mode, execution.model, JSON.stringify(execution.result)]);
    await this.addEvent(taskId, "onchain.data_fetched", "On-chain executor collected reproducible EVM evidence", { subtaskId, snapshotId, chainId: execution.raw.chainId, blockNumber: execution.raw.blockNumber, sourceUrls: execution.raw.sourceUrls });
  }

  private async upsertAgent(agent: Agent): Promise<void> {
    await this.db.query(
      `INSERT INTO agents
        (id,name,description,skill,capabilities,input_schema,output_schema,verification_methods,tools,executor_kind,source,can_delegate,price,expected_seconds,reputation,wallet_address,active)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17)
       ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,skill=EXCLUDED.skill,capabilities=EXCLUDED.capabilities,input_schema=EXCLUDED.input_schema,output_schema=EXCLUDED.output_schema,verification_methods=EXCLUDED.verification_methods,tools=EXCLUDED.tools,executor_kind=EXCLUDED.executor_kind,source=EXCLUDED.source,can_delegate=EXCLUDED.can_delegate,price=EXCLUDED.price,expected_seconds=EXCLUDED.expected_seconds,wallet_address=COALESCE(agents.wallet_address,EXCLUDED.wallet_address),active=EXCLUDED.active`,
      [agent.id, agent.name, agent.description, agent.capabilities[0] ?? null, JSON.stringify(agent.capabilities), agent.inputSchema, agent.outputSchema, JSON.stringify(agent.verificationMethods), JSON.stringify(agent.tools), agent.executorKind, agent.source, agent.canDelegate, agent.price, agent.expectedSeconds, agent.reputation, agent.walletAddress, agent.active],
    );
    for (const capability of agent.capabilities) {
      await this.db.query(
        `INSERT INTO agent_capability_listings (agent_id,capability,capability_hash,price,enabled)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (agent_id,capability) DO UPDATE SET price=EXCLUDED.price,enabled=EXCLUDED.enabled`,
        [agent.id, capability, `0x${createHash("sha256").update(capability).digest("hex")}`, agent.price, agent.active],
      );
    }
  }

  private async refreshAgentCapabilities(agentId: string): Promise<void> {
    const result = await this.db.query<{ capability: Capability; price: string }>(
      "SELECT capability,price FROM agent_capability_listings WHERE agent_id=$1 AND enabled=TRUE ORDER BY capability", [agentId],
    );
    const capabilities = result.rows.map((row) => row.capability);
    const price = result.rows[0] ? Number(result.rows[0].price) : 0;
    await this.db.query("UPDATE agents SET capabilities=$2::jsonb,price=$3 WHERE id=$1", [agentId, JSON.stringify(capabilities), price]);
  }

  async getReputationSummary(agentId: string, capability?: Capability): Promise<NonNullable<Agent["reputationSummary"]>> {
    const capabilityClause = capability ? " AND capability=$2" : "";
    const parameters = capability ? [agentId, capability] : [agentId];
    const [local, indexed] = await Promise.all([
      this.db.query<LocalReputationRow>(
        `SELECT outcome,validator_score::text,approval_rating,amount::text,expected_seconds,
                started_at,delivered_at,disputed,chain_job_id
         FROM agent_reputation_records WHERE agent_id=$1${capabilityClause}`,
        parameters,
      ),
      this.db.query<IndexedReputationRow>(
        `SELECT job_id,outcome,validator_score,amount::text
         FROM agent_reputation_outcomes WHERE agent_id=$1${capabilityClause}`,
        parameters,
      ),
    ]);
    const locallyLinkedJobs = new Set(local.rows.flatMap((row) => row.chain_job_id ? [row.chain_job_id] : []));
    const observations: ReputationObservation[] = [
      ...local.rows.map((row) => ({
        outcome: row.outcome,
        validatorScore: row.validator_score === null ? null : Number(row.validator_score),
        approvalRating: row.approval_rating,
        amount: Number(row.amount),
        expectedSeconds: row.expected_seconds,
        startedAt: row.started_at,
        deliveredAt: row.delivered_at,
        disputed: row.disputed,
      })),
      ...indexed.rows.filter((row) => !locallyLinkedJobs.has(row.job_id)).map((row) => ({
        outcome: row.outcome,
        validatorScore: row.validator_score / 100,
        approvalRating: null,
        amount: Number(row.amount),
        expectedSeconds: 0,
        startedAt: null,
        deliveredAt: null,
        disputed: false,
      })),
    ];
    return calculateReputation(observations);
  }

  private async updateReputationBySubtask(
    subtaskId: string,
    outcome: ReputationOutcome,
    details: { validatorScore?: number | null; approvalRating?: number | null; disputed?: boolean } = {},
  ): Promise<void> {
    const record = await this.db.query<{ assignment_id: string }>("SELECT assignment_id FROM agent_reputation_records WHERE subtask_id=$1", [subtaskId]);
    if (record.rows[0]) await this.updateReputationByAssignment(record.rows[0].assignment_id, outcome, details);
  }

  private async updateReputationByAssignment(
    assignmentId: string,
    outcome: ReputationOutcome,
    details: { validatorScore?: number | null; approvalRating?: number | null; disputed?: boolean } = {},
  ): Promise<void> {
    const result = await this.db.query<{ agent_id: string }>(
      `UPDATE agent_reputation_records SET outcome=$2,
         validator_score=COALESCE($3,validator_score),approval_rating=COALESCE($4,approval_rating),
         disputed=CASE WHEN $5 THEN TRUE ELSE disputed END,
         finalized_at=CASE WHEN $2='pending' THEN finalized_at ELSE NOW() END,updated_at=NOW()
       WHERE assignment_id=$1 RETURNING agent_id`,
      [assignmentId, outcome, details.validatorScore ?? null, details.approvalRating ?? null, details.disputed ?? false],
    );
    const agentId = result.rows[0]?.agent_id;
    if (!agentId) return;
    const summary = await this.getReputationSummary(agentId);
    await this.db.query("UPDATE agents SET reputation=$2 WHERE id=$1", [agentId, summary.reliabilityScore]);
  }

  private async mapAgentWithReputation(row: AgentRow, capability?: Capability): Promise<Agent> {
    const agent = mapAgent(row);
    const summary = await this.getReputationSummary(agent.id, capability);
    return { ...agent, reputation: summary.reliabilityScore, reputationSummary: summary };
  }
}

function mapTask(row: TaskRow): Task {
  return { id: row.id, objective: row.objective, expectedResult: row.expected_result, context: row.context ?? {}, constraints: row.constraints ?? [], network: row.network, contractAddress: row.contract_address, budget: Number(row.budget), currency: row.currency, deadline: row.deadline?.toISOString() ?? null, riskProfile: row.risk_profile, status: row.status, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() };
}

function mapSubtask(row: SubtaskRow, deliverableHash: string | null, trustDecision: TrustDecision | null, verificationPlan: VerificationPlan | null, validatorVerdicts: ValidatorVerdict[], riskDecision: RiskDecision | null): Subtask {
  return { id: row.id, taskId: row.task_id, planKey: row.plan_key, capability: row.capability, title: row.title, objective: row.objective, priority: row.priority, maxBudget: Number(row.max_budget), inputs: row.inputs ?? [], dependencies: row.dependencies ?? [], requiredOutputs: row.required_outputs ?? [], acceptanceCriteria: row.acceptance_criteria ?? [], verificationMethods: row.verification_methods ?? ["schema_validation"], delegationPolicy: row.delegation_policy ?? { allowed: false, maxDepth: 0, maxSubagents: 0, maxBudget: 0 }, status: row.status, agentId: row.agent_id, agentName: row.agent_name ?? null, agentSource: row.agent_source ?? null, agreedPrice: row.agreed_price === null || row.agreed_price === undefined ? null : Number(row.agreed_price), result: row.result, deliverableHash, trustDecision, verificationPlan, validatorVerdicts, riskDecision, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() };
}

function mapManagerRun(row: ManagerRunRow): ManagerRun {
  return { id: row.id, taskId: row.task_id, mode: row.mode, model: row.model, goalSummary: row.goal_summary, strategy: row.strategy, budgetReserve: Number(row.budget_reserve), assumptions: row.assumptions, attempts: row.attempts, createdAt: row.created_at.toISOString() };
}

function mapTaskEvent(row: TaskEventRow): TaskEvent { return { id: Number(row.id), taskId: row.task_id, eventType: row.event_type, message: row.message, metadata: row.metadata, createdAt: row.created_at.toISOString() }; }

function mapHumanEscalation(row: HumanEscalationRow): HumanEscalation {
  return {
    id: row.id, dedupeKey: row.dedupe_key, taskId: row.task_id, subtaskId: row.subtask_id, escrowId: row.escrow_id,
    category: row.category, severity: row.severity, status: row.status, title: row.title, summary: row.summary,
    evidence: row.evidence ?? {}, suggestedActions: row.suggested_actions ?? [], resolutionAction: row.resolution_action,
    resolutionNote: row.resolution_note, createdAt: row.created_at.toISOString(),
    acknowledgedAt: row.acknowledged_at?.toISOString() ?? null, resolvedAt: row.resolved_at?.toISOString() ?? null,
  };
}

function mapAgent(row: AgentRow): Agent {
  return { id: row.id, name: row.name, description: row.description, capabilities: row.capabilities ?? [], inputSchema: row.input_schema, outputSchema: row.output_schema, verificationMethods: row.verification_methods ?? ["schema_validation"], tools: row.tools ?? [], executorKind: row.executor_kind, source: row.source, canDelegate: row.can_delegate, price: Number(row.price), expectedSeconds: row.expected_seconds, reputation: Number(row.reputation), walletAddress: row.wallet_address, active: row.active, registry: row.registry_address && row.registry_agent_id && row.registry_chain_id && row.owner_address && row.profile_uri && row.profile_hash && row.indexed_block !== null ? { chainId: row.registry_chain_id, address: row.registry_address, agentId: row.registry_agent_id, ownerAddress: row.owner_address, profileUri: row.profile_uri, profileHash: row.profile_hash, indexedBlock: Number(row.indexed_block) } : null, reputationSummary: null };
}

function mapEscrowSettlement(row: EscrowSettlementRow): EscrowSettlement {
  return {
    id: row.id,
    taskId: row.task_id,
    subtaskId: row.subtask_id,
    assignmentId: row.assignment_id,
    jobId: row.job_id,
    protocolVersion: row.protocol_version,
    mode: row.mode,
    network: row.network,
    chainId: row.chain_id,
    currency: row.currency,
    tokenAddress: row.token_address,
    escrowAddress: row.escrow_address,
    agentRegistryAddress: row.agent_registry_address,
    registryAgentId: row.registry_agent_id,
    payerAddress: row.payer_address,
    agentAddress: row.agent_address,
    amount: Number(row.amount),
    amountRaw: row.amount_raw,
    state: row.state,
    verificationPlanHash: row.verification_plan_hash,
    capabilityHash: row.capability_hash,
    agentProfileHash: row.agent_profile_hash,
    jobCommitment: row.job_commitment,
    deliverableHash: row.deliverable_hash,
    submissionRoot: row.submission_root,
    verdictHash: row.verdict_hash,
    managerSummaryHash: row.manager_summary_hash,
    finalizationRoot: row.finalization_root,
    transactions: row.transactions ?? [],
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function mapDemoEscrow(row: DemoEscrowRow): DemoTreasurySnapshot["escrows"][number] {
  return {
    id: row.id, taskId: row.task_id, subtaskId: row.subtask_id, assignmentId: row.assignment_id,
    agentId: row.agent_id, agentName: row.agent_name, agentAddress: row.agent_address,
    amount: Number(row.amount), currency: row.currency, state: row.state, jobId: row.job_id,
    protocolVersion: row.protocol_version, simulation: true,
    verificationPlanHash: row.verification_plan_hash, assignmentHash: row.assignment_hash,
    capabilityHash: row.capability_hash, agentProfileHash: row.agent_profile_hash, jobCommitment: row.job_commitment,
    deliverableHash: row.deliverable_hash, evidenceRoot: row.evidence_root, artifactRoot: row.artifact_root,
    attemptsRoot: row.attempts_root, attemptCount: Number(row.attempt_count ?? 0), submissionRoot: row.submission_root,
    agentSignerAddress: row.agent_signer_address, agentSignature: row.agent_signature,
    verdictHash: row.verdict_hash, verdictRoot: row.verdict_root, managerSummaryHash: row.manager_summary_hash,
    finalizationRoot: row.finalization_root, trustSignerAddress: row.trust_signer_address, trustSignature: row.trust_signature,
    validatorAttestations: row.validator_attestations ?? [],
    disputeReasonHash: row.dispute_reason_hash, resolutionHash: row.resolution_hash,
    failureReason: row.failure_reason, deadline: row.deadline.toISOString(),
    createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
  };
}

function demoEscrowDeadline(task: Task): string {
  const fallback = Date.now() + 24 * 60 * 60 * 1_000;
  const milliseconds = task.deadline ? Date.parse(task.deadline) : fallback;
  if (!Number.isFinite(milliseconds) || milliseconds <= Date.now()) throw new Error("Demo escrow deadline must be in the future");
  return new Date(milliseconds).toISOString();
}

async function insertDemoLedger(transaction: Transaction, input: {
  escrowId: string; taskId: string; action: DemoTreasurySnapshot["ledger"][number]["action"];
  amount: number; currency: Task["currency"]; fromAccount: string; toAccount: string; commitmentHash?: string | null;
}): Promise<void> {
  const idempotencyKey = `${input.action}:${input.escrowId}`;
  const block = await transaction.query<{ block_number: string }>(
    "SELECT (COALESCE(MAX(block_number),99999)+1)::text AS block_number FROM demo_ledger_entries",
  );
  await transaction.query(
    `INSERT INTO demo_ledger_entries
      (escrow_id,task_id,action,amount,currency,from_account,to_account,transaction_hash,block_number,idempotency_key,
       protocol_version,commitment_hash,simulated)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'2.0',$11,TRUE) ON CONFLICT (idempotency_key) DO NOTHING`,
    [input.escrowId, input.taskId, input.action, input.amount, input.currency, input.fromAccount, input.toAccount,
      protocolHash({ idempotencyKey, commitmentHash: input.commitmentHash ?? null, amount: input.amount, from: input.fromAccount, to: input.toAccount }),
      Number(block.rows[0]!.block_number), idempotencyKey, input.commitmentHash ?? null],
  );
}

function demoHash(value: string): string { return `0x${createHash("sha256").update(`pandamesh-demo:${value}`).digest("hex")}`; }

function artifactContentLeaves(output: Record<string, unknown>): string[] {
  const artifacts = Array.isArray(output.artifacts) ? output.artifacts : [];
  const hashes = artifacts.flatMap((artifact) => {
    if (!artifact || typeof artifact !== "object") return [];
    const candidate = (artifact as Record<string, unknown>).contentHash;
    return typeof candidate === "string" && /^0x[a-fA-F0-9]{64}$/.test(candidate) ? [candidate] : [sha256Content(artifact)];
  });
  return hashes.length ? hashes : [sha256Content(output)];
}

function humanCapability(capability: string): string { return capability.split(".").at(-1)!.split("-").map((word) => word[0]!.toUpperCase() + word.slice(1)).join(" "); }
function syntheticWallet(seed: string): string { return `0x${createHash("sha256").update(seed).digest("hex").slice(0, 40)}`; }
function roundMoney(value: number): number { return Math.round(value * 1_000_000) / 1_000_000; }
function catalogAgentUuid(slug: string): string {
  if (slug === "market-scout") return "11111111-1111-4111-8111-111111111111";
  if (slug === "chain-lens") return "22222222-2222-4222-8222-222222222222";
  const hex = createHash("sha256").update(`pandamesh-catalog:${slug}`).digest("hex").slice(0, 32).split("");
  hex[12] = "4";
  hex[16] = ["8", "9", "a", "b"][Number.parseInt(hex[16]!, 16) % 4]!;
  const value = hex.join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}
function registryAgentUuid(chainId: number, registryAddress: string, registryAgentId: string): string {
  const hex = createHash("sha256").update(`${chainId}:${registryAddress.toLowerCase()}:${registryAgentId}`).digest("hex").slice(0, 32).split("");
  hex[12] = "4";
  hex[16] = ["8", "9", "a", "b"][Number.parseInt(hex[16]!, 16) % 4]!;
  const value = hex.join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}
