import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const call=(args,object)=>spawnSync(process.execPath,['tools/run.mjs',...args],{cwd:root,encoding:'utf8',input:JSON.stringify(object),maxBuffer:8*1024*1024});
const sample=JSON.parse(readFileSync(root+'examples/pilot.json'));
test('headless check, direct replay and five-entry pilot work offline',()=>{
  const q=call(['check','-'],sample[0].first);
  assert.equal(q.status,0,q.stderr);assert.equal(JSON.parse(q.stdout).balance,3895);
  const run=call(['trial','-','--trace'],sample[0].first);
  assert.equal(run.status,0,run.stderr);assert.equal(JSON.parse(run.stdout).outcome,'safe');
  assert.ok(JSON.parse(run.stdout).frames.length>20);
  const r=call(['contest','examples/pilot.json']);
  assert.equal(r.status,0,r.stderr);
  const table=JSON.parse(r.stdout).table;
  assert.equal(table.length,5);assert.equal(table[0].best.gap,45);assert.equal(table[0].best.points,45.49);assert.ok(!table[0].first.frames);
});
test('a private response only contains its owner and the shared board',()=>{
  const first=sample.map(({id,first})=>({id,first}));
  const r=call(['opening','-','--id','03'],first);
  assert.equal(r.status,0,r.stderr);
  assert.equal(JSON.parse(r.stdout).board.length,5);assert.ok(!r.stdout.includes('Sunbird'));
  assert.ok(r.stdout.includes('Kestrel'));
  assert.notEqual(call(['opening','-','--id','99'],first).status,0);
});
test('reject ambiguous arguments, missing files, bad design and low allowance',()=>{
  for(const args of [['trial','-','--budget','200'],['trial','-','--gap','44'],['contest','no.json'],['contest','-'],['check','-','--nonsense'],['trial','-','--budget','1e99'],['trial','-','--gap','15','--gap','20']]){
    const r=call(args,sample[0].first);assert.equal(r.status,2);assert.equal(r.stdout,'');assert.ok(r.stderr);
  }
});

test('score a workshop file as saved, then override the mix at the command line',()=>{
  const file={version:1,budget:10000,weights:{distance:100,speed:0,savings:0},entries:sample};
  const first=call(['contest','-'],file);
  assert.equal(first.status,0,first.stderr);
  assert.deepEqual(JSON.parse(first.stdout).winners,['02']);
  const edit=call(['contest','-','--weights','50,30,20'],file);
  assert.equal(edit.status,0,edit.stderr);
  assert.deepEqual(JSON.parse(edit.stdout).winners,['03']);
  const trial=call(['trial','-','--weights','0,0,100'],sample[0].first);
  assert.equal(trial.status,0,trial.stderr);
  assert.equal(JSON.parse(trial.stdout).score.points,38.95);
  for(const bad of ['10,10,10','1.5,30,68.5','10055','50,30,20,0','50,-1,51']){
    const v=call(['contest','-','--weights',bad],sample);
    assert.equal(v.status,2);assert.equal(v.stdout,'');
  }
  for(const bad of [{...file,version:2},{...file,points:100},{...file,weights:null},{...file,budget:'10000'}]){
    assert.equal(call(['contest','-'],bad).status,2);
  }
});

test('the contestant brief follows the active budget and weights without example answers',()=>{
  const r=call(['brief','--budget','8900','--weights','40,35,25']);
  assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/\$8,900/);
  assert.match(r.stdout,/40 points.*distance/i);assert.match(r.stdout,/35 points.*speed/i);
  assert.match(r.stdout,/25 points.*sav/i);
  assert.doesNotMatch(r.stdout,/Sunbird|Switchback|Firefly|Kestrel|Flat Iron|\$10,000/);
  const def=call(['brief']);assert.equal(def.status,0,def.stderr);
  assert.equal(def.stdout,readFileSync(root+'BRIEF.md','utf8'));
});
test('freeze the first designs and scoring before accepting five blind redesigns in any order',()=>{
  const first=sample.map(({id,first})=>({id,first}));
  const final=sample.map(({id,final,gap})=>({id,final,gap})).reverse();
  const r=call(['lock','-','--budget','9500','--weights','40,35,25'],first);
  assert.equal(r.status,0,r.stderr);
  const record=JSON.parse(r.stdout);
  assert.equal(record.budget,9500);
  assert.equal(record.weights.savings,25);
  const feedback=call(['opening','-','--id','02'],record);
  assert.equal(feedback.status,0,feedback.stderr);
  assert.ok(!feedback.stdout.includes('Kestrel'));assert.ok(feedback.stdout.includes('Switchback'));
  assert.equal(call(['opening','-','--weights','70,10,20'],record).status,2);
  const complete=call(['finish','-'],{record,redesigns:final});
  assert.equal(complete.status,0,complete.stderr);
  const kit=JSON.parse(complete.stdout);
  assert.deepEqual(kit.entries,sample);assert.equal(kit.budget,9500);
  assert.deepEqual(kit.weights,record.weights);
  assert.equal(call(['contest','-'],kit).status,0);
  for(const malformed of [final.slice(1),[final[0],...final.slice(0,4)],[{...final[0],first:first[2].first},...final.slice(1)],
      [{...final[0],id:'Z'},...final.slice(1)]]){
    assert.equal(call(['finish','-'],{record,redesigns:malformed}).status,2);
  }
  record.entries[0].first.name='Altered';
  assert.equal(call(['finish','-'],{record,redesigns:final}).status,2);
  assert.equal(call(['opening','-'],record).status,2);
});
