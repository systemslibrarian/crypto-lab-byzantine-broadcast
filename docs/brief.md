# Build brief — crypto-lab-byzantine-broadcast

Written 23 November 2026; revised the same day after an external review (corrections are built into the text). Paste this whole file to the coding agent, or save it as `brief.md` in the new
repo. It is self-contained apart from `_MASTER-TEMPLATE.md`, which must be in the repo root (or
readable at `audits/_MASTER-TEMPLATE.md` in the crypto-lab catalog repo).

> **STATUS: READY — build after the PRE-FLIGHT checks and the items marked "confirm".**

**Where this lab came from.** The owner's Master Catalog (Google Sheet "00 - Master Catalog - All
Crypto Papers") was matched against all 264 Crypto Lab labs on 23 November 2026. 107 papers in the
owner's library matched no existing lab well and were grouped automatically under
"Proposed: Byzantine Broadcast" (see the catalog's **Proposed New Labs** tab and the packet file
"CL packets - Proposed new labs"). That grouping is loose. Build from the canonical sources below,
not from the whole group.

**Using the owner's papers.** The sources below are in the Master Catalog with Paper IDs, DOIs and
Google Drive links; your session has Drive access — read them there to fill gaps and to confirm
every fact this brief tells you to confirm. Some copies are paywalled or institution-licensed:
use what you learn from them, cite them by title and DOI, quote at most a sentence where exact
wording matters, and never copy text, figures, tables or the PDFs themselves into the repo or the
README. Figures and tables from the papers may be recreated from the underlying concepts and the
lab's own computed data, in the lab's own design. Do not trace or replicate a paper's figure
layout, labels, or styling. Sources marked "not in the library" must be obtained from the
publisher; if you cannot reach one, say so in your report and do not reconstruct its content from
memory.

---

## KICKOFF (read this first)

Build a new Crypto Lab browser demo (Vite + TypeScript, static site, no backend) in the
repository **`crypto-lab-byzantine-broadcast`**.

Read `_MASTER-TEMPLATE.md` in full and treat it as the BINDING spec for build, teaching, look,
accessibility, README and deploy. If `audits/kickoff.md` has been given to you, it governs how you
work inside this repo. This brief supplies only the demo-specific facts and the acceptance checks.
Where the template and this brief disagree on build/teach/look/a11y, the template wins. Where this
brief states cryptographic facts, check them against the cited primary source and by computation;
if you find one wrong, do not silently deviate: write "Brief said X; that is wrong because Y
(source or computation)" in your report and build the correct thing.

Build to every standard in the template, in its order: §1 Build, §3 Look, §2 Teach,
§4 Accessibility (including §4.1a setup rules, §4.1b claims suite, §4.1c mutation discipline run
from a script, §4.1d negative claim, §4.1e zero-test guard), §5 README, §6 Deploy with §6.1 and §6.2.

Hard rules (from the template; repeated because they are the ones that get broken): real
computation only, never a canned or simulated verdict; honest scoping in the page and the README;
do NOT weaken a gate to get a green run; if something cannot pass honestly, leave it failing and
say so. Do not touch the shared catalog files. Copy the top bar from an existing lab. Copy the
accessibility gate and `claims.spec.ts` shape from `crypto-lab-schnorr-forge` and rewrite every
lab-specific passage. Tests are written from the expected outcomes in this brief and the cited
sources, never from your own implementation's output; a mutation must break the mechanism behind a
verdict, not the flag that displays it.

When done, report: one-line summary with the test count; the mutation ledger (each mutation,
killed or not); every "confirm" item below with what the source actually says; confirmation that
grouping / auto-merge / PR gate / workflow_dispatch are all present; and the card metadata listed
at the end of this brief.

---

## BATCH-WIDE REQUIREMENTS (apply to every lab in this batch)

1. **Claim-to-evidence table** in the README and in a `claims.md`: claim | execution mode (computed / simulated model / text only) | evidence (test name) | source (section/page) | interpretation limit.
2. **Split the tests:** deterministic correctness; source KATs; property tests; statistical demonstrations. Only the first three gate CI. Statistical results are displayed with N and a 95% confidence interval and never used as flaky pass/fail cut-offs.
3. **Randomness:** the UI uses `crypto.getRandomValues`; tests inject a deterministic seeded RNG through an interface. Test seeding must never leak into the shipped default (a test asserts the default RNG is the cryptographic one).
4. **Exact encodings:** state the byte encoding of every hash/HMAC input, transcript, group element, integer and domain-separation label, in the code comments and the README.
5. **Independent oracle:** every "brief author's computation" is reproduced by a concrete independent route — a published vector, a second algorithm, an algebraic invariant, or a separately written reference in the test — and is never the only oracle.
6. **Boundaries:** subgroup/on-curve checks, canonical encodings, strict parsing and domain-separated transcript hashes wherever group elements, signatures or ciphertexts cross a module boundary.
7. **Threat-model line on every attack exhibit:** attacker inputs, oracle access, trusted components, success event, and what the exhibit does not establish.
8. **Units:** report trials, queries, samples and operations as separate, named quantities.
9. **No stochastic ordering assertions** ("A must be lower than B") unless a theorem guarantees them; use fixed fixtures or estimates with uncertainty.
10. **Wording:** never "secure" from a browser trial. Use "passed this check", "observed in this experiment", or "no distinguisher found within this budget". A timeout is "not completed within the budget".
11. **Figures:** may be recreated from the papers' concepts and the lab's own computed data, in the lab's own design; never trace a paper's layout, labels or styling.

