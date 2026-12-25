/* Obimo dock controller. The markup lives in the HTML; this file only fills and wires it.
   Keep OBS source selection outside appearance history. */
(()=> {
 const sample=location.search.includes('preview');
 const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
 const create=(cls,html='',tag='div')=>{const el=document.createElement(tag);el.className=cls;el.innerHTML=html;return el};
 const icon=(name,size=16)=>`<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${studioIcons[name]}</svg>`;
 /* Gliding is done here, because OBS turns off its own when Windows animations are off. The switch is on the Mouse page. */
 const glides=new Map(),stopGlide=el=>glides.delete(el);
 function glide(el,axis,to){
   const max=axis==='scrollLeft'?el.scrollWidth-el.clientWidth:el.scrollHeight-(el===document.documentElement?innerHeight:el.clientHeight);
   to=clamp(to,0,Math.max(0,max));
   if(!document.documentElement.classList.contains('smooth')){el[axis]=to;return}
   const running=glides.get(el);if(running){running.to=to;return}
   const g={to,at:el[axis],last:performance.now()};glides.set(el,g);
   requestAnimationFrame(function step(now){
     if(glides.get(el)!==g)return;
     if(Math.abs(el[axis]-g.at)>3)return void glides.delete(el);      // someone took the scrollbar
     g.at+=(g.to-g.at)*(1-Math.exp(-clamp(now-g.last,1,50)/65));g.last=now;
     if(Math.abs(g.to-g.at)<1){el[axis]=g.to;glides.delete(el);return}
     el[axis]=g.at;requestAnimationFrame(step);
   });
 }
 {
   const paint=()=>{document.documentElement.classList.toggle('smooth',on);$('smoothScroll').classList.toggle('on',on);$('smoothScroll').setAttribute('aria-checked',String(on))};
   let on=load('smoothScroll',true);paint();
   $('smoothScroll').onclick=()=>{on=!on;save('smoothScroll',on);paint()};
 }
 for(const b of $('stTabs').children){b.title=b.textContent;b.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 20 20" aria-hidden="true">'+studioPages[b.dataset.t]+'</svg>')}
 for(const el of all('[data-icon]'))el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon,el.closest('.utilities,.inputStrip,.st-bar,.editor')?14:16));
 const stage=$('stStage'),body=$('stBody'),card=$('srcCard'),tabs=$('stTabs'),inputStrip=$('inputStrip');
 const monitor=$('displayRow'),sourceHint=$('sourceHint'),picker=$('displayPick');
 $('closeSources').onclick=()=>card.hidden=true;
 let devices=[],target='',request=0;
 const point=item=>item.itemName.match(/(\d+)\s*x\s*(\d+)\s*@\s*(-?\d+),\s*(-?\d+)/i);
 function mapMonitor(item){
   const m=item&&point(item);
   if(m) ST.mon={x:+m[3],y:+m[4],w:+m[1],h:+m[2]};
 }
 async function displays(){
  const rev=++request,obs=S.obs,inputName=S.screen;
  monitor.hidden=true;
  $('scrSel').closest('.src').hidden=stReady;sourceHint.hidden=stReady;
  sourceHint.textContent='Choose an existing OBS Display Capture, Window Capture or Game Capture source.';
  if(!obs||!inputName||S.screens.find(i=>i.inputName===inputName)?.inputKind!=='monitor_capture')return;
  try{
    const [list,current]=await Promise.all([obs.call('GetInputPropertiesListPropertyItems',{inputName,propertyName:'monitor_id'}),obs.call('GetInputSettings',{inputName})]);
    if(rev!==request||obs!==S.obs||inputName!==S.screen)return;
    devices=list.propertyItems.filter(i=>i.itemEnabled!==false);
    if(!devices.length)return;
    target=inputName;
    picker.replaceChildren(...devices.map((d,i)=>new Option((i+1)+' · '+d.itemName.split(' @')[0],i)));
    const selected=devices.findIndex(d=>d.itemValue===current.inputSettings.monitor_id);
    if(selected<0){const option=new Option('Current display','');picker.prepend(option);picker.value=''}
    else {picker.value=String(selected);mapMonitor(devices[selected])}
    sourceHint.textContent='Changing the display updates every scene using “'+inputName+'”. Choose Open windows or Full displays below for a separate capture.';
    monitor.hidden=stReady;
  }catch{sourceHint.textContent='Choose the monitor in OBS → Display Capture → Properties.'}
 }
 window.refreshDisplays=async()=>{await displays();await window.readCaptureLabel?.();paintInputs();syncRecording()};
 picker.onchange=async()=>{
   const item=devices[+picker.value],obs=S.obs,inputName=target;
   if(!item||!obs||picker.value===''||inputName!==S.screen)return;
   picker.disabled=true;
   try{
    await obs.call('SetInputSettings',{inputName,inputSettings:{monitor_id:item.itemValue},overlay:true});
    const read=await obs.call('GetInputSettings',{inputName});
    if(read.inputSettings.monitor_id!==item.itemValue)throw Error('OBS did not switch display.');
    mapMonitor(item);await window.readCaptureLabel?.();await stPush();stStageShot(650);toast('Display updated');
   }catch(e){toast(e.message,true);await displays()}finally{picker.disabled=false;paintInputs()}
 };
 function toggleSources(){
   card.dataset.mode='all';
   if(sample){
     card.hidden=!card.hidden;
     $('srcTitle').textContent='Sources · offline preview';
     $('srcMsg').textContent='In the OBS dock, choose your camera, screen source and display here. This sample stays offline.';
     card.querySelector('.col').hidden=true;return;
   }
   if(!S.connected){$('connectCard').hidden=false;return}
   showSources(card.hidden);
   if(!card.hidden)loadSources().catch(e=>toast(e.message,true));
 }
 $('sourceToggle').onclick=toggleSources;
 $('offlineNote').hidden=!sample;
 $('refreshPreview').hidden=sample;
 $('refreshPreview').onclick=()=>stStageShot(0,false);
 const openPicker=installSourcePicker({icon,create,sample});
 const camInput=$('currentCam'),screenInput=$('currentScreen');
 function paintInputs(){
   const display=!monitor.hidden&&picker.value!==''&&target===S.screen?picker.selectedOptions[0]?.textContent:'';
   const names=sample?['Sample camera','Sample screen']:[S.cam||'Choose camera',(S.captureLabel?.source===S.screen&&S.captureLabel.text)||display||S.screen||'Choose screen'];
   [camInput,screenInput].forEach((button,i)=>{
     const short=names[i].replace(/^(Display \d+) · .*/,'$1');   // the full name stays in the tooltip and the list
     if(button.lastElementChild.textContent!==short)button.lastElementChild.textContent=short;
     button.title=(i?'Screen':'Camera')+' · '+names[i];
     button.setAttribute('aria-label',button.title);
   });
 }
 // The camera and the screen each open their own list.
 camInput.onclick=()=>{
   const close=!card.hidden&&card.dataset.mode==='camera';
   if(!sample&&!S.connected){$('connectCard').hidden=false;return}
   card.dataset.mode=stReady||sample?'camera':'all';
   card.querySelector('.col').hidden=false;
   showSources(!close);
   if(close)return;
   card.scrollIntoView({block:'nearest'});
   if(!sample)loadSources().catch(e=>toast(e.message,true));
 };
 $('scrSel').addEventListener('change',paintInputs);
 screenInput.onclick=()=>{card.dataset.mode=stReady||sample?'screen':'all';openPicker(S.screens.find(i=>i.inputName===S.screen)?.inputKind==='monitor_capture'?'displays':'windows')};
 let shownLayout='bubble';
 function showCamera(on){
   if(on===(stKind(ST.layout)!=='screen'))return;
   if(on)switchLayout(shownLayout);else{shownLayout=ST.layout;switchLayout(stKindLayout('screen'))}
   stRender();stPush();track();
 }
 installCameraPicker({create,icon,sample,showCamera,changed:()=>{paintInputs();refreshCrop()}});
 const faces=installFaces();
 const current=$('current');
 for(const [ratio,value] of [['3:4',.75],['2:3',2/3]]){ST_RAT[ratio]=value;ST_RATIOS.push([ratio,ratio])}
 ST_RAT['3:2']=3/2;
 if(!ST_RATIOS.some(([key])=>key==='3:2'))ST_RATIOS.splice(2,0,['3:2','3:2']);
 const ranges=['balance','weave','spacing','inset'];
 for(const k of ranges)$(k).oninput=()=>{ST[k]=+$(k).value;stRender();stQueue()};
 $('front').onclick=e=>{if(e.target.dataset.v){ST.front=e.target.dataset.v;stRender();stPush()}};
 const recipes=[[85,160,65],[120,95,140],[80,250,110],[140,30,85]],shadows=$('stShadow');
 const shadowNow=()=>{
   if(ST.shadow==='none')return 'none';
   const i=ST.shadow==='deep'?recipes.findIndex(([k,s,d])=>ST.shadowK===k&&ST.shadowS===s&&ST.shadowD===d):-1;
   return i<0?ST.shadow:String(i);
 };
 shadows.onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   // A ready-made shadow replaces another one. Values you set by hand stay when you change the type.
   const own=recipes[b.dataset.recipe]||(shadowNow()!=='none'&&recipes[shadowNow()]&&[100,100,100]);
   ST.shadow=b.dataset.v||'deep';
   if(own)[ST.shadowK,ST.shadowS,ST.shadowD]=own;
   stRender();stPush();
 };

 for(const k of ['x','y'])$('offset'+k).oninput=e=>{
   const who=ST.adjWho;stLoosen(who);const frame=stGeom(ST,160,90)[who],w=k==='x'?160:90,span=k==='x'?frame.q:frame.h;
   ST.adj[who][k]+=((w-span)*+e.target.value/100-frame[k])*100/w;stRender();stQueue();
 };
 const search=$('bgSearch');
 const filter=()=>{
   const needle=search.value.trim().toLowerCase();
   let n=0;
   for(const item of $('stBgTiles').querySelectorAll('button')){
     const fits=needle?item.title.toLowerCase().includes(needle):ST_ALL.bg||ST.bg.type==='color'||n<ST_FEW.bg||item.classList.contains('on');
     item.hidden=!fits;n++;
   }
   let group;
   for(const el of $('stBgTiles').children){
     if(el.matches('.sub-h')){group=needle||ST_ALL.bg?el:null;el.hidden=true}
     else if(group&&!el.hidden)group.hidden=false;
   }
 };
 search.oninput=filter;
 // Long lists start short, so the next page is never far away.
 function paintAll(){
   const count={styles:ST_STYLES.length,bg:$('stBgTiles').querySelectorAll('button').length};
   for(const b of all('.showAll')){
     const k=b.dataset.all;
     b.hidden=count[k]<=ST_FEW[k]||(k==='bg'&&(!!search.value.trim()||['color','ambient'].includes(ST.bg.type)));
     b.textContent=ST_ALL[k]?'Show fewer':'Show all '+count[k];b.setAttribute('aria-expanded',String(!!ST_ALL[k]));
   }
 }
 body.addEventListener('click',e=>{
   const b=e.target.closest('.showAll');if(!b)return;
   const k=b.dataset.all;ST_ALL[k]=!ST_ALL[k];stRender();
   if(!ST_ALL[k])b.scrollIntoView({block:'nearest'});
 });
 search.addEventListener('input',paintAll);
 $('stBgType').addEventListener('click',()=>{search.value='';filter()});
 const lens=$('framing'),finder=$('finder'),map=$('cropMap'),box=map.querySelector('span'),photo=map.querySelector('img'),help=$('cropHelp');
 if(sample)photo.outerHTML='<svg viewBox="0 0 160 90"><use href="#ec-person"/></svg>';
 // The crop control uses a 6% lens step per mouse notch.
 // Scrolling past a picture must not zoom it: click the picture first, then scroll.
 let armed=null;
 for(const el of [map,stage]){
   el.addEventListener('pointerdown',()=>armed=el);
   el.addEventListener('pointerleave',e=>{if(!e.buttons&&armed===el)armed=null});
 }
 function wheelZoom(e){
   if(!e.deltaY||e.ctrlKey||e.metaKey||armed!==e.currentTarget)return;
   const who=e.currentTarget===map?'cam':e.target.closest('[data-who]')?.dataset.who;
   if(!who||!stGeom(ST,160,90)[who])return;
   e.preventDefault();
   const step=Math.pow(1.06,e.deltaY<0?1:-1);
   if(who==='cam')ST.zoom=Math.max(100,Math.min(250,Math.round(ST.zoom*step)));
   else ST.adj.scr.size=Math.max(20,Math.min(200,Math.round(ST.adj.scr.size*step)));
   ST.adjWho=who;
   stRender();stQueue();track('wheel-'+who);
 }
 map.addEventListener('wheel',wheelZoom,{passive:false});
 stage.addEventListener('wheel',wheelZoom,{passive:false});
 let cropSource='',cropSession=null,shotToken=0,freeX=0,freeY=0,dragCrop;
 // One raw reference still on opening the tool. Keep camera frames out of storage.
 function refreshCrop(){
   if(sample)return;
   const obs=S.obs,source=(ST.tab==='camera'&&lens.open||ST.tab==='color')&&!document.hidden&&stReady&&S.connected&&obs?S.cam:'';
   if(source===cropSource&&obs===cropSession)return;
   cropSource=source;cropSession=obs;photo.removeAttribute('src');faces.use(null);
   const token=++shotToken;
   if(!source)return;
   obs.call('GetSourceScreenshot',{sourceName:source,imageFormat:'jpg',imageWidth:480,imageCompressionQuality:84})
     .then(r=>{if(token===shotToken&&obs===S.obs&&source===S.cam&&r.imageData)photo.src=r.imageData})
     .catch(()=>{}); // Grid and numeric controls also work without a frame.
 }
 window.refreshCameraCrop=refreshCrop;
 lens.ontoggle=refreshCrop;
 photo.addEventListener('load',()=>{if(photo.getAttribute('src'))faces.use(photo)});
 document.addEventListener('visibilitychange',refreshCrop);
 function paintCrop(cam){
   refreshCrop();faces.paint();
   finder.hidden=!cam;
   if(!cam)return;
   // Match obimo.lua's cover crop in the unmirrored 16:9 source.
   const ratio=cam.fit==='stretch'?1:(cam.w/cam.h)/(16/9);
   freeX=1-Math.min(1,ratio)*100/ST.zoom;
   freeY=1-Math.min(1,1/ratio)*100/ST.zoom;
   Object.assign(box.style,{width:100*(1-freeX)+'%',height:100*(1-freeY)+'%',
     left:freeX*(100+ST.panX)/2+'%',top:freeY*(100+ST.panY)/2+'%',borderRadius:cam.circle?'50%':'3px'});
   $('panX').disabled=freeX<.0001;$('panY').disabled=freeY<.0001;
   help.textContent=freeX+freeY<.0001?'Click the picture, then scroll to zoom.':'Drag the picture to move it. Click it, then scroll to zoom.';
   for(const b of finder.querySelectorAll('[data-zoom]'))b.setAttribute('aria-pressed',+b.dataset.zoom===ST.zoom);
 }
 const limit=v=>Math.max(-100,Math.min(100,Math.round(v)));
 function cropAt(e,start){
   const r=map.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
   if(start)dragCrop=e.target===box?[x-freeX*ST.panX/200,y-freeY*ST.panY/200]:[0,0];
   if(freeX>.0001)ST.panX=limit(200*(x-dragCrop[0])/freeX);
   if(freeY>.0001)ST.panY=limit(200*(y-dragCrop[1])/freeY);
   stRender();stQueue();
 }
 map.onpointerdown=e=>{if(e.button===0&&e.isPrimary){map.setPointerCapture(e.pointerId);cropAt(e,true)}};
 map.onpointermove=e=>{if(map.hasPointerCapture(e.pointerId))cropAt(e,false)};
 map.onlostpointercapture=()=>{stPush();track('crop')};
 map.onkeydown=e=>{
   if(e.key==='Home')ST.panX=ST.panY=0;
   else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
     const step=e.shiftKey?10:2;
     if(freeX>.0001)ST.panX=limit(ST.panX+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft')));
     if(freeY>.0001)ST.panY=limit(ST.panY+step*((e.key==='ArrowDown')-(e.key==='ArrowUp')));
   }else return;
   e.preventDefault();e.stopPropagation();stRender();stQueue();track('crop');
 };
 finder.onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.dataset.zoom)ST.zoom=+b.dataset.zoom;else ST.panX=ST.panY=0;
   stRender();stPush();
 };
 $('recallGrade').disabled=!load('grade',null);
 $('saveGrade').onclick=()=>{save('grade',{...ST.cleanV});$('recallGrade').disabled=false;toast('Camera correction saved')};
 $('recallGrade').onclick=()=>{ST.cleanV=load('grade',cleanZero());ST.clean="Custom";stRender();stApplyClean().catch(e=>toast(e.message,true))};
 $('stBgPath').onkeydown=e=>{if(e.key==='Enter')$('stBgUse').click()};
 $('manualForm').onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('input'))$('btnConnect').click()};
 const mediaHint=$('mediaHint');
 for(const id of ['grid','eye'])$(id).onclick=()=>$(id).setAttribute('aria-pressed',String(stage.classList.toggle(id)));
 $('stAdjWho').addEventListener('click',()=>{stage.classList.remove('eye');$('eye').setAttribute('aria-pressed','false')});
 stage.addEventListener('pointerdown',()=>{stage.classList.remove('eye');$('eye').setAttribute('aria-pressed','false')},true);
 const snapshot=()=>JSON.stringify(Object.fromEntries([...new Set(Object.values(ST_RESET).flat())].map(k=>[k,ST[k]])));
 let history=[snapshot()],index=0,lastKey='',lastTime=0;
 const track=(key='')=>{
  const next=snapshot(); if(next===history[index])return;
  const now=performance.now();
  history.length=index+1;
  if(key&&key===lastKey&&now-lastTime<650&&index)history[index]=next;
  else{history.push(next);if(history.length>50)history.shift();index=history.length-1}
  lastKey=key;lastTime=now;syncHistory();stSave();
 };
 window.trackIcon=()=>track();
 const frameEditor=installFrameEditor();
 const erase=$('stResetAll');
 let resetTimer;
 window.confirmStudioReset=()=>{
   if(erase.dataset.ready){clearTimeout(resetTimer);clear();return true}
   function clear(){delete erase.dataset.ready;erase.textContent='Reset everything'}
   erase.dataset.ready='1';erase.textContent='Sure? Presets stay';
   resetTimer=setTimeout(clear,4000);return false;
 };
 const syncHistory=()=>{$('undo').disabled=index<1;$('redo').disabled=index>=history.length-1};
 function apply(s){
  const next=JSON.parse(s);
  next.clean=CLEAN_RENAMED[next.clean]||next.clean;
  const bgChanged=JSON.stringify(next.bg)!==JSON.stringify(ST.bg)||next.ambDim!==ST.ambDim;
  const cleanChanged=next.clean!==ST.clean||JSON.stringify(next.cleanV)!==JSON.stringify(ST.cleanV);
  Object.assign(ST,next);stRender();stSave();stPush();
  if(bgChanged)stApplyBg().catch(e=>toast(e.message,true));
  if(cleanChanged)stApplyClean().catch(e=>toast(e.message,true));
 }
 function travel(delta){
  if(!history[index+delta])return;
  index+=delta;lastKey='';apply(history[index]);syncHistory();
 }
 $('undo').onclick=()=>travel(-1);$('redo').onclick=()=>travel(1);
 syncHistory();
 document.addEventListener('keydown',e=>{
  // Text fields have their own undo. A slider keeps the focus after a drag, so it must not swallow Ctrl+Z.
  if(e.target.matches('input:not([type=range],[type=color]),textarea,[contenteditable]'))return;
  if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();travel(e.shiftKey||e.key.toLowerCase()==='y'?1:-1)}
 });
 for(const type of ['input','change','click','keydown','pointerup','pointercancel'])body.addEventListener(type,e=>{
   if(type==='input'&&e.target.tagName==='SELECT')return;
   if(type==='change'&&e.target.tagName!=='SELECT')return;
   if(type==='keydown'&&!e.key.startsWith('Arrow'))return;
   if(type==='pointerup'&&!stage.contains(e.target))return;
   track(type==='input'?e.target.id:type==='keydown'?'nudge':'');
 });
 const savedKey='presets.'+(sample?'sample':'obs');
 const validSaved=data=>Array.isArray(data)?data.filter(entry=>{
   try{return typeof entry.name==='string'&&typeof entry.state==='string'&&typeof JSON.parse(entry.state).layout==='string'}
   catch{return false}
 }):[];
 // Presets from older versions: a clean-up preset got a new name (5.6), and these two settings are new (6.6).
 const upgraded=look=>{const state={styleOther:null,sizes:{},...JSON.parse(look.state)};state.clean=CLEAN_RENAMED[state.clean]||state.clean;if(state.corners)state.corners=knownCorner(state.corners);return {...look,state:JSON.stringify(state)}};
 let saved=validSaved(load(savedKey,[])).map(upgraded);
 const star=icon('star',15);
 const favorites=$('favorites'),looks=$('savedLooks'),opener=$('toggleLooks');
 const favoriteKey=s=>{
   // Don't change the identity of a look when hidden layout history changes.
   const state=JSON.parse(s);
   delete state.sides;delete state.positions;delete state.vars;delete state.mediaFiles;
   return JSON.stringify(Object.entries(state).sort());
 };
 let savedIds=[];
 // Marks the look you are using right now.
 function syncFavorite(){
   const key=favoriteKey(snapshot());
   for(const b of all('[data-favorite],[data-use]'))b.setAttribute('aria-pressed',String(savedIds[b.dataset.favorite??b.dataset.use]===key));
 }
 function commitLooks(next){
   save(savedKey,next);
   if(JSON.stringify(load(savedKey,null))!==JSON.stringify(next)){
     toast('Could not save the preset. Check browser storage.');return false;
   }
   saved=next;paintSaved();return true;
 }
 function toggleFavorite(i){
   const item=saved[i];
   if(!item)return;
   const next=saved.slice();next[i]={...item,favorite:!item.favorite};
   if(commitLooks(next))toast(item.favorite?'Removed from favorites':'Added to favorites');
 }
 favorites.onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   const item=saved[b.dataset.favorite];if(item)apply(item.state);
 };
 // One Save button. It opens a small panel with the name ready to type over.
 const nameInput=$('lookName'),storeButton=$('store');
 let renaming=-1,picture=0;
 /* A drawing of the look: its background, the screen and the camera in their places. Never a real frame. */
 function lookPicture(state){
   const s={...ST_DEF,...JSON.parse(state)},g=stGeom(s,160,90),id='look'+(++picture),bg=s.bg||{};
   const known=[...ST_LIB.images,...ST_LIB.videos,...ST_LIB.gradients].find(i=>i.file===bg.file),file=known?.thumb||(bg.type!=='video'&&bg.file);
   const back=bg.type==='color'?`<rect width="160" height="90" fill="${esc(bg.color)}"/>`:bg.type==='ambient'||!file?'<rect width="160" height="90" fill="#33333a"/>'
     :`<image href="${esc(fileUrl(file))}" width="160" height="90" preserveAspectRatio="xMidYMid slice"/>`;
   const box=(r,extra)=>`<rect x="${r.x}" y="${r.y}" width="${r.q}" height="${r.h}" rx="${Math.min(Math.max(0,r.r),r.q/2,r.h/2)}" ${extra}/>`;
   const edge=(r,isCam)=>{       // its border, as a line in the border's color
     const st=stStyle(s,isCam),color={solid:st.borderColor,transparent:st.rimColor,snake:st.snake.color,glass:st.glassColor}[st.border];
     return color&&!r.bleed?box(r,`fill="none" stroke="${esc(color)}" stroke-width="3"`):'';
   };
   const scr=g.scr?edge(g.scr,false)+box(g.scr,'fill="#26262c"'):'';
   const c=g.cam,size=c&&Math.max(c.q/160,c.h/90);
   const cam=c?edge(c,true)+`<clipPath id="${id}">${box(c,'')}</clipPath><g clip-path="url(#${id})"><use href="#ec-person" transform="translate(${c.x+c.q/2-80*size} ${c.y+c.h/2-45*size}) scale(${size})"/></g>`:'';
   return `<svg viewBox="0 0 160 90" aria-hidden="true">${back}${g.camTop?scr+cam:cam+scr}</svg>`;
 }
 function freshName(){
   const shape=frameEditor.name(),variant=(ST_VARS[stKind(ST.layout)]||[]).find(([v])=>v===ST.layout)?.[1];
   const base=[current.textContent,shape||variant].filter(Boolean).join(' · ');
   let name=base,n=1;
   while(saved.some(item=>item.name===name))name=base+' '+(++n);
   return name;
 }
 const sameName=()=>saved.findIndex(l=>l.name.toLowerCase()===nameInput.value.trim().toLowerCase());
 function syncStore(){storeButton.textContent=renaming>=0?'Rename':sameName()>=0?'Replace':'Save'}
 nameInput.oninput=syncStore;
 function editLook(i=-1){
   renaming=i;
   $('lookTitle').textContent=i<0?'Save as preset':'Rename preset';
   $('lookPic').innerHTML=lookPicture(i<0?snapshot():saved[i].state);
   nameInput.value=i<0?freshName():saved[i].name;syncStore();
   nameInput.focus({preventScroll:true});nameInput.select();
 }
 function openLooks(open){
   looks.hidden=!open;opener.setAttribute('aria-expanded',String(open));
   if(open)editLook();else renaming=-1;
 }
 opener.onclick=()=>openLooks(looks.hidden);
 $('closeLooks').onclick=()=>{openLooks(false);opener.focus()};
 document.addEventListener('pointerdown',e=>{if(!looks.hidden&&!looks.contains(e.target)&&!opener.contains(e.target))openLooks(false)},true);
 looks.onkeydown=e=>{
   if(e.isComposing)return;
   if(e.key==='Enter'&&e.target===nameInput){e.preventDefault();storeButton.click()}
   if(e.key==='Escape'){e.stopPropagation();if(renaming>=0)editLook();else $('closeLooks').click()}
 };
 storeButton.onclick=()=>{
   const name=nameInput.value.trim();
   if(!name){toast('Enter a name for this preset');return nameInput.focus()}
   const next=saved.slice(),renamed=renaming>=0,same=sameName();
   if(renamed)next[renaming]={...next[renaming],name};
   else if(same>=0)next[same]={...next[same],state:snapshot(),favorite:true};
   else next.push({name,state:snapshot(),favorite:true});
   if(!commitLooks(next))return;
   if(renamed)editLook();else{openLooks(false);if(before)make(false)}
   toast((renamed?'Renamed to ':same>=0?'Replaced ':'Saved ')+name);
 };
 // New preset: every page in turn, then the name. Cancel brings the picture from before back.
 let before='';
 function make(on){
   before=on?snapshot():'';
   $('maker').hidden=!on;$('newPreset').disabled=on;
   stOpenPage('layout');stRender();paintSteps();
 }
 $('newPreset').onclick=()=>make(true);
 $('makerSave').onclick=()=>openLooks(true);
 $('makerCancel').onclick=()=>{const old=before;make(false);if(old!==snapshot()){apply(old);track()}};
 function paintSaved(){
  savedIds=saved.map(look=>favoriteKey(look.state));
  favorites.innerHTML=saved.map(({name,favorite},i)=>favorite?`<button data-favorite="${i}" title="Use ${esc(name)}">${lookPicture(saved[i].state)}<span>${esc(name)}</span></button>`:'').join('');
  $('saved').innerHTML=saved.map(({name,favorite},i)=>`<div><button class="link" data-use="${i}" title="Use ${esc(name)}">${lookPicture(saved[i].state)}<span>${esc(name)}</span></button><button class="link" data-star="${i}" title="Favorites stay on top" aria-label="Favorite ${esc(name)}" aria-pressed="${!!favorite}">${star}</button><button class="link" aria-label="Rename ${esc(name)}" data-rename="${i}">${icon('pencil',14)}</button><button class="link" aria-label="Delete ${esc(name)}" data-drop="${i}">${icon('trash-2',15)}</button></div>`).join('');
  syncFavorite();
 }
 $('saved').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.star!=null)toggleFavorite(+b.dataset.star);
  else if(b.dataset.use!=null){apply(saved[b.dataset.use].state);openLooks(false)}
  else if(b.dataset.rename!=null)editLook(+b.dataset.rename);
  else if(b.dataset.drop!=null){
    if(!b.classList.contains('sure')){
      const original=b.innerHTML;
      b.textContent='Delete?';b.classList.add('sure');
      setTimeout(()=>{b.innerHTML=original;b.classList.remove('sure')},2500);return;
    }
    commitLooks(saved.filter((_,i)=>i!==+b.dataset.drop));
  }
 };

 const keys=['bubble','persp','split','cam','screen','news','fabric','rail','stack'];
 const label=k=>ST_TYPES.find(v=>v[0]===k)[1];
 const hotkeys=installHotkeys({icon,sample,layouts:keys,looks:favorites,track});
 const thumbnail=k=>`<button data-k="${k}" title="${[label(k),hotkeys.text(k)].filter(Boolean).join(' · ')}">${stThumb({...ST_DEF,layout:stKindLayout(k),side:layoutSide(k),pos:ST.pos,camShape:k==='bubble'?{bubble:{s:'circle',r:'1:1'}}:ST.camShape})}<span>${label(k)}</span></button>`;
 /* The layouts are one row: swipe it, drag it with the mouse, or use the arrows at its ends. */
 const row=$('stTypes'),rowBack=$('rowBack'),rowOn=$('rowOn');
 let rowKind='',pull=null;
 const rowEnds=()=>{rowBack.disabled=row.scrollLeft<2;rowOn.disabled=row.scrollLeft>row.scrollWidth-row.clientWidth-2};
 const tileStep=()=>row.children[1].offsetLeft-row.children[0].offsetLeft;
 const slideRow=by=>{const step=tileStep(),n=Math.max(1,Math.floor(row.clientWidth/step));glide(row,'scrollLeft',(Math.round(row.scrollLeft/step)+by*n)*step)};
 rowBack.onclick=()=>slideRow(-1);rowOn.onclick=()=>slideRow(1);
 row.addEventListener('scroll',rowEnds,{passive:true});new ResizeObserver(()=>{showTile(true);rowEnds()}).observe(row);
 function showTile(now){       // the chosen layout, with a piece of its neighbours
   const b=row.querySelector('[data-k='+rowKind+']');if(!b||!row.clientWidth)return;
   const left=b.offsetLeft,to=left-(row.clientWidth-b.offsetWidth)/2;
   if(left>=row.scrollLeft&&left+b.offsetWidth<=row.scrollLeft+row.clientWidth)return;
   now?row.scrollLeft=to:glide(row,'scrollLeft',to);
 }
 row.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&!e.button)pull={x:e.clientX,from:row.scrollLeft,far:false}});
 addEventListener('pointermove',e=>{
   if(!pull)return;
   if(!pull.far&&Math.abs(e.clientX-pull.x)<5)return;
   pull.far=true;row.classList.add('pulled');stopGlide(row);row.scrollLeft=pull.from+pull.x-e.clientX;
 });
 for(const end of ['pointerup','pointercancel'])addEventListener(end,()=>{
   if(pull?.far){const step=tileStep();glide(row,'scrollLeft',Math.round(row.scrollLeft/step)*step);setTimeout(()=>row.classList.remove('pulled'))}
   pull=null;
 });
 row.addEventListener('click',e=>{if(row.classList.contains('pulled'))e.stopImmediatePropagation()},true);   // letting go after a drag picks nothing
 row.addEventListener('dragstart',e=>e.preventDefault());
 const layoutNotice=$('layoutNotice'),previewTools=$('stageHint'),sizes=$('stSize');
 const resetFrame=create('link','Fit frame','button');
 resetFrame.onclick=()=>{ST.adj[ST.adjWho]={...ADJ0};stRender();stPush()};
 const fitCamera=create('link','Show camera','button');
 fitCamera.onclick=()=>{switchLayout('bubble');ST.vars.bubble='bubble';stRender();stPush()};
 const cameraBack=fitCamera.cloneNode(true);cameraBack.onclick=fitCamera.onclick;
 const refreshRecording=installCameraFiles({create,recordPanel:$('cameraRecording'),sample,strip:inputStrip});
 let recordInput,recordConnection;
 function syncRecording(){
   if(sample)return;
   if(recordInput===S.cam&&recordConnection===S.obs)return;
   recordInput=S.cam;recordConnection=S.obs;
   refreshRecording();
 }
 function paintLink(){
   $('filterName').textContent=ST.look==='Off'?'':ST.look;
   const b=ST.bg;
   const more=$('bgMore'),video=b.type==='video';
   more.hidden=!['image','video','gradient'].includes(b.type);
   more.href=video?'https://gradient.aiwithmomo.com/studio/':'https://gradient.aiwithmomo.com/presets/#canvas';
   more.firstElementChild.textContent=video?'Make your own video background':'Find more backgrounds';
 }
 window.paintStudio=()=>{
   paintInputs();syncFavorite();window.refreshCaptureState?.();
   const kind=stKind(ST.layout),active=ST.layout,g=stGeom(ST,160,90),who=ST.adjWho,r=g[who];

   paintCrop(g.cam);
   current.textContent=label(kind);
   $('stVarLabel').textContent=kind==='bubble'?'Screen':'Variant';
   $('stScale').closest('.ctl').hidden=!['screen','bubble','split'].includes(active);
   syncRecording();
   sizes.hidden=active==='news-full'||who!==(kind==='screen'?'scr':'cam');
   $('stPos').setAttribute('aria-label',who==='cam'?'Camera position':'Screen position');
   $('stAdjCenter').title='Center the selected layer';
   $('stAdjSize').setAttribute('aria-label',who==='cam'?'Camera size':'Screen size');
   $('stAdjTilt').setAttribute('aria-label',who==='cam'?'Camera angle':'Screen angle');
   layoutNotice.hidden=kind!=='screen'&&kind!=='cam';
   layoutNotice.textContent=kind==='screen'?'Camera hidden in Screen only. ':'Screen hidden in Camera only. ';
   if(kind==='screen')layoutNotice.append(fitCamera);
   $('cameraNotice').hidden=!!g.cam;
   if(!g.cam&&!cameraBack.isConnected){$('cameraNotice').textContent='Camera is hidden in this layout. ';$('cameraNotice').append(cameraBack)}
   frameEditor.sync();paintLink();paintAll();window.paintCameras?.();
   for(const b of shadows.children)b.classList.toggle('on',(b.dataset.v||b.dataset.recipe)===shadowNow());
   {
     const hash=JSON.stringify([ST.side,ST.sides,kind,ST.vars,ST.pos,ST.camShape,keys.map(hotkeys.text)]);
     if(hash!==$('stTypes').dataset.hash){
       $('stTypes').dataset.hash=hash;
       $('stTypes').innerHTML=keys.map(thumbnail).join('');
     }
     if(kind!==rowKind){const first=!rowKind;rowKind=kind;showTile(first)}
     for(const b of all('.st-lay [data-k]')){
       b.classList.toggle('on',b.dataset.k===kind);b.setAttribute('aria-pressed',String(b.dataset.k===kind));
     }
   }
   if(r){
     // Exactly one place is lit, the one the frame stands in. Places a frame has no room to reach are off.
     const pin=stPin(ST,who),gap=r.bleed?0:ST.inset/12,room=[160-r.q,90-r.h],at=[r.x,r.y];
     for(const b of $('stPos').children){
       const spot=ANCHORS[b.dataset.i];
       b.disabled=spot.some((f,i)=>room[i]<.5&&f!==.5);
       const on=!b.disabled&&spot.every((f,i)=>room[i]<.5||(pin?pin[i]===f:Math.abs(at[i]-stPut(f,room[i],gap))<.1));
       b.classList.toggle('on',on);
       b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',b.title);
     }
   }
   if(r){
     for(const k of ['x','y']){
       const room=k==='x'?160-r.q:90-r.h;
       const pct=room<.01?50:100*r[k]/room;
       stVal('offset'+k,pct,Math.round(pct)+'%');$('offset'+k).disabled=room<.01;
     }
     const natural=stGeom({...ST,adj:{...ST.adj,[who]:{...ST.adj[who],size:100}}},160,90)[who];
     $('stAdjSize').max=Math.min(200,Math.floor(100*Math.min(160/natural.q,90/natural.h)+.0001));paintRange($('stAdjSize'));
     const fixed=r.circle||r.sq||r.own||(who==='cam'&&stCS(kind).s==='square'&&ST_SHAPED.includes(kind));
     $('stAdjRad').closest('.ctl').hidden=fixed||r.bleed;
     $('frameHint').textContent=r.own?'Your camera is Rounded and has its own curve. Change it under Shape, on the Layout page.':fixed?'This shape sets its own corners. Choose a rectangular camera shape to edit its radius.':r.bleed?'Full frames reach the canvas edges. Choose Framed or reduce size to see corners.':'A frame radius of 0 follows the shared corners.';
     const desc=(key,o)=>key+' '+(o.circle?'circle':o.bleed?'full':Number((o.r*12).toFixed(1))+' px');
     $('stCornerInfo').textContent=[g.scr&&desc('Screen',g.scr),g.cam&&desc('Camera',g.cam)].filter(Boolean).join('  ·  ');
     $('stRadiusRow').hidden=['square','squircle'].includes(ST.corners);
       $('shadowHint').textContent=ST.border==='none'?'Shadow sits behind framed layers.':'A '+ST.border+' border is also on. Choose None under Border to see the shadow alone.';
     const stale=ST.adj[who].size>+$('stAdjSize').max;
     previewTools.hidden=!(stale||r.bleed);
     previewTools.textContent=stale?'This frame is enlarged. ':'Full frame · reduce its size to move it.';
     if(stale)previewTools.append(resetFrame);
   }
  for(const k of ranges){
    $(k+'Row').hidden=!({inset:kind==='bubble'||!!stPin(ST,who),spacing:['rail','stack'].includes(kind)||active==='split',balance:['stack','rail','fabric'].includes(kind),weave:kind==='fabric'}[k]);
    const value=ST[k];
    stVal(k,value,k==='spacing'?value/10+'%':k==='inset'?value+' px':value+'%');
  }
  $('frontRow').hidden=kind!=='fabric';stSeg('front',ST.front);

   {
     const file=ST.bg.file||'';
     mediaHint.textContent=['image','video'].includes(ST.bg.type)?(ST.bg.type==='video'?'Muted loop · ':'')+file.split('/').pop():'';
     search.hidden=!['image','video','gradient'].includes(ST.bg.type);filter();
   }
   for(const b of all('.switch'))b.setAttribute('aria-checked',String(b.classList.contains('on')));
   const mark=(b,name,value)=>{if(b.getAttribute(name)!==value)b.setAttribute(name,value)};
   for(const b of all('.stile,.st-styles button,.st-thumbs button,.seg button[data-v]'))mark(b,'aria-pressed',String(b.classList.contains('on')));
   $('styleBorderT').hidden=ST.border==='none';$('styleShadowT').hidden=ST.shadow==='none';
   markPage();
 };
 for(const b of all('.switch')){b.setAttribute('role','switch');if(!b.hasAttribute('aria-label'))b.setAttribute('aria-label',b.closest('.line')?.querySelector('.label')?.textContent||b.title)}
 for(const field of all('input,select:not(#isoEncoder):not(#isoTrack)'))field.setAttribute('aria-label',field.closest('.ctl,.line,.src,.field')?.querySelector('.label')?.textContent||field.getAttribute('aria-label')||field.placeholder||field.id);
 for(const val of all('.ctl .val')){
  const input=val.parentElement.querySelector('input[type=range]');if(!input)continue;
  val.title='Click to type a value';val.tabIndex=0;val.setAttribute('role','button');
  val.onclick=()=>{
    if(val.hidden)return;
    const edit=document.createElement('input');edit.type='number';edit.className='val number';
    for(const key of ['min','max','step','value'])edit[key]=input[key];
    const px=['inset','stRadius','stAdjRad','camCurve'].includes(input.id);
    const rim=input.id==='stBorderW'&&ST.border==='transparent';
    if(px||rim||input.id==='spacing'){
      const unit=n=>rim?rimPx(n):px?n:n/10;
      edit.min=unit(+input.min);edit.max=unit(+input.max);edit.step='any';edit.value=Number(unit(+input.value).toFixed(2));
    }
    edit.setAttribute('aria-label',input.getAttribute('aria-label'));val.hidden=true;val.after(edit);
    let cancel=false;
    edit.onblur=()=>{if(!cancel&&edit.value!==''){let value=+edit.value;
      if(input.id==='spacing')value*=10;
      if(rim){const w=value;value=w<=1?35*w:w<=5?35+(w-1)*65/4:100+(w-5)*100/8}
      input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}))}edit.remove();val.hidden=false};
    edit.onkeydown=e=>{if(e.key==='Escape'){cancel=true;edit.blur()}if(e.key==='Enter')edit.blur()};
    edit.select();
  };
  val.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();val.click()}};
 }
 $('toast').setAttribute('role','status');$('toast').onclick=()=>$('toast').classList.remove('on');
 $('statusPill').setAttribute('role','status');
 if(sample){$('statusPill').title='Illustrated sample • no OBS connection'}
 paintSaved();

 /* One page at a time. The icons open them, and so does the button, or one more scroll, at the end of a page. */
 const root=document.documentElement,panes=all('.st-pane'),desk=q('.desk'),topBar=q('.canvasTop'),pad=$('layerPad'),nextPage=$('nextPage'),wide=matchMedia('(min-width:680px)');
 const homes=[['borderOptions','styleBorder'],['stShadowMore','styleShadow']].map(([id,guest])=>[$(id),$(id).parentElement,$(guest)]);
 let edge=0;
 nextPage.insertAdjacentHTML('beforeend',icon('chevron-down',14));
 const nameOf=t=>tabs.querySelector('[data-t='+t+'] span').textContent;
 function markPage(){
   if(desk.dataset.page===ST.tab)return;
   desk.dataset.page=ST.tab;
   for(const b of tabs.children){const on=b.dataset.t===ST.tab;b.classList.toggle('on',on);b.setAttribute('aria-current',String(on))}
   for(const p of panes)p.hidden=p.dataset.t!==ST.tab;
   if(['border','shadow','style'].includes(ST.tab))panes.find(p=>!p.hidden).firstElementChild.after($('stStyleOnRow'));
   homes.forEach(([el,home,guest])=>{const to=ST.tab==='style'?guest:home;if(el.parentElement!==to)to.append(el)});
   paintSteps();
 }
 function paintSteps(){
   const at=ST_PAGES.indexOf(ST.tab),next=ST_PAGES[at+1];
   $('makerStep').textContent=(at+1)+' of '+ST_PAGES.length;
   nextPage.hidden=!next&&!before;nextPage.firstElementChild.textContent=next?'Next: '+nameOf(next):'Name and save';
 }
 // In a narrow dock the picture stays on top while a page moves under it. A wide dock keeps it on the left.
 function measure(){
   const home=wide.matches?q('.canvas'):q('.controls');
   if(pad.parentElement!==home)wide.matches?home.append(pad):home.prepend(pad);
   const stays=!wide.matches&&innerHeight>=430;
   root.classList.toggle('stays',stays);
   edge=stays?topBar.offsetHeight+stage.offsetHeight+10:6;
   const start=Math.max(edge,desk.getBoundingClientRect().top+scrollY),room=Math.max(innerHeight-start-8-$('noteHead').offsetHeight,innerHeight*.45),each=room/tabs.children.length;
   root.style.setProperty('--bar',topBar.offsetHeight+'px');root.style.setProperty('--edge',edge+'px');root.style.setProperty('--rail',Math.floor(room)+'px');
   tabs.classList.toggle('tiny',innerWidth<330||each<35);
 }
 window.showPage=t=>{
   markPage();refreshCrop();
   const start=Math.max(0,desk.getBoundingClientRect().top+scrollY-edge);
   stopGlide(root);
   scrollTo({top:t==='layout'&&start<innerHeight*.4?Math.min(scrollY,start):start,behavior:'instant'});   // Layout keeps the header, if there is room for it
 };
 const turn=by=>{const t=ST_PAGES[ST_PAGES.indexOf(ST.tab)+by];if(t){root.classList.toggle('back',by<0);stOpenPage(t);stRender()}return !!t};
 nextPage.onclick=()=>turn(1)||openLooks(true);     // after the last page only New preset has this button
 tabs.addEventListener('click',e=>{const t=e.target.closest('[data-t]')?.dataset.t;if(t)root.classList.toggle('back',ST_PAGES.indexOf(t)<ST_PAGES.indexOf(ST.tab))},true);
 // Reaching the end of a page only stops there. A new scroll from the end opens the next one, a new scroll from the top the one before.
 let lastWheel=0,from=0,pulled=0;
 addEventListener('wheel',e=>{
   const fresh=e.timeStamp-lastWheel>180;lastWheel=e.timeStamp;
   if(fresh){from=scrollY+innerHeight>=root.scrollHeight-2&&e.deltaY>0?1:scrollY<1&&e.deltaY<0?-1:0;pulled=0}
   if(!from||e.defaultPrevented||e.ctrlKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)||!desk.contains(e.target)&&!stage.contains(e.target))return;
   pulled+=e.deltaY*from*(e.deltaMode===1?33:1);
   if(pulled>=60){turn(from);from=0}
 },{passive:true});
 // One notch of a mouse wheel is a jump of about 100 px. It glides there instead. A touchpad is smooth by itself.
 const scrolls=(el,by)=>{for(;el&&el!==document.body&&el!==root;el=el.parentElement)if(el.scrollHeight>el.clientHeight+1&&/auto|scroll/.test(getComputedStyle(el).overflowY)&&(by>0?el.scrollTop+el.clientHeight<el.scrollHeight-1:el.scrollTop>0))return true};
 addEventListener('wheel',e=>{
   const by=e.deltaY*(e.deltaMode===1?33:1);
   if(!root.classList.contains('smooth')||e.defaultPrevented||!e.cancelable||e.ctrlKey||e.shiftKey||Math.abs(by)<50||Math.abs(e.deltaX)>Math.abs(e.deltaY)||scrolls(e.target,by))return;
   e.preventDefault();glide(root,'scrollTop',(glides.get(root)?.to??root.scrollTop)+by);
 },{passive:false});
 const watcher=new ResizeObserver(measure);for(const el of [topBar,stage,$('main')])watcher.observe(el);
 addEventListener('resize',measure);
 window.history.scrollRestoration='manual';measure();
 stRender();
})();
