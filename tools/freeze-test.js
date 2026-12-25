#!/usr/bin/env node
/*
  freeze-test: checks OBS keeps drawing while the camera is moved from another
  thread (the case that deadlocked OBS when two Obimo Lua filters shared a script).

    node tools/freeze-test.js [seconds=20]

  For every item in the Studio's helper scenes ("Studio: ..."), and the Studio item in your scenes, it re-sends the item's own position (nothing
  visibly moves) and reads it back, as fast as OBS answers. Passes when OBS
  drew ~60 frames per second the whole time and still draws afterwards.
*/
"use strict";
const path = require("path");
const { connect } = require(path.join(__dirname, "obs-cli.js"));

(async () => {
  const secs = Number(process.argv[2] || 20);
  const o = await connect();
  const frames = async () => (await o.call("GetStats")).renderTotalFrames;
  const fps = (await o.call("GetVideoSettings")).fpsNumerator / (await o.call("GetVideoSettings")).fpsDenominator;
  const targets = [];
  for (const s of (await o.call("GetSceneList")).scenes) {
    const helper = s.sceneName.startsWith("Studio: ");
    for (const it of (await o.call("GetSceneItemList", { sceneUuid: s.sceneUuid })).sceneItems)
      if (helper || it.sourceName.startsWith("Studio: ")) targets.push({ sceneUuid: s.sceneUuid, label: `${s.sceneName} / ${it.sourceName}`, id: it.sceneItemId, t: it.sceneItemTransform });
  }
  if (!targets.length) { console.log("No Studio found: press Set up Studio in the panel first."); o.close(); return; }
  console.log(`Moving ${targets.length} item(s) for ${secs} s:\n  ` + targets.map((t) => t.label).join("\n  "));
  const f0 = await frames(), t0 = Date.now(); let n = 0;
  while (Date.now() - t0 < secs * 1000) {
    for (const t of targets) {
      await o.call("SetSceneItemTransform", { sceneUuid: t.sceneUuid, sceneItemId: t.id, sceneItemTransform: { positionX: t.t.positionX, positionY: t.t.positionY } });
      await o.call("GetSceneItemTransform", { sceneUuid: t.sceneUuid, sceneItemId: t.id });
      n += 2;
    }
  }
  const f1 = await frames(); await new Promise((r) => setTimeout(r, 1000)); const f2 = await frames();
  const drawn = f1 - f0, expected = Math.round(fps * (Date.now() - 1000 - t0) / 1000);
  const ok = drawn >= expected * 0.9 && f2 > f1;
  console.log(`${n} requests | frames drawn ${drawn} of ~${expected} | still drawing: ${f2 > f1}`);
  console.log(ok ? "PASS" : "FAIL: OBS stopped drawing (likely a deadlock)");
  o.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
