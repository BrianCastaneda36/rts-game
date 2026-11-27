// GLB models via three's own GLTFLoader (resolved by the import map to the SAME three build as the game).
// Each model is loaded once, its many small meshes are merged per material (few draw calls), it is normalised to a
// footprint size with its base at y=0, and instances are cheap clones that share geometry. Tinted variants share
// geometry and get their own cached materials. If anything fails the game keeps its procedural models.
import { THREE } from './T.js';
export const GLB = { ok: false, error: null, models: {}, singleInstance: null, tris: {} };
const MATS = {};

const DEFS = { // key -> file, target footprint (world units, max of x/z extent), extra yaw
  lm_planetfall: { f: 'L1_planetfall_drop_beacon', size: 5.0 },
  lm_colony: { f: 'L2_colony_dome_hub', size: 6.4 },
  lm_interstellar: { f: 'L3_interstellar_orbital_spire', size: 7.0 },
  lm_dominion: { f: 'L4_galactic_dominion_wonder_citadel', size: 8.4 },
  orb: { f: '01_avian_orbship', size: 3.6 },
  queen: { f: '04_mantis_queen', size: 4.6 },
  turret_BlueAvian: { f: '05_avian_turret', size: 3.2 }, gate_BlueAvian: { f: '05b_avian_gate', size: 6, axis: true }, wall_BlueAvian: { f: '06_avian_wall', size: 6, axis: true },
  turret_Reptilian: { f: '07_reptilian_turret', size: 3.2 }, gate_Reptilian: { f: '07b_reptilian_gate', size: 6, axis: true }, wall_Reptilian: { f: '08_reptilian_wall', size: 6, axis: true },
  turret_Nordic: { f: '09_nordic_turret', size: 3.2 }, gate_Nordic: { f: '09b_nordic_gate', size: 6, axis: true }, wall_Nordic: { f: '10_nordic_wall', size: 6, axis: true },
  turret_Mantis: { f: '11_mantis_turret', size: 3.2 }, gate_Mantis: { f: '11b_mantis_gate', size: 6, axis: true }, wall_Mantis: { f: '12_mantis_wall', size: 6, axis: true },
};

async function loadOne(loader, merge, key, d) {
  const gltf = await loader.loadAsync('assets/models/' + d.f + '.glb');
  const scene = gltf.scene;
  if (GLB.singleInstance === null) GLB.singleInstance = scene instanceof THREE.Object3D; // same three instance as the game?
  scene.updateMatrixWorld(true);
  const groups = new Map(); let tris = 0;
  scene.traverse(o => {
    if (!o.isMesh) return;
    let g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (g.index) g = g.toNonIndexed();
    let m = o.material;
    if (m.transmission > 0) { m = m.clone(); m.transmission = 0; m.transparent = true; m.opacity = 0.5; m.depthWrite = false; } // no extra transmission pass
    const k = m.uuid; if (!groups.has(k)) groups.set(k, { m, gs: [] }); groups.get(k).gs.push(g);
    tris += g.attributes.position.count / 3;
  });
  const root = new THREE.Group();
  for (const { m, gs } of groups.values()) { const mesh = new THREE.Mesh(merge(gs), m); mesh.castShadow = true; mesh.receiveShadow = true; root.add(mesh); }
  // normalise: footprint -> d.size, base on the ground, centred
  const box = new THREE.Box3().setFromObject(root), sz = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  if (d.axis && sz.z > sz.x) root.children.forEach(ch => ch.geometry.rotateY(Math.PI / 2)); // walls/gates run along x
  const box2 = new THREE.Box3().setFromObject(root), s2 = box2.getSize(new THREE.Vector3()), c2 = box2.getCenter(new THREE.Vector3());
  const k = d.size / Math.max(s2.x, s2.z);
  for (const ch of root.children) { ch.geometry.translate(-c2.x, -box2.min.y, -c2.z); ch.geometry.scale(k, k, k); ch.geometry.computeBoundingSphere(); }
  root.userData.height = s2.y * k;
  GLB.models[key] = root; GLB.tris[key] = Math.round(tris);
}

export async function preloadGLB() {
  try {
    const [{ GLTFLoader }, { mergeGeometries }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/utils/BufferGeometryUtils.js')]);
    const loader = new GLTFLoader();
    const res = await Promise.allSettled(Object.entries(DEFS).map(([k, d]) => loadOne(loader, mergeGeometries, k, d)));
    const bad = res.filter(r => r.status === 'rejected'); if (bad.length) console.warn('[glb] some models failed', bad.map(b => b.reason && b.reason.message));
    GLB.ok = GLB.singleInstance === true && Object.keys(GLB.models).length > 0;
    if (!GLB.ok) { GLB.error = GLB.singleInstance === false ? 'GLTFLoader returned objects from a different three.js instance' : 'no models loaded'; GLB.models = {}; }
  } catch (e) { GLB.error = e.message; console.warn('[glb] disabled, using procedural models:', e); }
  console.log('[glb]', GLB.ok ? `ready: ${Object.keys(GLB.models).length} models, single three instance` : 'disabled: ' + GLB.error);
  return GLB.ok;
}

// grey-ish materials take the tint (race/team colour); coloured/emissive parts keep their look
function tintMat(m, tint, amt) {
  const key = m.uuid + ':' + tint + ':' + amt; if (MATS[key]) return MATS[key];
  const c = m.clone(), hsl = {}; c.color.getHSL(hsl);
  if (hsl.s < 0.25) c.color.lerp(new THREE.Color(tint), amt);
  return (MATS[key] = c);
}
export function glbMesh(key, tint = null, amt = 0.55) {
  const t = GLB.models[key]; if (!t) return null;
  const g = new THREE.Group();
  for (const ch of t.children) { const m = new THREE.Mesh(ch.geometry, tint != null ? tintMat(ch.material, tint, amt) : ch.material); m.castShadow = true; m.receiveShadow = true; g.add(m); }
  g.userData.height = t.userData.height; return g;
}
