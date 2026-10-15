import "./config.js";

import cors from "@fastify/cors";
import { createTaskSchema } from "@pandamesh/shared";
import Fastify from "fastify";
import { z, ZodError } from "zod";
import { getDatabase } from "./db.js";
import { createManagerRuntime } from "./manager.js";
import { createMarketRuntime } from "./market.js";
import { createOnchainRuntime } from "./onchain.js";
import { ExecutorRegistry } from "./executors.js";
import { AgentMatcher } from "./registry.js";
import { createRegistryIndexerRuntime } from "./registry-indexer.js";
import { marketplaceProfile } from "./marketplace-catalog.js";
import { Repository } from "./repository.js";
import { createRiskRuntime } from "./risk.js";
import { createTrustRuntime } from "./trust.js";
import { createSettlementRuntime, type SettlementFailure } from "./settlement.js";
import { createVerificationRuntime, VerificationPlanner } from "./verification.js";
import { WorkflowRunner } from "./workflow.js";
import { enforceDemoRuntimePolicy } from "./demo-runtime-policy.js";

const app = Fastify({ logger: true });
const db = await getDatabase();
const repository = new Repository(db);
await repository.seedAgents();
// Product policy for the current demo: the Manager may use OpenAI for the initial
// plan, but every later stage is local. These overrides deliberately make RPC,
// testnet broadcasting, worker-model calls, validator-model calls, and a second
// Manager-model call unreachable from the running API.
const { manager: managerEnvironment, postPlanning: simulationEnvironment } = enforceDemoRuntimePolicy(process.env);
const managerRuntime = createManagerRuntime(managerEnvironment);
const marketRuntime = createMarketRuntime(simulationEnvironment);
const onchainRuntime = createOnchainRuntime(simulationEnvironment);
const riskRuntime = createRiskRuntime(simulationEnvironment);
const registryRuntime = createRegistryIndexerRuntime(repository, simulationEnvironment);
await registryRuntime.indexer.sync().catch(async (error) => {
  app.log.error(error);
  await repository.createHumanEscalation({
    dedupeKey: `registry-sync:${Date.now()}`, category: "registry", severity: "critical",
    title: "Agent Registry indexer failed closed", summary: error instanceof Error ? error.message : String(error),
    evidence: { mode: registryRuntime.status.mode }, suggestedActions: ["reviewed", "close"],
  });
});
const matcher = new AgentMatcher(repository, riskRuntime.engine, {
  mode: registryRuntime.status.mode,
  sync: () => registryRuntime.indexer.sync(),
});
const executors = new ExecutorRegistry(marketRuntime.analyst, onchainRuntime.analyst, simulationEnvironment);
const trustRuntime = createTrustRuntime();
const verificationRuntime = createVerificationRuntime(simulationEnvironment);
const settlementRuntime = createSettlementRuntime(repository, riskRuntime.engine, simulationEnvironment);
const interruptedTasks = await repository.listInterruptedTasks();
for (const interrupted of interruptedTasks) {
  if (interrupted.status === "Paid") {
    await repository.setTaskStatus(interrupted.id, "Completed", "Recovered after restart: recorded payment was already final and was not repeated");
    continue;
  }
  const phaseByStatus: Record<Exclude<typeof interrupted.status, "Created" | "Completed" | "Failed" | "Paid">, SettlementFailure["phase"]> = {
    Planning: "planning",
    Hiring: "hiring",
    Working: "execution",
    Validating: "verification",
  };
  const phase = phaseByStatus[interrupted.status];
  await settlementRuntime.coordinator.fail(interrupted.id, {
    phase,
    reason: "Workflow process restarted before reaching a terminal state",
    timeout: false,
  });
  await repository.setTaskStatus(interrupted.id, "Failed", "Recovered fail-closed after process restart; inspect escrow state before retrying");
  await repository.createHumanEscalation({
    dedupeKey: `restart-recovery:${interrupted.id}`, taskId: interrupted.id, category: "system", severity: "critical",
    title: "Workflow was interrupted by a process restart",
    summary: "Automation recovered fail-closed. A human should inspect the task and escrow state before creating a replacement run.",
    evidence: { previousStatus: interrupted.status, phase }, suggestedActions: ["reviewed", "close"],
  });
}
const workflow = new WorkflowRunner(repository, managerRuntime.planner, matcher, executors, new VerificationPlanner(), verificationRuntime.network, trustRuntime.coordinator, managerRuntime.finalizer, 250, settlementRuntime.coordinator);

await app.register(cors, {
  origin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
});

