// A camera or a screen added with OBS's own + lands on top of Studio. Offline, with a made-up OBS.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 // One made-up OBS: its own scene with Studio on, and the two helper scenes.
 const open=async(cam,scr)=>{
  const p=await (await browser.newContext({viewport:{width:340,height:760}})).newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));p.setDefaultTimeout(8000);
  await p.route(/^https:/,r=>r.abort());await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.addInitScript(()=>{localStorage['obimo.welcomed']='1';window.WebSocket=class{constructor(){throw Error('No network')}}});
  await p.goto(pathToFileURL('obimo.html').href);
  await p.evaluate(async([cam,scr])=>{
   disconnectStudio();
   const kinds=window.kinds={Webcam:'dshow_input',Screen:'monitor_capture'};let id=5;
   const full={positionX:0,positionY:0,alignment:5,width:1920,height:1080,sourceWidth:1920,sourceHeight:1080};
   window.item=(sourceName,on=true,t={})=>({sourceName,inputKind:kinds[sourceName]||null,sceneItemEnabled:on,sceneItemId:++id,sceneItemTransform:{...full,...t}});
   window.scenes={[ST_CAM]:cam?[item('Webcam')]:[],[ST_SCR]:scr?[item('Screen')]:[],[ST_AMB]:scr?[item('Screen')]:[],[STUDIO]:[item(ST_SCR),item(ST_CAM)],Mine:[item('Webcam',false),item(STUDIO)]};
   const obs=new OBS();obs.close=()=>{};obs.ws={readyState:1};
   const tell=(ev,d)=>(obs.handlers[ev]||[]).forEach(fn=>fn(d));
   obs.call=async(t,d={})=>{const list=scenes[d.sceneName];
    switch(t){
     case 'GetInputList':return {inputs:Object.entries(kinds).map(([inputName,inputKind])=>({inputName,inputKind}))};
     case 'GetInputSettings':return {inputSettings:{}};
     case 'GetSourceActive':return {videoActive:true,videoShowing:true};
     case 'GetInputPropertiesListPropertyItems':return {propertyItems:[]};
     case 'GetSceneItemList':return {sceneItems:structuredClone(list||[])};
     case 'SetSceneItemEnabled':list.find(i=>i.sceneItemId===d.sceneItemId).sceneItemEnabled=d.sceneItemEnabled;tell('SceneItemEnableStateChanged',d);return {};
     case 'CreateSceneItem':list.push(item(d.sourceName));return {sceneItemId:id};
     case 'RemoveSceneItem':scenes[d.sceneName]=list.filter(i=>i.sceneItemId!==d.sceneItemId);return {};
     case 'GetVideoSettings':return window.canvas||{};
     case 'GetSceneList':return {scenes:Object.keys(scenes).map(sceneName=>({sceneName}))};
     case 'SetSceneItemTransform':Object.assign(list.find(i=>i.sceneItemId===d.sceneItemId).sceneItemTransform,d.sceneItemTransform);return {};
     default:return {};
    }};
   Object.assign(S,{obs,connected:true,scene:'Mine',sceneUuid:'',MW:1920,MH:1080});wireEvents(obs);
   // the + in OBS
   window.plus=(name,kind,t,on=true)=>{kinds[name]=kind;const i=item(name,on,t);scenes.Mine.push(i);tell('SceneItemCreated',{sceneName:'Mine',sourceName:name,sceneItemId:i.sceneItemId})};
   window.eye=name=>obs.call('SetSceneItemEnabled',{sceneName:'Mine',sceneItemId:scenes.Mine.find(i=>i.sourceName===name).sceneItemId,sceneItemEnabled:true});
   window.on=name=>scenes.Mine.filter(i=>i.sourceName===name).pop().sceneItemEnabled;
   window.inside=scene=>scenes[scene].filter(i=>i.sceneItemEnabled).map(i=>i.sourceName);
   stReady=true;$('main').hidden=false;$('stBody').hidden=false;$('connectCard').hidden=true;await loadSources();stRender();await stHereSync();
  },[cam,scr]);
  p.settle=()=>p.waitForTimeout(800);return p;
 };
 const checks=[
  async()=>{                                        // a second camera, while Obimo already has one
   const p=await open(true,true);
   await p.evaluate(()=>plus('Video Capture Device','dshow_input',{width:0,height:0,sourceWidth:0,sourceHeight:0}));await p.settle();
   assert.deepEqual(await p.evaluate(()=>[on('Video Capture Device'),on(STUDIO),inside(ST_CAM),S.cam]),[false,true,['Webcam'],'Webcam'],'It is hidden, and the camera in Obimo stays');
   assert.match(await p.innerText('#toast'),/Video Capture Device.*hidden/);
   await p.evaluate(()=>{scenes.Mine.at(-1).sceneItemTransform.width=1920;scenes.Mine.at(-1).sceneItemTransform.height=1080;return eye('Video Capture Device')});await p.settle();
   assert.equal(await p.evaluate(()=>on('Video Capture Device')),false,'Switched on by hand it would cover everything again');
   await p.evaluate(()=>stSetHere(false));assert.equal(await p.evaluate(()=>on('Video Capture Device')),true,'Studio off gives it back');
   assert.deepEqual(p.errors,[]);
  },
  async()=>{                                        // things people put on top on purpose
   const p=await open(true,true);
   await p.evaluate(()=>{plus('Logo','image_source',{});plus('Name','text_gdiplus_v3',{});plus('Chat','browser_source',{});plus('Obimo · Window','window_capture',{},false)});await p.settle();
   assert.deepEqual(await p.evaluate(()=>['Logo','Name','Chat',STUDIO].map(on)),[true,true,true,true]);
   await p.evaluate(()=>{kinds.Small='dshow_input';scenes.Mine.push(item('Small',false,{positionX:1500,positionY:800,width:400,height:225}));return eye('Small')});await p.settle();
   assert.equal(await p.evaluate(()=>on('Small')),true,'A small camera in a corner may stay');
   await p.evaluate(()=>plus('Display Capture','monitor_capture',{}));await p.settle();
   assert.deepEqual(await p.evaluate(()=>[on('Display Capture'),on('Logo'),inside(ST_SCR)]),[false,true,['Screen']],'A screen on top is hidden, the logo is not');
   await p.evaluate(()=>{scenes['Cam scene']=[item('Webcam')];scenes['Alerts']=[item('Logo'),item('Webcam',true,{width:400,height:225})];for(const n of ['Cam scene','Alerts']){const i=item(n);i.sourceType='OBS_SOURCE_TYPE_SCENE';scenes.Mine.push(i)}return stHereSync()});await p.settle();
   assert.deepEqual(await p.evaluate(()=>[on('Cam scene'),on('Alerts')]),[false,true],'A scene that is all webcam is hidden, one with alerts and a small webcam stays');
   assert.deepEqual(p.errors,[]);
  },
  async()=>{                                        // nothing in Obimo yet: it takes what was added
   const p=await open(false,false);
   await p.waitForSelector('#noScreen:not([hidden])');assert.match(await p.innerText('#noScreen'),/no screen in Obimo/);
   if(process.argv[2])await p.screenshot({path:process.argv[2]});
   await p.evaluate(()=>plus('My webcam','dshow_input',{width:0,height:0,sourceWidth:0,sourceHeight:0}));await p.settle();
   assert.deepEqual(await p.evaluate(()=>[on('My webcam'),inside(ST_CAM),S.cam]),[false,['My webcam'],'My webcam']);assert.match(await p.innerText('#toast'),/uses .My webcam. now/);
   await p.evaluate(()=>plus('Display Capture','monitor_capture',{}));await p.settle();
   assert.deepEqual(await p.evaluate(()=>[on('Display Capture'),inside(ST_SCR),inside(ST_AMB)]),[false,['Display Capture'],['Display Capture']]);
   await p.waitForSelector('#noScreen',{state:'hidden'});
   assert.deepEqual(p.errors,[]);
  },
  async()=>{                                        // a display without a picture
   const p=await open(true,true);
   await p.waitForTimeout(2300);assert.equal(await p.isVisible('#noScreen'),false);
   await p.evaluate(()=>{for(const k of [ST_SCR,ST_AMB])Object.assign(scenes[k][0].sceneItemTransform,{sourceWidth:0,sourceHeight:0})});
   await p.waitForSelector('#noScreen:not([hidden])');assert.match(await p.innerText('#noScreen'),/no picture from your display/);
   for(const width of [220,300,390]){await p.setViewportSize({width,height:760});assert.ok(await p.evaluate(()=>{const n=$('noScreen');return n.scrollWidth<=n.clientWidth+1&&n.getBoundingClientRect().right<=innerWidth}),'It fits at '+width)}
   await p.click('#stTypes [data-k=cam]');await p.waitForSelector('#noScreen',{state:'hidden'});       // Camera only shows no screen
   await p.click('#stTypes [data-k=bubble]');await p.waitForSelector('#noScreen:not([hidden])');
   await p.click('#reselect');assert.ok(await p.isVisible('#openCaptures'));await p.click('#closeSources');
   await p.evaluate(()=>{for(const k of [ST_SCR,ST_AMB])Object.assign(scenes[k][0].sceneItemTransform,{sourceWidth:1920,sourceHeight:1080})});
   await p.waitForSelector('#noScreen',{state:'hidden'});assert.deepEqual(p.errors,[]);
  },
  async()=>{                                        // right after Set up Studio the switch says what is true, also in an empty scene
   const p=await open(true,true);
   await p.evaluate(async()=>{scenes.Mine=[];await stHereSync();stSetup=async()=>{};stLoad=async()=>{}});assert.equal(await p.evaluate(()=>$('stHere').classList.contains('on')),false);
   await p.evaluate(()=>{$('stSetup').disabled=false;$('stSetup').click()});await p.waitForFunction(()=>/ready/.test($('toast').textContent));
   assert.deepEqual(await p.evaluate(()=>[on(STUDIO),$('stHere').classList.contains('on')]),[true,true]);assert.deepEqual(p.errors,[]);
  },
  async()=>{                                        // the canvas gets another size in OBS: Studio follows, a smaller one of your own stays
   const p=await open(true,true);
   await p.evaluate(()=>{const size=(i,w,h)=>Object.assign(i.sceneItemTransform,{boundsType:'OBS_BOUNDS_STRETCH',boundsWidth:w,boundsHeight:h});
    for(const n of [ST_CAM,ST_SCR,ST_AMB,STUDIO])scenes[n].forEach(i=>size(i,1920,1080));scenes.Mine.forEach(i=>size(i,1920,1080));
    scenes.Other=[item(STUDIO)];size(scenes.Other[0],960,540);window.canvas={baseWidth:1280,baseHeight:720}});
   await p.waitForFunction(()=>S.MW===1280&&scenes[STUDIO][0].sceneItemTransform.boundsWidth===1280);
   assert.deepEqual(await p.evaluate(()=>[ST_CAM,ST_SCR,ST_AMB,STUDIO,'Mine','Other'].map(n=>scenes[n].map(i=>i.sceneItemTransform.boundsWidth+'x'+i.sceneItemTransform.boundsHeight).join())),
    ['1280x720','1280x720','1280x720','1280x720,1280x720','1920x1080,1280x720','960x540'],'Only Studio, and only what had the old size');
   assert.deepEqual(p.errors,[]);
  }];
 try{await Promise.all(checks.map(c=>c()));console.log('Cameras and screens on top, small ones, logos, taking over an empty place, a screen without a picture, and a new canvas size passed.')}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
