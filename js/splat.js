// 6c terrain: 4-layer height-blended CC0 Poly Haven 1K PBR splat (grass / dirt / rock / wet sand)
// v62 T1: real CC0 scanned PBR texture sets (assets/terrain/pbr/), stochastic hash-offset anti-tiling,
// distance-faded detail -> calm baked albedo at aerial range, mip/LOD bias, distance-faded PBR normal
// & roughness (including glossy wet shoreline), and 100% synced GLSL + TSL splat paths.
import { THREE } from './T.js';
import { GLB } from './glb.js';

// v64: base plateau positions (same as BASES in terrain.js) and plateau albedo multiplier.
const BASES = [{ x: -60, z: 60 }, { x: 60, z: -60 }, { x: 60, z: 60 }, { x: -60, z: -60 }];
const PLATEAU_ALBEDO = 0.66;

// v63: slight terrain-only saturation lift; the overall grade keeps saturation restrained.
const terrainSat = new URLSearchParams(location.search).get('grade') === '0' ? 1.0 : 1.18;
const LAYERS = ['grass', 'dirt', 'rock', 'sand'];
const TILE = [0.032, 0.030, 0.036, 0.034];
const V = 'v=62';

export async function loadLayers() {
  if (!GLB.ktx2Loader && GLB.ktx2Ready) await GLB.ktx2Ready;
  const tl = new THREE.TextureLoader();
  const loadMap = (url, srgb) => tl.loadAsync(url).then(t => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  });
  const [diff, nor, rough] = await Promise.all([
    Promise.all(LAYERS.map(n => loadMap(`assets/terrain/pbr/${n}_diff.webp?${V}`, true))),
    Promise.all(['grass', 'rock'].map(n => loadMap(`assets/terrain/pbr/${n}_nor.webp?${V}`, false))),
    Promise.all(['grass', 'rock'].map(n => loadMap(`assets/terrain/pbr/${n}_rough.webp?${V}`, false))),
  ]);
  return { diff, nor, rough };
}

