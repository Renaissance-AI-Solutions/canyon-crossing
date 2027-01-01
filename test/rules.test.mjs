// The four rules the host set on 31 December 2026, before any AI played:
// gaps up to 180 m (first 120 m, extended the same evening), a landing line 5 m into the far pad, a clock that stops at
// that line, and a ladder for equal totals.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate,FIELD,GAPS,REASONS} from '../src/sim.mjs';
import {award} from '../src/score.mjs';
import {contest,opening} from '../src/contest.mjs';
import {brief} from '../src/brief.mjs';

const leap={name:'Hopper',cells:5,angle:45,pads:3,brakes:2};      // touches down 7.1 m into the pad
const short={name:'Edge',cells:5,angle:30,pads:2,brakes:2};       // touches down 3.1 m into the pad
const road={name:'Road',deck:16,braces:1,drive:1};
const fan={name:'Burn',pads:2,brakes:2,pulses:[{at:0,duration:26,angle:51}]};

test('the list of gaps runs from 15 m to 180 m in steps of five',()=>{
  assert.deepEqual([GAPS[0],GAPS.at(-1),GAPS.length],[15,180,34]);
  assert.ok(GAPS.every((g,i)=>!i||g-GAPS[i-1]===5));
  for(const gap of [65,90,120,125,150,180])assert.doesNotThrow(()=>simulate(leap,gap));
  for(const gap of [10,62,182,185,200])assert.throws(()=>simulate(leap,gap),/15–180 metres/);
});

test('a flight that comes down on the pad before the landing line is a miss',()=>{
  assert.equal(FIELD.line,5);
  const r=simulate(short,30);
  assert.equal(r.outcome,'lip');assert.equal(r.ok,false);
  assert.ok(r.last.x>31&&r.last.x<35,'came down at '+r.last.x);
  assert.equal(REASONS.lip,'Landed short');
  assert.equal(r.clock,null);assert.equal(r.touchdown,null);
  assert.equal(award(r).points,0);
  // The same burn that used to count at the very edge of a 60 m gap.
  const edge=simulate(fan,60);
  assert.equal(edge.outcome,'lip');assert.ok(edge.last.x>61&&edge.last.x<65);
});

test('a landing past the line still counts, and the pad is never shorter than 30 m of landing room',()=>{
  const r=simulate(leap,30);
  assert.equal(r.outcome,'safe');
  assert.ok(r.touchdown>=30+FIELD.line&&r.last.x<=30+FIELD.pad-FIELD.half);
});

test('the clock stops when the centre passes the landing line in the air',()=>{
  for(const hz of [120,240]){
    const r=simulate(leap,30,10000,hz);
    const touch=r.events.find(e=>e.type==='touch'),line=30+FIELD.line;
    assert.ok(r.clock>0&&r.clock<touch.t,'crossed in the air at '+r.clock+', down at '+touch.t);
    const after=r.frames.findIndex(f=>f.x>=line);
    assert.ok(r.frames[after-1].t<=r.clock&&r.clock<=r.frames[after].t);
    assert.ok(r.frames[after].y>0,'still flying when it crossed');
    // The run itself goes on to the stop and the two-second hold.
    const stop=r.events.find(e=>e.type==='stop');
    assert.ok(Math.abs(r.time-stop.t-FIELD.hold)<.01);
    assert.ok(r.time>r.clock+FIELD.hold);
  }
  assert.ok(Math.abs(simulate(leap,30).clock-simulate(leap,30,10000,240).clock)<.01);
});

test('on a bridge the clock stops as the centre rolls over the landing line',()=>{
  const r=simulate(road,30);
  assert.equal(r.outcome,'safe');
  const arrival=r.events.find(e=>e.type==='arrival');
  assert.ok(arrival.x>=35&&arrival.x<35.1);
  assert.ok(r.clock<=arrival.t&&arrival.t-r.clock<=1/120+1e-6);
  assert.ok(r.clock>5.3,'deployment counts');
});

test('a machine that never reaches the line has no clock and a miss after the line keeps none of its points',()=>{
  assert.equal(simulate({name:'Idle'},30).clock,null);
  const hard=simulate({...leap,pads:0},30);
  assert.equal(hard.outcome,'impact');assert.ok(hard.clock>0);
  assert.equal(award(hard).points,0);
});

test('speed points come from the line clock over the whole 35 seconds, distance from 180 m',()=>{
  const run={ok:true,gap:90,time:9,clock:3.5,bill:{budget:10000,balance:4000}};
  assert.deepEqual(award(run),{distance:25,speed:27,savings:8,points:60});
  assert.equal(award({...run,gap:180}).distance,50);
  assert.equal(award({...run,gap:120}).distance,33.33);
  assert.equal(award({...run,clock:0}).speed,30);
  assert.equal(award({...run,clock:35}).speed,0);
  assert.equal(award({...run,time:30}).points,60,'the stop no longer costs points');
});

