// Camera and screen with their own border and shadow, Small/Medium/Large in every layout, and the order of the layouts.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const page=pathToFileURL('obimo.html').href+'?preview';

(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const p=await browser.newPage({viewport:{width:400,height:800}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(4000);await p.goto(page);
  const tab=t=>p.click(`#stTabs [data-t=${t}]`),who=v=>p.click(`#stStyleOn [data-v=${v}]`);
  const border=n=>p.click(`#stBorders [data-v=${n}]`);
  const sent=()=>p.evaluate(()=>{const g=stGeom(ST,1920,1080),of=(r,c)=>{const l=stLayer(r,c);return [l.border,l.shadow,l.border_w]};return {scr:of(g.scr,false),cam:of(g.cam,true)}});

  assert.deepEqual(await p.locator('#stTypes [data-k]').evaluateAll(l=>l.map(b=>b.dataset.k)),['bubble','persp','split','cam','screen','news','fabric','rail','stack']);

  // Both at first. Then one each, and changing one leaves the other alone.
  await tab('border');await border('solid');assert.deepEqual((await sent()).cam,(await sent()).scr);
  await who('camera');await border('snake');await p.fill('#stSnakeThick','9');
  let now=await sent();assert.equal(now.scr[0],'solid-right');assert.equal(now.cam[0],'snake');
  await tab('shadow');assert.equal(await p.isVisible('#stStyleOn'),true,'The choice is on the Shadow page too');
  await p.click('#stShadow [data-v=none]');now=await sent();assert.equal(now.cam[1],'none');assert.notEqual(now.scr[1],'none');
  await who('screen');await tab('border');assert.equal(await p.getAttribute('#stBorders [data-v=solid]','aria-pressed'),'true','It shows the settings of the one chosen');
  await p.fill('#stBorderW','200');now=await sent();assert.equal(now.scr[2],2);assert.equal(now.cam[2],1);
  assert.equal(await p.evaluate(()=>stStyle(ST,true).snake.thick),9);

  // A preset keeps both. Undo and the reset of one page work.
  const both=await sent();
  await p.click('#toggleLooks');await p.fill('#lookName','Two styles');await p.click('#store');
  await who('both');assert.deepEqual((await sent()).cam,(await sent()).scr,'Both means the same again');
  await p.click('#undo');assert.deepEqual(await sent(),both);
  await p.click('.st-pane:not([hidden]) [data-reset=border]');now=await sent();assert.equal(now.scr[0],'none');assert.equal(now.cam[0],'snake','Reset is only for the one chosen');
  assert.equal(await p.isVisible('[data-favorite="0"]'),true,'Presets are on every page');
  await p.click('[data-favorite="0"]');assert.deepEqual(await sent(),both);
  await p.reload();await p.click('[data-favorite="0"]');assert.deepEqual(await sent(),both,'Also after a restart');
  // Alone in the picture: the settings are those of the one you see.
  await tab('layout');await p.click('#stTypes [data-k=cam]');assert.equal(await p.evaluate(()=>ST.styleOn+' '+ST.border),'camera snake');

  // A preset from 6.5 with "Border on: Screen" looks as it did, also after one with two styles.
  await p.evaluate(()=>{const old=JSON.parse(load('presets.sample')[0].state);delete old.styleOther;delete old.sizes;Object.assign(old,{layout:'split',border:'glass',styleOn:'screen',shadow:'subtle'});
   save('presets.sample',[...load('presets.sample'),{name:'Old',state:JSON.stringify(old),favorite:true}])});
  await p.reload();await p.click('[data-favorite="0"]');await p.click('[data-favorite="1"]');
  now=await sent();assert.deepEqual([now.scr[0],now.cam[0],now.cam[1]],['glass','none','subtle']);
  assert.equal(await p.getAttribute('[data-favorite="1"]','aria-pressed'),'true');

  // Sizes: every variant, side and size stays inside the picture, side by side stays side by side, and every layout remembers its own.
  const wrong=await p.evaluate(()=>{
   const out=[],area=r=>r.q*r.h,beside=['split','persp','news','rail','rail-edge','stack','stack-below','split-50'];
   for(const [kind,list] of Object.entries({...ST_VARS,persp:[['persp']]}))for(const [layout] of list)for(const side of ['L','R']){
    const at=s=>stGeom({...ST_DEF,layout,side,size:s,sizes:{[kind]:s}},1600,900),all=['S','M','L'].map(at),one=kind==='screen'?'scr':'cam';
    for(const g of all){
     for(const r of [g.scr,g.cam])if(r&&(r.x<-.5||r.y<-.5||r.x+r.q>1600.5||r.y+r.h>900.5||r.q<140||r.h<140))out.push([layout,side,'outside or tiny']);
     if(beside.includes(layout)){const a=g.cam,b=g.scr;if(a.x+a.q>b.x+.5&&b.x+b.q>a.x+.5&&a.y+a.h>b.y+.5&&b.y+b.h>a.y+.5)out.push([layout,side,'overlap'])}
    }
    if(!ST_FULL[layout]&&layout!=='news-full'&&!(area(all[0][one])<area(all[1][one])&&area(all[1][one])<area(all[2][one])))out.push([layout,side,'same size']);
   }
   return out;
  });
  assert.deepEqual(wrong,[]);
  const size=()=>p.evaluate(()=>document.querySelector('#stSize .on')?.dataset.v);
  for(const [kind,v] of [['bubble','L'],['split','S'],['persp','L'],['screen','S']]){await p.click(`#stTypes [data-k=${kind}]`);await p.click(`#stSize [data-v=${v}]`);assert.equal(await size(),v)}
  for(const [kind,v] of [['bubble','L'],['split','S'],['fabric','M']]){await p.click(`#stTypes [data-k=${kind}]`);assert.equal(await size(),v,kind+' has its own size')}
  await p.click('#stTypes [data-k=split]');await p.click('#stAdjReset');assert.equal(await size(),'M');
  await p.click('#stTypes [data-k=cam]');await p.click('#stVar [data-v=cam-full]');assert.equal(await size(),undefined);
  await p.click('#stSize [data-v=S]');assert.equal(await p.evaluate(()=>ST.layout),'cam-center','A full camera becomes a framed one');
  assert.deepEqual(errors,[]);
  console.log('PASS own styles: camera and screen apart, presets old and new, sizes in every layout, order');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
