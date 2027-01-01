import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {contest} from '../src/contest.mjs';
import {simulate} from '../src/sim.mjs';
const url=new URL('../src/show.mjs',import.meta.url);
const {sequence,frameAt,cueAt,cameraAt}=existsSync(url)?await import(url):{};
const pilots=JSON.parse(readFileSync(new URL('../examples/pilot.json',import.meta.url),'utf8'));

test('ten computed replays in two rounds with an opening table and a final reveal',()=>{
  const s=sequence(pilots);
  const runs=s.chapters.filter(c=>c.kind==='run');
  assert.equal(s.chapters.length,12);
  assert.deepEqual(runs.map(c=>c.round),[1,1,1,1,1,2,2,2,2,2]);
  assert.deepEqual(runs.slice(0,5).map(c=>c.run.gap),[30,30,30,30,30]);
  assert.equal(s.chapters[5].kind,'half');
  assert.equal(s.chapters[5].board[0].name,'Sunbird');
  assert.equal(s.chapters[5].board[0].points,44.19);
  assert.equal(s.chapters.at(-1).kind,'finish');
  assert.equal(s.chapters.at(-1).board[0].points,45.49);
  assert.equal(s.chapters.at(-1).board[0].id,contest(pilots).winners[0]);
  assert.deepEqual(runs.slice(5).map(c=>c.id).sort(),pilots.map(r=>r.id));
  assert.equal(runs.at(-1).id,s.chapters[5].board[0].id);
  assert.equal(s.chapters[0].start,0);
  for(const [i,c] of s.chapters.entries()){
    assert.equal(i?s.chapters[i-1].end:0,c.start);
    assert.ok(c.end>c.start);
    assert.equal(cueAt(s,c.start).chapter,c);
    if(c.kind==='run'){
      assert.ok(c.details.length>0);
      const preview=cueAt(s,c.start+c.intro/2);
      assert.equal(preview.phase,'kit');assert.equal(preview.time,0);
      const t=cueAt(s,c.start+c.intro+c.run.time*.5/c.rate);
      assert.equal(t.phase,'action');assert.ok(Math.abs(t.time-c.run.time/2)<1e-6);
      const verdict=cueAt(s,c.end-.05);
      assert.equal(verdict.phase,'result');assert.equal(verdict.time,c.run.time);
    }
  }
  assert.equal(cueAt(s,Infinity).chapter.kind,'finish');
  assert.equal(cueAt(s,-10).chapter,s.chapters[0]);
});
test('scoring changes the show and the final podium but never rewrites measured motion',()=>{
  const a=sequence(pilots),b=sequence(pilots,10000,{distance:100,speed:0,savings:0});
  assert.equal(b.chapters.at(-1).board[0].name,'Switchback');
  assert.deepEqual(a.chapters[0].run.frames,b.chapters[0].run.frames);
  assert.throws(()=>sequence(pilots,4100),/budget/);
  const all=pilots.map(e=>({...e,first:{name:'Blank'},final:{name:'Blank'}}));
  assert.ok(sequence(all).chapters.at(-1).board.every(c=>c.rank===null));
});
test('continuous playback, seeks and frame stepping agree on exact endpoints and velocities',()=>{
  const r=simulate(pilots[0].first);
  assert.deepEqual(frameAt(r,0),r.frames[0]);
  assert.deepEqual(frameAt(r,-1),r.frames[0]);
  assert.deepEqual(frameAt(r,r.time),r.last);
  assert.deepEqual(frameAt(r,r.time+.1),r.last);
  for(const i of [1,2,3,4,6,11,60,61,r.frames.length-2]){
    const a=r.frames[i],b=r.frames[i+1];
    assert.deepEqual(frameAt(r,a.t),a);
    const mid=frameAt(r,(a.t+b.t)*.5);
    assert.ok(Math.abs(mid.x-(a.x+b.x)/2)<.00001);
    assert.ok(Math.abs(mid.vy-(a.vy+b.vy)/2)<.00001);
  }
});

test('opening explains the goal and the closing comparison comes from the visible ranking',()=>{
  const s=sequence(pilots);
  assert.equal(cueAt(s,0).phase,'rules');
  assert.equal(cueAt(s,3.25).phase,'kit');
  assert.match(s.chapters.at(-1).caption,/Kestrel.*885.*1\.08 s/);
  const other=sequence(pilots,10000,{distance:100,speed:0,savings:0});
  assert.doesNotMatch(other.chapters.at(-1).caption,/Kestrel/);
});

test('camera pulls out before launch, follows the landing, and never jumps within a crossing',()=>{
  const s=sequence(pilots);
  assert.equal(cameraAt(s,0).establish,1);
  for(const c of s.chapters.filter(c=>c.run)){
    const action=c.start+c.intro;
    assert.equal(cameraAt(s,action-.93).kit,1);
    assert.equal(cameraAt(s,action).kit,0);
    assert.equal(cameraAt(s,c.end-.1).follow,1);
    let last=cameraAt(s,c.start);
    for(let t=c.start;t<c.end;t+=1/30){
      const cur=cameraAt(s,t);
      for(const k of ['kit','follow','establish']){
        assert.ok(cur[k]>=0&&cur[k]<=1);
        assert.ok(Math.abs(cur[k]-last[k])<.09);
      }
      last=cur;
    }
  }
  const half=s.chapters[5];
  assert.equal(cameraAt(s,half.start).opacity,0);
  assert.equal(cameraAt(s,half.start+1).opacity,1);
});

test('seeking a release, arrival or stop sees the exact state after the event, even between frames',()=>{
  for(const p of pilots)for(const [d,g] of [[p.first,30],[p.final,p.gap]]){
    const r=simulate(d,g);
    const times=r.frames.map(f=>f.t);
    assert.ok(times.every((t,i)=>!i||times[i-1]<t));
    for(const {type,...state} of r.events.filter(e=>['release','arrival','stop'].includes(e.type))){
      assert.deepEqual(frameAt(r,state.t),state,p.id+' '+type+' at '+state.t);
    }
  }
});

test('the deciding comparison identifies builders when several machines share a name',()=>{
  const named=structuredClone(pilots);
  for(const e of named){e.id='team-'+e.id;e.first.name='Scout';e.final.name='Scout';}
  const podium=sequence(named).chapters.at(-1);
  assert.match(podium.caption,/team-03.*Scout.*team-04.*Scout/);
});