const team=(id,first,final=first,gap=30)=>({id,first,final,gap});
const idle={name:'Idle'};
test('equal totals are separated by wider gap, then shorter clock, then lower cost',()=>{
  const distance={distance:100,speed:0,savings:0};
  const slow={...leap,angle:50};
  const plain=[team('A',idle),team('B',leap),team('C',slow),team('D',idle),team('E',idle)];
  const byClock=contest(plain,10000,distance);
  const [b,c]=['B','C'].map(id=>byClock.table.find(r=>r.id===id));
  assert.equal(b.best.points,c.best.points);
  assert.ok(b.best.time<c.best.time);
  assert.deepEqual([b.rank,c.rank],[1,2]);
  assert.deepEqual(byClock.winners,['B']);
  // Same moving mass and the same flight. A pad costs $35 more than a brake kit.
  const dear={...leap,pads:4,brakes:2},cheap={...leap,pads:3,brakes:3};
  const clockOnly={distance:0,speed:100,savings:0};
  const cost=contest([team('A',idle),team('B',dear),team('C',cheap),team('D',idle),team('E',idle)],10000,clockOnly);
  const [b2,c2]=['B','C'].map(id=>cost.table.find(r=>r.id===id));
  assert.equal(b2.best.points,c2.best.points);assert.equal(b2.best.time,c2.best.time);
  assert.ok(c2.best.cost<b2.best.cost);
  assert.deepEqual([c2.rank,b2.rank],[1,2]);
  // A wider gap wins an equal total whatever the clock says.
  const savings={distance:0,speed:0,savings:100};
  const wide=contest([team('A',idle),team('B',leap),team('C',idle,leap,35),team('D',idle),team('E',idle)],10000,savings);
  if(wide.table.find(r=>r.id==='C').final.ok){
    assert.deepEqual(wide.winners,['C']);
    assert.equal(wide.table.find(r=>r.id==='B').rank,2);
  }
});

test('identical attempts still share a place and the first-round board uses the same ladder',()=>{
  const r=contest([team('A',leap),team('B',leap),team('C',idle),team('D',idle),team('E',idle)]);
  assert.deepEqual(r.winners,['A','B']);
  assert.deepEqual(r.table.map(row=>row.rank),[1,1,null,null,null]);
  const slow={...leap,angle:50};
  const board=opening([{id:'A',first:slow},{id:'B',first:leap},{id:'C',first:idle},{id:'D',first:idle},{id:'E',first:idle}],10000,{distance:100,speed:0,savings:0}).board;
  assert.deepEqual(board.slice(0,2).map(row=>[row.id,row.rank]),[['B',1],['A',2]]);
  assert.equal(board[0].time,simulate(leap,30).clock);
});

test('the brief states the four rules in the numbers the solver uses',()=>{
  const text=brief();
  assert.match(text,/from 15 m to 180 m in steps of 5 m/);
  assert.match(text,/gap divided by 180 m/);
  assert.match(text,/landing line\*\* is painted 5 m into the pad/);
  assert.match(text,/stop line\*\* 35 m into the pad/);
  assert.match(text,/clock stops[^.]*landing line/i);
  assert.match(text,/time left on the 35-second clock divided by 35 seconds/);
  assert.match(text,/wider gap[^.]*shorter clock[^.]*lower cost/i);
  assert.doesNotMatch(text,/divided by 33|between 1 m and 35 m|Equal totals share a place\. If/);
});

test('the closing caption says which step of the ladder decided a level score',async()=>{
  const {sequence}=await import('../src/show.mjs');
  const slow={...leap,angle:50};
  const list=[team('A',idle),team('B',slow),team('C',leap),team('D',idle),team('E',idle)];
  const end=sequence(list,10000,{distance:100,speed:0,savings:0}).chapters.at(-1);
  assert.deepEqual(end.board.slice(0,2).map(r=>[r.id,r.rank]),[['C',1],['B',2]]);
  assert.equal(end.caption,'Level on points. C · Hopper wins on the shorter clock.');
});

// The solver has always let a flight dip below the ledges. The brief now says so,
// because a winged machine can dive through the canyon and climb out the far side.
test('a flight may dip below the ledges: only the water and the cliff faces end it',()=>{
  const dive={name:'Swift',cells:2,angle:22,wings:7,pads:1,pulses:[{at:40,duration:2,angle:149},{at:87,duration:21,angle:41}]};
  for(const hz of [120,240]){
    const r=simulate(dive,180,10000,hz);
    assert.equal(r.outcome,'safe',hz+' Hz');
    assert.ok(Math.min(...r.frames.map(f=>f.y))<-30,'this flight goes more than 30 m below the ledges');
  }
  const wall=simulate({name:'Low',cells:3,angle:45,pads:2},30);
  assert.equal(wall.outcome,'cliff');
  assert.ok(wall.last.y<0&&wall.last.x>=30-FIELD.half,'below ledge height within 1 m of the far rim');
  const water=simulate({name:'Roller',drive:1},30);
  assert.equal(water.outcome,'fall');
  assert.ok(water.last.y<=-FIELD.drop);
  const text=brief();
  assert.match(text,/Dropping below the ledges does not end the attempt by itself/);
  assert.match(text,/water, 150 m below the ledges/);
  assert.match(text,/below ledge height within 1 m of the far rim/);
});
