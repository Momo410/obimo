// No connection to a real OBS instance. Never load the machine's credentials.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('url');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'}),p=await browser.newPage({viewport:{width:395,height:900}});
 p.setDefaultTimeout(3200);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 try{
  await p.route(/^https:/,r=>r.abort());     // checks never ask the real GitHub or website
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.addInitScript(()=>{localStorage['obimo.welcomed']='1';window.WebSocket=class{constructor(){throw Error('No network')}}});
  await p.goto(pathToFileURL('obimo.html').href);
  await p.evaluate(async()=>{
   window.calls=[];window.collection='Unrelated';window.active=false;
   OBS.prototype.connect=async function(){};
   OBS.prototype.close=function(){};
   OBS.prototype.call=async function(t){
    calls.push(t);
    if(t==='GetSceneCollectionList')return {currentSceneCollectionName:collection};
    if(t==='GetCurrentProgramScene')return {sceneName:'Scene A',currentProgramSceneName:'Scene A'};
    if(t==='GetVideoSettings')return {baseWidth:1920,baseHeight:1080};
    if(t==='GetSourceFilterKindList')return {sourceFilterKinds:[ST_KIND]};
    if(t==='GetSceneList')return {scenes:[{sceneName:STUDIO}]};
    if(t==='GetInputList')return {inputs:[{inputName:'Test camera',inputKind:'dshow_input'},{inputName:'Test app',inputKind:'window_capture'}]};
    if(t==='GetRecordStatus')return {outputActive:active};
    if(t==='StartRecord'||t==='StopRecord'){
     active=t==='StartRecord';this.handlers.RecordStateChanged.forEach(fn=>fn({outputActive:active,outputState:'OBS_WEBSOCKET_OUTPUT_'+(active?'STARTED':'STOPPED')}));
    }
    return {};
   };
   await connect(false);
  });
  assert.deepEqual(await p.evaluate(()=>calls),['GetSceneCollectionList']);
  assert.equal(await p.locator('#statusText').innerText(),'Paused');
  await p.evaluate(async()=>{collection='Obimo Test';save('collection',collection);await connect(false);S.obs.handlers.CustomEvent.forEach(fn=>fn({obimo:'other',do:'setup'}))});
  await p.waitForTimeout(500);
  assert.deepEqual(await p.evaluate(()=>calls.filter(x=>!x.startsWith('Get'))),[]);
  // A delayed reference from an old input must never replace the new one.
  const crop = await p.evaluate(async()=>{
    const prior=S.obs.call, requests=[];
    S.obs.call=function(t,d){
      if(t==='GetSourceScreenshot'&&d.imageWidth===480)return new Promise(resolve=>requests.push({name:d.sourceName,resolve}));
      return prior.call(this,t,d);
    };
    S.cam='First'; ST.tab='camera'; stRender(); stRender();
    S.cam='Replacement'; window.refreshCameraCrop();
    const get=()=>document.querySelector('.cropMap img').getAttribute('src');
    requests[1].resolve({imageData:'data:image/jpeg;base64,BBBB'});await Promise.resolve();
    requests[0].resolve({imageData:'data:image/jpeg;base64,AAAA'});await Promise.resolve();
    const replacement=get();
    document.getElementById('stBody').hidden=true;ST.tab='layout';
    for(let i=0;i<40&&get();i++){await new Promise(r=>setTimeout(r,50));window.refreshCameraCrop()}
    S.obs.call=prior;
    return [requests.map(r=>r.name),replacement,get()];
  });
  assert.deepEqual(crop,[['First','Replacement'],'data:image/jpeg;base64,BBBB',null]);
  assert.equal(await p.locator('#recordMenu,#recordConfirm').count(),0);
  assert.deepEqual(await p.evaluate(()=>calls.filter(x=>x.endsWith('Record'))),[]);
  assert(await p.evaluate(()=>{S.obs.handlers.CurrentSceneCollectionChanging[0]();return !S.connected&&!S.obs}));
  assert.deepEqual(errors,[]);console.log('PASS • collection lock, read-only connect, legacy event ignored, OBS owns recording, switch disconnect');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
