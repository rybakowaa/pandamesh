# Allo: snail racing design workflow

Implemented scope: the 18 base stages plus a conditional Human Review step, with optional Rework. BOOTS keeps its existing finance workflow.

## 1. Planning

The green manager and red analysis guide turn the original prompt into eight brief fields. The original prompt has a compact white preview with black text and border. More opens a reader inside the right panel, with automatically fitted pages instead of vertical scrolling; Less returns to the scene. Its four substantial tasks cover equipment design, racing identity, consistent concept views and the editable handoff. The complete text, including collapsed content, is part of the frozen brief. Requirements identify the wearer, removable shell cover, race number, fictional sponsor decals and movement clearance. The required specialist is a Sportswear Concept Designer Agent.

The 50 TEST_USDC budget and 24-hour deadline are demo defaults, not an agreed live quote. Deliverables are ten distinct racing outfit concepts, shown from different angles and in varied poses, editable SVG assets and design notes. This is a concept-design exercise, not a claim that equipment is safe to put on a live animal.

## 2. Verification Plan

This scene defines what to create: ten different outfits, varied angles, snail poses, clothing styles, racing details and editable artwork. Its highlighted result is one continuous paragraph, without separate Verification plan / Required submission headings. Human review and revision decisions belong to the later Human Check and Rework stages, not this summary.

Required package: ten labelled PNG concepts, editable SVG cover/decal artwork, and PDF design notes. Material notes must say that physical testing has not happened.

## 3. Plan Frozen

The ordered JSON in `apps/web/components/allo-design-plan.ts` includes the original prompt, version, requirements, deliverables, creation tasks, design-review criteria, human decision and evidence rules, demo terms and rework policy. Web Crypto calculates a real SHA-256 digest. The exact serialized JSON and hash are saved at `pandamesh:allo:design-plan:v1.3` in browser local storage; earlier snapshots are left intact. Storage failure falls back to an explicitly labeled in-memory session; hashing failure does not mark the plan complete.

Plan Frozen reuses BOOTS’ layout classes and entrance animations: numbered fields, framed card, lock, short hash and storage record. Here the separate prompt card is hidden; Original prompt is a numbered field within the committed data, using the same full text already included in the hash. The content describes the ten-design collection and accurately identifies browser-local storage. Allo uses a light-pink palette; the main agent and completed-title pill remain green.

This is a local demo snapshot, not a server database write, signature or blockchain anchor. Local storage is editable; the digest allows a later integrity comparison, not write protection. Completion remains in the existing green title pill. Pause and Continue control the timeline.

## 4. Agent Search

Reuses BOOTS’ requirement typing, docking, profile stream, three-candidate comparison, elimination and staggered coefficient calculations. The Allo search palette uses white cards, neutral borders, dark text and restrained pale-pink accents on badges and the preferred match. Search has its own design requirements and profiles in `apps/web/components/allo-agent-search.ts`; financial copy is not reused.

Concept Illustrator is excluded because its illustrative offer lacks editable SVG files. Motionwear Studio (12 TEST_USDC, 18 h, K = 0.9415) and Shellwear Studio (10 TEST_USDC, 21 h, K = 0.9475) remain; Shellwear becomes the preferred match. These names, offers, ratings and score inputs are scripted presentation fixtures, not registry data or accepted quotes. The six weighting factors match BOOTS/backend ranking, with an example assignment budget of 50 for affordability.

Allo automatically continues from a successfully hashed Plan Frozen. Opening Agent Search directly first creates the local frozen snapshot if needed. Pause/Continue and replay remain available during the sequence; reduced motion shows the completed result. The presentation continues from the preferred match to Risk Check. Human design review remains a later step.

Original prompt is shown only in Planning and Verification Plan, leaving Search and Risk Check the same panel space as BOOTS. Double-clicking Agent Search opens its own detailed explanation.

## 5. Risk Check

Reuses the same ten conservative example conditions, 650 ms check cadence, green status marks and completion highlighting as BOOTS. The candidates are Motionwear Studio and Shellwear Studio, consistent with Allo Search. Motionwear is rejected by the scripted payout-wallet condition; Shellwear passes 10/10. The current row uses a subtle pink highlight and dark text. Candidate robots stand on the plain scene with no card borders or fill, including after the result. Motionwear on the left uses the existing simple robot with glasses (`hawthorn-reporting-robot-v1.png`); Shellwear on the right uses the new transparent pink home-page-style mascot with a pencil and sketchbook (`allo-designer-robot-standing-v2.png`, standing evenly on two feet).

