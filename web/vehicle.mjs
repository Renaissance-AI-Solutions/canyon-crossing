import * as T from 'three';
import {robot} from 'local-kit';
import {Robot,pose,inHall} from '../vendor/apollo/motion.mjs';
import {piece,mat,box,tube} from './world.mjs';
const tau=Math.PI*2;
function pilot(parent,paint){
  const machine=new Robot(robot,'apollo');
  const geometry=[];
  const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.54,metalness:.22});
  const colors=['#f3f1e5','#2a3035',paint,'#aebacf','#d6dcd8','#102335','#e4e6e3'].map(v=>new T.Color(v));
  for(const [idx,body] of robot.bodies.entries()){
    if(!body.mesh)continue;
    const data=Uint8Array.from(atob(body.mesh),s=>s.charCodeAt(0));
    const buf=new DataView(data.buffer),n=data.byteLength/robot.stride;
    const points=new Float32Array(n*3),normals=new Float32Array(n*3),color=new Float32Array(n*3);
    for(let i=0;i<n;i++){
      const p=i*robot.stride;
      const rgb=colors[buf.getUint8(p+15)]||colors[0],light=(buf.getUint8(p+16)/255)**.8;
      for(let j=0;j<3;j++){
        points[i*3+j]=buf.getFloat32(p+j*4,true);
        normals[i*3+j]=buf.getInt8(p+12+j)/127;
        color[i*3+j]=rgb["rgb"[j]]*light;
      }
    }
    const shape=new T.BufferGeometry();
    for(const [name,values] of [['position',points],['normal',normals],['color',color]])shape.setAttribute(name,new T.BufferAttribute(values,3));
    const mesh=piece(parent,shape,metal);mesh.matrixAutoUpdate=false;geometry.push({mesh,idx});
  }
  const root=inHall(-.07,.47,0,1.35);
  return f=>{
    const landing=f.phase==='brake'?Math.max(0,Math.min(1,Math.abs(f.vx)/20)):0;
    const lift=Math.min(.15,Math.abs(f.vy)*.008);
    const arm={up:-.57,elbow:-.86,out:.17};
    const matrices=pose(machine,{stand:1,squat:.12+.085*landing+lift*.3,step:[-.12,.13],lean:.13+landing*.19,
      nod:-.1,look:-.31,sway:f.t*.64,arms:[arm,arm]});
    for(const {mesh,idx} of geometry){mesh.matrix.multiplyMatrices(root,matrices[idx]);mesh.matrixWorldNeedsUpdate=true;}
  };
}

