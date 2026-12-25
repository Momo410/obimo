const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('url');
(async()=>{
 const b=await chromium.launch({channel:'chrome'}),p=await b.newPage({viewport:{width:385,height:840}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(3500);
 try{
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.goto(pathToFileURL('obimo.html').href+'?preview');
  await p.click('#stTabs [data-t=camera]');
  await p.waitForTimeout(900);
  await p.hover('.cropMap');await p.mouse.wheel(0,40);await p.waitForTimeout(150);
  assert.equal(await p.evaluate(()=>ST.zoom),100,'Scrolling past the picture must not zoom it');
  await p.click('.cropMap');await p.mouse.wheel(0,-100);await p.waitForTimeout(150);
  const result=await p.evaluate(()=>[ST.zoom>100,$('stRingSize').min,!!$('cursorMaster'),!!document.querySelector('#stTypes [data-k=screen]')]);
  console.log('wheel zoom, effect minimum, cursor switch, screen shortcut',result);
  assert.deepEqual(result,[true,'0',true,true]);
  await p.click('#stTabs [data-t=layout]');await p.click('#stTypes [data-k=screen]');await p.click('#stVar [data-v=screen-full]');assert.equal(await p.evaluate(()=>ST.layout),'screen-full');
  await p.click('#stTypes [data-k=bubble]');assert.equal(await p.evaluate(()=>ST.layout),'bubble');
  await p.click('#stTabs [data-t=more]');
  await p.click('#pointer [data-v="2"]');await p.click('#stFollow [data-v=always]');
  const layer=()=>p.evaluate(()=>{const s=stLayer(stGeom(ST,160,90).scr,false);return [s.pointer,s.rings,s.follow]});
  await p.click('#cursorMaster');assert.deepEqual(await layer(),[0,false,'off']);
  await p.click('#cursorMaster');assert.deepEqual(await layer(),[2,true,'always']);
  await p.locator('#stRingSize').press('Home');assert.deepEqual(await layer(),[0,false,'always']);
  await p.locator('#stRingSize').press('End');assert.equal(await p.evaluate(()=>ST.ringSize),300);
  await p.locator('#stRingSize').press('Home');await p.locator('#stRingSize').press('ArrowRight');
  assert.equal(await p.evaluate(()=>ST.ringSize),1);
  await p.evaluate(()=>{ST.ringSize=100;stRender()});
  const png=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=32;const g=c.getContext('2d');g.fillStyle='#ff00ff';g.fillRect(4,4,24,24);return c.toDataURL().split(',')[1]});
  await p.setInputFiles('#cursorFile',{name:'cursor.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await p.waitForFunction(()=>ST.pointer===4);
  assert.equal((await layer())[0],4);assert.ok(await p.evaluate(()=>stLayer(stGeom(ST,160,90).scr,false).custom_icon.startsWith('iVBOR')));
  assert.equal(await p.evaluate(()=>stLayer(stGeom(ST,160,90).cam,true).custom_icon),'');
  if(process.argv[2])await p.locator('.st-pane[data-t=more]').screenshot({path:process.argv[2]});
  assert.deepEqual(errors,[]);console.log('Screen, camera and pointer checks passed');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
