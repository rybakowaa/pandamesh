import type { Deliverable, Subtask, TaskStatus } from "@pandamesh/shared";
import { simulatedAgentOutputSchema, type ExecutorRegistry } from "./executors.js";
import type { ManagerPlanner } from "./manager.js";
import type { AgentMatcher } from "./registry.js";
import { Repository } from "./repository.js";
import type { TrustCoordinator } from "./trust.js";
import type { ManagerFinalizer } from "./synthesis.js";
import { SimulatedSettlementCoordinator, type SettlementCoordinator, type SettlementFailure } from "./settlement.js";
import type { VerificationNetwork, VerificationPlanner } from "./verification.js";

const transitionMap: Record<TaskStatus, readonly TaskStatus[]> = {
  Created: ["Planning", "Failed"],
  Planning: ["Hiring", "Failed"],
  Hiring: ["Working", "Failed"],
  Working: ["Validating", "Failed"],
  Validating: ["Paid", "Completed", "Failed"],
  Paid: ["Completed", "Failed"],
  Completed: [],
  Failed: [],
};

export function canTransition(from: TaskStatus, to: TaskStatus): boolean { return transitionMap[from].includes(to); }

export class WorkflowRunner {
  private readonly running = new Set<string>();
  private readonly settlement: SettlementCoordinator;

  constructor(
    private readonly repository: Repository,
    private readonly manager: ManagerPlanner,
    private readonly matcher: AgentMatcher,
    private readonly executors: Pick<ExecutorRegistry, "execute">,
    private readonly verificationPlanner: VerificationPlanner,
    private readonly verificationNetwork: Pick<VerificationNetwork, "verify">,
    private readonly trustCoordinator: TrustCoordinator,
    private readonly managerFinalizer: ManagerFinalizer,
    private readonly delayMs = 250,
    settlement?: SettlementCoordinator,
    private readonly executionTimeoutMs: number | null = null,
  ) {
    this.settlement = settlement ?? new SimulatedSettlementCoordinator(repository);
  }

  isRunning(taskId: string): boolean { return this.running.has(taskId); }

