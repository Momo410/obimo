/* Choosing a camera by its picture, and the small camera pictures on the Color page.
   Frames stay in memory while the panel is open. Nothing is saved and nothing leaves this PC. */
function installCameraPicker({create,icon,sample,showCamera,changed}){
 const card=$('srcCard'),cards=$('camCards'),hint=$('camHint'),show=$('camShow'),props=$('camProps'),other=$('camOther');
 const standalone=new URLSearchParams(location.search).has('standalone');
 let withOthers=false,drawn='',round=0;
 function detail(name){
   const v=S.camInfo?.[name]||{},size=v.res_type===1&&/^(\d+)x(\d+)/.exec(v.resolution||'');
   const device=String(v.video_device_id||'').split(':')[0].replaceAll('#3A',':').replaceAll('#22','#');
   const height=size&&(+size[2]===2160?'4K':size[2]+'p'),fps=v.frame_interval>0?' '+Math.round(1e7/v.frame_interval):'';
   return [device&&device!==name?device:'',size?height+fps:''].filter(Boolean).join(' · ');
 }
 function list(){
   if(sample)return [{inputName:'Sample camera'}];
   const extra=withOthers?(S.camOthers||[]).filter(o=>!S.cams.some(c=>c.inputName===o.inputName)):[];
   return [...S.cams,...extra];
 }
 function paint(){
   const items=list(),now=sample?'Sample camera':S.cam,key=JSON.stringify([items.map(i=>[i.inputName,detail(i.inputName)]),now]);
   if(key!==drawn){
     drawn=key;
     cards.replaceChildren(...items.map(({inputName})=>{
       const b=create('camCard','<span class="camPic">'+icon('camera',22)+'</span><strong></strong><small></small>','button');
       b.querySelector('strong').textContent=inputName;b.querySelector('small').textContent=detail(inputName);
       b.dataset.cam=inputName;b.setAttribute('aria-pressed',String(inputName===now));
       return b;
     }));
     shoot();
   }
   const spare=sample?0:(S.camOthers||[]).filter(o=>!S.cams.some(c=>c.inputName===o.inputName)).length;
   other.hidden=!spare;other.textContent=withOthers?'Only real cameras':'My camera is something else';
   hint.textContent=sample?'In OBS, every real camera shows up here with its own picture.'
     :!items.length?(standalone?'No camera here yet. Add one, then choose your webcam in the OBS window.':'No camera here yet. In OBS press + under Sources and add a Video Capture Device.')
     :withOthers?'Videos and web pages from OBS are shown too.':!now?'Tap the camera you want to use.':'Only real cameras are listed here.';
   props.textContent=S.cam||sample?'Camera settings in OBS':'Add a camera';
   props.hidden=sample||(!S.cam&&!standalone);
   $('camShowRow').hidden=!stReady&&!sample;
   const on=stKind(ST.layout)!=='screen';
   show.classList.toggle('on',on);show.setAttribute('aria-checked',String(on));
 }
 // One small still for each camera, only while the list is open.
 async function shoot(again=true){
   const id=++round,obs=S.obs;
   if(sample||card.hidden||card.dataset.mode==='screen'||!obs||!S.connected)return;
   let missing=false;
   for(const b of [...cards.children]){
     const r=await obs.call('GetSourceScreenshot',{sourceName:b.dataset.cam,imageFormat:'jpg',imageWidth:240,imageCompressionQuality:78}).catch(()=>null);
     if(id!==round||obs!==S.obs||card.hidden)return;
     if(!r?.imageData){missing=true;continue}
     const img=new Image();img.alt='';img.src=r.imageData;b.querySelector('.camPic').replaceChildren(img);
   }
   if(missing&&again)setTimeout(()=>{if(id===round)shoot(false)},900);
 }
 cards.onclick=async e=>{
   const b=e.target.closest('[data-cam]');if(!b||sample)return;
   const name=b.dataset.cam;
   if(name!==S.cam||S.camLoose)await pickSource(true,name);
   if(S.cam===name&&stReady){if(stKind(ST.layout)==='screen')showCamera(true);card.hidden=true}
   paint();changed();
 };
 show.onclick=()=>{showCamera(stKind(ST.layout)==='screen');paint()};
 other.onclick=()=>{withOthers=!withOthers;paint()};
 props.onclick=async()=>{
   const obs=S.obs;if(!S.connected||!obs)return;
   props.disabled=true;
   try{
     let inputName=S.cam;
     if(!inputName){
       inputName='Studio webcam';
       await obs.call('CreateInput',{sceneUuid:S.sceneUuid,inputName,inputKind:'dshow_input',inputSettings:{},sceneItemEnabled:false});
       if(obs!==S.obs)return;
       await loadSources();
       if(stReady)await pickSource(true,inputName);
     }
     await obs.call('OpenInputPropertiesDialog',{inputName});
   }catch(e){toast(e.message,true)}finally{props.disabled=false}
 };
 new MutationObserver(()=>{if(!card.hidden){paint();shoot()}else round++}).observe(card,{attributes:true,attributeFilter:['hidden','data-mode']});
 window.paintCameras=paint;
 return paint;
}

