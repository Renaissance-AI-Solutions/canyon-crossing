import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {award} from '../src/score.mjs';
const url=new URL('../src/sim.mjs',import.meta.url);
const {simulate}=existsSync(url)?await import(url):{};
const deck={name:'Folding road',deck:16,braces:1,drive:1};
const leap={name:'Hopper',cells:5,angle:45,pads:3,brakes:2};
test('the robot can drive a fully deployed road, settle and clear the edge',()=>{
  assert.equal(typeof simulate,'function','need the simulator');
  const r=simulate(deck,30);
  assert.equal(r.ok,true);assert.equal(r.outcome,'safe');
  assert.ok(r.last.x>=31 && r.last.x<=65 && r.last.vx===0 && r.last.y===0);
  const stop=r.events.find(e=>e.type==='stop');
  assert.ok(Math.abs(r.time-stop.t-2)<.01);
  assert.equal(r.frames[0].length,0);assert.equal(r.last.length,32);
  assert.ok(r.events.find(e=>e.type==='release').t>5.3);
});
test('an unbraced bridge fails even if the design buys enough length',()=>{
  const r=simulate({...deck,braces:0},30);
  assert.equal(r.outcome,'buckled');assert.ok(r.last.length<30);
  assert.ok(!r.ok && r.last.x<0);
});
test('fallen short, lethal shock, overrunning the pad and idling all fail',()=>{
  assert.equal(simulate({...leap,cells:2},30).ok,false);
  assert.equal(simulate({...leap,pads:0},30).outcome,'impact');
  assert.equal(simulate({...leap,brakes:0,cells:7,pads:4},30).outcome,'overrun');
  const r=simulate({name:'Stationary'},30);
  assert.equal(r.outcome,'timeout');assert.equal(r.time,35);assert.ok(!r.ok);
});
test('a valid jump starts at the paid energy and cannot clear an arbitrarily wider gap',()=>{
  const r=simulate(leap,30);
  assert.equal(r.ok,true);
  const launch=r.events.find(e=>e.type==='release');
  assert.ok(Math.abs(Math.hypot(launch.vx,launch.vy)-20)<.00001);
  assert.ok(r.peak>8 && r.peak<10.5);assert.ok(r.touchdown>=31);
  assert.ok(!simulate(leap,50).ok);
});
test('buying too much or requesting invalid gaps never yields a scored run',()=>{
  for(const bad of [0,14,16,61,185,NaN,Infinity,'30']) assert.throws(()=>simulate(deck,bad),RangeError);
  assert.throws(()=>simulate(deck,30,5199),/budget/i);
  assert.equal(simulate(deck,30,5200).ok,true);
});
test('an identical design reproduces its trace without a clock or random seed',()=>{
  const r=simulate(leap,30);assert.deepEqual(r,simulate(leap,30));
  assert.deepEqual(r.last,r.frames.at(-1));
  for(let i=1;i<r.frames.length;i++) assert.ok(r.frames[i].t>r.frames[i-1].t);
});
test('fan timing changes the flight and a finer integration agrees',()=>{
  const boost={...leap,cells:3,pulses:[{at:1,duration:4,angle:70}]};
  const r=simulate(boost,30);
  assert.ok(r.peak>simulate({...boost,pulses:[]},30).peak+3);
  const fine=simulate(boost,30,10000,240);
  assert.equal(r.outcome,fine.outcome);
  assert.ok(Math.abs(fine.peak-r.peak)<.15);
  assert.ok(Math.abs(fine.time-r.time)<.15);
});
test('a bridge cut short loses its moving load, wings change the flight',()=>{
  const r=simulate({...deck,deck:10},30);
  assert.ok(!r.ok && r.last.y<0);
  assert.notEqual(simulate({...leap,wings:2},30).peak,simulate(leap,30).peak);
});
test('surviving the same jump still requires enough braking distance',()=>{
  const load={...leap,cells:7,brakes:0};
  const before=simulate(load,30);
  assert.ok(before.impact>before.bill.energyLimit);
  const after=simulate({...load,pads:4},30);
  assert.ok(after.impact<after.bill.energyLimit);
  assert.ok(after.last.vx>0 && after.last.x>65);
  assert.equal(simulate({...load,pads:4,brakes:3},30).ok,true);
});
test('a bridge can compete at maximum range but needs its reinforcement',()=>{
  const road={name:'Long span',deck:30,drive:1,braces:5};
  assert.equal(simulate(road,60).outcome,'safe');
  assert.equal(simulate({...road,braces:4},60).outcome,'buckled');
});

test('the last supported part of a rolling step loads a cantilever all the way to its tip',()=>{
  const d={name:'Jump',deck:9,drive:1,wings:3,pads:2,pulses:[{at:46,duration:10,angle:70}]};
  for(const hz of [120,240]){
    const r=simulate(d,30,10000,hz);
    assert.equal(r.outcome,'buckled',hz+' Hz, max moment '+r.maxLoad);
    assert.equal(r.maxLoad,45027.9);
    assert.equal(r.last.x,18);
    assert.equal(award(r).points,0);
    const safe=simulate({...d,braces:1},30,10000,hz);
    assert.equal(safe.maxLoad,r.maxLoad);
    assert.ok(safe.ok);
  }
});

test('the far stop line also ends a flight, even if a reverse pulse could carry it back',()=>{
  const d={name:'Return',cells:8,angle:30,pads:6};
  for(const hz of [120,240]){
    const r=simulate({...d,pulses:[{at:16,duration:36,angle:115}]},15,14000,hz);
    assert.equal(r.outcome,'overrun',hz+' Hz');
    assert.ok(r.last.y>0 && r.last.x>=50 && r.touchdown===null);
    assert.equal(award(r).points,0);
    const close=simulate({...d,pulses:[{at:14,duration:36,angle:118}]},15,14000,hz);
    const x=Math.max(...close.frames.map(f=>f.x));
    assert.ok(x>49.95 && x<=50 && close.ok);
    assert.ok(close.touchdown>close.last.x);
  }
});
