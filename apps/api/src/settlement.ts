import { createHash, randomUUID } from "node:crypto";
import {
  Contract,
  JsonRpcProvider,
  Wallet,
  getAddress,
  keccak256,
  parseUnits,
  toUtf8Bytes,
  type ContractTransactionResponse,
  type TransactionReceipt,
} from "ethers";
import type {
  Deliverable,
  EscrowLifecycleState,
  EscrowSettlement,
  EscrowTransaction,
  Task,
  TrustDecision,
} from "@pandamesh/shared";
import { Repository } from "./repository.js";
import { RiskPolicyEngine } from "./risk.js";
import { protocolHash } from "./simulation-crypto.js";

const BASE_SEPOLIA_CHAIN_ID = 84_532 as const;
const BASE_SEPOLIA_EXPLORER = "https://sepolia.basescan.org";
const addressPattern = /^0x[a-fA-F0-9]{40}$/;
const hashPattern = /^0x[a-fA-F0-9]{64}$/;

const tokenAbi = [
  "function allowance(address owner,address spender) view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
  "function decimals() view returns (uint8)",
] as const;

const escrowAbi = [
  "function paymentToken() view returns (address)",
  "function agentRegistry() view returns (address)",
  "function resolver() view returns (address)",
  "function getJobState(bytes32 jobId) view returns (uint8)",
  "function startJob(bytes32 jobId,uint256 amount,uint64 deadline,uint256 agentId,bytes32 capabilityHash,bytes32 agentProfileHash,bytes32 jobCommitment)",
  "function submitResultRootFor(bytes32 jobId,bytes32 submissionRoot)",
  "function finalizeJob(bytes32 jobId,bytes32 verdictRoot,bytes32 finalizationRoot,uint8 validatorScore,bool releaseToAgent)",
] as const;

export interface SettlementRuntimeStatus {
  ready: boolean;
  mode: "simulation" | "testnet";
  network: "pandamesh-demo-chain" | "base-sepolia";
  chainId: 31337 | 84532;
  signerAddress: string | null;
  tokenAddress: string | null;
  escrowAddress: string | null;
  registryAddress: string | null;
  message: string;
}

export interface SettlementCounts {
  released: number;
  held: number;
  internal: number;
}

export interface SettlementFailure {
  phase: "planning" | "hiring" | "execution" | "verification" | "summary" | "settlement";
  reason: string;
  timeout: boolean;
}

export interface SettlementCoordinator {
  prepare(taskId: string): Promise<void>;
  submit(taskId: string, deliverable: Deliverable): Promise<void>;
  finalize(taskId: string): Promise<SettlementCounts>;
  fail(taskId: string, failure: SettlementFailure): Promise<void>;
  reconcile(taskId: string): Promise<EscrowSettlement[]>;
}

export interface EscrowGatewayConfiguration {
  tokenAddress: string;
  escrowAddress: string;
  registryAddress: string;
  payerAddress: string;
  confirmations: number;
}

export interface GatewayResult {
  state: EscrowLifecycleState;
  transactions: EscrowTransaction[];
}

export interface EscrowGateway {
  readonly configuration: EscrowGatewayConfiguration;
  amountToRaw(amount: number): string;
  prepare(settlement: EscrowSettlement, deadline: bigint): Promise<GatewayResult>;
  submit(settlement: EscrowSettlement, submissionRoot: string): Promise<GatewayResult>;
  settle(settlement: EscrowSettlement, approved: boolean, verdictRoot: string, finalizationRoot: string, validatorScore: number): Promise<GatewayResult>;
  reconcile(transaction: EscrowTransaction): Promise<EscrowTransaction>;
}

