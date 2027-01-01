import * as T from 'three';
import {terrain} from 'local-kit';
import {FIELD} from '../src/sim.mjs';
const v=(x,y,z)=>new T.Vector3(x,y,z);
export function mat(c,metalness=.02,roughness=.83){return new T.MeshStandardMaterial({color:c,roughness,metalness});}
export function piece(g,geo,m,x=0,y=0,z=0){
  const b=new T.Mesh(geo,m);b.position.set(x,y,z);b.castShadow=b.receiveShadow=true;g.add(b);return b;
}
export function box(g,m,x,y,z,w,h,d){return piece(g,new T.BoxGeometry(w,h,d),m,x,y,z);}
export function tube(g,m,a,b,r,r2=r,n=10){
  const start=v(...a),end=v(...b),dir=end.clone().sub(start);
  const e=piece(g,new T.CylinderGeometry(r2,r,dir.length(),n),m);
  e.position.copy(start).lerp(end,.5);e.quaternion.setFromUnitVectors(v(0,1,0),dir.normalize());
  return e;
}
export function recycle(g){
  const materials=new Set(),shapes=new Set();
  g.traverse(o=>{if(o.isMesh){materials.add(o.material);shapes.add(o.geometry);}});
  for(const a of materials)a.dispose();
  for(const a of shapes)a.dispose();
  g.clear();
}
function seed(n){
  return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};
}
function cliffStone(){
  const m=mat(0xffffff);m.side=T.DoubleSide;m.flatShading=true;
  m.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 rock;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nrock=position;');
    s.fragmentShader=`varying vec3 rock;
    float hashRock(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float noiseRock(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hashRock(i),hashRock(i+vec2(1.,0.)),f.x),mix(hashRock(i+vec2(0.,1.)),hashRock(i+1.),f.x),f.y);}
    `+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 p=rock;float cap=abs(normalize(cross(dFdx(p),dFdy(p))).y);
      vec2 corner=vec2(p.x*.75+p.z*.81,p.y);
      float wob=noiseRock(p.xz*.45)+noiseRock(corner*.63)*.27;
      float h=p.y+p.x*.055-wob*.31+sin(p.z*.37)*.22;
      float lam=noiseRock(vec2(h*1.09,5.))*.47+noiseRock(vec2(h*4.3,7.))*.29+noiseRock(vec2(1.,h*16.))*.24;
      float grain=noiseRock(corner*7.)*.22+noiseRock(p.xz*31.)*.09+noiseRock(corner*52.)*.17;
      float seam=smoothstep(.01,.085,abs(fract(h*.74)-.5));
      vec3 stone=mix(vec3(.14,.037,.023),vec3(.87,.38,.15),smoothstep(.03,.98,lam));
      vec3 sand=mix(vec3(.38,.11,.048),vec3(.88,.51,.235),smoothstep(.2,1.,wob));
      diffuseColor.rgb=mix(stone*(.76+.24*seam),sand,smoothstep(.54,.98,cap))*(.74+grain);
    `);
  };return m;
}
function mesa(g,sign){
  const rnd=seed(sign>0?12345:886), stone=cliffStone();
  const points=[],ix=[],nz=104,top=52,side=98;
  for(let j=0;j<=nz;j++){
    const z=-14+28*j/nz;
    const rim=Math.max(0,Math.abs(z)-2.28)*.68+1.08+.23*Math.sin(2*z)+.16*Math.sin(5*z);
    const crest=-.26-.13*Math.abs(z)+.15*Math.sin(z);
    for(let i=0;i<=top+side;i++){
      const u=(i-top)/side,depth=Math.max(0,u)**1.8;
      let x=sign*(rim+Math.max(0,(top-i)/top)**1.4*52),y=crest;
      if(i<=top){
        y+=.54*Math.sin(.55*x+.6*z)+.14*Math.sin(1.42*x-z)+.16*rnd();
        if(Math.abs(z)<2.7)y=-.32-.1*rnd();
      }else{
        y-=depth*158+.15*rnd();
        const s=Math.sin(2*z+u)*.37+Math.sin(4.2*z)*.23;
        x+=sign*(.21*Math.sin(y*3.25)+.16*Math.sin(y*4.5)+s+.14*rnd()+.32*Math.cos(y*.76)-Math.min(4,depth*11));
      }
      points.push(x,y,z);
      if(i>0&&j>0){
        const a=points.length/3-1,b=a-1,c=a-(side+top+1),d=c-1;
        if(sign===1)ix.push(d,c,b,b,c,a);else ix.push(d,b,c,b,a,c);
      }
    }
  }
  const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(points,3));geom.setIndex(ix);geom.computeVertexNormals();
  const rock=piece(g,geom,stone);rock.castShadow=false;
  // Loose stones, scrub and ochre boulders along the shoulders.
  const grass=[mat('#85872f'),mat('#c7aa4e'),mat('#a7a758')],rocks=[mat('#a54d31'),mat('#ce7142'),mat('#854632')];
  const body=new T.DodecahedronGeometry(1,0),tuft=new T.ConeGeometry(.1,1,4);
  const instances=Array.from({length:6},(_,i)=>new T.InstancedMesh(i<3?body:tuft,i<3?rocks[i]:grass[i-3],240));
  instances.forEach(o=>{o.count=0;o.receiveShadow=o.castShadow=true;g.add(o);});
  const t=new T.Object3D();
  const add=(k,x,y,z,w,h,d)=>{const inst=instances[k];if(inst.count===240)return;t.position.set(x,y,z);
    t.rotation.set((rnd()-.5)*.6,rnd()*5,(rnd()-.5)*.8);t.scale.set(w,h,d);t.updateMatrix();inst.setMatrixAt(inst.count++,t.matrix);};
  for(let i=0;i<180;i++){
    const z=(rnd()>.55?1:-1)*(3+8*rnd()),x=sign*(2+Math.max(0,Math.abs(z)-2.28)*.68+24*rnd());
    const y=-.26-.13*Math.abs(z)+.15*Math.sin(z)+.54*Math.sin(.55*x+.6*z)+.14*Math.sin(1.42*x-z);
    const radius=.1+rnd()**2*.75;
    add(Math.floor(3*rnd()),x,y,z,radius,radius*(.42+rnd()*.34),radius*.78);
    if(rnd()<.73)for(let k=0;k<6;k++)add(3+Math.floor(rnd()*3),x+rnd()*.56,y+.18,z+.5+rnd()*.24,.7,.23+rnd()*.6,.75);
  }
}
const LINE=FIELD.line;
function runway(g,sign){
  const L=sign===1?36:18;
  const pale=mat('#f4e4bf'),dark=mat('#23333e',.44),mid=mat('#65737b',.36),yellow=mat('#f7a832'),metal=mat('#425560',.54);
  const luminous=new T.MeshBasicMaterial({color:sign===1?'#adffdc':'#ffd068'});
  // Deck is flush with the simulation floor, warning stripes mark x=0.
  box(g,dark,sign*L/2,-.32,0,L,.57,5.3);
  for(let k=0;k<L;k+=2){
    const x=sign*(k+1);
    box(g,k%4===0?mid:metal,x,-.052,0,1.976,.10,5.2);
    for(const s of [-1,1]){
      box(g,pale,x,.004,2*s,1.96,.015,.06);
      box(g,dark,x,-.72,2.22*s,.21,1.18,.32);
      box(g,yellow,x,-.34,s*2.664,1.49,.10,.05);
    }
    box(g,pale,x,.009,0,.93,.022,.075);
  }
  for(let k=0;k<15;k++){const b=box(g,k%2?dark:yellow,sign*.33,.031,(k-7)*.336,.48,.04,.313);b.rotation.y=-.22;}
  for(let k=0;k<4;k++)box(g,sign===1?pale:yellow,sign*(1.68+k*.59),.023,1.22,.31,.04,.73);
  for(const s of [-1,1]){
    const x=sign*.77,z=2.45*s;
    box(g,dark,x,.14,z,.26,.32,.26);
    box(g,yellow,x,.38,z,.125,.36,.125);
    box(g,luminous,x,.62,z,.16,.26,.16);
  }
  if(sign===1){
    // The landing line. A flight has to come down past it, and the clock
    // stops when the centre of the carrier passes it.
    const green=mat('#18a874'),glow=new T.MeshBasicMaterial({color:'#6dffc6'});
    for(let k=0;k<16;k++)box(g,k%2?pale:green,LINE,.027,(k-7.5)*.321,.34,.03,.32);
    for(const side of [-1,1]){
      box(g,green,LINE,.34,2.43*side,.132,.64,.132);
      box(g,glow,LINE,.7,2.43*side,.21,.14,.21);
    }
    // Show the actual limit for the centre of the 2 m carrier.
    const red=mat('#ed412e'),lamp=new T.MeshBasicMaterial({color:'#ff523f'});
    for(let k=0;k<16;k++)box(g,k%2?pale:red,L-1,.027,(k-7.5)*.321,.34,.03,.32);
    for(const side of [-1,1]){
      box(g,red,L-1,.34,2.43*side,.132,.64,.132);
      box(g,lamp,L-1,.7,2.43*side,.21,.14,.21);
      box(g,red,L-.51,-.115,2.606*side,1.01,.2,.08);
    }
  }
  const mx=sign===1?1.6:-7.75;
  tube(g,dark,[mx,0,-2.35],[mx,3.25,-2.35],.043);
  for(let i=0;i<3;i++)tube(g,pale,[mx,.39+i,-2.35],[mx,.83+i,-2.35],.047);
  const signal=piece(g,new T.SphereGeometry(.083,10,7),luminous,mx,3.27,-2.35);
  const flag=new T.BufferGeometry();
  flag.setAttribute('position',new T.Float32BufferAttribute([0,0,0,0,-.77,0,sign*1.35,-.29,0],3));
  const cloth=mat(sign===1?'#36dfa4':'#ff9b20');cloth.side=T.DoubleSide;
  piece(g,flag,cloth,mx,3.15,-2.35);return signal;
}
export async function surroundings(scene){
  const group=new T.Group();scene.add(group);
  const a=new T.Group(),b=new T.Group();group.add(a,b);
  mesa(a,-1);mesa(b,1);runway(a,-1);runway(b,1);
  // Six source views with their actual camera axes, at the original distance.
  // Quads face inward. A small overlap keeps the sky continuous at the seams.
  const horizon=new T.Group();scene.add(horizon);
  const loader=new T.TextureLoader();
  const textures=await Promise.all(terrain.faces.map(face=>loader.loadAsync(face.photo)));
  const distance=terrain.distance;
  for(const [i,face] of terrain.faces.entries()){
    const tex=textures[i];tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
    const z=v(...face.dir).negate(),y=v(...face.up),x=y.clone().cross(z);
    const plane=piece(horizon,new T.PlaneGeometry(distance*2+.16,distance*2+.16),
      new T.MeshBasicMaterial({map:tex,depthWrite:false,fog:false}),...face.dir.map(n=>n*distance));
    plane.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
    plane.castShadow=plane.receiveShadow=false;plane.renderOrder=-50;
  }
  scene.background=new T.Color('#85b6dc');
  scene.fog=new T.FogExp2('#d1dce4',.0036);
  const sun=new T.DirectionalLight('#ffedcd',2.3);sun.position.set(48,69,28);sun.target.position.set(19,0,0);
  sun.castShadow=true;Object.assign(sun.shadow.camera,{left:-53,right:53,top:24,bottom:-26,near:1,far:200});
  sun.shadow.mapSize.set(1536,1024);sun.shadow.normalBias=.012;sun.shadow.bias=-.00012;
  scene.add(sun,sun.target,new T.HemisphereLight('#deefff','#e8a37d',1.75));
  const rim=new T.DirectionalLight('#c6dcff',1.3);rim.position.set(-5,8,-9);scene.add(rim);
  return {setGap(gap){b.position.x=gap;},sky(x,y){horizon.position.set(x,y,0);}};
}
