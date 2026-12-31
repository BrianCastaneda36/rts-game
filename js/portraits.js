// Renders each real in-game 3D model into a framed portrait (data URL) at startup. No external assets.
import { THREE } from './T.js';
import { makeMesh } from './models.js';
import { skyEnv } from './textures.js';
import { TEAM_CSS } from './defs.js';

export const BIO = {
  cy: { role: 'Command / construction', text: 'Mobile command hub with a rotating radar and crane. Lose it and your empire crumbles.' },
  power: { role: 'Energy', text: 'Twin cooling towers feed the grid. Low power halves production speed.' },
  refinery: { role: 'Economy', text: 'Processes raw ore into credits. Ships with a free harvester.' },
  barracks: { role: 'Infantry production', text: 'Trains riflemen and rocketeers behind a wall of sandbags.' },
  factory: { role: 'Vehicle production', text: 'Heavy assembly hall for tanks and harvesters.' },
  rifle: { role: 'Anti-infantry', text: 'Cheap, fast and plentiful. Shreds soft targets, plinks off armour.' },
  rocket: { role: 'Anti-armour', text: 'Shoulder-launched rockets that punch through tanks and buildings.' },
  demolition: { role: 'Siege · C4 Demolition', text: 'Combat sapper armed with C4 satchel charges. Right-click enemy structures (or press E / G in Direct Control) to plant and detonate.' },
  tank: { role: 'Main battle tank', text: 'Tracked armour with a high-velocity cannon. Evolves to Mk II / Mk III.' },
  harvester: { role: 'Resource gathering', text: 'Armoured ore scoop. Protect it - it is your income.' },
  vault: { role: 'Defense · anti-raid stockpile', text: 'Buried, armoured credit store. Each Vault cuts credits stolen by raiders by 40% (max 2). Available to every race.' },
  orb: { role: 'Blue Avian · air skirmisher', text: 'A luminous orb in a swept glider ring, echoing the "blue sphere" sightings of Avian contact lore. Hovers over terrain and strikes with plasma bolts. Its shield (30% of HP) soaks damage first and recharges after 5 s out of combat.' },
  shifter: { role: 'Reptilian · infiltrator', text: 'Wears a borrowed face. Enemies see one of their own soldiers until it fires or they get within a few paces. Ignored by enemy auto-targeting while disguised; its first shot from disguise deals double damage.' },
  berserker: { role: 'Nordic · melee raider', text: 'Fur-clad axe warrior of the tall, fair "Nordic" visitors. Fights harder when wounded (+50% attack speed under half HP) and plunders enemy refineries and harvesters. Cannot hit air units.' },
  swarmling: { role: 'Mantis · swarm', text: 'Cheap, fast insectoid drone. Cannot bite air units. Alone it is nothing; a hundred of them strip a base to the bones.' },
  queen: { role: 'Mantis · hive queen (max 1)', text: 'The cold intelligence at the centre of the hive. Spits acid, heals nearby Mantis and births a Swarmling every 12 seconds.' },
  warlord: { role: 'Anunnaki · winged warlord (max 2)', text: 'Bronze-armoured winged commander of the Anunnaki. Heavy armour, high firepower and commanding presence.' },
  turret: { role: 'Defense · ground turret (needs power)', text: 'Your race\'s base gun: Avian light-lance, Reptilian acid bulb, Nordic rune ballista or Mantis claw-spine launcher. Auto-targets ground units in range; goes silent when your power runs short. Cannot hit air.' },
  aaturret: { role: 'Defense · anti-air turret (needs power)', text: 'Sky-watching flak emplacement in your race\'s style. Auto-targets air units only, with long range and heavy rockets. Build one when enemy Orb Gliders show up.' },
  wall: { role: 'Defense · wall segment', text: 'A 6-unit wall section. Drag a line to lay several; ends snap to your existing walls. Blocks every unit, friend or foe, so leave room for a Gate.' },
  gate: { role: 'Defense · gate', text: 'A 6-unit gate that snaps into your wall lines (drop it on a wall to swap it). Opens for your own units and stays shut to enemies, who have to break through.' },
  wonder: { role: 'Wonder · victory condition', text: 'A golden star-spire that broadcasts your dominion across the galaxy. Keep it standing for 7 minutes to win the match. If it falls, the clock resets. Every rival will come for it.' },
  lm_colony: { role: 'Landmark · advances to Colony Age', text: 'A deep-space beacon planted on the landing site. Its pulse calls in colonist ships and tells the galaxy this world is claimed. Unlocks the War Factory and Rocketeers.' },
  lm_interstellar: { role: 'Landmark · advances to Interstellar Age', text: 'A ring-gate that folds space between colonies. Supply lines tighten, armour improves, and Tank Mk II designs come online.' },
  lm_dominion: { role: 'Landmark · advances to Galactic Dominion', text: 'A stepped citadel crowned by a singing crystal obelisk. Seat of a galactic empire: longer-range weapons, hardened units and Tank Mk III.' },
};

