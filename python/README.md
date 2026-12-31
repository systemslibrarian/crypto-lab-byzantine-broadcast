# Byzantine Broadcast — Python kit

Play the traitors in Byzantine agreement and count how often the loyal generals fail, in plain Python.

```bash
python run_game.py starters/traitors.py --exercise oral-three
python run_game.py solutions/worked.py --exercise signed-short --trials 32
python -m unittest discover -s tests -v
```

Your program defines `def build_input(oracle) -> dict:`. It calls `oracle.setup()`
once, with no arguments, to learn the generals, your traitors, the loyal
lieutenants and the rounds, and returns `{"messages": [...]}` — every message
your traitors send, at most 64. Each message is `{"round", "from", "to",
"value"}`, plus `"chain"` (the signers, commander first) in the signed
exercises. You win when two loyal lieutenants obey different orders, or a loyal
lieutenant disobeys a loyal commander.

As on the page, your program runs in a separate Python process. It receives an
oracle with the method `setup` and nothing else. A second setup, a malformed
message, an exception or more than 4 seconds ends the whole run.

## Exercises

- `oral-three`: three generals, OM(1), a loyal commander ordering ATTACK, one traitor lieutenant.
- `oral-four`: the same with four generals.
- `signed-full`: five generals, SM(2) with real Ed25519, the commander and one lieutenant are traitors.
- `signed-short`: the same, with relaying cut to SM(1).

## Files

- `labkit/game.py` — the game: its own OM(1) and SM, written independently of the page.
- `labkit/ed25519.py` — Ed25519 from RFC 8032 §6 (the RFC's own illustration; not for production).
- `fixtures/rfc8032.json` — the RFC 8032 §7.1 vectors, including the 1023-byte message.
- `fixtures/cases.json` — eight games the page played; the tests replay them here and require
  the same signatures, byte for byte, the same fates and the same decisions.
- `starters/traitors.py` — behaves like loyal generals: never a win.
- `solutions/worked.py` — lie in the oral games; a late signed chain in the signed ones: success 1, 0, 0, 1.
- `solutions/control.py` — tell the truth, or let the commander equivocate early: never a win.