app.get("/health", async () => {
  const humanOversight = await repository.getHumanOversightState();
  return {
    status: "ok",
    database: "pglite-postgresql",
    runtimePolicy: {
      demoOnly: true,
      realBlockchainBroadcasts: false,
      paidModelCalls: "manager-planning-only",
      protocol: "cryptographic-simulation-v2",
      message: "Only the initial Manager plan may call OpenAI; all later work, verification, final summary, and settlement run locally.",
    },
    manager: managerRuntime.status,
    market: marketRuntime.status,
    onchain: onchainRuntime.status,
    risk: riskRuntime.status,
    permanentAgents: {
      ...executors.permanentStatus(),
      message: executors.status().mode === "simulation"
        ? "Two scoped permanent executors are shown, while all post-planning activity is simulated locally"
        : "Two scoped permanent executors are available while specialist work remains external",
    },
    execution: executors.status(),
    trust: trustRuntime.status,
    verification: verificationRuntime.status,
    settlement: settlementRuntime.status,
    agentRegistry: registryRuntime.status,
    humanOversight: { ...humanOversight, ready: true, channels: ["dashboard", "audit_log"], message: "Fail-closed escalation inbox and operator emergency stop are active" },
  };
});

const oversightReasonSchema = z.object({ reason: z.string().trim().min(5).max(500) });
const oversightResolutionSchema = z.object({
  action: z.enum(["keep_hold", "refund", "reviewed", "close"]),
  note: z.string().trim().min(5).max(1000),
});

app.get("/oversight/escalations", async () => ({
  state: await repository.getHumanOversightState(),
  escalations: await repository.listHumanEscalations(),
}));

app.post("/oversight/emergency-stop", async (request, reply) => {
  try {
    const input = oversightReasonSchema.parse(request.body);
    return repository.setEmergencyStop(true, input.reason);
  } catch (error) {
    if (error instanceof ZodError) return reply.code(400).send({ error: "Invalid emergency stop reason", details: error.issues });
    throw error;
  }
});

app.post("/oversight/emergency-stop/clear", async (request, reply) => {
  try {
    const input = oversightReasonSchema.parse(request.body);
    return repository.setEmergencyStop(false, input.reason);
  } catch (error) {
    if (error instanceof ZodError) return reply.code(400).send({ error: "Invalid emergency stop clearance", details: error.issues });
    throw error;
  }
});

