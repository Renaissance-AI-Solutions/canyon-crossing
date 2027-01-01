"""Runner tests. Every reply is canned: no model, no network, no shared folder.

    python3 -m unittest harness.test_contest -v
"""

from decimal import Decimal
from pathlib import Path
import json
import shutil
import tempfile
import unittest
from unittest import mock

from harness import ask, contest as c

PILOT = json.loads((c.ROOT / "examples/pilot.json").read_text())
SEATS = list(c.PLAYERS)
GAME = c.game()


def reply(design, gap=None, prediction="It lands and the pads matter most."):
    lines = ["Prediction: " + prediction]
    if gap is not None:
        lines.append(f"Gap: {gap}")
    return "\n".join(lines + [json.dumps(design)])


def pilot_replies():
    """The ten calibration machines, as five seats would send them."""
    out = {}
    for seat, row in zip(SEATS, PILOT):
        out[seat, "first", 1] = reply(row["first"], prediction=f"{row['first']['name']} crosses 30 m.")
        out[seat, "final", 1] = reply(row["final"], row["gap"])
    return out


class Room:
    """A temporary run folder and a stand-in for the five transports."""

    def __init__(self, test, replies, kind="practice", hand=(), **more):
        self.home = Path(tempfile.mkdtemp(prefix="canyon-test-"))
        test.addCleanup(lambda: __import__("shutil").rmtree(self.home, ignore_errors=True))
        self.replies, self.calls, self.fail = replies, [], set()
        players, ids, labels = c.seats(kind)
        self.run = dict(
            home=self.home, kind=kind, players=players, ids=ids, labels=labels, hand=set(hand), send=True,
            wait=False, yes="Yes, start the canyon run" if kind == "official" else "", budget=c.BUDGET,
            weights=c.WEIGHTS, game=GAME, ask=self.ask,
        )
        self.run.update(more)

    def ask(self, model, prompt, path, by_hand, wait):
        if by_hand:
            return ask.request(model, prompt, path, True)
        key = (path.parts[-3], path.parts[-2], int(path.parts[-1]))
        self.calls.append(key)
        if key in self.fail:
            raise RuntimeError("line dropped")
        return dict(reply=self.replies[key], info=dict(by=[model], via="canned"))

    def prompt(self, seat, stage, k=1):
        return (self.home / seat / stage / f"{k:02d}" / "prompt.txt").read_text()


