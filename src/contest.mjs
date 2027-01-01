import {simulate,GAPS} from './sim.mjs';
import {quote,BUDGET,validateBudget} from './catalog.mjs';

import {award,weights,DEFAULT_WEIGHTS} from './score.mjs';

// A ranking derives from runs, never from designer-supplied results.
function validate(entries,budget,final){
  validateBudget(budget);
  const ids=new Set(), keys=final?['id','first','final','gap']:['id','first'];
  if(!Array.isArray(entries) || entries.length!==5) throw new RangeError('Exactly five entries required.');
  for(const entry of entries){
    if(!entry || typeof entry!=='object' || Object.keys(entry).some(k=>!keys.includes(k))
      || keys.some(k=>!Object.hasOwn(entry,k)))throw new RangeError('Required entry fields: '+keys.join(', '));
    if(typeof entry.id!=='string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(entry.id)
      || ids.has(entry.id.toLowerCase()))throw new RangeError('Use a unique 1–24 character entry id.');
    ids.add(entry.id.toLowerCase());
    if(final&&!GAPS.includes(entry.gap))throw new RangeError('Invalid final distance.');
    for(const key of final?['first','final']:['first']){
      const bill=quote(entry[key],budget);
      if(!bill.ok)throw new RangeError(entry.id+' '+key+' over budget by $'+-bill.balance+'.');
    }
  }
}
// Higher total first. Equal totals go to the wider gap, then the shorter
// clock, then the lower cost. Attempts equal on all four share a place.
function compare(a,b){
  if(a && b)return b.points-a.points || b.gap-a.gap || a.time-b.time || a.cost-b.cost;
  return Number(!!b)-Number(!!a);
}
// `time` here is the scored clock at the landing line, not the end of the run.
const single=(r,round)=>r.ok?{gap:r.gap,time:r.clock,cost:r.bill.total,round,...r.score}:null;
function rank(rows){
  rows.sort((a,b)=>compare(a.best,b.best) || (a.id<b.id?-1:1));
  rows.forEach((row,i)=>{
    row.rank=!row.best?null:i===0||compare(row.best,rows[i-1].best)!==0?i+1:rows[i-1].rank;
  });
  return rows;
}

export function scoredTrial(design,gap=30,budget=BUDGET,mix=DEFAULT_WEIGHTS){
  const r=simulate(design,gap,budget);
  return {...r,score:award(r,mix)};
}

export function opening(entries,budget=BUDGET,mix=DEFAULT_WEIGHTS){
  const allocation=weights(mix);
  validate(entries,budget,false);
  const reports=Object.create(null);
  const rows=entries.map(({id,first})=>{
    const run=scoredTrial(first,30,budget,allocation);
    reports[id]=run;
    return {id,best:single(run,1)};
  });
  const board=rank(rows).map(({id,best,rank})=>({id,rank,gap:best?.gap??null,time:best?.time??null,points:best?.points??0}));
  return {budget,weights:allocation,board,reports};
}

// Keep fixed traces while the host compares scoring choices. The scorer
// captures only validated, measured runs. It never accepts external scores.
export function prepareContest(entries,budget=BUDGET){
  validate(entries,budget,true);
  const trials=entries.map(({id,first,final,gap})=>({
    id,first:simulate(first,30,budget),final:simulate(final,gap,budget)
  }));
  return (mix=DEFAULT_WEIGHTS)=>{
    const allocation=weights(mix);
    const apply=run=>({...run,score:award(run,allocation)});
    const table=rank(trials.map(({id,first,final})=>{
      const start=apply(first),finish=apply(final);
      const a=single(start,1), b=single(finish,2);
      return {id,first:start,final:finish,best:compare(a,b)<=0?a:b};
    }));
    return {budget,weights:allocation,table,winners:table.filter(row=>row.rank===1).map(row=>row.id)};
  };
}
export function contest(entries,budget=BUDGET,mix=DEFAULT_WEIGHTS){
  return prepareContest(entries,budget)(mix);
}

// The workshop reopens unfinished drafts. Only the scoring pass enforces cost.
export function workshop(data,budget=BUDGET,mix=DEFAULT_WEIGHTS){
  if(!Array.isArray(data)){
    if(!data||data.version!==1||!Object.hasOwn(data,'budget')||!Object.hasOwn(data,'entries')||
      Object.keys(data).some(k=>!['version','budget','weights','entries'].includes(k)))
      throw new RangeError('Unknown workshop file format.');
    budget=data.budget;mix=data.weights;data=data.entries;
  }
  validateBudget(budget);
  validate(data,100000,true);
  return {version:1,budget,weights:weights(mix),entries:data};
}
