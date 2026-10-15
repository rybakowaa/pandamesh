import { describe, expect, it } from "vitest";
import { createMemoryDatabase } from "./db.js";
import { Repository } from "./repository.js";

describe("Human Oversight Controller", () => {
  it("activates a global emergency stop and requires an explicit human clearance", async () => {
    const repository = new Repository(await createMemoryDatabase());

    expect((await repository.getHumanOversightState()).emergencyStop).toBe(false);
    await repository.setEmergencyStop(true, "Operator detected uncontrolled automation behavior.");
    await expect(repository.assertAutomationAllowed()).rejects.toThrow(/emergency stop is active/i);

    const incidents = await repository.listHumanEscalations();
    expect(incidents[0]).toMatchObject({ category: "system", severity: "emergency", status: "open" });

    await repository.setEmergencyStop(false, "Operator verified that automation is safe to resume.");
    await expect(repository.assertAutomationAllowed()).resolves.toBeUndefined();
  });

  it("deduplicates, acknowledges and resolves a human-review incident with an audit trail", async () => {
    const repository = new Repository(await createMemoryDatabase());
    const task = await repository.createTask({
      objective: "Review an uncertain result that cannot be approved automatically.",
      budget: 20,
      currency: "TEST_USDC",
      riskProfile: "conservative",
    });
    const input = {
      dedupeKey: `uncertain:${task.id}`,
      taskId: task.id,
      category: "verification" as const,
      severity: "critical" as const,
      title: "Result needs human judgment",
      summary: "Independent verification could not establish sufficient confidence.",
      evidence: { score: 0.4 },
      suggestedActions: ["keep_hold", "reviewed"] as const,
    };

    const first = await repository.createHumanEscalation({ ...input, suggestedActions: [...input.suggestedActions] });
    const duplicate = await repository.createHumanEscalation({ ...input, suggestedActions: [...input.suggestedActions] });
    expect(duplicate.id).toBe(first.id);
    expect((await repository.listHumanEscalations()).filter((item) => item.dedupeKey === input.dedupeKey)).toHaveLength(1);

    expect((await repository.acknowledgeHumanEscalation(first.id)).status).toBe("acknowledged");
    const resolved = await repository.resolveHumanEscalation(first.id, "keep_hold", "Operator requires stronger evidence before any payment.");
    expect(resolved).toMatchObject({ status: "resolved", resolutionAction: "keep_hold" });

    const detail = await repository.getTask(task.id);
    expect(detail?.events.map((event) => event.eventType)).toEqual(expect.arrayContaining([
      "human_oversight.escalated",
      "human_oversight.resolved",
    ]));
  });
});
