// The private report one builder receives after an attempt. Plain text for a
// prompt: its own design, bill, measured motion and score, then the shared
// standings with every rival shown without a name, an id or a design.
import {FIELD,REASONS} from './sim.mjs';
import {frameAt} from './show.mjs';

const money=n=>'$'+n.toLocaleString('en-US');
const n1=v=>v.toFixed(1), n2=v=>v.toFixed(2);
const kilo=v=>(v/1000).toFixed(2);

// One sentence on why the attempt ended, in the units the brief uses.
export function explain(r){
  const first=r.gap+FIELD.line, last=r.gap+FIELD.pad-FIELD.half, at=r.last;
  switch(r.outcome){
    case 'safe':return 'Crossed '+r.gap+' m and held still, with '+n1(last-at.x)+' m of pad left before the stop line.';
    case 'impact':return 'Touched down with '+kilo(r.impact)+' kJ of vertical impact energy. This design can absorb '+kilo(r.bill.energyLimit)+' kJ.';
    case 'overrun':
      if(r.touchdown===null)return 'The centre passed the stop line before a legal landing.';
      if(at.x<first)return 'Rolled back over the landing line after touchdown.';
      return 'Still moving at '+n1(Math.abs(at.vx))+' m/s when the centre reached the stop line.';
    case 'buckled':return 'Bending load reached '+kilo(r.maxLoad)+' kN·m with '+n1(at.length)+' m of deck out and the centre at x = '+n1(at.x)+' m. This road allows '+kilo(r.bill.strength)+' kN·m.';
    case 'lip':return 'Came down at x = '+n2(at.x)+' m, '+n2(first-at.x)+' m short of the landing line.';
    case 'cliff':return (at.x<r.gap-FIELD.half?'Struck the near side ':'Reached the far wall ')+n1(Math.abs(at.y))+' m below the rim.';
    case 'timeout':return 'Not at rest between the two lines for '+FIELD.hold+' seconds when the '+FIELD.limit+' seconds ran out. The centre was at x = '+n1(at.x)+' m.';
    case 'fall':return at.x<-18?'Went more than 17 m behind the start and left the launch ledge.':'Lost support and fell into the canyon. The centre was at x = '+n1(at.x)+' m.';
    default:return REASONS[r.outcome]??r.outcome;
  }
}

function table(head,rows){
  return ['| '+head.join(' | ')+' |','| '+head.map(()=>'---').join(' | ')+' |',...rows.map(r=>'| '+r.join(' | ')+' |')].join('\n');
}
function motion(run){
  // Whole quarter seconds while they fit in 64 rows, then coarser steps.
  let step=.25;while(run.time/step>64)step*=2;
  const rows=[];
  for(let k=0;k*step<run.time;k++)rows.push(frameAt(run,k*step));
  rows.push(run.last);
  return {step,rows:rows.map(f=>[n2(f.t),n2(f.x),n2(f.y),n2(f.vx),n2(f.vy),f.phase,f.fan===null?'':f.fan+'°'])};
}

// `run` is one scored attempt from opening() or contest(). `board` lists
// {id,rank,gap,time,points}, where time is the scored clock at the landing
// line. Only `id` is shown as the reader's own row.
export function feedback(run,board,id,title='Your first attempt',standing='Standings after the first attempt'){
  const b=run.bill, s=run.score, d=b.design;
  const first=run.gap+FIELD.line, last=run.gap+FIELD.pad-FIELD.half;
  const out=[];
  out.push('## '+title+' · '+run.gap+' m gap');
  out.push('**'+REASONS[run.outcome]+'.** '+explain(run));
  out.push(run.ok?
    'Score '+n2(s.points)+' points: '+n2(s.distance)+' distance + '+n2(s.speed)+' speed + '+n2(s.savings)+' savings. Clock '+n2(run.clock)+' s at the landing line. The attempt ended at '+n2(run.time)+' s, after the '+FIELD.hold+'-second stop.':
    'Score 0.00 points. The attempt ended at '+n2(run.time)+' s.'+(run.clock===null?'':' The centre had passed the landing line at '+n2(run.clock)+' s.'));
  out.push('Design as tested\n'+JSON.stringify(d));
  out.push(table(['Purchase','Qty','Each','Cost','Carried kg'],b.items.map(i=>[i.label,i.quantity,money(i.price),money(i.cost),n1(i.mass)])));
  out.push('Spent '+money(b.total)+' of '+money(b.budget)+'. Unspent '+money(b.balance)+'. Moving mass '+n1(b.mass)+' kg. Launch energy '+kilo(b.launchEnergy)+' kJ. Impact allowance '+kilo(b.energyLimit)+' kJ. Braking '+n1(b.brake)+' m/s². Wing area '+n1(b.area)+' m². Deck '+b.deckLength+' m'+(b.deckLength?' with a bending limit of '+kilo(b.strength)+' kN·m':'')+'.');
  out.push('Positions are the centre of the carrier. x is metres past the near edge, so the start is x = −1, the far rim is x = '+run.gap+', the landing line is x = '+first+' and the stop line is x = '+last+'. Height is metres above the ledges.');
  // The solver places the line crossing inside a step, so it is not one of
  // its events. Show it in order, with the state interpolated at that instant.
  const events=[...run.events];
  if(run.clock!==null){
    const later=events.findIndex(e=>e.t>run.clock);
    events.splice(later<0?events.length:later,0,{...frameAt(run,run.clock),type:'landing line, clock stops'});
  }
  out.push(table(['Event','Time s','x m','Height m','Forward m/s','Vertical m/s'],
    events.map(e=>[e.type+(e.energy===undefined?'':' · '+kilo(e.energy)+' kJ'),n2(e.t),n2(e.x),n2(e.y),n2(e.vx),n2(e.vy)])));
  out.push('Peak height '+n2(run.peak)+' m. '+(run.touchdown===null?'No arrival on the ground past the landing line.':'Arrival on the ground past the landing line at x = '+n2(run.touchdown)+' m.')+
    (b.deckLength?' Highest bending load '+kilo(run.maxLoad)+' kN·m.':''));
  const m=motion(run);
  out.push('Measured motion every '+m.step+' s, then the final state\n'+table(['Time s','x m','Height m','Forward m/s','Vertical m/s','Phase','Fan'],m.rows));
  if(board){
    const rows=board.map(r=>[r.rank??'–',r.id===id?'You':'Another builder',r.gap===null?'missed':r.gap+' m',r.time===null?'–':n2(r.time)+' s',n2(r.points)]);
    out.push('## '+standing+'\n'+table(['Place','Builder','Gap','Clock','Points'],rows));
  }
  return out.join('\n\n')+'\n';
}