export function makeSplatMaterial(renderer, base, tx) {
  const { splat, macro } = base.map.userData;
  const diff = Array.isArray(tx) ? tx : tx.diff;
  const nor = Array.isArray(tx) ? null : tx.nor;
  const rough = Array.isArray(tx) ? null : tx.rough;
  if (renderer.isWebGPURenderer && THREE.MeshStandardNodeMaterial) {
    return tslSplat(base, diff, nor, rough, splat, macro);
  }
  macro.colorSpace = THREE.NoColorSpace;
  const m = new THREE.MeshStandardMaterial({
    map: macro,
    normalMap: (nor && nor[0]) || base.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: (rough && rough[0]) || base.roughnessMap || null,
    roughness: 0.90,
    metalness: 0.03,
    envMapIntensity: 0.65,
  });
  m.userData.v62PbrSplat = true;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, {
      tG: { value: diff[0] },
      tD: { value: diff[1] },
      tR: { value: diff[2] },
      tS: { value: diff[3] },
      tNG: { value: (nor && nor[0]) || base.normalMap },
      tNR: { value: (nor && nor[1]) || (nor && nor[0]) || base.normalMap },
      tRG: { value: (rough && rough[0]) || base.roughnessMap || macro },
      tRR: { value: (rough && rough[1]) || (rough && rough[0]) || macro },
      tSplat: { value: splat },
      tAlbedo: { value: base.map },
      sfTerrainSat: { value: terrainSat },
    });
    sh.vertexShader = 'varying vec3 vTW; varying vec3 vTN;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n vTW = (modelMatrix * vec4(transformed, 1.0)).xyz; vTN = normal;'
    );
    sh.fragmentShader = [
      'uniform sampler2D tG, tD, tR, tS, tNG, tNR, tRG, tRR, tSplat, tAlbedo; uniform float sfTerrainSat;',
      'varying vec3 vTW; varying vec3 vTN;',
      'vec2 sfHash22(vec2 p) {',
      '  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));',
      '  p3 += dot(p3, p3.yzx + 33.33);',
      '  return fract((p3.xx + p3.yz) * p3.zy);',
      '}',
      'vec3 sfTexStoch(sampler2D tex, vec2 uv, float lodBias) {',
      '  vec2 cell = floor(uv); vec2 f = fract(uv);',
      '  vec2 oA = sfHash22(cell);',
      '  vec2 oB = sfHash22(cell + vec2(1.0, 1.0));',
      '  vec2 uvB = vec2(uv.x * 0.866 - uv.y * 0.5, uv.x * 0.5 + uv.y * 0.866) + oB;',
      '  float w = smoothstep(0.15, 0.85, 0.5 * (f.x + f.y));',
      '  return mix(texture2D(tex, uv + oA, lodBias).rgb, texture2D(tex, uvB, lodBias).rgb, w);',
      '}',
    ].join('\n') + '\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `
      vec4 sp = texture2D(tSplat, vMapUv);
      vec2 w = vTW.xz;
      float sfCamD = length(vTW - cameraPosition);
      float sfDetailF = smoothstep(42.0, 12.0, sfCamD);
      float sfLod = mix(2.35, 0.0, sfDetailF);
      vec3 cg = sfTexStoch(tG, w * 0.032, sfLod);
      vec3 cd = sfTexStoch(tD, w * 0.030, sfLod);
      vec3 cs = texture2D(tS, w * 0.034, sfLod).rgb * vec3(0.95, 0.88, 0.76);
      vec3 nn = normalize(vTN);
      vec3 bn = abs(nn); bn = pow(bn, vec3(4.0)); bn /= (bn.x + bn.y + bn.z);
      vec3 cr = texture2D(tR, vTW.zy * 0.036, sfLod * 0.75).rgb * bn.x
              + texture2D(tR, w * 0.036, sfLod * 0.75).rgb * bn.y
              + texture2D(tR, vTW.xy * 0.036, sfLod * 0.75).rgb * bn.z;
      float sfSlopeRock = smoothstep(0.14, 0.40, 1.0 - nn.y);
      vec4 hgt = vec4(dot(cg, vec3(0.333)), dot(cd, vec3(0.333)), dot(cr, vec3(0.333)), dot(cs, vec3(0.333))) * 1.25;
      vec4 wt = sp + hgt * 0.24 * step(0.02, sp);
      float mx = max(max(wt.x, wt.y), max(wt.z, wt.w));
      wt = max(wt - (mx - 0.62), 0.0);
      wt /= max(1e-4, dot(wt, vec4(1.0)));
      vec3 col = cg * wt.x + cd * wt.y + cr * wt.z + cs * wt.w;
      float b1 = 0.5 + 0.5 * sin(w.x * 0.017 + sin(w.y * 0.013) * 1.4);
      float b2 = 0.5 + 0.5 * cos(w.y * 0.021 - cos(w.x * 0.015) * 1.2);
      vec3 broadTint = mix(vec3(0.86, 0.96, 0.82), vec3(1.06, 0.98, 0.84), b1 * 0.62 + b2 * 0.38);
      col = mix(col, vec3(dot(col, vec3(0.30, 0.58, 0.12))) * broadTint, 0.32);
      float mac = mix(0.68, 1.00, texture2D(map, vMapUv).r);
      vec3 splatCol = col * mac * 0.74;
      vec3 bakedCol = texture2D(tAlbedo, vMapUv).rgb * mix(0.74, 0.86, b1 * 0.5 + b2 * 0.5);
      vec3 finalCol = mix(bakedCol, splatCol, mix(0.76, 1.0, sfDetailF));
      finalCol = mix(finalCol, cr * mac * 0.74 * vec3(0.94, 0.96, 1.0), sfSlopeRock * 0.78);
      float sfNearF = smoothstep(26.0, 4.0, sfCamD);
      vec3 micro = mix(texture2D(tG, w * 0.16).rgb, texture2D(tD, w * 0.18).rgb, wt.y);
      float microLum = dot(micro, vec3(0.30, 0.58, 0.12));
      finalCol *= mix(1.0, 0.76 + microLum * 0.52, sfNearF * 0.65);
      // v64: darken sandy/dry-dirt base plateaus (splat + baked albedo), blended with grass and dirt patches.
      // Mid-map is unchanged; close third-person views keep more of their brightness.
      float sfBaseD = min(min(length(w - vec2(-60.0, 60.0)), length(w - vec2(60.0, -60.0))),
                          min(length(w - vec2(60.0, 60.0)), length(w - vec2(-60.0, -60.0))));
      float sfPatch = 0.5 + 0.25 * sin(w.x * 0.16 + sin(w.y * 0.11) * 1.8) + 0.25 * cos(w.y * 0.14 - sin(w.x * 0.09) * 1.6);
      float sfPlateau = 1.0 - smoothstep(34.0, 58.0, sfBaseD + (sfPatch - 0.5) * 6.0);
      sfPlateau *= mix(0.40, 1.0, smoothstep(7.0, 18.0, cameraPosition.y - vTW.y));
      vec3 sfVar = mix(vec3(1.06, 0.92, 0.76), vec3(0.68, 0.91, 0.52), smoothstep(0.30, 0.70, sfPatch));
      vec3 sfPlateauCol = mix(finalCol, vec3(dot(finalCol, vec3(0.2126, 0.7152, 0.0722))), 0.15) * sfVar * ${PLATEAU_ALBEDO.toFixed(2)};
      finalCol = mix(finalCol, sfPlateauCol, sfPlateau);
      float sfWetShore = smoothstep(-1.45, -2.18, vTW.y);
      vec3 wetMud = mix(cs * 0.28, vec3(0.14, 0.11, 0.07), 0.58);
      finalCol = mix(finalCol, wetMud * (0.72 + 0.48 * dot(finalCol, vec3(0.3, 0.58, 0.12))), sfWetShore * 0.88);
      float sfRockW = clamp(wt.z + sfSlopeRock * 0.85, 0.0, 1.0);
      finalCol = max(mix(vec3(dot(finalCol, vec3(0.2126, 0.7152, 0.0722))), finalCol, sfTerrainSat), vec3(0.0));
      diffuseColor.rgb *= finalCol;`)
      .replace('#include <roughnessmap_fragment>', `
      float roughnessFactor = roughness;
      float rGround = texture2D(tRG, w * 0.032, sfLod).g;
      float rRock = texture2D(tRR, w * 0.036, sfLod * 0.75).g;
      float rMix = mix(rGround, rRock, sfRockW);
      roughnessFactor = clamp(mix(0.86, rMix * 0.96 + 0.08, mix(0.15, 1.0, sfDetailF)), 0.30, 0.98);
      roughnessFactor = mix(roughnessFactor, 0.32, sfWetShore * 0.85);`)
      .replace('#include <normal_fragment_maps>', `
      #ifdef USE_NORMALMAP_OBJECTSPACE
        normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
        #ifdef FLIP_SIDED
          normal = - normal;
        #endif
        #ifdef DOUBLE_SIDED
          normal = normal * faceDirection;
        #endif
        normal = normalize( normalMatrix * normal );
      #elif defined( USE_NORMALMAP_TANGENTSPACE )
        vec3 nG = texture2D(tNG, w * 0.032, sfLod).xyz * 2.0 - 1.0;
        vec3 nR = texture2D(tNR, w * 0.036, sfLod * 0.75).xyz * 2.0 - 1.0;
        vec3 mapN = normalize(mix(nG, nR, sfRockW));
        vec3 nNear = texture2D(tNG, w * 0.15).xyz * 2.0 - 1.0;
        mapN = normalize(vec3(mapN.xy + nNear.xy * (sfNearF * 0.55), mapN.z));
        float sfNormFade = mix(0.16, 0.96, sfDetailF) + sfNearF * 0.22;
        mapN.xy *= normalScale * sfNormFade;
        normal = normalize( tbn * mapN );
      #endif`);
  };
  m.customProgramCacheKey = () => 'splat4_pbr_v64';
  return m;
}