class Whole(unittest.TestCase):
    def test_ten_canned_machines_give_the_referee_s_own_result_and_a_second_pass_asks_nobody(self):
        room = Room(self, pilot_replies())
        result = c.contest(room.run)
        self.assertEqual(result["winners"], ["Seat3"])
        self.assertEqual(result["table"][0]["best"]["points"], 45.49)
        self.assertEqual(len(room.calls), 10)
        replay = json.loads((room.home / "final/replay.json").read_text())
        expected = [dict(row, id=f"Seat{i}") for i, row in enumerate(PILOT, 1)]
        self.assertEqual(replay["entries"], expected)
        self.assertEqual(c.referee(["contest", "-"], replay)["winners"], ["Seat3"])
        text = (room.home / "Results.md").read_text()
        self.assertIn("**Not a contest result.**", text)
        self.assertIn("| 1 | Practice seat 3 (claude-sonnet-5-6) | Kestrel |", text)
        self.assertIn("50 m · Landed short · $7,950", text)
        for name in c.LABELS.values():
            self.assertNotIn(name, text)
        self.assertNotIn("frames", (room.home / "final/result.json").read_text())
        self.assertIn('"frames"', (room.home / "final/report/Seat3-final.json").read_text())
        again = c.contest(room.run)
        self.assertEqual(len(room.calls), 10)
        self.assertEqual(again["table"][0]["best"], result["table"][0]["best"])

    def test_first_question_is_identical_for_all_and_the_redesign_shows_only_a_seat_s_own_work(self):
        room = Room(self, pilot_replies())
        c.contest(room.run)
        brief = (c.ROOT / "BRIEF.md").read_text().strip()
        first = {room.prompt(s, "first") for s in SEATS}
        self.assertEqual(len(first), 1)
        self.assertTrue(first.pop().startswith(brief))
        later = room.prompt("grok", "final")  # seat 3, Kestrel
        self.assertTrue(later.startswith(brief))
        self.assertIn("## Your first prediction\nKestrel crosses 30 m.", later)
        self.assertIn('"name":"Kestrel"', later)
        self.assertEqual(later.count("| You |"), 1)
        self.assertEqual(later.count("| Another builder |"), 4)
        self.assertTrue(later.rstrip().endswith("{the design as one JSON object}"))
        for row in PILOT:
            if row["first"]["name"] != "Kestrel":
                self.assertNotIn(row["first"]["name"], later)
        for hidden in ("Seat1", "Seat2", "Seat4", "Seat5", "claude", "sonnet", "haiku", *c.LABELS.values()):
            self.assertNotIn(hidden, later)

    def test_official_seats_carry_the_ai_names_into_the_replay(self):
        room = Room(self, pilot_replies(), kind="official")
        result = c.contest(room.run)
        self.assertEqual(result["winners"], ["Grok"])
        text = (room.home / "Results.md").read_text()
        self.assertIn("Winner: Grok 4.7", text)
        self.assertNotIn("Not a contest result", text)
        self.assertEqual(json.loads((room.home / "manifest.json").read_text())["start"]["yes"], "Yes, start the canyon run")
        self.assertNotIn("Grok", room.prompt("opus", "final"))


class Corrections(unittest.TestCase):
    def test_a_bad_form_then_an_over_budget_design_are_corrected_without_a_test(self):
        replies = pilot_replies()
        good = replies["opus", "first", 1]
        replies["opus", "first", 1] = json.dumps(PILOT[0]["first"])
        replies["opus", "first", 2] = reply(dict(PILOT[0]["first"], cells=12, pads=6))
        replies["opus", "first", 3] = reply(dict(PILOT[0]["first"], turbo=1))
        replies["opus", "first", 4] = good
        room = Room(self, replies)
        c.contest(room.run, "first")
        base = room.prompt("opus", "first", 1)
        second = room.prompt("opus", "first", 2)
        self.assertTrue(second.startswith(base + "\n\n" + c.REPAIR))
        self.assertIn("put one line that starts with Prediction: before the design", second)
        self.assertTrue(second.endswith("Your previous reply\n" + replies["opus", "first", 1]))
        self.assertIn("Over budget by $3,270. This design costs $13,270 and the allowance is $10,000.", room.prompt("opus", "first", 3))
        self.assertIn("Unknown design field turbo", room.prompt("opus", "first", 4))
        self.assertNotIn("Over budget", room.prompt("opus", "first", 4))
        self.assertEqual(json.loads((room.home / "opus/first/accepted.json").read_text())["attempt"], 4)
        self.assertEqual(json.loads((room.home / "first/record.json").read_text())["entries"][0]["first"], PILOT[0]["first"])

    def test_a_seat_that_uses_every_correction_stops_the_round_before_anything_is_locked(self):
        replies = pilot_replies()
        for k in range(1, 5):
            replies["qwen", "first", k] = "I would build a bridge."
        room = Room(self, replies)
        with self.assertRaisesRegex(c.Halt, "incomplete field at first\n  qwen: halted, Halt: qwen used all 3 corrections"):
            c.contest(room.run)
        self.assertFalse((room.home / "first/record.json").exists())
        self.assertFalse((room.home / "qwen/first/05").exists())


