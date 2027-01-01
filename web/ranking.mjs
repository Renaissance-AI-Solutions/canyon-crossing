import {quote} from '../src/catalog.mjs';
import {prepareContest} from '../src/contest.mjs';
import {DEFAULT_WEIGHTS,weights} from '../src/score.mjs';
import {REASONS,GAPS} from '../src/sim.mjs';

const keys=Object.keys(DEFAULT_WEIGHTS);
const $=id=>document.getElementById(id);
const presets={
  default:['50 / 30 / 20',DEFAULT_WEIGHTS],
  even:['Nearly even',{distance:34,speed:33,savings:33}],
  distance:['Distance only',{distance:100,speed:0,savings:0}],
  speed:['Speed only',{distance:0,speed:100,savings:0}],
  savings:['Savings only',{distance:0,speed:0,savings:100}]
};
const money=n=>'$'+n.toLocaleString('en-US');
const pts=n=>n.toFixed(2);
const label=k=>k[0].toUpperCase()+k.slice(1);
const breakdown=best=>keys.map(k=>'<span class="w-'+k+'" title="'+label(k)+'">'+pts(best[k])+'</span>').join(' + ');
export function summary(mix){
  $('mix').innerHTML=keys.map(k=>'<span><b class="w-'+k+'">'+mix[k]+'</b> '+label(k)+'</span>').join('')+'<span aria-hidden="true">↗</span>';
  $('mix').setAttribute('aria-label','Edit scoring. '+keys.map(k=>label(k)+' '+mix[k]).join(', '));
}
// Compare the two counted attempts, including a retained first-round score.
// Subtract integer hundredths so these deltas reproduce the displayed margin.
function margin([a,b]){
  if(a.rank===null)return 'All ten attempts missed.';
  if(b.rank===null)return 'Only one builder landed safely.';
  if(b.rank===1)return 'Shared first place. The scores are equal.';
  const diff=k=>Math.round(a.best[k]*100)-Math.round(b.best[k]*100);
  if(diff('points')===0){
    const why=a.best.gap!==b.best.gap?'the wider gap':a.best.time!==b.best.time?'the shorter clock':'the lower cost';
    return '<b>Level on points with '+b.id+'</b> Ahead on '+why+'.';
  }
  const parts=keys.map(k=>{
    const n=diff(k);
    const amount=(n<0?'−':n>0?'+':'')+pts(Math.abs(n)/100);
    return '<span class="w-'+k+'">'+amount+' '+k+'</span>';
  });
  return '<b>'+pts(diff('points')/100)+' pts ahead of '+b.id+'</b> '+parts.join(' · ');
}
function entries(report,list){
  return report.table.map(row=>{
    const i=list.findIndex(r=>r.id===row.id);
    const play=(trial,number)=>{
      const chosen=row.best?.round===number;
      const title=[row.id,trial.bill.design.name,trial.gap+' m',money(trial.bill.total),REASONS[trial.outcome],pts(trial.score.points)+' points'].join(' · ');
      return '<button data-replay="'+i+':'+number+'" class="'+(chosen?'chosen':'')+'" title="'+title+'" aria-label="Replay '+title+'">▶ '+trial.gap+' m</button>'+
        '<small>'+(trial.ok?trial.clock.toFixed(2)+' s':REASONS[trial.outcome])+'</small><small>'+money(trial.bill.total)+'</small>';
    };
    const names=row.id+' · '+row.first.bill.design.name+(row.final.bill.design.name!==row.first.bill.design.name?' / '+row.final.bill.design.name:'');
    return '<tr><td>'+(row.rank||'–')+'</td><td><b>'+names+'</b><small class="sum">'+(row.best?breakdown(row.best):'No safe landing')+'</small></td>'+
      '<td>'+play(row.first,1)+'</td><td>'+play(row.final,2)+'</td><td><strong>'+pts(row.best?.points??0)+'</strong></td></tr>';
  }).join('');
}
// Preserve the starting ratio during one drag. Repeated input events must not
// quietly squeeze smaller nonzero allocations down to zero through rounding.
function redistribute(mix,key,n){
  const [a,b]=keys.filter(k=>k!==key), other=mix[a]+mix[b];
  const left=100-n, share=other?mix[a]/other:0.5;
  const x=Math.round(left*share);
  return weights({[key]:n,[a]:x,[b]:left-x});
}
export function standings({list,cap,mix,modal,change,replay,edit,title='Practice standings'}){
  let allowance;
  try{allowance=cap();}
  catch(err){modal('Check the allowance','<p id="issue"></p>');$('issue').textContent=err.message;return;}
  const excess=[];
  for(const [i,row] of list.entries()){
    for(const [r,k] of ['first','final'].entries()){
      const bill=quote(row[k],allowance);
      if(!bill.ok)excess.push('<button data-fix="'+i+':'+(r+1)+'"><span>'+row.id+' · '+bill.design.name+' · '+(r?'Redesign':'First run')+'</span><b>'+money(-bill.balance)+' over ↗</b></button>');
    }
  }
  const score=excess.length?null:prepareContest(list,allowance);
  const result=excess.length?
    '<div id="excess"><h3>Over budget</h3><p class="hint">Select a build to bring it within '+money(allowance)+'. Standings resume when all ten attempts fit.</p>'+excess.join('')+'</div>':
    '<div class="win" id="winner" aria-live="polite"></div><div id="margin"></div><table class="scores"><thead><tr><th>#</th><th>Design</th><th>First</th><th>Final</th><th>Points</th></tr></thead><tbody id="ranking"></tbody></table>'+
    '<p class="hint">'+money(allowance)+' per attempt. Select a distance to replay. The highlighted attempt supplies the score.</p>';
  const exact='<details id="exact"><summary>Enter exact points</summary><form>'+keys.map(k=>'<label>'+label(k)+'<input type="number" id="exact-'+k+'" min="0" max="100" step="1" required></label>').join('')+
    '<button class="outline" id="apply-mix">Apply</button><span id="exact-message" role="status"></span></form></details>';
  const fields=keys.map(k=>'<label class="w-'+k+'"><span>'+label(k)+'</span><input id="weight-'+k+'" data-weight="'+k+'" type="range" min="0" max="100" step="1" aria-label="'+label(k)+' points"><output for="weight-'+k+'" id="value-'+k+'"></output></label>').join('');
  const shortcuts=Object.entries(presets).map(([id,[name]])=>'<button data-mix="'+id+'">'+name+'</button>').join('');
  modal(title,'<div id="scorecard"><div class="weights">'+fields+'</div><div class="presets">'+shortcuts+'</div>'+
    '<p class="hint">Drag a slider to split 100 points. A missed landing earns zero. The better safe attempt counts. Times are the clock at the landing line.</p>'+
    exact+result+'<details><summary>How the points add up</summary><p id="formula"></p><p>Each part rounds to two decimals. Equal totals go to the wider gap, then the shorter clock, then the lower cost. If both attempts fail the design stays unranked.</p></details></div>');
  function show(next){
    mix=next;
    for(const k of keys){
      const control=$('weight-'+k);
      control.value=mix[k];control.style.setProperty('--p',mix[k]+'%');
      $('exact-'+k).value=mix[k];
      $('value-'+k).value=mix[k];control.setAttribute('aria-valuetext',mix[k]+' points');
    }
    for(const button of document.querySelectorAll('[data-mix]')){
      const preset=presets[button.dataset.mix][1];
      button.setAttribute('aria-pressed',String(keys.every(k=>mix[k]===preset[k])));
    }
    $('exact-message').textContent='';$('apply-mix').disabled=false;
    if(score){
      const report=score(mix);
      const names=report.table.filter(r=>r.rank===1).map(r=>r.id+' · '+(r.best.round===1?r.first.bill.design.name:r.final.bill.design.name));
      $('winner').textContent=names.length?names.join(' + ')+' · '+pts(report.table[0].best.points)+' pts':'The canyon wins';
      $('margin').innerHTML=margin(report.table);
      $('ranking').innerHTML=entries(report,list);
    }
    $('formula').textContent='Distance earns '+mix.distance+' × gap ÷ '+GAPS.at(-1)+' m. Speed earns '+mix.speed+' × (35 − clock seconds) ÷ 35. The clock includes deployment and stops at the landing line. Savings earn '+mix.savings+' × unspent money ÷ '+money(allowance)+'.';
    summary(mix);change(mix);
  }
  for(const el of document.querySelectorAll('[data-weight]')){
    let start;
    el.onpointerdown=()=>{start=mix;};
    el.onpointerup=el.onpointercancel=el.onblur=()=>{start=null;};
    el.onkeydown=()=>{start=null;};
    el.oninput=()=>show(redistribute(start??mix,el.dataset.weight,el.valueAsNumber));
  }
  for(const button of document.querySelectorAll('[data-mix]'))button.onclick=()=>show(weights(presets[button.dataset.mix][1]));
  const form=$('exact').querySelector('form');
  const exactMix=()=>Object.fromEntries(keys.map(k=>[k,$('exact-'+k).valueAsNumber]));
  form.oninput=()=>{
    const total=Object.values(exactMix()).reduce((a,b)=>a+b,0);
    const valid=total===100&&form.checkValidity();
    $('apply-mix').disabled=!valid;
    $('exact-message').textContent=valid?'':Number.isInteger(total)?'Total '+total+' / 100':'Enter three whole numbers.';
  };
  form.onsubmit=e=>{
    e.preventDefault();if($('apply-mix').disabled)return;
    show(weights(exactMix()));$('exact').open=false;
  };
  for(const button of document.querySelectorAll('[data-fix]'))button.onclick=()=>{
    const [i,r]=button.dataset.fix.split(':').map(Number);$('modal').close();edit(i,r);
  };
  if(score)$('ranking').onclick=e=>{
    const button=e.target.closest('[data-replay]');if(!button)return;
    const [i,r]=button.dataset.replay.split(':').map(Number);
    $('modal').close();replay(i,r);
  };
  show(mix);
}
