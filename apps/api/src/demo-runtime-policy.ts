export interface DemoRuntimeEnvironments {
  manager: NodeJS.ProcessEnv;
  postPlanning: NodeJS.ProcessEnv;
}

export function enforceDemoRuntimePolicy(environment: NodeJS.ProcessEnv): DemoRuntimeEnvironments {
  const manager: NodeJS.ProcessEnv = {
    ...environment,
    MANAGER_FINAL_SUMMARY_MODE: "deterministic",
  };
  return {
    manager,
    postPlanning: {
      ...manager,
      SETTLEMENT_MODE: "simulation",
      AGENT_EXECUTION_MODE: "simulation",
      VALIDATION_MODE: "simulation",
      MARKET_AGENT_MODE: "fallback",
      ONCHAIN_AGENT_MODE: "fallback",
    },
  };
}
