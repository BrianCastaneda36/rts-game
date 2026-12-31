// Starfall v47 — Living Faction Sandbox HUD & Drawer UI
import { V47_ERAS, STANDARD_SCIENCE } from './sandbox-systems.js';
import { AGES_ERAS } from './ages-defs.js';

export class SandboxUI {
  constructor(game, systems) {
    this.g = game;
    this.sys = systems;
    systems.ui = this;
    this.activeTab = 'science';
    this.isOpen = false;
    this._lastRefresh = 0;
    this._injectTopHudControls();
    this._buildDrawer();
    this._buildGalaxyBanner();
    this._bindHotkeys();
  }

  _injectTopHudControls() {
    if (document.getElementById('sfSandboxBar')) return;
    const bar = document.createElement('div');
    bar.id = 'sfSandboxBar';
    bar.className = 'sf-sb-bar';

    const bio = document.createElement('div');
    bio.id = 'sfBioPill';
    bio.className = 'sf-sb-res sf-sb-res-bio';
    bio.title = 'Bio-Food produced by Bio-Farms (fuels Eras, Convoys & Evolution)';
    bio.innerHTML = '<span class="sf-sb-lbl">Bio</span><b id="bioFoodVal">300</b>';

    const sci = document.createElement('div');
    sci.id = 'sfSciPill';
    sci.className = 'sf-sb-res sf-sb-res-sci';
    sci.title = 'Science points for Standard & Fringe Research';
    sci.innerHTML = '<span class="sf-sb-lbl">Sci</span><b id="sciVal">120</b>';

    const ageBtn = document.createElement('button');
    ageBtn.id = 'sfAgeUpBtn';
    ageBtn.type = 'button';
    ageBtn.className = 'sf-sb-agebtn';
    ageBtn.textContent = 'Era Up';
    ageBtn.onclick = () => { if (this.sys.advanceEra(this.g.me, false)) this.render(); };

    const nav = document.createElement('div');
    nav.className = 'sf-sb-nav';
    nav.innerHTML =
      '<button type="button" class="sf-sb-navbtn" data-sbtab="science" title="Science & Fringe Lab (T)">Lab <kbd>T</kbd></button>' +
      '<button type="button" class="sf-sb-navbtn" data-sbtab="diplomacy" title="Diplomacy & Trade Convoys (K)">Diplo <kbd>K</kbd></button>' +
      '<button type="button" class="sf-sb-navbtn" data-sbtab="brig" title="Detention Brig & Trophy Armory">Brig</button>' +
      '<button type="button" class="sf-sb-navbtn" data-sbtab="evolution" title="Alien Evolution & Galaxy Events">Evo</button>';

    nav.querySelectorAll('.sf-sb-navbtn').forEach(btn => {
      btn.onclick = () => {
        const tab = btn.dataset.sbtab;
        if (this.isOpen && this.activeTab === tab) this.close();
        else this.open(tab);
      };
    });

    bar.append(bio, sci, ageBtn, nav);
    const hud = document.getElementById('hud') || document.body;
    hud.appendChild(bar);
    this._navBtns = [...nav.querySelectorAll('.sf-sb-navbtn')];
    this._ageBtn = ageBtn;
  }

  _buildGalaxyBanner() {
    if (document.getElementById('sfGalaxyBanner')) return;
    const b = document.createElement('div');
    b.id = 'sfGalaxyBanner';
    b.hidden = true;
    b.innerHTML = '<span class="sf-ge-tag">STARFALL EVENT</span><span class="sf-ge-title"></span><span class="sf-ge-desc"></span>';
    document.body.appendChild(b);
    this._banner = b;
  }

