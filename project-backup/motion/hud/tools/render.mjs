// Deterministic frame-stepped render: seek the paused GSAP timeline per frame, screenshot, pipe to ffmpeg.
import puppeteer from 'puppeteer-core'; import { spawn } from 'node:child_process'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT='/workspace/motion/hud', FPS=30; const OUT=process.argv[2]||'/workspace/cutscenes/UI_HUD_MotionPreview_01.mp4';
const only=process.argv[3]; // optional comma list of seconds -> write PNG stills instead of video
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.json':'application/json','.ttf':'font/ttf','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{ const f=path.join(ROOT,decodeURIComponent(q.url.split('?')[0])); fs.readFile(f,(e,d)=>{ if(e){r.writeHead(404);r.end();return;} r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'}); r.end(d); }); }).listen(0,'127.0.0.1'); await new Promise(r=>srv.once('listening',r)); const PORT=srv.address().port;
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--force-device-scale-factor=1','--hide-scrollbars','--font-render-hinting=none','--disable-lcd-text']});
const p=await b.newPage(); await p.setViewport({width:1920,height:1080,deviceScaleFactor:1});
p.on('console',m=>console.log('[page]',m.text())); p.on('pageerror',e=>console.log('[err]',e.message));
await p.goto(`http://127.0.0.1:${PORT}/index.html`,{waitUntil:'networkidle0'}); await p.waitForFunction('window.READY===true',{timeout:30000});
const dur=await p.evaluate('window.DURATION'); const N=Math.round(dur*FPS);
const shot=async t=>{ await p.evaluate(t=>{ window.seekTo(t); return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); },t); return p.screenshot({type:'png',clip:{x:0,y:0,width:1920,height:1080},optimizeForSpeed:true}); };
if(only){ for(const s of only.split(',')){ fs.writeFileSync(`${OUT}_${s}.png`, await shot(+s)); } }
else {
  const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(FPS),'-c:v','png','-i','-','-c:v','libx264','-preset','medium','-crf','18','-pix_fmt','yuv420p','-r',String(FPS),'-movflags','+faststart','-an','-threads','2',OUT],{stdio:['pipe','inherit','inherit']});
  for(let i=0;i<N;i++){ const buf=await shot(i/FPS); if(!ff.stdin.write(buf)) await new Promise(r=>ff.stdin.once('drain',r)); if(i%30===0) console.log('frame',i,'/',N); }
  ff.stdin.end(); await new Promise(r=>ff.on('close',r)); console.log('done',OUT,N,'frames');
}
await b.close(); srv.close();