export function createSettlementRuntime(
  repository: Repository,
  riskPolicy: RiskPolicyEngine,
  environment: NodeJS.ProcessEnv = process.env,
): { coordinator: SettlementCoordinator; status: SettlementRuntimeStatus } {
  if (environment.SETTLEMENT_MODE !== "testnet") {
    return {
      coordinator: new SimulatedSettlementCoordinator(repository),
      status: {
        ready: true,
        mode: "simulation",
        network: "pandamesh-demo-chain",
        chainId: 31_337,
        signerAddress: null,
        tokenAddress: null,
        escrowAddress: null,
        registryAddress: null,
        message: "Local protocol v2 simulates three on-chain commitments with real hashes and test-key signatures; no RPC, gas, wallet, or broadcast is used.",
      },
    };
  }

  const rpcUrl = environment.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org";
  const privateKey = environment.BASE_SEPOLIA_PRIVATE_KEY;
  const tokenAddress = environment.BASE_SEPOLIA_MOCK_USDC_ADDRESS;
  const escrowAddress = environment.BASE_SEPOLIA_ESCROW_ADDRESS;
  const registryAddress = environment.BASE_SEPOLIA_AGENT_REGISTRY_ADDRESS;
  const confirmations = boundedInteger(environment.BASE_SEPOLIA_CONFIRMATIONS, 2, 1, 20);
  const missing = [
    !privateKey ? "BASE_SEPOLIA_PRIVATE_KEY" : null,
    !tokenAddress ? "BASE_SEPOLIA_MOCK_USDC_ADDRESS" : null,
    !escrowAddress ? "BASE_SEPOLIA_ESCROW_ADDRESS" : null,
    !registryAddress ? "BASE_SEPOLIA_AGENT_REGISTRY_ADDRESS" : null,
  ].filter((item): item is string => Boolean(item));

  if (missing.length > 0 || !addressPattern.test(tokenAddress ?? "") || !addressPattern.test(escrowAddress ?? "") || !addressPattern.test(registryAddress ?? "")) {
    const reason = missing.length > 0 ? `missing ${missing.join(", ")}` : "invalid contract address configuration";
    return unavailableRuntime(repository, reason);
  }

  try {
    const gateway = new BaseSepoliaEscrowGateway({
      rpcUrl,
      privateKey: privateKey!,
      tokenAddress: tokenAddress!,
      escrowAddress: escrowAddress!,
      registryAddress: registryAddress!,
      confirmations,
    });
    return {
      coordinator: new OnchainSettlementCoordinator(repository, riskPolicy, gateway),
      status: {
        ready: true,
        mode: "testnet",
        network: "base-sepolia",
        chainId: BASE_SEPOLIA_CHAIN_ID,
        signerAddress: gateway.configuration.payerAddress,
        tokenAddress: gateway.configuration.tokenAddress,
        escrowAddress: gateway.configuration.escrowAddress,
        registryAddress: gateway.configuration.registryAddress,
        message: `Base Sepolia escrow configured with ${confirmations} confirmation(s); chain and contract identities are verified before signing.`,
      },
    };
  } catch (error) {
    return unavailableRuntime(repository, errorMessage(error));
  }
}

export class SimulatedSettlementCoordinator implements SettlementCoordinator {
  constructor(private readonly repository: Repository) {}

  async prepare(taskId: string): Promise<void> { await this.repository.prepareDemoEscrows(taskId); }
  async submit(taskId: string, deliverable: Deliverable): Promise<void> { await this.repository.submitDemoEscrow(taskId, deliverable); }
  async reconcile(): Promise<EscrowSettlement[]> { return []; }
  async finalize(taskId: string): Promise<SettlementCounts> {
    return this.repository.finalizeDemoEscrows(taskId);
  }
  async fail(taskId: string, failure: SettlementFailure): Promise<void> { await this.repository.failDemoEscrows(taskId, failure); }
}

export class OnchainSettlementCoordinator implements SettlementCoordinator {
  constructor(
    private readonly repository: Repository,
    private readonly riskPolicy: RiskPolicyEngine,
    private readonly gateway: EscrowGateway,
  ) {}