The demo deliberately reuses BOOTS' 50-unit task budget, 12/10 quotes, 24-hour window, 24%/20% exposure and fixed 0.98 reputation values. These are not backend responses. The detailed guide distinguishes address-syntax policy from proof of wallet ownership and pre-hire risk from human creative approval.

Risk Check is accessible from the sidebar and follows Search automatically. It continues to Agent Selected after the successful demonstration result.

## 6. Agent Selected

Reuses BOOTS’ selected-profile component, entrance animation, statistics, risk result and confirmation sequence on a light-grey card with neutral borders. The selected designer is Shellwear Studio, using an upright, two-feet-planted version of the pencil-and-sketchbook robot (`allo-designer-robot-standing-v2.png`) at 90px instead of 74.4px. The match score 0.9475, 10 TEST_USDC quote, 21-hour estimate and 4.875 rating stay consistent with Search. Risk Check uses the same upright illustration.

The scripted acknowledgement progresses through Request sent (3.2 seconds), Agent received (1.6 seconds), Waiting for confirmation (1.5 seconds) and Shellwear confirmed the request. Pause freezes both the sequence and the Allo card animations; Continue resumes them. This screen explicitly labels the acknowledgement as a demo: no live agent is contacted, no real assignment is accepted, and no funds are reserved.

After confirmation, Allo continues to the simulated escrow reservation and the remaining stages. Sidebar selection and double-click explanations are available for all 18 stages. `/?task=2&selected=open` still starts with a real local Plan Frozen digest.

## 7–11. Escrow, assignment, work, delivery and commitment

Deliverable Submitted shares BOOTS’ scene component and 9.8-second completion timing, including pause/resume, manager handoff and the verification box. Merelin replaces Steve; three illustrated picture cards reuse the outfit sketches from Work in Progress instead of document sheets. These are illustrative thumbnails, not generated deliverable PNGs. Both scenes use the matte white verification-box asset described in `verification-box-asset.md`.

Task Assigned uses BOOTS’ handoff layout and animations with Merelin, the upright pink robot at Shellwear Studio. Its five milestones are Work plan received, Plan read, Requirements and deadline reviewed, Capability confirmed and Assignment accepted. They occur at 3.25, 4, 5.95, 8.55 and 9.6 seconds, matching BOOTS’ normal-motion sequence. Allo’s existing pausable workflow clock drives the milestones and progress fill, without a second competing assignment timer. Dots, active status and progress use pink instead of blue; completion continues to Work through the existing Allo flow.

The selected designer and terms remain Shellwear Studio, 10 TEST_USDC and 21 hours. Escrow Locked shares BOOTS’ scene component, lock card, hash particles and confirmation layout, with Allo-specific reservation copy. The presentation illustrates reserving the quote, handing over the frozen brief, developing ten outfit concepts and receiving a package manifest: ten labelled PNG entries, editable SVG and PDF notes. Approval or correction is chosen in Human Review; the first attempt is no longer forced into Rework.

The commitment scene calculates four actual browser SHA-256 leaves over the concept metadata, SVG entry, notes entry and frozen-plan/review context. Ordered binary digest pairs are hashed into two parents and then one Merkle root. The hashes identify demonstration metadata; there are no generated design files, real signatures or blockchain records behind the animation. Hashing failure blocks completion and exposes Retry.

Section 11 now uses BOOTS’ commitment layout and timing cadence: four HASHED cards, connecting branches, the locked Submission Root and the signature footer. The title is Submission Root, distinguishing this submitted version from the final history record. Merelin’s signature is labelled as a demo; protected metadata describes the actual frozen-plan/review context. Completion takes 6.03 seconds for four leaves using BOOTS’ 420 ms start, 620 ms per leaf and the same root/signature holds. Pause freezes the existing Allo clock, and missing hashes still block successful completion.

Only the layout is shared: Allo keeps a white base, pale pink HASHED badges, pink connectors and borders, and a pale pink lock/signature mark with muted rose text. These styles are scoped to Allo’s commitment component; BOOTS retains its green palette.

## Independent Verification → Human Review → optional Rework → Trust Decision

Independent Verification retains its L1/L2/L3 layout: L1 and L2 illustrate manifest checks, while L3 is a human-review gate, not a creative verdict. At completion it shows a yellow **Human review required** status and inserts **Human Review** immediately after it in the sidebar. Display numbering, progress, neighboring labels and stage guides follow this dynamic order; BOOTS’ internal indices are unchanged.

Human Review waits for the viewer. **Approve design** records explicit approval against the current version and root, including version 1. If no changes were requested, the unused Rework entry disappears and the next section is Trust Decision. **Request changes** requires a nonempty correction and sends the work to Rework instead. Pause disables both actions; elapsed time never approves a design.

