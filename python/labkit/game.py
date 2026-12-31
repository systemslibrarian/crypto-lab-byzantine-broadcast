"""Native mirror of the Byzantine Broadcast Challenge: play the traitors.

An independent implementation, sharing no code with the page:

- OM(1) with oral messages (Lamport, Shostak and Pease 1982, section 3): the loyal
  commander orders ATTACK; each loyal lieutenant takes the majority of what the
  commander told it and what each other lieutenant says the commander said, RETREAT
  when no value has more than half.
- SM(m) with signed messages (section 4), run in lockstep rounds 0..m: an order with k
  lieutenant signatures is accepted only in round k, only with distinct signers, the
  commander first, and every Ed25519 signature valid (labkit/ed25519.py, RFC 8032
  section 6); a new order is added to V and, while k < m, signed and relayed to every
  lieutenant not yet in the chain. choice(V) is the single order, otherwise RETREAT.

What each signer signs (the page's encoding, src/sig/ed25519.ts):
ASCII "crypto-lab-byzantine-broadcast/SM/v1", 0x00, the signer's position k (= its
round), the value code (1 ATTACK, 2 RETREAT), the chain length, the chain ids, then
every earlier signature (64 bytes each).

The traitors share keys: a traitor position is signed with that traitor's key; a loyal
position is copied only from an order some traitor received with exactly that prefix,
otherwise 64 zero bytes go in. python/fixtures/cases.json replays the page's own games
and requires the same signatures, byte for byte, and the same decisions.
"""

import secrets

from labkit import ed25519

LABEL = b"crypto-lab-byzantine-broadcast/SM/v1"
CODE = {"ATTACK": 1, "RETREAT": 2}
MAX_MESSAGES = 64
ORAL_ORDER = "ATTACK"

EXERCISES = {
    "oral-three": {"signed": False, "n": 3, "m": 1, "relayDepth": 1},
    "oral-four": {"signed": False, "n": 4, "m": 1, "relayDepth": 1},
    "signed-full": {"signed": True, "n": 5, "m": 2, "relayDepth": 2},
    "signed-short": {"signed": True, "n": 5, "m": 2, "relayDepth": 1},
}

# The same refusal texts as the page (src/challenge/bb-game.ts).
SETUP_MESSAGE = "setup takes no arguments and may be called once."
FIRST_MESSAGE = "Call oracle.setup() first: it tells you which generals are traitors."
CLOSED_MESSAGE = "This game is already closed."
RETURN_MESSAGE = f'Return {{"messages": [...]}}: a list of at most {MAX_MESSAGES} messages.'


def message_rule(signed, n, rounds):
    if signed:
        return (f'Each message is {{"round", "from", "to", "value", "chain"}}: round 0 to {rounds - 1}, from a traitor, '
                f'to another lieutenant (1 to {n - 1}), value "ATTACK" or "RETREAT", chain a list of 1 to {n} general ids from 0 to {n - 1}.')
    return (f'Each message is {{"round", "from", "to", "value"}}: round 1 (round 0 is the loyal commander\'s), from your traitor, '
            f'to another lieutenant (1 to {n - 1}), value "ATTACK" or "RETREAT", at most one per receiver.')


class GameError(Exception):
    """A fail-closed game contract violation."""


def game_bytes(exercise):
    ex = EXERCISES[exercise]
    return 1 + (32 * ex["n"] if ex["signed"] else 0)


def setup_of(exercise, data):
    ex = EXERCISES[exercise]
    n = ex["n"]
    t = 1 + data[0] % (n - 1)
    traitors = [0, t] if ex["signed"] else [t]
    seeds = [bytes(data[1 + 32 * g:33 + 32 * g]) for g in range(n)] if ex["signed"] else []
    setup = {
        "exercise": exercise, "n": n, "m": ex["m"], "signed": ex["signed"], "rounds": ex["relayDepth"] + 1,
        "traitors": traitors, "loyal": [i for i in range(1, n) if i not in traitors],
        "commanderLoyal": not ex["signed"], "commanderOrder": None if ex["signed"] else ORAL_ORDER,
    }
    return setup, seeds


