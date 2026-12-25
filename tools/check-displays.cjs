// Run only with an idle Obimo Test collection. No media is saved.
const {chromium}=require('playwright-core'),{connect}=require('./obs-cli.js');
const path=require('node:path'),url=require('node:url'),assert=require('node:assert/strict');
async function check(){
 if(!process.argv.includes('--test-collection'))throw Error('Pass --test-collection for the isolated monitor test');
 const obs=await connect(),call=(name,args)=>obs.call(name,args);
 const name='Studio display check '+Date.now(),inputName=name+' input';
 let browser,sceneUuid;
 try{
  assert.equal((await call('GetSceneCollectionList')).currentSceneCollectionName,'Obimo Test');
  for(const t of ['GetRecordStatus','GetStreamStatus','GetVirtualCamStatus'])assert.equal((await call(t)).outputActive,false);
  browser=await chromium.launch({channel:'chrome'});
  const p=await browser.newPage({viewport:{width:390,height:660}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{localStorage['obimo.welcomed']='1';window.WebSocket=class{constructor(){throw Error('Test: automatic connection disabled')}}});
  await p.goto(url.pathToFileURL(path.join(__dirname,'..','obimo.html')).href);
  await p.waitForTimeout(300);assert.deepEqual(errors,[]);
  assert.equal(await p.locator('.utilities button').count(),7);
  sceneUuid=(await call('CreateScene',{sceneName:name})).sceneUuid;
  await call('CreateInput',{sceneUuid,inputName,inputKind:'monitor_capture',inputSettings:{capture_cursor:false},sceneItemEnabled:false});
  await p.exposeFunction('testCall',(t,args)=>{
    assert.ok(['GetInputPropertiesListPropertyItems','GetInputSettings','SetInputSettings'].includes(t));assert.equal(args.inputName,inputName);
    return call(t,args);
  });
  await p.evaluate(async inputName=>{
    disconnectStudio();S.screen=inputName;S.screens=[{inputKind:'monitor_capture',inputName}];S.obs={call:window.testCall,close(){}};
    await refreshDisplays();
  },inputName);
  const count=await p.locator('#displayPick option[value]:not([value=""])').count();assert.ok(count>0);
  for(let i=0;i<count;i++){
   const result=await p.evaluate(async i=>{
    const el=$('displayPick');el.value=String(i);await el.onchange();return ST.mon;
   },i);
   const settings=(await call('GetInputSettings',{inputName})).inputSettings;
   const list=(await call('GetInputPropertiesListPropertyItems',{inputName,propertyName:'monitor_id'})).propertyItems;
   assert.equal(settings.monitor_id,list.filter(i=>i.itemEnabled!==false)[i].itemValue);
   console.log(i+1,result);
  }
  assert.deepEqual(errors,[]);
 }finally{
  if(sceneUuid&&(await call('GetCurrentProgramScene')).sceneUuid!==sceneUuid)await call('RemoveScene',{sceneUuid});
  obs.close();await browser?.close();
 }
}
check().then(()=>process.exit(),e=>{console.error(e.message);process.exit(1)});
