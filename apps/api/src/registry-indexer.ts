import {
  Interface,
  JsonRpcProvider,
  formatUnits,
  getAddress,
  keccak256,
  toUtf8Bytes,
  type Log,
} from "ethers";
import { capabilitySchema, type AgentMarketplace, type Capability, type VerificationMethod } from "@pandamesh/shared";
import { z } from "zod";
import { Repository, type IndexedAgentProfile } from "./repository.js";
import { marketplaceProfile } from "./marketplace-catalog.js";

const BASE_SEPOLIA_CHAIN_ID = 84_532;
const addressPattern = /^0x[a-fA-F0-9]{40}$/;
const hashPattern = /^0x[a-fA-F0-9]{64}$/;

const registryInterface = new Interface([
  "event AgentRegistered(uint256 indexed agentId,address indexed owner,address indexed payoutWallet,string profileURI,bytes32 profileHash)",
  "event AgentProfileUpdated(uint256 indexed agentId,string profileURI,bytes32 profileHash)",
  "event AgentStatusUpdated(uint256 indexed agentId,bool active)",
  "event AgentPayoutWalletUpdated(uint256 indexed agentId,address indexed previousWallet,address indexed newWallet)",
  "event CapabilitySet(uint256 indexed agentId,bytes32 indexed capabilityHash,string capability,uint256 price,bool enabled)",
  "event ReputationOutcomeRecorded(uint256 indexed agentId,bytes32 indexed capabilityHash,bytes32 indexed jobId,uint8 outcome,uint8 validatorScore,uint256 amount,bytes32 verdictHash)",
]);

const profileSchema = z.object({
  schemaVersion: z.literal("1.0"),
  slug: z.string().regex(/^[a-z0-9-]{2,80}$/),
  name: z.string().min(3).max(120),
  description: z.string().min(10).max(600),
  inputSchema: z.string().min(3).max(100),
  outputSchema: z.string().min(3).max(100),
  verificationMethods: z.array(z.enum(["schema_validation", "source_replay", "automated_tests", "ai_review", "human_review"])).min(1).max(4),
  tools: z.array(z.string().min(1).max(100)).max(12),
  executorKind: z.enum(["market", "onchain", "adaptive_openai"]),
  canDelegate: z.boolean(),
  expectedSeconds: z.number().int().min(1).max(3600),
});

export type RegistryChainEvent =
  | { name: "AgentRegistered"; agentId: string; owner: string; payoutWallet: string; profileUri: string; profileHash: string; blockNumber: number; logIndex: number; transactionHash: string }
  | { name: "AgentProfileUpdated"; agentId: string; profileUri: string; profileHash: string; blockNumber: number; logIndex: number; transactionHash: string }
  | { name: "AgentStatusUpdated"; agentId: string; active: boolean; blockNumber: number; logIndex: number; transactionHash: string }
  | { name: "AgentPayoutWalletUpdated"; agentId: string; newWallet: string; blockNumber: number; logIndex: number; transactionHash: string }
  | { name: "CapabilitySet"; agentId: string; capabilityHash: string; capability: Capability; price: number; enabled: boolean; blockNumber: number; logIndex: number; transactionHash: string }
  | { name: "ReputationOutcomeRecorded"; agentId: string; capabilityHash: string; jobId: string; outcome: "approved" | "held" | "refunded" | "timed_out"; validatorScore: number; amount: number; verdictHash: string; blockNumber: number; logIndex: number; transactionHash: string };

export interface RegistryEventSource {
  readonly chainId: number;
  readonly registryAddress: string;
  verify(): Promise<void>;
  getLatestBlock(): Promise<number>;
  getBlockHash(blockNumber: number): Promise<string>;
  getEvents(fromBlock: number, toBlock: number): Promise<RegistryChainEvent[]>;
}

export interface RegistryIndexerStatus {
  ready: boolean;
  mode: "simulation" | "onchain";
  chainId: number;
  registryAddress: string | null;
  deploymentBlock: number | null;
  lastIndexedBlock: number | null;
  message: string;
}

export interface RegistryIndexerRuntime {
  indexer: AgentRegistryIndexer;
  status: RegistryIndexerStatus;
}

export class AgentRegistryIndexer {
  private activeSync: Promise<RegistryIndexerStatus> | null = null;