  async prepare(taskId: string): Promise<void> {
    const task = await this.requiredTask(taskId);
    if (task.currency !== "TEST_USDC") {
      throw new Error(`Base Sepolia adapter supports TEST_USDC, received ${task.currency}`);
    }
    const candidates = await this.repository.listExternalSettlementCandidates(taskId);
    for (const candidate of candidates) {
      const paymentDecision = this.riskPolicy.evaluatePaymentIntent({
        action: "escrow_lock",
        network: "base-sepolia",
        currency: task.currency,
        amount: candidate.amount,
        recipient: candidate.agentAddress,
        escrowId: jobId(taskId, candidate.subtaskId),
      });
      if (!paymentDecision.allowed) throw new Error(`Risk Policy blocked escrow lock for ${candidate.subtaskId}: ${paymentDecision.summary}`);

      let settlement = await this.repository.getEscrowSettlementBySubtask(candidate.subtaskId);
      if (!settlement) {
        if (!candidate.registryAgentId || !candidate.registryAddress || !candidate.profileHash) {
          throw new Error(`External agent ${candidate.agentId} is not backed by an indexed on-chain identity`);
        }
        if (getAddress(candidate.registryAddress) !== this.gateway.configuration.registryAddress) {
          throw new Error(`External agent ${candidate.agentId} belongs to a different Agent Registry`);
        }
        const now = new Date().toISOString();
        const settlementJobId = jobId(taskId, candidate.subtaskId);
        const verificationPlanHash = requireHash(candidate.verificationPlanHash, "verification plan");
        const capabilityHash = keccak256(toUtf8Bytes(candidate.capability));
        const agentProfileHash = requireHash(candidate.profileHash, "agent profile");
        const amountRaw = this.gateway.amountToRaw(candidate.amount);
        const jobCommitment = protocolHash({
          protocolVersion: "2.0",
          jobId: settlementJobId,
          assignmentId: candidate.assignmentId,
          verificationPlanHash,
          capabilityHash,
          agentProfileHash,
          registryAgentId: candidate.registryAgentId,
          amountRaw,
          currency: "TEST_USDC",
        });
        settlement = {
          id: randomUUID(),
          taskId,
          subtaskId: candidate.subtaskId,
          assignmentId: candidate.assignmentId,
          jobId: settlementJobId,
          protocolVersion: "2.0",
          mode: "testnet",
          network: "base-sepolia",
          chainId: BASE_SEPOLIA_CHAIN_ID,
          currency: "TEST_USDC",
          tokenAddress: this.gateway.configuration.tokenAddress,
          escrowAddress: this.gateway.configuration.escrowAddress,
          agentRegistryAddress: this.gateway.configuration.registryAddress,
          registryAgentId: candidate.registryAgentId,
          payerAddress: this.gateway.configuration.payerAddress,
          agentAddress: getAddress(candidate.agentAddress),
          amount: candidate.amount,
          amountRaw,
          state: "Preparing",
          verificationPlanHash,
          capabilityHash,
          agentProfileHash,
          jobCommitment,
          deliverableHash: null,
          submissionRoot: null,
          verdictHash: null,
          managerSummaryHash: null,
          finalizationRoot: null,
          transactions: [],
          createdAt: now,
          updatedAt: now,
        };
        await this.repository.saveEscrowSettlement(settlement);
      }

      try {
        const result = await this.gateway.prepare(settlement, escrowDeadline(task));
        settlement = mergeResult(settlement, result);
        await this.repository.saveEscrowSettlement(settlement);
        await this.repository.addEvent(taskId, "escrow.assigned", "Base Sepolia escrow started, funded, and assigned atomically", eventMetadata(settlement));
      } catch (error) {
        settlement = mergeFailure(settlement, error);
        await this.repository.saveEscrowSettlement(settlement);
        await this.repository.addEvent(taskId, "escrow.failed", "Base Sepolia escrow preparation failed closed", { ...eventMetadata(settlement), error: errorMessage(error) });
        throw error;
      }
    }
  }

