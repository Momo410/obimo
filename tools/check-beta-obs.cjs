// Opt-in real recording test for a disposable, silent, color-only OBS profile.
// Drive the actual dock button, with the OBS bridge restricted to this fixture.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{connect}=require('./obs-cli');
(async()=>{
 if(!process.argv.includes('--synthetic-only')||!process.env.OBS_CONN)throw Error('Set OBS_CONN for a dedicated synthetic OBS instance.');
 const obs=await connect({events:2047}),call=(t,args)=>obs.call(t,args);
 const sourceName='Color camera test',filterName='Obimo · Camera file';
 async function synthetic(){
   assert.equal((await call('GetProfileList')).currentProfileName,'Beta QA');
   assert.equal((await call('GetSceneCollectionList')).currentSceneCollectionName,'Beta QA');
   assert.equal((await call('GetCurrentProgramScene')).currentProgramSceneName,'Synthetic');
   const {inputs}=await call('GetInputList');
   assert.ok(inputs.some(i=>i.inputName===sourceName)&&inputs.every(i=>i.inputKind==='color_source_v3'));
   assert.equal((await call('GetStreamStatus')).outputActive,false);
 }
 let browser,started=false,added=false;
 try{
   await synthetic();
   assert.equal((await call('GetRecordStatus')).outputActive,false);
   const {filters}=await call('GetSourceFilterList',{sourceName});
   assert.ok(!filters.some(f=>f.filterKind==='source_record_filter'),'Start with an unarmed test camera');
   browser=await chromium.launch({channel:'chrome'});
   const p=await browser.newPage({viewport:{width:380,height:850}});
   const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(8000);
   await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
   await p.addInitScript(()=>{localStorage['obimo.welcomed']='1';window.WebSocket=class{constructor(){throw Error('No network')}}});
   await p.goto(pathToFileURL('obimo.html').href);
   await p.exposeFunction('testCall',async(t,args)=>{
     // The color fixture has no device interval. Exercise the 4K30 webcam branch
     // without opening any hardware. OBS still encodes both actual output files.
     if(t==='GetInputSettings'&&args.inputName===sourceName&&process.argv.includes('--simulate-30')){
       const v=await call(t,args);
       return {...v,inputSettings:{...v.inputSettings,frame_interval:333333}};
     }
     if(t.startsWith('Get'))return call(t,args);
     if(t==='StartRecord'||t==='StopRecord'){
       await synthetic();
       assert.equal(started,t==='StopRecord');
       if(t==='StartRecord')started=true;
       return call(t);
     }
     assert.equal(t,'CreateSourceFilter');
     assert.equal(args.sourceName,sourceName);
     assert.equal(args.filterName,filterName);
     assert.equal(args.filterKind,'source_record_filter');
     await synthetic();
     const result=await call(t,args);added=true;return result;
   });
   obs.on('RecordStateChanged',d=>p.evaluate(d=>{for(const h of S.obs.handlers.RecordStateChanged||[])h(d)},d).catch(()=>{}));
   await p.evaluate(sourceName=>{
     disconnectStudio();
     S.obs=new OBS();S.obs.call=window.testCall;S.obs.close=()=>{};
     S.connected=true;S.scene='Synthetic';S.cam=sourceName;S.cams=[{inputName:sourceName,inputKind:'dshow_input'}];S.screens=[];
     stReady=true;$('main').hidden=false;$('stBody').hidden=false;$('connectCard').hidden=true;
     ST.tab='layout';stRender();
   },sourceName);
   await p.click('#stTabs [data-t=camera]');
   await p.waitForSelector('#cameraFile:enabled');
   assert.equal(await p.getAttribute('#cameraFile','aria-checked'),'false');
   await p.selectOption('#isoEncoder','amd_hevc');await p.selectOption('#isoTrack','2');
   await p.click('#cameraFile');await p.waitForSelector('#cameraFile.on:enabled');
   assert.equal((await call('GetSourceFilter',{sourceName,filterName})).filterSettings.record_mode,3);
   await synthetic();
   assert.equal((await call('GetRecordStatus')).outputActive,false);
   await p.click('#stTabs [data-t=layout]');
   await p.click('#obsRecord');
   await p.waitForFunction(()=>$('fileHint').textContent.includes('frames'));
   assert.ok(await p.isDisabled('#cameraFile'));
   console.log('Camera status',await p.innerText('#fileHint'));
   await p.waitForFunction(()=>$('obsRecord').textContent==='Stop');
   await p.click('#obsRecord');
   await p.waitForFunction(()=>$('obsRecord').textContent==='Record');
   assert.equal((await call('GetRecordStatus')).outputActive,false);
   assert.deepEqual(errors,[]);
 }finally{
   try{
     if(started){
       await synthetic();
       if((await call('GetRecordStatus')).outputActive)await call('StopRecord');
       await new Promise(resolve=>setTimeout(resolve,1800));
     }
     if(added){
       await synthetic();
       assert.equal((await call('GetRecordStatus')).outputActive,false);
       await call('RemoveSourceFilter',{sourceName,filterName});
     }
   }finally{obs.close();await browser?.close()}
 }
 console.log('Native recording and separate camera output passed');
})().catch(e=>{console.error(e.message);process.exitCode=1});
