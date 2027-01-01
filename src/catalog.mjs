// Prices are game dollars. The base is an 81 kg pilot in a 9 kg stabilised carrier.
export const BUDGET = 10000;
export const CATALOG = Object.freeze({
  deck:   {label:'Bridge bay',max:30,price:200,kg:0,base:700,fixed:'Deployment rig',effect:'2 m of road per bay. The rig stays on the ledge.'},
  braces: {label:'Truss kit',max:5,price:500,kg:0,effect:'Adds 40 kN·m of bending capacity to the road.'},
  drive:  {label:'Wheel drive',max:1,price:800,kg:12,effect:'Drives along supported ground up to 7 m/s.'},
  cells:  {label:'Launch cell',max:12,price:720,kg:0,base:950,fixed:'Launch rail',effect:'Adds 4 kJ of kinetic energy at release.'},
  wings:  {label:'Wing pair',max:8,price:350,kg:6,effect:'2.5 m² of lifting area with added drag.'},
  pads:   {label:'Impact pad',max:6,price:425,kg:2,effect:'Absorbs an extra 3 kJ at touchdown.'},
  brakes: {label:'Brake kit',max:4,price:390,kg:2,effect:'Adds 2.2 m/s² of braking force per unit mass.'},
});
export const FAN = Object.freeze({price:2150,kg:21,tick:70,thrust:1800});
const keys=Object.keys(CATALOG);
function check(ok,msg){ if(!ok) throw new RangeError(msg); }
function object(value,fields,where){
  check(value!==null && typeof value==='object' && !Array.isArray(value)
    && Object.getPrototypeOf(value)===Object.prototype,where+' must be a plain object');
  for(const key of Object.keys(value)) check(fields.includes(key),'Unknown '+where+' field '+key);
}
function whole(value,min,max,label){
  check(Number.isSafeInteger(value) && value>=min && value<=max,label+' must be a whole number from '+min+' to '+max);
  return value;
}
export function validateBudget(n){return whole(n,1,100000,'Budget');}

export function normalize(raw){
  object(raw,['name',...keys,'angle','pulses'],'design');
  check(typeof raw.name==='string' && /^[\p{Letter}\p{Number} ._'’+\-]{1,32}$/u.test(raw.name) && raw.name.trim().length>0,
        'Use a name with 1–32 letters, numbers, spaces or simple punctuation.');
  const d={name:raw.name.trim()};
  for (const k of keys) d[k]=whole(Object.hasOwn(raw,k)?raw[k]:0,0,CATALOG[k].max,CATALOG[k].label);
  d.angle=whole(Object.hasOwn(raw,'angle')?raw.angle:45,0,85,'Launch angle');
  check(!d.braces || d.deck,'Trusses require at least one bridge bay.');
  const pulses=Object.hasOwn(raw,'pulses')?raw.pulses:[];
  check(Array.isArray(pulses) && pulses.length<=3,'Use at most three fan pulses.');
  d.pulses=[];let end=0,used=0;
  for (const pulse of pulses){
    object(pulse,['at','duration','angle'],'pulse');
    const at=whole(pulse.at,0,200,'Pulse start');
    const duration=whole(pulse.duration,1,60,'Pulse length');
    const angle=whole(pulse.angle,0,180,'Fan angle');
    check(at>=end,'Fan pulses must be ordered and cannot overlap.');
    end=at+duration;used+=duration;
    d.pulses.push({at,duration,angle});
  }
  check(used<=60,'The fan has six seconds of power.');
  return d;
}
export function quote(raw,budget=BUDGET){
  validateBudget(budget);
  const design=normalize(raw), items=[];
  function buy(label,quantity,price,kg=0){
    items.push({label,quantity,price,cost:price*quantity,mass:kg*quantity});
  }
  buy('Robot and carrier',1,0,90);
  for(const key of keys){
    const part=CATALOG[key],count=design[key];
    if(!count)continue;
    if(part.base)buy(part.fixed,1,part.base);
    buy(part.label,count,part.price,part.kg);
  }
  const ticks=design.pulses.reduce((n,p)=>n+p.duration,0);
  if(ticks){
    buy('Vector fan',1,FAN.price,FAN.kg);
    buy('Power · 0.1 s',ticks,FAN.tick,.2);
  }
  const total=items.reduce((n,it)=>n+it.cost,0);
  const mass=Math.round(items.reduce((n,it)=>n+it.mass,0)*10)/10;
  return {design,items,total,mass,budget,balance:budget-total,ok:total<=budget,
    launchEnergy:4000*design.cells,energyLimit:2400+3000*design.pads,
    brake:3.2+2.2*design.brakes,area:2.5*design.wings,deckLength:2*design.deck,
    strength:design.deck?45000+40000*design.braces:0};
}
