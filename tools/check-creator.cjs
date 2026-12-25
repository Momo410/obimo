const {chromium}=require('playwright-core'),path=require('path'),url=require('url');
(async()=>{
const b=await chromium.launch({channel:'chrome'}),p=await b.newPage({viewport:{width:390,height:660}});let failed=0;
const check=(k,v)=>{console.log(k,v?'PASS':'FAIL');if(!v)failed++};
try{
 p.on('pageerror',e=>{console.log(e.stack);failed++});
 await p.goto(url.pathToFileURL(path.resolve('obimo.html')).href+'?preview');
 await p.waitForSelector('#stTypes button');
 async function pick(s){await p.locator(s).first().click({timeout:2000})}
 const pos=i=>pick('#stPos [data-i="'+i+'"]');
 await pick('#stTypes [data-k=bubble]');await pos(6);
 const frame=()=>p.evaluate(()=>{const r=stGeom(ST,160,90).cam;return [r.x,r.y,r.q,r.h]});
 const drag=async (x,y)=>{
 await p.locator('#stStage').scrollIntoViewIfNeeded(); const rect=await p.locator('#stStage').boundingBox(),start=await frame();
 const move=(a,b,steps=1)=>p.mouse.move(rect.x+rect.width*a/160,rect.y+rect.height*b/90,{steps});
 await move(start[0]+start[2]/2,start[1]+start[3]/2);await p.mouse.down();await move(x,y,8);await p.mouse.up();
 };
 await drag(142,72);
 let r=await frame();console.log('Right edge %',Math.round((r[0]+r[2])/1.6));
 check('circle reaches right edge',(r[0]+r[2])>155);
 await pos(8);r=await frame();check('right anchor clears previous drag',r[0]+r[2]<=160&&r[0]>115);
 await pos(6);await drag(95,55);await pick('#stTypes [data-k=split]');await pick('#stTypes [data-k=bubble]');await p.keyboard.press('Escape');await pos(8);
 r=await frame();check('bubble stays visible after layout switch',r[0]>=0&&r[0]+r[2]<=160);
 await pick('#stTypes [data-k=cam]');await drag(126,45);r=await frame();check('full camera keeps canvas covered or offers crop',r[0]<=0&&r[0]+r[2]>=159);
 await pick('#stTypes [data-k=screen]');await pick('#stVar [data-v=screen-full]');await pick('#stTabs [data-t=bg]');await pick('#stBgType [data-v=color]');await pick('#stBgTiles [data-color="#EAF84C"]');
 check('choosing yellow reveals background',await p.evaluate(()=>stGeom(ST,160,90).scr.q<159&&ST.bg.color==='#EAF84C'));
 await pick('#stTabs [data-t=layout]');await pick('#stTypes [data-k=bubble]');await p.keyboard.press('Escape');await pick('#stTabs [data-t=corners]');
 await pick('#stCorners [data-v=square]');check('sharp edge has zero radius',await p.evaluate(()=>stGeom(ST,1920,1080).scr.r===0));
 const corners=await p.evaluate(()=>{
   return ['square','compact','round','smooth','squircle','custom'].map(v=>{
    document.querySelector('#stCorners [data-v="'+v+'"]').click();
    const {scr}=stGeom(ST,1920,1080);return [scr.r,scr.c*2]
   });
 });
 console.log('1080p radius, exponent',corners);
 check('compact, round, Mac, squircle and custom span',JSON.stringify(corners)===JSON.stringify([[0,2],[14.4,2],[16,2],[32,5],[486,4],[64,3]]));
 await pick('#stTabs [data-t=layout]');await pick('#stTypes [data-k=cam]');await pick('#stVar [data-v=cam-circle]');
 await pos(0);const left=await frame();await pos(2);const right=await frame();
 check('camera only circle crosses canvas',left[0]<5&&right[0]>95&&right[0]+right[2]<=160);
 await pick('#stTypes [data-k=bubble]');await p.keyboard.press('Escape');
 const visible=await p.evaluate(()=>{
   for(const key of ['bubble','split','news','persp'])for(const [layout] of ST_VARS[key]||[[key]])for(const side of ['L','R']){
    const {cam,camTop,scr}=stGeom({...ST,layout,side,camShape:{[key]:{s:'circle',r:'1:1'}}},160,90);
    if(cam.x<0||cam.x+cam.q>160.01||cam.y<0||cam.y+cam.h>90.01||!camTop||!scr)return false;
   }return true;
 });
 check('circle stays visible across primary layouts',visible);
 const pathMatch=await p.evaluate(()=>{
  ST.layout='bubble';ST.corners='custom';ST.radius=82;ST.cornerEach=true;ST.cornerK=[40,90,100,130];stRender();
  const before=$('stStageSvg').querySelector('[data-who=scr]').getAttribute('d');
  $('stStage').classList.add('img');stDrawStage();
  const after=$('stStageSvg').querySelector('[data-who=scr]').getAttribute('d');
  return before&&before===after;
 });
 check('asymmetric corner paths match between sample and dock',pathMatch);
 await p.evaluate(()=>{ST.corners='an-older-name';ST.radius=14.4;stSave()});await p.reload();await p.waitForSelector('#stTypes button');
 check('a corner style saved under an older name is Compact',await p.evaluate(()=>ST.corners==='compact'&&ST.radius===14.4));
 check('source selector is named',await p.locator('#sourceToggle:visible').count()>0);
 console.log('failed',failed);process.exitCode=failed?1:0;
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