  constructor(
    private readonly repository: Repository,
    private readonly source: RegistryEventSource | null,
    private readonly deploymentBlock: number,
    private readonly confirmations: number,
    readonly status: RegistryIndexerStatus,
    private readonly profileLoader: (uri: string, expectedHash: string) => Promise<IndexedAgentProfile> = loadProfile,
  ) {}

  sync(): Promise<RegistryIndexerStatus> {
    if (!this.source) return Promise.resolve(this.status);
    this.activeSync ??= this.performSync().finally(() => { this.activeSync = null; });
    return this.activeSync;
  }

  async marketplace(): Promise<AgentMarketplace> {
    const agents = await this.repository.listAgents();
    return {
      mode: this.status.mode,
      ready: this.status.ready,
      chainId: this.status.chainId,
      registryAddress: this.status.registryAddress,
      lastIndexedBlock: this.status.lastIndexedBlock,
      message: this.status.message,
      agents: this.status.mode === "onchain" ? agents.filter((agent) => agent.source === "internal" || Boolean(agent.registry)) : agents,
    };
  }

  private async performSync(): Promise<RegistryIndexerStatus> {
    const source = this.source!;
    try {
      await source.verify();
      const state = await this.repository.getRegistryIndexState(source.chainId, source.registryAddress, this.deploymentBlock);
      if (state.lastIndexedBlock !== null && state.lastIndexedBlockHash) {
        const canonicalHash = await source.getBlockHash(state.lastIndexedBlock);
        if (canonicalHash.toLowerCase() !== state.lastIndexedBlockHash.toLowerCase()) {
          throw new Error(`Registry index reorg detected at block ${state.lastIndexedBlock}; rebuild is required`);
        }
      }

      const safeHead = Math.max(this.deploymentBlock - 1, (await source.getLatestBlock()) - this.confirmations);
      let cursor = state.lastIndexedBlock === null ? this.deploymentBlock : state.lastIndexedBlock + 1;
      while (cursor <= safeHead) {
        const toBlock = Math.min(cursor + 1_999, safeHead);
        const events = await source.getEvents(cursor, toBlock);
        for (const event of events) await this.apply(event);
        const blockHash = await source.getBlockHash(toBlock);
        await this.repository.saveRegistryIndexState({ ...state, lastIndexedBlock: toBlock, lastIndexedBlockHash: blockHash });
        this.status.lastIndexedBlock = toBlock;
        cursor = toBlock + 1;
      }
      this.status.ready = true;
      this.status.message = this.status.lastIndexedBlock === null
        ? "On-chain Agent Registry is verified and waiting for confirmed events"
        : `On-chain Agent Registry indexed through block ${this.status.lastIndexedBlock}`;
    } catch (error) {
      this.status.ready = false;
      this.status.message = `Agent Registry indexer failed closed: ${errorMessage(error)}`;
      throw error;
    }
    return this.status;
  }

  private async apply(event: RegistryChainEvent): Promise<void> {
    const common = { chainId: this.source!.chainId, registryAddress: this.source!.registryAddress, registryAgentId: event.agentId, indexedBlock: event.blockNumber };
    switch (event.name) {
      case "AgentRegistered": {
        const profile = await this.profileLoader(event.profileUri, event.profileHash);
        await this.repository.upsertIndexedAgent({ ...common, ownerAddress: event.owner, walletAddress: event.payoutWallet, profileUri: event.profileUri, profileHash: event.profileHash, active: true, profile });
        break;
      }
      case "AgentProfileUpdated": {
        const profile = await this.profileLoader(event.profileUri, event.profileHash);
        await this.repository.updateIndexedAgent({ ...common, profileUri: event.profileUri, profileHash: event.profileHash, profile });
        break;
      }
      case "AgentStatusUpdated":
        await this.repository.updateIndexedAgent({ ...common, active: event.active });
        break;
      case "AgentPayoutWalletUpdated":
        await this.repository.updateIndexedAgent({ ...common, walletAddress: event.newWallet });
        break;
      case "CapabilitySet":
        await this.repository.upsertIndexedCapability({ ...common, capability: event.capability, capabilityHash: event.capabilityHash, price: event.price, enabled: event.enabled });
        break;
      case "ReputationOutcomeRecorded": {
        const capability = await this.repository.findIndexedCapability(common.chainId, common.registryAddress, common.registryAgentId, event.capabilityHash);
        if (!capability) throw new Error(`Reputation event references unknown capability ${event.capabilityHash} for agent ${event.agentId}`);
        await this.repository.upsertIndexedOutcome({ ...common, capability, capabilityHash: event.capabilityHash, jobId: event.jobId, outcome: event.outcome, validatorScore: event.validatorScore, amount: event.amount, verdictHash: event.verdictHash, transactionHash: event.transactionHash, blockNumber: event.blockNumber, logIndex: event.logIndex });
        break;
      }
    }
  }
}