function tslSplat(base, diff, nor, rough, splat, macro) {
  const {
    texture, uv, positionWorld, cameraPosition, normalGeometry,
    vec2, vec3, vec4, float, max, min, dot, abs, pow, step, mix, smoothstep,
    sin, cos, floor, fract, clamp, normalMap,
  } = THREE;
  macro.colorSpace = THREE.NoColorSpace;
  const m = new THREE.MeshStandardNodeMaterial({
    roughness: 0.90,
    metalness: 0.03,
    envMapIntensity: 0.65,
  });
  m.userData.v62PbrSplat = true;

  const hash22 = p => {
    const h1 = fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
    const h2 = fract(sin(dot(p, vec2(269.5, 183.3))).mul(43758.5453));
    return vec2(h1, h2);
  };
  const texStoch = (tex, uvp, bias) => {
    const cell = floor(uvp);
    const f = fract(uvp);
    const oA = hash22(cell);
    const oB = hash22(cell.add(vec2(1.0, 1.0)));
    const uvB = vec2(uvp.x.mul(0.866).sub(uvp.y.mul(0.5)), uvp.x.mul(0.5).add(uvp.y.mul(0.866))).add(oB);
    const w = smoothstep(float(0.15), float(0.85), f.x.add(f.y).mul(0.5));
    return mix(texture(tex, uvp.add(oA)).bias(bias).rgb, texture(tex, uvB).bias(bias).rgb, w);
  };

  const w = positionWorld.xz;
  const camD = positionWorld.sub(cameraPosition).length();
  const detailF = smoothstep(float(42.0), float(12.0), camD);
  const lodBias = mix(float(2.35), float(0.0), detailF);
  const rockBias = lodBias.mul(0.75);
  const sp = texture(splat, uv());

  const cg = texStoch(diff[0], w.mul(TILE[0]), lodBias);
  const cd = texStoch(diff[1], w.mul(TILE[1]), lodBias);
  const cs = texture(diff[3], w.mul(TILE[3])).bias(lodBias).rgb.mul(vec3(0.95, 0.88, 0.76));
  let bn = pow(abs(normalGeometry), vec3(4.0));
  bn = bn.div(bn.x.add(bn.y).add(bn.z));
  const cr = texture(diff[2], positionWorld.zy.mul(TILE[2])).bias(rockBias).rgb.mul(bn.x)
    .add(texture(diff[2], w.mul(TILE[2])).bias(rockBias).rgb.mul(bn.y))
    .add(texture(diff[2], positionWorld.xy.mul(TILE[2])).bias(rockBias).rgb.mul(bn.z));
  const slopeRock = smoothstep(float(0.14), float(0.40), float(1.0).sub(normalGeometry.y));

  const third = vec3(0.333);
  const hgt = vec4(dot(cg, third), dot(cd, third), dot(cr, third), dot(cs, third)).mul(1.25);
  let wt = sp.add(hgt.mul(0.24).mul(step(0.02, sp)));
  const mx = max(max(wt.x, wt.y), max(wt.z, wt.w));
  wt = max(wt.sub(mx.sub(0.62)), 0.0);
  wt = wt.div(max(1e-4, dot(wt, vec4(1.0))));
  let col = cg.mul(wt.x).add(cd.mul(wt.y)).add(cr.mul(wt.z)).add(cs.mul(wt.w));

  const b1 = sin(w.x.mul(0.017).add(sin(w.y.mul(0.013)).mul(1.4))).mul(0.5).add(0.5);
  const b2 = cos(w.y.mul(0.021).sub(cos(w.x.mul(0.015)).mul(1.2))).mul(0.5).add(0.5);
  const broadTint = mix(vec3(0.86, 0.96, 0.82), vec3(1.06, 0.98, 0.84), b1.mul(0.62).add(b2.mul(0.38)));
  const colLum = dot(col, vec3(0.30, 0.58, 0.12));
  col = mix(col, vec3(colLum, colLum, colLum).mul(broadTint), float(0.32));

  const mac = mix(float(0.68), float(1.00), texture(macro, uv()).r);
  const splatCol = col.mul(mac).mul(0.74);
  const bakedCol = texture(base.map, uv()).rgb.mul(mix(float(0.74), float(0.86), b1.mul(0.5).add(b2.mul(0.5))));
  let finalCol = mix(bakedCol, splatCol, mix(float(0.76), float(1.0), detailF));
  finalCol = mix(finalCol, cr.mul(mac).mul(0.74).mul(vec3(0.94, 0.96, 1.0)), slopeRock.mul(0.78));

  const nearF = smoothstep(float(26.0), float(4.0), camD);
  const micro = mix(texture(diff[0], w.mul(0.16)).rgb, texture(diff[1], w.mul(0.18)).rgb, wt.y);
  const microLum = dot(micro, vec3(0.30, 0.58, 0.12));
  finalCol = finalCol.mul(mix(float(1.0), microLum.mul(0.52).add(0.76), nearF.mul(0.65)));

  // v64: same base-plateau correction as the GLSL path.
  let baseD = w.sub(vec2(BASES[0].x, BASES[0].z)).length();
  for (const b of BASES.slice(1)) baseD = min(baseD, w.sub(vec2(b.x, b.z)).length());
  const patchN = sin(w.x.mul(0.16).add(sin(w.y.mul(0.11)).mul(1.8))).mul(0.25)
    .add(cos(w.y.mul(0.14).sub(sin(w.x.mul(0.09)).mul(1.6))).mul(0.25)).add(0.5);
  const aerial = smoothstep(float(7.0), float(18.0), cameraPosition.y.sub(positionWorld.y));
  const plateau = float(1.0).sub(smoothstep(float(34.0), float(58.0), baseD.add(patchN.sub(0.5).mul(6.0))))
    .mul(mix(float(0.40), float(1.0), aerial));
  const plateauVar = mix(vec3(1.06, 0.92, 0.76), vec3(0.68, 0.91, 0.52), smoothstep(float(0.30), float(0.70), patchN));
  const plateauLum = dot(finalCol, vec3(0.2126, 0.7152, 0.0722));
  const plateauCol = mix(finalCol, vec3(plateauLum), float(0.15)).mul(plateauVar).mul(PLATEAU_ALBEDO);
  finalCol = mix(finalCol, plateauCol, plateau);

  const wetShore = smoothstep(float(-1.45), float(-2.18), positionWorld.y);
  const wetMud = mix(cs.mul(0.28), vec3(0.14, 0.11, 0.07), float(0.58));
  const fLum = dot(finalCol, vec3(0.30, 0.58, 0.12));
  finalCol = mix(finalCol, wetMud.mul(fLum.mul(0.48).add(0.72)), wetShore.mul(0.88));
  const terrainLum = dot(finalCol, vec3(0.2126, 0.7152, 0.0722));
  finalCol = max(mix(vec3(terrainLum), finalCol, float(terrainSat)), vec3(0.0));
  m.colorNode = vec4(finalCol, float(1.0));

  const rockW = clamp(wt.z.add(slopeRock.mul(0.85)), float(0.0), float(1.0));
  if (rough && rough[0]) {
    const rG = texture(rough[0], w.mul(TILE[0])).bias(lodBias).g;
    const rR = texture(rough[1] || rough[0], w.mul(TILE[2])).bias(rockBias).g;
    const rMix = mix(rG, rR, rockW);
    const rBase = clamp(mix(float(0.86), rMix.mul(0.96).add(0.08), mix(float(0.15), float(1.0), detailF)), float(0.30), float(0.98));
    m.roughnessNode = mix(rBase, float(0.32), wetShore.mul(0.85));
  }
  if (nor && nor[0] && normalMap) {
    const nG = texture(nor[0], w.mul(TILE[0])).bias(lodBias).rgb;
    const nR = texture(nor[1] || nor[0], w.mul(TILE[2])).bias(rockBias).rgb;
    const nNear = texture(nor[0], w.mul(0.15)).rgb;
    const nMix = mix(mix(nG, nR, rockW), nNear, nearF.mul(0.42));
    const nScale = mix(float(0.16), float(0.95), detailF).add(nearF.mul(0.22));
    m.normalNode = normalMap(nMix, vec2(nScale, nScale));
  }
  return m;
}

