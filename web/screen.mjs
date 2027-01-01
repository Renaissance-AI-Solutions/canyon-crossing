import {frameAt,cueAt,sequence,cameraAt} from '../src/show.mjs';
import {REASONS,GAPS} from '../src/sim.mjs';
import {icon} from './marks.mjs';

const $=id=>document.getElementById(id);
const cash=n=>'$'+n.toLocaleString('en-US');
const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const txt=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value;};
const breakdown=(s,labels=false)=>['distance','speed','savings'].map(k=>
  '<span class="w-'+k+'">'+s[k].toFixed(2)+(labels?' '+k:'')+'</span>').join(' + ');
const key=w=>'<span class="w-distance">'+w.distance+' distance</span> · <span class="w-speed">'+w.speed+' speed</span> · <span class="w-savings">'+w.savings+' savings</span>';
function board(chapter,show,colours){
  const half=chapter.kind==='half',rows=chapter.board;
  const title=half?'First crossing':'Final scores';
  const caption=half?'One redesign each. Choose '+GAPS[0]+'–'+GAPS.at(-1)+' m. Keep the higher score.':chapter.caption;
  const html=rows.map(row=>{
    const result=row.rank===null?'No safe landing':row.gap+' m · '+row.time.toFixed(2)+' s'+(!half?' · '+cash(row.spent):'');
    return '<li style="--team:'+colours[row.index]+'" class="'+(row.rank===1?'winner':'')+'"><span>'+(row.rank??'–')+'</span>'+
     '<div><b>'+row.id+' · '+row.name+'</b><small>'+result+'</small></div>'+
     (half?'':'<div class="split">'+(row.score?breakdown(row.score):'')+'</div>')+
     '<strong>'+row.points.toFixed(2)+' <small>pts</small></strong></li>';
  }).join('');
  return '<div class="board-body"><h2>'+title+'</h2><p>'+caption+'</p><ol>'+html+'</ol><div class="weight-key">'+key(show.weights)+'</div></div>';
}

