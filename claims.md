# Claims and their evidence — Byzantine Broadcast

Every claim the page makes, how it is produced, the test that pins it, the source, and how far it can be read.

| Claim | Execution mode | Evidence (test name) | Source | Interpretation limit |
|---|---|---|---|---|
| Ed25519 matches RFC 8032 §7.1 (five vectors, one of 1023 bytes); every SM signature also verifies under node:crypto | computed | unit `the five RFC 8032 Ed25519 vectors…`, `every signature the lab makes … also verifies under node:crypto`; Python `test_rfc8032_vectors_with_the_rfc_python` | RFC 8032 | @noble/curves, not a production review of it |
| Three generals: Lieutenant 1's view is byte-identical in Figures 1 and 2; no rule of 16 survives all 12 one-traitor scenarios | computed (exhaustive over the pattern) | unit `all 16 decision rules × all 12…`; claims `three generals: Lieutenant 1’s view is byte-identical…` | LSP §2; Pease, Shostak and Lamport 1980 | One message pattern, not every algorithm — the theorem is LSP's |
| OM(1) with four generals keeps IC1 and IC2 in all 32 behaviours of one traitor; OM(m) message counts follow LSP's product formula | computed (exhaustive) | unit `four generals, one traitor…`, `message count…`; claims `generals: OM(m) message counts…` | LSP §3, Theorem 1 | n = 4; OM(2) n = 7 only fuzzed |
| SM(m): loyal lieutenants end with the same V and the same choice under the curated strategies for n = 7, m = 1..5, and obey a loyal commander | computed | unit `equivocating commander…`, `selective relaying…`, `a loyal commander with m traitor lieutenants…`; claims `SM(m): every signature re-verified…` | LSP §4, Theorem 2 | Curated strategies plus fuzzing, not a proof |
| SM(m) seeded fuzzing: 72 runs, n = 7, m = 0..5 | statistical demonstration (fuzzing) | unit `n = 7, m = 0..5, random traitor sets…` | LSP Theorem 2 | A sample |
| Tampered orders (changed value, repeated signer, past deadline, unreceived loyal signature, missing last signature) are dropped and counted | computed | unit `FAIL-CLOSED: an altered order…`, `…LAST signature is missing…`, `…cannot make a loyal general’s signature…` | LSP §4 (A4, proper form), §6 | — |
| m ≥ n − 1 is refused; a silent commander gives RETREAT | computed | unit `FAIL-CLOSED: m ≥ n − 1 is refused…`, `FAIL-CLOSED: the commander silent…`; claims SM test | LSP §3, §4 | — |
| SM(m − 1) is split by the late chain; SM(m) is not (m = 1..5) | computed (constructed schedule) | unit `the late chain with relaying cut to SM(m − 1)…`; claims `cut short: the late chain splits SM(m − 1) and not SM(m)…` | LSP §6; Dolev and Strong Theorem 2 | One schedule against one shortened algorithm |
| Bracha: thresholds ⌊(n + t)/2⌋ + 1, t + 1, 2t + 1; validity, agreement, totality in constructed worst cases | computed | unit `echo quorum…`, `validity…`, `agreement…`, `totality…`; claims `Bracha: every delivery replayed…` | Bracha 1987 Fig. 1, Lemmas 1–4 | n = 4, t = 1 on the page |
| Bracha with READY amplification at t: one fake READY breaks validity | computed (deliberately broken mode) | unit `BROKEN mode…`; claims Bracha test | Bracha 1987 Lemma 3 | Marked broken on the page |
| Bracha seeded fuzzing: 600 runs n = 4, 200 runs n = 7 | statistical demonstration (fuzzing) | unit `600 runs…`, `n = 7, t = 2…` | Bracha 1987 | A sample, not exhaustive |
| Challenge: the worked program wins 1, 0, 0, 1; control and starter never win; the kit replays eight page games to the same signatures and decisions | computed | unit `the worked program wins exactly as predicted…`, fixtures; Python `test_shared_browser_python_fixtures`; claims `the worked Python program wins exactly as predicted…` | LSP §2–4 | Three to five generals |
| Negative claim | computed | claims `the negative claim: a traitorous commander’s one consistent order passes every check and is agreed on` | LSP §4 (IC2 is vacuous with a traitorous commander) | See below |

## Negative claim

> Every loyal general agreed. Agreement does not make the order right: a traitorous commander's order is agreed on just as firmly as a loyal one's, as long as it is consistent.

Fixture: Exhibit 03, "Load the fixture" — seven generals, SM(2), traitors C and L6; the commander signs RETREAT (the right order was ATTACK) and sends it to everyone. Every check is enforced and green; the verdict reads **AGREED — ON THE TRAITOR'S ORDER**, and the limitation is shown beside it.
