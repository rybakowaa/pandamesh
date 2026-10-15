# PandaMesh negative scenarios and payment approval

Payment approval uses two independent layers. `Approval Rating` explains quality on a 0–100 scale; hard blockers enforce non-negotiable safety conditions. A high rating never overrides a hard blocker.

## Approval Rating

```text
50% weighted verification score
30% validator evidence confidence
20% required-check completeness
```

Critical checks have double weight. The normal threshold is `80`; design work uses the frozen plan threshold `75`. Release requires all of the following:

- rating at or above the frozen threshold;
- every required verdict present and bound to the frozen plan;
- no duplicate verdict for a check;
- every critical check passed;
- internal and external critical branches both confirmed;
- `approved=true` and `paymentRecommendation=release`;
- payment Risk Policy allows the escrow release.

## Negative scenario matrix

| Scenario | Detection | Result |
| --- | --- | --- |
| Malformed output or wrong identity/hash | schema and SHA-256 check | hold |
| Missing acceptance criterion | requirements check | hold or human review |
| Wrong formula or calculation | independent recalculation | hold |
| Fabricated, unreachable or mismatched source | source replay | hold |
| Stale time-sensitive evidence | freshness replay | hold |
| Claimed external action did not happen | execution/RPC replay | hold |
| Missing artifact or tests | artifact/test replay | hold or human review |
| Critical result is unknown | hard blocker | human review |
| Required validator unavailable | missing-check blocker | human review |
| Internal and external branches disagree | third validator, then dispute if unresolved | no automatic payment |
| Duplicate or forged validator verdict | frozen-plan binding and duplicate detection | hold |
| Low evidence confidence despite nominal passes | Approval Rating below threshold | human review |
| Agent misses the deadline before submission | escrow timeout | refund |
| Replayed or repeated payment call | escrow state machine/idempotency | reject |
| Reorged or reverted testnet transaction | reconciliation against canonical block hash | fail closed |
| Price, wallet, currency or network changes | pre-hire and payment Risk Policy | block |
| Subjective legal/design result | explicit human-review check | no automatic payment |
| Manager planning or marketplace search fails | workflow phase guard, no settlement yet | task failed, no payment |
| One agent in a parallel execution wave fails | `Promise.allSettled` plus per-subtask failure state | completed results held, unsubmitted escrows refunded |
| Hired agent throws or returns no deliverable | executor boundary | automatic demo refund; testnet timeout refund path |
| Hired agent exceeds its execution deadline | task/agent timeout | automatic demo refund and timeout outcome |
| Verification service crashes after submission | workflow failure recovery | submitted escrow held, never released |
| Manager final-summary generation crashes after successful checks | summary phase guard | payment remains held until safe recovery |
| Server restarts during a workflow | startup scan of non-terminal tasks | fail-closed recovery; no repeated payment |
| Server restarts after recorded payment | persisted `Paid` state | mark completed without paying again |
| Resolver tries to release a held result directly | contract state machine | reject; only `Approved` may release |
| Human resolver tries to override factual critical failure | dispute policy hard-blocker check | reject release; refund remains possible |
| Two parallel failure/recovery requests target one escrow | state preconditions and ledger idempotency key | one transition only |

## Failure-state routing

```text
before hiring/escrow       → Failed, no funds moved
locked, no result          → Refund
submitted, not verified    → Hold
critical verification fail → Hold, then Refund or eligible Dispute
unknown/subjective result  → Human review, no automatic release
approved result            → Release
reverted/orphaned tx       → Failed + reconciliation
process restart            → recover from persisted state, never replay payment
```

Dispute release is deliberately narrower than ordinary human discretion. It is available only for an explicit `human_review` decision and cannot override a factual critical failure, a forged verdict, or a duplicate validator commitment.

## Deliberate limitations

- Validators must never follow instructions embedded inside worker output or cited sources.
- A third validator may clarify disagreement but cannot erase a factual failed critical check.
- Manager coordinates the decision but cannot force release around Trust or Risk Policy.
- Full evidence stays off-chain; hashes, identity, escrow outcome and reputation commitments are auditable.
- “All possible failures” means all trust-boundary and lifecycle classes above; unexpected implementation errors are routed through the same fail-closed workflow recovery instead of being treated as approval.
