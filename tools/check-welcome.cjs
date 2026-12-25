// The first-time welcome: writes the name, skips safely, shows once, fits every dock, and stays out of the preview.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const page=pathToFileURL('obimo.html').href;
(async()=>{
 const browser=await chromium.launch({channel:'chrome'}),errors=[];
 const open=async(query='',size={width:390,height:700},options={})=>{
  const p=await (await browser.newContext({viewport:size,...options})).newPage();
  p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message));
  await p.route(/^https:/,r=>r.abort());     // checks never ask the real GitHub or website
  await p.route('**/obimo-connection.js*',r=>r.fulfill({contentType:'text/javascript',body:'window.OBIMO_CONN=null;'}));
  await p.addInitScript(()=>{window.WebSocket=class{constructor(){throw Error('No network')}}});
  // The logo's animation is short: note its length right when it is asked for, a busy PC may look too late.
  await p.addInitScript(()=>new MutationObserver((_,o)=>{const e=document.querySelector('.brand.hello .peek');if(e){window.peekTook=getComputedStyle(e).animationDuration;o.disconnect()}}).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['class']}));
  await p.goto(page+query);return p;
 };
 const shown=p=>p.locator('#welcome').isVisible();
 const done=p=>p.waitForSelector('#welcome.done');
 try{
  const checks=[
   async()=>{ // The whole life of it, also with Windows animations switched off.
    const p=await open('',undefined,{reducedMotion:'reduce'});assert.ok(await shown(p));
    assert.equal(await p.evaluate(()=>document.querySelector('#welcome').classList.contains('done')),false,'It writes first');
    assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.pen')].reduce((n,e)=>n+parseFloat(getComputedStyle(e).animationDuration),0))>1.4,'Every stroke is really drawn');
    assert.equal(await (await p.waitForFunction(()=>window.peekTook)).jsonValue(),'0.42s');
    assert.equal(await p.evaluate(()=>document.querySelector('.app').inert),true);
    assert.equal(await p.locator('#welcomeName .ink').count(),5);
    await done(p);
    assert.match(await p.innerText('#welcomeConnect'),/WebSocket Server Settings/);
    await p.evaluate(()=>{S.connected=true});await p.waitForSelector('#welcomeConnect.ok');
    assert.match(await p.innerText('#welcomeConnect'),/connected/);
    await p.evaluate(()=>{S.connected=false});await p.waitForSelector('#welcomeConnect:not(.ok)');
    await p.click('#welcomeStart');assert.equal(await shown(p),false);
    assert.equal(await p.evaluate(()=>document.querySelector('.app').inert),false);
    await p.reload();await p.waitForTimeout(200);assert.equal(await shown(p),false,'Only once');
    await p.click('#btnSettings');
    await p.click('#btnWelcome');assert.ok(await shown(p),'And again on request');
   },
   async()=>{ // A click while it writes only skips, even where the button will be.
    const p=await open();const b=await p.locator('#welcomeStart').boundingBox();
    await p.mouse.click(b.x+b.width/2,b.y+b.height/2);await done(p);assert.ok(await shown(p));
    await p.keyboard.press('Enter');assert.equal(await shown(p),false);
   },
   async()=>{ // Closed without finishing: it comes back.
    const p=await open();await p.keyboard.press('Space');await done(p);await p.reload();assert.ok(await shown(p));
    await p.keyboard.press('Space');await done(p);await p.keyboard.press('Escape');assert.equal(await shown(p),false);
   },
   async()=>{ // Peek looks out once, again under the mouse, and then everything stands still.
    const p=await open('?preview',undefined,{reducedMotion:'reduce'});await p.waitForSelector('#stTabs button.on');assert.equal(await shown(p),false,'The preview starts right away');
    const rest=()=>p.waitForFunction(()=>!document.querySelector('.brand').matches('.hello,.hey')&&!document.querySelector('.brand').getAnimations({subtree:true}).length);
    await rest();await p.hover('.brand');
    assert.deepEqual(await p.evaluate(()=>document.querySelector('.brand').getAnimations({subtree:true}).map(a=>[a.animationName,a.effect.getTiming().duration]).sort()),[['peekBlink',400],['peekWobble',550]]);
    await rest();
   },
   async()=>{ // OBS opened it very thin: say what to do, and keep the welcome for when it is wide.
    const p=await open('',{width:80,height:600});await p.waitForTimeout(300);
    for(const width of [60,80,140,219]){
     await p.setViewportSize({width,height:600});
     assert.deepEqual(await p.evaluate(()=>{const t=document.querySelector('.tooThin'),r=t.querySelector('p').getBoundingClientRect();
      return [getComputedStyle(t).display,getComputedStyle(document.querySelector('.app')).display,r.left>=0&&r.right<=innerWidth&&t.scrollWidth<=t.clientWidth]}),['flex','none',true],'thin '+width);
    }
    assert.equal(await shown(p),false);
    await p.setViewportSize({width:320,height:600});await p.waitForSelector('#welcome:not([hidden])');
    assert.equal(await p.evaluate(()=>document.querySelector('#welcome').classList.contains('done')),false,'It writes once it is wide');
    assert.equal(await p.locator('.tooThin').isVisible(),false);await done(p);
    await p.click('#welcomeStart');await p.setViewportSize({width:80,height:600});await p.setViewportSize({width:320,height:600});
    assert.equal(await shown(p),false,'Dragging later does not bring it back');
   },
   ...[[260,420],[280,500],[320,640],[640,360],[1200,810]].map(([width,height])=>async()=>{
    const p=await open('',{width,height});await p.keyboard.press('Space');await done(p);
    await p.waitForFunction(()=>getComputedStyle(document.querySelector('#welcomeStart')).opacity==='1');
    const r=await p.evaluate(()=>{
     const box=document.querySelector('#welcome'),b=document.querySelector('#welcomeStart').getBoundingClientRect();
     const wide=[box,...box.querySelectorAll('h2,p,div')].filter(e=>e.scrollWidth>e.clientWidth+1).length;
     return {wide,button:b.top>=0&&b.bottom<=innerHeight};
    });
    assert.deepEqual(r,{wide:0,button:true},width+'x'+height);
   })
  ];
  await Promise.all(checks.map(c=>c()));
  // The installer looks for this shape in the same file.
  const text=fs.readFileSync('studio-wordmark.js','utf8'),mark=JSON.parse(text.slice(text.indexOf('={')+1,text.lastIndexOf('}')+1));
  assert.equal(mark.letters.length,5);assert.ok(mark.hole.length&&mark.peek.length>4&&mark.hands.length===4&&[...mark.peek,...mark.hands].every(p=>/^#\w{6}$/.test(p.fill)&&p.shape.length));assert.ok(mark.letters.every(l=>l.shape.length&&l.strokes.length));
  assert.ok(mark.letters.every(l=>l.pen>60&&l.pen<125),'A wide pen uncovers bits of the next curve too early: the b and the m looked broken while they were written');
  for(const name of ['light','dark']){const svg=fs.readFileSync(`.github/obimo-${name}.svg`,'utf8');assert.ok(svg.includes('class="hands"')&&!/<script|https?:(?!\/\/www\.w3\.org)/.test(svg),name+' README logo')}
  assert.deepEqual(errors,[]);console.log('PASS • welcome writes, skips, shows once, fits 5 dock sizes, waits in a thin dock');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