// placement grid: a terrain-hugging patch with nav-cell lines (1.5 units) that follows the build ghost
export class PlacementGrid {
  constructor(scene, heightAt, cell = 1.5, lim = 92) {
    this.heightAt = heightAt; this.cell = cell; this.lim = lim; const R = 15, N = 30;
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    x.strokeStyle = 'rgba(160,240,255,0.9)'; x.lineWidth = 3; x.strokeRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2 * R / cell, 2 * R / cell); t.anisotropy = 4;
    const a = document.createElement('canvas'); a.width = a.height = 64; const y = a.getContext('2d'), g = y.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, '#fff'); g.addColorStop(0.6, '#888'); g.addColorStop(1, '#000'); y.fillStyle = g; y.fillRect(0, 0, 64, 64);
    this.geo = new THREE.PlaneGeometry(2 * R, 2 * R, N, N); this.geo.rotateX(-Math.PI / 2);
    const col = new Float32Array(this.geo.attributes.position.count * 3), p = this.geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const f = Math.max(0, 1 - Math.hypot(p.getX(i), p.getZ(i)) / R); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = f * f; }
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.base = p.array.slice();
    this.mat = new THREE.MeshBasicMaterial({ map: t, vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, fog: false });
    this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.renderOrder = 2; this.mesh.visible = false; this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.R = R; this.lastK = '';
  }
  update(on, cx, cz, ok) {
    this.mesh.visible = !!on; if (!on) return;
    const c = this.cell, sx = Math.round((cx + this.lim) / c) * c - this.lim, sz = Math.round((cz + this.lim) / c) * c - this.lim;
    this.mat.color.set(ok === false ? 0xff6050 : 0x9fefff);
    const k = sx + ',' + sz; if (k === this.lastK) return; this.lastK = k;
    const p = this.geo.attributes.position, b = this.base;
    for (let i = 0; i < p.count; i++) { const x = b[i * 3] + sx, z = b[i * 3 + 2] + sz; p.setXYZ(i, x, this.heightAt(x, z) + 0.08, z); }
    p.needsUpdate = true;
    const t = this.mat.map; t.offset.set(((sx - this.R + this.lim) / c) % 1, ((sz - this.R + this.lim) / c) % 1);
  }
}
