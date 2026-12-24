# capture the runtime (procedural, data-URL) portraits the HUD renders for the local player, read-only
import asyncio, json, base64, sys
from playwright.async_api import async_playwright
BASE = 'http://127.0.0.1:18937/'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 1600, 'height': 900}, service_workers='block'); pg = await ctx.new_page()
        await pg.goto(BASE, wait_until='commit')
        await pg.wait_for_function("() => window.menu && document.getElementById('btnSP') && document.getElementById('btnSP').offsetParent", timeout=120000)
        await pg.evaluate("document.getElementById('btnSP').click()")
        for _ in range(3000):
            r = await pg.evaluate("() => { const c=document.getElementById('cutscene'); return {cs: c && !c.classList.contains('hidden'), ok: !!(window.game && window.game.ui && window.game.ui.portraitQ && window.game.ui.portraitQ.done)} }")
            if r['cs']: await pg.keyboard.press('Escape')
            if r['ok']: break
            if _ % 50 == 0:
                st = await pg.evaluate("() => ({g: !!window.game, ui: !!(window.game&&window.game.ui), pend: window.game&&window.game.ui&&window.game.ui.portraitQ ? window.game.ui.portraitQ.pending.length : -1, t: window.game ? window.game.time : -1, ls: (document.querySelector('#loadScreen .bootProg-msg')||{}).textContent})")
                print(_, st, flush=True); await pg.screenshot(path='dbg.png')
            await asyncio.sleep(0.2)
        info = await pg.evaluate("() => ({race: game.slots[game.me].race, me: game.me, glb: Object.keys(GLB.models), portraits: game.ui.portraits})")
        for k, v in info['portraits'].items():
            open(f'rt_{k}.png', 'wb').write(base64.b64decode(v.split(',')[1]))
        print(json.dumps({'race': info['race'], 'me': info['me'], 'glbLoadedAtEnd': info['glb'], 'n': len(info['portraits'])}))
        await pg.screenshot(path='hud.png')
        await b.close()
asyncio.run(main())