  _buildDrawer() {
    if (document.getElementById('sfSandboxDrawer')) return;
    const el = document.createElement('section');
    el.id = 'sfSandboxDrawer';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Living Faction Sandbox');
    el.innerHTML =
      '<div class="sf-sb-hdr">' +
        '<div class="sf-sb-tabs">' +
          '<button type="button" class="sf-sb-tab" data-tab="science">Science &amp; Fringe Lab</button>' +
          '<button type="button" class="sf-sb-tab" data-tab="diplomacy">Diplomacy &amp; Trade</button>' +
          '<button type="button" class="sf-sb-tab" data-tab="brig">Brig &amp; Trophy Armory</button>' +
          '<button type="button" class="sf-sb-tab" data-tab="evolution">Evolution &amp; Events</button>' +
        '</div>' +
        '<button type="button" class="sf-sb-close" id="sfSbClose" aria-label="Close">&times;</button>' +
      '</div>' +
      '<div class="sf-sb-body" id="sfSbBody"></div>';

    document.body.appendChild(el);
    this._drawer = el;
    this._body = el.querySelector('#sfSbBody');
    el.querySelector('#sfSbClose').onclick = () => this.close();
    el.querySelectorAll('.sf-sb-tab').forEach(btn => { btn.onclick = () => this.open(btn.dataset.tab); });
  }

  _bindHotkeys() {
    window.addEventListener('keydown', ev => {
      if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
      if (this.g.dc && this.g.dc.active) return;
      if (ev.code === 'KeyT' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        if (this.isOpen && this.activeTab === 'science') this.close();
        else this.open('science');
      } else if (ev.code === 'KeyK' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        if (this.isOpen && this.activeTab === 'diplomacy') this.close();
        else this.open('diplomacy');
      } else if (ev.code === 'Escape' && this.isOpen) {
        ev.preventDefault(); ev.stopImmediatePropagation();
        this.close();
      }
    });
  }

  open(tab = 'science') {
    this.activeTab = tab;
    this.isOpen = true;
    if (this._drawer) this._drawer.hidden = false;
    this._syncTabs();
    this.render();
  }

  close() {
    this.isOpen = false;
    if (this._drawer) this._drawer.hidden = true;
    this._syncTabs();
  }

  _syncTabs() {
    if (this._drawer) this._drawer.querySelectorAll('.sf-sb-tab').forEach(b => b.classList.toggle('is-active', b.dataset.tab === this.activeTab));
    if (this._navBtns) this._navBtns.forEach(b => b.classList.toggle('is-active', this.isOpen && b.dataset.sbtab === this.activeTab));
  }

  update() {
    const st = this.sys.getState();
    const bioEl = document.getElementById('bioFoodVal');
    const sciEl = document.getElementById('sciVal');
    if (bioEl) bioEl.textContent = String(st.bioFood);
    if (sciEl) sciEl.textContent = String(st.science);

    if (this._ageBtn && this.g.isAgesMode) {
      const nextAge = AGES_ERAS[st.era + 1];
      const current = AGES_ERAS[st.era] || AGES_ERAS[0];
      this._ageBtn.textContent = nextAge ? current.name + ' → ' + nextAge.name : current.name;
      this._ageBtn.disabled = true;
    } else if (this._ageBtn) {
      const next = V47_ERAS[st.era + 1];
      if (!next) { this._ageBtn.textContent = 'Era 4/4 Max'; this._ageBtn.disabled = true; }
      else {
        const chk = this.sys.canAdvanceEra(this.g.me);
        this._ageBtn.textContent = 'Era ' + (st.era + 2) + ': ' + next.name + ' ($' + next.cost.credits + ' · ' + next.cost.bioFood + 'B · ' + next.cost.science + 'S)';
        this._ageBtn.disabled = !chk.ok;
      }
    }

    if (this._banner) {
      const ev = st.activeEvent;
      if (ev) {
        this._banner.hidden = false;
        this._banner.classList.toggle('is-ion', ev.id === 'ion');
        this._banner.querySelector('.sf-ge-title').textContent = ev.title;
        this._banner.querySelector('.sf-ge-desc').textContent = ev.desc;
      } else {
        this._banner.hidden = true;
      }
    }

    const now = performance.now();
    if (this.isOpen && now - this._lastRefresh > 450) {
      this._lastRefresh = now;
      this.render();
    }
  }

