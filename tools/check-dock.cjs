// Dock editing, saved settings and page widths. Runs only in the offline sample, in a disposable Chrome context.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const page=pathToFileURL(path.resolve(__dirname,'../obimo.html')).href+'?preview';
const PAGES=['layout','camera','color','style','corners','border','shadow','bg','more'];
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 async function open(saved={}){
  const context=await browser.newContext({viewport:{width:390,height:660}}),p=await context.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(3000);
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.addInitScript(entries=>{
   if(sessionStorage.seeded)return;
   sessionStorage.seeded=1;
   for(const [k,v] of entries)localStorage.setItem('obimo.'+k,JSON.stringify(v));
  },Object.entries(saved));
  await p.goto(page);
  await p.waitForSelector('#stTabs button.on');
  return {p,errors,context};
 }
 try{
  const {p,errors,context}=await open();
  const click=selector=>p.locator(selector).first().click();
  const tab=t=>click('#stTabs button[data-t="'+t+'"]');
  const layout=k=>click('#stTypes [data-k="'+k+'"]');
  assert.equal(await p.evaluate(()=>S.connected),false);

  // Layout, layer order and history
  await layout('fabric');await click('#adjustSection summary');
  await click('#front [data-v=scr]');
  assert.equal(await p.evaluate(()=>stGeom(ST,1920,1080).camTop),false);
  await click('#undo');assert.equal(await p.evaluate(()=>ST.front),'cam');
  await click('#redo');assert.equal(await p.evaluate(()=>ST.front),'scr');
  await layout('bubble');await click('#shapeCard');await click('#shapeChoices [data-pick=pill]');
  assert.deepEqual(await p.evaluate(()=>stCS('bubble')),{s:'pill',r:'16:9'});
  await click('#stAdjWho [data-v=cam]');
  await p.locator('#stStage').press('ArrowLeft');
  await layout('cam');assert.equal(await p.evaluate(()=>stGeom(ST,160,90).cam.x),0);
  await layout('bubble');assert.equal(await p.evaluate(()=>ST.adj.cam.x),-.5);

  // Style, Corners and Shadow are pages of their own
  await tab('style');
  await tab('corners');await p.locator('#stFeather').press('End');await p.locator('#stFeather').press('ArrowLeft');
  await tab('style');await click('#stStyles [data-v=ring]');assert.equal(await p.evaluate(()=>ST.feather),99);
  await click('#stStyles [data-v=hairline]');
  assert.deepEqual(await p.evaluate(()=>[ST.feather,ST.borderW]),[99,35]);
  await click('#stStyles [data-v=soft]');assert.equal(await p.evaluate(()=>ST.feather),99);
  await tab('corners');await click('#stCorners [data-v=custom]');await p.locator('#curve').press('ArrowRight');
  assert.equal(await p.evaluate(()=>ST.curve),3.1);
  await tab('shadow');await click('#stShadow [data-v=deep]');
  await tab('corners');await click('[data-reset=corners]');
  assert.deepEqual(await p.evaluate(()=>[ST.corners,ST.feather,ST.shadow]),['smooth',25,'deep'],'Reset corners leaves the shadow alone');
  assert.equal(await p.innerText('#toast'),'Corners reset');

  // Camera, background, cursor
  await tab('color');await click('#stClean [data-v="Dim room"]');
  assert.equal(await p.evaluate(()=>ST.cleanV.denoise),60);
  await tab('bg');await click('#stBgType [data-v=video]');
  await p.waitForFunction(()=>document.querySelector('video')?.currentTime>0.01);
  await tab('more');await click('#pointer [data-v="3"]');await p.locator('#trail').press('ArrowRight');
  assert.equal(await p.evaluate(()=>stLayer(stGeom(ST,1920,1080).scr,false).trail),.01);

  // Saved looks and reload
  await click('#toggleLooks');await p.fill('#lookName','QA');await click('#store');
  await tab('bg');await click('#stBgType [data-v=color]');await click('#toggleLooks');await click('[data-use="0"]');
  assert.equal(await p.evaluate(()=>ST.bg.type),'video');
  const look=await p.evaluate(()=>JSON.parse(localStorage['obimo.presets.sample']));
  await p.reload();await p.waitForSelector('#stTabs button.on');
  assert.equal(await p.evaluate(()=>ST.bg.type),'video');

  const layouts=await p.evaluate(()=>{
   let count=0;
   for(const [k] of ST_TYPES)for(const [layout] of ST_VARS[k]||[[k]])for(const side of ['L','R']){
    const {scr,cam}=stGeom({...ST_DEF,layout,side},3840,2160);
    for(const r of [scr,cam].filter(Boolean)){
     if(!(r.w>0&&r.h>0&&r.x>=-0.01&&r.x+r.q<=3840.01&&r.y>=-0.01&&r.y+r.h<=2160.01&&isFinite(r.r)))throw Error('Bad geometry '+layout);
    }
    count++;
   }
   return count;
  });

  // Every page, with every section open, stays inside its panel.
  await p.evaluate(()=>document.querySelectorAll('.st-pane details').forEach(d=>d.open=true));
  const sizes=[[280,500],[320,640],[390,660],[420,780],[640,360],[690,420],[850,640],[1200,810]];
  for(const [width,height] of sizes){
   await p.setViewportSize({width,height});
   const bad=await p.evaluate(pages=>{
    const out=[];
    for(const t of pages){
     document.querySelector('#stTabs [data-t='+t+']').click();
     const pane=[...document.querySelectorAll('.st-pane')].find(x=>x.dataset.t===t),pad=parseFloat(getComputedStyle(pane).paddingRight);
     const edge=pane.getBoundingClientRect().right-pad;
     for(const el of pane.querySelectorAll('.val,.seg,.switch,.stiles,.ctl,select'))
      if(el.offsetWidth&&el.getBoundingClientRect().right>edge+1)out.push([t,el.id||el.className,Math.round(el.getBoundingClientRect().right-edge)]);
     for(const el of [document.body,...document.querySelectorAll('.controls,.canvas,.st-pane,.rail,.st-bar,.st-bub,.seg,#stTabs button')])
      if(el.clientWidth&&el.scrollWidth>el.clientWidth+2)out.push([t,el.id||el.className,el.scrollWidth-el.clientWidth]);
    }
    return out;
   },PAGES);
   assert.deepEqual(bad.slice(0,6),[],'Overflow at '+width);
  }
  // A drag sends only what moved. A pause, a failed write or a new setup sends everything again.
  const sends=await p.evaluate(async()=>{
   const writes=[],out={};let fail=false;
   S.obs={call:async(type,d)=>{if(type==='SetSourceFilterSettings'){if(fail)throw Error('offline');writes.push(d)}return {sceneItems:[]}}};
   S.connected=stReady=true;ST.layout='bubble';stZ=true;
   const filter={},merge=()=>{for(const w of writes)Object.assign(filter[w.sourceName]||(filter[w.sourceName]={}),w.filterSettings)};
   const push=async()=>{writes.length=0;await stPush();merge();return writes.map(w=>[w.sourceName,Object.keys(w.filterSettings).length])};
   const matches=()=>{const g=stGeom(ST,S.MW,S.MH);return [[ST_SCR,g.scr,false],[ST_CAM,g.cam,true]].every(([n,r,c])=>Object.entries(stLayer(r,c)).every(([k,v])=>filter[n][k]===v))};
   out.first=await push();
   ST.adj.cam.x-=3;out.drag=await push();out.dragMatches=matches();
   out.same=await push();
   fail=true;ST.adj.cam.x-=3;await push();fail=false;out.retry=await push();out.retryMatches=matches();
   for(const v of Object.values(S.obs.sent))v.full-=SENT_FOR;
   out.later=await push();
   S.connected=stReady=false;S.obs=null;
   return out;
  });
  assert.ok(sends.first.length===2&&sends.first.every(([,n])=>n>60),JSON.stringify(sends));
  assert.deepEqual(sends.drag,[['Studio: Camera',1]]);
  assert.deepEqual(sends.same,[]);
  assert.ok(sends.retry.length===1&&sends.retry[0][1]>60,'After a failure everything is sent again');
  assert.ok(sends.later.length===2&&sends.later.every(([,n])=>n>60));
  assert.ok(sends.dragMatches&&sends.retryMatches);
  assert.deepEqual(errors,[]);await context.close();

  // Saved up to 6.9.0 under the old name: presets, settings and the last look are all there, and nothing newer is overwritten.
  {
   const c=await browser.newContext(),p=await c.newPage();await p.route(/^https:/,r=>r.abort());
   await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
   await p.addInitScript(([state,looks])=>{if(sessionStorage.once)return;sessionStorage.once=1;localStorage.clear();
    for(const [k,v] of Object.entries({'tuck5?preview':{...state,v3:true,v41:true,v42:true,layout:'split',radius:41},'tuck.looks.sample':looks,'tuck.grade':{warmth:7},welcomed:1,'update.later':'9.9.9'}))localStorage['easycam.v2.'+k]=JSON.stringify(v);
    localStorage['obimo.update.later']='"1.2.3"'},[JSON.parse(look[0].state),look]);
   const read=()=>p.evaluate(()=>[ST.layout,ST.radius,load('presets.sample').length,load('grade').warmth,load('update.later'),load('moved')]);
   await p.goto(page);assert.deepEqual(await read(),['split',41,look.length,7,'1.2.3',true]);
   await p.evaluate(()=>save('presets.sample',[]));await p.reload();assert.equal(await p.evaluate(()=>load('presets.sample').length),0,'Only once: a preset you deleted stays deleted');
   await c.close();
  }

  // Settings and looks saved by 5.5 and earlier: old tab names and two renamed clean-up presets.
  for(const [old,now,section] of [['shape','layout','adjustSection'],['corners','corners'],['shadow','shadow'],['cursor','more'],['nonsense','layout']]){
   const state=JSON.parse(look[0].state);
   const run=await open({'state?preview':{...state,tab:old,clean:'Momo'},'presets.sample':[{...look[0],state:JSON.stringify({...state,clean:'PIXY'})}]});
   assert.deepEqual(await run.p.evaluate(()=>[ST.tab,ST.clean]),['layout','Dim room'],'Always opens on Layout');
   assert.equal(await run.p.evaluate(k=>{stOpenPage(k);return ST.tab},old),now);
   if(section)assert.ok(await run.p.evaluate(id=>$(id).open,section),old+' opens its section');
   await run.p.click('#toggleLooks');await run.p.click('[data-use="0"]');
   assert.equal(await run.p.evaluate(()=>ST.clean),'Light touch');
   assert.deepEqual(run.errors,[]);await run.context.close();
  }
  console.log(layouts+' layout/side combinations, '+sizes.length+' sizes, history, styles, resets, video, looks, reload and settings from older versions passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