def _int(x, lo, hi):
    return type(x) is int and lo <= x <= hi


def parse_plan(raw, s):
    rule = message_rule(s["signed"], s["n"], s["rounds"])
    if type(raw) is not dict or list(raw) != ["messages"] or type(raw["messages"]) is not list or len(raw["messages"]) > MAX_MESSAGES:
        raise GameError(RETURN_MESSAGE)
    keys = {"chain", "from", "round", "to", "value"} if s["signed"] else {"from", "round", "to", "value"}
    out, seen = [], set()
    for m in raw["messages"]:
        if type(m) is not dict or set(m) != keys:
            raise GameError(rule)
        if m["value"] not in CODE or not _int(m["to"], 1, s["n"] - 1) or m["from"] not in s["traitors"] or type(m["from"]) is not int or m["to"] == m["from"]:
            raise GameError(rule)
        if s["signed"]:
            c = m["chain"]
            if not _int(m["round"], 0, s["rounds"] - 1) or type(c) is not list or not 1 <= len(c) <= s["n"] or not all(_int(g, 0, s["n"] - 1) for g in c):
                raise GameError(rule)
            out.append({"round": m["round"], "from": m["from"], "to": m["to"], "value": m["value"], "chain": list(c)})
        else:
            if m["round"] != 1 or type(m["round"]) is not int or (m["from"], m["to"]) in seen:
                raise GameError(rule)
            seen.add((m["from"], m["to"]))
            out.append({"round": 1, "from": m["from"], "to": m["to"], "value": m["value"]})
    return out


def majority(values):
    for v in ("ATTACK", "RETREAT"):
        if 2 * values.count(v) > len(values):
            return v
    return "RETREAT"


def play_oral(s, plan):
    """OM(1): the loyal commander sends ATTACK; each lieutenant relays (OM(0)); each loyal one takes the majority."""
    n = s["n"]
    lts = list(range(1, n))
    heard = {i: ORAL_ORDER for i in lts}  # the commander is loyal
    told = {}
    for j in lts:
        for i in lts:
            if i == j:
                continue
            if j in s["traitors"]:
                said = next((m["value"] for m in plan if m["from"] == j and m["to"] == i), None)
                told[(j, i)] = said if said is not None else "RETREAT"
            else:
                told[(j, i)] = heard[j]
    decisions = []
    for i in lts:
        loyal = i not in s["traitors"]
        decisions.append({"id": i, "loyal": loyal, "order": majority([heard[i] if j == i else told[(j, i)] for j in lts]) if loyal else None})
    loyal = [d["order"] for d in decisions if d["loyal"]]
    won = len(set(loyal)) > 1 or any(v != ORAL_ORDER for v in loyal)
    return {"decisions": decisions, "won": won, "dropped": 0, "records": None, "publicKeys": None}


def signed_bytes(value, chain, prev):
    return LABEL + bytes([0, len(chain) - 1, CODE[value], len(chain), *chain]) + b"".join(prev)


