"""Ask five AI builders for their canyon machines, twice, and referee the result.

Every builder gets the same brief in a fresh context with no tools. The first
attempt is the 30 m gap. Each then reads only its own measured run and the
anonymous standings, and sends one redesign with the gap it calls.

The referee is the unchanged Node game: tools/run.mjs checks, locks, runs and
scores. This file only carries text between the builders and the referee, and
keeps a receipt for every request so a stopped run resumes without asking twice.

    python3 -m harness.contest --run official --yes "<the host's words>" --send
    python3 -m harness.contest --run official --send --wait     # resume

Run it from the top of this repository. Nothing is sent without --send.
"""

from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
import argparse
import fcntl
import json
import os
import re
import subprocess
import time

from harness import ask
from harness.util import require, save, sha

ROOT = Path(__file__).resolve().parents[1]
LEAGUE = Path(os.environ.get("CANYON_RUNS") or ROOT / "runs")
CONTEST = "canyon-engineering"
BUDGET = 10000
WEIGHTS = (50, 30, 20)
REPAIRS = 3
PLAYERS = dict(
    opus="claude-opus-5-6",
    astra="gpt-6.3-astra",
    grok="grok-4.7",
    qwen="qwen4-max",
    neon="gemini-4-neon-antigravity",
)
# The id is what the replay and the film show beside each machine.
IDS = dict(opus="Claude", astra="GPT", grok="Grok", qwen="Qwen", neon="Gemini")
LABELS = dict(
    opus="Claude Opus 5.6",
    astra="GPT-6.3 Astra",
    grok="Grok 4.7",
    qwen="Qwen 4 Max",
    neon="Gemini 4 Neon",
)
# A practice run seats Claude stand-ins on the subscription and never names a contestant.
STAND_INS = dict(
    opus="claude-sonnet-5-6",
    astra="claude-haiku-5-5",
    grok="claude-sonnet-5-6",
    qwen="claude-haiku-5-5",
    neon="claude-sonnet-5-6",
)
SEALED = (
    "src/catalog.mjs",
    "src/sim.mjs",
    "src/score.mjs",
    "src/contest.mjs",
    "src/show.mjs",
    "src/brief.mjs",
    "src/feedback.mjs",
    "tools/run.mjs",
    "tools/rounds.mjs",
    "harness/ask.py",
    "harness/contest.py",
    "harness/util.py",
)
STAGES = ("first", "final")
QUESTIONS = dict(
    first=(
        "This is your first attempt, at the 30 m gap. You are one of five AI builders and the "
        "highest score wins. Decide what to buy and how to set it."
    ),
    final=(
        "This is your second and last attempt. Above are your own first design, its measured run "
        "and the standings of all five builders. Send one redesign with a fresh allowance and call "
        "your gap. Your better safe attempt counts, so a miss now cannot lower a score you already hold."
    ),
)
FORM = dict(
    first=(
        "Use only this brief. You have no tools, so work the numbers yourself. End your reply in "
        "exactly this form:\n\n"
        "Prediction: one sentence on what will happen and which part matters most.\n"
        "{the design as one JSON object}"
    ),
    final=(
        "Use only this brief and your own results above. You have no tools, so work the numbers "
        "yourself. End your reply in exactly this form:\n\n"
        "Prediction: one sentence on what will happen and which part matters most.\n"
        "Gap: the gap you call, as a whole number of metres\n"
        "{the design as one JSON object}"
    ),
)
REPAIR = (
    "Your last reply could not be accepted. Nothing was tested. Correct only this and send the "
    "whole reply again in the same form.\n"
)


def sealed_file(name):
    return ROOT / name


class Halt(RuntimeError):
    """The run cannot continue without the host."""


def stamp():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def write(path, obj):
    save(path, json.dumps(obj, indent=2, ensure_ascii=False, allow_nan=False) + "\n")


def read(path):
    return json.loads(Path(path).read_text(encoding="utf8"))


def fixed(path, text):
    """Write once. A later run must produce the same bytes or stop."""
    path = Path(path)
    if path.exists():
        require(path.read_text(encoding="utf8") == text, f"changed {path}")
    else:
        save(path, text)


def referee(args, payload=None, raw=False):
    """Call the Node game. A refusal comes back as its own sentence."""
    r = subprocess.run(
        ["node", "tools/run.mjs", *args],
        cwd=ROOT,
        input=None if payload is None else json.dumps(payload),
        capture_output=True,
        text=True,
        timeout=300,
    )
    if r.returncode:
        raise ValueError(r.stderr.strip()[:300] or "the referee refused this entry")
    return r.stdout if raw else json.loads(r.stdout)


