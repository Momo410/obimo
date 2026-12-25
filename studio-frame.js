/* Camera shape and ratio: two cards under the layouts. Clicking a card opens its choices. */
function installFrameEditor(){
 const shapes=[['auto','Auto'],['circle','Circle'],['rounded','Rounded'],['rect','Rectangle'],['square','Square'],['squircle','Squircle'],['pill','Capsule']];
 let shape='',ratio='';
 function choices(id,data,list,pick){
   $(id).append(...list.map(([value,name])=>{
     const b=document.createElement('button');
     b.className='btn sm';b.dataset[data]=value;b.textContent=name;b.onclick=()=>pick(value);
     return b;
   }));
 }
 // Rounded keeps its own curve, so the Corners page can never turn it sharp and it never touches the screen.
 function set(s,r,px=ST_CURVE){
   const k=stKind(ST.layout);
   if(!ST_SHAPED.includes(k))return;
   if(k==='cam'&&s!=='auto')switchLayout(ST.vars.cam='cam-center');     // a full camera has no shape
   ST.camShape={...ST.camShape,[k]:s==='rounded'?{s,r,px}:{s,r}};
   ST.adjWho='cam';
   ST.adj.cam.radius=0;
   stRender();
 }
 choices('shapeChoices','pick',shapes,value=>{
   let r=ratio;
   if(value==='rounded'&&shape!=='rounded')r='4:3';
   if(value==='auto')r='auto';
   if(value==='circle'||value==='square')r='1:1';
   if(['rect','pill'].includes(value)&&['1:1','auto'].includes(r))r='16:9';
   set(value==='rect'?'square':value,r,shape==='rounded'?stCS(stKind(ST.layout)).px:ST_CURVE);stPush();
 });
 choices('ratioChoices','ratio',ST_RATIOS,value=>{
   const {s,px}=stCS(stKind(ST.layout)),turns=['circle','auto'].includes(s);
   set(turns?'rounded':s,value,px);
   stPush();
 });
 $('camCurve').oninput=e=>{const cs=stCS(stKind(ST.layout));set(cs.s,cs.r,+e.target.value);stQueue()};
 const cards=['shape','ratio'];let open='';
 const show=()=>{for(const k of cards){$(k+'Field').hidden=open!==k;$(k+'Card').setAttribute('aria-expanded',String(open===k))}};
 for(const k of cards)$(k+'Card').onclick=()=>{open=open===k?'':k;show()};
 function sync(){
   const kind=stKind(ST.layout),active=kind==='bubble',cs=stCS(kind);
   ratio=cs.s==='circle'?'1:1':cs.s==='auto'?'auto':cs.r;
   shape=cs.s==='square'&&ratio!=='1:1'?'rect':cs.s;
   $('shapeFields').hidden=!ST_SHAPED.includes(kind);
   $('camCurveRow').hidden=shape!=='rounded';
   if(shape==='rounded')stVal('camCurve',cs.px,cs.px+' px');
   $('shapeCard').querySelector('b').textContent=shapes.find(([v])=>v===shape)?.[1]||'';
   $('ratioCard').querySelector('b').textContent=ratio==='auto'?'Auto':ratio;
   $('shapeCard').dataset.shape=shape;
   {const n=ST_RAT[ratio]||16/9,p=$('ratioCard').querySelector('.cardPic i').style;p.width=Math.round(n>=1?20:20*n)+'px';p.height=Math.round(n>=1?20/n:20)+'px'}
   for(const [id,data,value] of [['shapeChoices','pick',shape],['ratioChoices','ratio',ratio]])
     for(const b of $(id).children){
       b.hidden=active&&b.dataset[data]==='auto';
       b.setAttribute('aria-pressed',String(b.dataset[data]===value));
     }
 }
 return {sync,name:()=>$('shapeFields').hidden||shape==='auto'?'':shapes.find(([value])=>value===shape)?.[1]||''};
}
