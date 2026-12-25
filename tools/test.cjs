// npm test: every check that needs no OBS session, several at a time. Uses installed Chrome and, for the filter, OBS's Lua engine.
const {spawn}=require('node:child_process'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const live=['beta-obs','displays','edges-obs','hotkeys-obs','live'];     // these talk to a running OBS: run them by hand, never on a working profile
const jobs=fs.readdirSync(__dirname).filter(f=>/^check-.*\.cjs$/.test(f)&&!live.includes(f.slice(6,-4))).map(f=>['node',f]);
jobs.push(['python','check-filter.py']);
let failed=0;
const run=([program,file])=>new Promise(done=>{
 let out='';
 const child=spawn(program==='node'?process.execPath:program,[path.join(__dirname,file)],{cwd:path.dirname(__dirname)});
 child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>out+=d);
 child.on('error',e=>{out+=e.message;finish(1)});child.on('close',finish);
 let over=false;
 function finish(code){if(over)return;over=true;if(code)failed++;console.log((code?'FAIL ':'ok   ')+file+(code?'\n'+out.trim().slice(0,1500):''));done()}
});
(async()=>{
 const worker=async()=>{for(let job;job=jobs.shift();)await run(job)};
 const atOnce=Math.max(2,Math.min(8,os.cpus().length>>1));
 await Promise.all(Array.from({length:atOnce},worker));
 console.log(failed?failed+' failed':'All passed');
 process.exitCode=failed?1:0;
})();