def game():
    """Read the gaps and outcome names from the game itself, so they are never copied by hand."""
    code = "import {GAPS,REASONS} from './src/sim.mjs';console.log(JSON.stringify({gaps:GAPS,reasons:REASONS}))"
    r = subprocess.run(
        ["node", "--input-type=module", "-e", code], cwd=ROOT, capture_output=True, text=True, check=True
    )
    return json.loads(r.stdout)


def _object(items):
    keys = [k for k, _ in items]
    require(len(set(keys)) == len(keys), "a JSON field is repeated")
    return dict(items)


def _constant(name):
    raise ValueError("a JSON number is not finite")


DECODER = json.JSONDecoder(object_pairs_hook=_object, parse_constant=_constant)
LINE = dict(
    prediction=re.compile(r"[*_`#\s]*prediction[*_`\s]*[:：][*_`\s]*(.+?)[*_`\s]*", re.I),
    gap=re.compile(r"[*_`#\s]*gap[*_`\s]*[:：][*_`\s]*(\d{1,3})\s*(?:m|metres?|meters?)?\.?[*_`\s]*", re.I),
)


def answer(reply, stage, gaps, budget):
    """Turn one reply into a prediction, a design and a gap, or say exactly what is wrong."""
    require(len(reply) <= 10000, "the reply is longer than 10,000 characters")
    text = reply.strip()
    design = head = None
    for m in re.finditer(r"\{", text):
        try:
            found, end = DECODER.raw_decode(text[m.start() :])
        except ValueError:
            continue
        if isinstance(found, dict) and not text[m.start() + end :].strip().strip("`").strip():
            design, head = found, text[: m.start()]
            break
    require(design is not None, "end the reply with the design as one valid JSON object and nothing after it")
    found = {}
    for line in head.splitlines():
        for key, pattern in LINE.items():
            m = pattern.fullmatch(line)
            if m:
                require(key not in found, f"write exactly one line that starts with {key.title()}:")
                found[key] = m.group(1).strip()
    require("prediction" in found, "put one line that starts with Prediction: before the design")
    require(len(found["prediction"]) <= 400, "keep the prediction to one sentence of at most 400 characters")
    gap = 30
    if stage == "final":
        require("gap" in found, "put one line such as Gap: 40 before the design")
        gap = int(found["gap"])
        require(gap in gaps, "the gap must be one of " + ", ".join(map(str, gaps)) + " m")
    bill = referee(["check", "-", "--budget", str(budget)], design)
    require(
        bill["ok"],
        f"Over budget by ${-bill['balance']:,}. This design costs ${bill['total']:,} "
        f"and the allowance is ${budget:,}.",
    )
    return dict(design=design, gap=gap, prediction=found["prediction"], cost=bill["total"])


def play(run, player, stage, initial):
    """One builder, one attempt: ask, then up to three corrections of form or budget."""
    home, model = run["home"], run["players"][player]
    parent = home / player / stage
    by_hand = player in run["hand"]
    prompt = initial
    for k in range(1, REPAIRS + 2):
        path = parent / f"{k:02d}"
        fixed(path / "prompt.txt", prompt)
        bundle = path / "response.json"
        if not bundle.exists():
            require(run["send"], f"{player} {stage} needs an answer, and this run was started without --send")
            if (path / "sent.json").exists() and not by_hand:
                raise Halt(f"unresolved call in {path}. Read its receipt before asking again.")
            if not (path / "sent.json").exists():
                write(
                    path / "sent.json",
                    dict(
                        sent=stamp(),
                        model=model,
                        prompt=sha(path / "prompt.txt"),
                        adapter=sha(sealed_file("harness/ask.py")),
                        runner=sha(sealed_file("harness/contest.py")),
                    ),
                )
            print(player, stage, k, "by hand" if by_hand else "request", flush=True)
            try:
                result = run["ask"](model, prompt, path, by_hand, run["wait"])
            except ask.Waiting:
                raise
            except Exception as exc:
                write(
                    path / "transport-error.json",
                    dict(at=stamp(), kind=type(exc).__name__, error=str(exc)[:400]),
                )
                raise
            write(bundle, dict(**result, received=stamp(), sent=sha(path / "sent.json")))
        recorded, sent = read(bundle), read(path / "sent.json")
        require(
            sent["prompt"] == sha(path / "prompt.txt")
            and sent["model"] == model
            and recorded["sent"] == sha(path / "sent.json"),
            "call receipt mismatch",
        )
        require(recorded["info"]["by"] == [model], f"unexpected model {recorded['info']['by']}")
        try:
            entry = answer(recorded["reply"], stage, run["game"]["gaps"], run["budget"])
        except (ValueError, TypeError, KeyError, OverflowError) as exc:
            problem = str(exc)[:300]
            fixed(path / "invalid.txt", problem)
            prompt = initial + "\n\n" + REPAIR + problem + "\n\nYour previous reply\n" + recorded["reply"][:10000]
            continue
        fixed(
            parent / "accepted.json",
            json.dumps(dict(entry=entry, attempt=k, response=sha(bundle)), ensure_ascii=False, indent=2),
        )
        print(player, stage, "accepted on try", k, flush=True)
        return entry
    raise Halt(f"{player} used all {REPAIRS} corrections at {stage}")