/* The same light and color steps as obimo-color.lua (PSGrade) and obimo.lua (look), on one small still. */
function installFaces(){
 const W=96,H=60,raw=document.createElement('canvas');raw.width=W;raw.height=H;
 const ink=raw.getContext('2d',{willReadFrequently:true});
 let photo=null,drawing=null,done='',timer=0,version=0;
 const luma=(r,g,b)=>.2126*r+.7152*g+.0722*b,cut=v=>v<0?0:v>1?1:v;
 function fix(v){
   const e=2**((v.brightness||0)/100),sh=(v.shadows||0)/100,c=1+(v.contrast||0)/100,s=1+(v.saturation||0)/100,w=(v.warmth||0)/100;
   return p=>{
     let r=p[0]*e,g=p[1]*e,b=p[2]*e;
     const l=luma(r,g,b),k=(l+sh*2.6*l*(1-l)*(1-l))/Math.max(l,.0005);
     r=(r*k-.5)*c+.5;g=(g*k-.5)*c+.5;b=(b*k-.5)*c+.5;
     const m=luma(r,g,b);
     p[0]=cut((m+(r-m)*s)*(1+.08*w));p[1]=cut((m+(g-m)*s)*(1+.01*w));p[2]=cut((m+(b-m)*s)*(1-.08*w));
   };
 }
 function grade(name){
   const v={...ST_LOOK0,...(ST_LOOKS.find(l=>l[0]===name)||[])[1]};
   return p=>{
     const r=(p[0]*v.exposure-.5)*v.contrast+.5,g=(p[1]*v.exposure-.5)*v.contrast+.5,b=(p[2]*v.exposure-.5)*v.contrast+.5,m=luma(r,g,b),k=1-v.fade*.22,a=v.fade*.13;
     p[0]=cut((m+(r-m)*v.saturation)*(1+.09*v.warmth)*k+a);
     p[1]=cut((m+(g-m)*v.saturation)*(1+.01*v.warmth-.05*v.tint)*k+a);
     p[2]=cut((m+(b-m)*v.saturation)*(1-.09*v.warmth)*k+a);
   };
 }
 // Without a camera: Peek from the sample picture.
 function sketch(){
   if(drawing)return drawing.complete&&drawing.naturalWidth?drawing:null;
   const person=$('ec-person');if(!person)return null;
   const svg=person.closest('svg').cloneNode(true);
   svg.querySelector('#ec-cut')?.remove();
   for(const [k,v] of [['xmlns','http://www.w3.org/2000/svg'],['width','320'],['height','180'],['viewBox','0 0 160 90']])svg.setAttribute(k,v);
   svg.removeAttribute('style');svg.removeAttribute('hidden');
   const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#ec-person');svg.append(use);
   drawing=new Image();drawing.onload=()=>{version++;paint()};
   drawing.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
   return null;
 }
 function draw(){
   const src=photo||sketch();if(!src)return;
   const key=JSON.stringify([version,ST.look,ST.cleanV,ST.zoom,ST.panX,ST.panY]);
   if(key===done)return;done=key;
   // The part of the camera you framed, cut to the shape of the tile.
   const iw=src.naturalWidth,ih=src.naturalHeight,z=ST.zoom/100;
   let w=iw/z,h=ih/z,x=(iw-w)*(100+ST.panX)/200,y=(ih-h)*(100+ST.panY)/200;
   const nw=Math.min(w,h*W/H),nh=nw*H/W;x+=(w-nw)/2;y+=(h-nh)/2;
   ink.drawImage(src,x,y,nw,nh,0,0,W,H);
   const base=ink.getImageData(0,0,W,H).data,p=[0,0,0],chosen=fix(ST.cleanV),look=grade(ST.look);
   const tile=(b,first,second)=>{
     const c=b.querySelector('canvas').getContext('2d'),out=c.createImageData(W,H),d=out.data;
     for(let i=0;i<d.length;i+=4){
       p[0]=base[i]/255;p[1]=base[i+1]/255;p[2]=base[i+2]/255;
       first(p);second(p);
       d[i]=p[0]*255;d[i+1]=p[1]*255;d[i+2]=p[2]*255;d[i+3]=255;
     }
     c.putImageData(out,0,0);
   };
   for(const b of $('stClean').children){
     const preset=CLEAN_PRESETS.find(k=>k.name===b.dataset.v);
     tile(b,preset?fix(preset.v):chosen,look);
   }
   for(const b of $('stLooks').children)tile(b,chosen,grade(b.dataset.v));
 }
 function paint(){clearTimeout(timer);timer=setTimeout(draw,60)}
 return {paint,use(img){photo=img;version++;paint()}};
}
