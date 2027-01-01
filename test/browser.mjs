// Run explicitly after packaging. No dev server or remote browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const url=pathToFileURL(path.join(ROOT,'Workshop.html')).href;
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const out=path.join(ROOT,'checks');
assert.ok(fs.existsSync(path.join(ROOT,'Workshop.html')),'missing offline workshop');
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'chromium',headless:true,args:[...(process.platform==='darwin'?['--use-angle=metal']:[]),'--ignore-gpu-blocklist','--enable-gpu','--disable-background-networking']});
const errors=[];
try{
 for (const [w,h,scheme] of [[1440,940,false],[390,844,true],[390,844,false],[1030,760,false],[320,730,true]]){
  const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1,offline:true});
  page.setDefaultTimeout(11000);
  page.on('request',r=>{if(!/^(file:|blob:|data:)/.test(r.url())) errors.push('external request '+r.url());});
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,1200));});
  if(scheme)await page.addInitScript(()=>{const orig=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(n,...a){return n.startsWith('webgl')?null:orig.call(this,n,...a)};});
  await page.goto(url);
  const wait=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const $=s=>page.locator(s);
  await page.waitForSelector('[data-ready="yes"]',{timeout:22000});
  await page.evaluate(()=>document.fonts.ready);
  await wait();
  assert.match(await $('.tray-heading').textContent(),/Test designs.*No AI entries/,'the page opens on labelled test designs');
  const overflow=()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
  assert.ok(await overflow()<=1,'overflow at '+w);
  assert.equal(await $('[data-entry]').count(),5);
  assert.equal(await $('#cost').textContent(),'$6,105');
  assert.equal(await $('.viewport').getAttribute('data-engine'),scheme?'diagram':'webgl','graphics at '+w);
  const shot=async name=>{await wait(); await page.screenshot({path:path.join(out,name+'.jpg'),type:'jpeg',quality:88,fullPage:!(await $('dialog[open]').count())})};
  await shot('workshop-'+w+(w===390&&!scheme?'-3d':''));
  assert.equal(await $('#mix').count(),1,'Show and edit score weights');
  assert.match(await $('#mix').innerText(),/50.+30.+20/s);
  await $('#play').click();await page.waitForFunction(()=>Number(document.querySelector('#timeline').value)>0);
  await $('#play').click();
  await $('#timeline').focus();await page.keyboard.press('End');await wait();
  assert.match(await $('#outcome').innerText(),/safe crossing/i);
  assert.match(await $('#outcome').innerText(),/pts/);
  if(w===1440)await shot('finish');
  await $('[data-entry="1"]').click();await wait();
  assert.equal(await $('#cost').innerText(),'$5,000');
  await $('[data-step="braces:-1"]').click();
  await $('#timeline').focus();await page.keyboard.press('End');await wait();
  assert.match(await $('#outcome').innerText(),/buckled/i);
  await $('#reset').click();
  await $('#budget').fill('4500');await $('#budget').press('Tab');
  assert.equal(await $('#play').isDisabled(),true);
  assert.match(await $('#outcome').innerText(),/budget/i);
  await $('#standings').click();
  assert.equal(await $('[data-fix]').count(),10,'identify each over-budget attempt');
  assert.match(await $('dialog[open]').innerText(),/over budget/i);
  assert.equal(await $('[data-weight]').count(),3);
  assert.equal(await $('dialog[open] #winner').count(),0);
  await $('[data-fix="1:2"]').click();assert.equal(await $('#gap').inputValue(),'50');
  assert.equal(await $('#cost').innerText(),'$8,000');
  await $('#budget').fill('10000');await $('#budget').press('Tab');
  assert.equal(await $('#play').isEnabled(),true);
  await $('#round2').click(); await $('#gap').selectOption('40');
  assert.equal(await $('#gap').inputValue(),'40');
  await $('#reset').click();assert.equal(await $('#gap').inputValue(),'50');
  if(w===1440){
    await $('#timeline').focus();await page.keyboard.press('End');await wait();
    await $('#camera-close').click();await shot('bridge');
    await $('#camera-wide').click();
  }
  await $('[data-entry="2"]').click();
  assert.equal(await $('#gap').inputValue(),'45');
  await $('#reset').click();await $('#round1').click();
  assert.ok(await $('#gap').isDisabled());
  if(w===1440||w===320){
    await $('#timeline').focus();await page.keyboard.press('End');await wait();
    assert.match(await $('#outcome').innerText(),/safe crossing/i);
    const length=$('[data-pulse="0"][data-prop="duration"]');
    await length.fill('7');
    assert.doesNotMatch(await $('#outcome').innerText(),/safe crossing|pts/i,'invalidate the previous run during editing');
    assert.match(await $('#outcome').innerText(),/pulse/i);
    assert.equal(await length.getAttribute('aria-invalid'),'true');
    for(const btn of ['play','timeline','export','watch','standings','mix'])assert.ok(await $('#'+btn).isDisabled(),btn+' blocked during an invalid edit');
    await $('#budget').fill('13000');assert.ok(await $('#play').isDisabled(),'changing budget cannot clear an invalid pulse');
    await $('#budget').fill('10000');await length.fill('2.2');assert.ok(await $('#play').isEnabled());
    assert.equal(await $('#cost').innerText(),'$6,170');
    await length.fill('2.1');assert.equal(await $('#cost').innerText(),'$6,100');
    for(const btn of ['play','timeline','export','watch','standings','mix'])assert.ok(await $('#'+btn).isEnabled(),btn+' available after repair');
    await $('#more').click();
    const start=$('[data-pulse="1"][data-prop="at"]');
    await start.fill('0');assert.ok(await $('#watch').isDisabled(),'overlap');
    await start.fill('2.1');assert.ok(await $('#watch').isEnabled());
    await $('[data-remove="1"]').click();assert.equal(await $('#cost').innerText(),'$6,100');
  }
  await $('#standings').click();await $('dialog[open] tbody').waitFor();assert.equal(await $('dialog[open] tbody tr').count(),5);
  assert.match(await $('#winner').innerText(),/Kestrel.*45\.49/);
  assert.match(await $('#margin').innerText(),/0\.85.*04.*0\.00.*[−-]0\.92.*\+1\.77/s,'show how the three weights decide first place');
  const modalWidth=()=>page.evaluate(()=>{const d=document.querySelector('dialog');return d.scrollWidth-d.clientWidth;});
  assert.ok(await modalWidth()<=1,'standings overflow at '+w);
  if(w===1440||w===390&&!scheme) await shot(w===1440?'leaderboard':'leaderboard-phone');
  if(w===1440){
    await $('#exact summary').click();
    await $('#exact-distance').fill('42');await $('#exact-speed').fill('33');
    assert.equal(await $('#apply-mix').isDisabled(),true);
    await $('#exact-savings').fill('25');await $('#apply-mix').click();
    assert.deepEqual(await page.locator('[data-weight]').evaluateAll(ns=>ns.map(el=>el.valueAsNumber)),[42,33,25]);
  }
  await $('#weight-distance').focus();await page.keyboard.press('End');
  assert.match(await $('#winner').innerText(),/Switchback.*27\.78/);
  assert.equal(await $('#weight-savings').inputValue(),'0');
  assert.match(await $('#margin').innerText(),/2\.78.*\+2\.78/s);
  await $('[data-mix="speed"]').click();assert.match(await $('#winner').innerText(),/Sunbird/);
  await $('[data-mix="savings"]').click();assert.match(await $('#winner').innerText(),/Switchback/);
  assert.match(await $('#margin').innerText(),/11\.00.*\+11\.00/s);
  await $('[data-mix="default"]').click();
  await $('#weight-distance').focus();await page.keyboard.press('ArrowRight');
  const values=()=>page.locator('[data-weight]').evaluateAll(ns=>ns.map(el=>el.valueAsNumber));
  assert.deepEqual(await values(),[51,29,20]);
  await page.keyboard.press('Escape');
  await $('#mix').click();assert.deepEqual(await values(),[51,29,20]);
  await $('[data-replay="2:2"]').click();await wait();
  assert.equal(await $('#design-name').innerText(),'KESTREL');
  assert.equal(await $('#gap').inputValue(),'45');
  await $('#rewind').click();
  await $('#rules').click();assert.match(await $('dialog[open]').innerText(),/seconds/);
  if(w===1440){
    assert.equal(await $('#save-brief').count(),1,'export the current brief');
    const output=page.waitForEvent('download');
    await $('#save-brief').click();
    const rules=fs.readFileSync(await (await output).path(),'utf8');
    assert.match(rules,/51 points.*distance/i);assert.match(rules,/29 points.*speed/i);
    assert.doesNotMatch(rules,/Sunbird|Switchback|Firefly|Kestrel|Flat Iron/);
  }
  await page.keyboard.press('Escape');
  if(w===1440){
    const download=page.waitForEvent('download');await $('#export').click();const file=await download;
    const data=fs.readFileSync(await file.path(),'utf8');const doc=JSON.parse(data);assert.equal(doc.entries.length,5);
    assert.deepEqual(doc.weights,{distance:51,speed:29,savings:20});
    await $('#mix').click();await $('[data-mix="default"]').click();await page.keyboard.press('Escape');
    await $('#import-data').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"entries":0}')});
    await page.waitForFunction(()=>document.getElementById('notice').textContent.length>0);
    await $('#import-data').setInputFiles({name:'kit.json',mimeType:'application/json',buffer:Buffer.from(data)});
    await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('Loaded kit'));
    await wait();assert.equal(await $('[data-entry]').count(),5);
    await $('#mix').click();assert.deepEqual(await values(),[51,29,20]);await page.keyboard.press('Escape');
  }
  assert.equal(await $('#watch').count(),1,'open two-round presentation');
  assert.ok(await $('#watch svg').isVisible(),'visible play button at '+w);
  await $('#mix').click();await $('[data-mix="default"]').click();await page.keyboard.press('Escape');
  await $('#watch').click();await $('#screen[open]').waitFor();
  await page.waitForFunction(()=>document.getElementById('show-time').valueAsNumber>0);
  await $('#show-play').click();await wait();
  // At 1440 px the samples were saved and loaded back above, so they count as a loaded file.
  assert.match(await $('#screen').innerText(),w===1440?/replay · loaded entries/i:/rehearsal · test designs|rehearsal/i);
  const showOverflow=()=>page.evaluate(()=>{
    const d=document.querySelector('#screen');
    return Math.max(d.scrollWidth-d.clientWidth,d.scrollHeight-d.clientHeight);
  });
  assert.ok(await showOverflow()<=1,'replay overflow at '+w+'×'+h);
  await $('#show-next').click();
  assert.match(await $('#screen').innerText(),/Switchback/i);
  await $('#show-prev').click();
  await $('#show-time').focus();await page.keyboard.press('Home');
  await wait();
  assert.match(await $('#screen').innerText(),/land past the landing line, then stop/i);
  if(w===1440)await shot('opening');
  if(w===1440){
    const seek=t=>page.evaluate(v=>{const el=document.getElementById('show-time');el.value=v;el.dispatchEvent(new Event('input'));},t);
    await seek(12.6);assert.match(await $('#show-note').innerText(),/hold.*\d\.\d \/ 2\.0 s/i);
    await seek(14.0);assert.match(await $('#show-note').innerText(),/distance.*speed.*sav/i);
    await seek(48);assert.match(await $('#show-note').innerText(),/m\/s.*stop line/i);
  }
  await $('#show-time').focus();await page.keyboard.press('End');await wait();
  assert.match(await $('#screen').innerText(),/Kestrel/i);
  assert.match(await $('#screen').innerText(),/final scores/i);
  assert.match(await $('#screen').innerText(),/45\.49/);
  assert.equal(await $('#show-play').getAttribute('aria-label'),'Replay trials');
  assert.ok(await showOverflow()<=1,'podium overflow at '+w);
  if(w===1440||w===390&&!scheme)await shot('podium-'+w);
  await page.keyboard.press('Escape');await wait();
  assert.equal(await $('.viewport #scene').count(),1);
  await $('#play').click();await page.waitForFunction(()=>document.getElementById('timeline').valueAsNumber>0);
  await $('#rewind').click();
  assert.ok(await overflow()<=1);
  if(w===1440||w===320){
    const list=JSON.parse(fs.readFileSync(path.join(ROOT,'examples/pilot.json'),'utf8'));
    for(const row of list){row.id='team-'+row.id;row.first.name='Scout';row.final.name='Scout';}
    await $('#import-data').setInputFiles({name:'same-name.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(list))});
    await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('Loaded same-name'));
    assert.match(await $('.tray-heading').textContent(),/Loaded entries.*From same-name\.json/,'a loaded file is not called test designs');
    await $('#standings').click();
    assert.equal(await $('#modal-heading').textContent(),'Standings');
    for(const row of list)assert.match(await $('#ranking').textContent(),new RegExp(row.id+'.*Scout','i'));
    assert.match(await $('#winner').textContent(),/team-03.*Scout/i);
    assert.ok(await modalWidth()<=1);
    await page.keyboard.press('Escape');
    await $('#watch').click();await $('#show-time').focus();await page.keyboard.press('End');await wait();
    assert.match(await $('.show-tag').textContent(),/^Replay\s+· Loaded entries$/,'a loaded file is not called a rehearsal of test designs');
    for(const row of list)assert.match(await $('#show-board').textContent(),new RegExp(row.id+'.*Scout','i'));
    assert.match(await $('#show-board p').textContent(),/team-03.*team-04/i);
    assert.ok(await showOverflow()<=1,'same-name podium');
    await page.keyboard.press('Escape');
  }
  console.log(w+'×'+h+' '+(scheme?'offline fallback':'WebGL')+' OK');
  await page.close();
 }
 assert.deepEqual(errors,[]);
}finally{if(errors.length)console.error(errors.slice(0,4));await browser.close();}
