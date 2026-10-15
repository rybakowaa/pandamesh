import { describe, expect, it, vi } from "vitest";
import type { Subtask, Task } from "@pandamesh/shared";
import { Interface, zeroPadValue } from "ethers";
import {
  DeterministicOnchainInterpreter,
  EtherscanClient,
  EvmRpcClient,
  OnchainAgent,
  createOnchainRuntime,
} from "./onchain.js";

const contractAddress = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const ownerAddress = "0x1111111111111111111111111111111111111111";
const fetchedAt = new Date("2026-08-13T12:00:00.000Z");
const abi = new Interface([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function owner() view returns (address)",
  "function paused() view returns (bool)",
  "function implementation() view returns (address)",
]);

describe("On-chain Agent", () => {
  it("keeps live RPC data in fallback interpretation mode", () => {
    const runtime = createOnchainRuntime({}, fixtureRpcClient(), null);
    expect(runtime.status.activeMode).toBe("fallback");
    expect(runtime.status.dataMode).toBe("live");
    expect(runtime.status.providers).toEqual(["EVM JSON-RPC"]);
  });

  it("reads ERC-20 facts, ownership and supply events from JSON-RPC", async () => {
    const rpc = fixtureRpcClient();
    const agent = new OnchainAgent(rpc, null, new DeterministicOnchainInterpreter());

    const execution = await agent.analyze(taskFixture, subtaskFixture);

    expect(execution.result.token.name).toBe("USD Coin");
    expect(execution.result.token.symbol).toBe("USDC");
    expect(execution.result.token.decimals).toBe(6);
    expect(execution.result.token.totalSupplyFormatted).toBe("1000000.0");
    expect(execution.result.contract.hasCode).toBe(true);
    expect(execution.result.control.ownerAddress).toBe(ownerAddress);
    expect(execution.result.recentSupplyEvents.mintEvents).toBe(1);
    expect(execution.result.holders.status).toBe("unavailable");
    expect(execution.result.dataGaps.some((gap) => gap.includes("Etherscan enrichment"))).toBe(true);
    expect(execution.raw.rpcCalls.some((call) => call.method === "eth_getStorageAt")).toBe(true);
  });

  it("adds verified source and holder concentration without storing the API key in evidence URLs", async () => {
    const explorerFetch = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      expect(url.searchParams.get("apikey")).toBe("private-key");
      if (url.searchParams.get("action") === "getsourcecode") {
        return jsonResponse({ status: "1", message: "OK", result: [{
          SourceCode: "contract Token {}",
          ContractName: "Token",
          CompilerVersion: "v0.8.24",
          Proxy: "1",
          Implementation: "0x3333333333333333333333333333333333333333",
        }] });
      }
      return jsonResponse({ status: "1", message: "OK", result: [
        { TokenHolderAddress: ownerAddress, TokenHolderQuantity: "600000" },
        { TokenHolderAddress: "0x2222222222222222222222222222222222222222", TokenHolderQuantity: "100000" },
      ] });
    }) as unknown as typeof fetch;
    const explorer = new EtherscanClient("private-key", explorerFetch);
    const agent = new OnchainAgent(fixtureRpcClient(), explorer, new DeterministicOnchainInterpreter());

    const execution = await agent.analyze(taskFixture, subtaskFixture);

    expect(execution.result.contract.sourceVerification).toBe("verified");
    expect(execution.result.holders.status).toBe("available");
    expect(execution.result.holders.top10SharePct).toBe(70);
    expect(execution.result.control.proxyDetected).toBe(true);
    expect(execution.result.control.implementationAddress).toBe("0x3333333333333333333333333333333333333333");
    expect(execution.result.assessment.riskLevel).toBe("high");
    expect(execution.result.assessment.riskScore).toBe(80);
    expect(execution.raw.sourceUrls.every((url) => !url.includes("private-key"))).toBe(true);
  });

  it("rejects an RPC endpoint connected to the wrong chain", async () => {
    const wrongChainFetch = vi.fn(async () => rpcResponse("0x2105")) as unknown as typeof fetch;
    const client = new EvmRpcClient({ fetchImpl: wrongChainFetch, retryDelayMs: 0, maxAttempts: 1 });

    await expect(client.fetchContractSnapshot("ethereum", contractAddress)).rejects.toThrow(/chain mismatch/);
  });
});

