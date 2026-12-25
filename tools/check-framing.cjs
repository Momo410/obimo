const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('url');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const p=await browser.newPage({viewport:{width:385,height:850}});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(4000);
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.goto(pathToFileURL('obimo.html').href+'?preview');
  await p.click('#stTabs [data-t=camera]');
  await p.click('[data-zoom="150"]');
  const pad=p.locator('.cropMap');
  await pad.scrollIntoViewIfNeeded();
  const r=await pad.boundingBox();
  const state=()=>p.evaluate(()=>[ST.zoom,ST.panX,ST.panY]);
  await p.mouse.move(r.x+r.width/2,r.y+r.height/2);
  await p.mouse.down();
  await p.mouse.move(r.x+r.width-1,r.y+1,{steps:5});await p.mouse.up();
  assert.deepEqual(await state(),[150,100,-100]);
  await pad.press('ArrowLeft');assert.deepEqual(await state(),[150,98,-100]);
  await p.click('#cropCenter');assert.deepEqual(await state(),[150,0,0]);
  await p.click('#stTabs [data-t=color]');await p.click('#stClean [data-v="Light touch"]');
  assert.deepEqual(await p.evaluate(()=>[ST.cleanV.denoise,ST.cleanV.smooth]),[32,0]);
  await p.click('#stTabs [data-t=camera]');await p.click('[data-zoom="100"]');assert.ok(await p.isDisabled('#panY'));
  await p.click('[data-zoom="125"]');await pad.press('ArrowRight');
  assert.deepEqual(await state(),[125,2,0]);
  assert.deepEqual(errors,[]);
  if(process.argv[2])await p.locator('.st-pane[data-t=camera]').screenshot({path:process.argv[2]});
  console.log('Camera framing, bounds, keyboard, centering and Light touch passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