app.post<{ Params: { id: string } }>("/oversight/escalations/:id/acknowledge", async (request, reply) => {
  try {
    return await repository.acknowledgeHumanEscalation(request.params.id);
  } catch (error) {
    return reply.code(409).send({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.post<{ Params: { id: string } }>("/oversight/escalations/:id/resolve", async (request, reply) => {
  try {
    const input = oversightResolutionSchema.parse(request.body);
    const escalation = await repository.getHumanEscalation(request.params.id);
    if (!escalation) return reply.code(404).send({ error: "Escalation not found" });
    if (input.action === "refund") {
      if (!escalation.escrowId) return reply.code(409).send({ error: "This escalation has no linked escrow to refund" });
      const escrow = (await repository.getDemoTreasury()).escrows.find((item) => item.id === escalation.escrowId);
      if (!escrow) return reply.code(409).send({ error: "Linked demo escrow was not found" });
      if (escrow.state === "Held") await repository.refundDemoEscrow(escrow.id);
      else if (escrow.state === "Disputed") await repository.resolveDemoDispute(escrow.id, "refund", input.note);
      else if (escrow.state !== "Refunded") return reply.code(409).send({ error: `Escrow in ${escrow.state} cannot be refunded from oversight` });
      const resolved = await repository.getHumanEscalation(request.params.id);
      if (resolved?.status !== "resolved") return repository.resolveHumanEscalation(request.params.id, "refund", input.note);
      return resolved;
    }
    return repository.resolveHumanEscalation(request.params.id, input.action, input.note);
  } catch (error) {
    if (error instanceof ZodError) return reply.code(400).send({ error: "Invalid oversight resolution", details: error.issues });
    return reply.code(409).send({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.get("/registry/agents", async () => registryRuntime.indexer.marketplace());

app.get("/demo/treasury", async () => repository.getDemoTreasury());

app.post<{ Params: { id: string } }>("/demo/escrows/:id/refund", async (request, reply) => {
  if (settlementRuntime.status.mode !== "simulation") {
    return reply.code(409).send({ error: "Demo refunds are available only in simulation mode" });
  }
  try {
    await repository.refundDemoEscrow(request.params.id);
    return repository.getDemoTreasury();
  } catch (error) {
    return reply.code(409).send({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.post<{ Params: { id: string } }>("/demo/escrows/:id/timeout-refund", async (request, reply) => {
  if (settlementRuntime.status.mode !== "simulation") return reply.code(409).send({ error: "Demo timeout refunds are available only in simulation mode" });
  try {
    await repository.claimDemoTimeoutRefund(request.params.id);
    return repository.getDemoTreasury();
  } catch (error) {
    return reply.code(409).send({ error: error instanceof Error ? error.message : String(error) });
  }
});

const demoDisputeSchema = z.object({ reason: z.string().trim().min(5).max(500) });
const demoResolutionSchema = demoDisputeSchema.extend({ outcome: z.enum(["release", "refund"]) });

app.post<{ Params: { id: string } }>("/demo/escrows/:id/dispute", async (request, reply) => {
  if (settlementRuntime.status.mode !== "simulation") return reply.code(409).send({ error: "Demo disputes are available only in simulation mode" });
  try {
    const input = demoDisputeSchema.parse(request.body);
    await repository.openDemoDispute(request.params.id, input.reason);
    return repository.getDemoTreasury();
  } catch (error) {
    if (error instanceof ZodError) return reply.code(400).send({ error: "Invalid dispute request", details: error.issues });
    return reply.code(409).send({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.post<{ Params: { id: string } }>("/demo/escrows/:id/resolve", async (request, reply) => {
  if (settlementRuntime.status.mode !== "simulation") return reply.code(409).send({ error: "Demo dispute resolution is available only in simulation mode" });
  try {
    const input = demoResolutionSchema.parse(request.body);
    await repository.resolveDemoDispute(request.params.id, input.outcome, input.reason);
    return repository.getDemoTreasury();
  } catch (error) {
    if (error instanceof ZodError) return reply.code(400).send({ error: "Invalid dispute resolution", details: error.issues });
    return reply.code(409).send({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.get<{ Params: { slug: string } }>("/registry/profiles/:slug", async (request, reply) => {
  const profile = await marketplaceProfile(request.params.slug);
  if (!profile) return reply.code(404).send({ error: "Agent profile not found" });
  return reply.type("application/json; charset=utf-8").send(profile);
});

app.post("/registry/sync", async (_request, reply) => {
  if (registryRuntime.status.mode !== "onchain") return reply.code(409).send({ error: registryRuntime.status.message });
  await registryRuntime.indexer.sync();
  return registryRuntime.indexer.marketplace();
});

app.get("/tasks", async () => repository.listTasks());

app.get<{ Params: { id: string } }>("/tasks/:id", async (request, reply) => {
  const task = await repository.getTask(request.params.id);
  if (!task) return reply.code(404).send({ error: "Task not found" });
  return task;
});

app.post("/tasks", async (request, reply) => {
  try {
    const input = createTaskSchema.parse(request.body);
    const task = await repository.createTask(input);
    return reply.code(201).send(task);
  } catch (error) {
    if (error instanceof ZodError) {
      return reply.code(400).send({ error: "Invalid task input", details: error.issues });
    }
    throw error;
  }
});

app.post<{ Params: { id: string } }>("/tasks/:id/run", async (request, reply) => {
  const task = await repository.getTask(request.params.id);
  if (!task) return reply.code(404).send({ error: "Task not found" });
  const oversight = await repository.getHumanOversightState();
  if (oversight.emergencyStop) return reply.code(423).send({ error: `Automation is emergency-stopped by a human operator: ${oversight.reason ?? "no reason supplied"}` });
  if (workflow.isRunning(task.id)) {
    return reply.code(409).send({ error: "Task workflow is already running" });
  }
  if (task.status !== "Created") {
    return reply.code(409).send({ error: "Only a newly created task can be simulated" });
  }

  void workflow.run(task.id).catch((error) => app.log.error(error));
  return reply.code(202).send({
    taskId: task.id,
    status: "workflow_started",
    managerMode: managerRuntime.status.activeMode,
    orchestration: "capability-driven",
    trustMode: trustRuntime.status.mode,
  });
});

app.post<{ Params: { id: string } }>("/tasks/:id/reconcile-settlements", async (request, reply) => {
  const task = await repository.getTask(request.params.id);
  if (!task) return reply.code(404).send({ error: "Task not found" });
  if (settlementRuntime.status.mode !== "testnet" || !settlementRuntime.status.ready) {
    return reply.code(409).send({ error: settlementRuntime.status.message });
  }
  return { taskId: task.id, settlements: await settlementRuntime.coordinator.reconcile(task.id) };
});

app.setErrorHandler((error, _request, reply) => {
  app.log.error(error);
  const statusCode = typeof error === "object" && error !== null && "statusCode" in error && typeof error.statusCode === "number"
    ? error.statusCode
    : 500;
  if (statusCode >= 400 && statusCode < 500) {
    return reply.code(statusCode).send({ error: error instanceof Error ? error.message : "Invalid request" });
  }
  reply.code(500).send({ error: "Internal server error" });
});

const port = Number(process.env.PORT ?? 4000);
await app.listen({ port, host: "127.0.0.1" });