class Receipts(unittest.TestCase):
    def test_nothing_is_asked_without_send(self):
        room = Room(self, pilot_replies(), send=False)
        with self.assertRaisesRegex(c.Halt, "started without --send"):
            c.contest(room.run)
        self.assertEqual(room.calls, [])
        self.assertTrue((room.home / "opus/first/01/prompt.txt").exists())
        self.assertFalse((room.home / "opus/first/01/sent.json").exists())

    def test_a_call_that_may_have_gone_out_is_never_repeated_silently(self):
        room = Room(self, pilot_replies())
        room.fail.add(("astra", "first", 1))
        with self.assertRaisesRegex(c.Halt, "astra: halted, RuntimeError: line dropped"):
            c.contest(room.run)
        self.assertTrue((room.home / "astra/first/01/transport-error.json").exists())
        room.fail.clear()
        asked = len(room.calls)
        with self.assertRaisesRegex(c.Halt, "astra: halted, Halt: unresolved call"):
            c.contest(room.run)
        self.assertEqual(len(room.calls), asked)
        for name in ("sent.json", "transport-error.json"):
            (room.home / "astra/first/01" / name).unlink()
        self.assertEqual(c.contest(room.run)["winners"], ["Seat3"])

    def test_a_changed_reply_prompt_or_rule_stops_a_resumed_run(self):
        room = Room(self, pilot_replies())
        c.contest(room.run)
        path = room.home / "opus/first/01/response.json"
        saved = path.read_text()
        path.write_text(saved.replace('"angle": 27', '"angle": 28').replace("\\\"angle\\\": 27", "\\\"angle\\\": 28"))
        with self.assertRaisesRegex(c.Halt, "opus: halted, ValueError: changed .*accepted.json"):
            c.contest(room.run)
        path.write_text(saved)
        c.contest(room.run)
        with self.assertRaisesRegex(ValueError, "changed after this run began"):
            c.contest(dict(room.run, weights=(40, 40, 20)))

    def test_an_answer_from_another_model_is_refused(self):
        room = Room(self, pilot_replies())
        room.run["ask"] = lambda model, prompt, path, by_hand, wait: dict(
            reply=reply(PILOT[0]["first"]), info=dict(by=["some-other-model"], via="canned")
        )
        with self.assertRaisesRegex(c.Halt, "unexpected model"):
            c.contest(room.run)


class ByHand(unittest.TestCase):
    def test_the_hand_seat_waits_for_a_saved_reply_while_the_others_are_kept(self):
        replies = pilot_replies()
        room = Room(self, replies, kind="official", hand=("neon",))
        with self.assertRaisesRegex(c.Halt, "neon: waiting for a pasted answer. paste .*neon/first/01/prompt.txt"):
            c.contest(room.run)
        self.assertEqual(len(room.calls), 4)
        self.assertTrue((room.home / "grok/first/accepted.json").exists())
        (room.home / "neon/first/01/reply.md").write_text(replies["neon", "first", 1])
        with self.assertRaisesRegex(c.Halt, "incomplete field at final\n  neon: waiting"):
            c.contest(room.run)
        self.assertEqual(len(room.calls), 8)
        self.assertEqual(json.loads((room.home / "neon/first/01/response.json").read_text())["info"]["via"], "hand")
        (room.home / "neon/final/01/reply.md").write_text(replies["neon", "final", 1])
        self.assertEqual(c.contest(room.run)["winners"], ["Grok"])
        self.assertEqual(json.loads((room.home / "manifest.json").read_text())["hand"], ["neon"])


