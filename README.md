# PandaMesh

PandaMesh is a crypto-native trust and payment infrastructure prototype for AI agents. A user submits an objective; the Manager creates a capability graph, keeps narrow support work inside the system, hires external specialists for domain work, and releases stablecoin escrow only after independent verification. The goal is not to eliminate hiring: it is to make autonomous hiring, evidence, reputation, and payment safe and auditable.

The current product mode needs no wallet or money. It starts with a clearly labelled `10,000 TEST_USDC` and `10,000 TEST_EURC` demo treasury and runs a local cryptographic protocol simulation. Hashing and signature verification are real; agents, keys, balances, blocks, receipts and transactions are simulated. The API has no reachable RPC or blockchain broadcast path in this mode. A dormant Base Sepolia adapter remains in the repository only as future reference.

The system is no longer hard-wired to token due diligence. The artificial marketplace contains 100 profiles and 102 capabilities across technical, financial, legal, operational, product, design, research, security, crypto and AI work. Every assignment receives a frozen, content-addressed verification plan before hiring. Only the initial Manager planning stage may call OpenAI. Worker activity, rework, validation, the Manager's final summary and settlement all run locally and make no paid model calls.

## Cryptographic simulation v2

Each successful external assignment produces exactly three normal-path simulated on-chain entries:

1. `start` combines job creation, funding and assignment. Its `jobCommitment` binds the assignment, capability, agent profile and the already-frozen verification-plan hash.
2. `submit` records a `submissionRoot` that binds the final SHA-256 deliverable hash, evidence root, artifact root and an ordered Merkle root of every work attempt. The simulated agent signs it with EIP-712.
3. `finalize` records a `finalizationRoot` that binds the submission, signed validator-verdict root, Trust decision, Manager-summary hash and release/hold outcome. The simulated Trust identity signs it with EIP-712.

Detailed output and evidence remain off-chain in local storage. The simulated ledger stores only compact commitments and receipts. Removing a failed attempt, changing a file, editing a verdict, or replaying a signature under a different job changes a root or causes signature verification to fail. These controls model a cheaper production architecture without claiming that anything was published to a real chain.

## Run locally

Requirements: Node.js 22.13 or newer and npm.

```bash
npm install
npm run dev
```

