# PandaMesh contracts

This workspace contains the local-EVM implementation of the PandaMesh payment
layer.

- `MockUSDC` is a mintable, six-decimal test token. It is not real USDC.
- `AgentRegistry` fixes agent identity, signature-proven payout custody, profile
  commitments, capability prices, and verified reputation outcomes.
- `AgentEscrow` resolves `agentId` through the Registry and fixes the payer,
  payout, exact registered amount, deadline and compact commitment roots for one
  external-agent job.
- The normal path uses exactly three per-job transactions: `startJob` atomically
  creates, validates, funds and assigns; `submitResultRoot` commits the result;
  `finalizeJob` atomically commits the verdict/outcome and releases or holds funds.
- ERC-20 allowance is a one-time setup transaction shared by later jobs. The
  contract fails before job creation when the remaining allowance is too small;
  it never adds a hidden approval transaction to an individual job.
- Detailed deliverables, evidence and validator records remain off-chain. Their
  Keccak-256 aggregate roots are stored as `bytes32` values on-chain.
- The agent payout wallet can submit directly. For the cheaper sponsored path,
  the resolver may relay a root after verifying the agent's EIP-712 signature
  off-chain; the `relayed` event flag makes that trust boundary auditable. The
  contract intentionally does not repeat signature recovery on-chain.
- Only the configured resolver can finalize, release, hold or perform a normal
  refund. A payer can independently reclaim a job after its deadline only when
  no result was submitted.

Unlimited token allowance reduces recurring transactions but increases exposure
to a compromised escrow. Production operators should use a capped operational
allowance and replenish it separately, or add a reviewed token-specific permit
flow. Neither option changes the three normal per-job escrow transactions.

Run `npm test -w @pandamesh/contracts` for local EVM tests. With the root testnet
environment configured, `npm run deploy:base-sepolia -w @pandamesh/contracts`
deploys the Registry, MockUSDC and Escrow, waits for confirmations and writes public deployment
metadata. The script refuses to overwrite an existing deployment unless
`ALLOW_REDEPLOY=true` is explicitly set.

`npm run seed:base-sepolia-marketplace -w @pandamesh/contracts` registers the
artificial catalog with gas sponsorship. Each identity signs its registration
with a distinct generated testnet-only wallet; the ignored private wallet vault
is written with owner-only filesystem permissions and is never printed.