class Form(unittest.TestCase):
    def read(self, text, stage="first"):
        return c.answer(text, stage, GAME["gaps"], 10000)

    def test_common_ways_a_model_dresses_the_same_answer_are_read(self):
        d = PILOT[2]["final"]
        for text in (
            reply(d, 45),
            "Some working.\n\n**Prediction:** It lands and the pads matter most.\n**Gap:** 45 m\n```json\n" + json.dumps(d, indent=2) + "\n```",
            "prediction: It lands and the pads matter most.\nGAP: 45 metres\n" + json.dumps(d),
            "A set such as {at, duration} is a pulse.\nPrediction: It lands and the pads matter most.\nGap: 45\n" + json.dumps(d),
        ):
            got = self.read(text, "final")
            self.assertEqual((got["design"], got["gap"], got["cost"]), (d, 45, 6770))
            self.assertEqual(got["prediction"], "It lands and the pads matter most.")
        self.assertEqual(self.read(reply(d))["gap"], 30)

    def test_each_refusal_names_the_one_thing_to_fix(self):
        d = PILOT[2]["final"]
        body = json.dumps(d)
        cases = {
            "end the reply with the design": "Prediction: x\n" + body + "\nGood luck to the others.",
            "end the reply with the design as": "Prediction: x\n" + body.replace('"pads": 4', '"pads": 4, "pads": 5'),
            "end the reply with the design as one": "Prediction: x\n" + body.replace("57", "NaN"),
            "exactly one line that starts with Prediction:": "Prediction: a\nPrediction: b\n" + body,
            "put one line such as Gap: 40": "Prediction: x\n" + body,
            "the gap must be one of 15, 20": "Prediction: x\nGap: 42\n" + body,
            "Brake kit must be a whole number from 0 to 4": "Prediction: x\nGap: 45\n" + body.replace('"brakes": 3', '"brakes": 9'),
            "Use a name with": "Prediction: x\nGap: 45\n" + body.replace("Kestrel", "Kestrel!"),
            "longer than 10,000": "Prediction: x\nGap: 45\n" + " " * 10000 + body,
            "at most 400 characters": "Prediction: " + "x" * 401 + "\nGap: 45\n" + body,
        }
        for message, text in cases.items():
            with self.assertRaisesRegex(ValueError, message, msg=text[:60]):
                self.read(text, "final")


class Gates(unittest.TestCase):
    def test_an_official_run_needs_the_host_s_words_and_practice_never_seats_a_contestant(self):
        room = Room(self, pilot_replies(), kind="official", yes="")
        with self.assertRaisesRegex(ValueError, "starts only with --yes"):
            c.contest(room.run)
        self.assertEqual(room.calls, [])
        players, ids, labels = c.seats("practice")
        self.assertTrue(set(players.values()) <= set(ask.STAND_INS))
        self.assertFalse(set(players.values()) & set(c.PLAYERS.values()))
        self.assertFalse(set(ids.values()) & set(c.IDS.values()))

    def test_qwen_is_paid_only_from_a_purse_approved_for_this_contest(self):
        home = Path(tempfile.mkdtemp(prefix="canyon-test-"))
        self.addCleanup(lambda: __import__("shutil").rmtree(home, ignore_errors=True))
        c.purse(home, "Yes, up to $10 for Qwen in the canyon run", 10)
        book = json.loads((home / "purse-qwen4-max.json").read_text())
        self.assertGreater(ask.reserve(book, "x" * 9000), Decimal("0.1"))
        for wrong in (dict(book, contest="harbor-trials"), dict(book, yes=""), dict(book, ceiling=50), dict(book, spent=9.95)):
            with self.assertRaises(ValueError):
                ask.reserve(wrong, "x" * 9000)
        with self.assertRaisesRegex(ValueError, "already exists"):
            c.purse(home, "again", 10)


class FakeStream:
    """What DashScope sends back, without a network."""

    def __init__(self, text, finish, used):
        rows = [
            dict(id="x1", model="qwen4-max", choices=[dict(delta=dict(content=text), finish_reason=None)]),
            dict(id="x1", model="qwen4-max", choices=[dict(delta={}, finish_reason=finish)]),
            dict(id="x1", model="qwen4-max", choices=[], usage=dict(prompt_tokens=2000, completion_tokens=used)),
        ]
        self.rows = [("data: " + json.dumps(row) + "\n").encode() for row in rows] + [b"data: [DONE]\n"]

    def __enter__(self):
        return iter(self.rows)

    def __exit__(self, *what):
        return False


