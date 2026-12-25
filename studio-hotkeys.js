/* Hotkeys. OBS hears the keys, also while another app is in front, and remembers them (obimo.lua).
   This file says what each key does, and lets people choose the keys. */
const HOTKEYS=[   // [group, [id, name, starter key with Ctrl + Alt]]. obimo.lua has the same ids.
 ['Layouts',[['bubble','Bubble','1'],['persp','Perspective','2'],['split','Split','3'],['cam','Camera only','4'],['screen','Screen only','5'],
   ['news','Presenter','6'],['fabric','Fabric','7'],['rail','Sidebar','8'],['stack','Stack','9'],['next','Next layout','N'],['back','Previous layout']]],
 ['Tap to switch, hold to peek',[['me','Only me','M'],['hide','Hide my webcam','H'],['zoom','Zoom to the mouse','Z']]],
 ['Webcam and background',[['corner','Webcam to the next corner','C'],['size','Webcam size','S'],['bg','Next background','B']]],
 ['Presets',[1,2,3,4,5,6].map(n=>['look'+n,'Preset '+n])],
];
const HOTKEY_NAMES=Object.fromEntries(HOTKEYS.flatMap(([,list])=>list));

/* Windows key codes and the names OBS has for them. */
const OBS_KEYS={32:'SPACE',33:'PAGEUP',34:'PAGEDOWN',35:'END',36:'HOME',37:'LEFT',38:'UP',39:'RIGHT',40:'DOWN',45:'INSERT',46:'DELETE',
 106:'NUMASTERISK',107:'NUMPLUS',109:'NUMMINUS',110:'NUMPERIOD',111:'NUMSLASH',187:'PLUS',188:'COMMA',189:'MINUS',190:'PERIOD',191:'SLASH',222:'APOSTROPHE'};
for(let i=0;i<10;i++){OBS_KEYS[48+i]=String(i);OBS_KEYS[96+i]='NUM'+i}
for(let i=0;i<26;i++)OBS_KEYS[65+i]=String.fromCharCode(65+i);
for(let i=1;i<=24;i++)OBS_KEYS[111+i]='F'+i;
const KEY_SIGNS={LEFT:'←',UP:'↑',RIGHT:'→',DOWN:'↓',PAGEUP:'Page up',PAGEDOWN:'Page down',PLUS:'+',COMMA:',',MINUS:'-',PERIOD:'.',SLASH:'/',APOSTROPHE:"'",
 NUMASTERISK:'Num *',NUMPLUS:'Num +',NUMMINUS:'Num -',NUMPERIOD:'Num .',NUMSLASH:'Num /'};
const keySign=key=>{const k=key.replace('OBS_KEY_','');return KEY_SIGNS[k]||k.replace(/^NUM(\d)$/,'Num $1').replace(/^[A-Z]{3,}$/,w=>w[0]+w.slice(1).toLowerCase())};
const comboText=c=>[c.control&&'Ctrl',c.alt&&'Alt',c.shift&&'Shift',c.command&&'Win',c.key&&keySign(c.key)].filter(Boolean).join(' + ');