  render() {
    if (!this._body) return;
    const st = this.sys.getState();
    if (this.activeTab === 'science') this._renderScience(st);
    else if (this.activeTab === 'diplomacy') this._renderDiplomacy(st);
    else if (this.activeTab === 'brig') this._renderBrig(st);
    else this._renderEvolution(st);
  }

  _renderScience(st) {
    const fringeNodes = this.sys.getRaceFringeNodes();
    const stdHtml = STANDARD_SCIENCE.map(n => {
      const done = st.standardTechs.includes(n.id);
      const canAfford = st.credits >= n.cost.credits && st.science >= n.cost.science;
      return '<div class="sf-card' + (done ? ' is-done' : '') + '">' +
        '<div class="sf-card-top"><span class="sf-card-title">' + n.name + '</span><span class="sf-card-cost">$' + n.cost.credits + ' · ' + n.cost.science + ' Sci</span></div>' +
        '<div class="sf-card-desc">' + n.desc + '</div>' +
        '<button type="button" class="sf-act-btn" data-std="' + n.id + '"' + (done || !canAfford ? ' disabled' : '') + '>' + (done ? 'Researched' : 'Research') + '</button>' +
      '</div>';
    }).join('');

    const fringeHtml = fringeNodes.map(n => {
      const done = st.fringeTechs.includes(n.id);
      return '<div class="sf-card is-fringe-card' + (done ? ' is-done' : '') + '">' +
        '<div class="sf-card-top"><span class="sf-card-title">' + n.name + '</span><span class="sf-card-cost">$' + n.cost.credits + ' · ' + n.cost.science + ' Sci</span></div>' +
        '<div class="sf-fringe-split">' +
          '<div class="sf-fringe-gain"><b>YOU WILL GAIN</b>' + n.gain + '</div>' +
          '<div class="sf-fringe-loss"><b>PERMANENT SACRIFICE</b>' + n.loss + '</div>' +
        '</div>' +
        '<button type="button" class="sf-act-btn is-danger" data-fringe="' + n.id + '"' + (done ? ' disabled' : '') + '>' + (done ? 'Locked In Forever' : 'Initiate 2.0s Hold Sacrifice') + '</button>' +
      '</div>';
    }).join('');

    this._body.innerHTML =
      '<div class="sf-summary-strip"><span>' + (this.g.isAgesMode ? 'Age: ' : 'Era: ') + '<b>' + st.eraName + '</b> (' + (st.era + 1) + '/' + (this.g.isAgesMode ? AGES_ERAS.length : 4) + ')</span><span>Credits: <b>$' + st.credits + '</b> · Bio-Food: <b>' + st.bioFood + '</b> · Science: <b>' + st.science + '</b></span></div>' +
      '<div class="sf-sci-grid">' +
        '<div class="sf-sci-col"><div class="sf-col-hdr"><h3>Standard Science</h3><span class="sf-col-badge">Clean Upgrades</span></div>' + stdHtml + '</div>' +
        '<div class="sf-sci-col is-fringe"><div class="sf-col-hdr"><h3>Fringe Science</h3><span class="sf-col-badge">Irreversible · 2.0s Hold</span></div>' + fringeHtml + '</div>' +
      '</div>';

    this._body.querySelectorAll('[data-std]').forEach(btn => { btn.onclick = () => { this.sys.researchStandard(btn.dataset.std, false); this.render(); }; });
    this._body.querySelectorAll('[data-fringe]').forEach(btn => { btn.onclick = () => { this.sys.openFringeConfirm(btn.dataset.fringe); }; });
  }

