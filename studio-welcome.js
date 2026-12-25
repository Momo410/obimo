/* The first-time welcome: the name writes itself, Peek looks out of the O and grabs the edge, then three steps. Shown once, and again from Sources.
   The installer draws the same letters from studio-wordmark.js, with the same timing.
   It also plays with Windows animations off: it is short, nothing moves across the panel, and one click skips it. */
(()=>{
 const mark=window.studioWordmark,box=document.getElementById('welcome'),app=document.querySelector('.app');
 if(!mark||!box)return;
 // The small logo: Peek looks out once when the panel opens, and says hello again under the mouse. Nothing keeps running.
 const brand=document.querySelector('.brand');
 brand.innerHTML=mark.small;
 document.getElementById('noteWho').innerHTML=mark.small.replace(/viewBox="[^"]*"/,'viewBox="36 -767 842 798"').replaceAll('inSmallO','inNoteO');     // only the O with Peek
brand.classList.add('hello');
 brand.addEventListener('mouseenter',()=>{if(!brand.matches('.hello'))brand.classList.add('hey')});
 brand.addEventListener('animationend',e=>{if(e.target.matches('.o'))brand.classList.remove('hello','hey')});
 const WRITE=1500,LIFT=22,PEEK=420,GRAB=160;
 const start=document.getElementById('welcomeStart'),first=document.getElementById('welcomeConnect'),firstText=first.querySelector('p');
 const ask=firstText.textContent;
 const line=f=>{let d='M';for(let i=0;i<f.length;i+=2)d+=(i?'L':'')+f[i]+' '+f[i+1];return d};
 const outline=shape=>shape.map(c=>line(c)+'Z').join('');
 const filled=parts=>parts.map(p=>`<path fill="${p.fill}" d="${outline(p.shape)}"/>`).join('');
 const length=f=>{let n=0;for(let i=2;i<f.length;i+=2)n+=Math.hypot(f[i]-f[i-2],f[i+1]-f[i-1]);return n};
 const total=mark.letters.flatMap(l=>l.strokes).reduce((n,s)=>n+length(s),0);

 function drawing(){
  let at=150,masks='';const ink=[];
  mark.letters.forEach((letter,i)=>{
   masks+=`<mask id="ink${i}" maskUnits="userSpaceOnUse" x="0" y="-200" width="${mark.width}" height="${mark.height+400}">`;
   for(const stroke of letter.strokes){
    const ms=length(stroke)/total*WRITE;
    masks+=`<path class="pen" pathLength="1" d="${line(stroke)}" stroke-width="${letter.pen}" style="--ms:${ms.toFixed()}ms;animation-delay:${at.toFixed()}ms"/>`;
    at+=ms+LIFT;
   }
   masks+='</mask>';
   ink.push(`<path class="ink" mask="url(#ink${i})" d="${outline(letter.shape)}"/>`);
  });
  const [ring,...rest]=ink,who=mark.peek;
  return `<svg viewBox="0 0 ${mark.width} ${mark.height}" aria-hidden="true"><defs>${masks}<clipPath id="inO"><path d="${outline(mark.hole)}"/></clipPath></defs>${rest.join('')}<g class="o">${ring}<g clip-path="url(#inO)"><g class="peek" style="--ms:${PEEK}ms;animation-delay:${at.toFixed()}ms">${filled(who.slice(0,1))}<g class="eyes">${filled(who.slice(1,5))}</g>${filled(who.slice(5))}</g></g><g class="hands" style="--ms:${GRAB}ms;animation-delay:${(at+PEEK).toFixed()}ms">${filled(mark.hands)}</g></g></svg>`;
 }

 let watch=0,opener=null;
 const connected=()=>{try{return S.connected}catch{return false}};
 function status(){
  const ok=connected();
  if(first.classList.contains('ok')===ok&&watch)return;
  first.classList.toggle('ok',ok);
  firstText.textContent=ok?'Done. Studio is connected to OBS.':ask;
 }
 function finish(){
  if(box.classList.contains('done'))return;
  box.classList.add('done');box.focus({preventScroll:true});
 }
 function open(){
  opener=document.activeElement;
  document.getElementById('welcomeName').innerHTML=drawing();
  box.classList.remove('done');box.hidden=false;box.scrollTop=0;app.inert=true;
  watch=0;status();watch=setInterval(status,400);
  box.querySelector('.hands').onanimationend=finish;
  box.focus({preventScroll:true});
 }
 function close(){
  clearInterval(watch);save('welcomed',1);
  box.hidden=true;app.inert=false;opener?.focus?.({preventScroll:true});
 }
 // While it is writing, a click or a key only skips ahead. It never presses something that was not visible yet.
 box.addEventListener('click',e=>{if(!box.classList.contains('done'))finish();else if(e.target===start)close()});
 box.addEventListener('keydown',e=>{
  e.stopPropagation();
  if(!box.classList.contains('done')){if(!['Tab','Shift','Control','Alt','Meta'].includes(e.key)){e.preventDefault();finish()}}
  else if(e.key==='Escape'||(e.key==='Enter'&&e.target===box))close();
 });
 document.getElementById('btnWelcome').onclick=open;

 const query=new URLSearchParams(location.search);
 if(query.has('welcome')||(!query.has('preview')&&!load('welcomed',0))){
  // Not while the dock is hidden or too thin (studio.css says so there): nobody would see it.
  const thin=matchMedia('(max-width:219px)');
  const ready=()=>{
   if(document.hidden||thin.matches)return;
   document.removeEventListener('visibilitychange',ready);thin.removeEventListener('change',ready);open();
  };
  document.addEventListener('visibilitychange',ready);thin.addEventListener('change',ready);ready();
 }
})();
