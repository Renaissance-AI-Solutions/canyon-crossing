import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {opening,scoredTrial} from '../src/contest.mjs';
import {feedback,explain} from '../src/feedback.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const call=(args,object)=>spawnSync(process.execPath,['tools/run.mjs',...args],{cwd:root,encoding:'utf8',input:JSON.stringify(object),maxBuffer:8*1024*1024});
const sample=JSON.parse(readFileSync(root+'examples/pilot.json'));
const first=sample.map(({id,first})=>({id,first}));

test('a private report shows its owner, the measured run and the shared board, and no rival',()=>{
  const {board,reports}=opening(first);
  const text=feedback(reports['03'],board,'03');
  assert.match(text,/^## Your first attempt · 30 m gap/);
  assert.match(text,/\*\*Safe crossing\.\*\*/);
  assert.match(text,/Score 43\.28 points: 8\.33 distance \+ 27\.15 speed \+ 7\.80 savings\. Clock 3\.33 s at the landing line\. The attempt ended at 7\.59 s, after the 2-second stop\./);
  assert.match(text,/the far rim is x = 30, the landing line is x = 35 and the stop line is x = 65/);
  assert.match(text,/\| landing line, clock stops \| 3\.33 \| 35\.00 \| \d+\.\d\d \|/);
  assert.match(text,/"name":"Kestrel"/);assert.match(text,/Spent \$6,100 of \$10,000\. Unspent \$3,900\. Moving mass 127\.2 kg/);
  assert.match(text,/\| touch · \d+\.\d\d kJ \|/);
  // every rival is anonymous: no ids, names or purchases
  for(const other of sample.filter(r=>r.id!=='03')){
    assert.ok(!text.includes(other.first.name),other.first.name);
    assert.ok(!new RegExp('\\| '+other.id+' \\|').test(text));
  }
  assert.equal(text.match(/\| You \|/g).length,1);
  assert.equal(text.match(/\| Another builder \|/g).length,4);
  assert.match(text,/\| 1 \| Another builder \| 30 m \| 2\.26 s \| 44\.19 \|/);
  assert.match(text,/\| – \| Another builder \| missed \| – \| 0\.00 \|/);
  // the motion table ends on the solver's own last state and stays prompt-sized
  const rows=text.split('Measured motion')[1].split('## Standings')[0].split('\n').filter(l=>/^\| \d/.test(l));
  assert.ok(rows.length>10&&rows.length<=66);
  assert.ok(rows.at(-1).startsWith('| '+reports['03'].time.toFixed(2)+' |'));
  assert.ok(text.length<9000,'report is '+text.length+' characters');
});
test('every way to miss is explained with the number that decided it',()=>{
  const why=(d,gap=30)=>{const r=scoredTrial({name:'T',...d},gap);return r.outcome+': '+explain(r);};
  assert.match(why({cells:5,angle:45,brakes:2}),/^impact: Touched down with \d+\.\d\d kJ .* can absorb 2\.40 kJ\.$/);
  assert.match(why({cells:7,angle:45,pads:4}),/^overrun: Still moving at \d+\.\d m\/s/);
  assert.match(why({cells:12,angle:40},15),/^overrun: The centre passed the stop line before a legal landing\.$/);
  assert.match(why({deck:15,drive:1}),/^buckled: Bending load reached \d+\.\d\d kN·m with \d+\.\d m of deck out .* allows 45\.00 kN·m\.$/);
  assert.match(why({cells:4,angle:41,pads:6}),/^lip: Came down at x = 29\.09 m, 5\.91 m short of the landing line\.$/);
  // On the pad, 3.1 m in: solid ground, and still short of the line.
  assert.match(why({cells:5,angle:30,pads:2,brakes:2}),/^lip: Came down at x = 33\.06 m, 1\.94 m short of the landing line\.$/);
  assert.match(why({pads:6,pulses:[{at:0,duration:24,angle:50},{at:24,duration:26,angle:140}]}),/^overrun: Rolled back over the landing line after touchdown\.$/);
  assert.match(why({deck:3,drive:1,pulses:[{at:30,duration:4,angle:60},{at:34,duration:10,angle:150}]}),/^cliff: Struck the near side \d+\.\d m below the rim\.$/);
  assert.match(why({cells:3,angle:45,pads:2}),/^cliff: Reached the far wall \d+\.\d m below the rim\.$/);
  assert.match(why({drive:1}),/^fall: Lost support and fell into the canyon/);
  assert.match(why({pulses:[{at:0,duration:30,angle:180}]}),/^fall: Went more than 17 m behind the start/);
  assert.match(why({}),/^timeout: Not at rest between the two lines for 2 seconds when the 35 seconds ran out/);
  assert.match(why({deck:15,braces:1,drive:1}),/^safe: Crossed 30 m and held still, with \d+\.\d m of pad left/);
  const miss=feedback(scoredTrial({name:'T',cells:5,angle:45,brakes:2},30),null,'x','Practice');
  assert.match(miss,/Score 0\.00 points\. The attempt ended at \d+\.\d\d s\. The centre had passed the landing line at \d+\.\d\d s\./);assert.ok(!miss.includes('Standings'));
});
test('the host prints one report from the locked first-round record only',()=>{
  const record=JSON.parse(call(['lock','-'],first).stdout);
  const r=call(['feedback','-','--id','05'],record);
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stdout,feedback(opening(first).reports['05'],opening(first).board,'05'));
  assert.match(r.stdout,/\*\*Hard landing\.\*\*/);assert.ok(!r.stdout.includes('Kestrel'));
  assert.equal(call(['feedback','-'],record).status,2);
  assert.equal(call(['feedback','-','--id','99'],record).status,2);
  assert.equal(call(['feedback','-','--id','05'],first).status,2);
  record.entries[4].first.pads=6;
  assert.equal(call(['feedback','-','--id','05'],record).status,2);
});

test('the brief states the rules a builder cannot guess: name characters, exact-length decks, take-off, the back limit',async()=>{
  const {brief}=await import('../src/brief.mjs');
  const {quote}=await import('../src/catalog.mjs');
  const {simulate}=await import('../src/sim.mjs');
  const text=brief();
  const listed=text.match(/letters, numbers, spaces and (\S(?: \S)*) only\./);
  assert.ok(listed,'the brief lists the punctuation a name may use');
  const marks=listed[1].split(' ');
  assert.deepEqual(marks.sort(),['.','_',"'",'+','-'].sort());
  for(const mark of marks)assert.equal(quote({name:'A'+mark+'1'}).design.name,'A'+mark+'1');
  for(const mark of '!&,:;()/#"<>*')assert.throws(()=>quote({name:'A'+mark+'1'}),RangeError,mark);
  assert.match(text,/A deck at least as long as the gap is a complete bridge\./);
  assert.equal(simulate({name:'Exact',deck:15,braces:1,drive:1},30).ok,true);
  assert.match(text,/You leave the ground when the upward part of fan thrust plus lift exceeds your weight, or where supported ground ends\./);
  assert.equal(simulate({name:'Hop',pads:6,pulses:[{at:0,duration:5,angle:90}]},30).peak>.5,true);
  assert.equal(simulate({name:'Push',pads:6,pulses:[{at:0,duration:5,angle:20}]},30).events.some(e=>e.type==='touch'),false);
  assert.match(text,/more than 17 m behind the start/);
  assert.equal(simulate({name:'Back',pulses:[{at:0,duration:30,angle:180}]},30).last.x<-18,true);
});
