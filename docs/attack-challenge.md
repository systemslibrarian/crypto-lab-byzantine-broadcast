# Challenge: play the traitors

The Challenge tab and the Python kit run the same game. You control the
traitors in a Byzantine agreement protocol. You write down every message they
send; the honest generals run the real protocol with your messages and decide.
You win when the loyal generals break IC1 (two loyal lieutenants obey
different orders) or IC2 (a loyal lieutenant disobeys a loyal commander).

## Game contract

- **One game.** The page draws its random bytes with one
  `crypto.getRandomValues` call, the kit with one `secrets.token_bytes` call:
  1 byte for an oral game (the traitor lieutenant is 1 + byte mod (n − 1)),
  1 + 32 × 5 bytes for a signed game (the same, then a 32-byte Ed25519 seed
  for each of the five generals).
- **Exercises.** `oral-three` (three generals, OM(1), a loyal commander
  ordering ATTACK, one traitor lieutenant), `oral-four` (the same with four
  generals), `signed-full` (five generals, SM(2), three rounds, the commander
  and one lieutenant are traitors) and `signed-short` (the same, but relaying
  cut to SM(1): two rounds).
- **Setup.** `oracle.setup()`, once, with no arguments, returns `exercise`,
  `n`, `m`, `signed`, `rounds`, `traitors`, `loyal`, `commanderLoyal` and
  `commanderOrder`.
- **Answer.** `{"messages": [...]}`, at most 64. Each message is
  `{"round", "from", "to", "value"}`, plus `"chain"` when signed. Oral
  messages go in round 1 (round 0 is the loyal commander's), at most one per
  receiver; a lieutenant you leave out hears nothing from your traitor and
  counts that as RETREAT. Signed messages go in any round the exercise has,
  with any chain of general ids: the page signs your traitors' positions with
  their own keys and copies a loyal general's signature only from an order a
  traitor received with exactly that prefix; anything else gets 64 zero bytes
  and fails verification.
- **Fail-closed.** A second setup, an answer before setup, a malformed or
  rule-breaking message, an exception or a time-out (4 seconds per game)
  stops the batch, and the batch gives no success rate.

The page and the kit share no code: the kit has its own OM(1), SM and
Ed25519 (RFC 8032 §6). `python/fixtures/cases.json` replays eight of the
page's games and requires the same signatures, byte for byte, and the same
decisions.

## Predictions derived before implementation

- `oral-three`: the loyal lieutenant hears ATTACK from the commander and
  RETREAT from you. majority(ATTACK, RETREAT) has no majority, so it obeys
  RETREAT: IC2 breaks. Success 1 (LSP §2).
- `oral-four`: each loyal lieutenant hears ATTACK from the commander and from
  the other loyal lieutenant, RETREAT only from you: majority ATTACK.
  Success 0 (LSP Theorem 1).
- `signed-full`: a signed ATTACK through the traitors reaches one loyal
  lieutenant in round 1 with one lieutenant signature; SM(2) relays it in
  round 2, so every loyal V is {ATTACK}. Success 0 (LSP Theorem 2).
- `signed-short`: the same order reaches the loyal lieutenant in round 1, the
  last round of SM(1), which does not relay an order already signed by one
  lieutenant. It obeys ATTACK; the others heard nothing and obey RETREAT.
  Success 1.
- **Worked program** (lie in the oral games; a late signed chain in the
  signed games) reaches 1, 0, 0, 1. **Control** (tell the truth; or let the
  commander equivocate in round 0) and the **starter** (behave like loyal
  generals) reach 0 everywhere.

The unit suite plays all three programs through the real protocols; the
Python suite runs them through the separate-process runner.

## Negative controls and interpretation

- A broken rule ends the run and is never counted as a loss.
- A win in `signed-short` is not a flaw in SM(m): it is SM run one round
  short. Exhibit 04 shows the same schedule, and Dolev and Strong prove that
  no algorithm gets by with t rounds against t faults.
- A loss in `signed-full` is not a proof of security: it is one sample of
  your strategy against SM(2). The proof is LSP's Theorem 2, under its
  assumption that a loyal general's signature cannot be forged.
- These results concern these protocols with three to five generals.

## Further reading

- **The problem and both algorithms.** Lamport, Shostak and Pease, “The Byzantine Generals Problem,” ACM TOPLAS, 1982. Sections 2–4 and 6.
- **Interactive consistency, first.** Pease, Shostak and Lamport, “Reaching Agreement in the Presence of Faults,” Journal of the ACM, 1980. [doi:10.1145/322186.322188](https://doi.org/10.1145/322186.322188)
- **The impossibility, made easy.** Fischer, Lynch and Merritt, “Easy Impossibility Proofs for Distributed Consensus Problems,” Distributed Computing, 1986. [doi:10.1007/BF01843568](https://doi.org/10.1007/BF01843568)
- **Signed agreement, and its round bound.** Dolev and Strong, “Authenticated Algorithms for Byzantine Agreement,” SIAM Journal on Computing, 1983. [doi:10.1137/0212045](https://doi.org/10.1137/0212045)
- **The signature.** Josefsson and Liusvaara, “Edwards-Curve Digital Signature Algorithm (EdDSA),” RFC 8032, 2017. [doi:10.17487/RFC8032](https://doi.org/10.17487/RFC8032)
- **Running it twice.** Lindell, Lysyanskaya and Rabin, “On the Composition of Authenticated Byzantine Agreement,” STOC 2002. [doi:10.1145/509907.509982](https://doi.org/10.1145/509907.509982)
- **Broadcast without clocks.** Bracha, “Asynchronous Byzantine Agreement Protocols,” Information and Computation, 1987. [doi:10.1016/0890-5401(87)90054-X](https://doi.org/10.1016/0890-5401(87)90054-X)
- **Why asynchronous agreement needs more.** Fischer, Lynch and Paterson, “Impossibility of Distributed Consensus with One Faulty Process,” Journal of the ACM, 1985. [doi:10.1145/3149.214121](https://doi.org/10.1145/3149.214121)
- **A common coin.** Cachin, Kursawe and Shoup, “Random Oracles in Constantinople,” Journal of Cryptology, 2005. [doi:10.1007/s00145-005-0318-0](https://doi.org/10.1007/s00145-005-0318-0)
- **The games' source.** Lamport, Shostak and Pease, “The Byzantine Generals Problem,” ACM TOPLAS, 1982. [doi:10.1145/357172.357176](https://doi.org/10.1145/357172.357176)
