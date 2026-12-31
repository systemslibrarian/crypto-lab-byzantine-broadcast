# Decisions made while building

Recorded here rather than asked, as the build instructions require. Each names what the
brief left open and what was chosen.

## Pre-flight

- **Duplicate check.** The catalog (`/tmp/hub/CATALOG.md`, 31 December 2026) has no card titled
  "Byzantine Broadcast". `crypto-lab-consensus-arena` counts how many honest nodes two BFT
  quorums share (2Q − n > f) and `crypto-lab-hostile-paths` treats Byzantine *paths* in
  perfectly secure message transmission; neither runs OM(m), SM(m) or Bracha's broadcast, so
  both are linked as related demos rather than treated as duplicates.
- **Accent** `#f88199` (from the brief): no other card in the hub records it. Dark theme:
  `--accent-ink #3a0712` (7.05:1 on the accent), `--accent-text #fbb3c2` (11.1:1 on the page).
  Light variant `#c0365e`: 3.48:1 against the bar `#0b1512`, white text on it 5.34:1.
- **Port** 4770, assigned by the build session (the catalog's `tools/port-sync.js` pins it).

## Facts pinned from the sources (the brief's "confirm" items)

- **LSP §2** — three generals, one traitor: Figure 1 (loyal commander ATTACK, Lieutenant 2 says
  "he said retreat") and Figure 2 (traitorous commander, ATTACK to Lieutenant 1, RETREAT to
  Lieutenant 2) look the same to Lieutenant 1. The exhibit shows that view byte for byte and is
  scoped as an exhaustive check of one message pattern, not the theorem.
- **LSP §3** — OM(m) transcribed; majority is the paper's first choice (the majority value if it
  exists, otherwise RETREAT).
- **LSP §4** — SM(m) transcribed (steps 1, 2A, 2B, 3). "The problem is vacuous if there are
  fewer than m + 2 generals" — so m ≥ n − 1 is refused, as the brief asked. Requirements on
  choice: choice({v}) = v, choice(∅) = RETREAT. The lab's choice is the single order if V holds
  exactly one, otherwise RETREAT — Dolev and Strong's decision function (Theorem 3's F). The
  paper's own example is the median; with two orders the median of {ATTACK, RETREAT} is not
  defined without a tie rule, so Dolev–Strong's rule was used.
- **Rounds** — LSP §6: "in Algorithm SM(m) a processor must wait until time T0 + k(μ + τ) for
  any message having k signatures". In lockstep rounds an order with k lieutenant signatures
  belongs to round k: rounds 0..m, m + 1 in all. An order delivered in another round is dropped
  (`wrong-round`). (A) and (B) of step 2 are implemented as one rule: (A) is (B) with k = 0.
- **Bracha Fig. 1** — the figure writes "(n+t)/2 (echo, v) messages"; the proof of Lemma 1
  reads it as "more than (n + t)/2", and Lemma 4 uses n − t > (n + t)/2. Pinned: echo quorum
  ⌊(n + t)/2⌋ + 1 (3 for n = 4, t = 1), READY amplification t + 1 (2), accept 2t + 1 (3). A
  receiver counts the first message of each kind from each sender ("a correct process sends one
  message of each type"); an initial counts only from the sender.
- **Dolev–Strong** — the optional extra exhibit (message counts beside SM(m)) was not built as a
  separate panel. Instead Exhibit 01 shows OM(m) and SM(m) message counts from real runs, and
  Dolev–Strong is cited for choice(V), the two-value relay bound and the t + 1 lower bound
  (Theorem 2) behind Exhibit 04.

## Choices the brief left open

- **Signature library.** `@noble/curves` Ed25519 (strict RFC 8032 verification, `zip215: false`)
  rather than WebCrypto: WebCrypto Ed25519 is asynchronous and not in every supported browser,
  and SM(m) is run round by round in synchronous code. RFC 8032 §7.1's five vectors, including
  the 1023-byte message, are unit tests; node:crypto re-verifies independently; the Python kit
  re-signs with the RFC's own §6 code and matches byte for byte.
- **Traitors share keys.** A4 allows a traitor's signature to be forged by another traitor. The
  adversary therefore signs every traitor position itself and copies a loyal general's signature
  only from an order a traitor received with exactly that prefix; otherwise 64 zero bytes.
- **No worker.** The brief asks that long runs go to a cancellable worker. No exhibit runs long:
  the slowest (SM(5) among seven generals) finishes well under a second, and the seeded fuzzing
  lives in the unit tests. Nothing is reported as "not finished within the budget" because
  nothing has a budget to exceed; the asynchronous network does carry a delivery budget and
  throws "not finished within the budget" rather than reporting a result.
- **Bracha exhaustive exploration.** Exploring every delivery order for n = 4 is not feasible
  (dozens of messages, factorially many orders). The tests use constructed worst-case schedules
  plus 600 seeded fuzzed runs for n = 4, t = 1 and 200 for n = 7, t = 2, labelled as fuzzing.
- **The Challenge** is kind **Build** (the student constructs the traitors' messages, checked
  against "the loyal generals break IC1 or IC2"), level Advanced, Tier A: its win is an attack
  on agreement whose checker could silently accept a wrong attack. Entry point
  `build_input(oracle)`. In the oral exercises the commander is loyal and orders ATTACK so that
  the best success is exactly 1 or 0 (with the paper's majority, a traitorous commander of three
  cannot split the lieutenants — both retreat — so the oral attack is the lying lieutenant of
  Figure 1).
- **Size budget.** The deferred Challenge chunk is 8.7 KiB gzip (nine annotated papers and four
  exercises); its cap was raised from the reference lab's 8 KiB to 10 KiB with that reason in
  `scripts/size-budget.mjs`. The initial JS (32 KiB, including Ed25519) stays under 35 KiB.
