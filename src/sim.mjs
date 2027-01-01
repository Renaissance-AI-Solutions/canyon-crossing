import {quote, BUDGET, FAN} from './catalog.mjs';
// `line` is the landing line, in metres into the far pad. A flight must come
// down past it, and the scored clock stops when the centre passes it.
export const FIELD=Object.freeze({start:-1,half:1,line:5,pad:36,drop:150,hold:2,limit:35,deployment:6});
export const GAPS=Object.freeze(Array.from({length:34},(_,i)=>15+5*i));
export const REASONS=Object.freeze({
  safe:'Safe crossing',buckled:'Bridge buckled',cliff:'Hit the cliff',lip:'Landed short',
  fall:'Fell into the canyon',impact:'Hard landing',overrun:'Missed the stop',timeout:'Out of time',
});
const g=9.81, rad=Math.PI/180, weightPerMetre=12*g;
const slow=(v,amount)=>Math.sign(v)*Math.max(0,Math.abs(v)-amount);
const clean=n=>Math.round(n*1e6)/1e6;

// The deck is pushed out from a fixed rig. It must support its own weight
// as a cantilever before its nose reaches the opposing bearing.
function moment(length,gap,x,mass){
  const L=Math.min(length,gap), load=mass*g;
  if(length<gap) return weightPerMetre*L*L/2 + load*Math.max(0,x);
  const u=Math.max(0,Math.min(x,L));
  return weightPerMetre*L*L/8 + load*u*(L-u)/L;
}

