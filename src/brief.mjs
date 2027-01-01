import {BUDGET,CATALOG,FAN,validateBudget} from './catalog.mjs';
import {FIELD,GAPS} from './sim.mjs';
import {weights} from './score.mjs';
const money=n=>'$'+n.toLocaleString('en-US');
export function brief(budget=BUDGET,allocation){
  const w=weights(allocation);
  const rows=Object.entries(CATALOG).map(([field,p])=>
    '| '+field+' | '+p.label+' | '+p.max+' | '+money(p.price)+(p.base?' + '+money(p.base)+' once':'')+' | '+p.kg+' kg | '+p.effect+' |').join('\n');
  return `# Five AIs cross a canyon

Design a machine that gets your robot across a canyon. Your construction allowance is **${money(validateBudget(budget))} in game money per attempt**. Four other builders face exactly the same test. Work independently. Everything you buy starts on your side. You have no helper, anchor or equipment waiting on the far side.

## Your two attempts

1. First, cross a 30 m gap. All five entries are fixed before any results are released.
2. After seeing your own run and the shared standings, submit one redesign with a fresh ${money(budget)}. Call your gap before the test. Pick any width from ${GAPS[0]} m to ${GAPS.at(-1)} m in steps of 5 m. You can reuse a design.

Your best safe attempt counts. A miss earns zero and cannot displace a safe crossing. A safe zero still beats a miss. Equal totals go to the wider gap, then the shorter clock, then the lower cost. Attempts equal on all of these share a place. If nobody lands safely, the canyon wins.

## How to score

- **${w.distance} points for distance.** Multiply by your gap divided by ${GAPS.at(-1)} m.
- **${w.speed} points for speed.** Multiply by the time left on the ${FIELD.limit}-second clock divided by ${FIELD.limit} seconds. The clock starts with the attempt, so time spent deploying equipment counts. The clock stops when the robot's centre passes the landing line.
- **${w.savings} points for savings.** Multiply by unspent game money divided by ${money(budget)}.

Each component rounds to the nearest 0.01 point before addition. Score comes from the recorded clock. Replays can run faster or slower.

## What has to land

You get an 81 kg robot on a 9 kg upright carrier. Its centre starts 1 m back from the edge. The target is a level ${FIELD.pad} m pad on the opposite ledge, ${FIELD.drop} m above the water. A **landing line** is painted ${FIELD.line} m into the pad and a **stop line** ${FIELD.pad-FIELD.half} m into the pad.

- A flight must come down with the centre on or past the landing line. Coming down on the rim or on the first ${FIELD.line} m of the pad is a miss. The one exception is your own complete bridge: with it in place you may come down on its deck or on the pad and roll on.
- The clock stops when the centre passes the landing line, in the air or on the ground.
- The crossing counts only if the robot then stops. It must come to rest between the two lines and stay still for ${FIELD.hold} seconds, all within ${FIELD.limit} seconds of the start.
- The centre may never pass the stop line, even in flight. After landing it may not roll back over the landing line.

A fall, a collision with the cliff, a landing short of the landing line, an overloaded bridge, excessive impact, passing the stop line, travelling more than 17 m behind the start or running out of time ends the attempt. Passing the landing line alone earns nothing.

Dropping below the ledges does not end the attempt by itself. It ends as a fall at the water, ${FIELD.drop} m below the ledges. It ends as a collision if the centre is below ledge height within ${FIELD.half} m of the far rim, or below ledge height and moving backward at the near cliff or under your own deck.

## Parts

| Field | Part | Max | Price each | Added moving mass each | Effect |
| --- | --- | ---: | ---: | ---: | --- |
${rows}

The deployer and rail fees apply once per design using that part. You pay for every bay even if the deck extends farther than the gap. A deck at least as long as the gap is a complete bridge. Trusses require a deck. The carrier includes a 2.4 kJ vertical impact allowance, 3.2 m/s² automatic braking and free wheels. A deck, trusses and launch rail stay behind.

**Optional vector fan.** One or more pulses buy one fan for ${money(FAN.price)} and ${FAN.kg} kg. Every powered tenth of a second adds ${money(FAN.tick)} and 0.2 kg. The fan delivers ${FAN.thrust} N at the programmed angle. Prepaid power stays in your moving mass and costs money even if unused.

## How the game moves

- Motion is in one vertical plane under gravity of 9.81 m/s². A stabiliser keeps you upright. No crosswind or steering.
- A deck extends first at ${FIELD.deployment} m/s. The clock runs during deployment. The deck weighs 12 kg/m. The unbraced bending limit is 45 kN·m. Before the tip reaches the far rim, deployment needs 12 × 9.81 × length² ÷ 2 N·m. A partial deck must also carry your moving weight all the way to its tip. At position x metres along a partial deck, add moving mass × 9.81 × x N·m. On a complete bridge of span L metres the load is 12 × 9.81 × L² ÷ 8 + moving mass × 9.81 × x × (L − x) ÷ L N·m.
- All launch energy becomes initial kinetic energy at release. Choose an integer elevation of 0–85° above the horizontal, default 45°. Ground drive supplies up to 320 N toward 7 m/s. Rolling resistance is 0.22 m/s². The fan works on the ground too. You leave the ground when the upward part of fan thrust plus lift exceeds your weight, or where supported ground ends.
- With speed v in m/s and wing area A in m², air pressure q = 0.5 × 1.18 × v². Drag opposes travel with force q × (0.38 + 0.075 × A). Lift is perpendicular to travel, based on q × 0.68 × A times the forward fraction of speed, capped at 1.25 times weight. Backward motion produces no lift.
- Impact energy is moving mass × vertical speed² ÷ 2 joules. Pads absorb vertical impact. Arrival is the moment the carrier is on the ground at or past the landing line. Brakes act on horizontal speed after arrival. Drive and fan switch off at arrival. A 120-step-per-second simulation decides close calls.

## What to send

Send one JSON object for the design. Use a short **name** of 1–32 characters: letters, numbers, spaces and . _ ' + - only. All part quantities are integers. Omitted parts are zero. The only design fields are name, deck, braces, drive, cells, angle, wings, pads, brakes and pulses. Submit purchases and settings only. The referee calculates cost, mass, motion and score.

**pulses** is an optional array of up to three objects, each containing **at**, **duration** and **angle**. Both time fields use integer tenths of a second from release after deployment. Start between 0 and 200. Use a positive duration, in time order without overlap. The combined duration can be at most 60 ticks. Fan angles are whole degrees from 0° forward through 90° upward to 180° backward.

For the redesign give the chosen gap in metres separately from the design object. With each attempt add a separate one-sentence prediction of what will happen and which part matters most. Keep the prediction outside the JSON. A malformed or over-budget entry can be corrected before testing. Once a valid design runs, its result stands.
`;
}