  async run(taskId: string): Promise<void> {
    if (this.running.has(taskId)) throw new Error("Task workflow is already running");
    this.running.add(taskId);
    let phase: SettlementFailure["phase"] = "planning";
    try {
      const task = await this.repository.getTask(taskId);
      if (!task) throw new Error("Task not found");
      if (task.status !== "Created") throw new Error("Only a newly created task can run");
      await this.repository.assertAutomationAllowed();

      await this.transition(taskId, "Created", "Planning", `${this.manager.mode === "live" ? "AI" : "Fallback"} Manager planning started`);
      const managerResult = await this.manager.createPlan(task);
      await this.repository.saveManagerPlan(taskId, managerResult);
      const plannedForVerification = await this.requiredTask(taskId);
      for (const subtask of plannedForVerification.subtasks) {
        await this.repository.saveVerificationPlan(taskId, this.verificationPlanner.createPlan(subtask));
      }
      await this.pause();

      phase = "hiring";
      await this.repository.assertAutomationAllowed();
      await this.transition(taskId, "Planning", "Hiring", "Routing work to permanent agents before opening the external agent registry");
      let plannedTask = await this.requiredTask(taskId);
      for (const subtask of plannedTask.subtasks) await this.matcher.hire(taskId, subtask);
      await this.settlement.prepare(taskId);
      await this.pause();

      phase = "execution";
      await this.repository.assertAutomationAllowed();
      await this.transition(taskId, "Hiring", "Working", "Capability-based agents are executing the runtime task graph");
      plannedTask = await this.requiredTask(taskId);
      const deliverables = await this.executeGraph(plannedTask.subtasks, taskId);

      phase = "verification";
      await this.repository.assertAutomationAllowed();
      await this.transition(taskId, "Working", "Validating", `${this.trustCoordinator.name} is coordinating internal and external validators`);
      const completedTask = await this.requiredTask(taskId);
      for (const subtask of completedTask.subtasks) {
        let deliverable = deliverables.get(subtask.id);
        if (!deliverable) throw new Error(`Missing deliverable for ${subtask.planKey}`);
        if (!subtask.verificationPlan) throw new Error(`Missing frozen verification plan for ${subtask.planKey}`);
        let verdicts = await this.verificationNetwork.verify(subtask, deliverable, subtask.verificationPlan);
        await this.repository.saveValidatorVerdicts(taskId, verdicts);
        let decision = this.trustCoordinator.decide(subtask.verificationPlan, verdicts);

        const simulated = simulatedAgentOutputSchema.safeParse(deliverable.output);
        if (simulated.success && simulated.data.simulation.scenario === "rework_required") {
          if (!subtask.agentId) throw new Error(`Cannot rework unassigned subtask ${subtask.planKey}`);
          const agent = await this.repository.getAgent(subtask.agentId);
          if (!agent) throw new Error(`Assigned agent ${subtask.agentId} not found during rework`);
          await this.repository.addEvent(taskId, "agent.rework_requested", "Simulated validators detected a controlled defect and returned the packet to the hired agent", {
            subtaskId: subtask.id,
            agentId: agent.id,
            attempt: 1,
            issueCode: simulated.data.simulation.issueCode,
            paymentState: "locked",
          });
          const currentTask = await this.requiredTask(taskId);
          const corrected = await withExecutionTimeout(
            this.executors.execute(currentTask, subtask, agent, 2),
            this.executionTimeout(currentTask.deadline, agent.expectedSeconds),
            `${agent.name} exceeded the rework deadline for ${subtask.planKey}`,
          );
          deliverable = corrected.deliverable;
          await this.repository.saveDeliverable(taskId, deliverable);
          verdicts = await this.verificationNetwork.verify(subtask, deliverable, subtask.verificationPlan);
          await this.repository.saveValidatorVerdicts(taskId, verdicts);
          decision = this.trustCoordinator.decide(subtask.verificationPlan, verdicts);
          await this.repository.addEvent(taskId, "agent.rework_completed", decision.approved
            ? "The corrected simulated packet passed L1-L3 verification"
            : "The corrected simulated packet remains blocked", {
            subtaskId: subtask.id,
            agentId: agent.id,
            attempt: 2,
            approved: decision.approved,
          });
        }

        await this.settlement.submit(taskId, deliverable);
        await this.repository.saveTrustDecision(taskId, subtask, decision);
      }
      phase = "summary";
      const summaryInput = await this.requiredTask(taskId);
      await this.repository.saveManagerSummary(taskId, await this.managerFinalizer.summarize(summaryInput));
      phase = "settlement";
      await this.repository.assertAutomationAllowed();
      const payments = await this.settlement.finalize(taskId);
      await this.pause();

      if (payments.released > 0) {
        await this.transition(taskId, "Validating", "Paid", `${payments.released} verified agent payment(s) recorded`);
        await this.transition(taskId, "Paid", "Completed", payments.held > 0 ? "Workflow completed with some payments held for review" : "Universal workflow completed successfully");
      } else if (payments.held > 0) {
        await this.transition(taskId, "Validating", "Completed", "Workflow completed with external payment held pending human review or stronger evidence");
      } else {
        await this.transition(taskId, "Validating", "Completed", "Workflow completed using permanent internal agents; no escrow payment was required");
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown workflow error";
      await this.settlement.fail(taskId, { phase, reason, timeout: error instanceof AgentExecutionTimeoutError }).catch(async (recoveryError) => {
        await this.repository.addEvent(taskId, "workflow.failure_recovery_failed", "Escrow failure recovery itself failed; manual review is mandatory", {
          phase, error: recoveryError instanceof Error ? recoveryError.message : String(recoveryError),
        });
        await this.repository.createHumanEscalation({
          dedupeKey: `failure-recovery:${taskId}:${phase}`, taskId, category: "settlement", severity: "emergency",
          title: "Automatic escrow recovery failed",
          summary: "The system could not prove that all funds reached a safe held or refunded state. Immediate human reconciliation is required.",
          evidence: { phase, error: recoveryError instanceof Error ? recoveryError.message : String(recoveryError) },
          suggestedActions: ["keep_hold", "reviewed"],
        });
      });
      await this.repository.createHumanEscalation({
        dedupeKey: `workflow-failure:${taskId}:${phase}`, taskId,
        category: phase === "planning" || phase === "hiring" ? "manager" : phase === "execution" ? "execution" : phase === "settlement" ? "settlement" : "system",
        severity: reason.includes("emergency stop") ? "emergency" : "critical",
        title: `Workflow stopped during ${phase}`,
        summary: reason,
        evidence: { phase, timeout: error instanceof AgentExecutionTimeoutError },
        suggestedActions: ["reviewed", "close"],
      });
      const current = await this.repository.getTask(taskId);
      if (current && current.status !== "Completed" && current.status !== "Failed") {
        await this.repository.setTaskStatus(taskId, "Failed", reason);
      }
      throw error;
    } finally {
      this.running.delete(taskId);
    }
  }

  private async executeGraph(subtasks: Subtask[], taskId: string): Promise<Map<string, Deliverable>> {
    const remaining = new Map(subtasks.map((subtask) => [subtask.planKey, subtask]));
    const completedKeys = new Set<string>();
    const deliverables = new Map<string, Deliverable>();
    while (remaining.size > 0) {
      await this.repository.assertAutomationAllowed();
      const ready = [...remaining.values()].filter((subtask) => subtask.dependencies.every((dependency) => completedKeys.has(dependency)));
      if (ready.length === 0) throw new Error("Task graph cannot progress; dependencies are missing or cyclic");
      const outcomes = await Promise.allSettled(ready.map(async (subtask) => {
        if (!subtask.agentId) throw new Error(`No agent assigned to ${subtask.planKey}`);
        const agent = await this.repository.getAgent(subtask.agentId);
        if (!agent) throw new Error(`Assigned agent ${subtask.agentId} not found`);
        await this.repository.markSubtaskWorking(taskId, subtask.id);
        const task = await this.requiredTask(taskId);
        let result;
        try {
          result = await withExecutionTimeout(
            this.executors.execute(task, subtask, agent),
            this.executionTimeout(task.deadline, agent.expectedSeconds),
            `${agent.name} exceeded the execution deadline for ${subtask.planKey}`,
          );
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          await this.repository.markSubtaskFailed(taskId, subtask.id, reason);
          throw error;
        }
        if (agent.executorKind === "market" && result.specialized) await this.repository.saveMarketExecution(taskId, subtask.id, result.specialized as Parameters<Repository["saveMarketExecution"]>[2]);
        if (agent.executorKind === "onchain" && result.specialized) await this.repository.saveOnchainExecution(taskId, subtask.id, result.specialized as Parameters<Repository["saveOnchainExecution"]>[2]);
        await this.repository.saveDeliverable(taskId, result.deliverable);
        return { subtask, deliverable: result.deliverable };
      }));
      const failures = outcomes.filter((outcome): outcome is PromiseRejectedResult => outcome.status === "rejected");
      if (failures.length > 0) throw failures[0]!.reason;
      const wave = outcomes.filter((outcome): outcome is PromiseFulfilledResult<{ subtask: Subtask; deliverable: Deliverable }> => outcome.status === "fulfilled").map((outcome) => outcome.value);
      for (const item of wave) {
        completedKeys.add(item.subtask.planKey);
        remaining.delete(item.subtask.planKey);
        deliverables.set(item.subtask.id, item.deliverable);
      }
    }
    return deliverables;
  }

  private async requiredTask(taskId: string) {
    const task = await this.repository.getTask(taskId);
    if (!task) throw new Error("Task not found during workflow execution");
    return task;
  }

  private async transition(taskId: string, expected: TaskStatus, next: TaskStatus, message: string): Promise<void> {
    const task = await this.requiredTask(taskId);
    if (task.status !== expected || !canTransition(task.status, next)) throw new Error(`Invalid workflow transition: ${task.status} -> ${next}`);
    await this.repository.setTaskStatus(taskId, next, message);
  }

  private async pause(): Promise<void> {
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
  }

  private executionTimeout(deadline: string | null, expectedSeconds: number): number {
    const configured = this.executionTimeoutMs ?? Math.max(30_000, Math.min(expectedSeconds * 3_000, 10 * 60_000));
    if (!deadline) return configured;
    const remaining = Date.parse(deadline) - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0) throw new AgentExecutionTimeoutError("Task deadline passed before agent execution");
    return Math.min(configured, remaining);
  }
}

class AgentExecutionTimeoutError extends Error {
  constructor(message: string) { super(message); this.name = "AgentExecutionTimeoutError"; }
}

async function withExecutionTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new AgentExecutionTimeoutError(message)), timeoutMs); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