export function screening({view,colours,describe,restore}){
  const dialog=$('screen'),host=$('scene'),home=host.parentElement;
  const slider=$('show-time'),stage=$('stage');
  let show=null,seconds=0,playing=false,stamp=0,raf=0,previous=null,previousPhase='';
  function stop(){playing=false;cancelAnimationFrame(raf);}
  function controls(){
    const label=playing?'Pause trials':seconds>=show.duration?'Replay trials':'Resume trials';
    if($('show-play').getAttribute('aria-label')!==label){
      $('show-play').setAttribute('aria-label',label);$('show-play').firstElementChild.innerHTML=icon(playing?'pause':'play');
    }
    const value=clock(seconds>=show.duration?Math.round(show.duration):seconds)+' / '+clock(Math.round(show.duration));
    txt('show-clock',value);
    slider.value=seconds;slider.style.setProperty('--p',seconds/show.duration*100+'%');
    slider.setAttribute('aria-valuetext',value);
  }
  const phases={ready:'Launch',flight:'In flight',roll:'On the road',brake:'Braking',rest:'Holding position'};
  function paint(){
    if(!show||!dialog.open)return;
    const cue=cueAt(show,seconds),c=cue.chapter,r=c.run,phase=cue.phase;
    const pose=cameraAt(show,seconds);
    const changed=c!==previous,update=changed||phase!==previousPhase;
    if(changed){
      $('show-board').hidden=!!r;$('lower').hidden=!r;
      $('show-prev').disabled=c===show.chapters[0];$('show-next').disabled=c===show.chapters.at(-1);
      if(r){
        const tint=colours[c.index];stage.style.setProperty('--team',tint);
        view.set(r.bill,r.gap,r,tint);
        txt('show-round',(c.round===1?'First crossing':'Redesign')+' · '+(c.n+1)+' / 5');
      }else{
        const preceding=show.chapters[show.chapters.indexOf(c)-1];
        const last=preceding.run;
        view.set(last.bill,last.gap,last,colours[preceding.index]);
        txt('show-round',cash(show.budget)+' per build');
        $('show-board').innerHTML=board(c,show,colours);
      }
    }
    if(!r){
      const preceding=show.chapters[show.chapters.indexOf(c)-1];
      if(changed||pose.opacity<1)view.draw(preceding.run.last,cameraAt(show,preceding.end-.001),false);
      $('show-board').style.opacity=String(pose.opacity);
    }else{
      const f=frameAt(r,cue.time),kit=phase==='kit',verdict=phase==='result';
      view.draw(f,pose,false);
      if(update){
        stage.dataset.phase=phase;
        txt('show-name',c.id+' · '+r.bill.design.name+' · '+r.gap+' m');
        $('show-stat').className='';
        if(phase==='rules'){
          txt('show-name','Cross the canyon');
          txt('show-stat',cash(show.budget)+' per design');
          $('show-note').innerHTML='Land past the landing line, then stop  ·  '+key(show.weights);
        }else if(kit){
          txt('show-stat',cash(r.bill.total)+' / '+cash(show.budget));
          txt('show-note',(c.round===2?'Changes  ·  ':'')+c.details);
        }else if(verdict){
          $('show-stat').className=r.ok?'pass':'fail';
          txt('show-stat',REASONS[r.outcome]+' · '+r.score.points.toFixed(2)+' pts');
          $('show-note').innerHTML=r.ok?breakdown(r.score,true)+'  ·  '+r.clock.toFixed(2)+' s  ·  '+cash(r.bill.total):
            describe(r).replace(/\.$/,'');
          if(c.saved!==null)$('show-note').append('  ·  Keeps '+c.saved.toFixed(2)+' pts');
        }
      }
      if(phase==='action'){
        const stopped=r.events.find(e=>e.type==='stop');
        const motion=f.phase==='rest'&&stopped?'Hold '+Math.min(2,Math.max(0,cue.time-stopped.t)).toFixed(1)+' / 2.0 s':
          f.phase==='deploy'?'Deploying '+f.length.toFixed(1)+' m':
          f.fan!==null?'Vector fan · '+f.fan+'°':phases[f.phase]||'Crossing';
        // The scored clock stops at the landing line. The replay runs on to the stop.
        const past=r.clock!==null&&cue.time>=r.clock;
        txt('show-stat',(past?r.clock:cue.time).toFixed(2)+' s'+(past?'  ·  clock stopped':'')+(c.rate!==1?'  ·  '+c.rate+'× replay':''));
        txt('show-note',motion+'  ·  '+Math.hypot(f.vx,f.vy).toFixed(1)+' m/s  ·  '+cash(r.bill.total));
      }
    }
    previous=c;previousPhase=phase;controls();
  }
  function loop(now){
    if(!playing)return;
    seconds=Math.min(show.duration,seconds+Math.max(0,now-stamp)/1000);
    stamp=now;
    if(seconds>=show.duration)stop();
    paint();
    if(playing)raf=requestAnimationFrame(loop);
  }
  function toggle(){
    if(playing){stop();controls();return;}
    if(seconds>=show.duration)seconds=0;
    playing=true;stamp=performance.now();paint();raf=requestAnimationFrame(loop);
  }
  function jump(n){
    const idx=show.chapters.indexOf(cueAt(show,seconds).chapter);
    seconds=show.chapters[Math.max(0,Math.min(show.chapters.length-1,idx+n))].start;
    stamp=performance.now();paint();
  }
  $('show-play').onclick=toggle;
  $('show-exit').onclick=()=>dialog.close();
  $('show-next').onclick=()=>jump(1);$('show-prev').onclick=()=>jump(-1);
  slider.oninput=()=>{
    stop();seconds=slider.valueAsNumber>=show.duration-.000999?show.duration:slider.valueAsNumber;paint();
  };
  dialog.addEventListener('keydown',event=>{
    if(event.code==='Space'&&!event.repeat&&!event.target.closest('button')){
      event.preventDefault();toggle();
    }
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
      event.preventDefault();
      const sign=event.key==='ArrowRight'?1:-1;
      if(event.target===slider){
        stop();seconds=Math.max(0,Math.min(show.duration,seconds+sign*(event.shiftKey?5:1)));paint();
      }else jump(sign);
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&dialog.open){stop();controls();}});
  new ResizeObserver(()=>{if(dialog.open)paint();}).observe(stage);
  dialog.onclose=()=>{
    stop();previous=null;previousPhase='';show=null;
    home.prepend(host);restore();
  };
  return {open(list,limit,weights){
    show=sequence(list,limit,weights);seconds=0;slider.max=show.duration;
    dialog.showModal();stage.prepend(host);
    $('show-play').focus({preventScroll:true});toggle();
  }};
}
