// One version number everywhere, no old product names where users see them, and an installer list without gaps.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const {version}=JSON.parse(read('package.json'));
for(const [file,pattern] of [
 ['obimo.html',/const VERSION = "([^"]+)"/],
 ['obimo.lua',/local VERSION\s+= "([^"]+)"/],
 ['obimo-color.lua',/local VERSION\s*= "([^"]+)"/],
 ['studio-setup/Setup.cs',/AssemblyVersion\("([\d.]+)\.0"\)/]
])assert.equal(read(file).match(pattern)?.[1],version,file);

const html=read('obimo.html');
const seen=html.slice(html.indexOf('<body')).replace(/<script[\s\S]*?<\/script>/g,'').replace(/<!--[\s\S]*?-->/g,'')+html.match(/<title>.*<\/title>/)[0];
const words=[seen.replace(/<[^>]*>/g,' '),...[...seen.matchAll(/(?:title|aria-label|placeholder)="([^"]*)"/g)].map(m=>m[1])].join('\n');
assert.deepEqual(words.match(/\btuck|bubblecue|framenest|\bV5\b/ig)||[],[]);

const build=read('studio-setup/build.ps1').match(/\$names=@\((.*)\)/)[1],packed=[...build.matchAll(/'([^']+)'/g)].map(m=>m[1]);
for(const f of packed)assert.ok(fs.existsSync(path.join(root,f)),'Installer lists a missing file: '+f);
const used=[...html.matchAll(/(?:src|href)="([\w.-]+\.(?:js|css|svg))"/g),...read('studio.css').matchAll(/url\(([\w.-]+)\)/g)].map(m=>m[1]);
for(const f of used)assert.ok(packed.includes(f)||f==='obimo-connection.js'||!fs.existsSync(path.join(root,f))||['local-kit.js','my-backgrounds.js'].includes(f),'Installer leaves out '+f);
console.log('Version '+version+' everywhere, '+packed.length+' installer files present.');
