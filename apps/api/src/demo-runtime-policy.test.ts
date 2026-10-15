import { describe, expect, it } from "vitest";
import { enforceDemoRuntimePolicy } from "./demo-runtime-policy.js";

describe("demo runtime policy", () => {
  it("keeps only initial Manager planning eligible for a paid model call", () => {
    const policy = enforceDemoRuntimePolicy({
      OPENAI_API_KEY: "configured",
      MANAGER_MODE: "live",
      MANAGER_FINAL_SUMMARY_MODE: "live",
      AGENT_EXECUTION_MODE: "live",
      VALIDATION_MODE: "live",
      MARKET_AGENT_MODE: "live",
      ONCHAIN_AGENT_MODE: "live",
      SETTLEMENT_MODE: "testnet",
      BASE_SEPOLIA_PRIVATE_KEY: "must-never-be-used-by-current-api",
    });

    expect(policy.manager).toMatchObject({ MANAGER_MODE: "live", MANAGER_FINAL_SUMMARY_MODE: "deterministic" });
    expect(policy.postPlanning).toMatchObject({
      SETTLEMENT_MODE: "simulation",
      AGENT_EXECUTION_MODE: "simulation",
      VALIDATION_MODE: "simulation",
      MARKET_AGENT_MODE: "fallback",
      ONCHAIN_AGENT_MODE: "fallback",
      MANAGER_FINAL_SUMMARY_MODE: "deterministic",
    });
  });
});
