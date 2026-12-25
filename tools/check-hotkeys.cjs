// The hotkeys sheet and what every key does, in the offline preview and with a stand-in for OBS. The real thing: check-hotkeys-obs.cjs.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),page=pathToFileURL('obimo.html').href;
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const p=await browser.newPage({viewport:{width:320,height:760}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(4000);
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.goto(page+'?preview');
  // The script and the panel must know the same actions, in the same order.
  const ids=await p.evaluate(()=>Object.keys(HOTKEY_NAMES)),lua=fs.readFileSync('obimo.lua','utf8').match(/local HOTKEYS = \{[\s\S]*?\n\}/)[0];
  assert.deepEqual([...lua.matchAll(/\{ "(\w+)",/g)].map(m=>m[1]).sort(),[...ids].sort());
  const [keys,types]=await p.evaluate(()=>[HOTKEYS[0][1].slice(0,9).map(([id,name])=>[id,name]),ST_TYPES].map(l=>l.map(x=>x.join(' ')).sort()));
  assert.deepEqual(keys,types,'Layouts have the same names everywhere');

  // Choosing keys.
  await p.click('#hotkeysToggle');
  assert.equal(await p.locator('.hotkey').count(),ids.length);
  assert.ok(await p.evaluate(()=>{const r=document.getElementById('hotkeys').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&document.documentElement.scrollWidth<=innerWidth}),'The sheet fits a narrow dock');
  const key=id=>p.innerText(`[data-key=${id}]`);
  await p.click('[data-key=split]');await p.keyboard.press('a');
  assert.match(await p.innerText('#hotkeyHint'),/Add Ctrl or Alt/);
  await p.keyboard.press('Control+Shift+K');
  assert.equal(await key('split'),'Ctrl + Shift + K');
  await p.click('[data-key=zoom]');await p.keyboard.press('F8');
  assert.equal(await key('zoom'),'F8','A function key needs no Ctrl');
  await p.click('[data-key=bubble]');await p.keyboard.press('Escape');
  assert.equal(await key('bubble'),'Add key');
  assert.ok(await p.isVisible('#hotkeys'),'Escape stops choosing before it closes the sheet');
  await p.click('[data-key=stack]');await p.keyboard.press('Control+Shift+K');
  assert.deepEqual([await key('stack'),await key('split')],['Ctrl + Shift + K','Add key'],'One key does one thing');
  await p.click('#hotkeysStart');
  assert.deepEqual([await key('bubble'),await key('me'),await key('zoom'),await key('stack')],['Ctrl + Alt + 1','Ctrl + Alt + M','F8','Ctrl + Shift + K'],'Starter keys keep yours');
  assert.match(await p.getAttribute('#stTypes [data-k=bubble]','title'),/Ctrl \+ Alt \+ 1/);
  await p.click('[data-clear=me]');assert.equal(await key('me'),'Add key');
  await p.click('#hotkeysClear');assert.equal(await p.locator('.hotkey .set').count(),0);
  await p.keyboard.press('Escape');assert.equal(await p.isVisible('#hotkeys'),false);

  // What the keys do. A press arrives the way OBS sends it.
  await p.evaluate(()=>{let n=0;stReady=true;window.key=(...presses)=>hotkeyEvent({inputName:ST_BG.color,inputSettings:{hk_out:++n+' '+presses.join(' ')}})});
  const tap=id=>p.evaluate(id=>key(id+':1',id+':0'),id),st=k=>p.evaluate(k=>k==='kind'?stKind(ST.layout):ST[k],k);
  await p.waitForTimeout(450);      // right after choosing a key they rest for a moment
  for(const kind of ids.slice(0,9)){await tap(kind);assert.equal(await st('kind'),kind)}
  await tap('next');assert.equal(await st('kind'),'bubble','After the last layout comes the first');
  await tap('back');assert.equal(await st('kind'),'stack');
  await tap('split');
  await p.evaluate(()=>{ST.adj.cam.x=7;ST.side='right';stRender()});
  const before=await p.evaluate(()=>JSON.stringify([ST.layout,ST.side,ST.adj]));
  const same=async why=>assert.equal(await p.evaluate(()=>JSON.stringify([ST.layout,ST.side,ST.adj])),before,why);
  await tap('me');assert.equal(await st('kind'),'cam');
  await tap('hide');assert.equal(await st('kind'),'screen');
  await tap('hide');await same('A second tap goes back, with everything where it was');
  await p.evaluate(()=>key('me:1'));await p.waitForTimeout(500);assert.equal(await st('kind'),'cam');
  await p.evaluate(()=>key('me:0'));await same('Letting go ends a peek');
  await tap('me');await tap('stack');await tap('me');await tap('me');assert.equal(await st('kind'),'stack','A new layout is the new way back');
  await tap('zoom');assert.equal(await st('follow'),'always');await tap('zoom');assert.equal(await st('follow'),'off');
  await p.evaluate(()=>key('zoom:1'));await p.waitForTimeout(500);await p.evaluate(()=>key('zoom:0'));assert.equal(await st('follow'),'off');
  await tap('split');await tap('me');await tap('zoom');await tap('me');assert.equal(await st('kind'),'split','Zooming in between does not lose the way back');await tap('zoom');
  await tap('bubble');
  const corners=[];for(let i=0;i<4;i++){await tap('corner');corners.push((await st('pos')).join())}
  assert.deepEqual(corners,['0,1','0,0','1,0','1,1']);
  const sizes=[];for(let i=0;i<3;i++){await tap('size');sizes.push(await st('size'))}
  assert.deepEqual([...sizes].sort(),['L','M','S']);
  const bg=await p.evaluate(()=>ST.bg.file);await tap('bg');assert.notEqual(await p.evaluate(()=>ST.bg.file),bg);
  await tap('look1');assert.match(await p.innerText('#toast'),/No preset 1 yet/);
  await p.click('#toggleLooks');await p.click('#store');await tap('rail');await tap('look1');assert.equal(await st('kind'),'bubble');
  assert.match(await p.innerText('#toast'),/Preset 1 · Bubble/);
  await p.click('#undo');assert.equal(await st('kind'),'rail','Undo works for keys too');
  await p.evaluate(()=>{const d={inputName:ST_BG.color,inputSettings:{hk_out:'same split:1'}};hotkeyEvent(d);ST.layout='rail';hotkeyEvent(d)});
  assert.equal(await st('kind'),'rail','The same message counts once');
  assert.deepEqual(errors,[]);
  console.log('PASS hotkeys: sheet, choosing, starter keys, '+ids.length+' actions, tap, hold, undo');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
