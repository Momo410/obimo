// One page per side icon, the Next button, the camera's own curve, choosing a camera, the small camera pictures, Save, links and first background.
// Offline. Cameras are made up here; no real camera or OBS is used.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('url');
const PAGES=['layout','camera','color','bg','border','shadow','style','more','corners'],page=pathToFileURL('obimo.html').href;
(async()=>{
 const browser=await chromium.launch({channel:'chrome'}),errors=[];
 async function open(url,size,setup){
  const context=await browser.newContext({viewport:size}),p=await context.newPage();
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(4000);
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.addInitScript(()=>{localStorage['obimo.welcomed']='1';window.WebSocket=class{constructor(){throw Error('No network')}}});
  if(setup)await p.addInitScript(setup);
  await p.goto(url);return p;
 }
 // ---- the pages
 async function pages(size){
  const p=await open(page+'?preview',size);await p.waitForSelector('#stTypes button');await p.waitForTimeout(300);
  const lit=()=>p.evaluate(()=>[ST.tab,document.querySelector('#stTabs [aria-current=true]').dataset.t]);
  assert.deepEqual(await lit(),['layout','layout']);
  assert.equal(await p.locator('.st-pane:visible').count(),1,'One page at a time');
  assert.equal(await p.locator('#stTabs svg').count(),9);
  for(const t of PAGES){
   await p.click('#stTabs [data-t='+t+']');assert.deepEqual(await lit(),[t,t],'The icon lights up at once');
   assert.deepEqual(await p.locator('.st-pane:visible').evaluateAll(l=>l.map(e=>e.dataset.t)),[t],'and only its page is there');
   const top=await p.evaluate(t=>{const h=document.querySelector('.st-pane[data-t='+t+'] .st-ph').getBoundingClientRect(),s=document.getElementById('stStage').getBoundingClientRect(),stays=document.documentElement.classList.contains('stays');return {free:!stays||h.top>=s.bottom-1,top:h.top,h:innerHeight}},t);
   assert.ok(top.free&&top.top<top.h*.75,'Its title is in view: '+t+' '+JSON.stringify(top));
   assert.equal(await p.locator('.st-pane[data-t='+t+'] [data-reset]').count(),1,'Every page has its own Reset');
  }
  // The button at the end of each page opens the next one. The last page has none.
  await p.click('#stTabs [data-t=layout]');
  for(const t of PAGES.slice(1)){
   assert.equal(await p.innerText('#nextPage'),'Next: '+await p.locator('#stTabs [data-t='+t+'] span').textContent());
   await p.click('#nextPage');assert.deepEqual(await lit(),[t,t]);
  }
  assert.ok(await p.isHidden('#nextPage'));
  // Scrolling to the end only stops there. One more scroll opens the next page, one more at the top the page before.
  // The ticks of one scroll are sent together here, so a busy PC cannot split them into two.
  const wheel=(y,to)=>p.evaluate(async([y,to])=>{
   const tick=()=>document.querySelector('.st-pane:not([hidden]) .st-ph').dispatchEvent(new WheelEvent('wheel',{deltaY:y,bubbles:true,cancelable:true}));
   await new Promise(r=>setTimeout(r,260));
   if(to!==undefined){tick();scrollTo(0,to)}
   for(let i=0;i<6;i++)tick();
  },[y,to]);
  await p.click('#stTabs [data-t=layout]');await p.evaluate(()=>scrollTo(0,5));
  await wheel(120,1e6);assert.deepEqual(await lit(),['layout','layout'],'One long scroll stays on its page');
  assert.ok(await p.evaluate(()=>scrollY+innerHeight>=document.documentElement.scrollHeight-2));
  await wheel(120);assert.deepEqual(await lit(),['camera','camera'],'The next scroll opens the next page, and only that one');
  await p.evaluate(()=>scrollTo(0,5));await wheel(-120,0);assert.deepEqual(await lit(),['camera','camera']);
  await wheel(-120);assert.deepEqual(await lit(),['layout','layout']);
  // The same with a real wheel.
  await p.evaluate(()=>scrollTo(0,1e6));await p.waitForTimeout(260);await p.mouse.move(size.width-40,size.height-60);await p.mouse.wheel(0,120);
  await p.waitForFunction(()=>ST.tab==='camera');
  // The wheel over sliders and pictures only scrolls.
  const before=await p.evaluate(()=>JSON.stringify({...ST,tab:0}));
  for(const [page,sel] of [['layout','#stStage'],['camera','.cropMap'],['camera','#stZoom'],['color','#stC_brightness'],['shadow','#stShadowK']]){
   await p.click('#stTabs [data-t='+page+']');
   await p.locator(sel).scrollIntoViewIfNeeded();await p.waitForTimeout(60);await p.locator(sel).hover();await p.mouse.wheel(0,30);await p.mouse.wheel(0,-30);
  }
  await p.waitForTimeout(80);assert.equal(await p.evaluate(()=>JSON.stringify({...ST,tab:0})),before,'Scrolling changes no setting');
  await p.context().close();
 }
 async function settings(){
  const p=await open(page+'?preview',{width:390,height:800});await p.waitForSelector('#stTypes button');
  const go=t=>p.click('#stTabs [data-t='+t+']');
  assert.deepEqual(await p.evaluate(()=>[ST.bg.type,ST.bg.file]),['image','plates/Iris.jpg'],'A new Studio starts with Iris');
  await go('bg');
  assert.deepEqual(await p.locator('#stBgType button').allTextContents(),['Picture','Video','Gradient','Color','Blurred screen']);
  assert.equal(await p.getAttribute('#bgMore','href'),'https://gradient.aiwithmomo.com/presets/#canvas');
  await p.click('#stBgType [data-v=video]');assert.equal(await p.getAttribute('#bgMore','href'),'https://gradient.aiwithmomo.com/studio/');
  await p.click('#stBgType [data-v=color]');assert.ok(await p.isHidden('#bgMore'));
  await p.click('[data-reset=bg]');assert.equal(await p.evaluate(()=>ST.bg.file),'plates/Iris.jpg');
  await go('style');
  // Long lists start short and keep the chosen one in view.
  assert.equal(await p.locator('#stStyles button:visible').count(),8);
  await p.click('.showAll[data-all=styles]');assert.equal(await p.locator('#stStyles button:visible').count(),await p.evaluate(()=>ST_STYLES.length));
  await p.locator('#stStyles button').last().click();await p.click('.showAll[data-all=styles]');
  assert.equal(await p.locator('#stStyles button:visible').count(),9);assert.ok(await p.locator('#stStyles button.on').isVisible());
  // Rounded starts at 4:3 with a small round curve, for the camera alone.
  await p.click('[data-reset=style]');await go('layout');await p.click('#stTypes [data-k=bubble]');await p.click('#shapeCard');assert.ok(await p.isHidden('#camCurveRow'));
  const curve=()=>p.evaluate(()=>{const g=stGeom(ST,1920,1080);return [stCS('bubble').r,g.cam.r,g.cam.c,g.scr.r]});
  await p.click('[data-pick=rounded]');assert.deepEqual(await curve(),['4:3',12,1,32]);assert.equal(await p.innerText('#camCurveV'),'12 px');
  await p.press('#camCurve','ArrowRight');assert.deepEqual(await curve(),['4:3',13,1,32],'The slider moves one pixel and leaves the screen alone');
  await p.click('#ratioCard');assert.ok(await p.isHidden('#shapeField'),'One card is open at a time');
  await p.click('[data-ratio="16:9"]');assert.deepEqual(await curve(),['16:9',13,1,32],'Another ratio keeps the curve');await p.click('#shapeCard');
  await go('corners');await p.click('#stCorners [data-v=square]');assert.deepEqual(await curve(),['16:9',13,1,0],'Square corners never make Rounded sharp');
  await p.click('[data-reset=corners]');assert.equal((await curve())[1],13);
  await go('layout');await p.click('[data-pick=circle]');await p.click('[data-pick=rounded]');assert.deepEqual((await curve()).slice(0,2),['4:3',12]);
  // A look saved by an older version gets the same 12 px, until the curve is moved.
  await p.evaluate(()=>{ST.camShape={bubble:{s:'rounded',r:'16:9'}};stRender()});assert.deepEqual(await curve(),['16:9',12,1,32]);
  await p.press('#camCurve','ArrowLeft');assert.deepEqual(await curve(),['16:9',11,1,32]);
  // Fix my light comes first. The filters wait below it, closed, with the chosen one named.
  await go('color');assert.ok(await p.isVisible('#stClean'));assert.ok(await p.isVisible('#stC_denoise'));assert.ok(await p.isHidden('#stLooks'));
  await p.evaluate(()=>{ST.look='Mono';stRender()});assert.match(await p.innerText('#filters summary'),/Filters\s+Mono/);
  // Pages reset on their own.
  await p.evaluate(()=>{ST.zoom=150;ST.look='Mono';ST.cleanV.brightness=20;ST.border='glass';ST.shadow='deep';ST.corners='square';stRender()});
  const now=()=>p.evaluate(()=>[ST.zoom,ST.look,ST.cleanV.brightness,ST.border,ST.shadow,ST.corners]);
  const start=await p.evaluate(()=>[ST_DEF.zoom,ST_DEF.look,ST_DEF.border,ST_DEF.shadow,ST_DEF.corners]);
  await p.click('[data-reset=color]');assert.deepEqual(await now(),[150,start[1],0,'glass','deep','square']);
  await go('border');await p.click('[data-reset=border]');assert.deepEqual(await now(),[150,start[1],0,start[2],'deep','square']);
  for(const t of ['shadow','corners','camera']){await go(t);await p.click('[data-reset='+t+']')}
  assert.deepEqual(await now(),[start[0],start[1],0,start[2],start[3],start[4]]);
  // A saved look brings back places, effects, corners and background.
  await go('layout');await p.click('#stPos [data-i="0"]');await go('corners');await p.click('#stCorners [data-v=square]');await go('color');await p.click('#filters summary');await p.click('#stLooks [data-v=Mono]');await go('bg');await p.click('#stBgType [data-v=color]');
  const kept=await p.evaluate(()=>[ST.pos,ST.corners,ST.look,ST.bg.type]);
  await p.click('#toggleLooks');await p.fill('#lookName','My look');await p.press('#lookName','Enter');
  await p.evaluate(()=>{stReset(Object.keys(ST_RESET));stRender()});
  await go('layout');await p.click('[data-favorite="0"]');assert.deepEqual(await p.evaluate(()=>[ST.pos,ST.corners,ST.look,ST.bg.type]),kept);
  assert.ok(!(await p.evaluate(()=>JSON.stringify({...localStorage}))).includes('data:image'),'No camera picture is ever saved');
  // The same name replaces, after the button says so.
  await p.click('#toggleLooks');await p.fill('#lookName','my look');assert.equal(await p.innerText('#store'),'Replace');await p.click('#store');
  assert.equal(await p.locator('[data-favorite]').count(),1);
  await p.context().close();
 }
 // ---- the camera
 const fake=async(devices,used)=>{
  const p=await open(page,{width:390,height:800});
  await p.evaluate(async([devices,used])=>{
   disconnectStudio();window.shots=[];window.sent=[];
   const src=Object.fromEntries(devices.map(([n,k,v])=>[n,[k,v||{}]]));src.Screen=['monitor_capture',{monitor_id:'left'}];
   const paint=(w,h,color)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,w,h);return c.toDataURL('image/jpeg')};
   const items={[ST_CAM]:used?[{sourceName:used,sceneItemEnabled:true,sceneItemId:1}]:[],[ST_SCR]:[{sourceName:'Screen',sceneItemEnabled:true,sceneItemId:2}],[ST_AMB]:[],Studio:[]};
   const obs=new OBS();obs.close=()=>{};
   obs.call=async(t,d={})=>{
    if(/^(Create|Set|Open)/.test(t))sent.push([t,d.inputName||d.sourceName]);
    switch(t){
     case 'GetInputList':return {inputs:Object.entries(src).map(([inputName,[inputKind]])=>({inputName,inputKind}))};
     case 'GetInputSettings':return {inputSettings:src[d.inputName]?.[1]||{}};
     case 'GetSceneItemList':return {sceneItems:items[d.sceneName]||[]};
     case 'CreateSceneItem':items[d.sceneName].push({sourceName:d.sourceName,sceneItemEnabled:true,sceneItemId:9+sent.length});return {sceneItemId:9+sent.length-1};
     case 'GetSourceScreenshot':shots.push([d.sourceName,d.imageWidth]);return {imageData:paint(96,54,'#7a5a4a')};
     case 'GetInputPropertiesListPropertyItems':return {propertyItems:[]};
     default:return {};
    }
   };
   Object.assign(S,{obs,connected:true,scene:'Studio',sceneUuid:'',MW:1920,MH:1080,cam:'',screen:''});
   stReady=true;$('main').hidden=false;$('stBody').hidden=false;$('connectCard').hidden=true;
   await loadSources();stRender();
  },[devices,used]);
  return p;
 };
 const cam=(n,v={})=>[n,'dshow_input',{video_device_id:n+':\\\\?\\usb#22vid_1',...v}],movie=['Holiday video','ffmpeg_source'],web=['Web page','browser_source'],virtual=cam('OBS Virtual Camera');
 async function cameras(){
  let p=await fake([movie,web,virtual]);
  assert.equal(await p.evaluate(()=>S.cam),'','A video, a web page or the virtual camera is never picked for you');
  await p.click('#currentCam');assert.equal(await p.locator('.camCard').count(),0);assert.match(await p.innerText('#camHint'),/No camera here yet/);
  await p.click('#camOther');assert.deepEqual(await p.locator('.camCard strong').allTextContents(),['Holiday video','Web page'],'A phone app that arrives as a video can still be chosen by hand');
  await p.context().close();

  p=await fake([cam('Webcam'),movie]);
  assert.equal(await p.evaluate(()=>S.cam),'Webcam','One camera needs no question');await p.context().close();

  p=await fake([cam('Desk camera',{res_type:1,resolution:'3840x2160',frame_interval:333333}),movie,cam('Laptop camera')]);
  assert.equal(await p.evaluate(()=>S.cam),'','With two cameras you choose');
  await p.click('#currentCam');
  assert.deepEqual(await p.locator('.camCard strong').allTextContents(),['Desk camera','Laptop camera']);
  assert.equal(await p.locator('.camCard small').first().innerText(),'4K 30');
  await p.waitForFunction(()=>document.querySelectorAll('.camCard img').length===2);
  assert.ok(await p.isHidden('#openCaptures')&&await p.isHidden('#scrSel'),'The camera list shows only cameras');
  await p.click('.camCard[data-cam="Laptop camera"]');await p.waitForSelector('#srcCard',{state:'hidden'});
  assert.equal(await p.evaluate(()=>S.cam),'Laptop camera');
  assert.ok((await p.evaluate(()=>sent)).some(([t,n])=>t==='CreateSceneItem'&&n==='Laptop camera'),'The chosen camera is really used');
  // Show my camera, off and on again, comes back to the same layout.
  await p.click('#currentCam');await p.click('#camShow');assert.equal(await p.evaluate(()=>stKind(ST.layout)),'screen');
  await p.click('#camShow');assert.equal(await p.evaluate(()=>stKind(ST.layout)),'bubble');
  await p.click('#camProps');await p.waitForFunction(()=>sent.some(([t])=>t==='OpenInputPropertiesDialog'));
  await p.click('#closeSources');
  // Color looks are painted on this person's own camera.
  await p.click('#stTabs [data-t=color]');
  const dot=n=>p.evaluate(n=>[...document.querySelector('#stLooks [data-v="'+n+'"] canvas').getContext('2d').getImageData(40,30,1,1).data],n);
  await p.waitForFunction(()=>{const d=document.querySelector('#stLooks [data-v=Mono] canvas').getContext('2d').getImageData(40,30,1,1).data;return d[3]===255&&d[0]>40&&d[0]<200});
  await p.waitForTimeout(200);
  const [off,mono]=[await dot('Off'),await dot('Mono')];
  assert.ok(Math.abs(off[0]-122)<5&&Math.abs(off[2]-74)<5,'Off shows the camera as it is '+off);
  assert.ok(Math.max(...mono.slice(0,3))-Math.min(...mono.slice(0,3))<4,'Mono is grey '+mono);
  await p.context().close();

  p=await fake([movie,cam('Webcam')],'Holiday video');
  assert.equal(await p.evaluate(()=>S.cam),'Holiday video','What someone chose before the update stays');await p.context().close();
 }
 try{
  await Promise.all([pages({width:390,height:800}),pages({width:300,height:640}),pages({width:1000,height:760}),pages({width:360,height:400}),settings(),cameras()]);
  assert.deepEqual(errors,[]);
  console.log('Nine pages at four sizes, scrolling, Iris, links, summary, resets, saved looks, choosing a camera and its color pictures passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
