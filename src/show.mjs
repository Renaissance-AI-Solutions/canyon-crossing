import {contest,opening} from './contest.mjs';
import {CATALOG} from './catalog.mjs';

// Interpolate recorded states only, keeping the solver's exact event frames.
// Frame timestamps have six decimals, so an exact recorded seek can be just
// short of its nominal 30 Hz index. Search by timestamp, not by multiplication.
export function frameAt(run,time){
  const frames=run.frames;
  if(time<=0)return frames[0];
  if(time>=run.time)return run.last;
  let low=0,high=frames.length-1;
  while(high-low>1){
    const mid=(low+high)>>1;
    if(frames[mid].t>time)high=mid;else low=mid;
  }
  const a=frames[low],b=frames[high];
  if(a.t===time)return a;
  const f={...a,t:time},p=(time-a.t)/(b.t-a.t);
  for(const k of ['x','y','vx','vy','length'])f[k]=a[k]+(b[k]-a[k])*p;
  return f;
}
function describe(kit,old){
  const parts=[],d=kit.design,prev=old?.design;
  for(const [k,item] of Object.entries(CATALOG)){
    if(d[k]=== (prev?.[k]??0))continue;
    const n=d[k]-(prev?.[k]??0);
    parts.push((old&&n>0?'+':'')+n+' '+item.label.toLowerCase()+(Math.abs(n)===1?'':'s'));
  }
  if(d.cells&&d.angle!==prev?.angle)parts.push('Launch at '+d.angle+'°');
  if(!old||JSON.stringify(prev.pulses)!==JSON.stringify(d.pulses)){
    if(d.pulses.length)parts.push('Fan for '+(d.pulses.reduce((s,p)=>s+p.duration,0)/10).toFixed(1)+' s at '+d.pulses.map(p=>p.angle+'°').join(' / '));
    else if(old&&prev.pulses.length)parts.push('Remove fan');
  }
  return parts.length?parts.join('  ·  '):old?'Same hardware and settings':'Robot and carrier only';
}
export function sequence(entries,budget,mix){
  const official=contest(entries,budget,mix);
  const first=opening(entries.map(({id,first})=>({id,first})),budget,mix);
  const chapters=[];
  const lookup=id=>official.table.find(row=>row.id===id);
  const slot=id=>entries.findIndex(row=>row.id===id);
  let duration=0;
  function add(info,seconds){
    const start=duration;
    duration=Math.round((duration+seconds)*1e6)/1e6;
    chapters.push({...info,start,end:duration});
  }
  function addRun(id,round,n){
    const row=lookup(id);
    const run=round===1?row.first:row.final;
    const intro=round===1?(n===0?6.6:2):2.8;
    const rate=run.time>22?4:run.time>11?2:1;
    const details=describe(run.bill,round===2?row.first.bill:null);
    const saved=round===2&&row.best?.round===1?row.first.score.points:null;
    add({kind:'run',id,index:slot(id),round,n,run,intro,details,rate,saved},intro+run.time/rate+2.6);
  }
  entries.forEach(({id},n)=>addRun(id,1,n));
  const board=first.board.map(row=>({...row,index:slot(row.id),name:first.reports[row.id].bill.design.name}));
  add({kind:'half',board},5.5);
  // The opening leaderboard sets the order. No look-ahead to the final winner.
  [...board].reverse().forEach(({id},n)=>addRun(id,2,n));
  const scored=official.table.map(({id,rank,best,first,final})=>{
    const r=best?.round===2?final:first;
    return {id,index:slot(id),rank,name:r.bill.design.name,gap:best?.gap??null,
      points:best?.points??0,score:best,spent:best?r.bill.total:null,time:best?.time??null};
  });
  const [a,b]=scored;
  let caption=a.rank===null?'No safe landings. The canyon wins.':
    b.rank===1?'Shared first place':'Highest safe score wins';
  if(a.rank===1&&b.rank===2&&a.points===b.points){
    const why=a.gap!==b.gap?'the wider gap':a.time!==b.time?'the shorter clock':'the lower cost';
    caption='Level on points. '+a.id+' · '+a.name+' wins on '+why+'.';
  }else if(a.rank===1&&b.rank===2&&a.gap===b.gap&&a.spent<b.spent&&a.time>b.time){
    const label=row=>row.id+' · '+row.name;
    caption='At '+a.gap+' m, '+label(a)+' saved $'+(b.spent-a.spent).toLocaleString('en-US')+
      ' versus '+label(b)+' and took '+(a.time-b.time).toFixed(2)+' s longer.';
  }
  add({kind:'finish',board:scored,caption},7);
  return {chapters,duration,budget:official.budget,weights:official.weights};
}
export function cueAt(show,seconds){
  const chapter=show.chapters.find(c=>c.end>seconds)??show.chapters.at(-1);
  if(chapter.kind!=='run')return {chapter,phase:chapter.kind};
  if(chapter===show.chapters[0]&&seconds<3.2)return {chapter,time:0,phase:'rules'};
  const t=(seconds-chapter.start-chapter.intro)*chapter.rate;
  const time=Math.min(chapter.run.time,Math.max(0,t));
  return {chapter,time,phase:t<0?'kit':t<chapter.run.time?'action':'result'};
}

const ease=(t,a,b)=>{
  const p=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return p*p*(3-2*p);
};
// The same camera state must be available after a seek or during a live run.
// Animate a camera in world space, keeping the vehicle in frame throughout.
export function cameraAt(show,seconds){
  const {chapter:c}=cueAt(show,seconds);
  if(!c.run)return {opacity:ease(seconds,c.start,c.start+.52)};
  const launch=c.start+c.intro;
  const establish=c.start===0?1-ease(seconds,2.05,3.75):0;
  const kit=(1-establish)*(1-ease(seconds,launch-.88,launch));
  const received=c.run.events.find(e=>e.type==='arrival');
  const showLanding=received||['lip','impact','overrun','cliff'].includes(c.run.outcome);
  const contact=launch+(received?.t??c.run.time)/c.rate;
  const follow=showLanding?ease(seconds,Math.max(launch,contact-.39),contact+.59):0;
  return {establish,kit,follow};
}
