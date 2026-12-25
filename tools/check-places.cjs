// The nine places, the one row of layouts, the Shape and Ratio cards, style options and gliding. Offline.
// Windows animations are off here, as they are on many PCs that record: gliding must work anyway.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('url');
const page=pathToFileURL('obimo.html').href+'?preview';
(async()=>{
 const browser=await chromium.launch({channel:'chrome'}),errors=[];
 async function open(size){
  const context=await browser.newContext({viewport:size,reducedMotion:'reduce'}),p=await context.newPage();
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(4000);
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.goto(page);await p.waitForSelector('#stTypes button');return p;
 }
 async function places(){
  const p=await open({width:400,height:900});
  const wrong=await p.evaluate(()=>{
   const bad=[],pad=()=>[...$('stPos').children],near=(a,b)=>Math.abs(a-b)<.6;
   let count=0;
   for(const [k] of ST_TYPES)for(const [layout] of ST_VARS[k]||[[k]])for(const side of ST_SIDED.includes(layout)?['L','R']:['L'])for(const who of ['cam','scr'])for(const size of [45,100,135]){
    ST.adj={cam:{...ADJ0},scr:{...ADJ0}};ST.camAnchor=null;ST.layout=layout;ST.side=side;ST.inset=32;
    if(!stGeom(ST,160,90)[who])continue;
    ST.adjWho=who;ST.adj[who].size=size;stConstrain(who);stRender();
    for(let i=0;i<9;i++){
     const b=pad()[i],[ax,ay]=ANCHORS[i];if(b.disabled)continue;
     b.click();count++;
     const r=stGeom(ST,1920,1080)[who],room=[1920-r.q,1080-r.h],gap=room.map(v=>r.bleed?0:Math.min(32,v/2)),want=[ax,ay].map((f,n)=>room[n]<6?room[n]/2:gap[n]+f*(room[n]-2*gap[n]));
     const lit=pad().filter(b=>b.classList.contains('on')).map(b=>b.dataset.i).join();
     if(!near(r.x,want[0])||!near(r.y,want[1])||lit!==String(i))bad.push([layout,side,who,size,i,lit,Math.round(r.x),Math.round(r.y)].join(' '));
    }
   }
   return {bad:bad.slice(0,8),n:bad.length,count};
  });
  assert.deepEqual(wrong.bad,[],wrong.n+' wrong of '+wrong.count);assert.ok(wrong.count>1000);
  // Size, Small and Large, angle and shape all keep the place.
  await p.evaluate(()=>{stReset(Object.keys(ST_RESET))});
  const gap=()=>p.evaluate(()=>{const r=stGeom(ST,1920,1080)[ST.adjWho];return [r.x,r.y,1920-r.x-r.q,1080-r.y-r.h].map(Math.round)});
  await p.click('#stPos [data-i="0"]');
  for(const go of [()=>p.click('#stSize [data-v=L]'),()=>p.click('#stSize [data-v=S]'),()=>p.fill('#stAdjSize','140'),()=>p.fill('#stAdjTilt','20'),async()=>{await p.click('#shapeCard');await p.click('[data-pick=rounded]')}]){
   await go();assert.deepEqual((await gap()).slice(0,2),[32,32]);
  }
  // Moving by hand starts where the frame is, lets go of the place, and the pad brings it back.
  await p.fill('#stAdjTilt','0');await p.click('#stPos [data-i="8"]');
  const box=await p.locator('#stStage').boundingBox(),at=await p.evaluate(()=>{const r=stGeom(ST,1,.5625).cam;return [r.x+r.q/2,(r.y+r.h/2)/.5625]}),x=box.x+at[0]*box.width,y=box.y+at[1]*box.height;
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x-1,y);await p.mouse.up();
  assert.deepEqual((await gap()).slice(2),[32,32],'A click only selects');
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x-40,y-30,{steps:4});await p.mouse.up();
  const moved=await gap(),px=1920/box.width;
  assert.ok(Math.abs(moved[2]-32-40*px)<14&&Math.abs(moved[3]-32-30*px)<14,'It follows the mouse '+moved);
  assert.equal(await p.locator('#stPos .on').count(),0);
  await p.click('#stPos [data-i="8"]');assert.deepEqual((await gap()).slice(2),[32,32]);
  // Undo gives the hand-made place back.
  await p.click('#undo');assert.deepEqual(await gap(),moved);
  await p.context().close();
 }
 async function look(){
  const p=await open({width:400,height:900});
  // A choice on a card reaches OBS.
  await p.evaluate(()=>{window.pushes=0;const old=stPush;stPush=(...a)=>{pushes++;return old(...a)}});
  assert.ok(await p.isHidden('#shapeField')&&await p.isHidden('#ratioField'),'The cards start closed');
  await p.click('#shapeCard');await p.click('[data-pick=rounded]');assert.equal(await p.evaluate(()=>pushes),1);
  assert.equal(await p.innerText('#shapeCard b'),'Rounded');assert.equal(await p.innerText('#ratioCard b'),'4:3');
  assert.equal(await p.innerText('#camCurveV'),'12 px');
  await p.evaluate(()=>{S.MW=3840;S.MH=2160;stRender()});assert.equal(await p.innerText('#camCurveV'),'12 px','12 is 12 on a 4K canvas too');
  assert.equal(await p.evaluate(()=>stGeom(ST,3840,2160).cam.r),24);
  await p.click('#ratioCard');await p.click('[data-ratio="1:1"]');assert.equal(await p.evaluate(()=>pushes),2,'A ratio is sent to OBS');
  await p.click('#ratioCard');assert.ok(await p.isHidden('#ratioField'),'A second click closes it');
  // The row: arrows, dragging, and the chosen layout in view.
  const row=()=>p.evaluate(()=>Math.round($('stTypes').scrollLeft)),still=()=>p.evaluate(async()=>{for(let was=-1,same=0;same<10;){await new Promise(requestAnimationFrame);const n=$('stTypes').scrollLeft;same=n===was?same+1:0;was=n}});
  assert.ok(await p.isDisabled('#rowBack'));await p.click('#rowOn');await still();const one=await row();assert.ok(one>100);
  for(let i=0;i<6&&await p.isEnabled('#rowOn');i++){await p.click('#rowOn');await still()}
  assert.ok(await p.isDisabled('#rowOn'));
  await p.click('#stTypes [data-k=screen]');assert.equal(await p.evaluate(()=>stKind(ST.layout)),'screen');
  const r=await p.locator('#stTypes').boundingBox(),kind=await p.evaluate(()=>ST.layout);
  await p.mouse.move(r.x+40,r.y+30);await p.mouse.down();await p.mouse.move(r.x+200,r.y+30,{steps:5});const pulled=await row();await p.mouse.up();
  assert.ok(pulled<await p.evaluate(()=>$('stTypes').scrollWidth-$('stTypes').clientWidth)-100);assert.equal(await p.evaluate(()=>ST.layout),kind,'Dragging picks nothing');
  await still();await p.evaluate(()=>{switchLayout('bubble');stRender()});await still();assert.equal(await row(),0);
  // Style shows the options of the style you click, and it stays chosen while you change it.
  const go=t=>p.click('#stTabs [data-t='+t+']');
  await go('style');await p.click('#stStyles [data-v=none]');assert.equal(await p.locator('#styleOptions input:visible').count(),0);
  await p.click('#stStyles [data-v=glass]');assert.ok(await p.isVisible('#stFrost')&&await p.isVisible('#stShadowK'));assert.ok(await p.isHidden('#stRimA'));
  await p.press('#stFrost','ArrowRight');assert.ok(await p.locator('#stStyles [data-v=glass].on').isVisible());assert.match(await p.innerText('#stStyleName'),/changed/);
  await p.click('#stStyles [data-v=ring]');assert.ok(await p.isVisible('#stRimColor')&&await p.isHidden('#stFrost'));
  await go('border');assert.ok(await p.isVisible('#stRimColor')&&await p.isHidden('#stShadowK'));await go('shadow');assert.ok(await p.isVisible('#stShadowK'));
  await p.context().close();
 }
 async function glide(){
  const p=await open({width:400,height:520});await p.click('#stTabs [data-t=style]');
  await p.mouse.move(300,480);
  const watch=()=>p.evaluate(()=>new Promise(done=>{const seen=[scrollY];const t=performance.now();(function f(){if(scrollY!==seen.at(-1))seen.push(scrollY);performance.now()-t<900?requestAnimationFrame(f):done(seen)})()}));
  await p.evaluate(()=>scrollTo(0,0));let seen=watch();await p.mouse.wheel(0,120);seen=await seen;
  assert.ok(seen.length>=5,'It glides '+seen.length);assert.ok(seen.every((v,i)=>!i||v>=seen[i-1]));assert.ok(Math.abs(seen.at(-1)-seen[0]-120)<=1,'and goes exactly one notch '+[seen[0],seen.at(-1),await p.evaluate(()=>document.documentElement.scrollHeight-innerHeight)]);
  await p.click('#stTabs [data-t=more]');assert.equal(await p.getAttribute('#smoothScroll','aria-checked'),'true');await p.click('#smoothScroll');
  await p.click('#stTabs [data-t=style]');await p.mouse.move(300,480);await p.evaluate(()=>scrollTo(0,0));seen=watch();await p.mouse.wheel(0,120);seen=await seen;
  assert.ok(seen.length<=3,'Off jumps '+seen.length);
  await p.reload();await p.waitForSelector('#stTypes button');assert.equal(await p.evaluate(()=>document.documentElement.classList.contains('smooth')),false,'and stays off');
  await p.context().close();
 }
 try{
  await Promise.all([places(),look(),glide()]);assert.deepEqual(errors,[]);
  console.log('Nine places in every layout, the layout row, Shape and Ratio, style options and gliding passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
