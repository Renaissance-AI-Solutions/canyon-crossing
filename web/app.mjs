import {quote,BUDGET,CATALOG,FAN,normalize,validateBudget} from '../src/catalog.mjs';
import {simulate,REASONS,GAPS,FIELD} from '../src/sim.mjs';
import {brief} from '../src/brief.mjs';
import {workshop} from '../src/contest.mjs';
import {award,DEFAULT_WEIGHTS} from '../src/score.mjs';
import {screening} from './screen.mjs';
import {frameAt} from '../src/show.mjs';
import {standings,summary} from './ranking.mjs';
import samples from '../examples/pilot.json';
import {applyIcons,icon,thumbnail} from './marks.mjs';
import {createView} from './scene.mjs';

const $=id=>document.getElementById(id);
const money=n=>'$'+n.toLocaleString('en-US');
const number=n=>Number(n.toFixed(1));
const colours=['#ffb34b','#64d2ba','#79b7ff','#e4eaf1','#c2a3ff'];
const defaults=structuredClone(samples);
let list=structuredClone(samples), base=defaults, mix=DEFAULT_WEIGHTS, loaded='';
let index=0,round=1,currentTime=0,playing=false,speed=1,camera='wide',showPath=true;
let active=false,run=null,bill=null,now=0,request=0,view=null;
const row=()=>list[index], key=()=>round===1?'first':'final';
const design=()=>row()[key()], gap=()=>round===1?30:row().gap;
const cap=()=>validateBudget($('budget').valueAsNumber);
const by=(selector,fn)=>document.querySelectorAll(selector).forEach(fn);
const toggle=(el,b)=>el.setAttribute('aria-pressed',b?'true':'false');
const tint=()=>colours[index];
const pct=(el,x)=>el.style.setProperty('--p',Math.max(0,Math.min(100,x))+'%');
function notice(s='',positive=false){$('notice').textContent=s;$('notice').style.color=positive?'var(--pass)':'';}
function mini(invalid){
  $('entries').innerHTML=list.map((r,i)=>{
    const d=r[key()], q=quote(d);
    return '<button class="entry" aria-pressed="'+(index===i)+'" data-entry="'+i+'" style="--tint:'+colours[i]+'"><span class="num">'+r.id+'</span>'+thumbnail(q.design)+'<strong>'+d.name+'</strong><small>'+(invalid&&i===index?'Check pulse':money(q.total))+'</small></button>';
  }).join('');
}
function partField(k){
  const p=CATALOG[k],name=p.label;
  return '<div class="row" title="'+p.effect+'"><div class="label"><i data-icon="'+k+'"></i>'+name+'</div><div class="unit">'+money(p.price)+'</div><div class="stepper">'+
    '<button data-step="'+k+':-1" aria-label="Remove '+name+'">−</button><output id="units-'+k+'"></output><button data-step="'+k+':1" aria-label="Add '+name+'">+</button></div></div>';
}
function parts(){
  $('parts').innerHTML='<div class="parts-title">Ground equipment</div>'+partField('deck')+partField('braces')+partField('drive')+
    '<div class="parts-title">Launch & lift</div>'+partField('cells')+
    '<label class="angle-line">Elevation<input type="range" id="tilt" min="0" max="85" step="1"><output id="angle"></output></label>'+
    partField('wings')+'<div class="parts-title">Landing</div>'+partField('pads')+partField('brakes')+
    '<div class="fan-title"><i data-icon="fan"></i><b>Vector fan</b><small>$2,150 + power</small><button id="more">+ Pulse</button></div><div id="pulses"></div>';
  $('tilt').oninput=()=>{design().angle=$('tilt').valueAsNumber;update();};
  $('more').onclick=()=>{
    const a=design().pulses,t=a.at(-1);
    const end=t?t.at+t.duration:0, left=60-a.reduce((n,p)=>n+p.duration,0);
    if(end>200||left<=0||a.length>=3)return;
    a.push({at:end,duration:Math.min(left,10),angle:60});
    pulseFields();update();
  };
  $('parts').addEventListener('click',e=>{
    const btn=e.target.closest('[data-step]');if(!btn)return;
    const [k,by]=btn.dataset.step.split(':');design()[k]+=Number(by);
    if(!design().deck)design().braces=0;
    update();
  });
}
function pulseFields(){
  $('pulses').innerHTML=design().pulses.map((p,i)=>'<div class="pulse">'+['at','duration','angle'].map((k,j)=>
    '<label>'+['Start · s','Length · s','Angle · °'][j]+'<input type="number" step="'+(j===2?'1':'0.1')+'" min="'+(j===1?'0.1':'0')+'" max="'+[20,6,180][j]+'" value="'+p[k]/(j===2?1:10)+'" data-pulse="'+i+'" data-prop="'+k+'"></label>').join('')+
    '<button class="subtle" data-remove="'+i+'" aria-label="Remove pulse '+(i+1)+'">'+icon('close')+'</button></div>').join('');
  by('[data-remove]',b=>b.onclick=()=>{design().pulses.splice(+b.dataset.remove,1);pulseFields();update();});
  by('[data-pulse]',el=>el.oninput=update);
}
// Read the whole draft before scoring. Keep unfinished values editable in
// place. A separate part or budget change must not bypass a bad pulse.
function readPulses(){
  const inputs=[...document.querySelectorAll('[data-pulse]')];
  if(!inputs.length)return '';
  const d=structuredClone(design());
  const error={at:'Choose a start from 0 to 20 s in tenths.',duration:'Choose a length from 0.1 to 6 s in tenths.',angle:'Use a whole angle from 0 to 180 degrees.'};
  let message='';
  for(const el of inputs){
    const {pulse,prop}=el.dataset;
    const invalid=el.value===''||!el.validity.valid;
    el.setAttribute('aria-invalid',String(invalid));
    if(invalid)message||=error[prop];
    else d.pulses[+pulse][prop]=el.valueAsNumber*(prop==='angle'?1:10);
  }
  if(message)return message;
  try{row()[key()]=normalize(d);return '';}
  catch(err){
    for(const el of inputs)if(el.dataset.prop!=='angle')el.setAttribute('aria-invalid','true');
    return err.message;
  }
}
function controls(){
  const d=design();
  by('[data-step]',b=>{
    const [k,q]=b.dataset.step.split(':'); const v=d[k]+Number(q);
    b.disabled=v<0||v>CATALOG[k].max||(k==='braces'&&!d.deck);
    $('units-'+k).textContent=d[k];
  });
  $('tilt').value=d.angle;$('tilt').disabled=!d.cells;
  $('tilt').parentElement.hidden=!d.cells;
  pct($('tilt'),d.angle/85*100);$('angle').textContent=d.angle+'°';
  $('more').disabled=d.pulses.length>=3||d.pulses.reduce((n,p)=>n+p.duration,0)>=60||d.pulses.some(p=>p.at+p.duration>200);
  $('gap').disabled=round===1;$('gap').value=gap();
  toggle($('round1'),round===1);toggle($('round2'),round===2);
}
function select(i,r){
  index=i;round=r;
  row()[key()]=normalize(design());pulseFields();update();
}
function update(){
  pause();notice();active=false;currentTime=0;
  const pulseError=readPulses();
  controls();mini(pulseError);
  if(pulseError)$('more').disabled=true;
  for(const id of ['watch','standings','mix','export'])$(id).disabled=!!pulseError;
  $('pilot').textContent='Design '+row().id+'  /  '+gap()+' m';
  $('design-name').textContent=design().name;
  document.documentElement.style.setProperty('--tint',tint());
  let err='';
  try{bill=quote(design(),cap());}catch(e){err=e.message;bill=quote(design());}
  $('cost').textContent=money(bill.total);$('mass').textContent=number(bill.mass)+' kg';$('energy').textContent=number(bill.energyLimit/1000)+' kJ';
  const blocked=!bill.ok||!!err||!!pulseError;
  document.querySelector('.invoice').classList.toggle('over',blocked);
  $('spent').style.width=(err?0:Math.min(100,bill.total/bill.budget*100))+'%';
  $('remaining').textContent=err?'Invalid budget':money(Math.abs(bill.balance))+(bill.ok?' left':' over');
  run=blocked?null:simulate(design(),gap(),cap());
  for(const id of ['play','timeline','rewind','rate'])$(id).disabled=blocked;
  $('receipt').disabled=!!err||!!pulseError;
  $('timeline').max=run?.time||1;
  view.set(bill,gap(),run,tint());
  if(pulseError){
    for(const id of ['cost','mass','energy'])$(id).textContent='—';
    $('remaining').textContent='Invalid pulse';$('spent').style.width='0%';
    status('Check pulse',pulseError,'fail');notice(pulseError);
  }else if(blocked)status(err?'Check budget':'Over budget',err||'Remove '+money(-bill.balance)+' in parts to run this test.','fail');
  paint();
}
function status(out,reason,style=''){
  if($('outcome').textContent!==out)$('outcome').textContent=out;
  $('outcome').className=style;
  if($('reason').textContent!==reason)$('reason').textContent=reason;
}
function describe(r){
  const bill=r.bill;
  const fmt=n=>n.toFixed(1);
  switch(r.outcome){
   case 'impact':return fmt(r.impact/1000)+' kJ at landing. The pads allow '+fmt(bill.energyLimit/1000)+' kJ.';
   case 'overrun':return r.touchdown===null?'Passed the stop line in flight.':r.last.x<r.gap+FIELD.line?'Rolled back over the landing line.':fmt(Math.abs(r.last.vx))+' m/s at the stop line. The robot must stop before it.';
   case 'buckled':return 'Bending load exceeded '+Math.round(bill.strength/1000)+' kN·m. Try more trusses.';
   case 'lip':return 'Came down '+fmt(r.gap+FIELD.line-r.last.x)+' m short of the landing line.';
   case 'cliff':return 'Reached the wall '+fmt(Math.abs(r.last.y))+' m below the rim.';
   case 'timeout':return 'The robot did not come to rest between the lines within 35 seconds.';
   case 'fall':return 'Lost support before reaching the far ledge.';
   default:return r.gap+' m · '+r.clock.toFixed(2)+' s at the landing line · '+fmt(r.gap+35-r.last.x)+' m of stopping room left.';
  }
}
function position(){
  if(!run)return {x:-1,y:0,t:0,vx:0,vy:0,length:0,phase:'ready',fan:null};
  return frameAt(run,currentTime);
}
function paint(){
  if($('screen').open)return;
  const f=position(),atEnd=run&&currentTime>=run.time;
  $('time').textContent=currentTime.toFixed(2)+' / '+(run?.time||0).toFixed(2)+' s';
  $('timeline').value=currentTime;pct($('timeline'),run?currentTime/run.time*100:0);
  $('speed').textContent=(active?Math.hypot(f.vx,f.vy):0).toFixed(1);
  $('alt').textContent=f.y.toFixed(1);$('travel').textContent=(f.x+1).toFixed(1);
  $('endflag').hidden=!atEnd;
  if(atEnd){
    const result=REASONS[run.outcome], style=run.ok?'pass':'fail';
    $('endflag').className=style;$('endflag').textContent=result;
    status(result+' · '+award(run,mix).points.toFixed(2)+' pts',describe(run),style);
  }else if(run){
    if(!active)status('Ready','Get the robot past the landing line, then stop before the stop line.');
    else{
      const stages={ready:'Release',deploy:'Deploying bridge',flight:'In flight',roll:'Rolling',brake:'Braking',rest:'Holding position'};
      status(stages[f.phase]||'Testing',f.phase==='deploy'?number(f.length)+' m of '+bill.deckLength+' m deployed':f.fan!==null?'Vector fan · '+f.fan+'°':'Clock stops at the landing line · Limit 35 s');
    }
  }
  const label=playing?'Pause':atEnd?'Replay':active?'Resume':'Run test';
  if($('play').lastElementChild.textContent!==label){
    $('play').lastElementChild.textContent=label;$('play').firstElementChild.innerHTML=icon(playing?'pause':'play');
    $('play').setAttribute('aria-label',label+' crossing');
  }
  view.draw(f,camera,showPath);
}
function pause(){playing=false;cancelAnimationFrame(request);}
function tick(t){
  if(!playing)return;
  currentTime=Math.min(run.time,currentTime+Math.max(0,t-now)/1000*speed);
  now=t;if(currentTime>=run.time)pause();
  paint();if(playing)request=requestAnimationFrame(tick);
}
function play(){
  if(!run)return;
  if(playing){pause();paint();return;}
  if(currentTime>=run.time)currentTime=0;
  active=true;playing=true;now=performance.now();paint();request=requestAnimationFrame(tick);
}
function setCamera(mode){
  camera=mode;
  for(const name of ['wide','close','diagram'])toggle($('camera-'+name),name===mode);
  if(view)paint();
}

