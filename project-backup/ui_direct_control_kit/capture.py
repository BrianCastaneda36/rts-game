import sys, json, os
from playwright.sync_api import sync_playwright
BASE = 'file:///workspace/ui_direct_control_kit/preview_direct_control.html'
OUT = '/workspace/ui_direct_control_kit/shots'
os.makedirs(OUT, exist_ok=True)
SHOTS = [
 ('ground_1p_demolition_avian', 'domain=ground&mode=first&role=demolition&race=avian&fx=hit,dmg'),
 ('ground_3p_rifle_mantis', 'domain=ground&mode=third&role=rifle&race=mantis&fx=kill'),
 ('space_1p_cockpit_reptilian', 'domain=space&mode=first&role=starfighter&race=reptilian&fx=hit'),
 ('space_3p_chase_nordic', 'domain=space&mode=third&role=starfighter&race=nordic&fx=dmg'),
]
EXTRA = [a for a in sys.argv[1:]]
sizes = [(1920,1080),(1366,768)]
JS = r'''
() => {
  const root = document.getElementById('sf-dc-hud');
  const vis = e => { const cs = getComputedStyle(e); if (cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0) return false; const r=e.getBoundingClientRect(); return r.width>0&&r.height>0; };
  const shown = e => { for (let n=e; n && n!==root.parentNode; n=n.parentElement){ const cs=getComputedStyle(n); if (cs.display==='none'||cs.visibility==='hidden') return false; if(n===root) break;} return true; };
  const groups = {
    top: root.querySelector('.sf-dc-top'),
    bl: root.querySelector('.sf-dc-bl'),
    br: root.querySelector('.sf-dc-br'),
    flight: root.querySelector('.sf-dc-flight'),
    objective: root.querySelector('.sf-dc-objective'),
    prompt: root.querySelector('.sf-dc-prompt'),
    locktxt: root.querySelector('.sf-dc-locktxt'),
    chase: root.querySelector('.sf-dc-chase'),
    controls: document.getElementById('controls'),
  };
  const rects = {};
  for (const [k,e] of Object.entries(groups)) { if (e && shown(e) && getComputedStyle(e).display!=='none' && !e.hidden) { const r=e.getBoundingClientRect(); if (r.width>0) rects[k]=[r.left,r.top,r.right,r.bottom]; } }
  const keys = Object.keys(rects), overlaps=[];
  for (let i=0;i<keys.length;i++) for (let j=i+1;j<keys.length;j++){
    if (groups[keys[i]].contains(groups[keys[j]]) || groups[keys[j]].contains(groups[keys[i]])) continue;
    const a=rects[keys[i]], b=rects[keys[j]];
    const ix = Math.min(a[2],b[2])-Math.max(a[0],b[0]), iy=Math.min(a[3],b[3])-Math.max(a[1],b[1]);
    if (ix>1 && iy>1) overlaps.push(keys[i]+' x '+keys[j]+' ('+Math.round(ix)+'x'+Math.round(iy)+')');
  }
  const offscreen = Object.entries(rects).filter(([k,r]) => r[0]<-1||r[1]<-1||r[2]>innerWidth+1||r[3]>innerHeight+1).map(([k])=>k);
  // center clear zone check: HUD panels must not intrude into central 30% box
  const cw=innerWidth, ch=innerHeight, cz=[cw*.35, ch*.32, cw*.65, ch*.68];
  const intrude = Object.entries(rects).filter(([k,r]) => k!=='prompt' && k!=='locktxt' && k!=='chase' && Math.min(r[2],cz[2])-Math.max(r[0],cz[0])>1 && Math.min(r[3],cz[3])-Math.max(r[1],cz[1])>1).map(([k])=>k);
  // contrast of primary text
  const parse = c => { const m=c.match(/[\d.]+/g).map(Number); return m; };
  const lum = ([r,g,b]) => { const f=x=>{x/=255; return x<=0.03928?x/12.92:Math.pow((x+0.055)/1.055,2.4)}; return .2126*f(r)+.7152*f(g)+.0722*f(b); };
  const bgOf = e => { for (let n=e; n; n=n.parentElement){ const c=parse(getComputedStyle(n).backgroundColor); if (c.length<4 || c[3]>0.6) return c; } return [0,0,0]; };
  const samples = ['.sf-dc-name','.sf-dc-wpn-name','.sf-dc-val','.sf-dc-bearing','.sf-dc-ammo b','.sf-dc-stance span','.sf-dc-sub','.sf-dc-res-head b','.sf-dc-det','.sf-dc-view:not(.on)'];
  const contrast = {};
  for (const s of samples){ const e=root.querySelector(s); if(!e||!shown(e)) continue; const fg=parse(getComputedStyle(e).color), bg=bgOf(e);
    const L1=lum(fg), L2=lum(bg); contrast[s]=+(((Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05))).toFixed(2); }
  return {rects, overlaps, offscreen, intrude, contrast};
}
'''
report = {'errors': [], 'shots': {}}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w,h) in sizes:
        pg = b.new_page(viewport={'width':w,'height':h})
        errs=[]
        pg.on('console', lambda m: errs.append(m.type+': '+m.text) if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: errs.append('pageerror: '+str(e)))
        for name,qs in SHOTS:
            pg.goto(BASE+'?'+qs+'&panel=0&freeze=1'); pg.wait_for_timeout(700)
            suffix = '' if (w,h)==(1920,1080) else '_1366x768'
            path = f'{OUT}/{name}{suffix}.png'
            pg.screenshot(path=path)
            report['shots'][os.path.basename(path)] = pg.evaluate(JS)
        # full matrix overlap check incl. aerial + all roles
        for dom in ['ground','space']:
          for mode in ['aerial','third','first']:
            for role in ['rifle','rocket','tank','demolition','hero','starfighter']:
              for race in ['avian','reptilian','nordic','mantis']:
                pg.goto(f'{BASE}?domain={dom}&mode={mode}&role={role}&race={race}&panel=0&freeze=1'); pg.wait_for_timeout(60)
                r = pg.evaluate(JS)
                if r['overlaps'] or r['offscreen'] or r['intrude']:
                    report.setdefault('matrix_issues', []).append([w,h,dom,mode,role,race,r['overlaps'],r['offscreen'],r['intrude']])
        # with preview panel visible
        pg.goto(BASE+'?freeze=1'); pg.wait_for_timeout(200)
        report[f'panel_visible_{w}'] = pg.evaluate(JS)['overlaps']
        for x in EXTRA:
            pg.goto(BASE+'?'+x+'&panel=0&freeze=1'); pg.wait_for_timeout(500)
            pg.screenshot(path=f"{OUT}/extra_{x.replace('&','_').replace('=', '-')}_{w}.png")
        report['errors'] += [f'{w}x{h} '+e for e in errs]
        pg.close()
    b.close()
print(json.dumps(report, indent=1))