export function simulate(raw,gap=30,budget=BUDGET,hz=120){
  if(!GAPS.includes(gap))throw new RangeError('Gap must be '+GAPS[0]+'–'+GAPS.at(-1)+' metres in steps of five.');
  if(hz!==120 && hz!==240)throw new RangeError('Use the standard or convergence time step.');
  const bill=quote(raw,budget);
  if(!bill.ok)throw new RangeError('Over budget by $'+(-bill.balance)+'.');
  const {design:d,mass,deckLength,strength}=bill, dt=1/hz;
  const tDeploy=Math.ceil(deckLength/FIELD.deployment*hz);
  const first=gap+FIELD.line, last=gap+FIELD.pad-FIELD.half;
  let x=FIELD.start,y=0,vx=0,vy=0,length=0,peak=0,maxLoad=0,touchdown=null,impact=0;
  let outcome='',t=0,phase=tDeploy?'deploy':'ready',fan=null,landed=false,rest=-1,air=false,clock=null;
  const frames=[],events=[];
  const frame=()=>({t:clean(t),x:clean(x),y:clean(y),vx:clean(vx),vy:clean(vy),length:clean(length),phase,fan});
  const event=(type,extra={})=>events.push({...frame(),type,...extra});
  function finish(reason){outcome=reason;phase=reason;fan=null;event(reason);}
  function checkLoad(M,at=x){
    maxLoad=Math.max(maxLoad,M);
    if(M>strength){x=at;finish('buckled');return false;}
    return true;
  }
  function save(){if(!frames.length||frames.at(-1).t!==clean(t))frames.push(frame());else frames[frames.length-1]=frame();}
  function release(){
    const speed=Math.sqrt(2*bill.launchEnergy/mass);
    vx=speed*Math.cos(d.angle*rad); vy=speed*Math.sin(d.angle*rad);
    air=vy>0;phase=air?'flight':'roll';event('release');
  }
  if(!tDeploy)release();
  save();
  for(let i=1;i<=FIELD.limit*hz && !outcome;i++){
    t=i/hz;
    if(i<=tDeploy){
      length=Math.min(deckLength,FIELD.deployment*t);
      if((i-1)*FIELD.deployment*dt<gap && !checkLoad(weightPerMetre*Math.min(length,gap)**2/2))break;
      if(i===tDeploy)release();
    }else if(landed){
      phase='brake';fan=null;
      const prev=vx;vx=slow(vx,bill.brake*dt);
      x+=(prev+vx)*.5*dt;
      if(x>last || x<first){finish('overrun');break;}
      if(vx===0){
        phase='rest';
        if(rest<0){rest=i;event('stop');}
        if(i-rest>=FIELD.hold*hz){finish('safe');break;}
      }
    }else{
      const age=i-1-tDeploy;
      const pulse=d.pulses.find(p=>age>=p.at*(hz/10)&&age<(p.at+p.duration)*(hz/10));
      fan=pulse?.angle??null;
      let ax=pulse?FAN.thrust/mass*Math.cos(fan*rad):0;
      let ay=pulse?FAN.thrust/mass*Math.sin(fan*rad):0;
      // Constant-density planar air. Drag opposes travel, lift is orthogonal.
      const v=Math.hypot(vx,vy);
      if(v>1e-8){
        const q=.5*1.18*v*v;
        const drag=q*(.38+.075*bill.area)/mass;
        const lift=Math.min(1.25*g,q*.68*bill.area/mass*Math.max(0,vx/v));
        ax-=drag*vx/v+lift*vy/v; ay+=lift*vx/v-drag*vy/v;
      }
      const supported=x<=length || x>=gap;
      if(!air && (!supported || ay>g || vy>0))air=true;
      const x0=x,y0=y,ux=vx,uy=vy;
      if(!air){
        if(d.drive && vx<7)ax+=Math.min(320/mass,(7-vx)/dt);
        vx=slow(vx+ax*dt,.22*dt);vy=0;
        x+=(ux+vx)*.5*dt;phase='roll';
        // Sweep the supported path. The peak is at the free end of a
        // cantilever, or at midspan once both bearings carry the deck.
        const lo=Math.max(0,Math.min(x0,x)),hi=Math.min(length,gap,Math.max(x0,x));
        if(length && hi>0 && hi>=lo){
          const at=length<gap?hi:Math.max(lo,Math.min(hi,gap/2));
          if(!checkLoad(moment(length,gap,at,mass),at))break;
        }
        if(x>length && x<gap)air=true;
        if(x>=first){
          if(clock===null)clock=clean(t-dt*(x-first)/(x-x0));
          landed=true;touchdown=x;event('arrival');
        }
      }else{
        phase='flight';ay-=g;
        vx+=ax*dt;vy+=ay*dt;
        x+=(ux+vx)*.5*dt;y+=(uy+vy)*.5*dt;
        peak=Math.max(y,peak);
        // The scored clock stops where the centre passes the landing line,
        // in the air or on the ground. Place it inside the step, as the
        // contact below is, using the step before any contact shortens it.
        const xr=x;
        const cross=()=>{if(clock===null&&x0<first&&xr>=first)clock=clean(t-dt*(xr-first)/(xr-x0));};
        // Interpolate the contact instant, so a longer step cannot make
        // an otherwise short landing legal by skipping the edge.
        if(y<=0 && y0>0 && vy<0){
          const f=y0/(y0-y),hit=x0+(x-x0)*f;
          if(hit>=gap-FIELD.half || hit<=length){
            x=hit;y=0;vx=ux+f*(vx-ux);vy=uy+f*(vy-uy);
            if(x>last){finish('overrun');break;}
            if(x>=gap-FIELD.half && x<first && length<gap){finish('lip');break;}
            if(x>=first)cross();
            impact=.5*mass*vy*vy;
            event('touch',{energy:clean(impact)});
            if(x>=first)touchdown=x;
            if(impact>bill.energyLimit){finish('impact');break;}
            air=false;vy=0;
            if(x>=first){landed=true;fan=null;event('arrival');}
            else if(x>0 && length && !checkLoad(moment(length,gap,x,mass)))break;
          }
        }
        // Apply the stop line in the air as well as at touchdown. Test
        // after interpolation to avoid rejecting a legal earlier contact.
        if(x>last){finish('overrun');break;}
        if(y<0 && x>=gap-FIELD.half){finish('cliff');break;}
        if(y<0 && x<=length && vx<0){finish('cliff');break;}
        if(y<=-FIELD.drop){finish('fall');break;}
        if(air)cross();
      }
      if(x < -18){finish('fall');break;}
    }
    if(i%(hz/30)===0 || events.at(-1)?.t===clean(t))save();
  }
  if(!outcome)finish('timeout');
  save();
  // `time` is when the attempt ended. `clock` is the scored time at the line.
  return {bill,gap,ok:outcome==='safe',outcome,time:clean(t),clock,peak:clean(peak),touchdown:touchdown===null?null:clean(touchdown),
    impact:clean(impact),maxLoad:clean(maxLoad),frames,events,last:frames.at(-1)};
}