---

## NEW DEMO BRIEF

- Repo name:         crypto-lab-byzantine-broadcast
- Short name (H1):   Byzantine Broadcast
- Subtitle:          Oral messages · signed messages SM(m) · Bracha reliable broadcast
- One-liner:         Browser-based Byzantine agreement — Lamport–Shostak–Pease oral-message agreement failing at three generals with one traitor, their signed-message algorithm succeeding with any number of traitors, and Bracha's asynchronous reliable broadcast side by side, with real Ed25519 signatures and every message in every round shown
- Concept to teach:  Without signatures, three parties cannot reach agreement if one lies. Signatures change the arithmetic: a lie must be signed, so it can be passed on as evidence — and agreement becomes possible with any number of traitors, at the cost of more rounds of relaying.
- Primitives/spec:   L. Lamport, R. Shostak, M. Pease, "The Byzantine Generals Problem", ACM TOPLAS 1982 (in the intake folder) — §2 impossibility, §3 OM(m), §4 SM(m). G. Bracha, "Asynchronous Byzantine Agreement Protocols", Inf. Comput. 1987 (in the intake folder). D. Dolev, H. R. Strong, "Authenticated Algorithms for Byzantine Agreement", SIAM J. Comput. 1983 (in the intake folder). Library: Cachin–Kursawe–Shoup (EP2000-0034), Lindell–Lysyanskaya–Rabin composition (EP2004-0181).
- Accent (--accent): #f88199   (assigned centrally for this batch of 25 to differ from every accent recorded in the crypto-lab corpus on 23 November 2026; confirm against the live catalog and neighbouring cards)
- Favicon emoji:     📣
- In scope:          see SCOPE below
- Non-goals:         see SCOPE below

GitHub "About" line: use the one-liner above.

---

## PRE-FLIGHT (verify, do not assume)

1. Confirm the repository name is free under `systemslibrarian` and no catalog card is titled
   "Byzantine Broadcast".
2. In the catalog repo, search `CATALOG.md`, `corpus/labs.jsonl` and the lab READMEs for
   `Byzantine`, `Dolev-Strong`, `reliable broadcast`, `agreement`. If an existing lab already teaches this lab's core
   mechanism, STOP and report which lab and which panel — do not build a duplicate.
3. Labs the brief author expects to be neighbours (link the ones that exist under Related Demos,
   and do not re-teach what they already teach):
   - DKG Gate (`crypto-lab-dkg-gate`)
   - Threshold Decrypt (`crypto-lab-threshold-decrypt`)
   - Pulse Chain (`crypto-lab-pulse-chain`)
   - FROST Threshold (`crypto-lab-frost-threshold`)
   - Consensus Arena (proposed in this same batch; may not exist yet)
4. Playwright port: ask the catalog tool (`node tools/port-sync.js` in the catalog repo). If you
   cannot reach the catalog repo, stop and ask the owner for a port. Never 4173.

---

## SOURCES AND WHAT EACH IS FOR

In the owner's Master Catalog (rows marked "intake (new)" were supplied on 23 November 2026 and sit in the Drive folder "04 - Upload New Papers Here" until catalogued):

