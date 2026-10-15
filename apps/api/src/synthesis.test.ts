import { describe, expect, it } from "vitest";
import { synthesisContentSchema } from "@pandamesh/shared";
import { validateManagerSummaryGrounding } from "./synthesis.js";

const approvedId = "11111111-1111-4111-8111-111111111111";
const heldId = "22222222-2222-4222-8222-222222222222";

describe("Manager final-summary grounding", () => {
  it("accepts report claims grounded only in approved deliverables", () => {
    const content = reportWithSource(approvedId);
    expect(() => validateManagerSummaryGrounding(content, new Set([approvedId]), new Set([approvedId, heldId]))).not.toThrow();
  });

  it("rejects an attempt to use a held external assignment as report evidence", () => {
    const content = reportWithSource(heldId);
    expect(() => validateManagerSummaryGrounding(content, new Set([approvedId]), new Set([approvedId, heldId]))).toThrow(/unapproved deliverable/);
  });
});

function reportWithSource(sourceSubtaskId: string) {
  return synthesisContentSchema.parse({
    title: "Grounded verification report",
    executiveSummary: "The report contains only statements linked to approved assignment evidence.",
    sections: [{ heading: "Verified evidence", content: "This section represents a previously verified deliverable without adding a new fact.", sourceSubtaskIds: [sourceSubtaskId] }],
    keyFindings: [],
    conflicts: [],
    unresolvedItems: [],
    recommendations: [],
  });
}