  async submit(taskId: string, deliverable: Deliverable): Promise<void> {
    let settlement = await this.repository.getEscrowSettlementBySubtask(deliverable.subtaskId);
    if (!settlement) return;
    try {
      const deliverableHash = requireHash(deliverable.contentHash, "deliverable");
      const submissionRoot = protocolHash({
        protocolVersion: "2.0",
        jobId: settlement.jobId,
        deliverableHash,
      });
      const result = await this.gateway.submit(settlement, submissionRoot);
      settlement = { ...mergeResult(settlement, result), deliverableHash, submissionRoot };
      await this.repository.saveEscrowSettlement(settlement);
      await this.repository.addEvent(taskId, "escrow.result_committed", "Compact submission root committed to Base Sepolia escrow", eventMetadata(settlement));
    } catch (error) {
      settlement = mergeFailure(settlement, error);
      await this.repository.saveEscrowSettlement(settlement);
      throw error;
    }
  }

  async finalize(taskId: string): Promise<SettlementCounts> {
    const task = await this.requiredTask(taskId);
    const external = task.settlements;
    const managerSummaryHash = requireHash(task.synthesis?.contentHash ?? "", "Manager summary");
    let released = 0;
    let held = 0;
    for (const existing of external) {
      const subtask = task.subtasks.find((item) => item.id === existing.subtaskId);
      if (!subtask?.trustDecision) throw new Error(`No Trust decision for escrow ${existing.jobId}`);
      const approved = subtask.trustDecision.approved && subtask.trustDecision.paymentRecommendation === "release";
      if (approved) {
        const paymentDecision = this.riskPolicy.evaluatePaymentIntent({
          action: "escrow_release",
          network: "base-sepolia",
          currency: existing.currency,
          amount: existing.amount,
          recipient: existing.agentAddress,
          escrowId: existing.jobId,
        });
        if (!paymentDecision.allowed) throw new Error(`Risk Policy blocked escrow release for ${existing.subtaskId}: ${paymentDecision.summary}`);
      }
      if (!existing.submissionRoot) throw new Error(`No submission root for escrow ${existing.jobId}`);
      const verdictHash = trustCommitment(subtask.trustDecision, subtask.validatorVerdicts);
      const finalizationRoot = protocolHash({
        protocolVersion: "2.0",
        jobId: existing.jobId,
        submissionRoot: existing.submissionRoot,
        verdictRoot: verdictHash,
        managerSummaryHash,
        settlement: approved ? "release" : "hold",
      });
      let settlement = existing;
      try {
        const result = await this.gateway.settle(settlement, approved, verdictHash, finalizationRoot, Math.round(subtask.trustDecision.score * 100));
        settlement = { ...mergeResult(settlement, result), verdictHash, managerSummaryHash, finalizationRoot };
        await this.repository.saveEscrowSettlement(settlement);
        await this.repository.recordOnchainPayment(settlement);
        await this.repository.addEvent(taskId, approved ? "payment.released_onchain" : "payment.held_onchain", approved
          ? "Verified external-agent payment released from Base Sepolia escrow"
          : "External-agent payment held in Base Sepolia escrow", eventMetadata(settlement));
        if (approved) released += 1;
        else held += 1;
      } catch (error) {
        settlement = mergeFailure(settlement, error);
        await this.repository.saveEscrowSettlement(settlement);
        throw error;
      }
    }
    const internal = task.subtasks.filter((item) => item.agentSource === "internal").length;
    if (external.length === 0) {
      await this.repository.addEvent(taskId, "payment.not_required", `${internal} permanent internal assignment(s) required no escrow payment`, { internalAssignments: internal });
    }
    return { released, held, internal };
  }

