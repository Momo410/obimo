// A new person's first minutes, against a fake OBS socket. No real OBS or credentials are used.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const page=pathToFileURL('obimo.html').href;
const on=(collection,extra={})=>({found:true,enabled:true,port:4455,auth:false,password:'',collection,...extra});
(async()=>{
 const browser=await chromium.launch({channel:'chrome'}),errors=[];
 const open=async(file,collection,query='')=>{
  const p=await (await browser.newContext({viewport:{width:390,height:700}})).newPage();
  p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));p.file=file;
  await p.route(/^https:/,r=>r.abort());     // checks never ask the real GitHub or website
  await p.route('**/obimo-connection.js*',r=>r.fulfill({contentType:'text/javascript',body:'window.OBIMO_CONN='+JSON.stringify(p.file)}));
  await p.addInitScript(first=>{
   localStorage['obimo.welcomed']='1';   // the welcome has its own check: check-welcome.cjs
   if(!sessionStorage.collection)sessionStorage.collection=first;
   window.requests=[];
   const reply={GetSceneCollectionList:()=>({currentSceneCollectionName:sessionStorage.collection}),GetVideoSettings:()=>({baseWidth:1920,baseHeight:1080}),
    GetSourceFilterKindList:()=>({sourceFilterKinds:['obimo_frame_filter']}),GetCurrentProgramScene:()=>({sceneName:'Scene'}),GetInputList:()=>({inputs:[]}),
    GetSceneList:()=>({scenes:[{sceneName:'Scene'}]}),
    GetSourceFilterList:d=>({filters:(sessionStorage.filters||'').split(',').filter(Boolean).map(f=>f.split('=')).filter(([,,on])=>on===d.sourceName).map(([filterName,filterKind])=>({filterName,filterKind}))}),GetRecordStatus:()=>({outputActive:false})};
   window.WebSocket=class{
    constructor(){this.readyState=1;window.socket=this;if(window.refuse){setTimeout(()=>this.onerror?.(),5);return}setTimeout(()=>this.onmessage?.({data:'{"op":0,"d":{}}'}),5)}
    send(text){const {op,d}=JSON.parse(text);
     if(op===1)setTimeout(()=>this.onmessage({data:'{"op":2,"d":{}}'}),2);
     if(op===6){requests.push(d.requestType);const ok=d.requestType!=='GetSourceFilter'||(sessionStorage.filters||'').split(',').includes(d.requestData.filterName);setTimeout(()=>this.onmessage({data:JSON.stringify({op:7,d:{requestId:d.requestId,requestType:d.requestType,requestStatus:{result:ok,code:ok?100:600},responseData:reply[d.requestType]?.(d.requestData)||{}}})}),2)}}
    close(){this.readyState=3}
    event(eventType){this.onmessage({data:JSON.stringify({op:5,d:{eventType,eventData:{}}})})}
   };
  },collection);
  await p.goto(page+query);return p;
 };
 // S does not exist for a moment while the page reloads: keep waiting instead of failing.
 const connected=p=>p.waitForFunction(()=>{try{return S.connected&&!document.querySelector('#main').hidden}catch{return false}});
 // The two cards a new person meets have to read from top to bottom, with nothing cut off, also in a thin dock.
 let shot=0;const whole=async(p,id)=>{
  for(const width of [220,300,390]){
   await p.setViewportSize({width,height:700});await p.waitForTimeout(60);
   assert.deepEqual(await p.evaluate(id=>{const card=document.getElementById(id),c=card.getBoundingClientRect(),bad=getComputedStyle(card).display==='block'&&c.width?[]:['card'];
    for(const e of card.querySelectorAll('*')){const r=e.getBoundingClientRect();if(r.width&&(r.left<c.left-.5||r.right>c.right+.5))bad.push(e.id||e.className||e.tagName)}return bad},id),[],id+' fits at '+width);
  }
  if(process.argv[2])await p.screenshot({path:process.argv[2]+'/'+(++shot)+'-'+id+'.png'});
 };
 const title=async(p,text)=>{await p.waitForFunction(t=>document.querySelector('#connTitle')?.textContent===t,text);if(await p.isVisible('#connectCard'))await whole(p,'connectCard')};
 try{
  // A filter is found by what it is, also when somebody gave it another name.
  for(const [filters,names] of [['',['Obimo','Obimo Clean']],['Mine=obimo_frame_filter=Studio: Screen,My color=obimo_color_filter=Studio: Camera',['Mine','My color']],['Blur=other_filter=Studio: Screen',['Obimo','Obimo Clean']]]){
   const p=await open(on('Untitled'),'Untitled');await connected(p);
   const found=await p.evaluate(async f=>{sessionStorage.filters=f;await stLoad();return [ST_FILTER,CLEAN_NAME]},filters);
   assert.deepEqual(found,names,'filters: '+filters);
  }
  // The address in the README has no collection. obimo.lua says which one it was loaded in.
  let p=await open(on('Untitled'),'Untitled');await connected(p);
  await p.waitForSelector('#srcCard:not([hidden])');await whole(p,'srcCard');

  // Another collection: paused without a single write, and back by itself.
  p=await open(on('Work'),'Games');await title(p,'Studio is paused');
  assert.match(await p.locator('#connMsg').innerText(),/“Work”/);
  assert.deepEqual(await p.evaluate(()=>requests),['GetSceneCollectionList']);
  await p.evaluate(()=>{sessionStorage.collection='Work';socket.event('CurrentSceneCollectionChanged')});await connected(p);

  // An installed dock belongs to one collection and offers no way round it.
  p=await open(on('Games'),'Games','?standalone&collection=Work');await title(p,'Studio is paused');
  assert.equal(await p.locator('#btnUseHere').isVisible(),false);
  await p.evaluate(()=>{sessionStorage.collection='Work';socket.event('CurrentSceneCollectionChanged')});await connected(p);

  // An older connection file names no collection: ask once, then remember.
  p=await open(on(undefined),'Mine');await title(p,'Studio is paused');
  await p.click('#btnUseHere');await connected(p);await p.reload();await connected(p);

  // WebSocket is off at first. Turning it on is enough; no OBS restart, no button.
  p=await open(on('Untitled',{enabled:false}),'Untitled');await title(p,'Turn on OBS remote control');
  await p.waitForTimeout(300);p.file=on('Untitled');await connected(p);

  // Opening the manual form stops the automatic attempts.
  p=await open(on('Untitled',{enabled:false}),'Untitled');await title(p,'Turn on OBS remote control');
  await p.click('#btnManual');p.file=on('Untitled');await p.waitForTimeout(2600);
  assert.equal(await p.evaluate(()=>S.connected),false);

  // The server is off and someone pastes the password anyway: say which box to tick, then connect without another press.
  p=await open(on('Untitled',{enabled:false}),'Untitled');await title(p,'Turn on OBS remote control');
  await p.click('#btnManual');await p.fill('#cPass','pasted');await p.evaluate(()=>{window.refuse=true});await p.click('#btnConnect');
  await title(p,'Turn on OBS remote control');assert.match(await p.locator('#connMsg').innerText(),/tick Enable WebSocket server/);
  await p.evaluate(()=>{window.refuse=false});p.file=on('Untitled');await connected(p);

  // Another PC that does not answer keeps the form and what was typed.
  p=await open(on('Untitled',{enabled:false}),'Untitled');await title(p,'Turn on OBS remote control');
  await p.click('#btnManual');await p.fill('#cHost','192.0.2.1');await p.evaluate(()=>{window.refuse=true});await p.click('#btnConnect');
  await p.waitForFunction(()=>/reach OBS/.test(document.querySelector('#connMsg').textContent));
  assert.equal(await p.inputValue('#cHost'),'192.0.2.1');assert.equal(await p.locator('#manualForm').isVisible(),true);
  assert.deepEqual(errors,[]);console.log('PASS • first run, wrong collection, return, WebSocket switched on later');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