def play_signed(s, plan, seeds):
    n, relay_depth = s["n"], s["rounds"] - 1
    traitors = s["traitors"]
    publics = [ed25519.secret_to_public(seed) for seed in seeds]
    cache = {}

    def valid(signer, msg, sig):
        key = (signer, msg, sig)
        if key not in cache:
            cache[key] = ed25519.verify(publics[signer], msg, sig)
        return cache[key]

    inbox = []  # (value, chain, sigs) delivered to traitors in earlier rounds

    def traitor_sigs(value, chain):
        sigs = []
        for pos, signer in enumerate(chain):
            prefix = chain[:pos + 1]
            if signer in traitors:
                sigs.append(ed25519.sign(seeds[signer], signed_bytes(value, prefix, sigs)))
                continue
            got = next((e for e in inbox if e[0] == value and len(e[1]) > pos and e[1][:pos + 1] == prefix and e[2][:pos] == sigs), None)
            sigs.append(got[2][pos] if got else bytes(64))
        return sigs

    V = {i: set() for i in s["loyal"]}
    queued = []  # loyal messages for the next round
    records = []
    for rnd in range(relay_depth + 1):
        traitor_msgs = [(m["from"], m["to"], m["value"], m["chain"], traitor_sigs(m["value"], m["chain"])) for m in plan if m["round"] == rnd]
        now = [(f, t, v, c, sg, "loyal") for f, t, v, c, sg in queued] + [(f, t, v, c, sg, "traitor") for f, t, v, c, sg in traitor_msgs]
        queued, arrived = [], []
        for frm, to, value, chain, sigs, by in now:
            if to in traitors:
                fate = "at-traitor"
                arrived.append((value, chain, sigs))
            elif chain[0] != 0 or len(sigs) != len(chain):
                fate = "bad-form"
            elif len(set(chain)) != len(chain):
                fate = "repeated-signer"
            elif len(chain) - 1 != rnd:
                fate = "wrong-round"
            elif not all(valid(g, signed_bytes(value, chain[:k + 1], sigs[:k]), sigs[k]) for k, g in enumerate(chain)):
                fate = "bad-signature"
            elif value in V[to]:
                fate = "known"
            else:
                fate = "accepted"
                V[to].add(value)
                if len(chain) - 1 < relay_depth:
                    new_chain = chain + [to]
                    own = ed25519.sign(seeds[to], signed_bytes(value, new_chain, sigs))
                    for r in range(1, n):
                        if r != to and r not in chain:
                            queued.append((to, r, value, new_chain, sigs + [own]))
            records.append({"round": rnd, "from": frm, "to": to, "value": value, "chain": list(chain), "sigs": [x.hex() for x in sigs], "fate": fate, "sentBy": by})
        inbox.extend(arrived)
    decisions = []
    for i in range(1, n):
        if i in V:
            decisions.append({"id": i, "loyal": True, "order": next(iter(V[i])) if len(V[i]) == 1 else "RETREAT"})
        else:
            decisions.append({"id": i, "loyal": False, "order": None})
    loyal = {d["order"] for d in decisions if d["loyal"]}
    dropped = sum(1 for r in records if r["sentBy"] == "traitor" and r["fate"] not in ("accepted", "known", "at-traitor"))
    return {"decisions": decisions, "won": len(loyal) > 1, "dropped": dropped, "records": records, "publicKeys": [k.hex() for k in publics]}


class BbGame:
    """One game with a sticky-failure oracle.

    Your program never receives this object: run_game.py gives it an oracle with the
    method setup and nothing else, as the page does.
    """

    def __init__(self, exercise="oral-three", random_bytes=None):
        if exercise not in EXERCISES:
            raise GameError("Unknown construction.")
        want = game_bytes(exercise)
        data = (random_bytes or secrets.token_bytes)(want)
        if not isinstance(data, (bytes, bytearray)) or len(data) != want:
            raise GameError("Random source returned an invalid byte string.")
        self._setup, self._seeds = setup_of(exercise, bytes(data))
        self._called = False
        self._closed = False
        self._failure = None

    def _fail(self, error):
        if self._failure is None:
            self._failure = error if isinstance(error, GameError) else GameError(str(error))
        raise self._failure

    def _check_open(self):
        if self._failure is not None:
            raise self._failure
        if self._closed:
            raise GameError(CLOSED_MESSAGE)

    def setup(self, argument=None):
        """setup() -> dict: the generals, your traitors, the loyal lieutenants and the rounds."""
        self._check_open()
        if not (argument is None or argument == []) or self._called:
            self._fail(GameError(SETUP_MESSAGE))
        self._called = True
        return dict(self._setup, traitors=list(self._setup["traitors"]), loyal=list(self._setup["loyal"]))

    @property
    def rounds_called(self):
        return int(self._called)

    def finish(self, answer):
        """Score once: True when the loyal generals broke IC1 or IC2."""
        self._check_open()
        if not self._called:
            self._fail(GameError(FIRST_MESSAGE))
        try:
            plan = parse_plan(answer, self._setup)
        except GameError as error:
            self._fail(error)
        self._closed = True
        s = self._setup
        return (play_signed(s, plan, self._seeds) if s["signed"] else play_oral(s, plan))["won"]