  async fail(taskId: string, failure: SettlementFailure): Promise<void> {
    const task = await this.requiredTask(taskId);
    const failureHash = protocolHash({ protocolVersion: "2.0", taskId, ...failure });
    for (const existing of task.settlements) {
      if (existing.state === "Submitted") {
        try {
          if (!existing.submissionRoot) throw new Error(`No submission root for escrow ${existing.jobId}`);
          const finalizationRoot = protocolHash({
            protocolVersion: "2.0",
            jobId: existing.jobId,
            submissionRoot: existing.submissionRoot,
            verdictRoot: failureHash,
            managerSummaryHash: null,
            settlement: "hold",
          });
          const result = await this.gateway.settle(existing, false, failureHash, finalizationRoot, 0);
          const settlement = { ...mergeResult(existing, result), verdictHash: failureHash, finalizationRoot };
          await this.repository.saveEscrowSettlement(settlement);
          await this.repository.recordOnchainPayment(settlement);
          await this.repository.addEvent(taskId, "payment.held_onchain", "Workflow failure forced submitted work into a fail-closed hold", { ...eventMetadata(settlement), phase: failure.phase });
        } catch (error) {
          const settlement = mergeFailure(existing, error);
          await this.repository.saveEscrowSettlement(settlement);
          await this.repository.addEvent(taskId, "escrow.failure_recovery_failed", "Could not commit the fail-closed hold; manual reconciliation is required", { ...eventMetadata(settlement), error: errorMessage(error) });
        }
      } else if (["Preparing", "Created", "Funded", "Assigned"].includes(existing.state)) {
        await this.repository.addEvent(taskId, "escrow.timeout_refund_pending", "No result was submitted; on-chain funds remain locked until the payer can claim the deadline refund", {
          ...eventMetadata(existing), phase: failure.phase, failureHash,
        });
      }
    }
  }

  async reconcile(taskId: string): Promise<EscrowSettlement[]> {
    const task = await this.requiredTask(taskId);
    const reconciled: EscrowSettlement[] = [];
    for (const existing of task.settlements) {
      const transactions = await Promise.all(existing.transactions.map((transaction) => this.gateway.reconcile(transaction)));
      const orphaned = transactions.some((transaction) => transaction.status === "orphaned" || transaction.status === "reverted");
      const settlement = {
        ...existing,
        state: orphaned ? "Failed" as const : existing.state,
        transactions,
        updatedAt: new Date().toISOString(),
      };
      await this.repository.saveEscrowSettlement(settlement);
      reconciled.push(settlement);
    }
    await this.repository.addEvent(taskId, "escrow.reconciled", "Stored settlement receipts reconciled with Base Sepolia canonical blocks", {
      settlements: reconciled.length,
      orphanedTransactions: reconciled.flatMap((item) => item.transactions).filter((item) => item.status === "orphaned").length,
    });
    return reconciled;
  }

  private async requiredTask(taskId: string) {
    const task = await this.repository.getTask(taskId);
    if (!task) throw new Error("Task not found during settlement");
    return task;
  }
}

export class BaseSepoliaEscrowGateway implements EscrowGateway {
  readonly configuration: EscrowGatewayConfiguration;
  private readonly provider: JsonRpcProvider;
  private readonly signer: Wallet;
  private readonly token: Contract;
  private readonly escrow: Contract;
  private verificationPromise: Promise<void> | null = null;

  constructor(input: { rpcUrl: string; privateKey: string; tokenAddress: string; escrowAddress: string; registryAddress: string; confirmations: number }) {
    this.provider = new JsonRpcProvider(input.rpcUrl, { name: "base-sepolia", chainId: BASE_SEPOLIA_CHAIN_ID }, { staticNetwork: true });
    this.signer = new Wallet(input.privateKey, this.provider);
    this.configuration = {
      tokenAddress: getAddress(input.tokenAddress),
      escrowAddress: getAddress(input.escrowAddress),
      registryAddress: getAddress(input.registryAddress),
      payerAddress: this.signer.address,
      confirmations: input.confirmations,
    };
    this.token = new Contract(this.configuration.tokenAddress, tokenAbi, this.signer);
    this.escrow = new Contract(this.configuration.escrowAddress, escrowAbi, this.signer);
  }

