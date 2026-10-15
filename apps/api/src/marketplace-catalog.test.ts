import { describe, expect, it } from "vitest";
import { createMemoryDatabase } from "./db.js";
import { loadMarketplaceCatalog, marketplaceCapabilities } from "./marketplace-catalog.js";
import { Repository } from "./repository.js";

describe("artificial agent marketplace", () => {
  it("contains exactly 100 unique external specialists across broad domains", async () => {
    const catalog = await loadMarketplaceCatalog();
    const capabilities = await marketplaceCapabilities();
    const domains = new Set(capabilities.map((capability) => capability.split(".")[0]));

    expect(catalog).toHaveLength(100);
    expect(new Set(catalog.map((entry) => entry.profile.slug)).size).toBe(100);
    expect(new Set(catalog.map((entry) => entry.profile.name)).size).toBe(100);
    expect(new Set(capabilities).size).toBe(capabilities.length);
    expect(domains.size).toBeGreaterThanOrEqual(15);
  });

  it("materializes all profiles in the searchable database with exact listing prices", async () => {
    const db = await createMemoryDatabase();
    const repository = new Repository(db);
    await repository.seedAgents();

    const counts = await db.query<{ source: string; count: string }>(
      "SELECT source,COUNT(*)::text AS count FROM agents WHERE active=TRUE GROUP BY source ORDER BY source",
    );
    const candidates = await repository.findEligibleAgents("ai.rag-architecture", 100);

    expect(counts.rows).toEqual([
      { source: "catalog", count: "100" },
      { source: "internal", count: "2" },
    ]);
    expect(candidates.some((agent) => agent.name === "RAG Architect" && agent.price > 0)).toBe(true);
  });
});