// Portraits render a few per frame from Game.frame() (portraitQueue().step), right before the game's own render in the same
// rAF, so the canvas never presents a portrait-sized frame. Startup no longer pays for all of them (2.3 s on SwiftShader).
export function portraitQueue(renderer, team, tierOf = () => 0, size = 160) {
  const out = {}, types = ['cy', 'power', 'refinery', 'barracks', 'factory', 'rifle', 'rocket', 'tank', 'harvester', 'lm_colony', 'lm_interstellar', 'lm_dominion', 'vault', 'orb', 'shifter', 'berserker', 'swarmling', 'queen', 'warlord', 'wonder', 'turret', 'aaturret', 'wall', 'gate'];
  let scene = null, cam = null;
  const q = { out, pending: types.slice(), done: false, onDone: null };
  q.step = (n = 2) => {
    if (!q.pending.length) return;
    const prevSize = new THREE.Vector2(); renderer.getSize(prevSize); const prevPR = renderer.getPixelRatio();
    const prevClear = new THREE.Color(); renderer.getClearColor(prevClear); const prevAlpha = renderer.getClearAlpha();
    if (!scene) {
      scene = new THREE.Scene(); scene.environment = skyEnv();
      scene.add(new THREE.HemisphereLight(0xdfeaff, 0x30281e, 1.1));
      const key = new THREE.DirectionalLight(0xfff0dc, 3.2); key.position.set(4, 6, 5); scene.add(key);
      const rim = new THREE.DirectionalLight(0x9fc8ff, 2.2); rim.position.set(-5, 3, -6); scene.add(rim);
      cam = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
    }
    // v41: draw the portrait into the top-left corner of the full-size canvas with viewport + scissor instead of resizing the
    // canvas to 160x160. Resizing reallocated the drawing buffer, and restoring it stalled the main thread for seconds
    // (WebGLRenderer.setSize 0.8-8.6 s per portrait). The game renders the full frame later in the same rAF, so nothing shows.
    // Only the WebGLRenderer has getViewport/getScissor; the WebGPU renderer keeps the original resize path.
    const corner = !renderer.isWebGPURenderer && typeof renderer.getViewport === 'function' && typeof renderer.getScissor === 'function' && typeof renderer.getScissorTest === 'function';
    if (!corner) {
      try {
        renderer.setPixelRatio(1); renderer.setSize(size, size, false); renderer.setClearColor(0x000000, 0);
        for (const type of q.pending.splice(0, n)) out[type] = shot(renderer, scene, cam, type, team, tierOf, size);
      } catch (e) { console.warn('Portrait rendering failed', e); q.pending.length = 0; }
      renderer.setPixelRatio(prevPR); renderer.setSize(prevSize.x, prevSize.y, false); renderer.setClearColor(prevClear, prevAlpha);
    } else {
    const prevVP = renderer.getViewport(new THREE.Vector4()), prevSC = renderer.getScissor(new THREE.Vector4()), prevST = renderer.getScissorTest();
    const prevRT = renderer.getRenderTarget(), prevShadow = renderer.shadowMap.autoUpdate;
    const ps = Math.min(size, prevSize.x, prevSize.y), py = prevSize.y - ps;
    try {
      renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = false;
      renderer.setViewport(0, py, ps, ps); renderer.setScissor(0, py, ps, ps); renderer.setScissorTest(true); renderer.setClearColor(0x000000, 0);
      for (const type of q.pending.splice(0, n)) out[type] = shot(renderer, scene, cam, type, team, tierOf, size, 0, 0, ps * prevPR);
    } catch (e) { console.warn('Portrait rendering failed', e); q.pending.length = 0; }
    // v42: wipe the portrait corner before the game renders. If the game's own frame (e.g. a blank post pass) does not cover it,
    // leftover portrait pixels made a blank canvas read as lit, so the post-blank check was caught late (draw 102 instead of 12).
    try {
      const gl = renderer.getContext();
      renderer.setRenderTarget(null); renderer.setScissor(0, py, ps, ps); renderer.setScissorTest(true); renderer.setClearColor(0x000000, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    } catch (e) {}
    renderer.setViewport(prevVP); renderer.setScissor(prevSC); renderer.setScissorTest(prevST); renderer.setRenderTarget(prevRT); renderer.shadowMap.autoUpdate = prevShadow;
    renderer.setClearColor(prevClear, prevAlpha);
    }
    if (!q.pending.length && !q.done) { q.done = true; if (q.onDone) q.onDone(); }
  };
  // v41: start compiling the portrait programs ahead of time (behind the loading screen). Portrait scenes use their own lights,
  // so their programs differ from the match's; compiling them on first use blocked the main thread 4-5.5 s per portrait.
  q.precompile = () => {
    const added = [];
    try {
      if (!scene) {
        scene = new THREE.Scene(); scene.environment = skyEnv();
        scene.add(new THREE.HemisphereLight(0xdfeaff, 0x30281e, 1.1));
        const key = new THREE.DirectionalLight(0xfff0dc, 3.2); key.position.set(4, 6, 5); scene.add(key);
        const rim = new THREE.DirectionalLight(0x9fc8ff, 2.2); rim.position.set(-5, 3, -6); scene.add(rim);
        cam = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
      }
      for (const type of types) { const m = makeMesh(type, team, 1, tierOf(type)); m.remove(m.userData.ring); scene.add(m); added.push(m); }
      if (renderer.compile) renderer.compile(scene, cam);
    } catch (e) { console.warn('Portrait precompile failed', e); }
    for (const m of added) scene.remove(m);
  };
  return q;
}
function shot(renderer, scene, cam, type, team, tierOf, size, sx = 0, sy = 0, ss = size) {
      const m = makeMesh(type, team, 1, tierOf(type)); m.remove(m.userData.ring); m.rotation.y = -0.6; scene.add(m);
      const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
      const R = Math.max(sz.x, sz.y, sz.z) * 0.62, dist = R / Math.tan(THREE.MathUtils.degToRad(15));
      cam.position.set(c.x + dist * 0.55, c.y + dist * 0.42, c.z + dist * 0.72); cam.lookAt(c.x, c.y - sz.y * 0.05, c.z);
      renderer.render(scene, cam);
      const cv = document.createElement('canvas'); cv.width = cv.height = size; const x = cv.getContext('2d');
      const tc = TEAM_CSS[team] || TEAM_CSS[0], g = x.createRadialGradient(size * 0.5, size * 0.42, 4, size * 0.5, size * 0.5, size * 0.75);
      g.addColorStop(0, '#3a4c60'); g.addColorStop(0.55, '#16202c'); g.addColorStop(1, '#05080c'); x.fillStyle = g; x.fillRect(0, 0, size, size);
      x.globalAlpha = 0.22; x.fillStyle = tc; x.fillRect(0, 0, size, size); x.globalAlpha = 1;
      x.strokeStyle = 'rgba(255,255,255,0.05)'; for (let i = 0; i < size; i += 8) { x.beginPath(); x.moveTo(0, i); x.lineTo(size, i); x.stroke(); }
      x.drawImage(renderer.domElement, sx, sy, ss, ss, 0, 0, size, size); // v41: top-left corner of the full canvas
      const v = x.createRadialGradient(size / 2, size / 2, size * 0.35, size / 2, size / 2, size * 0.75); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.65)'); x.fillStyle = v; x.fillRect(0, 0, size, size);
      x.strokeStyle = tc; x.lineWidth = 3; x.strokeRect(1.5, 1.5, size - 3, size - 3);
      cv.__pt = type; scene.remove(m); return cv; // v41: keep the drawn canvas instead of toDataURL('image/png'), whose readback/encode stalled the main thread for seconds
}

