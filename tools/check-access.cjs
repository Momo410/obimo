// Easy to hit, easy to see, easy to undo: click areas, focus, selected states, messages and wording in every tab.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const url=pathToFileURL(path.resolve(__dirname,'../obimo.html')).href+'?preview';
(async()=>{
 const browser=await chromium.launch({channel:'chrome'}),errors=[];
 try{
  const open=async(width,options={})=>{
   const p=await (await browser.newContext({viewport:{width,height:760},...options})).newPage();
   p.on('pageerror',e=>errors.push(e.message));
   await p.addInitScript(()=>{window.WebSocket=class{constructor(){throw new Error('No network in this check')}}});
   await p.goto(url);await p.waitForSelector('#stTypes [data-k="bubble"]');return p;
  };
  const tabs=['layout','camera','style','bg','more'];
  for(const width of [300,390,900]){
   const p=await open(width);
   for(const tab of tabs){
    await p.click(`#stTabs [data-t="${tab}"]`);
    await p.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));
    // Probe the area a mouse really hits (24 by 24), not the size that is drawn.
    const report=await p.evaluate(()=>{
     const small=[],unmarked=[];
     for(const e of document.querySelectorAll('button,summary,.ctl .val')){
      if(e.disabled||!e.checkVisibility()||e.closest('.ctl:has(:disabled)'))continue;
      e.scrollIntoView({block:'center'});
      const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      const hit=(dx,dy)=>{const at=document.elementFromPoint(x+dx,y+dy);return !!at&&(e===at||e.contains(at))};
      if(![[0,0],[-11.4,0],[11.4,0],[0,-11.4],[0,11.4]].every(([a,b])=>hit(a,b)))small.push((e.id||e.textContent.trim()||e.title)+' '+Math.round(r.width)+'x'+Math.round(r.height));
     }
     for(const b of document.querySelectorAll('.stile,.st-styles button,.st-thumbs button,.seg button[data-v]'))if(b.getAttribute('aria-pressed')!==String(b.classList.contains('on')))unmarked.push(b.textContent||b.title);
     return {small,unmarked,current:document.querySelector('#stTabs [aria-current=true]')?.dataset.t,wide:document.documentElement.scrollWidth>innerWidth,
      british:document.querySelector('#stBody').innerText.match(/colour/ig)};
    });
    assert.deepEqual(report,{small:[],unmarked:[],current:tab,wide:false,british:null},width+' '+tab);
   }
   await p.context().close();
  }

  const p=await open(390);
  // Undo right after moving a slider: the slider still has the focus.
  const size=()=>p.evaluate(()=>+document.querySelector('#stAdjSize').value),before=await size();
  await p.focus('#stAdjSize');await p.keyboard.press('ArrowRight');
  assert.notEqual(await size(),before);
  assert.match(await p.evaluate(()=>getComputedStyle(document.activeElement,'::-webkit-slider-thumb').boxShadow||''),/./);
  await p.keyboard.press('Control+z');assert.equal(await size(),before);
  await p.keyboard.press('Control+y');assert.notEqual(await size(),before);
  // A text field keeps the browser's own undo.
  await p.click('#stTabs [data-t="bg"]');await p.focus('#bgSearch');const kept=await size();
  await p.keyboard.type('a');await p.keyboard.press('Control+z');assert.equal(await size(),kept);

  // A problem stays readable and closes with a click; a short note goes by itself.
  const shown=()=>p.evaluate(()=>document.querySelector('#toast').classList.contains('on'));
  await p.evaluate(()=>toast('Add obimo-color.lua in OBS, Tools, Scripts first.',true));
  await p.waitForTimeout(3000);assert.equal(await shown(),true);
  await p.click('#toast');assert.equal(await shown(),false);
  await p.evaluate(()=>toast('Saved'));assert.equal(await p.evaluate(()=>document.querySelector('#toast').classList.contains('problem')),false);
  await p.waitForTimeout(2100);assert.equal(await shown(),false);

  const calm=await open(390,{reducedMotion:'reduce'});
  assert.equal(await calm.evaluate(()=>getComputedStyle(document.querySelector('#toast')).transitionProperty),'opacity');
  assert.deepEqual(errors,[]);console.log('Click areas, states, undo after a slider, messages and wording are right in every tab.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
