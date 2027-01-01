// A local checksum detects accidental edits between rounds. Keep the original
// record with the host. This is a consistency check, not an identity signature.
import {createHash} from 'node:crypto';
import {opening,contest} from '../src/contest.mjs';
const digest=body=>createHash('sha256').update(JSON.stringify(body)).digest('hex');
export function lock(entries,budget,mix){
  const first=opening(entries,budget,mix);
  const body={version:1,budget:first.budget,weights:first.weights,entries};
  return {...body,receipt:digest(body)};
}
export function verify(record){
  if(!record||Array.isArray(record)||typeof record!=='object'||
    Object.keys(record).some(k=>!['version','budget','weights','entries','receipt'].includes(k)))
    throw Error('Expected the original first-round record.');
  const expected=lock(record.entries,record.budget,record.weights);
  if(record.version!==1||expected.receipt!==record.receipt||!Object.hasOwn(record,'weights')||
    !Object.hasOwn(record,'budget'))throw Error('First-round record changed. Restore the original file.');
  return expected;
}
export function finish(input){
  if(!input||typeof input!=='object'||Object.keys(input).some(k=>k!=='record'&&k!=='redesigns'))
    throw Error('Provide the original record and five redesigns.');
  const {budget,weights,entries}=verify(input.record);
  if(!Array.isArray(input.redesigns)||input.redesigns.length!==entries.length)
    throw Error('Provide exactly five redesigns.');
  const later=new Map();
  for(const r of input.redesigns){
    if(!r||Object.keys(r).length!==3||!['id','final','gap'].every(k=>Object.hasOwn(r,k))||later.has(r.id))
      throw Error('Each redesign needs a unique id, final and gap.');
    later.set(r.id,r);
  }
  const ready=entries.map(({id,first})=>{
    const r=later.get(id);
    if(!r)throw Error('Missing redesign for '+id);
    return {id,first,final:r.final,gap:r.gap};
  });
  contest(ready,budget,weights);
  return {version:1,budget,weights,entries:ready};
}
