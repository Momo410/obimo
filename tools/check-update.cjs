// Settings, the way to help, and the bar from the bottom: a newer version from GitHub, or from the website when GitHub does not answer. Everything from the internet is plain words.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const {version}=require('../package.json'),[a,b]=version.split('.').map(Number),next=`${a}.${b+1}.0`,later=`${a}.${b+2}.0`,PAGE='https://github.com/Momo410/obimo/releases/tag/v',HOME='https://obimo.aiwithmomo.com/';
const free={'access-control-allow-origin':'*'},down=r=>r.abort(),none=r=>r.fulfill({status:404,json:{},headers:free}),broken=r=>r.fulfill({status:500,body:'',headers:free});
const git=(v,body='',page=PAGE+v)=>r=>r.fulfill({json:{tag_name:'v'+v,body,html_url:page},headers:free}),web=v=>r=>r.fulfill({json:{version:v},headers:free});
const busy=r=>r.fulfill({status:403,json:{},headers:{...free,'access-control-expose-headers':'x-ratelimit-reset','x-ratelimit-reset':String(new Date(2030,0,1,14,30)/1000)}});
const url=pathToFileURL('obimo.html').href;
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 // Its own window with its own memory. net says what GitHub and the website answer. Nothing else may be asked.
 const panel=async net=>{
  const p=await (await browser.newContext({viewport:{width:340,height:700}})).newPage(),x={p,net,git:[],web:[],other:[],errors:[]};
  p.on('pageerror',e=>x.errors.push(e.message));p.setDefaultTimeout(5000);
  await p.route('**/obimo-connection.js*',r=>r.fulfill({body:'window.OBIMO_CONN=null;'}));
  await p.route(/^https:/,r=>{x.other.push(r.request().url());return r.abort()});
  await p.route('https://api.github.com/**',r=>{x.git.push(r.request());return x.net.git(r)});
  await p.route('https://obimo.aiwithmomo.com/**',r=>{x.web.push(r.request());return x.net.web(r)});
  await p.addInitScript(()=>localStorage.setItem('obimo.welcomed','1'));
  x.open=async(q='')=>{await p.goto(url+q);await p.evaluate(()=>{document.getElementById('main').hidden=false});await p.waitForTimeout(350)};
  x.set=o=>p.evaluate(o=>{for(const k in o)save(k,o[k])},o);x.day=()=>x.set({'update.asked':0});
  x.seen=()=>p.isVisible('#note');x.title=()=>p.innerText('#noteTitle');x.line=t=>p.waitForFunction(t=>document.getElementById('updateSays').textContent===t,t);
  x.pull=async y=>{await p.evaluate(()=>Promise.all(document.getElementById('note').getAnimations({subtree:true}).map(a=>a.finished)));const r=await p.locator('#noteHead').boundingBox();await p.mouse.move(r.x+80,r.y+30);await p.mouse.down();await p.mouse.move(r.x+80,r.y+30+y/2);await p.mouse.move(r.x+80,r.y+30+y);await p.mouse.up();await p.waitForTimeout(300)};
  x.up=()=>p.evaluate(()=>document.getElementById('note').classList.contains('open'));
  x.end=async()=>{assert.deepEqual(x.errors,[]);assert.deepEqual(x.other,[],'Only GitHub and the website are asked');await p.context().close()};
  return x;
 };
 const checks=[
  async()=>{                                              // versions
   const x=await panel({git:git(next,'# New\n- **Phone** control <img src=x onerror=alert(1)>\n- Second [thing](https://example.com)\n- '+'x'.repeat(300)+'\n- Fourth'),web:down}),{p}=x;
   await x.open('?preview');assert.equal(x.git.length+x.web.length,0,'The preview stays offline');
   await x.open();assert.equal(await x.seen(),true,'A newer version is shown');assert.equal(await x.title(),`Obimo ${next} is here`);
   assert.deepEqual(await p.locator('#noteList li').allTextContents(),['Phone control <img src=x onerror=alert(1)>','Second thing','x'.repeat(120)],'Three lines of plain words');
   for(const id of ['noteGo','settingsGet'])assert.equal(await p.getAttribute('#'+id,'href'),PAGE+next);
   assert.equal(x.git[0].headers().referer,undefined);assert.equal(x.web.length,0,'GitHub answered: the website is not asked');
   await x.open();assert.equal(x.git.length,1,'GitHub once a day');assert.equal(await x.seen(),true,'And it still remembers the answer');
   await p.click('#noteClose');assert.equal(await x.seen(),false);await x.day();await x.open();assert.equal(await x.seen(),false,'Put away stays away for this version');
   x.net.git=git(later);await x.day();await x.open();assert.equal(await x.title(),`Obimo ${later} is here`,'But the next version is shown');
   await x.end();
  },
  async()=>{                                              // nothing to say, or strange answers
   const x=await panel({git:down,web:down}),{p}=x;await x.open();
   for(const [name,g,w] of [['the same version',git(version),web(version)],['an older version',git('1.10.0'),web('1.10.0')],['a strange number',git('9.9.9<b>'),web('9.9.9<b>')],['a strange page',git(next,'','https://example.com/x.exe'),web(version)],
    ['not JSON',r=>r.fulfill({body:'<html>',headers:free}),r=>r.fulfill({body:'<html>',headers:free})],['no internet',down,down]]){
    x.net.git=g;x.net.web=w;await x.set({'update.github':null,'update.site':null});await x.day();await x.open();assert.equal(await x.seen(),false,name);
   }
   const wait=await p.evaluate(()=>load('update.asked',0)+864e5-Date.now());assert.ok(wait>0&&wait<36e5,'Offline: it asks again within the hour, not tomorrow');
   await x.end();
  },
  async()=>{                                              // the website is the backup
   for(const [name,g] of [['GitHub is private',none],['GitHub is busy',busy],['GitHub is down',broken],['GitHub cannot be reached',down]]){
    const x=await panel({git:g,web:web(next)});
    await x.open();assert.equal(await x.title(),`Obimo ${next} is here`,name);assert.equal(await x.p.getAttribute('#noteGo','href'),HOME);assert.equal(x.web[0].headers().referer,undefined,'Nobody is told where the question comes from');
    await x.open();assert.equal(x.web.length,1,'The website is not asked again and again');
    await x.end();
   }
  },
  async()=>{                                              // the bar: pull, push, put away
   const x=await panel({git:git(next,'- One\n- Two'),web:down}),{p}=x;await x.open();
   assert.equal(await x.up(),false,'It comes up small');
   assert.equal(await p.evaluate(()=>document.getElementById('noteMore').inert),true,'What is folded away cannot be reached with Tab');
   await x.pull(-80);assert.equal(await x.up(),true,'Pull it up');await x.pull(60);assert.equal(await x.up(),false,'Push it down');
   await p.click('#noteHead');assert.equal(await x.up(),true,'A click works too');await p.keyboard.press('Escape');assert.equal(await x.up(),false);
   await p.keyboard.press('Enter');assert.equal(await x.up(),true,'And the keyboard');await p.waitForTimeout(300);
   if(process.argv[2])await p.screenshot({path:process.argv[2]});
   await x.pull(60);await x.pull(60);assert.equal(await x.seen(),false,'Push it all the way down to put it away');
   await x.day();await x.open();assert.equal(await x.seen(),false,'It does not come back');
   await x.end();
  },
  async()=>{                                              // it waits while you record, and leaves room
   const x=await panel({git:git(next,'- One\n- '+'x'.repeat(300)),web:down}),{p}=x;
   await p.addInitScript(()=>addEventListener('DOMContentLoaded',()=>{S.connected=true;S.obs={call:async q=>({outputActive:q==='GetStreamStatus'})}}));
   await p.goto(url);await p.waitForTimeout(500);assert.equal(await x.seen(),false,'Never in the middle of a stream');
   const y=await panel({git:git(next,'- One\n- '+'x'.repeat(300)),web:down});
   for(const [width,height] of [[220,500],[260,420],[300,600],[340,700],[420,800],[900,640]]){
    await y.p.setViewportSize({width,height});await y.open();await y.p.click('#noteHead');await y.p.waitForTimeout(350);
    assert.deepEqual(await y.p.evaluate(()=>{const n=document.getElementById('note').getBoundingClientRect(),bad=n.left<0||n.right>innerWidth||n.top<0||Math.abs(n.bottom-innerHeight)>1?['bar']:[];
     for(const e of document.querySelectorAll('#note button,#note a')){const r=e.getBoundingClientRect();if(r.width&&(r.left<n.left||r.right>n.right+.5||e.scrollWidth>e.clientWidth+1))bad.push(e.id)}
     return bad}),[],`Fits at ${width} x ${height}`);
   }
   await x.end();await y.end();
  },
  async()=>{                                              // the gear opens Settings. The version is there, and the button asks right away
   const x=await panel({git:down,web:down}),{p,line}=x,sheet=()=>p.isVisible('#settings'),ask=async(g,w,text)=>{x.net.git=g;x.net.web=w;await x.set({'update.github':null,'update.site':null});await p.click('#checkUpdate');await line(text)};
   await x.open();await p.click('#btnSettings');assert.equal(await sheet(),true);assert.equal(await p.innerText('#version'),'Obimo '+version);
   for(const id of ['getHelp','connectHelp'])assert.deepEqual(await p.evaluate(id=>{const a=document.getElementById(id);return[a.href,a.target,a.rel]},id),['https://discord.gg/h5DkTZNVdM','_blank','noopener'],'Help is on Discord');
   assert.equal(await p.isVisible('#getHelp'),true,'Settings leads to help');
   await ask(down,down,'Could not reach GitHub or the website. Are you online?');
   await ask(none,down,'No release on GitHub yet');await ask(broken,down,'GitHub has a problem right now. Try again later.');
   x.net.git=busy;await p.click('#checkUpdate');await p.waitForFunction(()=>/^GitHub is busy\. Try again after (0?2:30|14:30)/.test(document.getElementById('updateSays').textContent));
   for(const g of [none,broken,busy,down])await ask(g,web(version),'You have the newest Obimo');
   await ask(git(version),down,'You have the newest Obimo');
   if(process.argv[3])await p.screenshot({path:process.argv[3]});
   await ask(git(next),down,`Obimo ${next} is here`);
   assert.equal(await p.isVisible('#settingsGet'),true,'The button to get it takes the place of the question');assert.equal(await p.isVisible('#checkUpdate'),false);
   await p.keyboard.press('Escape');assert.equal(await sheet(),false);assert.equal(await p.evaluate(()=>document.activeElement.id),'btnSettings');
   await p.click('#btnSettings');await p.mouse.click(20,600);assert.equal(await sheet(),false,'A click next to it closes it');
   await p.click('#btnSettings');await p.click('#hotkeysToggle');assert.equal(await sheet(),false,'One sheet at a time');assert.equal(await p.isVisible('#hotkeys'),true);
   await p.click('#btnSettings');assert.equal(await p.isVisible('#hotkeys'),false);
   for(const width of [260,300,340,420,900]){
    await p.setViewportSize({width,height:420});
    assert.deepEqual(await p.evaluate(()=>{const s=document.getElementById('settings').getBoundingClientRect(),bad=s.left<0||s.right>innerWidth||s.bottom>innerHeight?['sheet']:[];for(const e of document.querySelectorAll('#settings button:not([hidden]),#settings a:not([hidden]),#btnSettings')){const r=e.getBoundingClientRect();if(r.left<0||r.right>innerWidth||e.scrollWidth>e.clientWidth+1)bad.push(e.id)}return bad}),[],'Fits at '+width);
   }
   await p.setViewportSize({width:340,height:700});await p.goto(url);await p.waitForTimeout(400);      // not connected yet: the gear still leads to the connection
   await p.click('#btnSettings');await p.click('#btnConn');assert.equal(await sheet(),false);assert.equal(await p.isVisible('#manualForm'),true);assert.equal(await p.isVisible('#connectHelp'),true,'Help where people get stuck');
   for(const width of [220,260,340,900]){await p.setViewportSize({width,height:700});assert.equal(await p.evaluate(()=>{const c=document.getElementById('connectCard').getBoundingClientRect(),h=document.getElementById('connectHelp').getBoundingClientRect();return h.width>50&&[...document.querySelectorAll('#connectCard *')].every(e=>{const r=e.getBoundingClientRect();return !r.width||r.left>=c.left&&r.right<=c.right+.5})}),true,'The connection and its help fit at '+width)}
   await x.end();
  }
  ,async()=>{                                             // links: in OBS they go to the person's browser, everywhere else they are normal links
   for(const obs of [true,false]){
    const p=await (await browser.newContext({viewport:{width:340,height:700},...(obs?{userAgent:'Mozilla/5.0 Chrome/150.0.0.0 OBS/33.0.3 Safari/537.36'}:{})})).newPage();
    await p.route(/^https:/,down);await p.goto(url+'?preview');
    const clicks=await p.evaluate(()=>{const seen=[];document.addEventListener('click',e=>{seen.push([e.ctrlKey,e.defaultPrevented]);e.preventDefault()});
     const links=[...document.querySelectorAll('a[target=_blank]')];for(const a of links){a.href='https://example.com/';(a.firstElementChild||a).click()}return [links.length,seen]});
    assert.deepEqual(clicks,[5,Array(5).fill(obs?[[true,false],[false,true]]:[[false,false]]).flat()],obs?'One Ctrl + click for every link in OBS':'Normal links in a browser');
    await p.context().close();
   }
  }
 ];
 try{await Promise.all(checks.map(c=>c()));console.log('PASS settings, help and the bar: versions from GitHub, the website as backup, strange answers, never while live, links leave OBS, fits.')}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
