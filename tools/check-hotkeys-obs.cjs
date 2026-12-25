// Hotkeys in a real OBS: the panel sets them, OBS hears them, the picture changes. Run by hand against a separate OBS
// with a scene collection called "Hotkey QA" that has obimo.lua as a script and nothing but color sources.
//   OBS_CONN=<its obimo-connection.js> node tools/check-hotkeys-obs.cjs                   sets the keys and tries them
//   OBS_CONN=<its obimo-connection.js> node tools/check-hotkeys-obs.cjs --after-restart   they must still be there
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),{connect}=require('./obs-cli');
const again=process.argv.includes('--after-restart'),COLLECTION='Hotkey QA',SCREEN='Color screen test',CAMERA='Color camera test';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=async work=>{for(let i=0;;i++)try{return await work()}catch(e){if(i>30)throw e;await wait(500)}};   // OBS needs a moment to start
(async()=>{
 if(!process.env.OBS_CONN)throw Error('Set OBS_CONN for a separate test OBS.');
 const obs=await until(connect),call=(t,d)=>obs.call(t,d);let browser;
 try{
  assert.equal((await until(()=>call('GetSceneCollectionList'))).currentSceneCollectionName,COLLECTION);
  const {inputs}=await call('GetInputList');
  assert.ok(inputs.every(i=>/^(color_source|image_source|ffmpeg_source)/.test(i.inputKind)),'Only made-up sources');
  for(const [inputName,color] of [[SCREEN,0xFFFFFFFF],[CAMERA,0xFF4F36F2]])if(!inputs.some(i=>i.inputName===inputName))
   await call('CreateInput',{sceneName:'Synthetic',inputName,inputKind:'color_source_v3',inputSettings:{color,width:1280,height:720}});
  assert.ok((await call('GetHotkeyList')).hotkeys.includes('obimo.bubble'),'OBS lists the hotkeys');

  browser=await chromium.launch({channel:'chrome'});
  const p=await browser.newPage({viewport:{width:400,height:900}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(8000);
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:fs.readFileSync(process.env.OBS_CONN,'utf8')}));
  await p.addInitScript(()=>localStorage['obimo.welcomed']='1');
  await p.goto(pathToFileURL('obimo.html').href+'?collection='+encodeURIComponent(COLLECTION));
  await p.waitForFunction(()=>S.connected);
  await p.evaluate(async([screen,cam])=>{if(!stReady){S.screen=screen;S.cam=cam;await stSetup()}await stLoad()},[SCREEN,CAMERA]);
  await p.click('#hotkeysToggle');
  const key=id=>p.innerText(`[data-key=${id}]`);
  if(!again){
   await wait(600);if(await p.isEnabled('#hotkeysClear'))await p.click('#hotkeysClear');
   await p.click('#hotkeysStart');
   await p.click('[data-key=look1]');await p.keyboard.press('Control+Alt+Shift+F9');
  }
  await p.waitForFunction(()=>document.querySelector('[data-key=look1]').textContent==='Ctrl + Alt + Shift + F9');
  await wait(3000);     // no answer from the script would say so by now
  assert.match(await p.innerText('#hotkeyHint'),/every app/);
  assert.equal(await key('bubble'),'Ctrl + Alt + 1');
  await p.click('#closeHotkeys');await wait(450);

  // OBS handles these like keys on the keyboard, but only this OBS gets them.
  const press=async(name,mods={control:true,alt:true},rest=350)=>{await call('TriggerHotkeyByKeySequence',{keyId:'OBS_KEY_'+name,keyModifiers:mods});await wait(rest)};
  const frame=async name=>(await call('GetSourceFilter',{sourceName:name,filterName:'Obimo'})).filterSettings;
  const layout=()=>p.evaluate(()=>stKind(ST.layout));
  const seen=[];
  for(const [i,kind] of ['bubble','persp','split','cam','screen','news','fabric','rail','stack'].entries()){
   const at=Date.now();
   await press(i+1,undefined,0);
   await p.waitForFunction(k=>stKind(ST.layout)===k,kind,{polling:5});seen.push(Date.now()-at);await wait(250);
   const [scr,cam]=await Promise.all([frame('Studio: Screen'),frame('Studio: Camera')]);
   assert.deepEqual([scr.show,cam.show],[kind!=='cam',kind!=='screen'],kind+' reaches the picture');
   const {inputSettings}=await call('GetInputSettings',{inputName:'Studio BG Colour'});
   assert.ok(!Object.keys({...scr,...inputSettings}).some(k=>k.startsWith('hk_')),'Messages are wiped');
  }
  await press('2');await press('H');assert.equal(await layout(),'screen');await press('H');assert.equal(await layout(),'persp');
  // Fast presses must not get lost or come twice. By name, because OBS itself drops made-up key strokes this close together.
  await press('1');for(let i=0;i<5;i++){await call('TriggerHotkeyByName',{hotkeyName:'obimo.next'});await wait(20)}await wait(400);
  assert.equal(await layout(),'news','Five quick presses are five steps');
  await press('Z');assert.equal(await p.evaluate(()=>ST.follow),'always');await press('Z');assert.equal(await p.evaluate(()=>ST.follow),'off');
  assert.deepEqual(errors,[]);
  console.log('PASS hotkeys in OBS'+(again?' after a restart':'')+'. From key to panel: '+Math.round(seen.reduce((a,b)=>a+b)/seen.length)+' ms on average, '+Math.max(...seen)+' ms at most');
 }finally{obs.close();await browser?.close()}
})().catch(e=>{console.error(e);process.exit(1)});
