#!/usr/bin/env node
/*
  obs-cli: talk to OBS through obs-websocket v5 from the command line.
  Uses the connection info obimo.lua writes (obimo-connection.js), so no
  password is typed or printed.

    node obs-cli.js call <RequestType> ['{"json":"data"}']
    node obs-cli.js shot <sourceName> <out.png> [width]          full-res PNG of a source
    node obs-cli.js burst <sourceName> <outDir> <count> [gapMs]  several PNGs in a row

  Env: OBS_CONN = path to obimo-connection.js
       (default: the one in the folder above this one)
*/
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");

function loadConn() {
  const p = process.env.OBS_CONN || path.join(__dirname, "..", "obimo-connection.js");
  const txt = fs.readFileSync(p, "utf8");
  const json = txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1);
  const c = JSON.parse(json);
  if (!c.found) throw new Error("obimo-connection.js says the WebSocket config was not found");
  if (!c.enabled) throw new Error("The OBS WebSocket server is turned off (Tools > WebSocket Server Settings)");
  return c;
}
const b64sha = (s) => crypto.createHash("sha256").update(s).digest("base64");

function connect(opts = {}) {   // opts.events: obs-websocket event mask (1 = General, for CustomEvent)
  const c = loadConn();
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${c.port || 4455}`);
    let id = 0; const pending = new Map(); const handlers = {};
    const t = setTimeout(() => reject(new Error("timeout connecting to OBS")), 6000);
    ws.onerror = () => reject(new Error("can't reach OBS WebSocket"));
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.op === 0) {
        const d = { rpcVersion: 1, eventSubscriptions: opts.events || 0 };
        if (m.d.authentication) d.authentication = b64sha(b64sha((c.password || "") + m.d.authentication.salt) + m.d.authentication.challenge);
        ws.send(JSON.stringify({ op: 1, d }));
      } else if (m.op === 2) {
        clearTimeout(t);
        resolve({
          call(type, data) {
            return new Promise((res, rej) => {
              const rid = "c" + (++id); pending.set(rid, { res, rej });
              ws.send(JSON.stringify({ op: 6, d: { requestType: type, requestId: rid, requestData: data } }));
            });
          },
          on(ev, fn) { (handlers[ev] ||= []).push(fn); },
          close() { ws.close(); },
        });
      } else if (m.op === 5) {
        (handlers[m.d.eventType] || []).forEach((fn) => fn(m.d.eventData || {}));
      } else if (m.op === 7) {
        const p = pending.get(m.d.requestId); if (!p) return; pending.delete(m.d.requestId);
        m.d.requestStatus.result ? p.res(m.d.responseData || {}) : p.rej(new Error(`${m.d.requestType}: ${m.d.requestStatus.comment || m.d.requestStatus.code}`));
      }
    };
    ws.onclose = (ev) => { if (ev.code === 4009) reject(new Error("wrong password")); };
  });
}

async function shot(obs, source, out, width) {
  const req = { sourceName: source, imageFormat: "png" };
  if (width) req.imageWidth = Number(width);
  const r = await obs.call("GetSourceScreenshot", req);
  const data = r.imageData.replace(/^data:image\/\w+;base64,/, "");
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, Buffer.from(data, "base64"));
  return out;
}

module.exports = { connect, shot };
if (require.main === module) (async () => {
  const [cmd, a, b, c, d] = process.argv.slice(2);
  const obs = await connect();
  try {
    if (cmd === "call") {
      // data as JSON, or as key=value pairs (value parsed as JSON when it can be)
      const rest = process.argv.slice(4);
      let data;
      if (rest.length === 1 && rest[0].trim().startsWith("{")) data = JSON.parse(rest[0]);
      else if (rest.length) {
        data = {};
        for (const kv of rest) { const i = kv.indexOf("="); const k = kv.slice(0, i), v = kv.slice(i + 1);
          if (/Name$|^parameterValue$/.test(k)) { data[k] = v; continue; }   // names and profile values stay text, even "10920"
          try { data[k] = JSON.parse(v); } catch { data[k] = v; } }
      }
      const r = await obs.call(a, data);
      if (r.imageData) r.imageData = `<${r.imageData.length} chars>`;
      console.log(JSON.stringify(r, null, 2));
    } else if (cmd === "shot") {
      console.log(await shot(obs, a, b, c));
    } else if (cmd === "burst") {
      const n = Number(c || 5), gap = Number(d || 250);
      for (let i = 0; i < n; i++) {
        const t0 = Date.now();
        console.log(await shot(obs, a, path.join(b, `frame_${String(i).padStart(2, "0")}.png`)));
        const wait = gap - (Date.now() - t0); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      }
    } else {
      console.log("usage: obs-cli.js call <Request> [json] | shot <source> <out.png> [width] | burst <source> <dir> <n> [gapMs]");
    }
  } finally { obs.close(); }
})().catch((e) => { console.error("error:", e.message); process.exit(1); });
