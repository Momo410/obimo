// Exercise real V5 handlers in a clean browser with no network or OBS session.
const assert = require('node:assert/strict');
const {readFileSync, existsSync} = require('node:fs');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const root = resolve(__dirname, '..');

async function run() {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:360, height:700}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, route => route.abort());
    await page.addInitScript(() => {
      window.WebSocket = class { constructor() { throw new Error('Unexpected network connection'); } };
    });
    await page.goto(pathToFileURL(resolve(root,'obimo.html')).href + '?preview');
    await page.waitForSelector('#stTypes [data-k="bubble"]', {timeout:4000});
    const report = await page.evaluate(async () => {
      if (S.connected) throw new Error('Expected offline preview');
      function check(ok, msg) { if (!ok) throw new Error(msg); }
      const click = (id,v) => document.querySelector('#'+id+' [data-v="'+v+'"]').click();
      const layers = (W,H) => {
        const g = stGeom(ST,W,H);
        return [g.scr && stLayer(g.scr,false), g.cam && stLayer(g.cam,true)];
      };
      const variants = ST_TYPES.flatMap(([k]) => (ST_VARS[k] || [[k]]).map(([v]) => v));
      const corners = {};
      let pairs = 0;
      ST.tab = 'style';
      ST.layout = 'bubble';
      for (const [key] of ST_CORNERS) {
        click('stCorners',key);
        check($('stRadiusRow').hidden === ['square','squircle'].includes(key), key+' radius visibility');
        corners[key] = [1080,2160].map(h => layers(h*16/9,h)[0].radius);
        for (const variant of variants) {
          ST.layout = variant;
          const small = layers(1920,1080), large = layers(3840,2160);
          for (const [i, layer] of small.entries()) {
            if (!layer) continue;
            for (const field of ['x','y','w','h','qw','radius']) {
              check(Math.abs(2*layer[field] - large[i][field]) < 1e-6, variant+' '+key+' '+field);
            }
            for (const field of ['curv','feather','shadow','shadow_s','shadow_d','shadow_k']) {
              check(layer[field] === large[i][field], variant+' '+key+' '+field);
            }
            pairs++;
          }
        }
        ST.layout = 'bubble';
      }

      ST.tab = 'style';
      stRender();
      for (const [name,,preset] of ST_STYLES) {
        click('stStyles',name);
        for (const h of [1080,2160]) for (const layer of layers(h*16/9,h)) {
          check(layer.shadow === preset.shadow && layer.shadow_s === preset.shadowS/100 &&
                layer.shadow_k === preset.shadowK/100 && layer.shadow_d === preset.shadowD/100, name+' shadow');
          check(layer.border === (preset.border === 'solid' ? 'solid-'+preset.solidDir : preset.border), name+' border');
        }
      }
      click('stStyles','soft');
      Object.assign(ST,{shadowS:180,shadowK:75,shadowD:45,shadowColor:'#335566'});
      stRender();
      for (const value of ['subtle','none','deep','deep']) {
        click('stShadow',value);
        const l = layers(1920,1080)[0];
        check(l.shadow === value && l.shadow_s === 1.8 && l.shadow_k === .75 &&
              l.shadow_d === .45 && l.shadow_color === hexToObs('#335566'), value+' reset a custom shadow');
      }
      stReset(['shadow']);
      check(ST.shadow === 'subtle' && ST.shadowD === 100 && ST.shadowColor === '#000000','shadow reset');
      ST.layout = 'screen-full';
      check(layers(1920,1080)[0].shadow === 'none','full bleed shadow');
      stReset(['bg']);
      await bgWork;
      check(ST.layout === 'screen' && layers(1920,1080)[0].w < 1920,'background reset still covered');

      const items = [ST_BG.color, ST_BG.image, ST_BG.video, ST_AMB].map((sourceName,sceneItemId) =>
        ({sourceName,sceneItemId,sceneItemEnabled:false}));
      const writes = [];
      const obs = {call:async (type,d) => {
        if (type === 'GetSceneItemList') return {sceneItems:items};
        if (type === 'SetSceneItemEnabled') items[d.sceneItemId].sceneItemEnabled = d.sceneItemEnabled;
        if (type === 'SetSceneItemTransform') items[d.sceneItemId].transform = d.sceneItemTransform;
        writes.push({type,...d});
        return {};
      }};
      S.obs = obs;
      S.connected = stReady = true;
      const media = Object.values(ST_LIB).flat().filter(x=>!isAbs(x.file)).map(x=>absPath(x.file));
      try {
        for (const height of [1080,2160]) {
          S.MW = height*16/9;
          S.MH = height;
          for (const [type,id] of [['color',0],['gradient',1],['video',2],['image',1],['ambient',3],['color',0]]) {
            items[id].sceneItemEnabled = false;
            items[id].transform = null;
            writes.length = 0;
            ST.bg = {type,color:'#335566',file:ST_LIB[type+'s']?.[0].file || ''};
            await stApplyBg();
            for (const it of items) {
              check(it.sceneItemEnabled === (it.sceneItemId===0 || it.sceneItemId===id), type+' visibility');
            }
            const tr = items[id].transform;
            check(tr?.boundsWidth === S.MW && tr.boundsHeight === height, type+' dimensions');
            check(tr.boundsType === ([1,2].includes(id) ? 'OBS_BOUNDS_SCALE_OUTER':'OBS_BOUNDS_STRETCH'), type+' bounds');
            const update = writes.find(w=>w.inputName === items[id].sourceName)?.inputSettings;
            if (id === 0) check(update?.color === hexToObs('#335566'),'background colour');
            if (id === 1) check(update?.file === absPath(ST.bg.file),'image path');
            if (id === 2) check(update?.local_file === absPath(ST.bg.file) && update.looping,'video path');
            if (id === 3) check(writes.some(w=>w.sourceName === ST_AMB && w.filterSettings?.mode === 'ambient'),'ambient filter');
          }
        }
        items.pop();
        ST.bg.type = 'ambient';
        writes.length = 0;
        const error = await stApplyBg().then(()=>'',e=>e.message);
        check(error.includes(ST_AMB) && writes.length===0,'missing source was silently accepted');
        ST.bg.type = 'color';
        await stApplyBg();
        check(writes.length>0,'background queue did not recover');
      } finally {
        S.connected = stReady = false;
        S.obs = null;
      }
      return {layouts:variants.length,pairs,corners,styles:ST_STYLES.length,media};
    });
    assert.deepEqual(errors,[]);
    assert.deepEqual(report.corners.smooth,[32,64]);
    assert.deepEqual(report.corners.compact,[14.4,28.8]);
    assert.deepEqual(report.corners.squircle,[486,972]);
    for (const file of report.media) assert.ok(existsSync(file),'Missing bundled asset '+file);
    assert.ok(report.media.length >= 18);
    // Static contract only. OBS is needed for native GPU readback.
    const shader = readFileSync(resolve(root,'obimo.lua'),'utf8');
    for (const i of [1,2]) assert.ok(shader.includes('sh['+i+'][1] * u * sd,'),'shadow distance '+i);
    console.log({...report,media:report.media.length,backgrounds:'5 modes, 2 resolutions, missing-source recovery'});
  } finally {
    await browser.close();
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