class QwenLine(unittest.TestCase):
    def room(self):
        home = Path(tempfile.mkdtemp(prefix="canyon-test-"))
        self.addCleanup(lambda: shutil.rmtree(home, ignore_errors=True))
        c.purse(home / "run", "Yes, up to $10 for Qwen in the canyon run", 10)
        folder = home / "run/qwen/first/01"
        folder.mkdir(parents=True)
        (folder / "prompt.txt").write_text("The question")
        return home, folder

    def call(self, home, folder, finish, used):
        seen = {}

        def urlopen(req, timeout):
            seen["body"] = json.loads(req.data)
            return FakeStream("Prediction: it lands.", finish, used)

        with mock.patch.object(ask.urllib.request, "urlopen", urlopen), mock.patch.dict(
            ask.os.environ, {"DASHSCOPE_API_KEY": "not-a-real-key"}
        ):
            try:
                seen["result"] = ask.qwen("qwen4-max", ["The question"], str(folder / "call"), 1800, str(home))
            except ValueError as exc:
                seen["refused"] = str(exc)
        return seen

    def test_qwen_is_sent_no_output_cap_and_a_long_answer_is_kept(self):
        home, folder = self.room()
        seen = self.call(home, folder, "stop", 60000)
        self.assertFalse({"max_tokens", "max_completion_tokens", "thinking_budget"} & set(seen["body"]))
        reply, info = seen["result"]
        self.assertEqual((reply, info["tokens_out"], info["finish"]), ("Prediction: it lands.", 60000, "stop"))
        book = json.loads((home / "run/purse-qwen4-max.json").read_text())
        self.assertAlmostEqual(book["spent"], 0.273)
        self.assertIsNone(book["hold"])

    def test_the_reserve_covers_the_longest_answer_the_model_can_give(self):
        home, folder = self.room()
        book = json.loads((home / "run/purse-qwen4-max.json").read_text())
        longest = ask.price(2000, ask.RESERVED_OUT)
        self.assertGreaterEqual(ask.RESERVED_OUT, 262144)
        self.assertGreaterEqual(ask.reserve(book, "x" * 2000), longest)

    def test_an_answer_the_model_itself_cut_short_is_still_refused_and_still_charged(self):
        home, folder = self.room()
        seen = self.call(home, folder, "length", 262144)
        self.assertEqual(seen.get("refused"), "incomplete Qwen response")
        book = json.loads((home / "run/purse-qwen4-max.json").read_text())
        self.assertEqual((len(book["charges"]), book["charges"][0]["finish"], book["hold"]), (1, "length", None))

    def test_qwen_gets_the_same_half_hour_as_the_other_long_thinker(self):
        seen = []

        def line(model, texts, log, limit, work):
            seen.append(limit)
            return "ok", dict(by=[model])

        for name in ("qwen4-max", "grok-4.7", "claude-opus-5-6"):
            with mock.patch.dict(ask.TRANSPORT, {name: line}):
                ask.request(name, "Q", Path(tempfile.gettempdir()))
        self.assertEqual(seen, [1800, 1800, 900])


