import * as T from 'three';
import {surroundings,recycle} from './world.mjs';
import {craft} from './vehicle.mjs';
import {FIELD} from '../src/sim.mjs';
const clamp=(x,a,b)=>Math.min(b,Math.max(x,a));

export async function createView(host){
  let renderer=null,env=null;
  const canvas=document.createElement('canvas'),overlay=document.createElement('canvas');
  const ctx=overlay.getContext('2d');
  host.append(canvas,overlay);
  const scene=new T.Scene(),eye=new T.PerspectiveCamera(45,1,.08,700);
  const machine=new T.Group();scene.add(machine);
  const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'low-power',preserveDrawingBuffer:true});
  if(gl){
    renderer=new T.WebGLRenderer({canvas,context:gl,antialias:true});
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
    renderer.outputColorSpace=T.SRGBColorSpace;
    env=await surroundings(scene);
  }
  host.parentElement.dataset.engine=renderer?'webgl':'diagram';
  let width=0,height=0,dpr=1,gap=30,run,bill,col,low=0,update=()=>{};
  function resize(){
    const w=host.clientWidth,h=host.clientHeight,p=Math.min(2,window.devicePixelRatio||1);
    if(!w||!h||w===width&&height===h&&p===dpr)return;
    width=w;height=h;dpr=p;
    overlay.width=Math.round(w*p);overlay.height=Math.round(h*p);
    ctx.setTransform(p,0,0,p,0,0);
    if(renderer){renderer.setPixelRatio(p);renderer.setSize(w,h,false);}
  }
  function set(q,span,result,c){
    gap=span;bill=q;run=result;col=c;
    // A winged machine may dive below the ledges and climb out again.
    low=0;for(const f of run?.frames||[])if(f.y<low)low=f.y;
    if(renderer){
      recycle(machine);env.setGap(gap);update=craft(machine,bill,col,gap);
    }
  }
  const v=new T.Vector3();
  function project(x,y,z=0){
    v.set(x,y,z);v.project(eye);return [(1+v.x)*width/2,(1-v.y)*height/2];
  }
  function curve(map,offset){
    if(!run)return;
    ctx.save();ctx.beginPath();let lastX=-1e5,lastY=0;
    for(const f of run.frames){
      if((f.phase!=='flight'&&f.y<=.01)||f.y < -22)continue;
      const [x,y]=map(f.x,f.y+offset);
      if(Math.hypot(x-lastX,y-lastY)<.8)continue;
      ctx.lineTo(x,y);lastX=x;lastY=y;
    }
    ctx.lineWidth=3;ctx.strokeStyle='#28303e75';ctx.setLineDash([4,6]);ctx.lineCap='round';ctx.stroke();
    ctx.lineWidth=1.85;ctx.strokeStyle='#fffbe1';ctx.stroke();ctx.restore();
  }
  function rule(a,b,p){
    const unit=clamp(width/885,1,2.15),dx=b-a;if(dx<54*unit||p<38||p>height-40)return;
    a/=unit;b/=unit;p/=unit;
    const mid=(a+b)/2;ctx.save();ctx.scale(unit,unit);ctx.strokeStyle='#fff5dcec';ctx.shadowColor='#25201b';ctx.shadowBlur=3;
    ctx.lineWidth=1.3;ctx.beginPath();
    for(const [x,dir] of [[a,1],[b,-1]]){
      ctx.moveTo(x,p-6);ctx.lineTo(x,p+6);
      ctx.moveTo(x,p);ctx.lineTo(mid-dir*28,p);
      ctx.moveTo(x+dir*7,p-3);ctx.lineTo(x,p);ctx.lineTo(x+dir*7,p+3);
    }
    ctx.stroke();ctx.shadowBlur=0;ctx.beginPath();ctx.roundRect(mid-25,p-12,50,24,5);
    ctx.fillStyle='#102029e8';ctx.fill();ctx.fillStyle='#fff8dc';ctx.font='700 13px Barlow, sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(gap+' m',mid,p+.35);ctx.restore();
  }
  function profile(f,showPath){
    const floor=Math.min(-5,low-2),top=Math.max(6,(run?.peak||0)+2);
    const total=gap+46;
    const scale=Math.min(width*.94/total,(height*.64)/(top-floor));
    const left=width/2-(gap/2+13)*scale,base=height/2+(top+floor)*scale/2;
    const map=(x,y)=>[left+x*scale,base-y*scale];
    const c=ctx;c.save();c.fillStyle='#13232b';c.fillRect(0,0,width,height);
    c.lineWidth=1;
    for(let i=-30;i<gap+50;i+=5){
      c.strokeStyle=i%10===0?'#28414b':'#1e3540';
      c.beginPath();c.moveTo(map(i,0)[0],0);c.lineTo(map(i,0)[0],height);c.stroke();
    }
    for(let j=-160;j<230;j+=5){
      c.strokeStyle=j%10===0?'#28414b':'#1e3540';c.beginPath();c.moveTo(0,map(0,j)[1]);c.lineTo(width,map(0,j)[1]);c.stroke();
    }
    const right=map(gap,0)[0],end=map(gap+36,0)[0];
    c.fillStyle='#453c35';c.fillRect(0,base,left,height);c.fillRect(right,base,end-right,height);
    c.fillStyle='#ffb255';c.fillRect(0,base,left,3);c.fillStyle='#6edcb9';c.fillRect(right,base,end-right,3);
    c.textAlign='center';c.font='700 11px Barlow';c.fillText('LANDING PAD',(right+end)/2,base+21);
    c.fillStyle='#ff8a76';c.fillRect(end-scale-1,base-7,3,13);
    c.fillStyle='#6edcb9';c.fillRect(map(gap+FIELD.line,0)[0]-1,base-7,3,13);
    if(f.length){c.fillStyle=col;c.fillRect(left,base,scale*f.length,4);}
    if(showPath)curve(map,0);
    const [x,y]=map(f.x,f.y);
    c.strokeStyle='#fff9e4';c.lineWidth=1.4;c.fillStyle=col;
    c.beginPath();c.roundRect(x-scale,y-Math.max(2*scale,9),scale*2,Math.max(2*scale,9),2);c.fill();c.stroke();
    c.beginPath();c.arc(x,y-Math.max(2*scale,9)-4,4,0,2*Math.PI);c.fill();c.stroke();
    rule(left,right,base+30);c.restore();
  }
  function draw(f,mode,showPath){
    resize();if(!width||!height)return;
    ctx.clearRect(0,0,width,height);
    const diagram=!renderer||mode==='diagram';
    canvas.style.visibility=diagram?'hidden':'visible';
    if(diagram){profile(f,showPath);return;}
    update(f);
    const pose=typeof mode==='object'?mode:{kit:0,establish:0,follow:mode==='close'?1:0};
    const {kit,establish,follow}=pose,close=kit+follow;
    const mix=(a,b,p)=>a+(b-a)*p;
    const aspect=width/height,peak=run?.peak||0;
    const wide=Math.max(gap+Math.max(17,gap*.48),(peak+6)*aspect*1.5);
    // Track the run-out when the pilot rolls beyond the centre of the landing.
    const over=Math.max(0,f.x-gap-1);
    const focusX=mix(gap*.5+over,f.x+1.05,close);
    const focusY=mix(Math.max(1.65,Math.min(peak*.36,16))+Math.min(0,f.y+4),f.y+1.15,close);
    const span=mix(wide,Math.max(6.6,5.45*aspect),close);
    const reach=.815*span;
    const camX=focusX+reach*(.032*(1-close-establish)-.26*establish+.39*kit+.20*follow);
    eye.aspect=aspect;
    eye.fov=2*Math.atan(span/(2*reach*aspect))*180/Math.PI;
    eye.position.set(camX,focusY+(.132*(1-close-establish)+.34*establish+.23*kit+.18*follow)*reach,reach);
    eye.lookAt(focusX,focusY,0);eye.updateProjectionMatrix();eye.updateMatrixWorld();
    env.sky(focusX,Math.min(0,focusY));renderer.render(scene,eye);
    if(showPath)curve(project,.85);
    if(close<.2&&over<2&&f.y>-5){
      ctx.globalAlpha=1-close/.2;
      const a=project(0,0,0),b=project(gap,0,0);
      rule(a[0],b[0],Math.min(height*.745,Math.max(a[1],b[1])+height*.135));
      ctx.globalAlpha=1;
    }
  }
  return {set,draw,webgl:!!renderer};
}
