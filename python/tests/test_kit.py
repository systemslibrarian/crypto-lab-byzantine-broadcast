import io
import json
import re
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import run_game  # noqa: E402
from labkit import ed25519  # noqa: E402
from labkit import game as game_module  # noqa: E402
from labkit.game import (  # noqa: E402
    CLOSED_MESSAGE,
    EXERCISES,
    FIRST_MESSAGE,
    RETURN_MESSAGE,
    SETUP_MESSAGE,
    BbGame,
    GameError,
    game_bytes,
    majority,
    message_rule,
    parse_plan,
    play_oral,
    play_signed,
    setup_of,
    signed_bytes,
)

WORKED = (ROOT / "solutions" / "worked.py").read_text(encoding="utf-8")
CONTROL = (ROOT / "solutions" / "control.py").read_text(encoding="utf-8")
STARTER = (ROOT / "starters" / "traitors.py").read_text(encoding="utf-8")
# The worked program: the oral lie wins with three generals; the late chain wins when relaying is cut short.
EXPECTED = {"oral-three": 1, "oral-four": 0, "signed-full": 0, "signed-short": 1}


def byte(b):
    return lambda n: bytes((b * 37 + i * 11) % 256 for i in range(n))


def wins(exercise, source, games=range(3)):
    with run_game.Runner(source) as runner:
        return sum(runner.play(BbGame(exercise, byte(g)))[0] for g in games)


def play(source, exercise="oral-three", b=0):
    return run_game.play(source, exercise, BbGame(exercise, byte(b)))


def load(source):
    namespace = {"__name__": "program"}
    exec(source, namespace)
    return namespace["build_input"]


class Fixed:
    """An oracle that returns a recorded setup."""

    def __init__(self, setup):
        self._setup = setup

    def setup(self, *_):
        return dict(self._setup)