  amountToRaw(amount: number): string {
    return parseUnits(decimalAmount(amount), 6).toString();
  }

  async prepare(settlement: EscrowSettlement, deadline: bigint): Promise<GatewayResult> {
    await this.verifyConfiguration();
    const transactions: EscrowTransaction[] = [];
    const amount = BigInt(settlement.amountRaw);
    let state = await this.jobState(settlement.jobId);
    if (state === 0) {
      const balance = BigInt(String(await this.read(this.token, "balanceOf", [this.signer.address])));
      if (balance < amount) throw new Error(`MockUSDC balance ${balance} is below required escrow amount ${amount}`);
      const allowance = BigInt(String(await this.read(this.token, "allowance", [this.signer.address, this.configuration.escrowAddress])));
      if (allowance < amount) {
        throw new Error(`Escrow allowance ${allowance} is below ${amount}; approve the escrow once before starting jobs`);
      }
      transactions.push(await this.send(`${settlement.jobId}:start`, "start", () => this.write(this.escrow, "startJob", [
        settlement.jobId,
        amount,
        deadline,
        BigInt(settlement.registryAgentId),
        settlement.capabilityHash,
        settlement.agentProfileHash,
        settlement.jobCommitment,
      ]), transactions));
      state = await this.jobState(settlement.jobId);
    }
    if (state !== 3) throw new Error(`Escrow ${settlement.jobId} is in unexpected state ${state} after preparation`);
    return { state: "Assigned", transactions };
  }

  async submit(settlement: EscrowSettlement, submissionRoot: string): Promise<GatewayResult> {
    await this.verifyConfiguration();
    let state = await this.jobState(settlement.jobId);
    const transactions: EscrowTransaction[] = [];
    if (state === 3) {
      transactions.push(await this.send(`${settlement.jobId}:submit`, "submit", () => this.write(this.escrow, "submitResultRootFor", [settlement.jobId, submissionRoot]), transactions));
      state = await this.jobState(settlement.jobId);
    }
    if (state !== 4) throw new Error(`Escrow ${settlement.jobId} cannot accept a deliverable in state ${state}`);
    return { state: "Submitted", transactions };
  }

  async settle(settlement: EscrowSettlement, approved: boolean, verdictRoot: string, finalizationRoot: string, validatorScore: number): Promise<GatewayResult> {
    await this.verifyConfiguration();
    let state = await this.jobState(settlement.jobId);
    const transactions: EscrowTransaction[] = [];
    if (state === 4) {
      transactions.push(await this.send(`${settlement.jobId}:finalize`, "finalize", () => this.write(this.escrow, "finalizeJob", [
        settlement.jobId,
        verdictRoot,
        finalizationRoot,
        validatorScore,
        approved,
      ]), transactions));
      state = await this.jobState(settlement.jobId);
    }
    const expectedState = approved ? 8 : 6;
    if (state !== expectedState) throw new Error(`Escrow ${settlement.jobId} was not ${approved ? "released" : "held"}; state ${state}`);
    return { state: approved ? "Released" : "Held", transactions };
  }

  async reconcile(transaction: EscrowTransaction): Promise<EscrowTransaction> {
    if (!transaction.transactionHash) return transaction;
    const receipt = await this.provider.getTransactionReceipt(transaction.transactionHash);
    if (!receipt) return { ...transaction, status: "orphaned", confirmations: 0, error: "Confirmed receipt is no longer available", recordedAt: new Date().toISOString() };
    const canonicalBlock = await this.provider.getBlock(receipt.blockNumber);
    if (!canonicalBlock || canonicalBlock.hash !== receipt.blockHash) {
      return { ...transaction, status: "orphaned", confirmations: 0, error: "Receipt block is not canonical", recordedAt: new Date().toISOString() };
    }
    const latest = await this.provider.getBlockNumber();
    return {
      ...transaction,
      status: receipt.status === 1 ? "reconciled" : "reverted",
      blockNumber: receipt.blockNumber,
      blockHash: receipt.blockHash,
      confirmations: Math.max(0, latest - receipt.blockNumber + 1),
      error: receipt.status === 1 ? null : "Transaction reverted",
      recordedAt: new Date().toISOString(),
    };
  }

