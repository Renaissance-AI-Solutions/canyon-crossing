import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const uri=new URL('../src/contest.mjs',import.meta.url);
const {contest,opening,prepareContest}=existsSync(uri)?await import(uri):{};
const jump={name:'Jump',cells:5,pads:3,brakes:2};
const base={name:'Bridge',deck:15,braces:1,drive:1};
const idle={name:'Idle'};
const team=(id,first=idle,final=idle,gap=30)=>({id,first,final,gap});
function entries(){return [team('A',jump,jump,60),team('B',base),team('C'),team('D'),team('E')];}
test('first attempt counts after failed gamble and the better weighted score decides',()=>{
  assert.equal(typeof contest,'function');
  const r=contest(entries());
  assert.deepEqual(r.winners,['A']);assert.equal(r.table[0].best.round,1);
  assert.equal(r.table[0].best.gap,30);assert.ok(!r.table[0].final.ok);
  assert.equal(r.table[1].id,'B');
});
test('distance-only scoring rewards the widest, exact ties are shared independent of ordering',()=>{
  const distanceOnly={distance:100,speed:0,savings:0};
  const group=entries();
  group[2]=team('C',idle,{...base,deck:20,braces:2},40);
  assert.deepEqual(contest(group,10000,distanceOnly).winners,['C']);
  group[4]={...group[2],id:'E'};
  assert.deepEqual(contest(group,10000,distanceOnly).winners,['C','E']);
  assert.deepEqual(contest(group.reverse(),10000,distanceOnly).winners,['C','E']);
});
test('all misses give the canyon the victory without inventing a partial score',()=>{
  const failed=Array.from('ABCDE',id=>team(id));
  const r=contest(failed);assert.deepEqual(r.winners,[]);
  assert.ok(r.table.every(row=>row.best===null && row.rank===null));
});
test('five distinct ids, legal gap, equal budget and no supplied score',()=>{
  const e=entries();assert.throws(()=>contest(e.slice(0,4)),RangeError);
  for (const changed of [{id:'E'},{id:'<x>'},{gap:42},{first:{...jump,price:0}},{points:50},{gap:'45'}]){
    const c=entries();Object.assign(c[0],changed);assert.throws(()=>contest(c),RangeError);
  }
  assert.throws(()=>contest(e,2000),RangeError);
});
test('first report can be issued alone without disclosing a rival design',()=>{
  const group=entries().map(({id,first})=>({id,first}));
  const r=opening(group);
  assert.equal(r.board[0].id,'A');assert.equal(r.board[0].gap,30);
  assert.equal(r.board[4].gap,null);
  assert.equal(JSON.stringify(r.board).includes('cells'),false);
  assert.equal(JSON.stringify(r.reports.A).includes('Bridge'),false);
  assert.equal(r.reports.A.bill.design.name,'Jump');
  assert.ok(r.reports.A.frames.length>30);
});

test('savings and speed change the order without changing an attempt or its measured time',()=>{
  const group=entries();
  const a=contest(group,10000,{distance:0,speed:100,savings:0});
  const b=contest(group,10000,{distance:0,speed:0,savings:100});
  assert.deepEqual(a.winners,['A']);assert.deepEqual(b.winners,['B']);
  assert.equal(b.table[0].best.points,50);
  assert.equal(b.table[0].best.points,b.table[0].first.score.points);
  assert.deepEqual(a.table[0].first.frames,b.table[1].first.frames);
  const opened=opening(group.map(({id,first})=>({id,first})),10000,b.weights);
  assert.deepEqual(opened.board[0],{id:'B',rank:1,gap:30,time:b.table[0].first.clock,points:50});
  assert.equal(opened.reports.B.score.points,50);
  assert.equal(opened.board[4].points,0);
});
test('safe zero still wins over a fail, equal points share place and leave a gap in ranks',()=>{
  const group=entries();
  group[0].first=base;group[0].final=idle;
  const r=contest(group,5000,{distance:0,speed:0,savings:100});
  assert.deepEqual(r.winners,['A','B']);
  assert.equal(r.table[0].best.points,0);
  assert.equal(r.table[2].rank,null);assert.equal(r.table[2].first.score.points,0);
  group[2].first=jump;
  const cost=contest(group,10000,{distance:0,speed:0,savings:100});
  assert.deepEqual(cost.table.map(r=>r.rank),[1,1,3,null,null]);
});
test('keep the better scoring round even if a later successful run goes further',()=>{
  const group=entries();
  group[0].final={...base,deck:20,braces:2};group[0].gap=40;
  const fast=contest(group,10000,{distance:0,speed:100,savings:0});
  assert.ok(fast.table[0].final.ok);assert.equal(fast.table[0].best.round,1);
  const far=contest(group,10000,{distance:100,speed:0,savings:0});
  assert.equal(far.table[0].best.round,2);
});

test('adjusting points on the board reuses traces and matches a fresh evaluation',()=>{
  const score=prepareContest(entries(),10000);
  const base=score(),mix={distance:33,speed:23,savings:44};
  const changed=score(mix);
  assert.deepEqual(changed,contest(entries(),10000,mix));
  for(const a of base.table){
    const b=changed.table.find(r=>r.id===a.id);
    assert.strictEqual(a.first.frames,b.first.frames);
    assert.strictEqual(a.final.frames,b.final.frames);
  }
  assert.deepEqual(base,contest(entries()));
});
