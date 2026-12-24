# In-match check of ui_art_pass_live.patch + assets, against /workspace/scratch_live served on 127.0.0.1:8841
import sys, json
sys.path.insert(0, '/workspace/qa/step26_playtest')
import lib
lib.BASE = 'http://127.0.0.1:8841/'; OUT = '/workspace/art_pass_portraits/live_shots'; lib.S = OUT
import os; os.makedirs(OUT, exist_ok=True)
from playwright.sync_api import sync_playwright
W, H = int(sys.argv[1]) if len(sys.argv) > 1 else 1920, int(sys.argv[2]) if len(sys.argv) > 2 else 1080
RACES = [('BlueAvian', 'avian', 'orb', None), ('Reptilian', 'reptilian', 'shifter', None), ('Nordic', 'nordic', 'berserker', None), ('Mantis', 'mantis', 'swarmling', 'queen')]
NAMES = {'wall':None,'gate':None,'aaturret':'Anti-Air Turret','turret':None,'orb':'Orb Glider','shifter':'Shapeshifter','berserker':'Berserker','swarmling':'Swarmling','queen':'Hive Queen'}
SPAWN = """([types, own])=>{ const g=window.game, me=g.me, cy=g.getCY(own?me:(g.teams.findIndex((t,i)=>i!==me&&g.getCY(i))));
  const out=[]; let k=0; for (const t of types) { const x=cy.pos.x+8+(k%4)*3, z=cy.pos.z+12+Math.floor(k/4)*3; k++;
    const isB=['wall','gate','aaturret','turret'].includes(t); const team=own?me:cy.team;
    const e=isB?g.createBuilding(team,t,x,z,false):g.createUnit(team,t,x,z); out.push([t,e&&e.id,e&&e.team]); }
  return {me, out}; }"""
SELECT = "(ids)=>{const g=window.game; g.selected=new Set(g.entities.filter(e=>ids.includes(e.id))); return g.selected.size}"
PANEL = "()=>{const r=e=>{const b=document.querySelector(e).getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height}};return {sb:r('#sidebar'),sel:r('#selPanel')}}"
SEL_INFO = "()=>({h2:(document.querySelector('#selPanel h2')||{}).textContent, img:(document.querySelector('#selPanel .pf img')||{}).src||null, enemy:!!document.querySelector('#selPanel .pf .enemy'), mu:[...document.querySelectorAll('#selPanel .mu img')].map(i=>i.src)})"
BTN_IMGS = "()=>[...document.querySelectorAll('#sidebar .pbtn')].map(b=>({t:b.dataset.type, src:(b.querySelector('img')||{}).src||null, ok:(b.querySelector('img')||{}).naturalWidth||0}))"
ONLY = sys.argv[3] if len(sys.argv) > 3 else None
WAIT = "([n])=>{const h=document.querySelector('#selPanel h2'); return !!h && h.textContent.trim()===n}"
WAITE = "()=>!!document.querySelector('#selPanel .pf .enemy')||!document.querySelector('#selPanel .selcard')"
def pick(s, i, name=None):
    name = s.ev("(id)=>window.game.entities.find(e=>e.id===id).def.name", i)
    s.ev(SELECT, [i])
    try: s.page.wait_for_function(WAIT, arg=[name], timeout=90000)
    except Exception as e: print('WAIT fail', name, str(e)[:80])
    s.page.wait_for_timeout(1200)
res = {}
with sync_playwright() as pw:
  for race, tag, unit, unit2 in RACES:
    if ONLY and ONLY != tag: continue
    s = lib.Sess(pw, f'live_{W}_{tag}', vw=W, vh=H); reqs = []
    s.page.on('response', lambda r: reqs.append((r.status, r.url.split('127.0.0.1:8841/')[-1])) if '/assets/ui/' in r.url else None)
    try:
        s.open('?webgl=1&q=low&csm=0&ao=0&bloom=0&grade=0&aa=0'); s.start(race, 1); s.page.wait_for_timeout(6000)
        btn = s.ev(BTN_IMGS); s.page.screenshot(timeout=400000, path=f'{OUT}/live_{W}_{tag}_full.png')
        sp = s.ev(SPAWN, [['wall', 'gate', 'aaturret', 'turret', unit] + ([unit2] if unit2 else []), True]); ids = {t: i for t, i, _ in sp['out']}
        s.page.wait_for_timeout(1500)
        r = {'buttons': btn, 'me': sp['me'], 'sel': {}}
        pan = s.ev(PANEL)
        for t, i in ids.items():
            pick(s, i, NAMES[t]); r['sel'][t] = s.ev(SEL_INFO)
            s.page.screenshot(timeout=400000, path=f'{OUT}/live_{W}_{tag}_sel_{t}.png', clip={'x': pan['sel']['x'], 'y': pan['sel']['y'], 'width': pan['sel']['width'], 'height': pan['sel']['height']})
        s.ev(SELECT, [list(ids.values())]) if False else None
        s.ev("(ids)=>{const g=window.game; g.selected=new Set(g.entities.filter(e=>ids.includes(e.id)))}", list(ids.values())); s.page.wait_for_timeout(900)
        r['multi'] = s.ev(SEL_INFO); s.page.screenshot(timeout=400000, path=f'{OUT}/live_{W}_{tag}_sel_multi.png', clip={'x': pan['sel']['x'], 'y': pan['sel']['y'], 'width': pan['sel']['width'], 'height': pan['sel']['height']})
        s.page.screenshot(timeout=400000, path=f'{OUT}/live_{W}_{tag}_sidebar.png', clip={'x': pan['sb']['x'], 'y': pan['sb']['y'], 'width': pan['sb']['width'], 'height': pan['sb']['height']})
        # enemy units: every wave-1 unit, enemy walls; and the disguised shapeshifter
        en = s.ev(SPAWN, [['shifter', 'orb', 'berserker', 'swarmling', 'queen', 'wall', 'gate', 'aaturret'], False]); r['enemy_spawn'] = en; r['enemy'] = {}
        s.page.wait_for_timeout(1500)
        for t, i, tm in en['out']:
            if i is None: continue
            pick(s, i); info = s.ev(SEL_INFO); info['disguised'] = s.ev("(id)=>{const e=window.game.entities.find(x=>x.id===id);return e?!!e.disguised:null}".replace('id)','id)') if False else "()=>null")
            r['enemy'][t] = info
            if t in ('shifter', 'orb'): s.page.screenshot(timeout=400000, path=f'{OUT}/live_{W}_{tag}_enemy_{t}.png', clip={'x': pan['sel']['x'], 'y': pan['sel']['y'], 'width': pan['sel']['width'], 'height': pan['sel']['height']})
        r['errs'] = s.ev("()=>window.__errs"); r['console'] = [c for c in s.console if c[0] in ('error', 'pageerror')]; r['reqs'] = sorted(set(reqs))
        res[tag] = r; print(tag, 'errs', r['errs'], 'console', r['console'][:3], flush=True)
    finally: s.close()
json.dump(res, open(f'{OUT}/live_{W}_results.json', 'w'), indent=1)
