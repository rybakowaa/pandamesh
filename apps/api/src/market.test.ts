import { describe, expect, it, vi } from "vitest";
import { marketInterpretationSchema, marketTradingPairSchema, type Subtask, type Task } from "@pandamesh/shared";
import {
  DeterministicMarketInterpreter,
  GeckoTerminalClient,
  MarketAgent,
  createMarketRuntime,
  marketInterpretationModelSchema,
} from "./market.js";

const contractAddress = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const poolAddress = "0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640";
const fetchedAt = new Date("2026-08-13T12:00:00.000Z");

describe("Market Agent", () => {
  it("keeps URL format enforcement outside the provider response schema", () => {
    const assessment = {
      summary: "A sufficiently long test assessment.",
      riskLevel: "low" as const,
      riskScore: 10,
      confidence: 0.8,
      signals: [{ severity: "info" as const, title: "Valid title", explanation: "A sufficiently clear explanation.", evidenceUrls: ["not-a-url"] }],
    };
    expect(marketInterpretationModelSchema.safeParse(assessment).success).toBe(true);
    expect(marketInterpretationSchema.safeParse(assessment).success).toBe(false);
  });

  it("accepts both contract-address and bytes32 EVM pool identifiers", () => {
    const pair = {
      poolAddress: `0x${"ab".repeat(32)}`,
      name: "USDC / USDT",
      dex: "balancer_v3",
      priceUsd: 1,
      volume24hUsd: 100,
      liquidityUsd: 1000,
      priceChange24hPct: 0,
      source: { provider: "GeckoTerminal" as const, url: "https://example.com/pool", fetchedAt: fetchedAt.toISOString() },
    };
    expect(marketTradingPairSchema.parse(pair).poolAddress).toBe(pair.poolAddress);
  });

  it("selects deterministic interpretation without an OpenAI key while keeping live market data", () => {
    const runtime = createMarketRuntime({});
    expect(runtime.status.activeMode).toBe("fallback");
    expect(runtime.status.dataMode).toBe("live");
    expect(runtime.status.provider).toBe("GeckoTerminal");
  });

  it("fetches by network and contract address and returns a sourced stable schema", async () => {
    const requests: string[] = [];
    const fakeFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      requests.push(url);
      return jsonResponse(url.includes("/ohlcv/") ? ohlcvFixture : tokenFixture);
    }) as unknown as typeof fetch;
    const client = new GeckoTerminalClient({
      fetchImpl: fakeFetch,
      retryDelayMs: 0,
      now: () => fetchedAt,
    });
    const agent = new MarketAgent(client, new DeterministicMarketInterpreter());

    const execution = await agent.analyze(taskFixture, subtaskFixture);

    expect(requests[0]).toContain(`/networks/eth/tokens/${contractAddress}`);
    expect(requests[1]).toContain(`/pools/${poolAddress}/ohlcv/day`);
    expect(requests[1]).toContain(`token=${contractAddress}`);
    expect(execution.result.token.contractAddress).toBe(contractAddress);
    expect(execution.result.metrics.priceUsd.value).toBe(1.001);
    expect(execution.result.metrics.liquidityUsd.value).toBe(2_500_000);
    expect(execution.result.priceHistory.candleCount).toBe(3);
    expect(execution.result.priceHistory.changePct).toBe(10);
    expect(execution.result.sources.every((source) => source.fetchedAt === fetchedAt.toISOString())).toBe(true);
    expect(execution.result.assessment.signals.every((item) => item.evidenceUrls.length > 0)).toBe(true);
    expect(execution.raw.tokenResponse).toEqual(tokenFixture);
  });

  it("retries transient provider errors and then fails with a clear message", async () => {
    const fakeFetch = vi.fn(async () => new Response("temporarily unavailable", { status: 503 })) as unknown as typeof fetch;
    const client = new GeckoTerminalClient({ fetchImpl: fakeFetch, retryDelayMs: 0, maxAttempts: 3 });

    await expect(client.fetchSnapshot("ethereum", contractAddress)).rejects.toThrow(/failed after 3 attempts/);
    expect(fakeFetch).toHaveBeenCalledTimes(3);
  });

  it("keeps a structured result and declares a data gap when OHLCV is unavailable", async () => {
    const fakeFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      return url.includes("/ohlcv/")
        ? new Response("rate limited", { status: 429 })
        : jsonResponse(tokenFixture);
    }) as unknown as typeof fetch;
    const client = new GeckoTerminalClient({
      fetchImpl: fakeFetch,
      retryDelayMs: 0,
      maxAttempts: 1,
      now: () => fetchedAt,
    });
    const agent = new MarketAgent(client, new DeterministicMarketInterpreter());

    const execution = await agent.analyze(taskFixture, subtaskFixture);

    expect(execution.result.priceHistory.candleCount).toBe(0);
    expect(execution.result.priceHistory.changePct).toBeNull();
    expect(execution.result.dataGaps.some((gap) => gap.includes("OHLCV history unavailable"))).toBe(true);
    expect(execution.raw.ohlcvError).toContain("failed after 1 attempts");
  });
});

const taskFixture: Task = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  objective: "Review the token market before a potential listing decision.",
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
  planKey: "market",
  capability: "crypto.market-analysis",
  title: "Analyse market structure and liquidity",
  objective: "Measure price, market size, trading activity and available liquidity.",
  priority: 3,
  maxBudget: 10,
  inputs: [],
  dependencies: [],
  requiredOutputs: ["price", "liquidity"],
  acceptanceCriteria: ["Metrics have sources", "Identity matches contract"],
  verificationMethods: ["schema_validation", "source_replay"],
  delegationPolicy: { allowed: false, maxDepth: 0, maxSubagents: 0, maxBudget: 0 },
  status: "Working",
  agentId: "11111111-1111-4111-8111-111111111111",
  agentName: "PandaMesh Market Agent",
  agentSource: "catalog",
  agreedPrice: 6,
  result: null,
  deliverableHash: null,
  trustDecision: null,
  verificationPlan: null,
  validatorVerdicts: [],
  riskDecision: null,
  createdAt: fetchedAt.toISOString(),
  updatedAt: fetchedAt.toISOString(),
};

const tokenFixture = {
  data: {
    id: `eth_${contractAddress}`,
    type: "token",
    attributes: {
      address: contractAddress,
      name: "USD Coin",
      symbol: "USDC",
      price_usd: "1.001",
      fdv_usd: "50000000",
      total_reserve_in_usd: "2500000",
      volume_usd: { h24: "700000" },
      market_cap_usd: "49000000",
    },
    relationships: {
      top_pools: { data: [{ id: `eth_${poolAddress}`, type: "pool" }] },
    },
  },
  included: [{
    id: `eth_${poolAddress}`,
    type: "pool",
    attributes: {
      address: poolAddress,
      name: "USDC / WETH",
      token_price_usd: "1.001",
      market_cap_usd: "49000000",
      fdv_usd: "50000000",
      reserve_in_usd: "1500000",
      volume_usd: { h24: "600000" },
      price_change_percentage: { h24: "0.1" },
    },
    relationships: { dex: { data: { id: "uniswap_v3" } } },
  }],
};

const ohlcvFixture = {
  data: {
    attributes: {
      ohlcv_list: [
        [3, 1.08, 1.12, 1.07, 1.1, 1000],
        [2, 1.02, 1.09, 1.01, 1.08, 900],
        [1, 0.98, 1.03, 0.97, 1, 800],
      ],
    },
  },
};

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}
