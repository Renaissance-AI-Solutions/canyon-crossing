import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const uri=new URL('../src/score.mjs',import.meta.url);
const {award,weights,DEFAULT_WEIGHTS}=existsSync(uri)?await import(uri):{};
// `clock` is the scored time at the landing line. `time` is when the attempt ended.
const run={ok:true,gap:45,time:19,clock:13,bill:{budget:10000,balance:4000}};
test('100 points across range, elapsed time and the fraction of the budget saved',()=>{
  assert.deepEqual(DEFAULT_WEIGHTS,{distance:50,speed:30,savings:20});
  assert.deepEqual(award(run),{distance:12.5,speed:18.86,savings:8,points:39.36});
  assert.deepEqual(award({...run,ok:false}),{distance:0,speed:0,savings:0,points:0});
  assert.equal(award({...run,bill:{budget:20000,balance:8000}}).savings,8);
  assert.equal(award({...run,clock:35}).speed,0);
  assert.equal(award({...run,clock:0}).speed,30);
  assert.equal(award({...run,gap:180}).distance,50);
  assert.equal(award({...run,gap:60}).distance,16.67);
});
test('round each displayed item to hundredths, then add with no hidden tiebreak',()=>{
  assert.deepEqual(award({...run,gap:50,clock:21.175,bill:{budget:10000,balance:2000}}),
    {distance:13.89,speed:11.85,savings:4,points:29.74});
});
test('allow zero allocations but reject negative, fractional, missing, excess or wrong-total allocations',()=>{
  assert.equal(award(run,{distance:100,speed:0,savings:0}).points,25);
  assert.deepEqual(weights({distance:15,speed:20,savings:65}),{distance:15,speed:20,savings:65});
  for(const bad of [null,[],{distance:34,speed:34,savings:33},{distance:'50',speed:30,savings:20},
    {distance:100,speed:1,savings:-1},{distance:49.9,speed:30.1,savings:20},{distance:100},
    {distance:50,speed:30,savings:20,bonus:10}])assert.throws(()=>weights(bad),RangeError);
});
