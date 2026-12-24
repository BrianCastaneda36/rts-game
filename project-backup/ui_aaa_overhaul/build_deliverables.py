import subprocess, os, shutil, re
from PIL import Image, ImageDraw

OUT = "/workspace/ui_aaa_overhaul"
WT = "/workspace/scratch_ui_aaa"
AUDIO_DIFF = "/workspace/audio_v38/combined_ui/ui_audio_plus_art_v41.diff"
COMP = os.path.join(OUT, "comparisons")
os.makedirs(COMP, exist_ok=True)

def run(cmd, cwd=None, check=True):
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if check and r.returncode != 0:
        raise RuntimeError(f"CMD FAILED: {cmd}\nSTDOUT: {r.stdout}\nSTDERR: {r.stderr}")
    return r

def apply_ui_js_edits(src):
    if "C1_power_plant" not in src:
        src = re.sub(
            r"(const KIT_ICON\s*=\s*\{)",
            r"\1\n  power: 'C1_power_plant', refinery: 'C2_refinery', barracks: 'C3_barracks',\n  factory: 'C4_war_factory', vault: 'C5_vault',\n  rifle: 'C6_rifleman', rocket: 'C7_rocketeer', tank: 'C8_tank', harvester: 'C9_harvester',",
            src, count=1
        )
    src = src.replace("assets/ui/icons/${ki}.png`", "assets/ui/icons/${ki}.png?v=ap2`")
    src = src.replace("assets/ui/portraits/${ki}.png`", "assets/ui/portraits/${ki}.png?v=ap2`")
    if "pw-gauge" not in src:
        old_pw = "pwEl.textContent = `${p.powerProd - p.powerUse} (${p.powerProd}/${p.powerUse})`;"
        new_pw = """const netP = p.powerProd - p.powerUse;
  const pct = p.powerProd > 0 ? Math.max(8, Math.min(100, Math.round((netP / Math.max(1, p.powerProd)) * 100))) : 8;
  pwEl.innerHTML = `<span class="pw-txt">${netP} (${p.powerProd}/${p.powerUse})</span><span class="pw-gauge"><i style="width:${pct}%"></i></span>`;
  const popEl = document.getElementById('popCount');
  if (popEl) popEl.textContent = String(units.filter(u => u.team === myTeam && !u.dead).length);"""
        if old_pw in src:
            src = src.replace(old_pw, new_pw, 1)
    if "no-funds" not in src:
        src = src.replace(
            "b.classList.toggle('dis', !can);",
            "b.classList.toggle('dis', !can);\n    b.classList.toggle('no-funds', !can && p.credits < (def.cost || 0) && hasReq);"
        )
    if "sel-cmds" not in src:
        old_sel_h2 = '<h2>${def.name}</h2><div class="role">${def.role || ' + "''" + '}</div>'
        new_sel_h2 = '<div class="sel-head"><h2>${def.name}</h2><div class="role">${def.role || ' + "''" + '}</div></div>'
        if old_sel_h2 in src:
            src = src.replace(old_sel_h2, new_sel_h2, 1)
        old_hp = '<div class="hpbar"><i style="width:${Math.max(0, Math.min(100, Math.round(100 * e.hp / e.maxHp)))}%;background:${hpCol}"></i></div>'
        new_hp = '<div class="hp-row"><div class="hpbar"><i style="width:${Math.max(0, Math.min(100, Math.round(100 * e.hp / e.maxHp)))}%;background:${hpCol}"></i></div><span class="hp-val">${Math.ceil(e.hp)}/${e.maxHp}</span></div>'
        if old_hp in src:
            src = src.replace(old_hp, new_hp, 1)
        src = src.replace("stats.push(`HP ${Math.ceil(e.hp)}/${e.maxHp}`);", "// HP shown in segmented telemetry bar")
        src = src.replace("if (def.cost) stats.push(`$ ${def.cost}`);", "if (def.cost > 0) stats.push(`$ ${def.cost}`);")
        src = src.replace("stats.push(`$ ${def.cost}`);", "if (def.cost > 0) stats.push(`$ ${def.cost}`);")
        old_end = "</div>` + hotkeysHtml;"
        new_end = """</div>${e.team === myTeam && !e.isBuilding && def.dmg > 0 ? `<div class="sel-cmds"><button class="sel-cmd" data-key="a" title="Attack-Move (A)"><kbd>A</kbd> Attack</button><button class="sel-cmd" data-key="s" title="Stop (S)"><kbd>S</kbd> Stop</button><button class="sel-cmd" data-key="h" title="Hold Position (H)"><kbd>H</kbd> Hold</button></div>` : ''}` + hotkeysHtml;"""
        if old_end in src:
            src = src.replace(old_end, new_end, 1)
    if "btnHudPause" not in src:
        src += """
// AAA HUD Pause / Mute & Selection Dossier tactical command wiring
(() => {
  const bp = document.getElementById('btnHudPause');
  if (bp && !bp.dataset.aaaWired) {
    bp.dataset.aaaWired = '1';
    bp.addEventListener('click', () => {
      if (window.sfPause && typeof window.sfPause.toggle === 'function') window.sfPause.toggle();
      else window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
  }
  const bm = document.getElementById('btnHudMute');
  if (bm && !bm.dataset.aaaWired) {
    bm.dataset.aaaWired = '1';
    let muted = false;
    bm.addEventListener('click', () => {
      muted = !muted;
      bm.classList.toggle('is-muted', muted);
      bm.setAttribute('aria-pressed', String(muted));
      if (typeof audio !== 'undefined' && audio && typeof audio.setVol === 'function') {
        audio.setVol('master', muted ? 0 : 0.7);
      }
    });
  }
  const sp = document.getElementById('selPanel');
  if (sp && !sp.dataset.aaaCmdWired) {
    sp.dataset.aaaCmdWired = '1';
    sp.addEventListener('click', (ev) => {
      const btn = ev.target.closest('.sel-cmd');
      if (!btn) return;
      const k = btn.dataset.key;
      if (k) window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    });
  }
})();
"""
    return src

