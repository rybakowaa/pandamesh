import { createHash } from "node:crypto";
import { Wallet, concat, getAddress, keccak256, toUtf8Bytes, verifyTypedData } from "ethers";

export const SIMULATION_PROTOCOL_VERSION = "2.0" as const;
export const SIMULATION_CHAIN_ID = 31337;
export const SIMULATION_VERIFYING_CONTRACT = "0x0000000000000000000000000000000000003133";

export interface SimulationSignature {
  scheme: "EIP-712";
  simulation: true;
  signer: string;
  signature: string;
  nonce: number;
}

const domain = {
  name: "PandaMesh Cryptographic Simulation",
  version: SIMULATION_PROTOCOL_VERSION,
  chainId: SIMULATION_CHAIN_ID,
  verifyingContract: SIMULATION_VERIFYING_CONTRACT,
};

const commitmentTypes = {
  SimulationCommitment: [
    { name: "role", type: "string" },
    { name: "jobId", type: "bytes32" },
    { name: "commitment", type: "bytes32" },
    { name: "nonce", type: "uint256" },
  ],
};

export function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableSerialize(item)}`).join(",")}}`;
}

export function sha256Content(value: unknown): string {
  return `0x${createHash("sha256").update(typeof value === "string" ? value : stableSerialize(value)).digest("hex")}`;
}

export function protocolHash(value: unknown): string {
  return keccak256(toUtf8Bytes(stableSerialize(value)));
}

export function orderedMerkleRoot(leaves: string[]): string {
  if (!leaves.length) return protocolHash({ empty: true });
  let level = leaves.map(requireBytes32);
  while (level.length > 1) {
    const next: string[] = [];
    for (let index = 0; index < level.length; index += 2) {
      const left = level[index]!;
      const right = level[index + 1] ?? left;
      next.push(keccak256(concat([left, right])));
    }
    level = next;
  }
  return level[0]!;
}

export async function signSimulationCommitment(input: {
  role: string;
  identity: string;
  jobId: string;
  commitment: string;
  nonce: number;
}): Promise<SimulationSignature> {
  const wallet = simulationWallet(input.role, input.identity);
  const message = commitmentMessage(input);
  return {
    scheme: "EIP-712",
    simulation: true,
    signer: wallet.address,
    signature: await wallet.signTypedData(domain, commitmentTypes, message),
    nonce: input.nonce,
  };
}

export function verifySimulationCommitment(input: {
  role: string;
  jobId: string;
  commitment: string;
  signature: SimulationSignature;
  expectedSigner?: string;
}): boolean {
  try {
    const recovered = verifyTypedData(domain, commitmentTypes, commitmentMessage({
      role: input.role,
      jobId: input.jobId,
      commitment: input.commitment,
      nonce: input.signature.nonce,
    }), input.signature.signature);
    const signer = getAddress(input.signature.signer);
    return getAddress(recovered) === signer
      && (!input.expectedSigner || signer === getAddress(input.expectedSigner));
  } catch {
    return false;
  }
}

export function simulationWalletAddress(role: string, identity: string): string {
  return simulationWallet(role, identity).address;
}

function simulationWallet(role: string, identity: string): Wallet {
  const privateKey = createHash("sha256")
    .update(`pandamesh:simulation-only:v2:${role}:${identity}`)
    .digest("hex");
  return new Wallet(`0x${privateKey}`);
}

function commitmentMessage(input: { role: string; jobId: string; commitment: string; nonce: number }) {
  return {
    role: input.role,
    jobId: requireBytes32(input.jobId),
    commitment: requireBytes32(input.commitment),
    nonce: input.nonce,
  };
}

function requireBytes32(value: string): string {
  if (!/^0x[0-9a-fA-F]{64}$/.test(value)) throw new Error(`Expected bytes32, received ${value}`);
  return value;
}
