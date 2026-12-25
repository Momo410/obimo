// Exercise the same file-origin storage as the OBS dock without touching a live OBS instance.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');

(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const p=await browser.newPage({viewport:{width:320,height:600}});
  const errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.on('dialog',dialog=>{errors.push(dialog.type());dialog.dismiss()});
  p.setDefaultTimeout(4000);
  await p.route(/^https:/,r=>r.abort());     // checks never ask the real GitHub or website
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.goto(pathToFileURL('obimo.html').href+'?preview');
  await p.click('#stTabs [data-t=camera]');
  await p.click('#toggleLooks');
  assert.equal(await p.locator('#savedLooks[role=dialog]').isVisible(),true);
  assert.ok(await p.inputValue('#lookName'),'A name is ready to use');
  await p.press('#lookName','Escape');
  assert.equal(await p.isVisible('#lookName'),false);
  await p.click('#toggleLooks');
  await p.fill('#lookName','Camera & screen');
  await p.press('#lookName','Enter');
  assert.equal(await p.locator('[data-favorite]').count(),1,'Saving a named favorite should pin it immediately');
  assert.equal(await p.locator('[data-favorite] svg').count(),1,'A favorite shows a small picture');
  assert.equal(await p.isVisible('#savedLooks'),false);
  await p.reload();
  await p.waitForSelector('[data-favorite="0"]');
  assert.equal(await p.innerText('[data-favorite="0"]'),'Camera & screen');
  await p.click('#stTabs [data-t=layout]');
  await p.click('#stTypes [data-k=screen]');
  await p.click('#toggleLooks');await p.click('#store');
  assert.equal(await p.locator('[data-favorite]').count(),2);
  await p.click('[data-favorite="0"]');
  assert.equal(await p.evaluate(()=>ST.layout),'bubble');
  await p.click('#toggleLooks');
  await p.click('[data-rename="0"]');
  await p.fill('#lookName','Walkthrough');
  await p.click('#store');
  await p.click('[data-star="1"]');
  await p.reload();
  await p.waitForSelector('[data-favorite="0"]');
  assert.equal(await p.innerText('[data-favorite="0"]'),'Walkthrough');
  assert.equal(await p.locator('[data-favorite]').count(),1);
  await p.click('#toggleLooks');
  await p.click('[data-drop="0"]');
  await p.click('[data-drop="0"]');
  await p.reload();
  await p.waitForSelector('#toggleLooks');
  assert.equal(await p.locator('[data-favorite]').count(),0);
  await p.click('#toggleLooks');
  assert.equal(await p.locator('[data-use]').count(),1,'Unpinning should keep the saved look');
  // Exercise the normal dock storage key in a disconnected, isolated browser context.
  await p.addInitScript(()=>{localStorage['obimo.welcomed']='1';window.WebSocket=class{constructor(){throw Error('No network')}}});
  await p.goto(pathToFileURL('obimo.html').href);
  const reveal=()=>p.evaluate(()=>{
   for(const id of ['main','stBody'])document.getElementById(id).hidden=false;
   document.getElementById('connectCard').hidden=true;
  });
  await reveal();
  await p.click('#toggleLooks');await p.click('#store');
  await p.reload();await reveal();
  assert.equal(await p.locator('[data-favorite]').count(),1);
  assert.equal(await p.getAttribute('[data-favorite="0"]','aria-pressed'),'true');
  await p.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('Quota exceeded', 'QuotaExceededError')}});
  await p.click('#toggleLooks');await p.fill('#lookName','Second');await p.click('#store');
  assert.equal(await p.locator('[data-favorite]').count(),1,'A failed write must retain the previous view');
  assert.match(await p.innerText('#toast'),/Could not save/);
  assert.deepEqual(errors,[]);
  console.log('Named save, cross-tab favorite, reload, recall, rename, unpin and delete passed');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
