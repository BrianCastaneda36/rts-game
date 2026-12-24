import sys,json
sys.path.insert(0,'/workspace/qa/step26_playtest')
import lib
lib.S='/workspace/ui_pause_kit/measure'
from playwright.sync_api import sync_playwright
CSS=open('/workspace/ui_pause_kit/starfall_overlay.css').read()
JS="""()=>{const R=e=>{const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)]};
 const q=s=>document.querySelector(s),pb=[...document.querySelectorAll('#sidebar .pbtn')];
 const nm=pb.map(b=>b.querySelector('.name')).filter(Boolean);
 const trunc=nm.filter(n=>n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1).map(n=>n.textContent.trim());
 const fs=s=>{const e=q(s);return e?getComputedStyle(e).fontSize:null};
 const sp=q('#selPanel'),si=q('#selinfo');
 return {vw:innerWidth,vh:innerHeight,u:getComputedStyle(document.documentElement).getPropertyValue('--u').trim(),uPx:parseFloat(getComputedStyle(q('#mmPanel')).width)/300,
  btn:[+pb[0].getBoundingClientRect().width.toFixed(1),+pb[0].getBoundingClientRect().height.toFixed(1)],cols:getComputedStyle(q('#sidebar .grid')).gridTemplateColumns.split(' ').length,
  nameFs:getComputedStyle(nm[0]).fontSize,costFs:fs('.pbtn .cost'),hdrFs:fs('#sidebar .hdr'),resFs:fs('#res'),ageFs:fs('#ageName'),selFs:fs('#selinfo'),
  sidebar:R(q('#sidebar')),sbScroll:[q('#sidebar').scrollHeight,q('#sidebar').clientHeight],sel:R(sp),selOverflow:[si.scrollHeight,si.clientHeight],mm:R(q('#mmPanel')),nTrunc:trunc.length,trunc:trunc.slice(0,12)}}"""
runs=[(1366,768,'BlueAvian','avian'),(1366,768,'Mantis','mantis'),(1920,1080,'BlueAvian','avian'),(1600,900,'Reptilian','rept'),(1280,720,'Nordic','nordic')]
res={}
with sync_playwright() as pw:
  for W,H,race,tag in runs:
    s=lib.Sess(pw,f'k{W}_{tag}',vw=W,vh=H)
    try:
        s.open('?fast=1'); s.start(race,1); s.page.wait_for_timeout(3500)
        # selected unit
        try: s.page.mouse.click(int(W*0.66),int(H*0.67)); s.page.wait_for_timeout(500)
        except Exception as e: print('click',e)
        before=s.ev(JS); s.shot('before')
        s.page.add_style_tag(content=CSS); s.page.wait_for_timeout(600)
        after=s.ev(JS); s.shot('after')
        res[f'{W}x{H}_{tag}']={'before':before,'after':after}; print(W,H,tag,json.dumps(before),'\n  ->',json.dumps(after),flush=True)
    finally: s.close()
  json.dump(res,open('overlay_hud_check.json','w'),indent=1)
