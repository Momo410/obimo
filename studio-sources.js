/* Windows source selection. No window inventory is read until the picker opens.
   A hidden OBS item keeps each newly chosen input available when switching away. */
function installSourcePicker({icon,create,sample}){
 const card=$('srcCard');
 const panel=$('openCaptures'),current=$('currentCapture'),selectedSource=$('captureState'),notice=$('noScreen');
 $('reselect').onclick=()=>$('currentScreen').click();
 const gone={window_capture:'<b>Your window is gone.</b> It was closed, or its name changed. Open it again or choose another one.',
   monitor_capture:'<b>OBS gets no picture from your display.</b> Choose it again, or share one window.',
   none:'<b>There is no screen in Obimo.</b> Choose what you want to show.'};
 let pending=false,misses=0;
 async function checkWindow(){
   const obs=S.obs,source=S.screen;
   if(sample||!stReady||!S.connected||document.hidden||pending||busy||S.screenHidden)return;
   if(stKind(ST.layout)==='cam'){notice.hidden=true;return}     // no screen in this layout
   const kind=S.captureLabel?.source===source?S.captureLabel.kind:'';
   pending=true;
   const id=readId;
   const stale=()=>!active(obs)||source!==S.screen||id!==readId||busy||S.screenHidden;
   const say=(missing,why)=>{
     if(missing&&notice.hidden)stStageShot(50,false);else if(!missing&&!notice.hidden)stStageShot(50);
     if(missing)$('noScreenMsg').innerHTML=gone[why];
     notice.hidden=!missing;
   };
   try{
     const {sceneItems}=await obs.call('GetSceneItemList',{sceneName:ST_SCR});
     if(stale())return;
     if(!sceneItems.some(item=>item.sceneItemEnabled)){say(++misses>1,'none');return}
     const current=sceneItems.find(item=>item.sceneItemEnabled&&item.sourceName===source);
     if(!current||!gone[kind]){misses=0;notice.hidden=true;return}
     const t=current.sceneItemTransform;
     if(t?.sourceWidth>0&&t.sourceHeight>0){
       misses=0;say(false);
       return;
     }
     const {videoActive}=await obs.call('GetSourceActive',{sourceName:source});
     if(stale())return;
     const missing=videoActive&&(t?.sourceWidth===0||t?.sourceHeight===0);
     misses=missing?misses+1:0;say(misses>1,kind);      // twice in a row: a capture needs a moment to start
   }catch{}finally{pending=false}
 }
 // Never poll by creating temporary OBS inputs. Inventory follows the open picker only.
 if(!sample)setInterval(()=>{
   checkWindow();stCheckCanvas().catch(()=>{});
   if(!document.hidden&&!card.hidden&&card.dataset.mode!=='camera'&&active(S.obs)&&!busy&&!reading&&kind==='windows'&&
      S.screens.some(i=>i.inputKind==='window_capture'))refresh(true);
 },2000);
 let sceneEnabled=false,readId=0;
 window.updateCaptureState=enabled=>{
   sceneEnabled=enabled;
   const state=sample?'Sample':!stReady?'Setup':!enabled?'Studio off':stKind(ST.layout)==='cam'?'Camera only':S.studioMode?'Preview':'Program';
   if(S.screenHidden)notice.hidden=true;
   selectedSource.textContent=sample?'':state+' · '+(S.scene||'No scene')+
     (S.screenHidden?' · Hidden in OBS · Screen in '+S.screenHidden:'')+
     (S.cameraHidden?' · Hidden in OBS · Camera in '+S.cameraHidden:'');
   selectedSource.hidden=sample;
   current.textContent=state+' · '+(S.captureLabel?.source===S.screen?S.captureLabel.text:S.screen||'No source');
 };
 window.refreshCaptureState=()=>window.updateCaptureState(sceneEnabled);
 window.readCaptureLabel=async()=>{
   const obs=S.obs,source=S.screen,id=++readId;
   if(!obs||!source||sample)return;
   const kind=S.screens.find(i=>i.inputName===source)?.inputKind;
   let text=source,value;
   try{
     const {inputSettings:v}=await obs.call('GetInputSettings',{inputName:source});
     if(kind==='window_capture'&&v.window){
       value=v.window;
       const bits=value.split(':'),exe=bits.pop().replace(/\.exe$/i,'');
       bits.pop();
       const title=bits.join(':').replaceAll('#3A',':').replaceAll('#22','#');
       text=title?title+' · '+exe:exe;
     }else if(kind==='monitor_capture'){
       value=v.monitor_id;
       const opts=await property(obs,source,'monitor_id');
       const index=opts.findIndex(i=>i.itemValue===value);
       if(index>=0)text='Display '+(index+1)+' · '+opts[index].itemName.split(' @')[0];
     }
   }catch{}
   if(id!==readId||obs!==S.obs||source!==S.screen)return;
   if(S.captureLabel?.source!==source||S.captureLabel?.value!==value){notice.hidden=true;misses=0}
   S.captureLabel={source,text,value,kind};
   window.refreshCaptureState();
 };
 const list=$('shareItems'),search=$('windowSearch'),msg=$('shareMessage');
 let kind='windows',request=0,busy=false,reading=false,lastList='';
 const hint='Share one window. For one browser tab, drag it into its own window first.';
 const active=obs=>obs&&S.obs===obs&&S.connected;
 const property=async(obs,inputName,propertyName)=>
   (await obs.call('GetInputPropertiesListPropertyItems',{inputName,propertyName})).propertyItems.filter(p=>p.itemEnabled!==false&&p.itemValue);
 async function enumerate(obs,type,sc){
   const inputKind=type==='windows'?'window_capture':'monitor_capture';
   if(type==='inputs')return S.screens.map(i=>({label:i.inputName,detail:i.inputKind.replaceAll('_',' '),input:i.inputName}));
   let probe,source=S.screens.find(i=>i.inputKind===inputKind)?.inputName;
   try{
     if(!source){
       source='Obimo picker '+Date.now();
       probe=await obs.call('CreateInput',{...sc,inputName:source,inputKind,inputSettings:{},sceneItemEnabled:false});
     }
     if(!active(obs))return [];
     const entries=await property(obs,source,type==='windows'?'window':'monitor_id');
     return entries.map(({itemName,itemValue},idx)=>{
       const win=type==='windows',exe=String(itemValue).split(':').pop().replace(/\.exe$/i,'');
       return {label:win?itemName.replace(/^\[[^\]]+\]:?\s*/,'')||exe:'Display '+(idx+1)+' · '+itemName.split(' @')[0],detail:win?exe:itemName,
         inputKind,itemValue,exe};
     });
   }finally{
     if(probe&&S.obs===obs)await obs.call('RemoveSceneItem',{...sc,sceneItemId:probe.sceneItemId});
   }
 }
 function filter(){
   const needle=search.value.trim().toLowerCase();
   for(const b of list.children)b.hidden=!b.textContent.toLowerCase().includes(needle);
   const any=[...list.children].some(row=>!row.hidden);
   msg.textContent=!any?'No matching sources. Open the app and refresh.':kind==='windows'?hint:kind==='displays'?'Everything on the selected monitor will be visible.':'Reuse an existing capture in OBS.';
 }
 async function refresh(follow=false){
   if(busy)return;
   const rev=++request,obs=S.obs,sc=stScn(),type=kind;
   reading=true;
   if(!follow){search.value='';lastList='';list.replaceChildren();msg.textContent='Reading available sources…'}
   search.placeholder=type==='windows'?'Find an app or window':type==='displays'?'Find a display':'Find an OBS source';
   for(const b of panel.querySelectorAll('[data-kind]'))b.setAttribute('aria-pressed',String(b.dataset.kind===type));
   try{
     if(!sample&&(!obs||!S.connected))throw Error('Connect to Studio first.');
     const items=sample?[{label:'Sample screen',detail:'Offline preview'}]:await enumerate(obs,type,sc);
     if(rev!==request||card.hidden||obs!==S.obs||busy)return;
     const signature=JSON.stringify([sc,items,S.screen,S.captureLabel?.value,S.screenHidden]);
     if(follow&&signature===lastList)return;
     lastList=signature;
     list.replaceChildren();
     for(const item of items){
       const b=create('bc-item',icon(type==='windows'?'app-window':'monitor',18)+'<span><strong></strong><small></small></span>'+icon('circle-check'),'button');
       b.querySelector('strong').textContent=item.label;b.querySelector('small').textContent=item.detail;
       const chosen=item.input?item.input===S.screen:item.itemValue&&item.itemValue===S.captureLabel?.value;
       if(chosen){
         const flag=create('currentFlag',S.screenHidden?'Hidden':'Current','small');
         b.querySelector('span').append(flag);
       }
       b.title='Share '+item.label+' · '+item.detail;
       b.setAttribute('aria-pressed',String(!!chosen));
       const sel={...item,element:b,obs,sc,type};
       const row=create('captureOption');
       row.append(b);
       b.onclick=()=>share(sel);
       if(type!=='inputs'&&stReady&&!sample){
         const view=create('link','Preview','button');
         view.setAttribute('aria-label','Preview '+item.label);
         view.onclick=()=>preview(sel);
         row.append(view);
       }
       list.append(row);
     }
     filter();
     // Use small, on-demand stills only for configured, visible OBS captures.
     if(!sample&&type==='inputs')for(const [i,item] of items.entries()){
       if(rev!==request||!active(obs)||card.hidden)break;
       try{
         const sourceName=item.input;
         if(!(await obs.call('GetSourceActive',{sourceName})).videoShowing)continue;
         const r=await obs.call('GetSourceScreenshot',{sourceName,imageWidth:160,imageFormat:'jpg',imageCompressionQuality:70});
         if(rev===request&&r.imageData&&!card.hidden){const img=new Image();img.alt='';img.src=r.imageData;list.children[i]?.querySelector(".bc-item")?.firstElementChild.replaceWith(img)}
       }catch{} // A missing still never blocks selection.
     }
   }catch(e){if(rev===request&&!follow)msg.textContent=e.message}
   finally{if(rev===request)reading=false}
 }
 // Only render a still on request. Use a private, disabled capture and let
 // the Lua renderer hold it for up to 3.5 seconds. No frames go into storage.
 async function preview(selected){
   if(!selected||selected.type==='inputs'||busy||sample||!active(selected.obs))return;
   const {obs,sc,inputKind,itemValue,element}=selected;
   const rev=request,sourceName='Obimo preview '+Date.now();
   const signal=bc_preview=>obs.call('SetSourceFilterSettings',{sourceName:ST_SCR,filterName:ST_FILTER,filterSettings:{bc_preview},overlay:true});
   busy=true;
   let item;
   try{
     const win=inputKind==='window_capture';
     const inputSettings=win?{window:itemValue,priority:1,capture_audio:false,cursor:false}:{monitor_id:itemValue,capture_cursor:false};
     msg.textContent='Preparing a local preview…';
     item=await obs.call('CreateInput',{...sc,inputName:sourceName,inputKind,inputSettings,sceneItemEnabled:false});
     if(!active(obs)||rev!==request||card.hidden)return;
     const {inputSettings:actual}=await obs.call('GetInputSettings',{inputName:sourceName});
     if(win?(actual.priority!==1||actual.window!==itemValue):actual.monitor_id!==itemValue)throw Error('Could not verify this source.');
     await signal(sourceName);
     for(const delay of [380,380,550,750]){
       await new Promise(r=>setTimeout(r,delay));
       if(!active(obs)||rev!==request||card.hidden)return;
       const r=await obs.call('GetSourceScreenshot',{sourceName,imageWidth:320,imageFormat:'jpg',imageCompressionQuality:76}).catch(()=>null);
       if(!r?.imageData||rev!==request)continue;
       const img=new Image();img.alt='Selected source preview';img.src=r.imageData;
       element.firstElementChild.replaceWith(img);
       msg.textContent='Local still only. Select another source to compare.';
       return;
     }
     throw Error('Preview unavailable. Restore the window or check capture permissions.');
   }catch(e){if(rev===request)msg.textContent=e.message}
   finally{
     if(item&&active(obs)){
       await signal('').catch(()=>{});
       await obs.call('RemoveSceneItem',{...sc,sceneItemId:item.sceneItemId}).catch(()=>{msg.textContent='Remove the hidden Obimo preview item in OBS.'});
     }
     busy=false;
   }
 };
 function assertCurrent(sel){
   if(!active(sel.obs)||card.hidden||!list.contains(sel.element)||JSON.stringify(sel.sc)!==JSON.stringify(stScn()))
     throw Error('Scene changed. Refresh the list.');
 }
 async function verifySelection(sel,probe){
   const win=sel.type==='windows',key=win?'window':'monitor_id';
   const entries=await property(sel.obs,probe,key);
   assertCurrent(sel);
   if(!entries.some(p=>p.itemValue===sel.itemValue))throw Error('Source closed or renamed. Choose an open source.');
   // OBS title priority can also match a different app with the same title.
   if(win){
     const title=value=>String(value).split(':').slice(0,-2).join(':').toLowerCase();
     if(entries.filter(p=>title(p.itemValue)===title(sel.itemValue)).length>1)
       throw Error('Several windows have the same title. Rename or close one before sharing.');
   }
 }
 async function resolve(sel){
   const {obs,sc,inputKind,itemValue,type}=sel;
   if(sel.input)return sel.input;
   const win=type==='windows',key=win?'window':'monitor_id';
   const inputs=(await obs.call('GetInputList')).inputs;
   assertCurrent(sel);
   let check,probe;
   for(const item of inputs.filter(i=>i.inputKind===inputKind)){
     const {inputSettings:v}=await obs.call('GetInputSettings',{inputName:item.inputName});
     probe=item.inputName;
     if(v[key]===itemValue&&(!win||(v.priority===1&&!v.capture_audio))){check=probe;break}
   }
   assertCurrent(sel);
   if(probe)await verifySelection(sel,probe);
   if(check)return check;
   const base='Obimo · '+(win?sel.exe.replace(/[^a-z0-9 ._-]/gi,'').slice(0,40)||'Window':'Display');
   let inputName=base,n=1;while(inputs.some(i=>i.inputName===inputName))inputName=base+' '+(++n);
   const inputSettings=win?{window:itemValue,priority:1,cursor:true,capture_audio:false,client_area:true}:{monitor_id:itemValue,capture_cursor:true};
   if(!active(obs))throw Error('Studio disconnected.');
   const {sceneItemId}=await obs.call('CreateInput',{...sc,inputName,inputKind,inputSettings,sceneItemEnabled:false});
   try{
     const v=(await obs.call('GetInputSettings',{inputName})).inputSettings;
     if(v[key]!==itemValue||(win&&(v.priority!==1||v.capture_audio)))throw Error('Source unavailable. Refresh the list.');
     await verifySelection(sel,inputName);
     await obs.call('SetSceneItemLocked',{...sc,sceneItemId,sceneItemLocked:true});
   }catch(e){if(active(obs))await obs.call('RemoveSceneItem',{...sc,sceneItemId});throw e}
   sel.createdId=sceneItemId;
   return inputName;
 }
 async function share(selected){
   if(!selected||busy||sample)return;
   const sel=selected,obs=sel.obs;
   busy=true;msg.textContent='Switching source…';
   try{
     assertCurrent(sel);
     const name=await resolve(sel);
     assertCurrent(sel);
     await loadSources();
     assertCurrent(sel);
     if(!S.screens.some(i=>i.inputName===name))throw Error('Source no longer available.');
     if(stReady&&S.screenHidden)throw Error('Show the screen in OBS → '+S.screenHidden+' before switching.');
     if(!sel.input)await verifySelection(sel,name);
     await pickSource(false,name);
     await loadSources();
     if(stReady){
       const actual=await obs.call('GetSceneItemList',{sceneName:ST_SCR});
       if(!actual.sceneItems.some(i=>i.sourceName===name&&i.sceneItemEnabled))throw Error('Source switch failed. Refresh and try again.');
       if(stKind(ST.layout)==='cam'){
         switchLayout('bubble');stRender();await stPush();
       }
       await stHereSync();
       stStageShot(120);
     }
     delete sel.createdId;
     if(stReady)card.hidden=true;
     else msg.textContent='Source selected. Finish setting up Studio below.';
     if(!sceneEnabled&&stReady)toast('Source selected. Turn on Studio in this scene.');

   }catch(e){
     msg.textContent=e.message;
     if(sel.createdId!=null&&active(obs)){
       await obs.call('RemoveSceneItem',{...sel.sc,sceneItemId:sel.createdId}).catch(()=>{});
       delete sel.createdId;
     }
   }finally{busy=false}
 }
 window.closeSharePicker=()=>{
   kind='windows';request++;reading=false;lastList='';list.replaceChildren();search.value='';
 };
 new MutationObserver(()=>{
   if(card.hidden)window.closeSharePicker();
   else if((sample||S.connected)&&card.dataset.mode!=='camera'){window.refreshCaptureState();refresh()}
 }).observe(card,{attributes:true,attributeFilter:['hidden']});
 for(const b of panel.querySelectorAll('[data-kind]'))b.onclick=()=>{if(!busy){kind=b.dataset.kind;refresh()}};
 search.oninput=filter;$('refreshShare').onclick=()=>refresh();
 return type=>{
   if(busy)return;
   const opening=card.hidden;
   if(opening){kind=type;showSources(true);if(sample)card.querySelector(".col").hidden=false;}
   queueMicrotask(()=>{
     if(card.hidden)return;
     if(!opening){kind=type;refresh()}
     panel.scrollIntoView({block:'nearest'});
     search.focus({preventScroll:true});
   });
 };
}
