p = "/workspace/scratch_ui_aaa/js/ui.js"
s = open(p).read()
def rep(old, new):
    global s
    assert old in s, f"missing: {old[:80]}"
    s = s.replace(old, new, 1)

rep(
    "  wall: r => ({ avian: '06_avian_wall', reptilian: '08_reptilian_wall', nordic: '10_nordic_wall', mantis: '12_mantis_wall' })[r],\n  lm_planetfall: () => 'L1_planetfall_drop_beacon', lm_colony: () => 'L2_colony_dome_hub', lm_interstellar: () => 'L3_interstellar_orbital_spire', lm_dominion: () => 'L4_galactic_dominion_wonder_citadel', wonder: () => 'L4_galactic_dominion_wonder_citadel' };",
    "  wall: r => ({ avian: '06_avian_wall', reptilian: '08_reptilian_wall', nordic: '10_nordic_wall', mantis: '12_mantis_wall' })[r],\n"
    "  aaturret: r => ({ avian: '18_avian_aa_turret', reptilian: '19_reptilian_aa_turret', nordic: '20_nordic_aa_turret', mantis: '21_mantis_aa_turret' })[r],\n"
    "  orb: () => '13_avian_orb_glider', shifter: () => '14_reptilian_shapeshifter', berserker: () => '15_nordic_berserker', swarmling: () => '16_mantis_swarmling', queen: () => '17_mantis_hive_queen',\n"
    "  power: () => 'C1_power_plant', refinery: () => 'C2_refinery', barracks: () => 'C3_barracks', factory: () => 'C4_war_factory', vault: () => 'C5_vault',\n"
    "  rifle: () => 'C6_rifleman', rocket: () => 'C7_rocketeer', tank: () => 'C8_tank', harvester: () => 'C9_harvester',\n"
    "  lm_planetfall: () => 'L1_planetfall_drop_beacon', lm_colony: () => 'L2_colony_dome_hub', lm_interstellar: () => 'L3_interstellar_orbital_spire', lm_dominion: () => 'L4_galactic_dominion_wonder_citadel', wonder: () => 'L4_galactic_dominion_wonder_citadel' };"
)
rep(
    "this.bindTips(); this.hpSeen = new WeakMap(); this.atkT = -99; this.selKey = '';",
    "this.bindTips(); this.hpSeen = new WeakMap(); this.atkT = -99; this.selKey = '';\n"
    "    const bp = $('btnHudPause'); if (bp) bp.onclick = () => { if (window.sfPause) window.sfPause.toggle(); };\n"
    "    const bm = $('btnHudMute'); if (bm) { let prevVol = audio.vol.master || 0.8; bm.classList.toggle('is-muted', audio.vol.master === 0); bm.onclick = () => { if (audio.vol.master > 0) { prevVol = audio.vol.master; audio.setVol('master', 0); bm.classList.add('is-muted'); } else { audio.setVol('master', prevVol || 0.8); bm.classList.remove('is-muted'); } }; }"
)
rep(
    "const ki = KIT_ICON[type] && KIT_ICON[type](this.kit), src = ki ? `assets/ui/icons/${ki}.png` : this.portraits[type];",
    "const ki = KIT_ICON[type] && KIT_ICON[type](this.kit), src = ki ? `assets/ui/icons/${ki}.png?v=ap2` : this.portraits[type];"
)
rep(
    "$('power').textContent = `${pw.prod - pw.use} (${pw.prod}/${pw.use})`; $('power').style.color = pw.prod >= pw.use ? '#7f7' : '#f66';",
    "$('power').textContent = `${pw.prod - pw.use} (${pw.prod}/${pw.use})`; const pwBox = $('pwBox'), pwFill = $('pwFill'), lowPw = pw.prod < pw.use; if (pwBox) pwBox.classList.toggle('low-power', lowPw); if (pwFill) pwFill.style.width = Math.round(100 * Math.min(1, pw.prod / Math.max(1, pw.use, pw.prod))) + '%'; const popEl = $('popCount'); if (popEl) popEl.textContent = g.entities.filter(e => !e.dead && e.team === me && !e.isBuilding).length;"
)
rep(
    "      b.classList.toggle('dis', !ok); b.classList.toggle('active', g.placing === t);\n\n      b.classList.toggle('locked', why.startsWith('Requires') && why.endsWith('Age'));",
    "      b.classList.toggle('dis', !ok); b.classList.toggle('active', g.placing === t);\n      b.classList.toggle('no-funds', cy && !why && tm.credits < BUILD[t].cost);\n      b.classList.toggle('locked', why.startsWith('Requires') && why.endsWith('Age'));"
)
rep(
    "const why = g.unitWhy(me, t); b.classList.toggle('dis', !!why || tm.credits < def.cost); b.classList.toggle('locked', why.endsWith('Age'));",
    "const why = g.unitWhy(me, t); b.classList.toggle('dis', !!why || tm.credits < def.cost); b.classList.toggle('no-funds', !why && tm.credits < def.cost); b.classList.toggle('locked', why.endsWith('Age'));"
)
rep(
    "const portrait = e => { const ki = e.isBuilding && KIT_ICON[e.type] && KIT_ICON[e.type](KIT[(g.slots[e.team] && g.slots[e.team].race)] || this.kit); return ki ? `assets/ui/portraits/${ki}.png` : (e.team === g.me ? this.portraits[e.type] : null); };",
    "const portrait = e => { const ki = (e.isBuilding || e.team === g.me) && KIT_ICON[e.type] && KIT_ICON[e.type](KIT[(g.slots[e.team] && g.slots[e.team].race)] || this.kit); return ki ? `assets/ui/portraits/${ki}.png?v=ap2` : (e.team === g.me ? this.portraits[e.type] : null); };"
)
rep(
    "const stats = [S('HP', `${Math.ceil(e.hp)}/${e.maxHp}`)];",
    "const stats = [];"
)
rep(
    "stats.push(S('Power', (d.power > 0 ? '+' : '') + d.power), S('$', d.cost));",
    "stats.push(S('Power', (d.power > 0 ? '+' : '') + d.power)); if (d.cost > 0) stats.push(S('$', d.cost));"
)
rep(
    "html = `<div class=\"selcard\"><div class=\"pf\">${pimg}</div><div class=\"selmain\"><h2 style=\"color:${e.team === g.me ? 'var(--text)' : TEAM_CSS[e.team]}\">${d.name}</h2><div class=\"role\">${bio.role || ''}</div><div class=\"hpbar\"><i style=\"width:${hpF * 100}%;background:${hpF > 0.6 ? 'var(--good)' : hpF > 0.3 ? 'var(--warn)' : 'var(--bad)'}\"></i></div>${e.shieldMax ? `<div class=\"hpbar sh\"><i style=\"width:${(e.shield || 0) / e.shieldMax * 100}%\"></i></div>` : ''}<div class=\"stats\">${stats.join('')}</div><div class=\"selmeta\">${meta}</div><div class=\"flavor\">${bio.text || ''}</div></div></div>`;",
    "const cmds = e.team === g.me && !e.isBuilding && e.type !== 'harvester' ? '<div class=\"sel-cmds\"><button type=\"button\" class=\"sel-cmd\" data-k=\"a\" title=\"Attack-Move (A)\"><kbd>A</kbd>Attack</button><button type=\"button\" class=\"sel-cmd\" data-k=\"s\" title=\"Stop (S)\"><kbd>S</kbd>Stop</button><button type=\"button\" class=\"sel-cmd\" data-k=\"h\" title=\"Hold Position (H)\"><kbd>H</kbd>Hold</button></div>' : '';\n"
    "      html = `<div class=\"selcard\"><div class=\"pf\">${pimg}</div><div class=\"selmain\"><div class=\"sel-head\"><h2 style=\"color:${e.team === g.me ? 'var(--aaa-text, var(--text))' : TEAM_CSS[e.team]}\">${d.name}</h2><div class=\"role\">${bio.role || ''}</div></div><div class=\"hp-row\"><div class=\"hpbar\"><i style=\"width:${hpF * 100}%;background:${hpF > 0.6 ? 'var(--aaa-good, var(--good))' : hpF > 0.3 ? 'var(--aaa-warn, var(--warn))' : 'var(--aaa-bad, var(--bad))'}\"></i></div><span class=\"hp-val\">${Math.ceil(e.hp)}/${e.maxHp}</span></div>${e.shieldMax ? `<div class=\"hpbar sh\"><i style=\"width:${(e.shield || 0) / e.shieldMax * 100}%\"></i></div>` : ''}<div class=\"stats\">${stats.join('')}</div><div class=\"selmeta\">${meta}</div><div class=\"flavor\">${bio.text || ''}</div></div>${cmds}</div>`;"
)
rep(
    "if (html) { $('selinfo').innerHTML = html; sfPTpaint($('selinfo'), t => this.portraits[t]); }",
    "if (html) { const si = $('selinfo'); si.innerHTML = html; sfPTpaint(si, t => this.portraits[t]); if (!si.__cmdBound) { si.__cmdBound = true; si.onclick = ev => { const b = ev.target.closest && ev.target.closest('.sel-cmd'); if (b && b.dataset.k) window.dispatchEvent(new KeyboardEvent('keydown', { key: b.dataset.k, bubbles: true })); }; } }"
)
open(p, "w").write(s)
print("ui.js patched cleanly!")