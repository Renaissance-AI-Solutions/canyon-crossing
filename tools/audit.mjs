// Offline cross-check of the ten calibration runs. No external model calls.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contest,opening} from '../src/contest.mjs';
import {simulate} from '../src/sim.mjs';
import {award} from '../src/score.mjs';
import {lock,finish,verify} from './rounds.mjs';

const original=JSON.parse(readFileSync(new URL('../examples/pilot.json',import.meta.url)));
const round1=original.map(({id,first})=>({id,first}));
const locked=lock(round1);
const redesigns=original.map(({id,final,gap})=>({id,final,gap})).reverse();
const file=finish({record:locked,redesigns});
assert.deepEqual(file.entries,original);
assert.deepEqual(verify(locked),locked);
const game=contest(file.entries,file.budget,file.weights);
assert.deepEqual(game,contest([...original].reverse()));
const rows=[];
let largestTimeDelta=0,largestScoreDelta=0;
for(const row of game.table){
  for(const attempt of ['first','final']){
    const run=row[attempt],fine=simulate(run.bill.design,run.gap,game.budget,240);
    const score=award(fine,game.weights);
    const timeDelta=Math.max(Math.abs(fine.time-run.time),Math.abs((fine.clock??0)-(run.clock??0)));
    const scoreDelta=Math.abs(score.points-run.score.points);
    assert.equal(fine.outcome,run.outcome);
    assert.ok(timeDelta<.02&&scoreDelta<.021);
    largestTimeDelta=Math.max(timeDelta,largestTimeDelta);
    largestScoreDelta=Math.max(scoreDelta,largestScoreDelta);
    rows.push({id:row.id,name:run.bill.design.name,attempt,metres:run.gap,spent:run.bill.total,
      status:run.outcome,at120Hz:{time:run.time,clock:run.clock,...run.score},at240Hz:{time:fine.time,clock:fine.clock,...score}});
  }
}
const places=game.table.map(r=>r.id);
const fineOrder=game.table.map(r=>({id:r.id,score:Math.max(...rows.filter(b=>b.id===r.id).map(b=>b.at240Hz.points))}))
  .sort((a,b)=>b.score-a.score).map(r=>r.id);
assert.deepEqual(fineOrder,places);
const comparisons=[[50,30,20],[34,33,33],[100,0,0],[0,100,0],[0,0,100]].map(([distance,speed,savings])=>{
  const mix={distance,speed,savings},trial=contest(original,10000,mix);
  return {weights:mix,leaders:trial.table.filter(r=>r.rank===1).map(r=>r.first.bill.design.name)};
});
console.log(JSON.stringify({calibrationOnly:true,openingReceipt:locked.receipt,
  reverseOrderIdentical:true,at120Hz:places,at240Hz:fineOrder,largestTimeDelta:+largestTimeDelta.toFixed(6),
  largestScoreDelta:+largestScoreDelta.toFixed(2),comparisons,firstBoard:opening(round1).board,rows},null,2));