function modal(heading,fragment){
  pause();paint();
  $('modal-heading').textContent=heading;
  $('dialog-content').replaceChildren();
  if(typeof fragment==='string')$('dialog-content').innerHTML=fragment;
  else $('dialog-content').append(fragment);
  $('modal').showModal();$('modal').scrollTop=0;
}
function fullTable(){
  standings({list,cap,mix,modal,edit:select,change:next=>{mix=next;},replay:(i,r)=>{select(i,r);play();},title:loaded?'Standings':'Practice standings'});
}
function receipt(){
  const rows=bill.items.map(item=>'<tr><td>'+item.label+'</td><td>'+item.quantity+'</td><td>'+money(item.price)+'</td><td>'+money(item.cost)+'</td><td>'+number(item.mass)+' kg</td></tr>').join('');
  modal('Itemized cost','<div class="win">'+design().name+' · '+money(bill.total)+'</div><p>Mass includes only what travels with the robot. The bridge rig and launch rail stay behind.</p><table><thead><tr><th>Purchase</th><th>Qty</th><th>Each</th><th>Cost</th><th>Carried</th></tr></thead><tbody>'+rows+'</tbody></table>');
}
function guide(){
  const node=$('guide').content.cloneNode(true);
  node.querySelector('#guide-items').innerHTML=Object.values(CATALOG).map(p=>'<p><strong>'+p.label+' · '+money(p.price)+'</strong> '+(p.base?'Add '+money(p.base)+' once for the '+p.fixed.toLowerCase()+'. ':'')+p.effect+' Up to '+p.max+'.</p>').join('')+
   '<p><strong>Vector fan · '+money(FAN.price)+'</strong> Each 0.1 s of operation adds $70. Up to three non-overlapping pulses and six powered seconds. Angles run from forward (0°) through up (90°) to backward (180°). Timing starts after deployment.</p>';
  const button=node.querySelector('#save-brief'),hint=node.querySelector('#brief-hint');
  try{
    const allowance=cap();
    hint.textContent=money(allowance)+' per design · '+mix.distance+' distance · '+mix.speed+' speed · '+mix.savings+' savings. The brief excludes all entries.';
    button.onclick=()=>download('canyon-contestant-brief.md',brief(allowance,mix),'text/markdown');
  }catch(err){button.disabled=true;hint.textContent=err.message;}
  modal('Field guide',node);
}
function download(name,text,type){
  const a=document.createElement('a');
  a.download=name;a.href=URL.createObjectURL(new Blob([text],{type}));a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function save(){
  try{
    const data={version:1,budget:cap(),weights:mix,entries:list};
    download('canyon-workshop.json',JSON.stringify(data,null,2),'application/json');
    notice('Saved both rounds, budget and scoring weights.',true);
  }catch(e){notice(e.message);}
}
// The page opens on hand-built test designs and says so. A loaded set of ten
// attempts is someone else's work, so the test-design labels come off.
function source(name){
  loaded=name.length>44?name.slice(0,43)+'…':name;
  const [title,note]=document.querySelector('.tray-heading').children;
  title.textContent='Loaded entries';note.textContent='From '+loaded;
  const tag=document.querySelector('.show-tag');
  tag.firstChild.nodeValue='Replay ';tag.lastElementChild.textContent=' · Loaded entries';
}
async function loadFile(){
  const file=$('import-data').files[0];if(!file)return;
  try{
    if(file.size>200000)throw Error('Choose a JSON design file below 200 KB.');
    const data=JSON.parse(await file.text()), name=file.name;
    if(Array.isArray(data)||data?.entries!==undefined){
      const file=Array.isArray(data)?workshop(data,cap(),mix):workshop(data);
      list=structuredClone(file.entries);base=structuredClone(file.entries);
      $('budget').value=file.budget;mix=file.weights;summary(mix);select(0,1);source(name);
    }else{
      const d=normalize(data);row()[key()]=d;select(index,round);
    }
    notice('Loaded '+file.name,true);
  }catch(e){notice('Could not load this file. '+e.message);}
  finally{$('import-data').value='';}
}
async function start(){
  applyIcons();parts();applyIcons($('parts'));
  $('gap').innerHTML=GAPS.map(g=>'<option value="'+g+'">'+g+' m</option>').join('');
  view=await createView($('scene'));
  if(!view.webgl){
    camera='diagram';$('camera-wide').disabled=true;$('camera-close').disabled=true;
    toggle($('camera-diagram'),true);toggle($('camera-wide'),false);
  }
  $('entries').onclick=e=>{const el=e.target.closest('[data-entry]');if(el)select(+el.dataset.entry,round);};
  $('round1').onclick=()=>select(index,1);$('round2').onclick=()=>select(index,2);
  $('gap').onchange=()=>{row().gap=+$('gap').value;update();};
  $('budget').oninput=update;
  $('reset').onclick=()=>{row()[key()]=structuredClone(base[index][key()]);if(round===2)row().gap=base[index].gap;select(index,round);};
  $('play').onclick=play;
  $('rewind').onclick=()=>{pause();active=false;currentTime=0;paint();};
  $('timeline').oninput=()=>{pause();currentTime=Math.min(run.time,$('timeline').valueAsNumber);active=currentTime>0;paint();};
  $('timeline').onkeydown=e=>{
    if(!run||!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(e.key))return;
    e.preventDefault();pause();
    const step=e.shiftKey?1:1/30;
    currentTime=Math.max(0,Math.min(run.time,currentTime+step*(['ArrowRight','ArrowUp'].includes(e.key)?1:-1)));
    active=currentTime>0;paint();
  };
  $('rate').onclick=()=>{speed=speed===1?2:speed===2?4:speed===4?.5:1;$('rate').textContent=speed+'×';};
  $('path').onclick=()=>{showPath=!showPath;toggle($('path'),showPath);paint();};
  for(const mode of ['wide','close','diagram'])$('camera-'+mode).onclick=()=>setCamera(mode);
  const theatre=screening({view,colours,describe,restore:()=>{
    view.set(bill,gap(),run,tint());paint();
  }});
  $('watch').onclick=()=>{
    pause();paint();
    try{theatre.open(list,cap(),mix);}
    catch(err){if(err instanceof RangeError)fullTable();else throw err;}
  };
  summary(mix);$('mix').onclick=fullTable;
  $('modal').onclose=()=>{if(bill)paint();};
  $('receipt').onclick=receipt;$('standings').onclick=fullTable;$('rules').onclick=guide;$('close').onclick=()=>$('modal').close();
  $('export').onclick=save;$('import').onclick=()=>$('import-data').click();$('import-data').onchange=loadFile;
  document.addEventListener('keydown',e=>{
    if(e.code!=='Space'||e.repeat||$('modal').open||$('screen').open||e.target.closest('button,input,select,summary'))return;
    e.preventDefault();play();
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();paint();}});
  new ResizeObserver(()=>{if(bill)paint();}).observe($('scene'));
  select(0,1);document.body.dataset.ready='yes';
}
start().catch(error=>{console.error(error);notice('Workshop setup failed. '+error.message);});
