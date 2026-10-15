import type { Subtask, Task } from "@pandamesh/shared";

export type ExecutionTask = Task & { subtasks?: Subtask[] };

export interface DependencyExecutionContext {
  planKey: string;
  title: string;
  capability: string;
  agentName: string | null;
  deliverableHash: string;
  output: Record<string, unknown>;
}

/**
 * Resolve the runtime outputs declared by the Manager's dependency graph.
 * A dependent worker must never silently continue with missing predecessor data.
 */
export function dependencyExecutionContext(task: ExecutionTask, subtask: Subtask): DependencyExecutionContext[] {
  if (subtask.dependencies.length === 0) return [];
  const byPlanKey = new Map((task.subtasks ?? []).map((item) => [item.planKey, item]));
  return subtask.dependencies.map((planKey) => {
    const dependency = byPlanKey.get(planKey);
    if (!dependency || dependency.status !== "Completed" || !dependency.result || !dependency.deliverableHash) {
      throw new Error(`Dependency ${planKey} is not a completed content-addressed deliverable for ${subtask.planKey}`);
    }
    return {
      planKey,
      title: dependency.title,
      capability: dependency.capability,
      agentName: dependency.agentName,
      deliverableHash: dependency.deliverableHash,
      output: dependency.result,
    };
  });
}