class Changes(unittest.TestCase):
    """A runner file may change during a run only as a change the host approved and the run recorded."""

    def edited(self, name="harness/ask.py"):
        copy = Path(tempfile.mkdtemp(prefix="canyon-test-")) / "edited"
        self.addCleanup(lambda: shutil.rmtree(copy.parent, ignore_errors=True))
        copy.write_text((c.ROOT / name).read_text(encoding="utf8") + "\n# edited during the run\n", encoding="utf8")
        real = c.sealed_file
        return mock.patch.object(c, "sealed_file", lambda n: copy if n == name else real(n))

    def test_a_changed_runner_file_stops_the_run_until_the_host_s_change_is_recorded(self):
        room = Room(self, pilot_replies(), kind="official")
        room.fail.add(("qwen", "first", 1))
        with self.assertRaisesRegex(c.Halt, "qwen: halted, RuntimeError: line dropped"):
            c.contest(room.run)
        room.fail.clear()
        asked = list(room.calls)
        before = c.read(room.home / "manifest.json")
        with self.edited():
            with self.assertRaisesRegex(ValueError, "changed after this run began"):
                c.contest(room.run)
            with self.assertRaisesRegex(ValueError, "host's words and the reason"):
                c.amend(room.home, "Lift the cap", "")
            c.amend(room.home, "Lift the cap, re-ask Qwen", "Qwen was cut off by the runner's own output cap")
            after = c.read(room.home / "manifest.json")
            change = after.pop("changes")
            self.assertEqual(after, before)
            self.assertEqual(len(change), 1)
            self.assertEqual(change[0]["yes"], "Lift the cap, re-ask Qwen")
            self.assertEqual(list(change[0]["files"]), ["harness/ask.py"])
            self.assertEqual(change[0]["files"]["harness/ask.py"]["before"], before["sealed"]["harness/ask.py"])
            self.assertNotEqual(change[0]["files"]["harness/ask.py"]["after"], before["sealed"]["harness/ask.py"])
            old, new = room.home / "sealed/harness/ask.py", room.home / "sealed/change-1/harness/ask.py"
            self.assertEqual(old.read_text(encoding="utf8"), (c.ROOT / "harness/ask.py").read_text(encoding="utf8"))
            self.assertTrue(new.read_text(encoding="utf8").endswith("# edited during the run\n"))
            with self.assertRaisesRegex(ValueError, "no sealed file differs"):
                c.amend(room.home, "again", "nothing changed")
            # The recorded change alone asks nobody again: the cut-off call is still unresolved.
            with self.assertRaisesRegex(c.Halt, "qwen: halted, Halt: unresolved call"):
                c.contest(room.run)
            self.assertEqual(room.calls, asked)
            c.set_aside(room.home, "qwen/first/01")
            kept = room.home / "qwen/first/01/set-aside-1"
            self.assertEqual(sorted(x.name for x in kept.iterdir()), ["sent.json", "transport-error.json"])
            result = c.contest(room.run)
            self.assertEqual(len(result["winners"]), 1)
            again = [k for k in room.calls[len(asked):] if k[1] == "first"]
            self.assertEqual(again, [("qwen", "first", 1)])
            receipt = c.read(room.home / "qwen/first/01/sent.json")
            self.assertEqual(receipt["adapter"], change[0]["files"]["harness/ask.py"]["after"])
            self.assertEqual(c.read(room.home / "opus/first/01/sent.json")["adapter"], before["sealed"]["harness/ask.py"])
            c.contest(room.run)
        # With the edit gone again, the files no longer match the recorded change.
        with self.assertRaisesRegex(ValueError, "changed after this run began"):
            c.contest(room.run)

    def test_a_game_file_or_a_rule_can_never_change_this_way(self):
        room = Room(self, pilot_replies())
        c.contest(room.run)
        with self.edited("src/sim.mjs"):
            with self.assertRaisesRegex(ValueError, "only the runner's own files"):
                c.amend(room.home, "Yes", "a rule")
            with self.assertRaisesRegex(ValueError, "changed after this run began"):
                c.contest(room.run)
        with self.edited():
            c.amend(room.home, "Yes", "a runner fix")
            with self.assertRaisesRegex(ValueError, "changed after this run began"):
                c.contest(dict(room.run, weights=(40, 40, 20)))
            c.contest(room.run)

    def test_only_a_call_with_no_stored_answer_can_be_set_aside(self):
        room = Room(self, pilot_replies())
        c.contest(room.run)
        with self.assertRaisesRegex(ValueError, "has a stored answer"):
            c.set_aside(room.home, "opus/first/01")
        with self.assertRaisesRegex(ValueError, "no request went out"):
            c.set_aside(room.home, "opus/first/02")
        with self.assertRaisesRegex(ValueError, "seat/attempt/number"):
            c.set_aside(room.home, "../elsewhere")


if __name__ == "__main__":
    unittest.main()
