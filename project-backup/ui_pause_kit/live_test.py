# Live-build test of starfall_overlay.css v3 (CSS only). Serves /workspace/scratch_live on 127.0.0.1:8841. Own headless Chromium via Playwright.
import sys, json, os
sys.path.insert(0, '/workspace/qa/step26_playtest')
import lib
lib.BASE = 'http://127.0.0.1:8841/'; OUT = '/workspace/ui_pause_kit/live_shots'; lib.S = OUT; os.makedirs(OUT, exist_ok=True)
from playwright.sync_api import sync_playwright
CSS = open('/workspace/ui_pause_kit/starfall_overlay.css').read()
Q = '?webgl=1&q=low&csm=0&ao=0&bloom=0&grade=0&aa=0'
RACES = [('BlueAvian', 'avian'), ('Reptilian', 'reptilian'), ('Nordic', 'nordic'), ('Mantis', 'mantis')]
ONLY = sys.argv[1] if len(sys.argv) > 1 else None
HUD = """()=>{const q=s=>document.querySelector(s),pb=[...document.querySelectorAll('#sidebar .pbtn')],nm=pb.map(b=>b.querySelector('.name')).filter(Boolean);
 const trunc=nm.filter(n=>n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1).map(n=>n.textContent.trim());
 const fs=s=>{const e=q(s);return e?getComputedStyle(e).fontSize:null}; const b0=pb[0].getBoundingClientRect();
 return {vw:innerWidth,vh:innerHeight,rootU:getComputedStyle(document.documentElement).getPropertyValue('--u').trim(),sbU:getComputedStyle(q('#sidebar')).getPropertyValue('--u').trim(),
  btn:[+b0.width.toFixed(1),+b0.height.toFixed(1)],cols:getComputedStyle(q('#sidebar .grid')).gridTemplateColumns.split(' ').length,nameFs:getComputedStyle(nm[0]).fontSize,costFs:fs('.pbtn .cost'),hdrFs:fs('#sidebar .hdr'),resFs:fs('#res'),
  names:nm.map(n=>[n.textContent.trim(),getComputedStyle(n).fontSize]),nTrunc:trunc.length,trunc,sbScroll:[q('#sidebar').scrollHeight,q('#sidebar').clientHeight]}}"""
# computed styles of everything inside #sfPause and #msg (pause panel + end screen are Motion Designer's): must be identical before/after the kit
SIG = """()=>{const P=['color','backgroundColor','backgroundImage','fontFamily','fontSize','fontWeight','letterSpacing','borderTopColor','borderTopWidth','borderRadius','boxShadow','padding','margin','width','height','display','opacity','transform','outlineColor'];
 const out=[];for(const root of ['#sfPause','#msg']){const r=document.querySelector(root);if(!r)continue;for(const e of [r,...r.querySelectorAll('*')]){const cs=getComputedStyle(e);out.push((e.id||e.className||e.tagName)+'|'+P.map(p=>cs[p]).join('|'))}}return out}"""
# colours of the live picker + toast elements, for the contrast re-run
def colours(js_extra=''): return """()=>{const res={};const cs=(e,p)=>getComputedStyle(e)[p];
 const opt=[...document.querySelectorAll('#sfDiff .sf-diff__opt')];const sel=opt.find(o=>o.getAttribute('aria-checked')==='true'),un=opt.find(o=>o!==sel);
 const seg=document.querySelector('#sfDiff .sf-diff__seg'),lbl=document.querySelector('#sfDiff .sf-diff__lbl'),hint=document.querySelector('#sfDiff .sf-diff__hint');
 if(sel){res.picker_sel=[cs(sel,'color'),cs(sel,'backgroundColor')];res.picker_unsel=[cs(un,'color'),cs(un,'backgroundColor')];res.picker_label=[cs(lbl,'color'),cs(seg,'backgroundColor')];res.picker_hint=[cs(hint,'color'),cs(seg,'backgroundColor')];}
 const t=document.getElementById('toast');res.toast=[cs(t,'color'),cs(t,'backgroundColor'),cs(t,'borderTopColor')];return res}"""
