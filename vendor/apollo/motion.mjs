// How the robot moves. Our own code (MIT), written for two robots: only Apollo is used here.
// A robot's own space: x ahead, y left, z up, feet on z = 0. pose(robot, act) gives one 4x4 matrix for every body in that space.
import * as T from 'three';
const V=(...a)=>new T.Vector3(...a),clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix=(a,b,u)=>a+(b-a)*u,smooth=u=>(u=clamp(u))*u*(3-2*u),PI=Math.PI;
const fromRows=r=>new T.Matrix4().set(...r.flat());
// names of the joints by what they do; sign: which way the maker counts
const ROLES={
  apollo:{yaw:'torso_yaw',roll:'torso_roll',pitch:'torso_pitch',look:'neck_yaw',nod:'neck_pitch',tilt:'neck_roll',lookSign:1,yawSign:-1,
    leg:s=>({hip:s+'_hip_fe',knee:s+'_knee_fe',foot:s+'_ankle_pd',hipBody:s+'_hip_fe_link',kneeBody:s+'_knee_fe_link',footBody:s+'_foot_link'}),
    arm:s=>({out:s+'_shoulder_aa',turn:s+'_shoulder_ie',up:s+'_shoulder_fe',elbow:s+'_elbow_fe',roll:s+'_wrist_roll',bend:s+'_wrist_pitch',hand:s+'_wrist_pitch_link',grip:[0,0,-.12]}),
    rest:{out:.10,up:.05,elbow:-.22,turn:0,roll:0,bend:0},outSign:{l:1,r:-1},L:'l',R:'r',stand:.985,sole:.0},
  g1:{yaw:'waist_yaw_joint',roll:'waist_roll_joint',pitch:'waist_pitch_joint',lookSign:1,yawSign:1,
    leg:s=>({hip:s+'_hip_pitch_joint',knee:s+'_knee_joint',foot:s+'_ankle_pitch_joint',hipBody:s+'_hip_pitch_link',kneeBody:s+'_knee_link',footBody:s+'_ankle_pitch_link'}),
    arm:s=>({out:s+'_shoulder_roll_joint',turn:s+'_shoulder_yaw_joint',up:s+'_shoulder_pitch_joint',elbow:s+'_elbow_joint',roll:s+'_wrist_roll_joint',bend:s+'_wrist_pitch_joint',hand:s+'_wrist_yaw_link',grip:[.13,0,0]}),
    rest:{out:.12,up:.18,elbow:1.05,turn:0,roll:0,bend:0},outSign:{left:1,right:-1},L:'left',R:'right',stand:.982,sole:0},
};
export class Robot{
  constructor(json,name){
    this.name=name;this.role=ROLES[name];this.bodies=json.bodies.map(b=>({...b}));          // its own joints: many robots are made from one file
    this.joint=new Map();this.at=new Map();
    this.bodies.forEach((b,i)=>{this.at.set(b.name,i);b.M=fromRows(b.m);b.J=b.joints.map(j=>{const q={...j,v:0,ax:V(...j.axis).normalize()};this.joint.set(j.name,q);return q})});
    this.W=json.bodies.map(()=>new T.Matrix4);this.tmp=new T.Matrix4;this.low=json.low;
    this.solve();this.fk();const r=this.role;
    // the legs, measured in the straight pose: from the hip to the knee to the ankle, seen from the side
    this.legs=[r.L,r.R].map(s=>{const l=r.leg(s),p=n=>V().setFromMatrixPosition(this.W[this.at.get(n)]),h=p(l.hipBody),k=p(l.kneeBody),f=p(l.footBody);
      return {...l,a:[k.x-h.x,k.z-h.z],b:[f.x-k.x,f.z-k.z],hipAt:h,ankle:f.z-this.low}});
    const g=this.legs[0];this.long=Math.hypot(...g.a)+Math.hypot(...g.b);
    this.hipHigh=g.hipAt.z;this.root=0;this.hands={};
    this.cache=new Map;
  }
  solve(){}
  set(name,v){if(name==null)return;const j=this.joint.get(name);if(!j)throw Error('no joint '+name);j.v=clamp(v,...j.range)}
  fk(root){
    const {bodies,W,tmp}=this;
    for(let i=0;i<bodies.length;i++){const b=bodies[i],M=W[i];
      if(b.parent>=0)M.multiplyMatrices(W[b.parent],b.M);else if(root)M.multiplyMatrices(root,b.M);else M.copy(b.M);
      for(const j of b.J)if(j.v)M.multiply(tmp.makeRotationAxis(j.ax,j.v));}
    return W;
  }
  // one leg: put the ankle at (x, z) seen from the hip, the foot tipped by `tip`
  leg(i,x,z,tip=0){
    const l=this.legs[i],[ax,az]=l.a,[bx,bz]=l.b,A=Math.hypot(ax,az),B=Math.hypot(bx,bz),d=clamp(Math.hypot(x,z),Math.abs(A-B)+.01,A+B-1e-4);
    // turning forward about y by q takes (x,z) to (x cos + z sin, -x sin + z cos)
    const turn=(p,q)=>[p[0]*Math.cos(q)+p[1]*Math.sin(q),-p[0]*Math.sin(q)+p[1]*Math.cos(q)],span=k=>{const b=turn([bx,bz],k);return Math.hypot(ax+b[0],az+b[1])};
    let lo=0,hi=2.55;const straight=span(0);if(straight<d){let best=0;for(let k=0;k<.6;k+=.01)if(span(k)>span(best))best=k;lo=best}
    for(let n=0;n<24;n++){const m=(lo+hi)/2;if(span(m)>d)lo=m;else hi=m}
    const k=(lo+hi)/2,b=turn([bx,bz],k),px=ax+b[0],pz=az+b[1],ang=(x,z)=>Math.atan2(-x,-z),h=ang(x,z)-ang(px,pz);
    this.set(l.hip,h);this.set(l.knee,k);this.set(l.foot,tip-h-k);
  }
  arm(side,p){const r=this.role,s=side?r.R:r.L,a=r.arm(s),q={...r.rest,...p},g=r.outSign[s];this.set(a.out,q.out*g);this.set(a.turn,q.turn*g);this.set(a.up,q.up);this.set(a.elbow,q.elbow);this.set(a.roll,q.roll*g);this.set(a.bend,q.bend*(this.name==='apollo'?g:1))}
  // Arm angles that bring a hand to a point in the body's space, found once by small steps and kept. aim: [x, y, z] for the left hand; the right one mirrors it.
  reach(key,aim,start={},torso={}){
    const id=key+JSON.stringify(aim)+JSON.stringify(torso);if(this.cache.has(id))return this.cache.get(id);
    const was=[...this.joint.values()].map(j=>j.v);const r=this.role,a=r.arm(r.L),h=this.at.get(a.hand),want=V(...aim),q={...r.rest,...start},names=['out','up','elbow','turn'],base={...q};
    for(const j of this.joint.values())j.v=0;this.set(r.pitch,torso.pitch??0);
    const err=()=>{this.arm(0,q);this.fk();const p=V(...a.grip).applyMatrix4(this.W[h]);let e=p.distanceToSquared(want);for(const n of names)e+=.0007*(q[n]-base[n])**2;return e};
    const p=V(...r.arm(r.L).grip);let e=err(),step=.25;
    while(step>.0008){let better=false;for(const n of names)for(const s of [1,-1]){const old=q[n];q[n]=old+s*step;const lim=this.joint.get(a[n]).range,v=q[n]*(n==='out'||n==='turn'?r.outSign[r.L]:1);if(v>=lim[0]&&v<=lim[1]){const f=err();if(f<e){e=f;better=true;continue}}q[n]=old}if(!better)step*=.5}
    this.arm(0,q);this.fk();const miss=V(...a.grip).applyMatrix4(this.W[h]).distanceTo(want);[...this.joint.values()].forEach((j,i)=>j.v=was[i]);const out={...q,miss};this.cache.set(id,out);return out;
  }
}
const blend=(p,q,u)=>{const o={};for(const k of ['out','up','elbow','turn','roll','bend'])o[k]=mix(p[k]??0,q[k]??0,u);return o};
// act: {go: metres walked, speed, stand (0..1 how still), carry 0..1, wide (half the box), high (how high the hands), lean, turn, look, nod, tilt, squat (m), arms:[left,right] overriding, to:[left,right] {p:[x,y,z] a point the hand goes to, u}, sway, run 0..1}
export function pose(R,act={}){
  const r=R.role,ap=R.name==='apollo',size=ap?1:.76,run=act.run??0,walk=1-(act.stand??0);
  for(const j of R.joint.values())j.v=0;
  const L=(act.stride??mix(1.42,1.95,run))*size,ph=((act.go??0)/L+(act.phase??0))*2*PI,duty=mix(.56,.38,run),reachF=L*duty/2,sway=act.sway??0;
  // the hips: as high as the longer leg allows, a little lower while walking, with the small bounce of every step
  const squat=act.squat??0,drop=mix(.012,.055+.05*run,walk)*size+squat+(act.carry??0)*.012,bob=walk*(.016+.05*run)*size*Math.cos(2*ph+mix(.6,2.4,run));
  const high=(R.long+R.legs[0].ankle)*r.stand-drop+bob+Math.sin(sway*1.3)*.0025,rootZ=high-R.legs[0].hipAt.z;
  const side=walk*.022*size*Math.cos(ph);
  const flight=act.up??0,tuck=act.tuck??0;
  const lean=(act.lean??0)+run*.16+walk*.035;
  for(const i of [0,1]){
    const u=((ph/(2*PI)+(i?.5:0))%1+1)%1;let x,z,tip;
    if(u<duty){const v=u/duty;x=mix(reachF,-reachF,v);z=0;tip=v>.72?smooth((v-.72)/.28)*.42:v<.14?-(1-v/.14)*.20:0;if(tip>0)z=tip*.10*size}
    else{const v=(u-duty)/(1-duty),s=smooth(v);x=mix(-reachF,reachF,s);z=(.115+.16*run)*size*Math.sin(PI*Math.pow(v,.8))*(1-.25*v)+.042*size*(1-smooth(v*3));tip=mix(.42,-.20,smooth(v*1.15))+.25*run*Math.sin(PI*v)}
    // standing: feet side by side, one a hand ahead
    const sx=(i?-.035:.045)*size+(act.step?.[i]??0),x1=mix(sx,x,walk),z1=mix(0,z,walk)+tuck*.24*size,t1=mix(0,tip,walk)+tuck*.5;
    R.leg(i,x1-R.legs[i].hipAt.x*0-(R.shift??0)+(act.back??0),-(high-R.legs[i].ankle)+z1,t1);
  }
  const twist=walk*(1-(act.carry??0)*.6)*(.10+.08*run)*Math.cos(ph);
  R.set(r.pitch,lean);R.set(r.yaw,((act.turn??0)-twist)*r.yawSign);R.set(r.roll,(act.roll??0)+walk*.018*Math.sin(ph));
  if(r.look){R.set(r.look,(act.look??0)+twist);R.set(r.nod,(act.nod??0)-lean*.55);R.set(r.tilt,act.tilt??0)}
  else R.set(r.yaw,((act.turn??0)-twist+(act.look??0)*.35)*r.yawSign);
  const c=smooth(act.carry??0),sw=walk*(1-c)*(ap?.36:.42)*(1+.5*run);
  const hold=c>0?R.reach('hold',[act.ahead??(ap?.44:.30),(act.wide??.17)+(ap?.03:.02),Math.round(((act.hold??(ap?1.13:.86))-rootZ)*500)/500],ap?{up:-.7,elbow:-1.2}:{up:-.1,elbow:.3},{pitch:0}):null;
  for(const i of [0,1]){
    const s=Math.cos(ph+(i?0:PI)),b={...r.rest,up:r.rest.up-sw*s,elbow:r.rest.elbow+(ap?-1:-1)*(walk*(.12+.10*Math.max(0,s))+run*(ap?1.1:1.0)),out:r.rest.out+.02*walk+Math.sin(sway+i*2)*.004};
    let q=hold?blend(b,hold,c):b;const to=act.to?.[i];if(to){const g=v=>Math.round(v*200)/200,[x,y,z]=to.p;q=blend(q,R.reach('to',[g(x),g(i?-y:y),g(z-rootZ)],ap?{up:-.7,elbow:-.9}:{up:-.2,elbow:.4}),to.u)}const own=act.arms?.[i];if(own)q=blend(q,{...r.rest,...own},own.u??1);R.arm(i,q);
  }
  const root=new T.Matrix4().makeTranslation(-(act.back??0)*0,side*.0,rootZ+flight);
  const M=R.root0??=fromRows(R.bodies[0].m).invert(),base=fromRows(R.bodies[0].m);
  const tiltM=new T.Matrix4().makeRotationY(act.whole??0);
  return R.fk(new T.Matrix4().copy(root).multiply(tiltM));
}
// where a robot stands in the hall: y up, `yaw` 0 looks along +z
const AXES=new T.Matrix4().set(0,1,0,0, 0,0,1,0, 1,0,0,0, 0,0,0,1);
export const inHall=(x,y,z,yaw,size=1)=>new T.Matrix4().makeTranslation(x,y,z).multiply(new T.Matrix4().makeRotationY(yaw)).multiply(new T.Matrix4().makeScale(size,size,size)).multiply(AXES);