function installHotkeys({icon,sample,layouts,looks,track}){
 const sheet=$('hotkeys'),opener=$('hotkeysToggle'),list=$('hotkeyList'),hint=$('hotkeyHint');
 let bound={};      // id -> the key combinations OBS has for it

 // ---- what the keys do. Where the panel has a button for it, a key is a click on that button.
 const layout=kind=>$('stTypes').querySelector(`[data-k=${kind}]`).click();
 const step=by=>layout(layouts[(layouts.indexOf(stKind(ST.layout))+by+layouts.length)%layouts.length]);
 const HOLD=400;    // ms. Longer than this is a peek: letting go brings the old picture back.
 const held=since=>performance.now()-since>=HOLD;
 let peek=null;     // {id, at, layout, back}: what a tap or hold changed, and how to undo it
 const placing=()=>JSON.stringify(Object.fromEntries(ST_RESET.layout.map(k=>[k,ST[k]])));
 function show(id,kind){
   const away=peek?.layout===ST.layout;     // still in the picture the last key made
   if(stKind(ST.layout)===kind)return away?back():layout('bubble');
   const before=away?peek.back:placing();
   switchLayout(stKindLayout(kind));stRender();stPush();track();
   peek={id,at:performance.now(),layout:ST.layout,back:before};
 }
 function back(){
   Object.assign(ST,JSON.parse(peek.back));peek=null;
   stRender();stPush();track();
 }
 let zoomed={at:0,before:'off',down:false};     // down: the key that switched it on is still held
 function zoom(){
   if(!ST.cursorOn||S.screens?.some(i=>i.inputName===S.screen&&i.inputKind==='window_capture'))return 'Zoom needs a full display with the mouse showing';
   const on=ST.follow!=='always',next=on?'always':zoomed.before;
   if(on)zoomed={at:performance.now(),before:ST.follow,down:true};
   $('stFollow').querySelector(`[data-v=${next}]`).click();
 }
 function letGo(id){
   if(id==='zoom'){if(zoomed.down&&held(zoomed.at)&&ST.follow==='always')zoom();zoomed.down=false}
   else if(peek?.id===id&&peek.layout===ST.layout&&held(peek.at))back();
 }
 function corner(){
   if(stKind(ST.layout)==='screen')return 'The webcam is hidden';
   ST.adjWho='cam';stRender();
   const round=[0,2,8,6].map(i=>$('stPos').children[i]),at=round.findIndex(b=>b.classList.contains('on'));
   const next=[1,2,3,4].map(n=>round[(at+n)%4]).find(b=>!b.disabled);
   if(!next)return 'No room to move the webcam';
   next.click();
 }
 function size(){
   if(ST.layout==='news-full')return 'This layout has one size';
   const sizes=[...$('stSize').children];
   sizes[(sizes.findIndex(b=>b.classList.contains('on'))+1)%3].click();
 }
 function background(){
   const tiles=[...$('stBgTiles').querySelectorAll('button')];
   if(tiles.length<2)return 'Choose a picture, video or color first';
   tiles[(tiles.findIndex(b=>b.classList.contains('on'))+1)%tiles.length].click();
 }
 function look(n){
   const button=looks.children[n-1];
   if(!button)return 'No preset '+n+' yet';
   button.click();
 }
 const nameOf=id=>HOTKEY_NAMES[id]+(id.startsWith('look')&&looks.children[id.slice(4)-1]?' · '+looks.children[id.slice(4)-1].textContent:'');
 const actions={next:()=>step(1),back:()=>step(-1),me:()=>show('me','cam'),hide:()=>show('hide','screen'),zoom,corner,size,bg:background};
 // An action answers with a sentence when it could not do anything.
 function press(id,down){
   if(!down)return letGo(id);
   const problem=layouts.includes(id)?layout(id):id.startsWith('look')?look(+id.slice(4)):actions[id]?.();
   toast(problem||nameOf(['next','back'].includes(id)?stKind(ST.layout):id));
 }

 // ---- talking to obimo.lua through settings: its messages come on the background color, ours go to the screen's filter. It wipes both.
 let heard='',quiet=0,waiting;
 window.hotkeyEvent=d=>{
   if(d.inputName!==ST_BG.color)return;
   const {hk_out,hk_keys}=d.inputSettings||{};
   if(hk_keys){clearTimeout(waiting);bound=JSON.parse(hk_keys);paint()}
   if(!hk_out||hk_out===heard)return;
   heard=hk_out;
   if(!stReady||catching||performance.now()<quiet)return;
   for(const one of hk_out.split(' ').slice(1)){const [id,down]=one.split(':');press(id,down==='1')}
 };
 // Changes some keys, or only asks for all of them. OBS answers with the full list.
 async function tell(set={}){
   bound={...bound,...set};paint();
   if(sample)return;
   clearTimeout(waiting);
   if(!S.connected||!stReady)return say('Connect Obimo to OBS first.');
   waiting=setTimeout(()=>say('No answer from OBS. Close OBS and open it again.'),2500);
   try{await S.obs.call('SetSourceFilterSettings',{sourceName:ST_SCR,filterName:ST_FILTER,filterSettings:{hk_in:JSON.stringify(set)},overlay:true})}
   catch(e){clearTimeout(waiting);say(e.message)}
 }

 // ---- choosing the keys
 let catching='',caught=null;
 const say=text=>{hint.textContent=text||(sample?'This is a preview. The keys work in OBS.':'They work in every app while OBS is open.')};
 const text=id=>(bound[id]||[]).map(comboText).join(' or ');
 const sameKey=(a,b)=>comboText(a)===comboText(b);
 function paint(){
   const focus=document.activeElement?.closest('#hotkeyList [data-key]')?.dataset.key;
   list.innerHTML=HOTKEYS.map(([group,items])=>`<h4>${group}</h4>`+items.map(([id])=>{
     const name=esc(nameOf(id)),keys=text(id),on=catching===id;
     return `<div class="hotkey"><span>${name}</span><button class="btn sm${keys||on?' set':''}" data-key="${id}" aria-label="${name}: ${keys||'no key'}" aria-pressed="${on}">${on?caught&&comboText(caught)||'Press keys…':esc(keys)||'Add key'}</button>`+
       `<button class="icon-btn" data-clear="${id}" title="Remove this key" aria-label="Remove the key for ${name}"${keys?'':' disabled'}>${icon('x',14)}</button></div>`}).join('')).join('');
   if(focus)list.querySelector(`[data-key=${focus}]`).focus({preventScroll:true});
   $('hotkeysClear').disabled=!Object.values(bound).some(b=>b.length);
   say();
   stRender();     // the layout tiles name their keys
 }
 function stopCatching(){if(!catching)return;catching='';caught=null;quiet=performance.now()+400;paint()}
 function choose(id,combo){
   const set={[id]:[combo]};
   for(const [other,list] of Object.entries(bound))if(other!==id&&list.some(c=>sameKey(c,combo))){
     set[other]=list.filter(c=>!sameKey(c,combo));toast(comboText(combo)+' moved here from '+HOTKEY_NAMES[other]);
   }
   tell(set);
 }
 list.onclick=e=>{
   const {key,clear}=e.target.closest('button')?.dataset||{};
   if(clear)return tell({[clear]:[]});
   if(!key)return;
   if(catching===key)return stopCatching();
   catching=key;caught=null;paint();list.querySelector(`[data-key=${key}]`).focus();
 };
 addEventListener('keydown',e=>{
   if(!catching)return;
   e.preventDefault();e.stopImmediatePropagation();
   if(e.repeat)return;
   const free=!e.ctrlKey&&!e.altKey;
   if(e.key==='Escape'&&free)return stopCatching();
   const name=OBS_KEYS[e.keyCode],alone=/^(F\d+|NUM.+)$/.test(name);
   caught={code:e.keyCode,key:name&&'OBS_KEY_'+name,control:e.ctrlKey,alt:e.altKey,shift:e.shiftKey};
   list.querySelector(`[data-key=${catching}]`).textContent=(comboText(caught)||'Press keys')+(name?'':' …');
   if(name&&free&&!alone){caught=null;say('Add Ctrl or Alt, or it goes off while you type.')}
   else say();
 },true);
 // Taken when the key comes up again, so choosing a key does not press it.
 addEventListener('keyup',e=>{
   if(!catching)return;
   e.preventDefault();e.stopImmediatePropagation();
   if(!caught?.key||e.keyCode!==caught.code)return;
   const id=catching,{code,...combo}=caught;
   stopCatching();choose(id,Object.fromEntries(Object.entries(combo).filter(([,v])=>v)));
 },true);
 addEventListener('blur',stopCatching);
 // Fills only actions without a key, and only with keys nothing else here uses.
 $('hotkeysStart').onclick=()=>{
   const set={},used=Object.values(bound).flat();
   for(const [,items] of HOTKEYS)for(const [id,,key] of items){
     const combo={key:'OBS_KEY_'+key,control:true,alt:true};
     if(key&&!bound[id]?.length&&!used.some(c=>sameKey(c,combo)))set[id]=[combo];
   }
   tell(set);
 };
 $('hotkeysClear').onclick=()=>tell(Object.fromEntries(Object.keys(HOTKEY_NAMES).map(id=>[id,[]])));

 function open(on){
   sheet.hidden=!on;opener.setAttribute('aria-expanded',String(on));
   if(on){tell();$('closeHotkeys').focus({preventScroll:true})}else stopCatching();
 }
 opener.onclick=()=>open(sheet.hidden);
 $('closeHotkeys').onclick=()=>{open(false);opener.focus()};
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!sheet.hidden)$('closeHotkeys').click()});
 document.addEventListener('pointerdown',e=>{if(!sheet.hidden&&!sheet.contains(e.target)&&!opener.contains(e.target))open(false)},true);
 return {text};
}
