# Byzantine Broadcast

**Oral messages · signed messages SM(m) · Bracha reliable broadcast**

Browser-based Byzantine agreement — Lamport–Shostak–Pease oral-message agreement failing at three generals with one traitor, their signed-message algorithm succeeding with any number of traitors, and Bracha's asynchronous reliable broadcast side by side, with real Ed25519 signatures and every message in every round shown

## What It Is

A commander sends an order; some generals, perhaps the commander, are traitors who send anything they like. Lamport, Shostak and Pease (1982) ask that every loyal lieutenant obey the same order (IC1), and the commander's order when the commander is loyal (IC2). The generals stand for replicated computers; a traitor for a machine that fails arbitrarily.

- **Oral messages (LSP §2–3).** A traitor can report anything. Three generals cannot cope with one traitor; OM(m) works with more than 3m generals. The lab runs the three-general scenarios, shows the loyal lieutenant's identical view in LSP's Figures 1 and 2 byte for byte, checks all 16 decision rules of that message pattern against all 12 one-traitor scenarios, and runs OM(1) with four generals against all 32 behaviours of one traitor.
- **Signed messages (LSP §4, Algorithm SM(m)).** Every order carries the signature of everyone who passed it on. Each lieutenant keeps the set V of signed orders, relays each new one while it carries fewer than m lieutenant signatures, and obeys choice(V) — the single order in V, otherwise RETREAT (Dolev and Strong's rule). Signatures are **real Ed25519** (RFC 8032, via `@noble/curves`), checked by every loyal lieutenant.
- **Rounds (LSP §6).** SM(m) waits until T0 + k(μ + τ) for a message with k signatures: rounds 0 to m. One round fewer and a constructed schedule splits the loyal generals.
- **Bracha's reliable broadcast (1987, Fig. 1).** No clocks: INITIAL, ECHO, READY; echo quorum ⌊(n + t)/2⌋ + 1, READY amplification t + 1, accept at 2t + 1; n = 4, t = 1 with an adversarial scheduler. Each run ends in one of four outcomes: delivered (every correct process accepted), no delivery (none did — allowed for a faulty sender, and shown apart, because agreement and totality then hold only vacuously), violated, or inconclusive (cut off by the delivery budget).

Security model: each exhibit states its threat model on the page (attacker, access, trusted parts, success event, what it does not establish). Real: Ed25519 signing and verification, every protocol step, every count. Modelled: the generals, the network and the clock — everything runs inside the browser. **Not production software — a teaching demo.**

### Exact encodings

- What general j signs when it adds its name to an order with chain `[0, j1, …, jk]` (j = jk): ASCII `crypto-lab-byzantine-broadcast/SM/v1` (36 bytes), `0x00`, the position k as one byte (= the round it is sent in), the order as one byte (`0x01` ATTACK, `0x02` RETREAT), the chain length k + 1 as one byte, the chain ids one byte each, then every earlier signature (64 bytes each) in chain order.
- Three-general views: lieutenant id, then `0x01`/`0x02` for the order heard from the commander and for the other lieutenant's report.
- Keys: one fresh 32-byte Ed25519 seed per general per run from `crypto.getRandomValues`; tests inject seeded bytes. The page hands every general every public key (trusted key distribution, assumed), and the signed bytes carry no session identifier: fresh keys per run are what stop an order from one run verifying in another.

### Assumptions

- Signatures prove who signed an order; they do not deliver it. The lockstep network delivers (LSP's A1–A3), and a silent commander still leaves every lieutenant with RETREAT.
- Bracha's broadcast assumes authenticated point-to-point channels (the receiver knows the sender) and eventual delivery between correct processes; the page assumes both and builds neither.
- Reliable broadcast is one sender's value reaching everyone or no one; it is not consensus among several proposers. Agreement means the same value, not a right one.

## Exhibits

1. **The generals** — the problem, IC1 and IC2, oral versus signed messages, and for n = 3 to 7 the theorems' bounds beside the messages one honest run of OM(m) and SM(m) really sends.
2. **Three generals, one traitor** — LSP's Figures 1 and 2 and Figure 1's mirror under a chosen decision rule; Lieutenant 1's view byte-identical across two scenarios; all 16 rules against all 12 scenarios; then OM(1) with a fourth general.
3. **Signed messages SM(m)** — n = 3 to 7, m up to n − 2 (m ≥ n − 1 refused), seven traitor strategies, real Ed25519 keys: every message in every round with its chain, signatures and fate; each lieutenant's V and choice; the page's checklist; the negative-claim fixture.
4. **Why enough rounds matter** — the late chain against SM(m) and SM(m − 1) side by side, m = 1 to 5.
5. **Bracha broadcast** — four processes, one faulty: fake READY, an equivocating sender, a starved process, a silent sender (no delivery), a silent receiver; the adversary's schedule, FIFO or random order; and a deliberately broken READY threshold.
6. **Challenge** — `def build_input(oracle) -> dict:` in Python: play the traitors.

## When to Use It

- To see why three generals cannot cope with one liar, and why a fourth can.
- To see what signatures change: a lie must be signed, and a signed lie is evidence.
- To see why SM(m) needs m + 1 rounds, and what a broadcast without clocks can and cannot promise.
- **Do NOT** read agreement as correctness: a traitorous commander's consistent order is agreed on (the negative claim).
- **Do NOT** use this as a consensus implementation: there is no network, no timing, no persistence and no key distribution.

## Live Demo

https://systemslibrarian.github.io/crypto-lab-byzantine-broadcast/

Pick a decision rule and watch a three-general figure fail; run SM(m) with up to five traitors and real signatures; cut relaying one round short and split the army; starve a process in Bracha's broadcast and watch READY amplification rescue it.

## What Can Go Wrong

Without signatures, three parties cannot reach agreement if one lies. Signatures change the arithmetic: a lie must be signed, so it can be passed on as evidence — and agreement becomes possible with any number of traitors, at the cost of more rounds of relaying. Cut those rounds short and a traitor can hand one loyal general an order no one else will ever see.

## Real-World Usage

- Lamport, Shostak and Pease (1982) frame the problem around reliable computer systems: the generals are processors, and §6 discusses implementing the message assumptions with clocks and signatures.
- Dolev and Strong (1983) give authenticated agreement in t + 1 rounds with a polynomial number of messages, and prove t + 1 rounds necessary.
- Bracha's broadcast (1987) is the primitive his asynchronous agreement protocol is built on; Cachin, Kursawe and Shoup (2005) give asynchronous agreement with a cryptographic common coin.

## How to Run Locally

```bash
npm ci
npm run dev          # http://localhost:5173/crypto-lab-byzantine-broadcast/
npm test             # unit tests (Vitest)
npm run test:e2e:all # accessibility gate + claims suite (Playwright, builds first; port 4770)
npm run test:python  # native Python kit and shared fixtures
npm run test:mutations
npm run test:student-mutations
```

## Build & Verify

- **Unit tests (Vitest): 68 tests in 8 files** — RFC 8032 §7.1's five Ed25519 vectors (one with a 1023-byte message) and the SM encoding byte for byte, re-verified with node:crypto; the three-general views byte-identical across Figures 1 and 2 and all 16 rules failing; OM(1) against all 32 behaviours of one traitor among four generals and OM(m) message counts; SM(m) for n = 7, m = 0 to 5 under the curated traitor strategies (acceptance check B), every fail-closed path (m ≥ n − 1, a silent commander, an altered order, a repeated signer, an order past its deadline, a missing last signature, an unreceived loyal signature, an adversary speaking as a loyal general); the late chain splitting SM(m − 1) but not SM(m) (check C); Bracha's thresholds and its constructed worst cases including the deliberately broken mode (check D); Bracha's four outcomes — a silent sender's no delivery, an honest sender's delivery, a partial acceptance under a broken threshold as a violation, budget exhaustion as inconclusive and a wrong accept before the cut-off as a violation — and malformed sender, faulty and traitor ids refused (review of 2026-12-31, B1 and B3); seeded fuzzing, labelled as such (72 SM runs, 200 OM(2) runs, 800 Bracha runs); the Challenge game, its fail-closed paths and its shared fixtures; randomness and the reading list.
- **Native Python kit: 17 tests** on Python 3 and 3.14 — the kit's own OM(1), SM and RFC 8032 §6 Ed25519 reproduce eight of the page's games, signatures byte for byte; the worked program, control and starter; an oracle that offers `setup` and nothing else in a separate process; caught misuse, answers sent as on the page, async programs, the 4-second limit and the `run_game.py` command.
- **Claims suite (Playwright): 22 tests** — seven displayed-claim tests that re-derive the page from the evidence each exhibit publishes (OM(m) counts from LSP's formula; every three-general rule enumerated again; every SM signature re-verified with node:crypto over an encoding built in the test and every V, fate, relay and choice replayed; the cut-short split for m = 1, 2, 3 and 5; every Bracha delivery replayed through a separate implementation, with each run's outcome — delivered, no delivery or broken — re-derived from the replay; the assumptions on the page (review B2); the negative-claim fixture), the reading section, and the Challenge's identity, exact runs, fail-closed paths, lifecycle, sharing and accessibility states.
- **Maintenance controls: 12 tests** on the workflow, pinning and provenance, run before every build; plus 6 runner-pin and 2 publish-request tests.
- **Mutation ledgers: 40 of 40 killed** — 26 in `scripts/mutate.mjs` (the brief's five: a missing signature accepted, the signature check skipped, a relay without the relayer's signature, choice differing between lieutenants, READY amplification lowered; plus the deadline unenforced, a repeated signer allowed, relaying stopped early, the late chain arriving early, a tie taken as a majority, a lying lieutenant silenced, Bracha accepting on 2t, a wrong count shown, both §4.1d bites and an accessibility bite; and, from the review of 2026-12-31, no delivery shown as delivered, a cut-off run treated as finished, totality ignoring a partial acceptance, a wrong accept hidden as inconclusive, the delivery count wrong, a sender, faulty or traitor id out of range or repeated, and the key-distribution sentence dropped) and 14 in `mutations/check-student-challenge.mjs` (both scorers inverted, relaying not cut short, setup twice or with arguments, an answer before setup, sticky failure, a loyal sender, a round too many, duplicate oral messages, too many messages, the traitor not from the random byte, the random source, the oral order). Evidence in `mutations/observed.json` and `docs/evidence/student-challenge-mutations.json`.
- **Accessibility gate: 4 full-drive tests** — axe-core WCAG 2.1 A/AA, arithmetic and non-text contrast, reflow at 380px, scroll-region and focus oracles over every driven state in dark and light.

## Claim-to-evidence table

The full table is in [claims.md](claims.md).

## Negative claim

> Every loyal general agreed. Agreement does not make the order right: a traitorous commander's order is agreed on just as firmly as a loyal one's, as long as it is consistent.

Evidence fixture (exhibit 03, "Load the fixture"): seven generals, SM(2), the commander and Lieutenant 6 are traitors; the commander signs RETREAT — the opposite of the right order — and sends it to everyone. Every signature verifies, every chain is well formed and on time, every relay happens, IC1 holds and IC2 holds vacuously — **AGREED — ON THE TRAITOR'S ORDER**.

## Notes on the brief

The brief is in [docs/brief.md](docs/brief.md); decisions made while building it are in [docs/decisions.md](docs/decisions.md). The DOI checks are in [docs/doi-verification.json](docs/doi-verification.json).

## Performance

Everything runs on the main thread: a run of SM(5) among seven generals signs and verifies a few hundred Ed25519 signatures (verifications are cached per run), well under a second. No exhibit runs long enough to need a worker; the seeded fuzzing lives in the unit tests.

## Non-goals

Randomized asynchronous agreement (Bracha's coin-tossing protocol, Cachin–Kursawe–Shoup's common coin) — named on the page and marked `// [extension] point` in the code, not built here; Dolev–Strong's message-efficient variants; real networks, clocks, key distribution and session identifiers.

## Further Reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **The problem and both algorithms.** Leslie Lamport, Robert Shostak and Marshall Pease, “The Byzantine Generals Problem,” ACM Transactions on Programming Languages and Systems 4(3), 1982, pp. 382–401. [doi:10.1145/357172.357176](https://doi.org/10.1145/357172.357176). The generals: Poses the problem: a commander sends an order and every loyal lieutenant must obey the same order (IC1), and the commander’s order when the commander is loyal (IC2), with oral messages that arrive, name their sender, and whose absence is noticed (A1–A3). Three generals, one traitor: Section 2: with oral messages no solution works for three generals and one traitor, because Lieutenant 1 sees the same thing when Lieutenant 2 lies and when the commander lies; section 3: OM(m), which works with more than 3m generals (Theorem 1). Signed messages SM(m): Section 4, Algorithm SM(m): the commander signs; a lieutenant adds each new order to V, signs it and relays it to everyone not yet on it while fewer than m lieutenants have signed; it obeys choice(V). Theorem 2: this works for any number of traitors. Why enough rounds matter: Section 6: in SM(m) a processor waits until T0 + k(μ + τ) for any message with k signatures — so relaying runs until m lieutenants have signed, m + 1 rounds in all. Challenge: The games are OM(1) with three and with four generals, and SM(2) with and without its last round; the win condition is a broken IC1 or IC2.
- **Interactive consistency, first.** Marshall Pease, Robert Shostak and Leslie Lamport, “Reaching Agreement in the Presence of Faults,” Journal of the ACM 27(2), 1980, pp. 228–234. [doi:10.1145/322186.322188](https://doi.org/10.1145/322186.322188). The generals: The earlier form of the problem, interactive consistency: solvable for, and only for, n ≥ 3m + 1 when faulty processors may lie, and for any n ≥ m when they cannot falsely relay — the gap signatures close. Three generals, one traitor: The rigorous proof, to which the 1982 paper refers, that agreement with lying processors needs more than 3m of them.
- **The impossibility, made easy.** Michael J. Fischer, Nancy A. Lynch and Michael Merritt, “Easy Impossibility Proofs for Distributed Consensus Problems,” Distributed Computing 1(1), 1986, pp. 26–39. [doi:10.1007/BF01843568](https://doi.org/10.1007/BF01843568). Three generals, one traitor: Short proofs that Byzantine agreement — and approximate agreement, the firing squad and clock synchronization — has no solution with fewer than 3m + 1 processes, or with less than 2m + 1 connectivity, when m of them may lie.
- **Signed agreement, and its round bound.** Danny Dolev and H. Raymond Strong, “Authenticated Algorithms for Byzantine Agreement,” SIAM Journal on Computing 12(4), 1983, pp. 656–666. [doi:10.1137/0212045](https://doi.org/10.1137/0212045). Signed messages SM(m): The decision this lab uses for choice(V) — the one order if exactly one was extracted, otherwise a default — and the observation that a processor needs to relay at most two distinct values, so signed agreement costs a polynomial number of messages. Why enough rounds matter: Theorem 2: Byzantine agreement cannot be reached within t or fewer phases against t faults, even with authentication — the general fact behind this one constructed schedule. Challenge: Why the cut-short exercise can be won and the full one cannot: within t or fewer rounds, some faulty behaviour always defeats agreement; t + 1 rounds suffice.
- **The signature.** Simon Josefsson and Ilari Liusvaara, “Edwards-Curve Digital Signature Algorithm (EdDSA),” RFC 8032, January 2017. [doi:10.17487/RFC8032](https://doi.org/10.17487/RFC8032). Signed messages SM(m): Ed25519, the signature on every order here, with the test vectors the lab’s unit tests check, including the 1023-byte message.
- **Running it twice.** Yehuda Lindell, Anna Lysyanskaya and Tal Rabin, “On the Composition of Authenticated Byzantine Agreement,” STOC 2002, pp. 514–523. [doi:10.1145/509907.509982](https://doi.org/10.1145/509907.509982). Signed messages SM(m): What one run does not promise: authenticated Byzantine agreement cannot be run in parallel or concurrently, even twice, when a third or more of the parties are faulty, unless the runs carry unique session identifiers.
- **Broadcast without clocks.** Gabriel Bracha, “Asynchronous Byzantine Agreement Protocols,” Information and Computation 75(2), 1987, pp. 130–143. [doi:10.1016/0890-5401(87)90054-X](https://doi.org/10.1016/0890-5401(87)90054-X). Bracha broadcast: Figure 1, the broadcast primitive: INITIAL, ECHO when one initial or more than (n + t)/2 echoes or t + 1 readies arrive, READY on more than (n + t)/2 echoes or t + 1 readies, accept on 2t + 1 readies; Lemmas 1 to 4 prove it reliable for t < n/3.
- **Why asynchronous agreement needs more.** Michael J. Fischer, Nancy A. Lynch and Michael S. Paterson, “Impossibility of Distributed Consensus with One Faulty Process,” Journal of the ACM 32(2), 1985, pp. 374–382. [doi:10.1145/3149.214121](https://doi.org/10.1145/3149.214121). Bracha broadcast: Why the exhibit stops at broadcast: every deterministic asynchronous consensus protocol can fail to terminate with even one faulty process.
- **A common coin.** Christian Cachin, Klaus Kursawe and Victor Shoup, “Random Oracles in Constantinople: Practical Asynchronous Byzantine Agreement Using Cryptography,” Journal of Cryptology 18(3), 2005, pp. 219–246. [doi:10.1007/s00145-005-0318-0](https://doi.org/10.1007/s00145-005-0318-0). Bracha broadcast: The extension not built here: asynchronous Byzantine agreement that tolerates the maximum number of corrupted parties and runs in constant expected time, using threshold signatures and a cryptographic common coin.

<!-- END GENERATED FURTHER READING -->

## Related Demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [Consensus Arena](https://systemslibrarian.github.io/crypto-lab-consensus-arena/)
- [Hostile Paths](https://systemslibrarian.github.io/crypto-lab-hostile-paths/)
- [DKG Gate](https://systemslibrarian.github.io/crypto-lab-dkg-gate/)
- [Threshold Decrypt](https://systemslibrarian.github.io/crypto-lab-threshold-decrypt/)
- [FROST Threshold](https://systemslibrarian.github.io/crypto-lab-frost-threshold/)
- [Pulse Chain](https://systemslibrarian.github.io/crypto-lab-pulse-chain/)

<!-- END GENERATED RELATED DEMOS -->

## Challenge and Python kit

The final tab uses the shared Challenge component and self-hosted Pyodide. You are the traitors; your Python `build_input(oracle)` calls `oracle.setup()` once and returns `{"messages": [...]}` — every message your traitors send. You win when the loyal generals break IC1 or IC2.

- **Oral messages, three generals (OM(1)):** lie about the commander's order — success 1.
- **Oral messages, four generals (OM(1)):** two loyal voices outvote the lie — success 0.
- **Signed messages, SM(2):** the late chain is still relayed — success 0.
- **Signed messages cut short, SM(1) against two traitors:** the late chain is not relayed — success 1.

Download `byzantine-broadcast-python-kit.zip` from the panel for `oracle.py`, `run_game.py`, the starter, worked solutions, shared fixtures and native tests; the kit has its own OM(1), SM and Ed25519 (RFC 8032 §6) and reproduces the page's signatures byte for byte. The contract and derivations are in [docs/attack-challenge.md](docs/attack-challenge.md).

---

*One of the browser demos in the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