class KitTests(unittest.TestCase):
    def test_rfc8032_vectors_with_the_rfc_python(self):
        data = json.loads((ROOT / "fixtures" / "rfc8032.json").read_text(encoding="utf-8"))
        self.assertEqual([v["name"] for v in data["vectors"]], ["TEST 1", "TEST 2", "TEST 3", "TEST 1024", "TEST SHA(abc)"])
        for v in data["vectors"]:
            secret, msg = bytes.fromhex(v["secret"]), bytes.fromhex(v["message"])
            self.assertEqual(ed25519.secret_to_public(secret).hex(), v["public"], v["name"])
            self.assertEqual(ed25519.sign(secret, msg).hex(), v["signature"], v["name"])
            self.assertTrue(ed25519.verify(bytes.fromhex(v["public"]), msg, bytes.fromhex(v["signature"])))
        self.assertFalse(ed25519.verify(bytes.fromhex(data["vectors"][2]["public"]), b"\xaf\x83", bytes.fromhex(data["vectors"][2]["signature"])))
        self.assertFalse(ed25519.verify(bytes.fromhex(data["vectors"][2]["public"]), b"\xaf\x82", bytes(63)))

    def test_signed_encoding_by_hand(self):
        s1, s2 = bytes([0xAA]) * 64, bytes([0xBB]) * 64
        self.assertEqual(signed_bytes("RETREAT", [0, 4, 2], [s1, s2]),
                         b"crypto-lab-byzantine-broadcast/SM/v1" + bytes([0, 2, 2, 3, 0, 4, 2]) + s1 + s2)

    def test_shared_browser_python_fixtures(self):
        data = json.loads((ROOT / "fixtures" / "cases.json").read_text(encoding="utf-8"))
        self.assertEqual(len(data["cases"]), 8)
        worked, control = load(WORKED), load(CONTROL)
        signed_messages = 0
        for case in data["cases"]:
            raw = bytes.fromhex(case["bytes"])
            setup, seeds = setup_of(case["exercise"], raw)
            self.assertEqual(setup, case["setup"], case["exercise"])
            for which, program in (("worked", worked), ("control", control)):
                plan = parse_plan(program(Fixed(setup)), setup)
                self.assertEqual(plan, case[which]["plan"], case["exercise"])
                # The page's own game, replayed by this kit's own OM(1), SM and Ed25519: same signatures, fates, decisions.
                out = play_signed(setup, plan, seeds) if setup["signed"] else play_oral(setup, plan)
                for key in ("decisions", "won", "dropped", "records", "publicKeys"):
                    self.assertEqual(out[key], case[which][key], f"{case['exercise']} {which} {key}")
                if out["records"]:
                    signed_messages += len(out["records"])
            self.assertFalse(case["control"]["won"])
        self.assertGreater(signed_messages, 20)
        self.assertEqual([c["worked"]["won"] for c in data["cases"]], [True, True, False, False, False, False, True, True])

    def test_majority_and_oral_by_hand(self):
        self.assertEqual(majority(["ATTACK", "ATTACK", "RETREAT"]), "ATTACK")
        self.assertEqual(majority(["ATTACK", "RETREAT"]), "RETREAT")
        s, _ = setup_of("oral-four", bytes([1]))  # traitor 1 + 1 % 3 = 2
        out = play_oral(s, [{"round": 1, "from": 2, "to": 1, "value": "RETREAT"}, {"round": 1, "from": 2, "to": 3, "value": "RETREAT"}])
        self.assertEqual([d["order"] for d in out["decisions"]], ["ATTACK", None, "ATTACK"])

    def test_worked_program_wins_exactly_as_predicted(self):
        for exercise, expected in EXPECTED.items():
            self.assertEqual(wins(exercise, WORKED), 3 * expected, exercise)
        for exercise in EXERCISES:
            self.assertEqual(wins(exercise, CONTROL, range(2)), 0, exercise)
            self.assertEqual(wins(exercise, STARTER, range(2)), 0, exercise)

    def test_setup_answers_and_sticky_failure(self):
        for bad in (1, [1], "x"):
            game = BbGame("oral-three", byte(1))
            with self.assertRaisesRegex(GameError, re.escape(SETUP_MESSAGE)):
                game.setup(bad)
            with self.assertRaisesRegex(GameError, re.escape(SETUP_MESSAGE)):
                game.setup()
        twice = BbGame("oral-three", byte(1))
        twice.setup()
        with self.assertRaisesRegex(GameError, re.escape(SETUP_MESSAGE)):
            twice.setup([])
        with self.assertRaisesRegex(GameError, re.escape(FIRST_MESSAGE)):
            BbGame("signed-full", byte(1)).finish({"messages": []})
        for answer in (None, 5, [], {}, {"messages": 1}, {"messages": [], "x": 1}, {"messages": [{}] * 65}):
            g = BbGame("signed-full", byte(1))
            g.setup()
            with self.assertRaisesRegex(GameError, re.escape(RETURN_MESSAGE), msg=repr(answer)):
                g.finish(answer)
        rule = message_rule(True, 5, 3)
        # byte(1): first byte 37 -> signed traitor lieutenant 1 + 37 % 4 = 2.
        for m in ({"round": 0, "from": 1, "to": 3, "value": "ATTACK", "chain": [0]},
                  {"round": 3, "from": 0, "to": 3, "value": "ATTACK", "chain": [0]},
                  {"round": 0, "from": 0, "to": 0, "value": "ATTACK", "chain": [0]},
                  {"round": 0, "from": 0, "to": 3, "value": "attack", "chain": [0]},
                  {"round": 0, "from": 0, "to": 3, "value": "ATTACK", "chain": [0, 9]},
                  {"round": 0, "from": 0, "to": 3, "value": "ATTACK"},
                  {"round": 0, "from": True, "to": 3, "value": "ATTACK", "chain": [0]},
                  {"round": 0.5, "from": 0, "to": 3, "value": "ATTACK", "chain": [0]}):
            g = BbGame("signed-full", byte(1))
            g.setup()
            with self.assertRaisesRegex(GameError, re.escape(rule), msg=repr(m)):
                g.finish({"messages": [m]})
        done = BbGame("oral-three", byte(1))
        done.setup()
        done.finish({"messages": []})
        with self.assertRaisesRegex(GameError, CLOSED_MESSAGE):
            done.setup()
        with self.assertRaisesRegex(GameError, "Unknown construction"):
            BbGame("om3", byte(1))

    def test_unreceived_loyal_signature_is_dropped(self):
        s, seeds = setup_of("signed-short", byte(1)(game_bytes("signed-short")))  # traitors [0, 2]
        out = play_signed(s, [{"round": 1, "from": 2, "to": 3, "value": "ATTACK", "chain": [0, 1]}], seeds)
        self.assertEqual(out["dropped"], 1)
        self.assertFalse(out["won"])

    def test_secrets_come_from_the_secrets_module(self):
        with mock.patch.object(game_module.secrets, "token_bytes", wraps=game_module.secrets.token_bytes) as source:
            BbGame("signed-full")
        source.assert_called_once_with(161)

    def test_oracle_offers_setup_and_nothing_else(self):
        probe = (
            "def build_input(oracle):\n"
            "    assert dir(oracle) == ['setup'], dir(oracle)\n"
            "    assert repr(oracle) == '<oracle: setup>', repr(oracle)\n"
            "    for name in ('_setup', '_seeds', 'finish', '_closed', 'game', '__dict__'):\n"
            "        try:\n"
            "            getattr(oracle, name)\n"
            "        except AttributeError:\n"
            "            pass\n"
            "        else:\n"
            "            raise RuntimeError('the oracle has ' + name)\n"
            "    oracle.setup()\n"
            "    return {'messages': []}\n"
        )
        self.assertFalse(play(probe, "oral-four")[0])

    def test_the_game_is_not_in_the_program_process(self):
        search = (
            "import gc, sys\n"
            "def is_game(value):\n"
            "    if type(value).__name__ == 'BbGame':\n"
            "        return True\n"
            "    # The game's secrets: _seeds is a list of 32-byte strings. (Python 3.14 keeps a dict of\n"
            "    # interned names, '_seeds' -> '_seeds', which a test on the keys alone mistakes for the game.)\n"
            "    v = value.get('_seeds') if type(value) is dict else None\n"
            "    return type(v) is list and len(v) > 0 and all(type(x) is bytes and len(x) == 32 for x in v)\n"
            "def build_input(oracle):\n"
            "    if any(is_game(value) for value in gc.get_objects()):\n"
            "        raise RuntimeError('found the game with gc')\n"
            "    frame = sys._getframe()\n"
            "    while frame is not None:\n"
            "        if any(is_game(value) for value in frame.f_locals.values()):\n"
            "            raise RuntimeError('found the game on the call stack')\n"
            "        frame = frame.f_back\n"
            "    oracle.setup()\n"
            "    return {'messages': []}\n"
        )
        self.assertFalse(play(search, "signed-full")[0])
        namespace = {"__name__": "search"}
        exec(search, namespace)
        game = BbGame("signed-full", byte(1))
        with self.assertRaisesRegex(RuntimeError, "found the game"):
            namespace["build_input"](game)
        self.assertIsNotNone(game)

    def test_reading_or_changing_the_game_is_an_error_not_a_win(self):
        for source, message in (
            ("def build_input(oracle):\n    return oracle.seeds\n", "The oracle has no method 'seeds'. This game offers: setup."),
            ("def build_input(oracle):\n    oracle._used = False\n    return {}\n", "The oracle is read-only."),
            ("def build_input(oracle):\n    return oracle.finish({})\n", "The oracle has no method 'finish'. This game offers: setup."),
        ):
            with self.assertRaisesRegex(run_game.GameStopped, re.escape(message), msg=source):
                play(source)

    def test_caught_misuse_still_ends_the_game(self):
        caught = "def build_input(oracle):\n{before}    try:\n        {call}\n    except Exception:\n        pass\n    return {{'messages': []}}\n"
        for before, call in (("", "oracle.setup(1)"), ("    oracle.setup()\n", "oracle.setup()")):
            source = caught.format(before=before, call=call)
            game = BbGame("oral-four", byte(1))
            with self.assertRaisesRegex(GameError, re.escape(SETUP_MESSAGE), msg=source):
                run_game.play(source, "oral-four", game)
            with self.assertRaises(GameError):
                game.finish({"messages": []})

    def test_answers_travel_as_on_the_page(self):
        for answer, message in (("{'x': 1}", RETURN_MESSAGE), ("[1]", RETURN_MESSAGE), ("{'messages': [], 'y': 2}", RETURN_MESSAGE),
                                ("{'messages': [{'round': 1}]}", message_rule(False, 3, 2)), ("None", "without returning anything")):
            with self.assertRaisesRegex(GameError, re.escape(message), msg=answer):
                play(f"def build_input(oracle):\n    oracle.setup()\n    return {answer}\n")

    def test_async_programs_must_await(self):
        awaited = ("async def build_input(oracle):\n    g = await oracle.setup()\n    me = g['traitors'][0]\n"
                   "    return {'messages': [{'round': 1, 'from': me, 'to': v, 'value': 'RETREAT'} for v in g['loyal']]}\n")
        forgotten = "async def build_input(oracle):\n    oracle.setup()\n    return {'messages': []}\n"
        self.assertTrue(play(awaited)[0])
        with self.assertRaisesRegex(GameError, "Await every oracle.setup call"):
            play(forgotten)

    def test_exit_is_an_error(self):
        with self.assertRaisesRegex(GameError, "exit"):
            play("def build_input(oracle):\n    raise SystemExit(0)\n")
        with self.assertRaisesRegex(GameError, "ended its Python process"):
            play("import os\ndef build_input(oracle):\n    os._exit(0)\n")

    def test_a_game_has_a_time_limit(self):
        self.assertEqual(run_game.TIME_LIMIT, 4.0)
        with self.assertRaisesRegex(GameError, "took longer than 0.5 seconds"):
            run_game.play("import time\ndef build_input(oracle):\n    time.sleep(3)\n    return {}\n", "oral-three", BbGame("oral-three", byte(1)), time_limit=0.5)

    def test_run_game_command(self):
        def command(*arguments):
            return subprocess.run([sys.executable, "run_game.py", *arguments], cwd=ROOT, capture_output=True, text=True, timeout=180)

        done = command("solutions/worked.py", "--exercise", "signed-short", "--trials", "3")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("signed-short: the loyal generals failed in 3/3 games", done.stdout)
        with tempfile.TemporaryDirectory() as folder:
            cheat = Path(folder) / "cheat.py"
            cheat.write_text("def build_input(oracle) -> dict:\n    return oracle.seeds\n", encoding="utf-8")
            refused = command(str(cheat), "--exercise", "signed-full", "--trials", "5")
        self.assertEqual(refused.returncode, 1)
        self.assertIn("game 1: error: The oracle has no method 'seeds'", refused.stdout)
        self.assertIn("gives no success rate", refused.stdout)
        out = io.StringIO()
        with redirect_stdout(out):
            self.assertEqual(run_game.main([str(ROOT / "starters" / "traitors.py"), "--trials", "3"]), 0)
        self.assertEqual(len([line for line in out.getvalue().splitlines() if line.startswith("game ")]), 3)


if __name__ == "__main__":
    unittest.main()
