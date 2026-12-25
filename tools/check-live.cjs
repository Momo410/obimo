// Opt-in isolated check. No recording. Use only inside the idle test collection.
const {chromium}=require('playwright-core'),{connect}=require('./obs-cli.js');
const path=require('node:path'),url=require('node:url'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function check(){
 if(!process.argv.includes('--test-collection'))throw Error('Pass --test-collection to use the idle local OBS test collection');
 const obs=await connect(),call=(name,args)=>obs.call(name,args);
 const title='Obimo QA '+Date.now(),sourceName=title+' still',filterName='QA',video=title+' motion';
 let browser,sceneUuid;
 async function idle(){
  assert.equal((await call('GetSceneCollectionList')).currentSceneCollectionName,'Obimo Test');
  for(const t of ['GetRecordStatus','GetStreamStatus','GetVirtualCamStatus'])assert.equal((await call(t)).outputActive,false);
 }
 try{
  await idle();
  browser=await chromium.launch({channel:'chrome'});
  const p=await browser.newPage();
  await p.goto(url.pathToFileURL(path.join(base,'obimo.html')).href+'?preview');
  const {baseWidth:w,baseHeight:h}=await call('GetVideoSettings');
  const samples=await p.evaluate(([w,h])=>{
   S.MW=w;S.MH=h;
   const all=[];
   for(const [key] of ST_TYPES)for(const [layout] of ST_VARS[key]||[[key]]){
    const g=stGeom({...ST,layout},w,h);
    all.push([layout,stLayer(g.scr||g.cam,!g.scr)]);
   }
   const g=stGeom(ST,w,h);
   for(const [name,,style] of ST_STYLES){Object.assign(ST,style);all.push([name,stLayer(g.cam,true)])}
   for(const pointer of [1,2,3]){
    Object.assign(ST,{pointer,trail:60,border:'none'});
    all.push(['cursor '+pointer,stLayer(g.scr,false)]);
   }
   return all;
  },[w,h]);
  await idle();
  sceneUuid=(await call('CreateScene',{sceneName:title})).sceneUuid;
  await call('CreateInput',{sceneUuid,inputName:sourceName,inputKind:'image_source',inputSettings:{file:path.join(base,'plates','Dune.jpg')}});
  await call('CreateSourceFilter',{sourceName,filterName,filterKind:'obimo_frame_filter',filterSettings:{...samples[0][1],anim:false}});
  const still=async name=>{const r=await call('GetSourceScreenshot',{sourceName:name,imageWidth:352,imageFormat:'png'});assert.ok(r.imageData.length>1200);return r.imageData};
  const unique=new Set();
  for(const [name,settings] of samples){
    await call('SetSourceFilterSettings',{sourceName,filterName,filterSettings:{...settings,anim:false},overlay:true});
    const {filterSettings:f}=await call('GetSourceFilter',{sourceName,filterName});
    assert.equal(f.pointer,settings.pointer);assert.equal(f.border,settings.border);assert.ok(Math.abs(f.w-settings.w)<.1);
    await wait(45);unique.add(await still(sourceName));
  }
  console.log(samples.length,'filter readbacks and screenshots,',unique.size,'distinct images');assert.ok(unique.size>20);
  await idle();
  await call('CreateInput',{sceneUuid,inputName:video,inputKind:'ffmpeg_source',inputSettings:{is_local_file:true,local_file:path.join(base,'plates','Iris.mp4'),looping:true,close_when_inactive:false,restart_on_activate:false}});
  await call('SetInputMute',{inputName:video,inputMuted:true});
  await call('TriggerMediaInputAction',{inputName:video,mediaAction:'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART'});
  await wait(700);
  const frames=new Set(),times=[];
  for(let i=0;i<6;i++){
    const status=await call('GetMediaInputStatus',{inputName:video});
    times.push(status.mediaCursor);frames.add(await still(video));await wait(340);
  }
  console.log('Video time (ms)',times,'distinct frames',frames.size);
  assert.ok(times.at(-1)>times[0]&&frames.size>=2);
 }finally{
  try{if(sceneUuid&&(await call('GetCurrentProgramScene')).sceneUuid!==sceneUuid)await call('RemoveScene',{sceneUuid})}
  finally{obs.close();await browser?.close()}
 }
}
check().then(()=>process.exit(0),e=>{console.error(e.message);process.exit(1)});