function fixtureRpcClient(): EvmRpcClient {
  const rpcFetch = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
    if (request.method === "eth_chainId") return rpcResponse("0x1");
    if (request.method === "eth_blockNumber") return rpcResponse("0x1312d00");
    if (request.method === "eth_getCode") return rpcResponse("0x6001600055");
    if (request.method === "eth_getStorageAt") return rpcResponse(`0x${"0".repeat(64)}`);
    if (request.method === "eth_getLogs") {
      const topics = (request.params[0] as { topics: Array<string | null> }).topics;
      const isMint = topics[1] === zeroPadValue("0x0000000000000000000000000000000000000000", 32);
      return rpcResponse(isMint ? [{ transactionHash: `0x${"a".repeat(64)}` }] : []);
    }
    if (request.method === "eth_call") {
      const data = (request.params[0] as { data: string }).data;
      const responses = new Map<string, string>([
        [abi.getFunction("name")!.selector, abi.encodeFunctionResult("name", ["USD Coin"])],
        [abi.getFunction("symbol")!.selector, abi.encodeFunctionResult("symbol", ["USDC"])],
        [abi.getFunction("decimals")!.selector, abi.encodeFunctionResult("decimals", [6])],
        [abi.getFunction("totalSupply")!.selector, abi.encodeFunctionResult("totalSupply", [1_000_000_000_000n])],
        [abi.getFunction("owner")!.selector, abi.encodeFunctionResult("owner", [ownerAddress])],
        [abi.getFunction("paused")!.selector, abi.encodeFunctionResult("paused", [false])],
      ]);
      return rpcResponse(responses.get(data) ?? "0x");
    }
    return rpcResponse(null);
  }) as unknown as typeof fetch;
  return new EvmRpcClient({ fetchImpl: rpcFetch, retryDelayMs: 0, now: () => fetchedAt });
}

const taskFixture: Task = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  objective: "Inspect token ownership, proxy controls and supply activity before listing.",
  expectedResult: null,
  context: { network: "ethereum", contractAddress },
  constraints: [],
  network: "ethereum",
  contractAddress,
  budget: 50,
  currency: "TEST_USDC",
  deadline: null,
  riskProfile: "conservative",
  status: "Working",
  createdAt: fetchedAt.toISOString(),
  updatedAt: fetchedAt.toISOString(),
};

const subtaskFixture: Subtask = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  taskId: taskFixture.id,
  planKey: "onchain",
  capability: "evm.onchain-analysis",
  title: "Inspect ownership and on-chain activity",
  objective: "Identify supply, ownership, proxy controls and recent mint or burn events.",
  priority: 2,
  maxBudget: 12,
  inputs: [],
  dependencies: [],
  requiredOutputs: ["ownership", "supply"],
  acceptanceCriteria: ["Facts have sources", "Unknown checks stay unknown"],
  verificationMethods: ["schema_validation", "source_replay"],
  delegationPolicy: { allowed: false, maxDepth: 0, maxSubagents: 0, maxBudget: 0 },
  status: "Working",
  agentId: "22222222-2222-4222-8222-222222222222",
  agentName: "Chain Lens",
  agentSource: "catalog",
  agreedPrice: 8,
  result: null,
  deliverableHash: null,
  trustDecision: null,
  verificationPlan: null,
  validatorVerdicts: [],
  riskDecision: null,
  createdAt: fetchedAt.toISOString(),
  updatedAt: fetchedAt.toISOString(),
};

function rpcResponse(result: unknown): Response {
  return jsonResponse({ jsonrpc: "2.0", id: 1, result });
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}