def transport(model, prompt, path, by_hand, wait):
    """The real route. A hand seat is polled only when the host asked to wait."""
    while True:
        try:
            return ask.request(model, prompt, path, by_hand)
        except ask.Waiting:
            if not wait:
                raise
            time.sleep(5)


def gather(run, stage, prompts):
    entries, stuck = {}, []
    with ThreadPoolExecutor(max_workers=len(prompts)) as pool:
        jobs = {pool.submit(play, run, p, stage, prompts[p]): p for p in prompts}
        for job in as_completed(jobs):
            p = jobs[job]
            try:
                entries[p] = job.result()
            except ask.Waiting as exc:
                stuck.append(f"{p}: waiting for a pasted answer. {exc}")
            except Exception as exc:
                stuck.append(f"{p}: halted, {type(exc).__name__}: {str(exc)[:260]}")
    if stuck:
        raise Halt(f"incomplete field at {stage}\n  " + "\n  ".join(sorted(stuck)))
    return entries


def setup(run):
    """Freeze the game, the brief and the questions before the first request."""
    home = run["home"]
    weights = ",".join(map(str, run["weights"]))
    brief = referee(["brief", "--budget", str(run["budget"]), "--weights", weights], raw=True)
    node = subprocess.run(["node", "--version"], capture_output=True, text=True, check=True).stdout.strip()
    manifest = dict(
        contest=CONTEST,
        kind=run["kind"],
        players=run["players"],
        ids=run["ids"],
        labels=run["labels"],
        hand=sorted(run["hand"]),
        effort=ask.EFFORT,
        budget=run["budget"],
        weights=dict(zip(("distance", "speed", "savings"), run["weights"])),
        repairs=REPAIRS,
        questions=QUESTIONS,
        form=FORM,
        repair=REPAIR,
        game=run["game"],
        node=node,
        brief=sha_text(brief),
        sealed={path: sha(sealed_file(path)) for path in SEALED},
    )
    path = home / "manifest.json"
    where = {}
    if path.exists():
        stored = read(path)
        stored.pop("start", None)
        stored["sealed"], where = current(stored)
        stored.pop("changes", None)
        require(stored == manifest, "the game, the roster or the questions changed after this run began")
    else:
        if run["kind"] == "official":
            require(bool(run["yes"]), 'an official run starts only with --yes "<the host\'s own words>"')
        manifest["start"] = dict(at=stamp(), yes=run["yes"])
        write(path, manifest)
    fixed(home / "sealed/BRIEF.md", brief)
    for name in SEALED:
        fixed(home / where.get(name, "sealed") / name, sealed_file(name).read_text(encoding="utf8"))
    return brief


# The runner's own files. Nothing else may change once a run has begun.
OWN = ("harness/ask.py", "harness/contest.py", "harness/util.py")


def current(stored):
    """The fingerprints a run expects now: as sealed at the start, then each recorded change in order."""
    sealed, where = dict(stored["sealed"]), {}
    for k, change in enumerate(stored.get("changes", []), 1):
        for name, pair in change["files"].items():
            require(sealed.get(name) == pair["before"], f"recorded change {k} does not follow the record for {name}")
            sealed[name] = pair["after"]
            where[name] = f"sealed/change-{k}"
    return sealed, where


def amend(home, words, reason):
    """Record a change to the runner's own files during a run, with the host's words.

    The game, the brief, the questions and every stored answer stay as sealed. A copy of each
    changed file is kept beside the original, so both can be read afterwards.
    """
    path = home / "manifest.json"
    require(path.exists(), "this run has not begun, so there is nothing to record a change against")
    require(bool(words.strip()) and bool(reason.strip()), "give the host's words and the reason")
    stored = read(path)
    sealed, _ = current(stored)
    files = {
        name: dict(before=sealed[name], after=sha(sealed_file(name)))
        for name in SEALED
        if sha(sealed_file(name)) != sealed[name]
    }
    require(bool(files), "no sealed file differs from this run's record")
    outside = sorted(set(files) - set(OWN))
    require(not outside, "only the runner's own files may change during a run, not " + ", ".join(outside))
    k = len(stored.get("changes", [])) + 1
    for name in files:
        fixed(home / f"sealed/change-{k}" / name, sealed_file(name).read_text(encoding="utf8"))
    stored.setdefault("changes", []).append(dict(at=stamp(), yes=words, reason=reason, files=files))
    write(path, stored)
    return files


