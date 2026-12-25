/* Source Record follows OBS Record. Only a user's explicit switch changes a filter. */
const FILE_KIND='source_record_filter';
const FILE_NAME='Obimo · Camera file';
const isFile=name=>/(^| )· Camera file$/.test(name);   // also the ones older versions made
/* id = the name Source Record 0.5 gives each encoder (get_encoder_id in its source).
   obs = the recording encoders in an OBS profile that mean the same hardware. */
const ENCODERS=[
 {id:'x264',name:'CPU · x264',obs:[],quality:{rate_control:'CRF',crf:19,preset:'veryfast'}},
 {id:'nvenc_hevc',name:'NVIDIA · HEVC',obs:['obs_nvenc_hevc_tex','obs_nvenc_hevc_soft','jim_hevc_nvenc','ffmpeg_hevc_nvenc','nvenc_hevc'],quality:{rate_control:'CQP',cqp:18}},
 {id:'nvenc',name:'NVIDIA · H.264',obs:['obs_nvenc_h264_tex','obs_nvenc_h264_soft','jim_nvenc','ffmpeg_nvenc','nvenc'],quality:{rate_control:'CQP',cqp:18}},
 {id:'amd_hevc',name:'AMD · HEVC',obs:['h265_texture_amf','amd_hevc'],quality:{rate_control:'CQP',cqp:18,preset:'quality'}},
 {id:'amd',name:'AMD · H.264',obs:['h264_texture_amf','amd'],quality:{rate_control:'CQP',cqp:18,preset:'quality'}},
 {id:'qsv',name:'Intel · H.264',obs:['obs_qsv11_v2','obs_qsv11','obs_qsv11_hevc','qsv'],quality:{rate_control:'CQP',cqp:18,qpi:18,qpp:18,qpb:18}},
];
/* The encoder this PC already records with is the one known to work here. */
async function profileEncoder(obs){
 const read=(parameterCategory,parameterName)=>obs.call('GetProfileParameter',{parameterCategory,parameterName}).then(r=>r.parameterValue,()=>'');
 const mode=await read('Output','Mode');
 const names=mode==='Advanced'?await Promise.all([read('AdvOut','RecEncoder'),read('AdvOut','Encoder')])
   :await Promise.all([read('SimpleOutput','RecEncoder'),read('SimpleOutput','StreamEncoder')]);
 for(const name of names){const match=ENCODERS.find(e=>e.obs.includes(name));if(match)return match.id}
 return 'x264';
}
/* How much each choice changes the encoder's own number. Lower numbers keep more detail and make bigger files. */
const QUALITY=[['small','Small file',6],['high','High',0],['best','Best',-4]];
/* the camera's own size, when OBS knows it */
const cameraSize=v=>{const m=v?.res_type===1&&/^(\d+)x(\d+)/.exec(v.resolution||'');return m?[+m[1],+m[2]]:null};
function cameraFileSettings(path,encoder,fps,interval,track,quality='high',height=0,camera=null){
 const settings={...(ENCODERS.find(e=>e.id===encoder)||ENCODERS[0]).quality},step=QUALITY.find(q=>q[0]===quality)?.[2]||0;
 for(const k of ['crf','cqp','qpi','qpp','qpb'])if(settings[k])settings[k]+=step;
 const [cw,ch]=camera||[16,9],width=2*Math.round(height*cw/ch/2);
 const cameraFps=interval>0?1e7/interval:fps;
 const divisor=Math.max(1,Math.round(fps/cameraFps));
 return {record_mode:3,stream_mode:0,replay_buffer:false,custom_ffmpeg_output:false,
   path,filename_formatting:'Camera %CCYY-%MM-%DD %hh-%mm-%ss',rec_format:'mkv',
   ...(height?{scale:true,resolution:width+'x'+height,width,height,scale_type:2}:{scale:false}),frame_rate_divisor:Math.abs(fps/divisor-cameraFps)<.6?divisor:1,
   encoder,...settings,keyint_sec:2,
   different_audio:!!track,audio_track:track,audio_encoder:'ffmpeg_aac',audio_bitrate:192};
}

