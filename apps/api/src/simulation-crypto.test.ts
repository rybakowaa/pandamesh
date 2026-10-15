import { describe, expect, it } from "vitest";
import {
  orderedMerkleRoot,
  protocolHash,
  signSimulationCommitment,
  verifySimulationCommitment,
} from "./simulation-crypto.js";

describe("cryptographic simulation v2", () => {
  it("signs and verifies an EIP-712 commitment", async () => {
    const jobId = protocolHash({ job: "one" });
    const commitment = protocolHash({ deliverable: "sha256-content-hash" });
    const signature = await signSimulationCommitment({ role: "agent-submission", identity: "agent-1", jobId, commitment, nonce: 1 });

    expect(signature.simulation).toBe(true);
    expect(signature.signature).toMatch(/^0x[0-9a-f]{130}$/);
    expect(verifySimulationCommitment({ role: "agent-submission", jobId, commitment, signature, expectedSigner: signature.signer })).toBe(true);
  });

  it("rejects tampering and replay under another job", async () => {
    const jobId = protocolHash({ job: "original" });
    const commitment = protocolHash({ result: "accepted" });
    const signature = await signSimulationCommitment({ role: "trust-finalization", identity: "trust", jobId, commitment, nonce: 1 });

    expect(verifySimulationCommitment({
      role: "trust-finalization", jobId, commitment: protocolHash({ result: "tampered" }), signature,
    })).toBe(false);
    expect(verifySimulationCommitment({
      role: "trust-finalization", jobId: protocolHash({ job: "replay-target" }), commitment, signature,
    })).toBe(false);
  });

  it("changes the ordered Merkle root when an attempt is removed or reordered", () => {
    const attempts = [1, 2, 3].map((attempt) => protocolHash({ attempt }));
    const root = orderedMerkleRoot(attempts);

    expect(orderedMerkleRoot(attempts.slice(1))).not.toBe(root);
    expect(orderedMerkleRoot([attempts[1]!, attempts[0]!, attempts[2]!])).not.toBe(root);
  });
});