def set_aside(home, call):
    """Keep the receipts of a request that brought no answer, so that one question can be asked again."""
    require(bool(re.fullmatch(r"[a-z0-9]+/(first|final)/\d\d", call)), "name the call as seat/attempt/number, for example qwen/first/01")
    path = home / call
    require((path / "sent.json").exists(), f"no request went out for {call}")
    require(not (path / "response.json").exists(), f"{call} has a stored answer and stays as it is")
    k = 1 + sum(1 for x in path.iterdir() if x.is_dir() and x.name.startswith("set-aside-"))
    kept = path / f"set-aside-{k}"
    kept.mkdir()
    for name in ("sent.json", "transport-error.json", "meter.json"):
        if (path / name).exists():
            (path / name).rename(kept / name)
    return kept


def sha_text(text):
    import hashlib

    return hashlib.sha256(text.encode("utf8")).hexdigest()


def ordinal(row):
    return "–" if row["rank"] is None else str(row["rank"])


def results(run, first, final, result):
    """A plain table for the host: both attempts, the counted score and each prediction."""
    reasons = run["game"]["reasons"]
    who = {run["ids"][p]: p for p in run["players"]}

    def attempt(t):
        if t["ok"]:
            return f"{t['gap']} m · {t['clock']:.2f} s · ${t['bill']['total']:,} · {t['score']['points']:.2f}"
        return f"{t['gap']} m · {reasons[t['outcome']]} · ${t['bill']['total']:,}"

    out = [f"# Canyon Crossing · {run['kind']} run", ""]
    if run["kind"] != "official":
        out += ["**Not a contest result.** The seats below are stand-ins, not the five contestants.", ""]
    names = result["winners"]
    out += [("Winner: " + " + ".join(run["labels"][who[i]] for i in names)) if names else "No safe landing. The canyon wins.", ""]
    out += [
        "| Place | Builder | Machine | First attempt | Redesign | Counted | Points |",
        "| --- | --- | --- | --- | --- | --- | ---: |",
    ]
    for row in result["table"]:
        p = who[row["id"]]
        a, b = row["first"], row["final"]
        best = row["best"]
        names = a["bill"]["design"]["name"]
        if b["bill"]["design"]["name"] != names:
            names += " / " + b["bill"]["design"]["name"]
        counted = "none" if best is None else ("first" if best["round"] == 1 else "redesign")
        points = 0 if best is None else best["points"]
        out.append(
            f"| {ordinal(row)} | {run['labels'][p]} | {names} | {attempt(a)} | {attempt(b)} | {counted} | {points:.2f} |"
        )
    out += ["", "## Predictions", ""]
    for p in run["players"]:
        out += [
            f"**{run['labels'][p]}**",
            f"- First: {first[p]['prediction']}",
            f"- Redesign, {final[p]['gap']} m: {final[p]['prediction']}",
            "",
        ]
    weights = result["weights"]
    out.append(
        "Each time is the clock at the landing line. "
        f"Allowance ${result['budget']:,} per attempt. Points: {weights['distance']} distance, "
        f"{weights['speed']} speed, {weights['savings']} savings. Load `final/replay.json` in Workshop.html to watch."
    )
    return "\n".join(out) + "\n"


