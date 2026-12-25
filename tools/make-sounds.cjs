// The installer's three small sounds, made here in code: studio-setup/press.wav, release.wav and ready.wav. Press and release are
// the click of the Obimo website, cut in two. Run it again only to change them: node tools/make-sounds.cjs
const {chromium}=require('playwright-core'),fs=require('node:fs'),path=require('node:path');
const RATE=48000,out=process.argv[2]||path.join(__dirname,'..','studio-setup');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const page=await browser.newPage();
  const all=await page.evaluate(async RATE=>{
   let seed=7;const random=()=>((seed=seed*16807%2147483647)-1)/2147483646;          // the same sound every time
   const make=async(seconds,play)=>{
    const ctx=new OfflineAudioContext(1,Math.ceil(seconds*RATE),RATE),buffer=ctx.createBuffer(1,RATE,RATE),data=buffer.getChannelData(0);let last=0;
    for(let i=0;i<data.length;i++){last=.55*last+.45*(random()*2-1);data[i]=last*1.6}
    const master=ctx.createGain();master.gain.value=.5;master.connect(ctx.destination);
    const hit=(at,hz,q,loud,ms)=>{const from=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();from.buffer=buffer;f.type='bandpass';f.frequency.value=hz;f.Q.value=q;
     g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(loud,at+.0008);g.gain.exponentialRampToValueAtTime(.0001,at+ms/1000);from.connect(f).connect(g).connect(master);from.start(at,random()*.8,ms/1000+.02)};
    const tone=(at,hz,to,loud,ms)=>{const from=ctx.createOscillator(),g=ctx.createGain();from.frequency.setValueAtTime(hz,at);from.frequency.exponentialRampToValueAtTime(to,at+ms/1000);
     g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(loud,at+.002);g.gain.exponentialRampToValueAtTime(.0001,at+ms/1000);from.connect(g).connect(master);from.start(at);from.stop(at+ms/1000+.02)};
    play(hit,tone);return Array.from((await ctx.startRendering()).getChannelData(0));
   };
   // A soft wooden note: the note itself, its high ring that is gone at once, and the touch of the mallet.
   const note=(hit,tone,at,hz,loud,ms)=>{tone(at,hz,hz,loud,ms);tone(at,hz*3.93,hz*3.93,loud*.22,ms*.22);hit(at,1900,1,loud*.5,14)};
   return{
    press:await make(.07,(hit,tone)=>{hit(.002,5600,.8,.8,16);hit(.002,2100,1.2,.3,24);tone(.002,240,170,.05,26)}),
    release:await make(.05,hit=>{hit(.002,6400,.8,.34,12);hit(.002,2600,1.2,.1,16)}),
    ready:await make(1.25,(hit,tone)=>{note(hit,tone,.004,659.26,.2,420);note(hit,tone,.115,830.61,.2,460);note(hit,tone,.23,987.77,.24,900)}),
   };
  },RATE);
  for(const [name,data] of Object.entries(all)){
   const wav=Buffer.alloc(44+data.length*2);wav.write('RIFF',0);wav.writeUInt32LE(36+data.length*2,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
   wav.writeUInt32LE(RATE,24);wav.writeUInt32LE(RATE*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(data.length*2,40);
   data.forEach((v,i)=>wav.writeInt16LE(Math.round(Math.max(-1,Math.min(1,v))*32767),44+i*2));
   fs.writeFileSync(path.join(out,name+'.wav'),wav);console.log(name,wav.length,'bytes, loudest',(20*Math.log10(Math.max(...data.map(Math.abs)))).toFixed(1),'dB, end',Math.abs(data.at(-1)).toFixed(5));
  }
 }finally{await browser.close()}
})();
