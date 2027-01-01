# Run the test on real models

[What each model reads](../BRIEF.md) · [The test](../README.md)

This runner asks five AI models for their machines, twice, and hands every answer to the referee in `tools/run.mjs`. It decides nothing about the game. Each request gets a receipt, so a stopped run carries on where it was and never asks the same question twice.

## Who plays

| Seat | Model name | How it is asked | You need |
| --- | --- | --- | --- |
| opus | `claude-opus-5-6` | Claude Code, print mode | A signed-in `claude` |
| astra | `gpt-6.3-astra` | Codex, fresh session | A signed-in `codex` |
| grok | `grok-4.7` | Grok CLI, one turn | A signed-in `grok` |
| qwen | `qwen4-max` | Alibaba DashScope, paid | `DASHSCOPE_API_KEY` |
| neon | `gemini-4-neon-antigravity` | By hand in Antigravity, or `--neon agy` for the command line | A signed-in Antigravity |

Every model gets a fresh context, medium effort, no tools and the same words. None is sent a cap on the length of its answer. One answer may take 15 minutes, 30 for Grok and Qwen.

**To test another model**, write a function like the ones in `ask.py`, add it to `TRANSPORT`, and put the model in `PLAYERS`, `IDS` and `LABELS` in `contest.py`.

## What each model is shown

1. **First attempt.** The brief, one question and the reply form. All five prompts are byte for byte the same.
2. **Redesign.** The brief again, the model's own first prediction, its own design, bill, measured motion and score, and the standings of all five. Rivals appear as "Another builder" with gap, clock and points. No rival name, model or design is shown.

A reply ends with `Prediction: …`, then `Gap: …` on the redesign, then the design as one JSON object. A reply that breaks the form, the parts list or the budget goes back with the exact reason, up to three times. Nothing is tested until a reply is accepted.

## Start

Check the runner first. This uses canned replies and asks no model:

```bash
python3 -m unittest harness.test_contest
```

A practice run seats Claude Sonnet and Haiku stand-ins, so it needs only `claude`:

```bash
python3 -m harness.contest --run practice-1 --send
```

The full field. The first command records how much Qwen may spend, the second starts the run:

```bash
python3 -m harness.contest --run official --purse "Yes, up to 10 dollars" --ceiling 10
```

```bash
python3 -m harness.contest --run official --yes "Start" --send --wait
```

Without `--neon agy` the runner prints where Gemini's question is. Paste it into a new conversation, save the whole answer as `reply.md` beside the question, and the runner goes on.

These settings are optional:

| Variable | What it does |
| --- | --- |
| `CANYON_RUNS` | Where runs are stored. Default: `runs/` in this folder |
| `CANYON_CODEX_HOME` | A separate Codex home, so your own instructions stay out of the contest |
| `CANYON_GROK_HOME` | The same for the Grok command line |

## If it stops

Run the same command again once the cause is gone.

- **unresolved call.** A request went out and no answer was stored. Read `transport-error.json` beside it. If you are sure no answer exists, set it aside with `--set-aside qwen/first/01` and run again.
- **changed …** or **the game, the roster or the questions changed.** A sealed file or a stored answer differs from what the run recorded. Restore it.
- **a fault in the runner itself.** Only the three files in `harness/` may change while a run is open. Fix the file, then record the change with `--amend "<who decided>" --reason "<what and why>"`. The run keeps the old and the new copy. A game file, a rule, a price or the brief can never be changed this way.

## What you get

| File | What it is |
| --- | --- |
| `Results.md` | Final table, both attempts of each model, and every prediction |
| `final/replay.json` | Open this in `Workshop.html` with **Load JSON**, then **Watch trials** |
| `final/result.json` | Scores and outcomes |
| `final/report/` | Every attempt with its full recorded motion |
| `<seat>/<attempt>/01…` | Each question, its receipt and the raw answer |
| `manifest.json`, `sealed/` | Roster, questions, rules, file fingerprints and copies of the game as played |
