import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {sequence} from '../src/show.mjs';
const url=new URL('../src/sound.mjs',import.meta.url);
const {soundPlan}=existsSync(url)?await import(url):{};
const show=sequence(JSON.parse(readFileSync(new URL('../examples/pilot.json',import.meta.url))));
test('effects follow each replay clock and a failed run never plays a success cue',()=>{
  const events=soundPlan(show);
  assert.ok(events.length>20);
  assert.equal(events.filter(e=>e.key==='chime').length,show.chapters.filter(c=>c.run?.ok).length);
  assert.ok(events.every(e=>e.at>=0&&e.at<show.duration&&e.volume>0&&e.volume<1));
  for(const c of show.chapters.filter(c=>c.run)){
    const cues=events.filter(e=>e.at>=c.start&&e.at<c.end);
    const verdict=cues.find(e=>e.kind==='verdict');
    assert.equal(verdict.key,c.run.ok?'chime':'impact');
    assert.ok(Math.abs(verdict.at-(c.start+c.intro+c.run.time/c.rate))<.001);
    const launch=c.run.events.find(e=>e.type==='release');
    const fx=cues.find(e=>e.kind==='release');
    assert.ok(Math.abs(fx.at-(c.start+c.intro+launch.t/c.rate))<.001);
  }
});