  _renderDiplomacy(st) {
    const rows = st.diplomacy.map(d => {
      const cls = d.stance === 'allied' ? 'sf-stance-allied' : d.stance === 'trade' ? 'sf-stance-trade' : d.stance === 'hostile' ? 'sf-stance-hostile' : 'sf-stance-neutral';
      return '<div class="sf-faction-row">' +
        '<div><div class="sf-card-title">' + d.name + ' <span class="sf-stance-pill ' + cls + '">' + d.stance + '</span></div>' +
        '<div class="sf-card-desc" style="margin:2px 0 0">Relation: ' + d.relation + ' · Convoys Completed: ' + d.convoysCompleted + '</div></div>' +
        '<div class="sf-btn-group">' +
          '<button type="button" class="sf-act-btn is-gold" data-convoy="' + d.team + '"' + (st.tradeLocked ? ' disabled' : '') + '>Dispatch Trade Convoy</button>' +
          '<button type="button" class="sf-act-btn" data-pact="' + d.team + '"' + (st.tradeLocked ? ' disabled' : '') + '>Propose Trade Pact</button>' +
          '<button type="button" class="sf-act-btn is-danger" data-war="' + d.team + '">Declare Raid / War</button>' +
        '</div></div>';
    }).join('');

    this._body.innerHTML =
      '<div class="sf-summary-strip"><span>Active Trade Convoys: <b>' + st.activeConvoys + '</b></span><span>' + (st.tradeLocked ? '<b style="color:#f87171">Trade Diplomacy Locked by Fringe Science</b>' : 'Trade Convoys deliver +$220 &amp; +90 Bio-Food per round-trip') + '</span></div>' +
      '<div class="sf-row-list">' + (rows || '<div class="sf-card">No rival factions active.</div>') + '</div>';

    this._body.querySelectorAll('[data-convoy]').forEach(b => { b.onclick = () => { this.sys.dispatchConvoy(Number(b.dataset.convoy)); this.render(); }; });
    this._body.querySelectorAll('[data-pact]').forEach(b => { b.onclick = () => { this.sys.setDiplomacyStance(Number(b.dataset.pact), 'trade'); this.render(); }; });
    this._body.querySelectorAll('[data-war]').forEach(b => { b.onclick = () => { this.sys.setDiplomacyStance(Number(b.dataset.war), 'hostile'); this.render(); }; });
  }

  _renderBrig(st) {
    const vipsHtml = st.capturedVips.length ? st.capturedVips.map(v => {
      const held = v.status === 'held';
      return '<div class="sf-faction-row">' +
        '<div><div class="sf-card-title">' + v.name + ' <span class="sf-stance-pill ' + (held ? 'sf-stance-trade' : 'sf-stance-neutral') + '">' + v.status.replace('_', ' ') + '</span></div>' +
        '<div class="sf-card-desc" style="margin:2px 0 0">Ransom Valuation: $' + v.ransomValue + ' · Enemy squads may attempt rescue while held</div></div>' +
        '<div class="sf-btn-group"><button type="button" class="sf-act-btn is-gold" data-ransom="' + v.id + '"' + (held ? '' : ' disabled') + '>Demand Ransom ($' + v.ransomValue + ')</button></div>' +
      '</div>';
    }).join('') : '<div class="sf-card">No enemy VIPs currently detained. Press <b>E</b> near an enemy VIP/Vault in Direct Control or launch a Raid &amp; Extract!</div>';

    const trophyHtml = st.trophies.length ? st.trophies.map(t =>
      '<div class="sf-card is-done"><div class="sf-card-top"><span class="sf-card-title">' + t.name + '</span><span class="sf-card-cost">' + t.bonus + '</span></div></div>'
    ).join('') : '<div class="sf-card">No stolen relics in Trophy Armory yet.</div>';

    this._body.innerHTML =
      '<div class="sf-summary-strip"><span>Detention Brig: <b>' + st.capturedVips.length + '</b> VIPs · Trophy Armory: <b>' + st.trophies.length + '</b> Relics</span><button type="button" class="sf-act-btn is-gold" id="sfQuickRaidBtn">Launch Raider Extract Op</button></div>' +
      '<div class="sf-sci-grid">' +
        '<div class="sf-sci-col"><div class="sf-col-hdr"><h3>Detention Brig &amp; Ransom</h3><span class="sf-col-badge">VIP Hostages</span></div><div class="sf-row-list">' + vipsHtml + '</div></div>' +
        '<div class="sf-sci-col"><div class="sf-col-hdr"><h3>Trophy Armory</h3><span class="sf-col-badge">Active Relic Bonuses</span></div>' + trophyHtml + '</div>' +
      '</div>';

    const qBtn = this._body.querySelector('#sfQuickRaidBtn');
    if (qBtn) qBtn.onclick = () => { this.sys.captureEnemyVip(); this.render(); };
    this._body.querySelectorAll('[data-ransom]').forEach(b => { b.onclick = () => { this.sys.demandRansom(b.dataset.ransom); this.render(); }; });
  }

