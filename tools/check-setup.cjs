// The installer: builds it, tests its file work, then clicks through every screen on a made-up OBS. Windows only.
const {spawnSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'obimo-setup-')),pictures=process.argv[2]||path.join(dir,'pictures');
const run=(file,args,what)=>{const r=spawnSync(file,args,{encoding:'utf8',timeout:90000});if(r.status!==0)throw Error(what+' ('+r.status+')\n'+(r.stdout||'')+(r.stderr||''))};
try{
 run('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(root,'studio-setup','build.ps1'),'-Out',dir,'-Check'],'Build');
 const exe=path.join(dir,'Obimo-Setup.exe');
 run(exe,['/selftest'],'File work');run(exe,['/flow',pictures],'Every screen');
 console.log('PASS installer: no OBS, old OBS, first run, close, install, update, problem, remove. '+fs.readdirSync(pictures).length+' pictures.');
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
