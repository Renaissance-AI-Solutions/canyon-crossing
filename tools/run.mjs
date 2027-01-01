import {readFileSync} from 'node:fs';
import {quote,BUDGET} from '../src/catalog.mjs';
import {DEFAULT_WEIGHTS,weights} from '../src/score.mjs';
import {contest,opening,scoredTrial,workshop} from '../src/contest.mjs';

import {brief} from '../src/brief.mjs';
import {feedback} from '../src/feedback.mjs';
import {lock,verify,finish} from './rounds.mjs';

function main([mode,path,...args]){
  if(mode==='brief'){if(path!==undefined)args.unshift(path);path='-';}
  const opts={};
  const valid={brief:['weights'],lock:['weights'],finish:['redesigns'],check:[],trial:['gap','trace','weights'],opening:['id','trace','weights'],feedback:['id'],contest:['trace','weights']};
  if(!Object.hasOwn(valid,mode)||!path)throw Error('Use brief, or use check, trial, lock, opening, feedback, finish or contest with a JSON file or - for stdin.');
  while(args.length){
    const flag=args.shift(),key=flag.slice(2);
    if(!flag.startsWith('--') || !['budget',...valid[mode]].includes(key)||Object.hasOwn(opts,key))throw Error('Unexpected option '+flag);
    if(key==='budget'&&mode==='finish')throw Error('Finish uses the recorded allowance.');
    if(key==='trace'){opts.trace=true;continue;}
    const next=args.shift();
    if(!next) throw Error('Missing value for '+flag);
    if(key==='redesigns'){opts.redesigns=next;continue;}
    if(key==='weights'){
      if(!/^\d{1,3},\d{1,3},\d{1,3}$/.test(next))throw Error('Use --weights 50,30,20.');
      const [distance,speed,savings]=next.split(',').map(Number);
      opts.weights=weights({distance,speed,savings});
      continue;
    }
    if(key!=='id'&&!/^\d+$/.test(next))throw Error(flag+' requires a whole number.');
    opts[key]=key==='id'?next:Number(next);
  }
  if(mode==='brief'){process.stdout.write(brief(opts.budget,opts.weights));return;}
  const data=JSON.parse(readFileSync(path==='-'?0:path,'utf8'));
  const record=(mode==='opening'||mode==='feedback')&&!Array.isArray(data)?verify(data):null;
  if(record&&(opts.budget!==undefined||opts.weights))throw Error('Opening uses the locked budget and weights.');
  if(mode==='feedback'){
    // One builder's private text report, from the locked record only.
    if(!record||opts.budget!==undefined)throw Error('Feedback needs the locked first-round record.');
    const {board,reports}=opening(record.entries,record.budget,record.weights);
    if(opts.id===undefined||!Object.hasOwn(reports,opts.id))throw Error('Unrecognised participant id.');
    process.stdout.write(feedback(reports[opts.id],board,opts.id));return;
  }
  const file=mode==='contest'?workshop(data):record;
  const limit=opts.budget??file?.budget??BUDGET, mix=opts.weights??file?.weights??DEFAULT_WEIGHTS;
  let result;
  if(mode==='lock')result=lock(data,limit,mix);
  if(mode==='finish')result=finish(opts.redesigns?{record:data,redesigns:JSON.parse(readFileSync(opts.redesigns,'utf8'))}:data);
  if(mode==='check')result=quote(data,limit);
  if(mode==='trial')result=scoredTrial(data,opts.gap??30,limit,mix);
  if(mode==='opening'){
    const {board,reports}=opening(record?.entries??data,limit,mix);
    result={budget:limit,weights:mix,board};
    if(opts.id!==undefined){
      if(!Object.hasOwn(reports,opts.id))throw Error('Unrecognised participant id.');
      result.report=reports[opts.id];
    }
  }
  if(mode==='contest')result=contest(file.entries,limit,mix);
  const json=JSON.stringify(result,(key,value)=>key==='frames'&&!opts.trace?undefined:value,2);
  process.stdout.write(json+'\n');
}
try{main(process.argv.slice(2));}
catch(err){process.stderr.write(err.message+'\n'); process.exitCode=2;}