export function craft(parent,q,paint,span){
  const d=q.design;
  const cab=new T.Group();parent.add(cab);
  const panel=mat(paint,.26,.47),dark=mat('#1a2730',.28,.46),white=mat('#ede8d7',.16),steel=mat('#82929b',.68,.34);
  const tire=mat('#202327',.04,.82),light=new T.MeshBasicMaterial({color:'#ffefb6'});
  const drive=pilot(cab,paint);
  box(cab,dark,0,.27,0,1.94,.24,1.05);
  box(cab,panel,0,.39,0,1.85,.13,1.04);
  box(cab,white,0,.468,0,1.2,.032,.65);
  const wheels=[],rotors=[];
  // Short-range occlusion underneath the carrier where the directional
  // shadow map loses contact detail at the far end of the landing pad.
  const shadowMaterial=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{amount:{value:1}},
    vertexShader:'varying vec2 at;void main(){at=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 at;uniform float amount;void main(){float a=1.-smoothstep(.12,.5,length(at-.5)); gl_FragColor=vec4(.017,.019,.024,.46*a*amount);}'
  });
  const contact=piece(parent,new T.PlaneGeometry(3.4,2.25),shadowMaterial,0,.045,0);
  contact.receiveShadow=contact.castShadow=false;contact.rotation.x=-Math.PI/2;
  for(const side of [-1,1]){
    const z=.54*side;
    box(cab,panel,0,.28,z,1.86,.2,.08);
    box(cab,white,-.31,.29,z+.045*side,.47,.091,.01);
    for(let k=0;k<d.pads;k++)box(cab,dark,-.23+.095*k,.38,z+.054*side,.049,.1,.012);
    tube(cab,steel,[.48,.45,.27*side],[.53,1.44,.29*side],.022);
    tube(cab,dark,[.5,1.43,.29*side],[.38,1.44,.29*side],.043);
    for(const s of [-1,1]){
      const x=.71*s;
      const wheel=piece(cab,new T.CylinderGeometry(.242,.242,.15,20),tire,x,.243,z);
      wheel.rotation.x=Math.PI/2;wheels.push(wheel);
      tube(cab,d.drive?panel:steel,[x,.243,z],[x,.243,z+.097*side],.145,.145,14);
      tube(cab,dark,[x,.243,z],[x,.243,z+.113*side],.061);
    }
    box(cab,light,.967,.31,z*.74,.055,.082,.18);
    if(d.brakes)box(cab,steel,-.64,.51,z,.49,.12,.13);
  }
  box(cab,dark,-.4,1.13,0,.12,1.34,.61);
  tube(cab,steel,[.53,1.43,.29],[.53,1.43,-.29],.035);
  // A high wing keeps the articulated pilot visible in the side cameras.
  if(d.wings){
    const span=Math.sqrt(5*2.5*d.wings),chord=2.5*d.wings/span;
    for(const side of [-1,1]){
      const wing=new T.Group();cab.add(wing);wing.position.set(-.24,2.38,0);wing.rotation.x=-side*.077;
      const half=span*.5;
      box(wing,panel,0,0,side*half*.5,chord,.095,half);
      box(wing,dark,0,0,side*half*.92,chord*1.02,.115,.105);
      box(wing,white,0,0,side*half*.81,chord*1.014,.11,.128);
      tube(wing,steel,[-chord*.39,0,0],[-chord*.39,0,half*side],.059);
      for(let i=0;i<2;i++)tube(cab,dark,[-.43+i*.82,.46,.43*side],[-.26,2.38+half*.044,half*.625*side],.038);
      tube(cab,steel,[-.38,1.65,.25*side],[-.38,2.38,.26*side],.041);
    }
  }
  if(d.pulses.length){
    for(const side of [-1,1]){
      const body=new T.Group();cab.add(body);body.position.set(-.36,1.18,side*.87);
      tube(cab,dark,[-.36,1.18,.14*side],[-.36,1.18,side*.89],.089);
      const ring=piece(body,new T.TorusGeometry(.56,.086,9,32),panel);ring.rotation.y=Math.PI/2;
      const rotor=new T.Group();body.add(rotor);
      for(let k=0;k<5;k++){
        const arm=new T.Group();rotor.add(arm);arm.rotation.x=tau*k/5;
        box(arm,steel,0,.29,0,.036,.47,.136).rotation.y=.35;
      }
      tube(body,white,[-.17,0,0],[.23,0,0],.122,.12);
      rotors.push({body,rotor});
    }
  }
  if(d.cells){
    for(const s of [-1,1]){
      const z=s*1.1;
      box(parent,dark,-2.6,.11,z,4.6,.22,.25);
      for(let k=0;k<d.cells;k++)box(parent,panel,-4.62+k*.318,.255,z,.24,.095,.24);
      tube(parent,steel,[-4.75,.34,z],[-1,.34,z],.06);
      tube(parent,panel,[-4.75,.05,z],[-4.75,.58,z],.127);
    }
    box(parent,dark,-4.75,.2,0,.26,.39,2.5);
  }
  const segments=[];
  if(d.deck){
    box(parent,dark,-2.5,-.65,0,5,.54,2.5);
    for(let i=0;i<d.deck;i++){
      const unit=new T.Group();parent.add(unit);
      box(unit,steel,1,-.085,0,1.99,.17,2.32);
      for(const s of [-1,1]){
        const z=1.05*s,h=.38+.13*d.braces;
        box(unit,panel,1,-.12,z,1.99,.15,.13);
        box(unit,white,1,.008,z,1.63,.016,.077);
        tube(unit,dark,[0,-h,z],[2,-h,z],.065);
        tube(unit,panel,[0,-.14,z],[1,-h,z],.06);
        tube(unit,panel,[1,-h,z],[2,-.14,z],.06);
      }
      unit.position.x=i*2;segments.push(unit);
    }
  }
  return frame=>{
    cab.position.set(frame.x,frame.y,0);drive(frame);
    contact.visible=frame.y>=0&&frame.y<1.25&&(frame.x<=frame.length||frame.x>=span);
    contact.position.x=frame.x;shadowMaterial.uniforms.amount.value=Math.max(0,1-frame.y/1.25);
    for(const wheel of wheels)wheel.rotation.y=-frame.x/.242;
    for(const {body,rotor} of rotors){
      const aim=frame.fan??d.pulses.filter(p=>p.at<=frame.t*10).at(-1)?.angle??d.pulses[0].angle;
      body.rotation.z=aim*Math.PI/180;
      rotor.rotation.x=frame.t*(frame.fan===null?1.4:25);
    }
    segments.forEach((g,i)=>{const u=Math.min(1,(frame.length-2*i)*.5);g.visible=u>0;g.scale.x=Math.max(.0001,u);});
  };
}