  private async verifyConfiguration(): Promise<void> {
    this.verificationPromise ??= (async () => {
      const network = await this.provider.getNetwork();
      if (Number(network.chainId) !== BASE_SEPOLIA_CHAIN_ID) throw new Error(`RPC chain mismatch: ${network.chainId}`);
      const [tokenCode, escrowCode, registryCode] = await Promise.all([
        this.provider.getCode(this.configuration.tokenAddress),
        this.provider.getCode(this.configuration.escrowAddress),
        this.provider.getCode(this.configuration.registryAddress),
      ]);
      if (tokenCode === "0x" || escrowCode === "0x" || registryCode === "0x") throw new Error("Configured token, escrow, or Agent Registry address has no deployed bytecode");
      const [paymentToken, agentRegistry, resolver, decimals] = await Promise.all([
        this.read(this.escrow, "paymentToken"),
        this.read(this.escrow, "agentRegistry"),
        this.read(this.escrow, "resolver"),
        this.read(this.token, "decimals"),
      ]);
      if (getAddress(String(paymentToken)) !== this.configuration.tokenAddress) throw new Error("Escrow payment token does not match configuration");
      if (getAddress(String(agentRegistry)) !== this.configuration.registryAddress) throw new Error("Escrow Agent Registry does not match configuration");
      if (getAddress(String(resolver)) !== this.signer.address) throw new Error("Configured signer is not the escrow resolver");
      if (Number(decimals) !== 6) throw new Error(`Configured test stablecoin has ${decimals} decimals instead of 6`);
    })();
    return this.verificationPromise;
  }

  private async jobState(job: string): Promise<number> {
    return Number(await this.read(this.escrow, "getJobState", [job]));
  }

  private async read(contract: Contract, functionName: string, args: unknown[] = []): Promise<unknown> {
    return contract.getFunction(functionName)(...args);
  }

  private async write(contract: Contract, functionName: string, args: unknown[]): Promise<ContractTransactionResponse> {
    return contract.getFunction(functionName)(...args) as Promise<ContractTransactionResponse>;
  }

  private async send(
    idempotencyKey: string,
    action: EscrowTransaction["action"],
    operation: () => Promise<ContractTransactionResponse>,
    completed: EscrowTransaction[],
  ): Promise<EscrowTransaction> {
    let transaction: ContractTransactionResponse | null = null;
    try {
      transaction = await operation();
      const receipt = await transaction.wait(this.configuration.confirmations);
      if (!receipt) throw new Error("Transaction was not mined");
      const record = receiptRecord(idempotencyKey, action, transaction.hash, receipt, this.configuration.confirmations);
      if (receipt.status !== 1) throw new SettlementTransactionError("Transaction reverted", [...completed, record]);
      return record;
    } catch (error) {
      if (error instanceof SettlementTransactionError) throw error;
      const receipt = transaction ? await this.provider.getTransactionReceipt(transaction.hash).catch(() => null) : null;
      const record = receipt && transaction
        ? receiptRecord(idempotencyKey, action, transaction.hash, receipt, 0, errorMessage(error))
        : null;
      throw new SettlementTransactionError(errorMessage(error), [...completed, ...(record ? [record] : [])]);
    }
  }
}

class UnavailableSettlementCoordinator implements SettlementCoordinator {
  constructor(private readonly repository: Repository, private readonly reason: string) {}
  async prepare(taskId: string): Promise<void> {
    if ((await this.repository.listExternalSettlementCandidates(taskId)).length > 0) {
      throw new Error(`Base Sepolia settlement is not ready: ${this.reason}`);
    }
  }
  async submit(): Promise<void> {}
  async finalize(taskId: string): Promise<SettlementCounts> { return this.repository.recordApprovedPayments(taskId); }
  async fail(): Promise<void> {}
  async reconcile(): Promise<EscrowSettlement[]> { throw new Error(`Base Sepolia settlement is not ready: ${this.reason}`); }
}

