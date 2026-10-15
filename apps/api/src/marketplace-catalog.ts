import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { capabilitySchema, verificationMethodSchema } from "@pandamesh/shared";

const profileSchema = z.object({
  schemaVersion: z.literal("1.0"), slug: z.string(), name: z.string(), description: z.string(),
  inputSchema: z.string(), outputSchema: z.string(), verificationMethods: z.array(verificationMethodSchema),
  tools: z.array(z.string()), executorKind: z.enum(["market", "onchain", "adaptive_openai"]),
  canDelegate: z.boolean(), expectedSeconds: z.number().int().positive(),
});
const catalogSchema = z.array(z.object({
  profile: profileSchema,
  capabilities: z.array(z.object({ name: capabilitySchema, price: z.number().positive() })).min(1),
})).length(100).superRefine((catalog, context) => {
  for (const [label, values] of [
    ["profile slug", catalog.map((entry) => entry.profile.slug)],
    ["profile name", catalog.map((entry) => entry.profile.name)],
    ["capability", catalog.flatMap((entry) => entry.capabilities.map((capability) => capability.name))],
  ] as const) {
    const seen = new Set<string>();
    for (const value of values) {
      if (seen.has(value)) context.addIssue({ code: "custom", message: `Duplicate marketplace ${label}: ${value}` });
      seen.add(value);
    }
  }
});

export type MarketplaceCatalogEntry = z.infer<typeof catalogSchema>[number];

let catalogPromise: Promise<MarketplaceCatalogEntry[]> | null = null;

export function loadMarketplaceCatalog(): Promise<MarketplaceCatalogEntry[]> {
  catalogPromise ??= (async () => {
    const directory = dirname(fileURLToPath(import.meta.url));
    const path = resolve(directory, "../../../marketplace/agents.json");
    return catalogSchema.parse(JSON.parse(await readFile(path, "utf8")));
  })();
  return catalogPromise;
}

export async function marketplaceProfile(slug: string): Promise<string | null> {
  const entry = (await loadMarketplaceCatalog()).find((item) => item.profile.slug === slug);
  return entry ? JSON.stringify(entry.profile) : null;
}

export async function marketplaceCapabilities(): Promise<string[]> {
  return (await loadMarketplaceCatalog()).flatMap((entry) => entry.capabilities.map((capability) => capability.name));
}

export async function marketplacePlanningCatalog(): Promise<Array<{
  capability: string;
  specialist: string;
  description: string;
  price: number;
  inputContract: string;
  outputContract: string;
}>> {
  return (await loadMarketplaceCatalog()).flatMap((entry) => entry.capabilities.map((capability) => ({
    capability: capability.name,
    specialist: entry.profile.name,
    description: entry.profile.description,
    price: capability.price,
    inputContract: entry.profile.inputSchema,
    outputContract: entry.profile.outputSchema,
  })));
}