  _renderEvolution(st) {
    const units = this.g.entities.filter(e => !e.dead && !e.isBuilding && e.team === this.g.me && e.type !== 'harvester').slice(0, 6);
    const unitHtml = units.map(u => {
      const tier = u.evoTier || 1;
      const xp = Math.floor(u.evoXp || 0);
      return '<div class="sf-faction-row">' +
        '<div><div class="sf-card-title">' + (u.def ? u.def.name : u.type) + ' <span class="sf-stance-pill sf-stance-allied">Tier ' + tier + '</span></div>' +
        '<div class="sf-card-desc" style="margin:2px 0 0">Combat DNA: ' + xp + ' · HP ' + Math.ceil(u.hp) + '/' + u.maxHp + ' · DMG ' + (u.def ? Math.round(u.def.dmg || 0) : 0) + '</div></div>' +
        '<button type="button" class="sf-act-btn" data-evo="' + u.id + '"' + (tier >= 3 ? ' disabled' : '') + '>' + (tier >= 3 ? 'Apex Tier 3' : 'Evolve to Tier ' + (tier + 1)) + '</button>' +
      '</div>';
    }).join('');

    this._body.innerHTML =
      '<div class="sf-summary-strip"><span>Evolved Units: <b>' + st.evolvedCount + '</b> · Active Star-Ore Craters: <b>' + st.craters + '</b></span>' +
        '<div class="sf-btn-group">' +
          '<button type="button" class="sf-act-btn is-gold" id="sfEvtMeteor">Trigger Meteor Shower</button>' +
          '<button type="button" class="sf-act-btn" id="sfEvtIon">Trigger Ion Storm</button>' +
          '<button type="button" class="sf-act-btn" id="sfEvtSupply">Orbital Supply Drop</button>' +
        '</div></div>' +
      '<div class="sf-row-list">' + (unitHtml || '<div class="sf-card">Train combat units to track 3-Tier Alien Evolution.</div>') + '</div>';

    this._body.querySelectorAll('[data-evo]').forEach(b => {
      b.onclick = () => {
        const u = this.g.entities.find(e => String(e.id) === b.dataset.evo);
        if (u) this.sys._evolveUnit(u, Math.min(3, (u.evoTier || 1) + 1));
        this.render();
      };
    });
    const mBtn = this._body.querySelector('#sfEvtMeteor');
    const iBtn = this._body.querySelector('#sfEvtIon');
    const sBtn = this._body.querySelector('#sfEvtSupply');
    if (mBtn) mBtn.onclick = () => { this.sys.triggerStarfallEvent('meteor'); this.render(); };
    if (iBtn) iBtn.onclick = () => { this.sys.triggerStarfallEvent('ion'); this.render(); };
    if (sBtn) sBtn.onclick = () => { this.sys.triggerStarfallEvent('supply'); this.render(); };
  }
}
