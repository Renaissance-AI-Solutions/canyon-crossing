// Packs web/, src/ and vendor/ into one offline file, Workshop.html. Needs esbuild: npm install.
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const esbuild=createRequire(import.meta.url)(process.env.ESBUILD_PATH||'esbuild');
const pathOf=p=>fileURLToPath(new URL('../'+p,import.meta.url)),read=p=>readFileSync(pathOf(p),'utf8'),b64=p=>readFileSync(pathOf(p)).toString('base64');
const out=process.argv[2]||pathOf('Workshop.html');
// The six faces come from one camera in the Canyon Drift game.
const camera=JSON.parse(read('examples/camera.json')),location=JSON.parse(read('vendor/canyon/location.json'));
const faces=camera.views.map((face,i)=>({...face,photo:'data:image/jpeg;base64,'+b64('vendor/canyon/face-'+(i+1)+'.jpg')}));
const terrain={distance:camera.distance,drop:location.rim,width:location.falls.width,top:location.falls.top,faces};
const robot=JSON.parse(read('vendor/apollo/apollo.json'));
const enc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const licenses=['three/LICENSE','apollo/LICENSE','fonts/barlow-LICENSE.txt','fonts/barlow-condensed-LICENSE.txt'].map(p=>enc(read('vendor/'+p))).join('\n\n');
let css=read('web/style.css');
for(const name of ['barlow-500.woff2','barlow-700.woff2','barlow-condensed-800.woff2'])css=css.replaceAll(name,'data:font/woff2;base64,'+b64('vendor/fonts/'+name));
const result=await esbuild.build({entryPoints:[pathOf('web/app.mjs')],bundle:true,write:false,minify:true,platform:'browser',target:'es2022',
  legalComments:'inline',charset:'utf8',format:'iife',plugins:[{name:'local-kit',setup(build){
    build.onResolve({filter:/^three$/},()=>({path:pathOf('vendor/three/three.module.js')}));
    build.onResolve({filter:/^local-kit$/},()=>({path:'local-kit',namespace:'pilot'}));
    build.onLoad({filter:/.*/,namespace:'pilot'},()=>({contents:'export const terrain='+JSON.stringify(terrain)+'; export const robot='+JSON.stringify(robot)+';',loader:'js'}));
  }}]});
const code=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const html=read('web/index.html').replace('/*INLINE_STYLES*/',()=>css).replace('<!--LICENSES-->',()=>licenses).replace('/*APP_BUNDLE*/',()=>code);
if(/<script[^>]+src=|<link[^>]+https?:/i.test(html))throw new Error('External dependency in workshop.');
writeFileSync(out,html);
console.log(out,Buffer.byteLength(html),'bytes',createHash('sha256').update(html).digest('hex'));