export class BaseSepoliaRegistryEventSource implements RegistryEventSource {
  readonly chainId = BASE_SEPOLIA_CHAIN_ID;
  readonly registryAddress: string;
  private readonly provider: JsonRpcProvider;

  constructor(rpcUrl: string, registryAddress: string) {
    this.registryAddress = getAddress(registryAddress);
    this.provider = new JsonRpcProvider(rpcUrl, { name: "base-sepolia", chainId: BASE_SEPOLIA_CHAIN_ID }, { staticNetwork: true });
  }

  async verify(): Promise<void> {
    const network = await this.provider.getNetwork();
    if (Number(network.chainId) !== this.chainId) throw new Error(`Registry RPC chain mismatch: ${network.chainId}`);
    if ((await this.provider.getCode(this.registryAddress)) === "0x") throw new Error("Agent Registry address has no contract bytecode");
  }

  async getLatestBlock(): Promise<number> { return this.provider.getBlockNumber(); }

  async getBlockHash(blockNumber: number): Promise<string> {
    const block = await this.provider.getBlock(blockNumber);
    if (!block?.hash) throw new Error(`Block ${blockNumber} is unavailable`);
    return block.hash;
  }

  async getEvents(fromBlock: number, toBlock: number): Promise<RegistryChainEvent[]> {
    const logs = await this.provider.getLogs({ address: this.registryAddress, fromBlock, toBlock });
    return logs.map(parseRegistryLog).filter((event): event is RegistryChainEvent => event !== null)
      .sort((left, right) => left.blockNumber - right.blockNumber || left.logIndex - right.logIndex);
  }
}

