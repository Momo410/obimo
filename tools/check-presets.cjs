// New preset: every page in turn, then a name. A preset must bring back every setting, and Cancel must bring back the picture from before.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');

(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{for(const viewport of [{width:320,height:700},{width:1000,height:700}]){
  const p=await browser.newPage({viewport}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(4000);
  await p.goto(pathToFileURL('obimo.html').href+'?preview');
  const settings=()=>p.evaluate(()=>JSON.stringify(Object.fromEntries(Object.values(ST_RESET).flat().map(k=>[k,ST[k]]))));
  const cam=()=>p.evaluate(()=>{const c=stGeom(ST,1920,1080).cam;return {ratio:+(c.w/c.h).toFixed(2),curve:Math.round(c.r),middle:Math.round(c.x+c.q/2)}});
  const original=await settings();

  // Cancel, also after changes. Undo has them back.
  assert.equal(await p.isVisible('#maker'),false);
  await p.click('#newPreset');
  assert.equal(await p.innerText('#makerStep'),'1 of 9');
  await p.click('#stTypes [data-k=split]');await p.click('#makerCancel');
  assert.equal(await settings(),original,'Cancel brings the picture from before back');
  assert.equal(await p.isVisible('#maker'),false);assert.equal(await p.locator('[data-favorite]').count(),0);
  await p.click('#undo');assert.equal(await p.evaluate(()=>stKind(ST.layout)),'split');await p.click('#redo');

  // A YouTube intro: only me, rounded 4:3 in the middle, on a background, with a border and a shadow.
  await p.click('#newPreset');
  await p.click('#stTypes [data-k=cam]');await p.click('#shapeCard');
  for(const [shape,ratio] of [['circle',1],['square',1],['squircle',1],['pill',1.78],['rounded',1.33]]){
   await p.click(`#shapeChoices [data-pick=${shape}]`);
   if(shape==='rounded')assert.deepEqual(await cam(),{ratio,curve:12,middle:960});
   else assert.ok((await cam()).ratio>=1,shape);
  }
  await p.click('#ratioCard');await p.click('#ratioChoices [data-ratio="16:9"]');assert.equal((await cam()).ratio,1.78);
  await p.click('#ratioChoices [data-ratio="4:3"]');
  const pages=['layout','camera','color','bg','border','shadow','style','more','corners'];
  for(const [i,page] of pages.entries()){
   assert.equal(await p.evaluate(()=>ST.tab),page);assert.equal(await p.innerText('#makerStep'),i+1+' of 9');
   if(page==='bg'){await p.click('#stBgType [data-v=color]');}
   if(page==='border')await p.locator('#stBorders button').nth(3).click();
   if(page==='shadow')await p.click('#stShadow [data-recipe="1"]');
   if(page==='corners')assert.equal(await p.innerText('#nextPage'),'Name and save');
   await p.click('#nextPage');
  }
  assert.equal(await p.evaluate(()=>document.activeElement.id),'lookName','The name is ready to type');
  await p.fill('#lookName','YouTube intro');await p.press('#lookName','Enter');
  assert.equal(await p.isVisible('#maker'),false);assert.equal(await p.evaluate(()=>ST.tab),'layout');
  assert.equal(await p.innerText('[data-favorite="0"]'),'YouTube intro');
  const intro=await settings();
  assert.ok(await p.evaluate(()=>ST.border!=='none'&&ST.bg.type==='color'&&ST.shadow!=='none'));
  await p.click('#stTypes [data-k=bubble]');await p.click('#stTabs [data-t=corners]');assert.equal(await p.isVisible('#nextPage'),false);
  await p.click('#stTabs [data-t=layout]');await p.click('[data-favorite="0"]');
  assert.equal(await settings(),intro,'One click has the intro back');
  // A variant brings its own shape.
  await p.click('#stVar [data-v=cam-portrait]');assert.equal((await cam()).ratio,.56);

  // Change every setting there is, save, start over, load.
  await p.evaluate(()=>{
   const other=v=>typeof v==='number'?v+1:typeof v==='boolean'?!v:typeof v==='string'?v:Array.isArray(v)?v.map(other):v&&Object.fromEntries(Object.entries(v).map(([k,x])=>[k,other(x)]));
   for(const k of new Set(Object.values(ST_RESET).flat()))ST[k]=other(ST[k]);
   Object.assign(ST,{layout:'fabric',side:'R',size:'L',front:'scr',corners:'round',shadow:'deep',shadowColor:'#112233',border:'glass',borderColor:'#223344',rimColor:'#334455',glassColor:'#445566',solidDir:'left',styleOn:'camera',look:'Warm',motion:'bouncy',follow:'clicks',ringColor:'#556677'});
   stRender();trackIcon();
  });
  const every=await settings();
  await p.click('#newPreset');await p.click('#makerSave');await p.fill('#lookName','Everything');await p.click('#store');
  await p.click('[data-favorite="0"]');assert.equal(await settings(),intro);
  await p.reload();await p.waitForSelector('[data-favorite="1"]');
  await p.click('[data-favorite="1"]');
  assert.deepEqual(JSON.parse(await settings()),JSON.parse(every),'Every setting is in the preset, also after a restart');
  assert.deepEqual(errors,[]);await p.close();
 }
 console.log('PASS presets: every page, YouTube intro, all shapes for the camera alone, every setting saved, cancel, restart');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