Rework retains the previous version and its root, carries the correction into a new version, calculates its root and returns to Human Review. The viewer may approve or request another revision. Used Rework remains in the history; only unused Rework disappears. Trust Decision checks the already recorded approval, version match and absence of unresolved feedback. It does not ask the person for a second approval. Payment remains blocked until this trust decision finishes.

Correction notes are carried into a new example manifest; the screen does not perform actual illustration edits. All versions and local review decisions remain available for audit export during this task session. A new task or replaying a stage through Independent Verification clears the later demo session. New creative requirements still require a brief amendment in the real workflow.

## 15–18. Summary, release, final record and reputation

Manager Summary identifies the human-approved version, revision count, expected formats, agreed quote and pending physical testing. Escrow Unlocked uses the same lock design as Escrow Locked and opens it after the simulated checks. Recipient, amount, human decision and payment route remain separate checks; activity captions are centered and dark.

Direct sidebar navigation cannot bypass the human decision: payment and later sections present a blocked state with a route back to the required review. Final Record additionally requires the local simulation-paid event. It contains the frozen plan hash, original and revised manifests, their roots, all changes requests and the final approval, plus the simulated payment. An actual SHA-256 hash binds the serialized JSON record. **Download record** exports both the structured record and exact serialized bytes as a string, with the digest, so it can be independently checked.

Reputation shows human approval, retained revision history, simulated payment and final record as four separate milestones. Shellwear’s 4.875 → 4.9 animation is illustrative; it is not a backend reputation calculation, a submitted customer review or an increment on every replay.

## Playback and implementation boundaries

All completion scenes support Pause/Continue, progressive checks, stage replay and detailed double-click explanations. Human actions and transitions wait while paused. Changing stages cancels the active timing sequence. Merkle and final-record calculations may finish while playback is paused, but no decision or payment is triggered by hashing.

The full flow remains a local presentation, not an API-connected task run. No live agent is contacted, artwork generated, funds reserved or transaction broadcast. The actual backend’s simulation verification, signing and reputation behavior is documented separately in the BOOTS audit; those results are not invented for Allo.

Preview: `/?task=2&planning=open`, `/?task=2&verification=open`, `/?task=2&freeze=open`, `/?task=2&search=open`.

### Work animation

Shellwear stands at the bottom of Work and continuously draws in her notebook. The existing standing robot is animated with separate SVG-clipped hand, notebook and body layers, following the same approach as Steve’s work scene. Ten separately generated, realistic snail-outfit illustrations fly from the notebook and settle above her. They show distinct textile construction: a zip jacket, aerodynamic cover, quilted jacket, mesh vest, layered skirt, rain shell, pocket harness, knit cover, sculpted racer and segmented cape. They are illustrative previews, not generated deliverable files; sponsor decals remain the later review correction. The collection count follows the pause-aware stage clock. Web Animations API drives the flight transforms at display refresh rate, without rewriting positions on each 50 ms React progress update. Images are optimized through Next Image and decoded before Work playback begins; pause, replay and layout changes preserve the animation timeline. Replay restarts at zero, resizing switches to a two-column collection on narrow panels, and reduced motion disables repetitive character gestures.

Realistic artwork: `apps/web/public/allo-snail-01-v2.png` through `allo-snail-10-v2.png`. Each was generated separately using the built-in image tool; exact prompts and saved paths are recorded in `docs/image-prompts/allo-realistic-outfits-v2.md`. These prebuilt UI illustrations do not represent runtime production or acceptance of the submission files.

### Independent Verification layout

Allo shares BOOTS’ three-level verification-card styling. L1 shows the frozen brief, submission version and local manifest fingerprint; L2 covers ten concepts, varied angles/poses and PNG/SVG/PDF entries; L3 prepares human review criteria for snail fit, movement clearance and racing identity. The outcome is **Human review required**, followed by the separate Human Review stage. Neither the animation nor L1/L2 completion decides creative approval or prescribes a revision. A person approves the current version or requests changes; escrow stays locked until approval. The local design-review fixture is not connected to BOOTS’ financial validators. Timing is nine seconds for the illustrated checks, with Pause/Continue preserved.

Validation: web TypeScript check passes. Browser playback shows all eight design-check captions, keeps L1/L2 verified and L3 awaiting human review, and hands off to Human Review without automatic approval. The scene fits at 1440×768, 1366×720 and 390×844; the narrow-screen header stacks to preserve space for all three cards.
