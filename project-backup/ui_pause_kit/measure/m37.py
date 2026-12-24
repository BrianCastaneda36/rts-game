import sys,json
sys.path.insert(0,'/workspace/qa/step26_playtest')
import lib
from playwright.sync_api import sync_playwright
lib.S='/workspace/ui_pause_kit/measure'
lib.BASE='http://localhost:8737/'
KIT=open('/workspace/ui_pause_kit/starfall_overlay.css').read()
JS="""()=>{const R=e=>{const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)]};
 const q=s=>document.querySelector(s),pb=[...document.querySelectorAll('#sidebar .pbtn')];
 const nm=pb.map(b=>b.querySelector('.name')).filter(Boolean);
 const trunc=nm.filter(n=>n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1).map(n=>n.textContent.trim());
 const fs=s=>{const e=q(s);return e?getComputedStyle(e).fontSize:null};
 const si=q('#selinfo'),sb=q('#sidebar');
 return {uPx:+(parseFloat(getComputedStyle(q('#mmPanel')).width)/300).toFixed(3),sbU:getComputedStyle(pb[0]).getPropertyValue('--u').trim(),
  btn:[+pb[0].getBoundingClientRect().width.toFixed(1),+pb[0].getBoundingClientRect().height.toFixed(1)],cols:getComputedStyle(q('#sidebar .grid')).gridTemplateColumns.split(' ').length,
  nameFs:getComputedStyle(nm[0]).fontSize,costFs:fs('.pbtn .cost'),hdrFs:fs('#sidebar .hdr'),
  sidebar:R(sb),sbScroll:[sb.scrollHeight,sb.clientHeight],sel:R(q('#selPanel')),selOverflow:[si.scrollHeight,si.clientHeight],mm:R(q('#mmPanel')),nTrunc:trunc.length,trunc:trunc.slice(0,12)}}"""
runs=[(1366,768,'BlueAvian','avian'),(1366,768,'Mantis','mantis'),(1600,900,'Reptilian','rept'),(1920,1080,'BlueAvian','avian')]
res={}
with sync_playwright() as pw:
  for W,H,race,tag in runs:
    s=lib.Sess(pw,f'v37_{W}_{tag}',vw=W,vh=H)
    try:
        s.open('?fast=1'); s.start(race,1); s.page.wait_for_timeout(3500)
        b=s.ev(JS); s.shot('before')
        s.page.add_style_tag(content=KIT); s.page.wait_for_timeout(700)
        a=s.ev(JS); s.shot('after')
        res[f'{W}x{H}_{tag}']={'v37':b,'v37+kit':a}; print(W,H,tag,'\n v37 ',json.dumps(b),'\n +kit',json.dumps(a),flush=True)
    except Exception as e: print('ERR',W,tag,e,flush=True)
    finally: s.close()
  json.dump(res,open('/workspace/ui_pause_kit/measure/v37_hud_check.json','w'),indent=1)
