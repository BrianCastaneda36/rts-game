// Planet-holding AI factions: dig in around a central fortress, defend the planet, raid nearby colonies,
// and (when allied with a player) pay tribute in the planet's resource and stop fighting that player.
import { THREE } from './T.js';
import { PLANETS } from './planets.js';

export class FactionAI {
  constructor(g, team, pl) {
    this.g = g; this.team = team; this.pl = pl; this.P = PLANETS[pl];
    this.prodT = 6; this.raidT = 150 + Math.random() * 60; this.thinkT = 2; this.waves = [];
    this.thoughtHTML = '';
  }
  get name() { return this.P.faction; }
  removeFromWave() {}
  brain = { save() {} };
  update(dt) {
    const g = this.g, tm = g.teams[this.team], cy = g.getCY(this.team);
    if (!cy) return;
    tm.credits += dt * 6; // planetary tax income
    const ally = g.allyOf(this.team);
    if (ally != null && g.teams[ally]) { const r = g.teams[ally].res; r[this.P.res] = (r[this.P.res] || 0) + dt * 1.2; }
    if ((this.prodT -= dt) <= 0) {
      this.prodT = 9 + Math.random() * 5;
      const army = g.units(this.team).length;
      if (army < 7 + Math.floor(g.time / 120)) {
        const pick = Math.random();
        const type = pick < 0.45 ? 'rifle' : pick < 0.7 ? 'rocket' : this.pl === 1 ? 'cryo' : this.pl === 2 ? 'ptank' : 'tank';
        const def = g.tdefs[this.team].unit[type];
        if (tm.credits >= def.cost) { tm.credits -= def.cost; const a = Math.random() * 6.28; const u = g.createUnit(this.team, type, cy.pos.x + Math.cos(a) * 9, cy.pos.z + Math.sin(a) * 9, undefined, this.pl); u.moveTo = new THREE.Vector3(cy.pos.x + Math.cos(a) * 14, 0, cy.pos.z + Math.sin(a) * 14); u.moveSet = g.time; }
      }
    }
    // raid hostile colonies on this planet
    if ((this.raidT -= dt) <= 0) {
      this.raidT = 70 + Math.random() * 50;
      const targets = g.entities.filter(e => !e.dead && e.pl === this.pl && e.isBuilding && g.hostile(this.team, e.team));
      const raiders = g.units(this.team).filter(u => u.pl === this.pl && !u.target).slice(0, 5);
      if (targets.length && raiders.length >= 3) {
        const t = targets[Math.floor(Math.random() * targets.length)];
        for (const u of raiders) { u.moveTo = new THREE.Vector3(t.pos.x + (Math.random() - .5) * 6, 0, t.pos.z + (Math.random() - .5) * 6); u.moveSet = g.time; u.attackMove = true; }
      }
    }
    if ((this.thinkT -= dt) <= 0) {
      this.thinkT = 2;
      this.thoughtHTML = `<b style="color:${this.P.ui}">${this.name}</b> holds ${this.P.name}: ${g.units(this.team).length} troops, ${g.buildings(this.team).length} structures${ally != null ? ` · allied with ${g.slots[ally].name}` : ''}`;
    }
  }
}