| Paper ID | Title | Year | Venue | DOI | Copy |
|---|---|---|---|---|---|
| EP2000-0034 | Random Oracles in Constantinople: Practical Asynchronous Byzantine Agreement using Cryptography | 2000 | Journal of Cryptology | 10.1007/s00145-005-0318-0 | [Drive](https://drive.google.com/file/d/1bf-lev_bVMqoL3QC9McL5-obViyi9DCp/view?usp=drivesdk) |
| EP2004-0181 | On the Composition of Authenticated Byzantine Agreement | 2004 | Proceedings of the thiry-fourth annual ACM symposium on Theory of computing | 10.1145/509907.509982 | [Drive](https://drive.google.com/file/d/1sxOBke8nmmBELSC0zZFlPxFq0NABJXj6/view?usp=drivesdk) |
| CL16442 | Byzantine Agreement Given Partial Broadcast | 2005 | Journal of Cryptology | 10.1007/s00145-005-0308-x | [Drive](https://drive.google.com/file/d/12fmfhM2Wxl_TM20MzLpA-z8v6qggruaO/view) |
| EP2008-0414 | On the Number of Synchronous Rounds Required for Byzantine Agreement | 2008 | — | — | [Drive](https://drive.google.com/file/d/1pCmNN-A712YWOoKgRXg7MZWKN3ijCJ-d/view?usp=drivesdk) |
| intake (new) | Asynchronous Byzantine Agreement Protocols (Bracha) | 1987 | Information and Computation 75(2) | 10.1016/0890-5401(87)90054-X | [Drive](https://drive.google.com/file/d/1-5fyRoi0MeOYfNM9paW8I-s1EYLa95Mv/view?usp=drivesdk) |
| intake (new) | The Byzantine Generals Problem (Lamport, Shostak, Pease) | 1982 | ACM TOPLAS 4(3), 382–401 | 10.1145/357172.357176 | [Drive](https://drive.google.com/file/d/1iZJzmu5XyqByAQMbw5aGRclPF5NVIXyx/view?usp=drivesdk) |
| intake (new) | Authenticated Algorithms for Byzantine Agreement (Dolev, Strong) | 1983 | SIAM J. Comput. 12(4) | 10.1137/0212045 | [Drive](https://drive.google.com/file/d/15vkRYN_pIG2v5wLCXeLyIaiXTD6yfnLx/view?usp=drivesdk) |

Not in the library (obtain from the publisher; cite by title, authors, venue, year):
- none named

---

## FACTS (write tests from these, not from your code)

1. **Oral messages (LSP §2–3):** with oral messages, agreement is impossible when n ≤ 3m (m traitors); the three-generals panel shows the paper's indistinguishability argument (the loyal lieutenant's view is the same whether the commander or the other lieutenant is the traitor); one schedule with different outputs is not by itself the theorem. OM(m) solves it for n > 3m — transcribe it from §3 if the panel runs it.
2. **Signed messages (LSP §4, Algorithm SM(m)):** under the paper's assumption that a loyal general's signature cannot be forged and any alteration is detectable, SM(m) reaches agreement for any number of traitors. Transcribe exactly from §4: the commander's signed order, how lieutenants add their signature and relay, the set V of orders received, the rule for when relaying stops, and the choice function applied to V. Pin the number of rounds from the paper. The page uses real Ed25519 over a domain-separated encoding of (round, value, signer chain).
3. **Dolev–Strong (1983, in the intake folder)** gives the later, more efficient authenticated protocol. Optional extra exhibit after SM(m): transcribe its acceptance rule and round count from the paper (section refs) and show the message count beside SM(m)'s on the same scenario. Build SM(m) first; add this only if time allows.
4. **Bracha:** SEND, ECHO, READY phases; pin the thresholds for the chosen variant from the paper. Test validity (honest sender's value delivered), agreement/consistency, and totality (if one honest party delivers, all eventually do) under eventual delivery.

---

## SCOPE

In scope, as exhibits in this order:

1. **The generals.** Plain intro.
2. **Three generals, one traitor:** the indistinguishability argument; oral-message agreement fails.
3. **SM(m):** signatures as evidence; a traitorous commander sends different signed orders; loyal lieutenants end with the same set V and the same choice.
4. **Why enough rounds matter:** cut the relaying short and show the split (constructed schedule).
5. **Bracha:** async delivery with adversarial scheduling.

Non-goals (say so on the page and in the README): randomized async agreement (CKS named), real networks.

---

## SECURITY / CORRECTNESS INVARIANTS

1. Signatures are real Ed25519 (WebCrypto where supported, else a named vetted library).
2. Each party is a separate state machine; the adversary controls only faulty parties and scheduling.
3. Outcomes checked: agreement and validity asserted from party outputs.

If an invariant conflicts with a feature, the invariant wins.

---

## ARCHITECTURE

`net/sim.ts`, `sig/ed25519.ts`, `proto/oral.ts`, `proto/sm.ts`, `proto/bracha.ts`, `adv/*.ts`. Pure modules with no DOM under `src/`, UI under `src/ui/`, long runs in a cancellable
worker with a time budget ("not finished within the budget" is never reported as a result).

---

## UI AND VISUAL SEMANTICS

Follow §3. Round-by-round message table; party outputs with agreement verdict. State is never carried by colour alone (icon + text + colour); layout stacks
below 640px; plain-language "what is this / why it matters" intro before any number or hex.

---

## EDGE CASES (each fails closed and teaches via its message)

- m ≥ n − 1 traitors requested: refused (nothing left to agree).
- Invalid or duplicated signature in a chain: message dropped, counted, shown.
- Commander silent: lieutenants output the paper's default order (RETREAT in LSP), explained.
- Bracha sender silent: no correct process accepts — reported as no delivery, not as agreement reached (review B1, 2026-12-31).
- Bracha run cut off by its delivery budget: inconclusive, not a result (review B1).
- A sender, faulty or traitor id that is not a distinct whole number in 0..n − 1: refused (review B3).

---

## EXTENSION SEAMS (shape now, do not build)

Async agreement via common coin. Mark each with `// [extension] point` and name it on the page as "not built here".

---

## ACCEPTANCE CHECKS — expected outcomes, derived independently of any implementation

Values marked "brief author's computation" were computed in Python from the definitions stated
here; reproduce them with your own code. Any value labelled "confirm" must be checked against the
named source before it becomes a test.

**A. Oral 3-generals:** the constructed executions from LSP §2 give the loyal lieutenant identical views (asserted byte-for-byte) while the correct outputs differ.
**B. SM(m):** for n = 7 and m from 0 to 5, a curated set of traitor strategies (equivocating commander, silent commander, traitors relaying selectively, traitors forwarding only one of two orders — listed in the test) plus seeded fuzzing: all loyal lieutenants end with equal V and equal choice; with a loyal commander they obey its order.
**C. Cut-short relaying:** with one round fewer than the pinned bound, the test's constructed schedule causes disagreement.
**D. Bracha:** n = 4, f = 1: constructed worst-case schedules plus exhaustive exploration of message orderings if feasible, else seeded fuzzing labelled as fuzzing; validity, agreement and totality each asserted.
**D2. Bracha outcomes and ids (added after the outside review of 2026-12-31; docs/review-2026-12-31.md), worked by hand from Fig. 1:** n = 4, t = 1. A silent faulty sender: 0 deliveries, 0 of 3 accept — outcome *no delivery*, reported apart from *delivered* (agreement and totality hold only vacuously). A correct sender with a silent faulty process, FIFO: 28 deliveries, 3 of 3 accept — *delivered*. A faulty sender that sends initial and echo ATTACK to P1 and P2 and one READY to P1: with READY amplification switched off (threshold 5 > n) only P1 accepts — 1 of 3, totality false, *violated*; with Bracha's t + 1 = 2 all three accept. A faulty process that answers each message with another, its messages delivered first, budget 100: 100 deliveries all to itself, nothing accepted, every property undecided — *inconclusive*, never delivered and never broken. Broken mode (amplification 1) with the fake READY first: P0 accepts RETREAT at delivery 25, so a budget of 24 is *inconclusive* and 25 is *violated* (an accept is final). A sender or faulty id outside 0..n − 1, non-integer, or a faulty id named twice is refused before anything runs (an out-of-range sender was otherwise obeyed as a phantom fifth process); OM(m) refuses malformed traitor ids the same way.
**E. Mutations:** (1) accept an order missing one signature in the chain; (2) signature check skipped; (3) a lieutenant relays without adding its own signature; (4) choice function differs between lieutenants; (5) Bracha READY-amplification threshold lowered by one from the pinned value.
**F. Fail-closed named tests:** each EDGE CASE; invariant 2.

---

## NEGATIVE CLAIM (§4.1d)

Claim, scoped to the construction on the page: **"Every loyal general agreed. Agreement does not make the order right: a traitorous commander's order is agreed on just as firmly as a loyal one's, as long as it is consistent."**

Evidence fixture: Exhibit 3 with a traitorous commander that signs and sends one consistent bogus order: agreement green, `AGREED — ON THE TRAITOR'S ORDER`.

The three §4.1d assertions go in `e2e/claims.spec.ts`. Bite tests: delete the negative-claim text
and assertion 3 must fail; break a check inside the fixture and assertion 2 must fail.

---

## README NOTES

Follow §5. "What It Is" names the exact primitives, the security model, what is real vs modelled,
and "not production software — a teaching demo". "When to Use It" includes at least one "do NOT".
"What Can Go Wrong" is the concept line. "Real-World Usage": only what a cited primary source
states, with dates. "Build & Verify": test count, the KATs above, the mutation ledger summary, and
the a11y gate. Credit papers by title, authors and DOI, linking publisher pages, never PDF copies.
Cite LSP, Dolev–Strong and Bracha.

---

## CARD METADATA TO REPORT BACK (for the catalog session; do not edit the catalog yourself)

Title: Byzantine Broadcast. Subtitle as above. Suggested category: PROTOCOLS (or MPC & THRESHOLD). Suggested level:
advanced. Chips: only what the source actually implements. Accent #f88199. After the
lab is live, the catalog session should rerun the Master Catalog lab match so the "Proposed:
Byzantine Broadcast" papers move to this lab.

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
