// Real pointer input, no socket or OBS writes.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const p=await browser.newPage({viewport:{width:440,height:920}});
  p.setDefaultTimeout(3500);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.goto(pathToFileURL('obimo.html').href+'?preview');
  const tile=k=>p.click('#stTypes [data-k="'+k+'"]');
  const variant=k=>p.click('#stVar [data-v="'+k+'"]');
  const side=k=>p.click('#stSide [data-v="'+k+'"]');
  const geometry=()=>p.evaluate(()=>[1080,2160].map(h=>stGeom(ST,h*16/9,h)));
  const drag=async()=>{
   const stage=p.locator('#stStage');
   await stage.scrollIntoViewIfNeeded();
   const box=await stage.boundingBox();
   const cam=(await geometry())[0].cam;
   const x=box.x+box.width*(cam.x+cam.q/2)/1920,y=box.y+box.height*(cam.y+cam.h/2)/1080;
   await p.mouse.move(x,y);await p.mouse.down();
   await p.mouse.move(x+(cam.x>960?-48:48),y-22,{steps:6});await p.mouse.up();
  };
  await tile('split');await variant('split-overlap');
  for(const orientation of ['L','R']){
   await side(orientation);
   const expected=await geometry();
   assert.equal(expected[0].cam.x>960,orientation==='R');
   await drag();const moved=await geometry();
   assert.notDeepEqual(moved,expected);
   await side(orientation);assert.deepEqual(await geometry(),moved);
   await variant('split');await variant('split-overlap');
   assert.deepEqual(await geometry(),expected);
   await drag();await tile('news');await side(orientation==='L'?'R':'L');await tile('split');
   assert.deepEqual(await geometry(),expected);
   await drag();await variant('split-overlap');
   assert.deepEqual(await geometry(),expected);
  }
  const restored=await p.evaluate(async()=>{
   const items=['Studio: Layout','Original','Deleted','Previously hidden'].map((sourceName,i)=>({sourceName,sceneItemId:i+1,sourceUuid:'uuid'+i,sceneItemEnabled:i!==3}));
   S.connected=true;stReady=true;S.scene='QA';S.sceneUuid='qa';
   S.obs={call:async(t,d)=>{if(t==='GetSceneItemList')return {sceneItems:items};if(t==='SetSceneItemEnabled')items[d.sceneItemId-1].sceneItemEnabled=d.sceneItemEnabled}};
   await stSetHere(true);
   items[2].sourceUuid='replacement';await stSetHere(false);
   return items.map(i=>i.sceneItemEnabled);
  });
  assert.deepEqual(restored,[false,true,false,false]);
  assert.deepEqual(errors,[]);
  console.log('Overlap pointer drags, both sides, re-entry and reset at 1080p and 4K, source identity restore passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
