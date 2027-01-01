import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const url = new URL('../src/catalog.mjs', import.meta.url);
const {quote} = existsSync(url) ? await import(url) : {};
const d={name:'No. 3',deck:16,braces:1,drive:1};
test('a priced bridge carries the motor but leaves the heavy road behind',()=>{
  assert.equal(typeof quote,'function','need a common pricing function');
  const q=quote(d);
  assert.equal(q.total,5200);
  assert.equal(q.mass,102);
  assert.equal(q.balance,4800);
  assert.equal(q.items.reduce((sum,it)=>sum+it.cost,0),5200);
});
test('exact cap allowed and a dollar short blocked',()=>{
  assert.equal(quote(d,5200).ok,true);
  assert.equal(quote(d,5199).ok,false);
  assert.equal(quote(d,5199).balance,-1);
  for(const cap of [NaN,Infinity,0,1.5,'10000',-500])assert.throws(()=>quote(d,cap),/budget/i);
});
test('a launcher is billed once, each purchased charge adds energy',()=>{
  const q=quote({name:'Launch',cells:5,angle:45,pads:3,brakes:2});
  assert.equal(q.total,6605);assert.equal(q.mass,100);
  assert.equal(q.launchEnergy,20000);
  assert.equal(q.energyLimit,11400);
});
test('single fan, two timed firings, all fuel and mass charged',()=>{
  const q=quote({name:'Sky',pulses:[{at:0,duration:10,angle:75},{at:10,duration:5,angle:150}]});
  assert.equal(q.total,3200);assert.equal(q.mass,114);
  assert.equal(quote({name:'X',wings:2}).mass,102);
});
test('no free parts, hidden prices, spoofed names or illegal pulse timing',()=>{
  for(const bad of [null,[],{...d,name:''},{...d,name:'  '},{...d,name:'<svg>'},{...d,price:-1},{...d,deck:-1},{...d,drive:true},{...d,angle:121},{...d,braces:0.1},{...d,deck:0},{...d,deck:'4'},{...d,cells:Infinity},{...d,brakes:NaN},{...d,pulses:{}},{...d,pulses:[{at:0,duration:5,angle:77},{at:4,duration:6,angle:61}]},{...d,pulses:[{at:0,duration:0,angle:0}]},{...d,pulses:[{at:0,duration:1,angle:90,power:5000}]}]) assert.throws(()=>quote(bad),RangeError);
});
test('quoting cannot silently change a competitor design',()=>{
  const raw=structuredClone(d);
  const first=quote(raw);first.design.name='changed';
  assert.deepEqual(raw,d);assert.deepEqual(quote(quote(d).design),quote(d));
});
test('the shop admits a full-span bridge exactly at the common cap',()=>{
  const q=quote({name:'Long span',drive:1,deck:30,braces:5});
  assert.equal(q.total,10000);assert.ok(q.ok);
  assert.equal(quote({...q.design,brakes:1}).ok,false);
});