def contest(run, upto="final"):
    home = run["home"]
    brief = setup(run).strip()
    ids = run["ids"]
    # First attempt: the same words for every seat.
    ask_first = "\n\n".join([brief, QUESTIONS["first"], FORM["first"]])
    first = gather(run, "first", {p: ask_first for p in run["players"]})
    entries = [dict(id=ids[p], first=first[p]["design"]) for p in run["players"]]
    weights = ",".join(map(str, run["weights"]))
    record_text = referee(["lock", "-", "--budget", str(run["budget"]), "--weights", weights], entries, raw=True)
    fixed(home / "first/record.json", record_text)
    record = json.loads(record_text)
    write(home / "first/board.json", referee(["opening", "-"], record)["board"])
    reports = {}
    for p in run["players"]:
        reports[p] = referee(["feedback", "-", "--id", ids[p]], record, raw=True)
        fixed(home / f"first/feedback/{p}.md", reports[p])
        write(home / f"first/report/{p}.json", referee(["opening", "-", "--id", ids[p], "--trace"], record)["report"])
    print("First attempts locked.", flush=True)
    if upto == "first":
        return None
    # Redesign: each seat reads only its own prediction, run and the anonymous standings.
    prompts = {
        p: "\n\n".join(
            [brief, "## Your first prediction\n" + first[p]["prediction"], reports[p].strip(), QUESTIONS["final"], FORM["final"]]
        )
        for p in run["players"]
    }
    final = gather(run, "final", prompts)
    redesigns = [dict(id=ids[p], final=final[p]["design"], gap=final[p]["gap"]) for p in run["players"]]
    replay_text = referee(["finish", "-"], dict(record=record, redesigns=redesigns), raw=True)
    fixed(home / "final/replay.json", replay_text)
    traced = referee(["contest", "-", "--trace"], json.loads(replay_text))
    result = json.loads(json.dumps(traced))
    for row in result["table"]:
        for key in ("first", "final"):
            write(home / f"final/report/{row['id']}-{key}.json", row[key])
            row[key].pop("frames", None)
    write(home / "final/result.json", result)
    save(home / "Results.md", results(run, first, final, result))
    print("Contest complete.", home / "Results.md", flush=True)
    return result


def seats(kind):
    if kind == "official":
        return PLAYERS, IDS, LABELS
    ids = {p: f"Seat{i}" for i, p in enumerate(PLAYERS, 1)}
    return STAND_INS, ids, {p: f"Practice seat {i} ({STAND_INS[p]})" for i, p in enumerate(PLAYERS, 1)}


def purse(home, words, ceiling):
    """Record the host's approval for the one paid seat. Without this file Qwen is never asked."""
    path = home / "purse-qwen4-max.json"
    require(not path.exists(), "the Qwen purse already exists for this run")
    require(bool(words.strip()) and 0 < ceiling <= 10, "give the host's words and a ceiling of at most $10")
    write(path, dict(contest=CONTEST, yes=words, ceiling=ceiling, spent=0, charges=[], hold=None, at=stamp()))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--run", required=True, help="official, or practice-<name> for Claude stand-ins")
    parser.add_argument("--send", action="store_true", help="issue the requests that have no answer yet")
    parser.add_argument("--yes", default="", help="the host's own words that start an official run")
    parser.add_argument("--neon", choices=("hand", "agy"), default="hand", help="how Gemini is asked")
    parser.add_argument("--wait", action="store_true", help="keep checking for a pasted answer")
    parser.add_argument("--upto", choices=STAGES, default="final")
    parser.add_argument("--purse", default="", help="record the host's approval for Qwen and stop")
    parser.add_argument("--ceiling", type=float, default=10)
    parser.add_argument("--amend", default="", help="record the host's approval of a changed runner file and stop")
    parser.add_argument("--reason", default="", help="with --amend: what changed and why")
    parser.add_argument("--set-aside", default="", help="seat/attempt/number of a request that brought no answer")
    args = parser.parse_args(argv)
    kind = "official" if args.run == "official" else "practice"
    require(kind == "official" or re.fullmatch(r"practice-[a-z0-9-]{1,24}", args.run), "use official or practice-<name>")
    home = LEAGUE / args.run
    home.mkdir(parents=True, exist_ok=True)
    if args.purse:
        require(kind == "official", "only the official run has a paid seat")
        purse(home, args.purse, args.ceiling)
        print("Qwen purse recorded.")
        return 0
    if args.amend:
        for name, pair in amend(home, args.amend, args.reason).items():
            print("Change recorded:", name, pair["before"][:12], "to", pair["after"][:12])
        return 0
    if args.set_aside:
        print("Set aside in", set_aside(home, args.set_aside))
        return 0
    players, ids, labels = seats(kind)
    hand = {"neon"} if kind == "official" and args.neon == "hand" else set()
    if kind == "official" and args.send:
        require((home / "purse-qwen4-max.json").exists(), 'record the Qwen approval first with --purse "<the host\'s words>"')
    run = dict(
        home=home, kind=kind, players=players, ids=ids, labels=labels, hand=hand, send=args.send,
        wait=args.wait, yes=args.yes, budget=BUDGET, weights=WEIGHTS, game=game(), ask=transport,
    )
    with (home / ".busy").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_NB | fcntl.LOCK_EX)
        try:
            contest(run, args.upto)
        except Halt as exc:
            print("Stopped:", exc, flush=True)
            return 3
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
