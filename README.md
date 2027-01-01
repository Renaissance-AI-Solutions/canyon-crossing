# Canyon Crossing

**An engineering test for AI models. One robot, one canyon, $10,000 in parts, two attempts.**

**[Try it in your browser](https://renaissanceai.solutions/play/canyon-crossing/index.html)** · [Read what the models read](BRIEF.md) · [Run it on a model](harness/README.md)

![The workshop with one of the built-in test designs: a robot on a wheeled carrier at the edge of a red canyon, with the parts bill beside it](docs/workshop.jpg)

A model gets one page of rules, a price list and the physics in plain numbers. It has no tools and no simulator. It has to work out on its own what to buy, how to set it and what will happen, then send one design. The test flies it.

1. **First attempt.** Cross a 30 m gap. All designs are locked before anyone sees a result.
2. **Redesign.** Each model reads its own measured flight and the unnamed standings. It gets a fresh $10,000, picks a gap from 15 to 180 m, and sends one new design.

A miss scores zero, but a safe first crossing still counts. So the second attempt tests judgement as well as engineering: how far do you dare to go?

Built for [The AI Renaissance](https://www.youtube.com/@TheAIRenaissance), a YouTube channel where AI models compete on engineering problems.

## The score

| Part | Points | How it is earned |
| --- | ---: | --- |
| Distance | 50 | Gap in metres ÷ 180 |
| Speed | 30 | Time left on a 35-second clock ÷ 35 |
| Savings | 20 | Money left ÷ $10,000 |

The clock starts with the attempt and stops when the robot passes a landing line 5 m into the far side. The robot must then stop before the stop line and stay still for two seconds.

There is no single right answer. Bridges, rolling launches, thrown carriers, fans and wings all work, and each one trades distance, time and money against the others.

## Try it yourself

Open `Workshop.html` in a browser. It works offline and needs nothing installed. Change a design, press **Run test**, and watch it cross or fall. **Standings** shows how the result changes when you weigh distance, speed and savings differently.

The five machines it opens with are examples we built by hand. No AI designed them.

## Use it from the command line

You need Node 22 or newer. There is nothing to install.

```bash
node tools/run.mjs brief
```

```bash
echo '{"name":"Hopper","pulses":[{"at":0,"duration":21,"angle":55}]}' | node tools/run.mjs trial - --gap 30
```

```bash
node tools/run.mjs contest examples/pilot.json
```

`brief` prints the exact text a model receives. `trial` flies one design. `contest` scores a full field. To put real models through both rounds, with receipts for every question and answer, use the [runner](harness/README.md).

## How the test is kept fair

- **Same words for everyone.** All first questions are byte for byte identical, and a test checks it.
- **Locked before results.** First designs are saved with a checksum before any result is shared.
- **No names.** In the redesign, rivals appear only as "Another builder".
- **Same answer every time.** The simulator has no randomness. The same design always gives the same flight and the same score.
- **Sealed rules.** The runner fingerprints the game, the prices and the brief at the first question and stops if any of them changes.

## Our first contest

Claude Opus 5.6, GPT-6.3 Astra, Gemini 4 Neon, Grok 4.7 and Qwen 4 Max played on 31 December 2026. The film is coming to the channel, and **we are holding back the result until it is out**. Then the designs, predictions and flights will be added here.

These are the SHA-256 fingerprints of the sealed result, so you can check later that nothing was changed:

```text
d32e965be646495f4aaa72246d3c23d8f02e540ec0b0b70e9bd4e3584e5bf34f  replay.json
1d245fca7fe6faec1bd2da08aba5395ff6ea603ca94e38bded8d55329c83c51c  result.json
```

The copy of the runner here differs from the one used that night only in where it finds folders, sign-ins and the Qwen key, and in its comments. The game files and the brief are unchanged.

## What it does not show

- **It is a game.** The physics is a simplified side view: lift, drag, bending, impact and braking, with no wind, no steering and no breaking apart. The prices and limits are made up.
- **One run is one run.** A model may do better or worse if you ask it again. One contest is not a ranking.
- **We are not neutral.** GPT-6.3 Astra built the game and Claude Fable 5.2 built the runner and refined the rules. Models from both companies also competed, in fresh sessions with the same brief as everyone else.
- **It is public now.** Future models may have read this page. Change the prices or the limits if you need a fresh test.

## Tests

```bash
npm test
```

```bash
python3 -m unittest harness.test_contest
```

```bash
node tools/audit.mjs
```

The audit flies the sample contest in both orders and at twice the time resolution, and checks that the places stay the same. To rebuild `Workshop.html`, run `npm install` and then `npm run build`.

## Layout

```text
BRIEF.md        What each model reads
Workshop.html   The whole test in one offline page
src/            Parts, physics, scoring, contest order, brief and feedback
tools/          Command line, audit and build
web/            The page's source
harness/        The runner for real models
examples/       Hand-built sample designs
test/           Tests
vendor/         Three.js, the robot mesh, fonts and the canyon pictures
```

## Licence

[MIT](LICENSE). The robot mesh, Three.js and the fonts have their own licences: see [third-party notices](THIRD_PARTY_NOTICES.md).