Open [http://localhost:3001](http://localhost:3001). The API runs on [http://localhost:4000](http://localhost:4000); the site proxies `/api` to it.

## Railway deployment

Deploy the root `Dockerfile` as one Railway service with one replica. Attach a
persistent volume at `/data` before the first deployment. The image stores its
PGlite database at `/data/pandamesh`, runs the API internally on port 4000, and
serves the site on Railway's `PORT` (8080 by default). `railway.json` checks
`/api/health` before accepting a deployment. Generate a Railway public domain
for the service after deployment.

The image excludes local environment files and the local database. Configure
`MANAGER_MODE`, `OPENAI_MODEL`, and `OPENAI_API_KEY` in Railway variables if live
planning is required; without a key, the default `auto` mode uses deterministic
planning. Do not set `NEXT_PUBLIC_API_URL` to localhost: the deployed browser
uses `/api` on the same public domain. Preserve the mounted volume across updates.

This demo has no password or user isolation: anyone with its URL can use the
shared demo and its operator controls. Robots metadata and headers request no
indexing but do not restrict access.

`GET /demo/treasury` exposes the current demo balances, escrows and blockchain-like ledger. A held escrow can be returned through `POST /demo/escrows/:id/refund`; the interface provides the same action. No browser wallet is required.

## Human oversight

Human Oversight is a system control plane, not another worker agent. Manager uncertainty, unavailable candidates, Risk Policy refusal, verification gaps, held payments, disputes, timeouts, workflow failures, failed escrow recovery, interrupted processes and Registry failures create deduplicated incidents in the operator inbox. The dashboard polls `GET /oversight/escalations` and records every acknowledgement and resolution in the task audit trail.

Operators can keep funds held, refund an eligible demo escrow, mark evidence reviewed, close an incident safely, or activate the global emergency stop. Emergency stop rejects new workflow runs and active runs fail closed at their next checkpoint. Human Oversight never directly releases payment and cannot override factual critical verification blockers. The local simulation exposes these controls without authentication for demonstration; public testnet or production deployment must protect all oversight mutation endpoints with corporate authentication and RBAC.

## Agent modes

Copy `.env.example` to `.env` and add an OpenAI API key to run the live Manager Agent:

```bash
MANAGER_MODE=live
OPENAI_API_KEY=your_api_key
OPENAI_MODEL=gpt-5.6-luna
AGENT_EXECUTION_MODE=simulation
SIMULATION_REWORK_RATE_PCT=10
VALIDATION_MODE=simulation
MANAGER_FINAL_SUMMARY_MODE=deterministic
MANAGER_REASONING_EFFORT=medium
GENERAL_AGENT_MODEL=gpt-5.6-luna
GENERAL_AGENT_REASONING_EFFORT=medium
RESEARCH_ANALYST_MODEL=gpt-5.6-luna
TECHNICAL_EXECUTOR_MODEL=gpt-5.6-luna
MANAGER_FINAL_SUMMARY_MODEL=gpt-5.6-luna
VALIDATOR_AGENT_MODEL=gpt-5.6-luna
MARKET_AGENT_MODE=fallback
ONCHAIN_AGENT_MODE=fallback
ETHERSCAN_API_KEY=your_optional_etherscan_key
SETTLEMENT_MODE=simulation
RISK_ALLOWED_CURRENCIES=TEST_USDC,TEST_EURC
RISK_MAX_TASK_BUDGET=1000
RISK_MAX_ESCROW_HOURS=168
```

`live` is the recommended Manager planning mode for this demo: it requires a key and fails closed if the key is missing. The key is used only for initial planning. The server forcibly keeps the Manager's final summary deterministic and every post-planning component in simulation mode, even if an older local `.env` requests live workers, validators or testnet settlement. The ChatGPT/Codex login is separate from API authentication.

## Universal orchestration

Four core roles are always present:

- Manager Agent: independently decomposes each current request into a new runtime dependency graph and required capabilities. After Trust decisions, the Manager also produces the final grounded summary from approved deliverables; held work can appear only as unresolved.
- Research & Data Analyst: only collects relevant data and analyzes it. Its structured result contains data, sources, findings, gaps, conflicts, confidence, and escalation needs.
- Technical Executor: only creates bounded code/configuration/data artifacts and explicit operation or test specifications. It cannot claim execution because no isolated runner is connected; security audits, production deployment, private access, advanced cryptography, and unfamiliar stacks are escalated.
- Trust Coordinator: aggregates sealed validator verdicts and cannot override a failed or unknown critical check.

The Manager checks the two permanent executors before opening external hiring, but only for their narrow scopes. Domain expertise such as smart-contract security, legal review, financial modelling, design, deployment, and unsupported capabilities remains external. Internal assignments have price zero and never create escrow payments. The Manager's final summary is a post-validation system function, not worker execution, and cannot replace a hired specialist.

When the Manager creates dependencies, each downstream worker receives the completed predecessor outputs together with their deliverable hashes. Missing predecessor data stops execution instead of being silently omitted. Adaptive marketplace specialists have hosted web search and Code Interpreter for evidence gathering, calculations and bounded executable checks; unavailable private systems or irreversible actions still require explicit tools or human approval.

## Hybrid agent marketplace

`AgentRegistry` is the settlement-critical source of truth for external identity: `agentId`, owner, signature-proven payout wallet, profile URI/hash, active status, capability, one exact capability price, and verified reputation outcomes. Detailed descriptions, tools and schemas remain in hash-verified profile documents.

The API indexer consumes confirmed Registry events and materializes a searchable PGlite projection. The Manager searches that projection by capability and budget, ranks candidates, applies Risk Policy, and then `AgentEscrow` verifies the selected identity, capability, price, wallet and profile hash directly against the contract. A canonical block mismatch stops the indexer and hiring fail-closed. `GET /registry/agents` exposes the marketplace projection and `POST /registry/sync` advances an on-chain index.

For an unknown bounded capability, the requested objective remains committed inside the verification plan while the assignment separately records the Registry capability used for settlement. The artificial fallback therefore settles against its registered `general.adaptive-execution` price; if that identity is not indexed, testnet hiring fails closed and never invents a payable agent.

## Deterministic risk policy

Every candidate passes a deterministic Risk Policy before assignment. The policy records individual checks for global and subtask budgets, aggregate commitments, single-agent and external exposure, reputation, payout wallet, currency, deadline, and settlement configuration. Only an `allow` decision can proceed to assignment; `human_review` and `block` cannot be silently overridden by the Manager.

The payment-intent policy rejects direct transfers, mainnet networks, non-test stablecoins, missing escrow IDs, invalid recipients, and unsafe settlement configuration. Simulation remains the default. In testnet mode, every external assignment is locked in `AgentEscrow` before execution, the deliverable and validator commitments are published, and the resolver releases or holds MockUSDC only after the Trust decision.

## Dormant Base Sepolia adapter

This section documents future-only adapter code. The current API intentionally overrides settlement to `simulation`, ignores testnet credentials and cannot broadcast these transactions. Re-enabling the adapter would be a separate product change requiring explicit review; it is not a runtime setting in the present demo.

Testnet mode requires an explicitly funded Base Sepolia signer. Never use a mainnet key.

The future adapter now mirrors the cheap simulation-v2 protocol. A normal
external job costs three Base transactions: atomic `start`, compact-root
`submit`, and atomic `finalize` (release or hold). Token allowance is prepared
once outside the job lifecycle; if it is insufficient, `start` fails before any
job state is created. Full files and evidence stay off-chain, while
`jobCommitment`, `submissionRoot`, `verdictRoot`, and `finalizationRoot` bind
their contents. Resolver-relayed submission saves agent gas and relies on the
resolver verifying the agent's EIP-712 signature off-chain; direct submission by
the registered agent wallet remains available when on-chain sender proof is
preferred. Production should use a capped operational allowance rather than an
unlimited approval unless that extra exposure is explicitly accepted.

```bash
SETTLEMENT_MODE=testnet
BASE_SEPOLIA_RPC_URL=https://sepolia.base.org
BASE_SEPOLIA_PRIVATE_KEY=your_testnet_only_key
AGENT_PROFILE_BASE_URL=https://your-public-api.example
```

Deploy the contracts:

```bash
npm run check:base-sepolia -w @pandamesh/contracts
npm run deploy:base-sepolia -w @pandamesh/contracts
npm run seed:base-sepolia-marketplace -w @pandamesh/contracts
```

The deployment command checks chain ID `84532`, checks the signer gas balance,
waits for confirmations, deploys `AgentRegistry`, `MockUSDC`, and `AgentEscrow`, authorizes escrow reputation outcomes, and writes public deployment metadata to
`packages/contracts/deployments/base-sepolia.json`. It also fills the resulting addresses and Registry deployment block into the ignored `.env.local` without changing its private key. The optional seed command gas-sponsors 100 artificial marketplace registrations while every agent signs with a separate generated testnet-only wallet. This costs testnet gas and is not required for simulation mode. Those private keys are stored in an ignored local file and are never printed. Then start
the API. `/health` reports whether settlement is configured. Confirmed transaction
hashes, block hashes, confirmations, lifecycle state and BaseScan links are stored
with each task. `POST /tasks/:id/reconcile-settlements` rechecks receipts against
canonical Base Sepolia blocks and fails closed on reverted or orphaned receipts.

The Dynamic Verification Network selects independent validator subagents by deliverable type. Internal validators cover schema, requirements, logic, research quality, math recalculation, code quality, and security. External validators cover source replay, independent data retrieval, HTTP execution replay, blockchain state, artifact existence, and temporal freshness. Validators do not see each other's verdicts before submission; disagreement can trigger a third independent arbitrator.

EVM verification uses dedicated verifier RPC endpoints (`VERIFIER_ETHEREUM_RPC_URL` and `VERIFIER_BASE_RPC_URL`) rather than the worker's submitted RPC endpoint.

Financial calculations can be supplied as machine-readable operators and operands and are recalculated independently. Data inputs can include JSON replay specifications. EVM contract-state claims are replayed through `eth_getCode`. HTTP deliverables can include executable outcome specifications. Unsupported execution environments or subjective work produce `unknown` or `needs_human_review`, never an automatic pass.

All workers are registry agents. Their manifests declare ownership (`internal`, `catalog`, or `discovered`), capabilities, price, expected duration, verification support, tools, schemas, reputation, and executor kind. Internal capability coverage takes precedence. External matching uses capability-specific reliability, accepted-work rate, observed timeliness, affordability, verification coverage and reputation confidence. A Bayesian prior prevents a single successful job from creating an artificial perfect score. Approved, held, disputed, refunded, timed-out and failed outcomes update the same assignment record; a linked on-chain outcome is deduplicated by job ID. Code enforces that an assignment cannot exceed its subtask budget. Deliverables and trust decisions are generic; specialist raw evidence remains stored in the existing Market and On-chain tables.

The artificial marketplace catalog lives in `marketplace/agents.json` and can be deterministically regenerated with `npm run catalog:generate`. It contains exactly 100 unique agent profiles and 102 unique capabilities. The local index exposes search and domain filters, while the Manager receives the exact capability directory during live planning. There are no base/premium tiers: every capability has one advertised price, and that exact price is frozen in escrow at assignment time.

When hired, the Market Agent retrieves live data from the keyless GeckoTerminal API by network and contract address. Its raw provider payload is stored separately from the structured analysis. `MARKET_AGENT_MODE` controls only the interpretation layer: `auto` uses OpenAI when configured, while `fallback` applies deterministic risk rules to the same live data.

When hired, the On-chain Agent queries an EVM JSON-RPC endpoint for bytecode, ERC-20 metadata, total supply, standard owner and pause interfaces, EIP-1967 proxy slots, and recent mint/burn events. An optional `ETHERSCAN_API_KEY` adds verified-source and top-holder checks; unavailable enrichment remains explicitly unknown. Raw RPC and explorer evidence is stored separately from the agent assessment. `ONCHAIN_AGENT_MODE` controls only whether OpenAI or deterministic rules interpret those facts.

Local data is stored by PGlite, an embedded PostgreSQL engine, in `apps/api/data`. The repository boundary is designed so a hosted PostgreSQL adapter can replace it later without changing the workflow.

## Useful commands

```bash
npm run build
npm test
npm run typecheck
npm run deploy:base-sepolia -w @pandamesh/contracts
npm run seed:base-sepolia-marketplace -w @pandamesh/contracts
```