export function createRegistryIndexerRuntime(repository: Repository, environment: NodeJS.ProcessEnv = process.env): RegistryIndexerRuntime {
  if (environment.SETTLEMENT_MODE !== "testnet") {
    const status: RegistryIndexerStatus = { ready: true, mode: "simulation", chainId: BASE_SEPOLIA_CHAIN_ID, registryAddress: null, deploymentBlock: null, lastIndexedBlock: null, message: "Local marketplace index is active; on-chain Registry is used in testnet mode" };
    return { indexer: new AgentRegistryIndexer(repository, null, 0, 0, status), status };
  }

  const registryAddress = environment.BASE_SEPOLIA_AGENT_REGISTRY_ADDRESS;
  const deploymentBlock = nonnegativeInteger(environment.BASE_SEPOLIA_AGENT_REGISTRY_DEPLOYMENT_BLOCK);
  if (!registryAddress || !addressPattern.test(registryAddress) || deploymentBlock === null) {
    const status: RegistryIndexerStatus = { ready: false, mode: "onchain", chainId: BASE_SEPOLIA_CHAIN_ID, registryAddress: registryAddress ?? null, deploymentBlock, lastIndexedBlock: null, message: "On-chain marketplace requires BASE_SEPOLIA_AGENT_REGISTRY_ADDRESS and BASE_SEPOLIA_AGENT_REGISTRY_DEPLOYMENT_BLOCK" };
    return { indexer: new AgentRegistryIndexer(repository, null, deploymentBlock ?? 0, 0, status), status };
  }
  const confirmations = boundedInteger(environment.BASE_SEPOLIA_CONFIRMATIONS, 2, 1, 20);
  const status: RegistryIndexerStatus = { ready: true, mode: "onchain", chainId: BASE_SEPOLIA_CHAIN_ID, registryAddress: getAddress(registryAddress), deploymentBlock, lastIndexedBlock: null, message: "On-chain Agent Registry configured; sync pending" };
  const source = new BaseSepoliaRegistryEventSource(environment.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org", registryAddress);
  const profileBaseUrl = environment.AGENT_PROFILE_BASE_URL?.replace(/\/$/, "");
  return { indexer: new AgentRegistryIndexer(repository, source, deploymentBlock, confirmations, status, (uri, hash) => loadProfile(uri, hash, profileBaseUrl)), status };
}

function parseRegistryLog(log: Log): RegistryChainEvent | null {
  let parsed;
  try { parsed = registryInterface.parseLog(log); } catch { return null; }
  if (!parsed) return null;
  const common = { blockNumber: log.blockNumber, logIndex: log.index, transactionHash: log.transactionHash };
  switch (parsed.name) {
    case "AgentRegistered": return { ...common, name: "AgentRegistered", agentId: String(parsed.args[0]), owner: getAddress(parsed.args[1]), payoutWallet: getAddress(parsed.args[2]), profileUri: String(parsed.args[3]), profileHash: String(parsed.args[4]) };
    case "AgentProfileUpdated": return { ...common, name: "AgentProfileUpdated", agentId: String(parsed.args[0]), profileUri: String(parsed.args[1]), profileHash: String(parsed.args[2]) };
    case "AgentStatusUpdated": return { ...common, name: "AgentStatusUpdated", agentId: String(parsed.args[0]), active: Boolean(parsed.args[1]) };
    case "AgentPayoutWalletUpdated": return { ...common, name: "AgentPayoutWalletUpdated", agentId: String(parsed.args[0]), newWallet: getAddress(parsed.args[2]) };
    case "CapabilitySet": return { ...common, name: "CapabilitySet", agentId: String(parsed.args[0]), capabilityHash: String(parsed.args[1]), capability: capabilitySchema.parse(String(parsed.args[2])), price: Number(formatUnits(parsed.args[3], 6)), enabled: Boolean(parsed.args[4]) };
    case "ReputationOutcomeRecorded": return { ...common, name: "ReputationOutcomeRecorded", agentId: String(parsed.args[0]), capabilityHash: String(parsed.args[1]), jobId: String(parsed.args[2]), outcome: outcomeName(Number(parsed.args[3])), validatorScore: Number(parsed.args[4]), amount: Number(formatUnits(parsed.args[5], 6)), verdictHash: String(parsed.args[6]) };
    default: return null;
  }
}

async function loadProfile(uri: string, expectedHash: string, localProfileBaseUrl?: string): Promise<IndexedAgentProfile> {
  if (!hashPattern.test(expectedHash)) throw new Error("Registry profile hash is invalid");
  let text: string;
  if (localProfileBaseUrl && uri.startsWith(`${localProfileBaseUrl}/registry/profiles/`)) {
    const slug = uri.slice(`${localProfileBaseUrl}/registry/profiles/`.length);
    const local = await marketplaceProfile(slug);
    if (!local) throw new Error(`Local marketplace profile ${slug} does not exist`);
    text = local;
  } else {
    const response = await fetch(uri, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`Agent profile fetch failed with HTTP ${response.status}`);
    text = await response.text();
  }
  if (keccak256(toUtf8Bytes(text)).toLowerCase() !== expectedHash.toLowerCase()) throw new Error("Agent profile content does not match its on-chain hash");
  const profile = profileSchema.parse(JSON.parse(text));
  return {
    name: profile.name, description: profile.description, inputSchema: profile.inputSchema, outputSchema: profile.outputSchema,
    verificationMethods: profile.verificationMethods as VerificationMethod[], tools: profile.tools, executorKind: profile.executorKind,
    canDelegate: profile.canDelegate, expectedSeconds: profile.expectedSeconds,
  };
}

function outcomeName(value: number): "approved" | "held" | "refunded" | "timed_out" {
  if (value === 1) return "approved";
  if (value === 2) return "held";
  if (value === 3) return "refunded";
  if (value === 4) return "timed_out";
  throw new Error(`Unknown registry outcome ${value}`);
}

function nonnegativeInteger(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function boundedInteger(value: string | undefined, fallback: number, minimum: number, maximum: number): number {
  const parsed = Number(value ?? fallback);
  return Number.isInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : fallback;
}

function errorMessage(error: unknown): string { return error instanceof Error ? error.message : String(error); }
