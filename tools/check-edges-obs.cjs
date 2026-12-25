// Synthetic OBS only. Requires Node 22+, Python with Pillow, and a private
// qa-only-connection.js (JSON) for the standalone Beta QA profile on 53340.
// node tools/check-edges-obs.cjs --synthetic-only [--disarm-fixture]
// No recording or file exports. Only --disarm-fixture removes the QA camera filter.
'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { basename } = require('node:path');
const { execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { connect } = require('./obs-cli');

const sourceName = 'Color camera test';
let filterName = 'Obimo';      // or the name used up to 6.2
const cameraFile = filterName + ' · Camera file';

// Read native screenshot alpha, including four reflected corner patches,
// the center of a flat edge, and samples below the lower edge of the card.
function measure(data, scale) {
  const code = `
import sys, json, io, base64
from PIL import Image
u = int(sys.argv[1])
im = Image.open(io.BytesIO(base64.b64decode(sys.stdin.buffer.read())))
assert im.size == (1920*u, 1080*u) and 'A' in im.getbands()
a = im.getchannel('A').load()
w,h = im.size
x,y = 240*u,135*u
r = 32*u
def corner(fx,fy):
    return [a[w-1-i if fx else i,h-1-j if fy else j]
            for i in range(x-3*u,x+r) for j in range(y-3*u,y+r)]
corners = [corner(fx,fy) for fx in (0,1) for fy in (0,1)]
print(json.dumps(dict(
    edge=[a[w//2,j] for j in range(y-4*u,y+4*u)],
    cornerCounts=[sum(0<v<255 for v in patch) for patch in corners],
    cornerDiff=max(max(p)-min(p) for p in zip(*corners)),
    shadow=[a[w//2,h-y+i*u] for i in (5,10,20,32,44)],
)))
`;
  return JSON.parse(execFileSync('python', ['-c', code, String(scale)], {
    input: data.split(',')[1], encoding: 'utf8'
  }));
}

// The two subtle-shadow layers use independent offsets (14 and 1 px).
// Their spread and blur scale with softness. Compare to the shader at
// pixel centers, allowing for GPU and PNG rounding.
function expectedShadow(scale, softness, distance) {
  return [5,10,20,32,44].map(sample => {
    const d = sample + .5 / scale;
    const layer = (dy, sigma, spread, k) =>
      k / (1 + Math.exp(1.7 * (d - dy * distance - spread * softness) / (sigma * softness)));
    return Math.round(255 * (1 - (1 - layer(14,22,-6,.34)) * (1 - layer(1,3,0,.1))));
  });
}

async function run() {
  const file = process.env.OBS_CONN;
  assert.ok(process.argv.includes('--synthetic-only') && file && basename(file) === 'qa-only-connection.js');
  const cfg = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  assert.ok(cfg.auth && cfg.enabled && cfg.found && cfg.port === 53340 && cfg.password);
  const obs = await connect();
  const call = (type, args) => obs.call(type, args);
  const input = { inputName: sourceName };
  const ref = { sourceName, filterName };
  const setFilter = filterSettings => call('SetSourceFilterSettings', { ...ref, filterSettings, overlay: false });
  const setInput = inputSettings => call('SetInputSettings', { ...input, inputSettings, overlay: false });
  async function guard() {
    assert.equal((await call('GetProfileList')).currentProfileName, 'Beta QA');
    assert.equal((await call('GetSceneCollectionList')).currentSceneCollectionName, 'Beta QA');
    assert.equal((await call('GetCurrentProgramScene')).currentProgramSceneName, 'Synthetic');
    const {inputs} = await call('GetInputList');
    assert.equal(inputs.length, 1);
    assert.equal(inputs[0].inputName, sourceName);
    assert.equal(inputs[0].inputKind, 'color_source_v3');
    for (const type of ['GetStreamStatus', 'GetRecordStatus']) assert.equal((await call(type)).outputActive, false);
  }
  try {
    await guard();
    const video = await call('GetVideoSettings');
    assert.deepEqual([video.baseWidth,video.baseHeight,video.outputWidth,video.outputHeight,video.fpsNumerator,video.fpsDenominator],
      [3840,2160,3840,2160,60,1]);
    const { inputSettings } = await call('GetInputSettings', input);
    const { filters } = await call('GetSourceFilterList', {sourceName});
    if (!filters.some(f => f.filterName === filterName)) filterName = filters.find(f => f.filterKind === 'obimo_frame_filter')?.filterName;
    const original = filters.find(f => f.filterName === filterName);
    assert.ok(original?.filterEnabled && original.filterKind === 'obimo_frame_filter');
    const rec = filters.find(f => f.filterKind === 'source_record_filter');
    if (rec) {
      assert.ok(process.argv.includes('--disarm-fixture'), 'Explicit --disarm-fixture required');
      assert.equal(rec.filterName, cameraFile);
      await guard();
      await call('RemoveSourceFilter', {sourceName, filterName: cameraFile});
    }
    try {
      for (const u of [1,2]) {
        await guard();
        const width = 1920*u, height = 1080*u;
        await call('SetVideoSettings', {...video, baseWidth:width, baseHeight:height, outputWidth:width, outputHeight:height});
        const v = await call('GetVideoSettings');
        assert.deepEqual([v.baseWidth,v.baseHeight,v.outputWidth,v.outputHeight], [width,height,width,height]);
        await setInput({...inputSettings, width, height});
        for (const [softness, distance] of [[0,0],[.5,1],[2,1],[1,2]]) {
          await setFilter({mode:'frame', show:true, anim:false, x:240*u, y:135*u, w:1440*u, h:810*u,
            radius:32*u, curv:2.5, feather:.25, border:'none', shadow:softness ? 'subtle' : 'none',
            shadow_k:1, shadow_d:distance, shadow_s:softness || 1});
          await delay(220);
          const {imageData} = await call('GetSourceScreenshot', {sourceName,imageFormat:'png'});
          const m = measure(imageData, u);
          if (!softness) {
            console.log(height, 'mask', m);
            assert.equal(m.edge.filter(v=>v>0 && v<255).length, 2*u);
            assert.deepEqual(m.edge, [...m.edge].sort((a,b)=>a-b));
            assert.ok(m.cornerCounts.every(n=>n>30*u*u));
            assert.ok(m.cornerDiff <= 3);
            assert.ok(m.shadow.every(n=>n===0));
          } else {
            const expected = expectedShadow(u, softness, distance);
            console.log(height, {softness, distance, actual:m.shadow, expected});
            assert.ok(m.shadow.every((n,i)=>Math.abs(n-expected[i])<=2), 'Shadow displacement differs from the fixed-offset model');
          }
        }
      }
    } finally {
      await guard();
      try { await call('SetVideoSettings', video); }
      finally {
        try { await setInput(inputSettings); }
        finally { await setFilter(original.filterSettings); }
      }
      assert.deepEqual(await call('GetVideoSettings'), video);
      assert.deepEqual((await call('GetInputSettings', input)).inputSettings, inputSettings);
      assert.deepEqual((await call('GetSourceFilter', ref)).filterSettings, original.filterSettings);
      console.log('Restored original 4K60 profile, color input and Studio filter.');
    }
  } finally {
    obs.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