export function renderPortraits(renderer, team, tierOf = () => 0, size = 160) {
  const out = {}, types = ['cy', 'power', 'refinery', 'barracks', 'factory', 'rifle', 'rocket', 'tank', 'harvester', 'lm_colony', 'lm_interstellar', 'lm_dominion', 'vault', 'orb', 'shifter', 'berserker', 'swarmling', 'queen', 'wonder', 'turret', 'aaturret', 'wall', 'gate'];
  const prevSize = new THREE.Vector2(); renderer.getSize(prevSize); const prevPR = renderer.getPixelRatio();
  const prevClear = new THREE.Color(); renderer.getClearColor(prevClear); const prevAlpha = renderer.getClearAlpha();
  const scene = new THREE.Scene(); scene.environment = skyEnv();
  scene.add(new THREE.HemisphereLight(0xdfeaff, 0x30281e, 1.1));
  const key = new THREE.DirectionalLight(0xfff0dc, 3.2); key.position.set(4, 6, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fc8ff, 2.2); rim.position.set(-5, 3, -6); scene.add(rim);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  try {
    renderer.setPixelRatio(1); renderer.setSize(size, size, false); renderer.setClearColor(0x000000, 0);
    for (const type of types) {
      const m = makeMesh(type, team, 1, tierOf(type)); m.remove(m.userData.ring); m.rotation.y = -0.6; scene.add(m);
      const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
      const R = Math.max(sz.x, sz.y, sz.z) * 0.62, dist = R / Math.tan(THREE.MathUtils.degToRad(15));
      cam.position.set(c.x + dist * 0.55, c.y + dist * 0.42, c.z + dist * 0.72); cam.lookAt(c.x, c.y - sz.y * 0.05, c.z);
      renderer.render(scene, cam);
      const cv = document.createElement('canvas'); cv.width = cv.height = size; const x = cv.getContext('2d');
      const tc = TEAM_CSS[team] || TEAM_CSS[0], g = x.createRadialGradient(size * 0.5, size * 0.42, 4, size * 0.5, size * 0.5, size * 0.75);
      g.addColorStop(0, '#3a4c60'); g.addColorStop(0.55, '#16202c'); g.addColorStop(1, '#05080c'); x.fillStyle = g; x.fillRect(0, 0, size, size);
      x.globalAlpha = 0.22; x.fillStyle = tc; x.fillRect(0, 0, size, size); x.globalAlpha = 1;
      x.strokeStyle = 'rgba(255,255,255,0.05)'; for (let i = 0; i < size; i += 8) { x.beginPath(); x.moveTo(0, i); x.lineTo(size, i); x.stroke(); }
      x.drawImage(renderer.domElement, 0, 0, size, size);
      const v = x.createRadialGradient(size / 2, size / 2, size * 0.35, size / 2, size / 2, size * 0.75); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.65)'); x.fillStyle = v; x.fillRect(0, 0, size, size);
      x.strokeStyle = tc; x.lineWidth = 3; x.strokeRect(1.5, 1.5, size - 3, size - 3);
      out[type] = cv.toDataURL('image/png');
      scene.remove(m);
    }
  } catch (e) { console.warn('Portrait rendering failed', e); }
  renderer.setPixelRatio(prevPR); renderer.setSize(prevSize.x, prevSize.y, false); renderer.setClearColor(prevClear, prevAlpha);
  return out;
}
