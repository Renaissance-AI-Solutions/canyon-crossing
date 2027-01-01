import {FIELD,GAPS} from './sim.mjs';

export const DEFAULT_WEIGHTS=Object.freeze({distance:50,speed:30,savings:20});
const keys=Object.keys(DEFAULT_WEIGHTS);
export function weights(raw=DEFAULT_WEIGHTS){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==keys.length||
    !keys.every(k=>Object.hasOwn(raw,k)&&Number.isInteger(raw[k])&&raw[k]>=0&&raw[k]<=100)||
    keys.reduce((sum,k)=>sum+raw[k],0)!==100)
    throw new RangeError('Distance, speed and savings must be whole points totalling 100.');
  return Object.freeze({distance:raw.distance,speed:raw.speed,savings:raw.savings});
}
// The solver records six decimals. Round each item once, in hundredths of a
// point, so the numbers on the card always add to the published total.
export function award(run,mix=DEFAULT_WEIGHTS){
  const w=weights(mix);
  if(!run.ok)return {distance:0,speed:0,savings:0,points:0};
  const distance=Math.round(100*w.distance*run.gap/GAPS.at(-1));
  const speed=Math.round(100*w.speed*(FIELD.limit*1e6-Math.round(run.clock*1e6))/(FIELD.limit*1e6));
  const savings=Math.round(100*w.savings*run.bill.balance/run.bill.budget);
  return {distance:distance/100,speed:speed/100,savings:savings/100,points:(distance+speed+savings)/100};
}