# 1. Stacked patch on v41 + ui_audio_plus_art_v41.diff
tmp = "/tmp/build_stk_v41"
shutil.rmtree(tmp, ignore_errors=True)
run(["git", "-C", "/workspace/scratch_live", "worktree", "add", "--detach", tmp, "22fb6b9"])
try:
    run(["git", "apply", AUDIO_DIFF], cwd=tmp)
    run(["git", "-c", "user.name=bot", "-c", "user.email=bot@local", "add", "-A"], cwd=tmp)
    run(["git", "-c", "user.name=bot", "-c", "user.email=bot@local", "commit", "-q", "-m", "audio+art"], cwd=tmp)
    for fn in ["index.html", "js/menu.js", "sw.js", "css/starfall_aaa_ui.css"]:
        shutil.copy2(os.path.join(WT, fn), os.path.join(tmp, fn))
    ui_p = os.path.join(tmp, "js/ui.js")
    with open(ui_p) as f: s = f.read()
    with open(ui_p, "w") as f: f.write(apply_ui_js_edits(s))
    run(["git", "add", "-N", "css/starfall_aaa_ui.css"], cwd=tmp)
    diff_out = run(["git", "diff", "HEAD"], cwd=tmp).stdout
    stk_patch = os.path.join(OUT, "ui_aaa_overhaul_stacked_v41.patch")
    with open(stk_patch, "w") as f: f.write(diff_out)
    run(["git", "reset", "--hard", "-q"], cwd=tmp)
    run(["git", "clean", "-fd", "-q"], cwd=tmp)
    run(["git", "apply", "--check", stk_patch], cwd=tmp)
    print(f"PASS [stacked_v41]: {len(diff_out)} bytes, git apply --check 0 errors, 0 fuzz!")
finally:
    run(["git", "-C", "/workspace/scratch_live", "worktree", "remove", "--force", tmp], check=False)
    shutil.rmtree(tmp, ignore_errors=True)

# 2. v42 (358b4b0) patch
tmp42 = "/tmp/build_v42_aaa"
shutil.rmtree(tmp42, ignore_errors=True)
os.makedirs(tmp42, exist_ok=True)
try:
    p1 = subprocess.Popen(["git", "-C", "/workspace/rts-game", "archive", "358b4b0"], stdout=subprocess.PIPE)
    subprocess.run(["tar", "-x", "-C", tmp42], stdin=p1.stdout, check=True)
    p1.wait()
    run(["git", "init", "-q"], cwd=tmp42)
    run(["git", "-c", "user.name=bot", "-c", "user.email=bot@local", "add", "-A"], cwd=tmp42)
    run(["git", "-c", "user.name=bot", "-c", "user.email=bot@local", "commit", "-q", "-m", "v42"], cwd=tmp42)
    shutil.copy2(os.path.join(WT, "css/starfall_aaa_ui.css"), os.path.join(tmp42, "css/starfall_aaa_ui.css"))
    r_idx = run(["git", "apply", "--include=index.html", "--include=js/menu.js", os.path.join(OUT, "ui_aaa_overhaul_v41.patch")], cwd=tmp42, check=False)
    print("v42 index.html+menu.js rc:", r_idx.returncode, r_idx.stderr.strip())
    sw_p = os.path.join(tmp42, "sw.js")
    with open(sw_p) as f: sw = f.read()
    if "css/starfall_aaa_ui.css" not in sw:
        for pat in ["'./css/hud.css',", "'css/hud.css',"]:
            if pat in sw:
                sw = sw.replace(pat, pat + "\n  " + pat.replace("hud.css", "starfall_aaa_ui.css"), 1)
                break
    with open(sw_p, "w") as f: f.write(sw)
    ui_p = os.path.join(tmp42, "js/ui.js")
    with open(ui_p) as f: uis = f.read()
    with open(ui_p, "w") as f: f.write(apply_ui_js_edits(uis))
    run(["git", "add", "-N", "css/starfall_aaa_ui.css"], cwd=tmp42)
    diff42 = run(["git", "diff", "HEAD"], cwd=tmp42).stdout
    v42_patch = os.path.join(OUT, "ui_aaa_overhaul_v42.patch")
    with open(v42_patch, "w") as f: f.write(diff42)
    run(["git", "reset", "--hard", "-q"], cwd=tmp42)
    run(["git", "clean", "-fd", "-q"], cwd=tmp42)
    run(["git", "apply", "--check", v42_patch], cwd=tmp42)
    print(f"PASS [v42 358b4b0]: {len(diff42)} bytes, git apply --check 0 errors, 0 fuzz!")
