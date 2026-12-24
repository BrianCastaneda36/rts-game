
import json
from playwright.sync_api import sync_playwright
BASE='file:///workspace/ui_direct_control_kit/preview_direct_control.html'
errs=[]
out={}
def emit(pg, name, detail=None):
    pg.evaluate("([n,d]) => window.dispatchEvent(new CustomEvent(n,{detail:d}))", [name, detail or {}])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':1920,'height':1080})
    pg.on('console', lambda m: errs.append(m.type+': '+m.text) if m.type in ('error','warning') else None)
    pg.on('pageerror', lambda e: errs.append('pageerror: '+str(e)))
    pg.goto(BASE+'?panel=0&freeze=1'); pg.wait_for_timeout(400)
    H="window.StarfallDirectControlHUD"
    out['listening_default']=pg.evaluate(H+".isListening()")
    emit(pg,'sf:direct-enter',{'unit':'Mantis Hive Sapper','rank':'DEMO','race':'Mantis','mode':'ground','view':'first','weapon':{'name':'Spine Carbine','mag':21,'magSize':30,'reserve':90},'hp':88,'maxHp':100,'shield':40})
    out['enter']=pg.evaluate("(()=>{const r=document.getElementById('sf-dc-hud');return {race:r.dataset.race,role:r.dataset.role,mode:r.dataset.mode,domain:r.dataset.domain,name:r.querySelector('.sf-dc-name').textContent,wpn:r.querySelector('.sf-dc-wpn-name').textContent,ammo:r.querySelector('.sf-dc-ammo').textContent,display:r.style.display}})()")
    emit(pg,'sf:weapon-fire',{}); emit(pg,'sf:weapon-state',{'mag':20,'heat':0.8})
    emit(pg,'sf:aim-state',{'ads':True,'stance':'crouch'})
    emit(pg,'sf:hit-confirm',{'kind':'crit'})
    emit(pg,'sf:damage-taken',{'angle':200,'amount':12,'hp':60})
    emit(pg,'sf:suppression',{'amount':0.6})
    emit(pg,'sf:health-changed',{'hp':55,'shield':10})
    emit(pg,'sf:gadget-state',{'id':'c4','count':3})
    emit(pg,'sf:charge-armed',{'seconds':10,'remaining':8,'target':'Power Core'})
    emit(pg,'sf:base-alert',{'text':'Base under attack: north gate','kind':'danger','hold':0})
    emit(pg,'sf:heading',{'heading':123})
    emit(pg,'sf:direct-view',{'view':'third'})
    pg.wait_for_timeout(100)
    out['ground']=pg.evaluate("(()=>{const r=document.getElementById('sf-dc-hud');return {mode:r.dataset.mode,bearing:r.querySelector('.sf-dc-bearing').textContent,hp:r.querySelector('.sf-dc-health .sf-dc-val').textContent,ammo:r.querySelector('.sf-dc-ammo').textContent,heat:r.querySelector('.sf-dc-res-val').textContent,c4:r.querySelector('.sf-dc-det-t').textContent,prompt:r.querySelector('.sf-dc-prompt').textContent,alert:r.querySelector('.sf-dc-alert').textContent,alertHidden:r.querySelector('.sf-dc-alert').hidden,ads:r.classList.contains('sf-dc-ads'),stance:r.querySelector('.sf-dc-stance').textContent,supp:r.style.getPropertyValue('--supp'),hitCls:r.querySelector('.sf-dc-hit').getAttribute('class'),dmg:r.querySelectorAll('.sf-dc-dmgdir.show').length}})()")
    pg.screenshot(path='/workspace/ui_direct_control_kit/shots/events_ground_mantis.png')
    emit(pg,'sf:blast-detonate',{'radius':10})
    out['after_blast']=pg.evaluate("document.querySelector('.sf-dc-det-t').textContent")
    emit(pg,'sf:direct-mode',{'mode':'space','view':'first'})
    emit(pg,'sf:race-changed',{'race':'Reptilian'})
    emit(pg,'sf:ship-state',{'shield':0.6,'hull':0.8,'throttle':0.9,'boost':True,'speed':710})
    emit(pg,'sf:target-lead',{'x':110,'y':-60,'name':'Raider','distance':640,'locked':True})
    pg.wait_for_timeout(100)
    out['space']=pg.evaluate("(()=>{const r=document.getElementById('sf-dc-hud');return {race:r.dataset.race,domain:r.dataset.domain,mode:r.dataset.mode,shield:r.querySelector('.sf-dc-shield .sf-dc-val').textContent,hull:r.querySelector('.sf-dc-health .sf-dc-val').textContent,spd:r.querySelector('.sf-dc-spd').textContent,leadOn:r.querySelector('.sf-dc-lead').classList.contains('on'),leadTag:r.querySelector('.sf-dc-leadtag').textContent,lock:r.querySelector('.sf-dc-locktxt').textContent,stance:r.querySelector('.sf-dc-stance').textContent}})()")
    pg.screenshot(path='/workspace/ui_direct_control_kit/shots/events_space_reptilian.png')
    emit(pg,'sf:camera-shake',{'trauma':0.5})
    emit(pg,'sf:direct-exit',{'reason':'manual'})
    out['exit_display']=pg.evaluate("document.getElementById('sf-dc-hud').style.display")
    # bad payloads should not throw
    for n in pg.evaluate(H+".events"): emit(pg,n,None)
    emit(pg,'sf:race-changed',{'race':'unknown'})
    pg.evaluate(H+".unmount()")
    out['unmounted_listeners_off']=not pg.evaluate(H+".isListening()")
    emit(pg,'sf:direct-enter',{'unit':'x'})
    out['no_root_after_unmount']=pg.evaluate("!document.getElementById('sf-dc-hud')")
    # remount without events
    pg.evaluate(H+".mount(document.body,{events:false})")
    out['opt_out']=not pg.evaluate(H+".isListening()")
    # layering test with Motion Designer kit (served copy, read-only source)
    pg2=b.new_page(viewport={'width':1366,'height':768})
    pg2.on('console', lambda m: errs.append('layered '+m.type+': '+m.text) if m.type in ('error','warning') else None)
    pg2.on('pageerror', lambda e: errs.append('layered pageerror: '+str(e)))
    pg2.goto('http://127.0.0.1:18433/layered.html'); pg2.wait_for_timeout(800)
    out['layered']=pg2.evaluate("""(()=>{const a=document.getElementById('sf-dc-hud');const m=document.querySelector('.sf-chud');
      const ids=[...document.querySelectorAll('[id]')].map(e=>e.id); const dup=ids.filter((x,i)=>ids.indexOf(x)!==i);
      const clsA=new Set([...a.querySelectorAll('*')].flatMap(e=>[...e.classList])); const clsM=new Set(m?[...m.querySelectorAll('*')].flatMap(e=>[...e.classList]):[]);
      return {motionRoot: !!m, dupIds: dup, sharedClasses:[...clsA].filter(c=>clsM.has(c)), dcClasses:[...clsA].length}})()""")
    pg2.screenshot(path='/workspace/ui_direct_control_kit/shots/layered_with_motion_combathud_1366x768.png')
    b.close()
out['errors']=errs
print(json.dumps(out,indent=1))
