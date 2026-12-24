import sys,json
sys.path.insert(0,'/workspace/qa/step26_playtest')
import lib
lib.S='/workspace/ui_pause_kit/measure'
from playwright.sync_api import sync_playwright
JS="""([s,cols,extra])=>{
 let st=document.getElementById('__x'); if(!st){st=document.createElement('style');st.id='__x';document.head.appendChild(st)}
 st.textContent=extra||'';
 document.documentElement.style.setProperty('--s',s);
 if(cols) st.textContent+=`@media(min-width:901px){#sidebar .grid{grid-template-columns:repeat(${cols},1fr)!important}}`;
 const R=e=>{const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)]};
 const q=sel=>document.querySelector(sel);
 const sb=q('#sidebar'),sp=q('#selPanel'),mm=q('#mmPanel'),pb=[...document.querySelectorAll('#sidebar .pbtn')];
 const names=pb.map(b=>b.querySelector('.name')).filter(Boolean);
 return {s,cols,vw:innerWidth,vh:innerHeight,sidebar:R(sb),sbScroll:[sb.scrollHeight,sb.clientHeight],sel:R(sp),mm:R(mm),
  btn:pb.length?[+pb[0].getBoundingClientRect().width.toFixed(1),+pb[0].getBoundingClientRect().height.toFixed(1)]:null,nb:pb.length,
  nameFs:names[0]&&getComputedStyle(names[0]).fontSize,
  hdr:getComputedStyle(q('#sidebar .hdr')).fontSize, fsxs:getComputedStyle(document.documentElement).getPropertyValue('--fs-xs')}}"""
with sync_playwright() as pw:
    s=lib.Sess(pw,'m2',vw=1366,vh=768)
    try:
        s.open('?fast=1'); s.start('BlueAvian',1)
        s.page.wait_for_timeout(3000)
        out=[]
        for sc,cols in [(0.711,0),(0.8,0),(0.91,0),(0.91,5),(1.0,5),(0.86,5)]:
            o=s.ev(JS,[str(sc),cols,'']); out.append(o); print(json.dumps(o))
            s.shot(f's{int(sc*100)}_c{cols}')
        json.dump(out,open('scale_sweep_1366.json','w'),indent=1)
    finally: s.close()