finally:
    shutil.rmtree(tmp42, ignore_errors=True)

# 3. Before/After Comparison Contact Sheets
def side_by_side(before_p, after_p, out_p, label_b, label_a):
    if not (os.path.exists(before_p) and os.path.exists(after_p)):
        print("Missing:", before_p, after_p); return
    ib = Image.open(before_p).convert("RGB")
    ia = Image.open(after_p).convert("RGB")
    w = 960
    hb = int(ib.height * w / ib.width)
    ha = int(ia.height * w / ia.width)
    h = max(hb, ha)
    ib = ib.resize((w, hb), Image.LANCZOS)
    ia = ia.resize((w, ha), Image.LANCZOS)
    bar = 44
    canvas = Image.new("RGB", (w * 2 + 12, h + bar), (8, 12, 18))
    canvas.paste(ib, (0, bar))
    canvas.paste(ia, (w + 12, bar))
    d = ImageDraw.Draw(canvas)
    d.rectangle([0, 0, w, bar], fill=(22, 28, 38))
    d.rectangle([w + 12, 0, w * 2 + 12, bar], fill=(12, 42, 62))
    d.text((16, 14), label_b, fill=(210, 220, 235))
    d.text((w + 28, 14), label_a, fill=(140, 235, 255))
    canvas.save(out_p, optimize=True)
    print("Wrote:", out_p)

side_by_side(f"{OUT}/shots/pass0/menu_1366x768_avian.png", f"{OUT}/shots/pass4_final_1366/menu_1366x768_avian.png", f"{COMP}/before_after_menu_1366.png", "BEFORE (v41 Baseline) - Main Menu 1366x768", "AFTER (Pass 4 AAA Overhaul) - Main Menu 1366x768 (Zero Clipping)")
side_by_side(f"{OUT}/shots/pass0/hud_1366x768_avian.png", f"{OUT}/shots/pass4_final_1366/hud_1366x768_avian.png", f"{COMP}/before_after_hud_1366.png", "BEFORE (v41 Baseline) - In-Game HUD 1366x768", "AFTER (Pass 4 AAA Overhaul) - In-Game HUD 1366x768 (All 9 Core Icons + AAA Chrome)")
side_by_side(f"{OUT}/shots/pass0/hud_1920x1080_avian.png", f"{OUT}/shots/pass4_final_1920/hud_1920x1080_avian.png", f"{COMP}/before_after_hud_1920.png", "BEFORE (v41 Baseline) - In-Game HUD 1920x1080", "AFTER (Pass 4 AAA Overhaul) - In-Game HUD 1920x1080 (Dossier + Tactical Cmds + Pause/Mute)")

factions = [("avian", "BLUE AVIANS - Luminous Cyan Holographic"), ("reptilian", "REPTILIANS - Venomous Bio-Grid"), ("nordic", "NORDICS - Frosted Glacial Steel"), ("mantis", "MANTIS BEINGS - Amber Chitinous Carapace")]
w, h, bar = 960, 540, 36
grid = Image.new("RGB", (w * 2 + 12, (h + bar) * 2 + 12), (8, 12, 18))
d = ImageDraw.Draw(grid)
for idx, (kit, lbl) in enumerate(factions):
    p = f"{OUT}/shots/pass4_final_1920/hud_1920x1080_{kit}.png"
    if not os.path.exists(p): continue
    im = Image.open(p).convert("RGB").resize((w, h), Image.LANCZOS)
    cx = (idx % 2) * (w + 12); cy = (idx // 2) * (h + bar + 12)
    d.rectangle([cx, cy, cx + w, cy + bar], fill=(16, 24, 34))
    d.text((cx + 14, cy + 10), lbl, fill=(230, 244, 255))
    grid.paste(im, (cx, cy + bar))
grid_p = f"{COMP}/all_4_factions_1920_grid.png"
grid.save(grid_p, optimize=True)
print("Wrote:", grid_p)