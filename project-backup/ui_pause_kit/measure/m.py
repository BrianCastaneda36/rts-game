import sys,json
sys.path.insert(0,'/workspace/qa/step26_playtest')
import lib
lib.S='/workspace/ui_pause_kit/measure'
from playwright.sync_api import sync_playwright
W,H=int(sys.argv[1]),int(sys.argv[2])
JS="""()=>{const o={s:getComputedStyle(document.documentElement).getPropertyValue('--s'),vw:innerWidth,vh:innerHeight};
const q=(sel)=>{const e=document.querySelector(sel);if(!e)return null;const r=e.getBoundingClientRect(),c=getComputedStyle(e);return {w:+r.width.toFixed(1),h:+r.height.toFixed(1),fs:c.fontSize,ff:c.fontFamily.slice(0,20)}};
for(const k of ['#sidebar','#sidebar .pbtn','.pbtn .name','.pbtn .cost','#sidebar .hdr','#selPanel','#selinfo','.selmain h2','.stats','.role','#res','#crest','#crest .title','#ageBox','#ageName','#mmPanel','#tip','#alerts','#toast','#dbgline','.multi .mu'])o[k]=q(k);
o.n=document.querySelectorAll('#sidebar .pbtn').length;return o}"""
with sync_playwright() as pw:
    s=lib.Sess(pw,f'm{W}',vw=W,vh=H)
    try:
        s.open('?fast=1'); s.start('BlueAvian',1)
        s.page.wait_for_timeout(4000)
        o=s.ev(JS); print(json.dumps(o,indent=1)); json.dump(o,open(f'hud_{W}x{H}.json','w'),indent=1)
        s.shot(f'hud_{W}x{H}')
    finally: s.close()
