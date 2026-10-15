import type { FinalRecordData } from "./final-record-scene";

export const alloFinalRecordEntries = [
  { label: "Frozen assignment", note: "Original brief and Shellwear Studio", hash: "" },
  { label: "Collection & versions", note: "10 concepts, artwork and revision history", hash: "" },
  { label: "Human review", note: "Decisions and requested corrections", hash: "" },
  { label: "Trust decision", note: "Approved collection · release authorized", hash: "" },
  { label: "Manager summary", note: "Reviewed collection and handoff", hash: "" },
  { label: "Payment receipt", note: "10 TEST_USDC · released to Merelin", hash: "" },
] as const;

interface AlloAuditRecord {
  mode: string;
  task: string;
  planHash: string;
  designer: string;
  versions: unknown[];
  reviews: unknown[];
  approvedRoot: string;
  payment: { mode: string; amount: number; currency: string; paid: boolean };
}

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
const hashText = async (value: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const hashNode = async (prefix: string, hashes: string) => {
  const bytes = Uint8Array.from((prefix + hashes).match(/.{2}/g)!, pair => parseInt(pair, 16));
  return hex(await crypto.subtle.digest("SHA-256", bytes));
};

export async function buildAlloFinalRecord(source: AlloAuditRecord) {
  const payloads = [
    { task: source.task, planHash: source.planHash, designer: source.designer },
    { versions: source.versions },
    { reviews: source.reviews, approvedRoot: source.approvedRoot },
    { decision: "approved", approvedRoot: source.approvedRoot, releaseAuthorized: true },
    { approvedRoot: source.approvedRoot, versionCount: source.versions.length, reviewCount: source.reviews.length, recipient: source.designer, amount: source.payment.amount, currency: source.payment.currency },
    { ...source.payment, recipient: source.designer, approvedRoot: source.approvedRoot },
  ];
  const commitments = await Promise.all(payloads.map(async (payload, index) => {
    const serialized = JSON.stringify(payload);
    return { ...alloFinalRecordEntries[index]!, serialized, hash: await hashText(serialized) };
  }));
  // Same tree as BOOTS: domain-separated leaves/pairs, duplicating the odd final node.
  let nodes = await Promise.all(commitments.map(entry => hashNode("00", entry.hash)));
  while (nodes.length > 1) {
    const next = [];
    for (let index = 0; index < nodes.length; index += 2) next.push(hashNode("01", nodes[index]! + (nodes[index + 1] ?? nodes[index]!)));
    nodes = await Promise.all(next);
  }
  const merkleRoot = nodes[0]!;
  const record = JSON.stringify({ ...source, commitments, merkleRoot }, null, 2);
  const finalRecordData: FinalRecordData = { records: commitments, root: merkleRoot };
  return { record, recordHash: await hashText(record), finalRecordData };
}
