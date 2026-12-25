const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('url');
(async()=>{
 const b=await chromium.launch({channel:'chrome'}),p=await b.newPage({viewport:{width:388,height:880}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(3500);
 try{
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.goto(pathToFileURL('obimo.html').href+'?preview');
  await p.waitForSelector('#currentScreen');await p.evaluate(()=>document.fonts.ready);
  if(process.argv[2])await p.screenshot({path:process.argv[2]});
  await p.click('#stTypes [data-k=bubble]');assert.equal(await p.locator('dialog[open],#collapse').count(),0);
  assert.ok(await p.isVisible('#bubbleOptions'));
  await p.click('#stTypes [data-k=bubble]');
  assert.ok(await p.isVisible('#bubbleOptions'),'Shapes and ratios are always in view');
  assert.ok(await p.isVisible('#stStage'));
  await p.click('#stTypes [data-k=bubble]');
  if(process.argv[3])await p.screenshot({path:process.argv[3]});
  await p.click('#ratioCard');await p.click('.frameChoices [data-ratio="4:5"]');
  await p.click('#stPos [data-i="0"]');
  assert.deepEqual(await p.evaluate(()=>[ST.camShape.bubble.r,ST.pos]),['4:5',[0,0]]);
  await p.click('#toggleLooks');await p.click('#store');await p.click('#toggleLooks');
  await p.click('[data-rename="0"]');await p.fill('#lookName','Portrait');await p.click('#store');assert.equal(await p.innerText('[data-use="0"]'),'Portrait');await p.click('#closeLooks');
  await p.click('#btnSettings');await p.click('#stResetAll');assert.equal(await p.evaluate(()=>ST.camShape.bubble.r),'4:5');
  await p.click('#stResetAll');assert.equal(await p.evaluate(()=>stCS('bubble').s),'circle');await p.click('#closeSettings');
  await p.click('#undo');assert.equal(await p.evaluate(()=>stCS('bubble').r),'4:5');
  await p.click('#toggleLooks');await p.click('[data-drop="0"]');await p.click('[data-drop="0"]');assert.equal(await p.locator('[data-favorite]').count(),0);
  for(const width of [320,360,390,680,980]){
   await p.setViewportSize({width,height:690});
   for(const tab of ['layout','camera','color','style','corners','border','shadow','bg','more']){
    await p.click('#stTabs [data-t='+tab+']');
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+' '+tab)
   }
  }
  assert.deepEqual(errors,[]);console.log('Inline frame controls, saved looks, reset, undo and five widths passed');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
