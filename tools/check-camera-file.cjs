// Isolated OBS fixture. No socket, camera, audio, file, or OBS installation is used.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
   const page=await browser.newPage({viewport:{width:320,height:600}});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   page.setDefaultTimeout(3000);
   await page.setContent('<div id="strip"></div><div id="cameraRecording"></div>');
   await page.addScriptTag({path:path.resolve(__dirname,'../studio-recording.js')});
   await page.evaluate(async()=>{
     window.$=id=>document.getElementById(id);
     const create=(cls,html)=>{const n=document.createElement('div');n.className=cls;n.innerHTML=html;return n};
     const handlers={};
     window.writes=[];window.filters={Front:[],Back:[]};
     window.connected=false;window.recording=false;window.streaming=false;window.directory='/qa/';
     window.profile={'Output.Mode':'Advanced','AdvOut.RecEncoder':'h265_texture_amf'};
     const obs={
       on:(type,cb)=>handlers[type]=cb,
       async call(type,d={}){
         const list=filters[d.sourceName];
         switch(type){
           case 'GetSourceFilterKindList':return {sourceFilterKinds:connected?['source_record_filter']:[]};
           case 'GetSourceFilterList':return {filters:list};
           case 'GetProfileParameter':return {parameterValue:window.profile[d.parameterCategory+'.'+d.parameterName]||''};
           case 'GetRecordStatus':return {outputActive:recording};
           case 'GetStreamStatus':return {outputActive:streaming};
           case 'GetRecordDirectory':return {recordDirectory:directory};
           case 'GetVideoSettings':return {fpsNumerator:60,fpsDenominator:1};
           case 'GetInputSettings':return {inputSettings:{resolution:'3840x2160',frame_interval:333333}};
           case 'GetOutputStatus':return {outputActive:true,outputTotalFrames:window.savedFrames??42};
           case 'CreateSourceFilter':writes.push(type);list.push({...d,filterEnabled:true});return {};
           case 'RemoveSourceFilter':writes.push(type);filters[d.sourceName]=list.filter(f=>f.filterName!==d.filterName);return {};
           default:writes.push(type);throw Error('Unexpected request '+type);
         }
       }
     };
     window.S={obs,connected:true,cam:'Front',cams:['Front','Back'].map(inputName=>({inputName}))};
     window.refresh=installCameraFiles({create,recordPanel:$('cameraRecording'),strip:$('strip'),sample:false});
     window.eventForTest=(type,d={})=>handlers[type](d);
     await refresh();
   });
   const toggle=page.locator('#cameraFile'),hint=page.locator('#fileHint');
   assert.equal(await toggle.isDisabled(),true);
   assert.match(await hint.innerText(),/Source Record/);
   await page.evaluate(async()=>{connected=true;await refresh()});
   assert.equal(await toggle.getAttribute('aria-checked'),'false');
   assert.deepEqual(await page.evaluate(()=>writes),[]);
   // The names are the ones in Source Record's own get_encoder_id.
   assert.deepEqual(await page.locator('#isoEncoder option').evaluateAll(list=>list.map(o=>o.value)),['x264','nvenc_hevc','nvenc','amd_hevc','amd','qsv']);
   const preferred=settings=>page.evaluate(async v=>{profile=v;await refresh();return $('isoEncoder').value},settings);
   assert.equal(await preferred({'Output.Mode':'Advanced','AdvOut.RecEncoder':'obs_nvenc_hevc_tex'}),'nvenc_hevc');
   assert.equal(await preferred({'Output.Mode':'Advanced','AdvOut.RecEncoder':'none','AdvOut.Encoder':'h264_texture_amf'}),'amd');
   assert.equal(await preferred({'Output.Mode':'Simple','SimpleOutput.StreamEncoder':'nvenc'}),'nvenc');
   assert.equal(await preferred({'Output.Mode':'Simple','SimpleOutput.RecEncoder':'qsv'}),'qsv');
   assert.equal(await preferred({}),'x264');
   assert.equal(await preferred({'Output.Mode':'Advanced','AdvOut.RecEncoder':'h265_texture_amf'}),'amd_hevc');
   assert.equal(await page.locator('#isoTrack').isVisible(),false,'The recording settings start closed');await page.click('#isoMore summary');
   assert.equal(await page.inputValue('#isoTrack'),'1');       // A silent camera with its own sound gives an empty file.
   await page.selectOption('#isoTrack','2');
   await toggle.click();
   assert.equal(await toggle.getAttribute('aria-checked'),'true');
   const settings=await page.evaluate(()=>filters.Front[0].filterSettings);
   assert.equal(settings.frame_rate_divisor,2);
   assert.equal(settings.scale,false);
   assert.equal(settings.encoder,'amd_hevc');
   assert.equal(settings.path,'/qa/');
   assert.equal(settings.audio_track,2);
   assert.equal(settings.record_mode,3);
   await page.evaluate(()=>{recording=true;eventForTest('RecordStateChanged')});
   await page.waitForFunction(()=>$('fileHint').textContent.includes('42 frames'));
   // OBS says STOPPED before the file is closed. The button must not stay on Stop.
   assert.equal(await page.innerText('#obsRecord'),'Stop');
   await page.evaluate(()=>eventForTest('RecordStateChanged',{outputState:'OBS_WEBSOCKET_OUTPUT_STOPPED',outputActive:false}));
   await page.waitForFunction(()=>$('obsRecord').textContent==='Saving…'&&$('obsRecord').disabled);
   await page.evaluate(()=>{recording=false});await page.waitForFunction(()=>$('obsRecord').textContent==='Record'&&!$('obsRecord').disabled);
   await page.evaluate(()=>{recording=true;eventForTest('RecordStateChanged',{outputState:'OBS_WEBSOCKET_OUTPUT_STARTED',outputActive:true})});
   await page.waitForFunction(()=>$('fileHint').textContent.includes('42 frames'));
   const silent=await page.evaluate(async()=>{const s=filters.Front[0].filterSettings;savedFrames=0;s.different_audio=false;await refresh();
     const own=$('fileHint').textContent;s.different_audio=true;await refresh();const track=$('fileHint').textContent;savedFrames=42;await refresh();return [own,track]});
   assert.match(silent[0],/Track 1/);assert.match(silent[1],/unconfirmed/);
   assert.ok(await toggle.isDisabled());
   await page.evaluate(async()=>{recording=false;S.cam='Back';filters.Front[0].filterName='Older name · Camera file';directory='';await refresh()});
   assert.match(await hint.innerText(),/Front/);
   await toggle.click();
   assert.deepEqual(await page.evaluate(()=>filters.Front),[]);
   await toggle.click();
   assert.match(await hint.innerText(),/folder/);
   await page.evaluate(()=>{directory='/qa/';streaming=true});
   await toggle.click();
   assert.ok(await toggle.isDisabled());
   await page.evaluate(async()=>{streaming=false;await refresh();filters.Back.push({filterName:'Private recorder',filterKind:'source_record_filter'})});
   await toggle.click();
   assert.match(await hint.innerText(),/Another camera recorder/);
   assert.ok(await toggle.isDisabled());
   assert.deepEqual(await page.evaluate(()=>writes),['CreateSourceFilter','RemoveSourceFilter']);
   assert.deepEqual(errors,[]);
   console.log('Camera file safeguards, legacy filter, encoder, audio and 4K60 to 30 cadence passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