FREEZE = "#toast.show{animation:none!important;opacity:1!important}"   # screenshot-only: hold the toast open
res = {}
with sync_playwright() as pw:
  for race, tag in RACES:
    if ONLY and ONLY != tag: continue
    s = lib.Sess(pw, f'live_{tag}', vw=1366, vh=768); R = {}
    try:
        # ---- main menu (real 3D menu behind), before / after
        s.open(Q); s.page.wait_for_timeout(4000)
        s.ev("(r)=>{const rs=document.getElementById('raceSel');rs.value=r;rs.dispatchEvent(new Event('change'))}", race); s.page.wait_for_timeout(2500)
        box = None  # full-page menu screenshots (the menu card rect was empty on this build)
        s.page.screenshot(timeout=400000, path=f'{OUT}/menu_{tag}_before.png')
        s.page.add_style_tag(content=CSS); s.page.wait_for_timeout(1500)
        s.page.screenshot(timeout=400000, path=f'{OUT}/menu_{tag}_after.png')
        R['menu_colours'] = s.ev(colours())
        d = s.page.locator('#sfDiff .sf-diff__opt[data-diff="hard"]'); s.closemodal(); d.hover(force=True); s.page.wait_for_timeout(600)
        b2 = s.ev("()=>{const b=document.getElementById('sfDiff').getBoundingClientRect();return {x:b.x-8,y:b.y-8,width:b.width+16,height:b.height+16}}")
        s.page.screenshot(timeout=400000, path=f'{OUT}/picker_{tag}_hover.png', clip=b2)
        d.click(force=True); s.page.wait_for_timeout(600); R['stored'] = s.ev("()=>({diff:localStorage.getItem('sf_diff'),ls:Object.keys(localStorage).filter(k=>/diff/i.test(k)).map(k=>[k,localStorage[k]])})")
        s.page.mouse.move(5, 5); s.page.keyboard.press('ArrowLeft'); s.page.wait_for_timeout(500)   # live keyboard logic, then focus ring
        s.page.screenshot(timeout=400000, path=f'{OUT}/picker_{tag}_focus.png', clip=b2); R['after_arrow'] = s.ev("()=>document.querySelector('#sfDiff [aria-checked=true]').dataset.diff")
        s.ev("()=>document.querySelector('#sfDiff [data-diff=normal]').click()")
        # ---- real match: HUD before/after kit, toasts, pause skin untouched
        s.closemodal(); s.start(race, 1); s.page.wait_for_timeout(5000)
        R['hud_live'] = s.ev(HUD); R['colours_match'] = s.ev(colours())
        R['sig_before'] = s.ev(SIG)
        s.ev("()=>{window.sfNotify('Not enough credits: need $700',{variant:'error'})}"); s.page.wait_for_timeout(300)
        s.page.screenshot(timeout=400000, path=f'{OUT}/toast_{tag}_error_before.png'); s.page.wait_for_timeout(2600)
        s.page.screenshot(timeout=400000, path=f'{OUT}/hud_{tag}_before.png')
        s.page.add_style_tag(content=CSS + FREEZE); s.page.wait_for_timeout(2500)
        R['hud_kit'] = s.ev(HUD); R['sig_after'] = s.ev(SIG)
        s.ev("()=>{window.sfNotify('Not enough credits: need $700',{variant:'error'})}"); s.page.wait_for_timeout(800)
        R['toast_error_dom'] = s.ev("()=>{const t=document.getElementById('toast');return {text:t.textContent,cls:t.className,variant:t.dataset.variant,children:t.children.length,pos:[getComputedStyle(t).top,getComputedStyle(t).left,getComputedStyle(t).zIndex]}}")
        tb = s.ev("()=>{const b=document.getElementById('toast').getBoundingClientRect();return {x:Math.max(0,b.x-30),y:Math.max(0,b.y-20),width:b.width+60,height:b.height+40}}")
        s.page.screenshot(timeout=400000, path=f'{OUT}/toast_{tag}_error_after.png'); s.page.screenshot(timeout=400000, path=f'{OUT}/toast_{tag}_error_clip.png', clip=tb)
        R['colours_error'] = s.ev(colours())
        s.ev("()=>{window.sfNotify('Harvester queued at HQ')}"); s.page.wait_for_timeout(800)
        R['colours_info'] = s.ev(colours()); R['toast_info_dom'] = s.ev("()=>{const t=document.getElementById('toast');return {text:t.textContent,cls:t.className,variant:t.dataset.variant}}")
        tb = s.ev("()=>{const b=document.getElementById('toast').getBoundingClientRect();return {x:Math.max(0,b.x-30),y:Math.max(0,b.y-20),width:b.width+60,height:b.height+40}}")
        s.page.screenshot(timeout=400000, path=f'{OUT}/toast_{tag}_info_clip.png', clip=tb)
        s.ev("()=>{window.sfNotify('Cannot build here: blocked by terrain. Pick another spot, then try again.',{variant:'error'})}"); s.page.wait_for_timeout(800)
        tb = s.ev("()=>{const b=document.getElementById('toast').getBoundingClientRect();return {x:Math.max(0,b.x-30),y:Math.max(0,b.y-20),width:b.width+60,height:b.height+40}}")
        s.page.screenshot(timeout=400000, path=f'{OUT}/toast_{tag}_long_clip.png', clip=tb)
        s.page.screenshot(timeout=400000, path=f'{OUT}/hud_{tag}_after.png')
        s.page.keyboard.press('Escape'); s.page.wait_for_timeout(2500); R['pause_open'] = s.ev("()=>!document.getElementById('sfPause').hidden")
        s.page.screenshot(timeout=400000, path=f'{OUT}/pause_{tag}_with_kit.png')
        R['sig_after_open'] = s.ev(SIG)
        R['errs'] = s.ev("()=>window.__errs"); R['console'] = [c for c in s.console if c[0] in ('error', 'pageerror')]
        res[tag] = R; print(tag, 'errs', R['errs'], 'console', R['console'][:3], 'sig same', R['sig_before'] == R['sig_after'], flush=True)
        json.dump(R, open(f'{OUT}/live_{tag}.json', 'w'), indent=1)
    finally: s.close()
