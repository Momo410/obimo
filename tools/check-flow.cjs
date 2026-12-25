// Offline regression for the compact layer toolbar and layout drawer.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const p=await browser.newPage();
  p.setDefaultTimeout(4500);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.goto(pathToFileURL('obimo.html').href+'?preview');
  await p.waitForSelector('#stTypes button');await p.evaluate(()=>document.fonts.ready);
  const tab=k=>p.click('#stTabs [data-t='+k+']');
  const tile=k=>p.click('#stTypes [data-k='+k+']');
  const shape=()=>p.evaluate(()=>stCS('bubble'));
  assert.deepEqual(await p.locator('#stTabs button').allTextContents(),['Layout','Camera','Color','Background','Border','Shadow','Style','Mouse','Corners']);
  assert.deepEqual(await p.locator('#stTypes span').allTextContents(),['Bubble','Perspective','Split','Camera only','Screen only','Presenter','Fabric','Sidebar','Stack']);
  assert.deepEqual(await shape(),{s:'circle',r:'1:1'});
  await tile('bubble');
  for(const width of [280,320,350,390,480,650,680,780,1080]){
   await p.setViewportSize({width,height:1000});
   const ok=await p.evaluate(()=>{
     const tiles=[...document.querySelectorAll('#stTypes button')];
     const boxes=tiles.map(b=>b.getBoundingClientRect());
     return boxes.every((a,i)=>boxes.every((b,j)=>i===j||a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top))
       &&Math.max(...boxes.map(b=>b.width))-Math.min(...boxes.map(b=>b.width))<1
       &&new Set(boxes.map(b=>b.top)).size===1
       &&document.documentElement.scrollWidth<=innerWidth+1
       &&tiles.every(t=>t.scrollWidth<=t.clientWidth+1);
   });
   assert.ok(ok,'Layout gap / width at '+width);
   if(process.argv[2]&&[320,650].includes(width))await p.screenshot({path:process.argv[2]+'-'+width+'.png',fullPage:true});
  }
  await p.click('#ratioCard');await p.click('[data-ratio="4:5"]');
  assert.equal((await shape()).r,'4:5');
  await tile('bubble');await tile('bubble');
  assert.equal((await shape()).r,'4:5','Opening and closing preserves custom shapes');
  await tile('persp');await tile('bubble');
  assert.deepEqual(await shape(),{s:'circle',r:'1:1'});
  await p.click('#stPos [data-i="0"]');
  await p.press('#stAdjTilt','ArrowRight');
  await p.press('#stAdjSize','ArrowLeft');
  for(const key of ['layout','camera','color','style','corners','border','shadow','bg','more','layout']){
   await tab(key);
   for(const sel of ['#stPos','#stAdjSize','#stAdjTilt'])assert.ok(await p.isVisible(sel));
   if(key==='camera')assert.ok(await p.isVisible('#cameraFile'));
  }
  assert.deepEqual(await p.evaluate(()=>[ST.pos,ST.adj.cam.size,ST.adj.cam.tilt]),[[0,0],99,1]);
  await tile('screen');
  await p.click('#stPos [data-i="8"]');
  const edge=await p.evaluate(()=>{const r=stGeom(ST,160,90).scr;return [r.x+r.q,r.y+r.h]});
  assert.ok(Math.abs(edge[0]-160+32/12)<.01&&Math.abs(edge[1]-90+32/12)<.01,'The same 32 px gap as every other frame');
  assert.equal(await p.locator('dialog[open],#recordMenu,#screenSolo').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Nine equal tiles in one row, nine widths, tool order, common pad, circle and ratio behavior passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