class SettlementTransactionError extends Error {
  constructor(message: string, readonly transactions: EscrowTransaction[]) { super(message); }
}

function unavailableRuntime(repository: Repository, reason: string) {
  return {
    coordinator: new UnavailableSettlementCoordinator(repository, reason),
    status: {
      ready: false,
      mode: "testnet" as const,
      network: "base-sepolia" as const,
      chainId: BASE_SEPOLIA_CHAIN_ID,
      signerAddress: null,
      tokenAddress: null,
      escrowAddress: null,
      registryAddress: null,
      message: `Testnet mode requested but settlement is unavailable: ${reason}`,
    },
  };
}

function receiptRecord(
  idempotencyKey: string,
  action: EscrowTransaction["action"],
  transactionHash: string,
  receipt: TransactionReceipt,
  confirmations: number,
  error: string | null = null,
): EscrowTransaction {
  return {
    idempotencyKey,
    action,
    transactionHash,
    status: receipt.status === 1 ? "confirmed" : "reverted",
    blockNumber: receipt.blockNumber,
    blockHash: receipt.blockHash,
    confirmations,
    explorerUrl: `${BASE_SEPOLIA_EXPLORER}/tx/${transactionHash}`,
    error,
    recordedAt: new Date().toISOString(),
  };
}

function mergeResult(settlement: EscrowSettlement, result: GatewayResult): EscrowSettlement {
  const existing = new Map(settlement.transactions.map((transaction) => [transaction.idempotencyKey, transaction]));
  for (const transaction of result.transactions) existing.set(transaction.idempotencyKey, transaction);
  return { ...settlement, state: result.state, transactions: [...existing.values()], updatedAt: new Date().toISOString() };
}

function mergeFailure(settlement: EscrowSettlement, error: unknown): EscrowSettlement {
  const transactions = error instanceof SettlementTransactionError ? error.transactions : [];
  return mergeResult(settlement, { state: "Failed", transactions });
}

function eventMetadata(settlement: EscrowSettlement): Record<string, unknown> {
  const last = settlement.transactions.at(-1);
  return {
    subtaskId: settlement.subtaskId,
    jobId: settlement.jobId,
    state: settlement.state,
    amount: settlement.amount,
    currency: settlement.currency,
    transactionHash: last?.transactionHash ?? null,
    blockNumber: last?.blockNumber ?? null,
    explorerUrl: last?.explorerUrl ?? null,
  };
}

function escrowDeadline(task: Task): bigint {
  const fallback = Date.now() + 24 * 60 * 60 * 1_000;
  const milliseconds = task.deadline ? Date.parse(task.deadline) : fallback;
  if (!Number.isFinite(milliseconds) || milliseconds <= Date.now()) throw new Error("Escrow deadline must be in the future");
  return BigInt(Math.floor(milliseconds / 1_000));
}

function jobId(taskId: string, subtaskId: string): string {
  return hashText(`pandamesh:${taskId}:${subtaskId}`);
}

function trustCommitment(decision: TrustDecision, verdicts: unknown[]): string {
  return protocolHash({ protocolVersion: "2.0", decision, verdicts });
}

function hashText(value: string): string { return `0x${createHash("sha256").update(value).digest("hex")}`; }
function requireHash(value: string, label: string): string {
  if (!hashPattern.test(value)) throw new Error(`Invalid ${label} SHA-256 commitment`);
  return value;
}
function decimalAmount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) throw new Error("Settlement amount must be positive");
  return value.toFixed(6).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
}
function boundedInteger(value: string | undefined, fallback: number, minimum: number, maximum: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : fallback;
}
function errorMessage(error: unknown): string { return error instanceof Error ? error.message : String(error); }