function installCameraFiles({create,recordPanel,sample,strip}){
 const record=create('btn sm','Record','button');
 record.id='obsRecord';record.disabled=true;
 const summary=create('fileSummary','','button');
 summary.hidden=true;
 summary.onclick=()=>$('stTabs').querySelector('[data-t="camera"]').click();
 if(strip&&!sample){strip.append(record);strip.after(summary)}
 // OBS says a recording has stopped a moment before the file is closed, so ending holds the time it said so.
 let active=false,command=false,connectedObs=null,ending=0;
 function paintRecord(obs,on){
   active=!!on;connectedObs=obs;
   record.textContent=ending?'Saving…':active?'Stop':'Record';
   record.title=ending?'OBS is finishing the file':active?'Stop OBS recording':'Start OBS recording';
   record.setAttribute('aria-label',record.title);
   record.classList.toggle('isRecording',active&&!ending);
   record.disabled=!!ending||command||!obs||!S.connected||sample;
 }
 // No blind toggling. An OBS hotkey or another controller may have acted first.
 record.onclick=async event=>{
   const obs=S.obs,expected=active;
   if(!event.isTrusted||command||record.disabled||sample||!obs||obs!==connectedObs||!S.connected)return;
   command=true;record.disabled=true;
   try{
     const status=await obs.call('GetRecordStatus');
     if(obs!==S.obs||!S.connected||expected!==status.outputActive||active!==expected)return;
     await obs.call(expected?'StopRecord':'StartRecord');
   }catch(e){toast(e.message,true)}
   finally{command=false;await refresh()}
 };
 const box=create('isoBox',`
   <div class="line"><b>Record my camera too</b>
    <button class="switch" id="cameraFile" role="switch" aria-label="Record my camera too" aria-describedby="fileHint" aria-checked="false" disabled></button>
   </div>
   <details class="fine" id="isoMore" hidden><summary>Recording settings</summary><div class="isoSettings">
    <label>Quality<select class="select" id="isoQuality">${QUALITY.map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select></label>
    <label>Size<select class="select" id="isoSize"></select></label>
    <label>Encoder<select class="select" id="isoEncoder">
     ${ENCODERS.map(e=>`<option value="${e.id}">${e.name}</option>`).join('')}
    </select></label>
    <label>Audio<select class="select" id="isoTrack"></select></label>
   </div></details>
   <div class="hint" id="fileHint" role="status">Choose a camera first. Then you can save it as its own video.</div>`);
 recordPanel.append(box);
 const toggle=$('cameraFile'),hint=$('fileHint'),form=$('isoMore');
 const encoder=$('isoEncoder'),track=$('isoTrack');
 for(let i=1;i<=6;i++)track.add(new Option('Track '+i,String(i)));
 // Never the default: Source Record waits for the camera's sound, so a camera without any gives an empty file.
 track.add(new Option('Camera’s own sound','0'));
 encoder.onchange=()=>encoder.dataset.set='1';
 const quality=$('isoQuality'),size=$('isoSize'),kept=typeof load==='function'?load('cameraFile',{}):{};
 quality.value=QUALITY.some(q=>q[0]===kept.quality)?kept.quality:'high';
 quality.onchange=size.onchange=()=>{kept.quality=quality.value;kept.size=size.value;if(typeof save==='function')save('cameraFile',kept)};
 const sizeName=h=>h===2160?'4K':h+'p';
 // Only sizes below the camera's own: making a picture bigger adds no detail.
 function paintSizes(v){
   const own=cameraSize(v),fps=v?.frame_interval>0?' '+Math.round(1e7/v.frame_interval):'';
   size.replaceChildren(new Option(own?'Same as camera · '+sizeName(own[1])+fps:'Same as camera','0'),...[2160,1440,1080,720].filter(h=>!own||h<own[1]).map(h=>new Option(sizeName(h),h)));
   size.value=[...size.options].some(o=>o.value===kept.size)?kept.size:'0';
 }
 let revision=0,selection=null,busy=false,timer;
 const watched=new WeakSet();
 const current=(obs,cam)=>obs===S.obs&&S.connected&&cam===S.cam&&!sample;

 const describe=(on,locked)=>{
   toggle.classList.toggle('on',on);
   toggle.setAttribute('aria-checked',String(on));
   toggle.disabled=locked;
   form.hidden=on||locked;
 };
 function watch(obs){
   if(watched.has(obs))return;
   watched.add(obs);
   for(const event of ['RecordStateChanged','StreamStateChanged','SourceFilterCreated','SourceFilterRemoved','SourceFilterEnableStateChanged']){
     obs.on(event,d=>{
       if(event==='RecordStateChanged'&&obs===S.obs&&d.outputState)ending=/_STOPP(ING|ED)$/.test(d.outputState)?Date.now():0;
       if(obs!==S.obs||busy||sample)return;
       if(d.sourceName&&!S.cams.some(c=>c.inputName===d.sourceName))return;
       refresh();
     });
   }
 }
 // Check all known cameras. A filter persists on its original source even after the
 // user switches cameras, changes profiles or hides that source in the composition.
 async function inspect(obs,cam){
   const names=[...new Set([cam,...S.cams.map(c=>c.inputName)])];
   const lists=await Promise.all(names.map(sourceName=>obs.call('GetSourceFilterList',{sourceName})));
   let owner=null;
   for(const [index,list] of lists.entries())for(const f of list.filters){
     const sourceName=names[index],filterName=f.filterName;
     if(f.filterKind===FILE_KIND&&isFile(filterName)){
       if(owner)throw Error('Several camera files are configured. Review camera filters in OBS.');
       owner={sourceName,filterName,filter:f};
     }else if(sourceName===cam&&(f.filterKind===FILE_KIND||isFile(filterName))){
       throw Error('Another camera recorder exists. Review this camera’s filters in OBS.');
     }
   }
   const [record,stream]=await Promise.all([obs.call('GetRecordStatus'),obs.call('GetStreamStatus')]);
   return {owner,recording:record.outputActive,locked:record.outputActive||stream.outputActive};
 }
 async function refresh(){
   if(busy)return;
   clearTimeout(timer);
   const obs=S.obs,cam=S.cam,rev=++revision;
   const valid=()=>rev===revision&&current(obs,cam);
   selection=null;describe(false,true);
   if(!obs||!current(obs,cam)){
     paintRecord(null,false);summary.hidden=true;
     hint.textContent=sample?'Available with a camera and Source Record in OBS.':'Connect a camera in OBS first.';
     return;
   }
   watch(obs);
   try{
     const status=await obs.call('GetRecordStatus');
     if(!valid())return;
     if(!status.outputActive||Date.now()-ending>20000)ending=0;
     if(ending)timer=setTimeout(refresh,400);
     paintRecord(obs,status.outputActive);
     if(!cam){hint.textContent='Connect a camera in OBS first.';summary.hidden=true;return}
     const {sourceFilterKinds}=await obs.call('GetSourceFilterKindList');
     if(!valid())return;
     if(!sourceFilterKinds.includes(FILE_KIND)){
       summary.hidden=true;hint.textContent='Install or enable Source Record 0.5, then restart OBS. Normal recording works without it.';
       return;
     }
     const {owner,recording,locked}=await inspect(obs,cam);
     if(!valid())return;
     let message;
     summary.hidden=!owner;
     if(!owner){
       const [preferred,input]=await Promise.all([profileEncoder(obs),obs.call('GetInputSettings',{inputName:cam}).catch(()=>null)]);
       if(!valid())return;
       if(!encoder.dataset.set)encoder.value=preferred;
       paintSizes(input?.inputSettings);
       message=locked?'Stop recording and streaming in OBS to enable this.':
         'Off. Turn it on once, and every time OBS records, '+cam+' is saved as its own video too.';
     }else{
       const f=owner.filter,settings=f.filterSettings||{};
       const armed=f.filterEnabled&&settings.record_mode===3;
       summary.textContent=owner.sourceName+' · '+(armed?'Separate file on, even off screen':'Separate file inactive');
       summary.title='Camera file settings · '+(settings.path||'Check folder in OBS');
       const status=armed?'Starts by itself with every OBS recording · '+(settings.path||'Check folder in OBS'):'Filter inactive. Switch off to remove it.';
       message=owner.sourceName+' · '+status;
       if(settings.encoder==='amd_h264')message+=' This filter uses an encoder name OBS does not know. Switch it off and on again to repair it.'; // Written by 5.2 to 5.5.
       if(owner.sourceName!==cam)message+=' Switch off here before enabling '+cam+'.';
       if(armed&&recording&&!ending){
         const out=await obs.call('GetOutputStatus',{outputName:owner.filterName}).catch(()=>null);
         if(!valid())return;
         message=owner.sourceName+' · '+(out?.outputActive&&out.outputTotalFrames>0?out.outputTotalFrames+' frames saved':
           out?.outputActive&&!settings.different_audio?'Nothing saved yet. This camera may have no sound. Stop, switch this off, choose Track 1 and switch it on again.':
           'Camera file unconfirmed. Check OBS.');
         summary.textContent=message;
         timer=setTimeout(()=>{if(valid()&&!document.hidden)refresh()},3000);
       }
     }
     selection={obs,cam,owner};
     describe(!!owner,locked);
     hint.textContent=message;
   }catch(e){if(valid()){
     hint.textContent=e.message;summary.hidden=false;summary.textContent='Check camera file settings';
     summary.title=e.message;
   }}
 }
 toggle.onclick=async()=>{
   if(busy||toggle.disabled||!selection)return;
   const {obs,cam,owner}=selection;
   if(!current(obs,cam))return refresh();
   busy=true;toggle.disabled=true;
   let error='';
   try{
     let filterSettings;
     if(!owner){
       const [dir,video,input]=await Promise.all([obs.call('GetRecordDirectory'),obs.call('GetVideoSettings'),obs.call('GetInputSettings',{inputName:cam})]);
       if(!dir.recordDirectory)throw Error('Set a recording folder in OBS.');
       const fps=video.fpsNumerator/video.fpsDenominator;
       if(!Number.isFinite(fps)||fps<=0)throw Error('Check video settings in OBS.');
       filterSettings=cameraFileSettings(dir.recordDirectory,encoder.value,fps,input.inputSettings.frame_interval,+track.value,quality.value,+size.value,cameraSize(input.inputSettings));
     }
     const now=await inspect(obs,cam);
     if(!current(obs,cam)||now.locked)throw Error('Stop recording and streaming in OBS before changing this.');
     if(owner?.sourceName!==now.owner?.sourceName||owner?.filterName!==now.owner?.filterName)throw Error('Camera filters changed. Check the switch again.');
     if(owner)await obs.call('RemoveSourceFilter',{sourceName:owner.sourceName,filterName:owner.filterName});
     else await obs.call('CreateSourceFilter',{sourceName:cam,filterName:FILE_NAME,filterKind:FILE_KIND,filterSettings});
   }catch(e){error=e.message}
   finally{busy=false;await refresh();if(error&&current(obs,cam))hint.textContent=error}
 };
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 return refresh;
}
