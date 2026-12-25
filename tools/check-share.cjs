// Offline end-to-end check of the real picker and Studio helper swap.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('url');
(async()=>{
 const b=await chromium.launch({channel:'chrome'}),p=await b.newPage({viewport:{width:340,height:640}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(3000);
 try{
  await p.route(/^https:/,r=>r.abort());     // checks never ask the real GitHub or website
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.addInitScript(()=>{localStorage['obimo.welcomed']='1';window.WebSocket=class{constructor(){throw Error('No network')}}});
  await p.goto(pathToFileURL('obimo.html').href);
  await p.evaluate(async()=>{
   disconnectStudio();
   const app='ChatGPT:Chrome_WidgetWin_1:brave.exe';
   window.openApps=[app];window.changes=[];
   const src={Webcam:['dshow_input',{}],Brave:['window_capture',{window:app,priority:1}],Main:['monitor_capture',{monitor_id:'left'}]};
   let id=5;
   const item=(sourceName,sceneItemEnabled=true)=>({sourceName,sceneItemEnabled,sceneItemId:++id});
   window.scenes={[ST_SCR]:[item('Brave')],[ST_AMB]:[item('Brave')],[ST_CAM]:[item('Webcam')],Studio:[item(STUDIO)]};
   const obs=new OBS();obs.close=()=>{};
   obs.call=async(t,d={})=>{
    const {inputName,sceneName,sourceName}=d;
    if(/^(Create|Remove|SetSceneItemEnabled|SetInputSettings)/.test(t))changes.push([t,inputName||sourceName]);
    if(t==='GetInputList'&&window.delayInputList){window.delayInputList=false;await new Promise(resolve=>window.release=resolve)}
    switch(t){
     case 'GetCurrentProgramScene':return {currentProgramSceneName:'Studio'};
     case 'GetInputList':return {inputs:Object.entries(src).map(([inputName,[inputKind]])=>({inputName,inputKind}))};
     case 'GetSourceActive':return {videoActive:scenes[ST_SCR].some(i=>i.sourceName===sourceName),videoShowing:true};
     case 'GetInputSettings':return {inputSettings:src[inputName][1]};
     case 'GetInputPropertiesListPropertyItems':return {propertyItems:d.propertyName==='window'?openApps.map(itemValue=>({itemValue,itemName:'[brave.exe]: '+itemValue.split(':')[0]})):['left','right'].map(itemValue=>({itemValue,itemName:itemValue+' 1920x1080 @ 0,0'}))};
     case 'GetSceneItemList':return {sceneItems:scenes[sceneName]||[]};
     case 'CreateInput':src[inputName]=[d.inputKind,d.inputSettings];scenes[sceneName].push(item(inputName,false));return {sceneItemId:id};
     case 'CreateSceneItem':scenes[sceneName].push(item(sourceName));return {sceneItemId:id};
     case 'RemoveSceneItem':scenes[sceneName]=scenes[sceneName].filter(i=>i.sceneItemId!==d.sceneItemId);return {};
     case 'StartRecord':case 'StopRecord':throw Error('No recording controls');
     default:return {};
    }
   };
   Object.assign(S,{obs,connected:true,scene:'Studio',sceneUuid:'',MW:1920,MH:1080});
   stReady=true;$('main').hidden=false;$('stBody').hidden=false;$('connectCard').hidden=true;
   await loadSources();stRender();await stHereSync();
  });
  await p.click('#currentScreen');
  assert.equal(await p.locator('#srcCard:not([hidden]) #shareItems').count(),1,'Screen must open the picker, not an existing-input dropdown');
  await p.click('[data-kind=displays]');
  await p.waitForFunction(()=>document.querySelectorAll('#shareItems .bc-item').length===2);
  await p.locator('#shareItems .bc-item').nth(1).click();
  await p.waitForSelector('#srcCard',{state:'hidden'});
  assert.equal(await p.innerText('#currentScreen'),'Display 2','A short name on the button');assert.match(await p.getAttribute('#currentScreen','title'),/Display 2 · .*right/i,'and the whole one in its tooltip');
  await p.click('#sourceToggle');await p.waitForSelector('#srcCard .bc-item');
  await p.fill('#windowSearch','chatgpt');await p.click('.bc-item:visible');
  await p.waitForSelector('#srcCard',{state:'hidden'});
  assert.deepEqual(await p.evaluate(()=>[ST_SCR,ST_AMB].map(k=>scenes[k].map(i=>i.sourceName))),[['Brave'],['Brave']]);
  assert.match(await p.innerText('#currentScreen'),/ChatGPT/);

  await p.evaluate(()=>{changes.length=0;openApps.length=0;scenes[ST_SCR][0].sceneItemTransform={sourceWidth:0,sourceHeight:0}});
  const recovery=p.locator('#reselect');
  await recovery.waitFor({state:'visible',timeout:7500});assert.match(await p.innerText('#noScreen'),/Your window is gone/);
  await recovery.click();
  await p.fill('#windowSearch','brave');
  await p.evaluate(()=>openApps.push('Another page:Chrome_WidgetWin_1:brave.exe'));
  await p.getByText('Another page',{exact:true}).waitFor({timeout:5000});
  assert.equal(await p.inputValue('#windowSearch'),'brave');
  assert.equal(await p.locator('.bc-item[aria-pressed=true]').count(),0);
  await p.evaluate(()=>{openApps[0]='ChatGPT:Chrome_WidgetWin_1:brave.exe';scenes[ST_SCR][0].sceneItemTransform={sourceWidth:1400,sourceHeight:900}});
  await p.locator('.bc-item[aria-pressed=true]').waitFor({timeout:5000});
  await recovery.waitFor({state:'hidden',timeout:5000});
  await p.evaluate(async()=>{scenes[ST_SCR][0].sceneItemEnabled=false;await loadSources()});
  await p.getByText(/Hidden in OBS/).first().waitFor({timeout:5000});
  await p.evaluate(async()=>{scenes[ST_SCR][0].sceneItemEnabled=true;await loadSources()});
  await p.getByText(/Hidden in OBS/).first().waitFor({state:'hidden',timeout:5000});
  await p.evaluate(async()=>{scenes[STUDIO]=[{sourceName:ST_CAM,sceneItemEnabled:false}];await loadSources()});
  await p.getByText(/Camera in Studio: Layout/).first().waitFor();
  await p.evaluate(async()=>{scenes[STUDIO][0].sceneItemEnabled=true;await loadSources()});
  await p.getByText(/Hidden in OBS/).first().waitFor({state:'hidden'});
  assert.deepEqual(await p.evaluate(()=>changes),[],'Reopening or hiding a window must not rewrite OBS sources');
  await p.evaluate(()=>openApps.push('ChatGPT:Other:another.exe'));
  await p.locator('.bc-item').first().click();
  await p.waitForFunction(()=>/same title/.test(document.getElementById('shareMessage').textContent));
  await p.evaluate(()=>{openApps.pop();window.delayInputList=true});
  await p.click('[data-kind=displays]');
  await p.locator('.bc-item').first().click();
  await p.waitForFunction(()=>window.release);
  await p.evaluate(()=>{S.scene='Other';window.release()});
  await p.waitForFunction(()=>/Scene changed/.test(document.getElementById('shareMessage').textContent));
  assert.deepEqual(await p.evaluate(()=>changes),[],'Late source choices must not affect another scene');
  assert.equal(await p.locator('dialog[open]').count(),0);
  assert.deepEqual(errors,[]);console.log('Window → second display → ChatGPT window, both helpers, reopening, hide/unhide, duplicate titles and stale selection passed');
 }finally{await b.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
