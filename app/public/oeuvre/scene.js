// O1 / O2 · Scène Three.js low-poly de l'œuvre (bible §6, §6.4 ; aube chaude de l'esquisse 1 & relief esquisse 3).
//
// - Terrain low-poly haute finesse (`160 × 160` perturbé par Mulberry32, `flatShading: true`) :
//   arête vive du cratère volcanique inversé, basalte anthracite `#2C2C34` et fond de cratère `#FF4500`,
//   plages dorées étroites et lisses, collines vertes, falaises grises et neiges d'altitude.
// - Volcan vivant : disque de lave émissif (`CircleGeometry`, strictement dans le cratère interne) et
//   panache de fumée low-poly animé (`InstancedMesh` d'icosaèdres gris translucides).
// - Végétation et rochers en `InstancedMesh` (déterministes via Mulberry32) : sapins low-poly placés
//   strictement sur les zones d'herbe de pente < 28° (jamais dans le volcan ni sur les falaises), et rochers côtiers.
// - Belle mer lisse d'aube (zéro polygone visible) à carte de profondeur radiale (récifs turquoise + écume animée)
//   fondue dans l'horizon pêche `#EAC9A4` de la bible DA.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TAILLE, COTE, COULEURS, fbm, n as bruitTerrain } from './terrain.js';
import { mulberry32, smoothstep, clamp } from './alea.js';

const ECHELLE_MONDE = 3.4;
const TAILLE_MONDE = TAILLE * ECHELLE_MONDE; // 122,4 unités (grand archipel aéré)
export const ECHELLE_HAUTEUR = 3.0;
export const BROUILLARD_DEFAUT = 0.0013;

/** 192 × 192 segments : cratère net et 8 îles fines tout en restant bien sous la limite CPU/GPU (250×250). */
const SEGMENTS_TERRAIN = 192;
const TAILLE_TEX_PROFONDEUR = 192;
const GRAINE_MAILLAGE = 0x1337;
const RAYON_MER = 1050;
const RAYON_CIEL = 1200;

const MAX_ARBRES = 80; // plafond bible §6.4
const MAX_ROCHERS = 56;
const NB_FUMEE = 14;

/** Amplitude des vagues : 0,08 + 0,45 × energie_moy_5 (bible §6.3). */
export function amplitudeVagues(energieMoyenne5 = 0) {
  return 0.08 + 0.45 * energieMoyenne5;
}

const DIRECTION_SOLEIL = new THREE.Vector3(-0.6, 0.52, 0.62).normalize();

// Ambiance d'aube chaude de la bible DA §7 (horizon pêche #EAC9A4) avec lumière matinale claire.
const AUBE = {
  brouillard: '#E5CAA9',
  horizon: '#EAC9A4',
  hemiCiel: 0xeef5ff,
  hemiSol: 0x133c59,
  soleil: 0xfff3df,
};

const PALETTE = {
  abysse: COULEURS.abysse,
  lagon: COULEURS.lagon,
  coursDeau: COULEURS.coursDeau,
  sableHumide: '#CFAF72',
  sableDore: '#E8D19A',
  sableNoir: COULEURS.sableNoir,
  prairie: '#52AA57',
  prairieSoleil: '#6CBE63',
  mousse: '#5D7F71',
  falaise: '#7E858F',
  basalte: '#2C2C34', // gris anthracite / basalte très sombre
  neige: COULEURS.neige,
  magma: '#FF4500',
  magmaVif: '#FFC24D',
};

// ==================== 1. CIEL D'AUBE CHAUDE À HORIZON PÊCHE (BIBLE §7) ====================

function textureCielAube() {
  const W = 512;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const data = img.data;

  const zenit = [18, 49, 79];
  const milieu = [94, 140, 160];
  const horiz = [234, 201, 164];
  const bas = [214, 184, 152];

  const sunX = DIRECTION_SOLEIL.x;
  const sunY = DIRECTION_SOLEIL.y;
  const sunZ = DIRECTION_SOLEIL.z;

  for (let py = 0; py < H; py++) {
    const v = py / (H - 1);
    const phi = v * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    let r;
    let g;
    let b;
    if (v <= 0.5) {
      const t = v / 0.5;
      const tMid = smoothstep(0.0, 0.72, t);
      const tHor = smoothstep(0.58, 1.0, t);
      r = zenit[0] * (1 - tMid) + milieu[0] * tMid;
      g = zenit[1] * (1 - tMid) + milieu[1] * tMid;
      b = zenit[2] * (1 - tMid) + milieu[2] * tMid;
      r = r * (1 - tHor) + horiz[0] * tHor;
      g = g * (1 - tHor) + horiz[1] * tHor;
      b = b * (1 - tHor) + horiz[2] * tHor;
    } else {
      const t = smoothstep(0.5, 0.75, v);
      r = horiz[0] * (1 - t) + bas[0] * t;
      g = horiz[1] * (1 - t) + bas[1] * t;
      b = horiz[2] * (1 - t) + bas[2] * t;
    }

    const bandeNuage = v < 0.49 ? smoothstep(0.12, 0.34, v) * smoothstep(0.49, 0.4, v) : 0;

    for (let px = 0; px < W; px++) {
      const theta = (px / W) * Math.PI * 2;
      const dx = -Math.cos(theta) * sinPhi;
      const dy = cosPhi;
      const dz = Math.sin(theta) * sinPhi;

      let cr = r;
      let cg = g;
      let cb = b;

      const dotSun = Math.max(0, dx * sunX + dy * sunY + dz * sunZ);
      const halo = Math.pow(dotSun, 8) * 0.22 + Math.pow(dotSun, 80) * 0.5;
      cr += 255 * halo;
      cg += 222 * halo;
      cb += 172 * halo;

      if (bandeNuage > 0.005 && dy > 0.02) {
        const invY = 1 / (dy + 0.16);
        const cx = dx * invY * 1.1;
        const cz = dz * invY * 1.1;
        const n1 = fbm(cx * 0.52 + 3.4, cz * 0.52 - 1.8);
        const dens = smoothstep(0.14, 0.5, n1 + 0.1) * bandeNuage;
        if (dens > 0.005) {
          const ecl = clamp(0.5 + 0.5 * dotSun, 0, 1);
          const nr = 175 + 78 * ecl;
          const ng = 168 + 62 * ecl;
          const nb = 172 + 34 * ecl;
          const a = clamp(dens * 0.7, 0, 0.75);
          cr = cr * (1 - a) + nr * a;
          cg = cg * (1 - a) + ng * a;
          cb = cb * (1 - a) + nb * a;
        }
      }

      const idx = (py * W + px) * 4;
      data[idx] = clamp(Math.round(cr), 0, 255);
      data[idx + 1] = clamp(Math.round(cg), 0, 255);
      data[idx + 2] = clamp(Math.round(cb), 0, 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function domeDeCiel(texture) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(RAYON_CIEL, 36, 18),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
}

// ==================== 2. ÉCHANTILLONNAGE C1 & RELIEF LOW-POLY (CRATÈRE INVERSÉ NET) ====================

function echantillonnerLogique(etat, lx, lz) {
  const maxIdx = COTE - 1;
  const fx = clamp(((lx + TAILLE / 2) / TAILLE) * maxIdx, 0, maxIdx - 1e-6);
  const fz = clamp(((lz + TAILLE / 2) / TAILLE) * maxIdx, 0, maxIdx - 1e-6);
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const rx = fx - ix;
  const rz = fz - iz;
  const tx = rx * rx * (3 - 2 * rx);
  const tz = rz * rz * (3 - 2 * rz);
  const i00 = iz * COTE + ix;
  const i10 = i00 + 1;
  const i01 = i00 + COTE;
  const i11 = i01 + 1;
  const bilerp = (arr) =>
    (arr[i00] * (1 - tx) + arr[i10] * tx) * (1 - tz) + (arr[i01] * (1 - tx) + arr[i11] * tx) * tz;
  return {
    h: bilerp(etat.h),
    warm: bilerp(etat.warm),
    volc: bilerp(etat.volc),
    river: bilerp(etat.river),
  };
}

function penteLogique(etat, lx, lz) {
  const e = 0.42;
  const hx = (echantillonnerLogique(etat, lx + e, lz).h - echantillonnerLogique(etat, lx - e, lz).h) / (2 * e);
  const hz = (echantillonnerLogique(etat, lx, lz + e).h - echantillonnerLogique(etat, lx, lz - e).h) / (2 * e);
  return Math.hypot(hx, hz);
}

/**
 * Détermine organiquement si un tronçon de côte est une anse de plage sableuse douce (→ 1)
 * ou une côte rocheuse / herbeuse sans plage (→ 0), sans zone grise intermédiaire.
 */
function facteurPlage(lx, lz, pente) {
  const exposition = fbm(0.15 * lx + 5.3, 0.15 * lz - 2.9);
  const zoneSable = smoothstep(-0.06, 0.10, exposition);
  const nonFalaise = smoothstep(1.15, 0.65, pente);
  return smoothstep(0.22, 0.65, zoneSable * nonFalaise);
}

/**
 * Altitude visuelle low-poly :
 * - plages très plates et continues de part et d'autre de la ligne d'eau (zéro marche au bord de l'eau) ;
 * - côtes herbeuses ou rocheuses plus franches sur les caps exposés ;
 * - facettes low-poly nettes sur les collines ;
 * - sur le foyer volcanique : raffine l'arête vive du cratère inversé en haute résolution (160 × 160).
 */
function hauteurLowPoly(lx, lz, s, foyer, plage = 0.5) {
  let h = s.h;

  // Raffinement haute résolution de l'arête vive du cratère inversé dès la 1re éruption (cône haut et élancé)
  if (foyer && foyer.eruptions >= 1) {
    const d = Math.hypot(lx - foyer.x, lz - foyer.z);
    if (d < 3.3) {
      const progression = clamp(0.84 + foyer.eruptions * 0.04, 0.84, 1);
      const nervure = 0.92 + 0.12 * fbm(0.65 * lx, 0.65 * lz);
      let alt = 5.4 * progression * Math.exp(-(d * d) / (2 * 1.28 * 1.28)) * nervure;
      const hCrat = 3.75 * progression;
      if (alt > hCrat) {
        alt = hCrat - (alt - hCrat) * 1.5; // inversion nette au bord du cratère !
      }
      const pVolc = smoothstep(3.3, 1.35, d) * smoothstep(0.15, 0.55, s.volc);
      h = h * (1 - pVolc) + Math.max(alt, d > 0.82 ? h : alt) * pVolc;
      return h * ECHELLE_HAUTEUR;
    }
  }

  if (h <= 0) {
    // Sous l'eau : pente très douce en continuité directe avec la plage plate (aucune marche à h = 0)
    const hSousPlage = h * (0.10 + 0.90 * smoothstep(-0.05, -0.85, h));
    return (h * (1 - plage) + hSousPlage * plage) * ECHELLE_HAUTEUR;
  }

  // Plages très plates qui glissent en douceur hors de l'eau, puis remontent progressivement vers les collines
  const hPlage = h * (0.06 + 0.94 * smoothstep(0.05, 1.15, h));
  const hCote = h * (0.68 + 0.32 * smoothstep(0.0, 0.52, h));
  h = hCote * (1 - plage) + hPlage * plage;

  const horsPlage = smoothstep(0.45, 0.95, s.h);
  const facettes = 0.55 * fbm(lx * 0.58 + 1.2, lz * 0.58 - 0.8) + 0.45 * bruitTerrain(lx * 1.4, lz * 1.4);
  h += horsPlage * 0.16 * facettes;
  return h * ECHELLE_HAUTEUR;
}

// ==================== 3. TERRAIN 160 × 160 PERTURBÉ (`flatShading: true`) ====================

function creerTerrain() {
  const geo = new THREE.PlaneGeometry(TAILLE_MONDE, TAILLE_MONDE, SEGMENTS_TERRAIN, SEGMENTS_TERRAIN);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const pas = TAILLE_MONDE / SEGMENTS_TERRAIN;
  const tirer = mulberry32(GRAINE_MAILLAGE);
  const bord = TAILLE_MONDE / 2 - pas;
  // Déplacement léger X/Z déterministe pour casser la grille carrée en triangles low-poly irréguliers
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    if (Math.abs(x) < bord && Math.abs(z) < bord) {
      pos.setX(i, x + (tirer() - 0.5) * pas * 0.42);
      pos.setZ(i, z + (tirer() - 0.5) * pas * 0.42);
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
  geo.setAttribute('aEmissive', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.84,
    metalness: 0.03,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec3 aEmissive;\nvarying vec3 vEmissive;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n      vEmissive = aEmissive;',
    );
    shader.fragmentShader = `varying vec3 vEmissive;\n${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n      totalEmissiveRadiance += vEmissive;',
    );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ==================== 4. ÉLÉMENTS LOW-POLY EN INSTANCEDMESH (ARBRES, ROCHERS, LAVE, FUMÉE) ====================

function creerDecors() {
  const groupe = new THREE.Group();

  // 1. Disque de lave émissif au fond du cratère (strictement plus petit que le cratère interne)
  const disqueLave = new THREE.Mesh(
    new THREE.CircleGeometry(1.0, 18),
    new THREE.MeshStandardMaterial({
      color: 0xff5500,
      emissive: 0xff3300,
      emissiveIntensity: 2.2,
      roughness: 0.3,
      metalness: 0.05,
    }),
  );
  disqueLave.rotation.x = -Math.PI / 2;
  disqueLave.visible = false;
  groupe.add(disqueLave);

  // 2. Panache de fumée low-poly (InstancedMesh d'icosaèdres gris translucides qui montent)
  const geoFumee = new THREE.IcosahedronGeometry(1.05, 0);
  const matFumee = new THREE.MeshStandardMaterial({
    color: 0x5c6773,
    flatShading: true,
    transparent: true,
    opacity: 0.72,
    roughness: 0.95,
    depthWrite: false,
  });
  const fumee = new THREE.InstancedMesh(geoFumee, matFumee, NB_FUMEE);
  fumee.renderOrder = 3;
  fumee.count = 0;
  groupe.add(fumee);

  // 3. Sapins low-poly en 3 InstancedMesh (tronc + 2 cônes superposés = 3 draw calls pour jusqu'à 80 arbres)
  const geoTronc = new THREE.CylinderGeometry(0.11, 0.16, 0.7, 5);
  geoTronc.translate(0, 0.35, 0);
  const troncs = new THREE.InstancedMesh(
    geoTronc,
    new THREE.MeshStandardMaterial({ color: 0x5c3d28, flatShading: true, roughness: 0.92 }),
    MAX_ARBRES,
  );
  troncs.castShadow = true;
  troncs.count = 0;

  const geoBas = new THREE.ConeGeometry(0.72, 1.45, 6);
  geoBas.translate(0, 1.25, 0);
  const feuillagesBas = new THREE.InstancedMesh(
    geoBas,
    new THREE.MeshStandardMaterial({ color: 0x2f7539, flatShading: true, roughness: 0.85 }),
    MAX_ARBRES,
  );
  feuillagesBas.castShadow = true;
  feuillagesBas.receiveShadow = true;
  feuillagesBas.count = 0;

  const geoHaut = new THREE.ConeGeometry(0.52, 1.25, 6);
  geoHaut.translate(0, 2.05, 0);
  const feuillagesHaut = new THREE.InstancedMesh(
    geoHaut,
    new THREE.MeshStandardMaterial({ color: 0x3b8c44, flatShading: true, roughness: 0.84 }),
    MAX_ARBRES,
  );
  feuillagesHaut.castShadow = true;
  feuillagesHaut.count = 0;

  groupe.add(troncs, feuillagesBas, feuillagesHaut);

  // 4. Rochers low-poly (IcosahedronGeometry déformée, 1 seul draw call)
  const geoRocher = new THREE.IcosahedronGeometry(0.65, 0);
  const rp = geoRocher.attributes.position;
  const rRnd = mulberry32(0x4242);
  for (let i = 0; i < rp.count; i++) {
    const k = 0.78 + rRnd() * 0.44;
    rp.setXYZ(i, rp.getX(i) * k, rp.getY(i) * (0.65 + rRnd() * 0.35), rp.getZ(i) * k);
  }
  geoRocher.computeVertexNormals();
  const rochers = new THREE.InstancedMesh(
    geoRocher,
    new THREE.MeshStandardMaterial({ color: 0x767d87, flatShading: true, roughness: 0.9 }),
    MAX_ROCHERS,
  );
  rochers.castShadow = true;
  rochers.receiveShadow = true;
  rochers.count = 0;
  groupe.add(rochers);

  for (const m of [fumee, troncs, feuillagesBas, feuillagesHaut, rochers]) m.frustumCulled = false;

  return { groupe, disqueLave, fumee, troncs, feuillagesBas, feuillagesHaut, rochers };
}

// ==================== 5. BELLE MER LISSE D'AUBE (RÉCIFS TURQUOISE, ÉCUME, REFLETS) ====================

const GLSL_BRUIT_EAU = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbmEau(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = rot * p * 2.05 + vec2(17.3, 9.2);
    a *= 0.5;
  }
  return s;
}
`;

function disqueDeMer(rayon, anneaux = 120, secteurs = 112) {
  const pos = [];
  const index = [];
  pos.push(0, 0, 0);
  for (let i = 1; i <= anneaux; i++) {
    const r = rayon * Math.pow(i / anneaux, 2.35);
    for (let j = 0; j < secteurs; j++) {
      const a = (j / secteurs) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0, -Math.sin(a) * r);
    }
  }
  const s = (i, j) => 1 + (i - 1) * secteurs + (j % secteurs);
  for (let j = 0; j < secteurs; j++) index.push(0, s(1, j), s(1, j + 1));
  for (let i = 1; i < anneaux; i++) {
    for (let j = 0; j < secteurs; j++) {
      index.push(s(i, j), s(i + 1, j), s(i + 1, j + 1), s(i, j), s(i + 1, j + 1), s(i, j + 1));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  return geo;
}

function creerOcean(uniformes) {
  const geo = disqueDeMer(RAYON_MER);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTemps: uniformes.uTemps,
      uAmplitude: uniformes.uAmplitude,
      uCarteProfondeur: uniformes.uCarteProfondeur,
      uTailleMonde: { value: TAILLE_MONDE },
      uSoleilDir: { value: DIRECTION_SOLEIL.clone() },
      uHorizon: { value: new THREE.Color(AUBE.horizon) },
      uCielReflet: { value: new THREE.Color('#D9BCA0') },
    },
    vertexShader: /* glsl */ `
      uniform float uTemps;
      uniform float uAmplitude;
      varying vec3 vWPos;
      varying float vDist;

      void main() {
        vec3 p = position;
        float loin = 1.0 - smoothstep(120.0, 420.0, length(p.xz));
        float houle = sin(0.22 * p.x + 0.15 * p.z + 1.0 * uTemps)
                    + 0.55 * cos(0.13 * p.x - 0.24 * p.z + 0.7 * uTemps)
                    + 0.25 * sin(0.45 * p.x + 0.36 * p.z + 1.75 * uTemps);
        p.y += uAmplitude * 1.1 * (houle / 1.8) * loin;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTemps;
      uniform sampler2D uCarteProfondeur;
      uniform float uTailleMonde;
      uniform vec3 uSoleilDir;
      uniform vec3 uHorizon;
      uniform vec3 uCielReflet;
      varying vec3 vWPos;
      varying float vDist;

      ${GLSL_BRUIT_EAU}

      void main() {
        vec2 wp = vWPos.xz;
        vec2 uv = wp / uTailleMonde + 0.5;
        float dansBassin = 1.0 - smoothstep(0.42, 0.495, length(uv - 0.5));

        vec4 tex = texture2D(uCarteProfondeur, clamp(uv, 0.005, 0.995));
        float hFond = mix(-2.2, tex.r * 5.0 - 3.2, dansBassin);
        float volcEau = tex.g * dansBassin;
        float estPlage = tex.b * dansBassin;
        // Profondeur réelle de la colonne d'eau (surface de vague - fond) : 0 pile sur la ligne de rivage
        float profReelle = vWPos.y - hFond;
        float prof = max(0.0, profReelle);

        // Vaguelettes lisses continues (zéro polygone visible sur l'eau)
        float t = uTemps * 0.48;
        vec2 p1 = wp * 0.32 + vec2(t * 0.65, t * 0.38);
        vec2 p2 = wp * 0.68 - vec2(t * 0.45, -t * 0.72);
        float w1 = fbmEau(p1);
        float w2 = fbmEau(p2);
        float eps = 0.22;
        float dx = (fbmEau(p1 + vec2(eps, 0.0)) - w1) + 0.5 * (fbmEau(p2 + vec2(eps, 0.0)) - w2);
        float dz = (fbmEau(p1 + vec2(0.0, eps)) - w1) + 0.5 * (fbmEau(p2 + vec2(0.0, eps)) - w2);
        float calmeLoin = 1.0 - smoothstep(110.0, 440.0, vDist);
        vec3 N = normalize(vec3(-dx * 0.38 * calmeLoin, 1.0, -dz * 0.38 * calmeLoin));

        vec3 V = normalize(cameraPosition - vWPos);
        vec3 L = normalize(uSoleilDir);
        vec3 H = normalize(L + V);

        float motifRecif = fbmEau(wp * 0.09);
        float profRecif = prof + (motifRecif - 0.5) * 0.5;
        vec3 eauLagon = mix(vec3(0.22, 0.79, 0.78), vec3(0.14, 0.44, 0.52), volcEau * 0.6);
        vec3 eauCote = vec3(0.10, 0.44, 0.56);
        vec3 eauLarge = vec3(0.07, 0.27, 0.41);

        vec3 colEau = mix(eauLagon, eauCote, smoothstep(0.14, 1.45, profRecif));
        colEau = mix(colEau, eauLarge, smoothstep(1.15, 2.75, profRecif));

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.8);
        colEau = mix(colEau, uCielReflet, clamp(fresnel * 0.62, 0.0, 0.65));

        float spec = pow(max(dot(N, H), 0.0), 180.0) * 1.2 + pow(max(dot(N, H), 0.0), 28.0) * 0.14;
        colEau += vec3(1.0, 0.89, 0.72) * spec * calmeLoin;

        // Système de vagues blanches et ressac physiquement logique :
        // - signe + uTemps : les vagues roulent DU LARGE VERS LA PLAGE (et jamais à l'envers) ;
        // - sur les plages plates : fins rubans de ressac parallèles au rivage qui viennent lécher le sable humide ;
        // - sur les falaises rocheuses : fin liseré d'écume serré au pied de la roche (pas de nappe blanche).
        float bruitFin = fbmEau(wp * 0.65 + vec2(uTemps * 0.08, -uTemps * 0.06));
        float bruitDentelle = fbmEau(wp * 1.65 - vec2(uTemps * 0.14, uTemps * 0.11));
        float dansEau = smoothstep(-0.02, 0.04, profReelle);

        // 1) Liseré de contact propre au bord exact de l'eau (très fin, ne déborde pas en flaque blanche sur la plage)
        float largeurBord = mix(0.11, 0.085, estPlage);
        float bordContact = (1.0 - smoothstep(0.0, largeurBord, prof)) * dansEau;
        bordContact *= 0.68 + 0.32 * smoothstep(0.28, 0.72, bruitDentelle);

        // 2) Vagues roulantes qui avancent vers la plage (phase prof * k + uTemps * v → prof diminue quand t augmente)
        float phasePlage = prof * 13.5 + uTemps * 2.15 + (bruitFin - 0.5) * 1.9;
        float crete1 = pow(sin(phasePlage) * 0.5 + 0.5, 4.5);
        float crete2 = pow(sin(phasePlage * 1.0 + 3.14159 + (bruitDentelle - 0.5) * 1.1) * 0.5 + 0.5, 6.0) * 0.45;
        float zoneRessacPlage = smoothstep(0.03, 0.14, prof) * (1.0 - smoothstep(0.32, 0.85, prof));
        float ressacPlage = (crete1 + crete2) * zoneRessacPlage * (0.55 + 0.45 * bruitDentelle) * estPlage;

        // 3) Clapotis court et discret au pied des falaises rocheuses
        float phaseRoche = prof * 18.0 + uTemps * 2.4 + (bruitFin - 0.5) * 2.2;
        float ressacRoche = pow(sin(phaseRoche) * 0.5 + 0.5, 5.0)
                          * smoothstep(0.01, 0.07, prof) * (1.0 - smoothstep(0.12, 0.34, prof))
                          * (1.0 - estPlage) * 0.55;

        float ecume = clamp(bordContact * 0.78 + ressacPlage * 0.88 + ressacRoche, 0.0, 1.0) * dansEau * dansBassin;
        colEau = mix(colEau, vec3(0.97, 0.96, 0.92), ecume);

        float alpha = mix(0.18, 0.95, smoothstep(0.01, 1.45, prof));
        alpha = max(alpha, ecume * 0.88) * smoothstep(-0.03, 0.02, profReelle);

        float brume = smoothstep(155.0, 720.0, vDist);
        colEau = mix(colEau, uHorizon, brume * brume);
        alpha = mix(alpha, 1.0, brume);

        gl_FragColor = vec4(colEau, alpha);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

// ==================== 6. ASSEMBLAGE DE LA SCÈNE ====================

/**
 * Crée la scène dans `canvas`. Renvoie de quoi la piloter :
 * afficher(etat) pour dessiner un état du terrain, reglerVagues(amplitude), et arreter().
 * @param {HTMLCanvasElement} canvas
 * @param {{ mouvementReduit?: boolean }} [options]
 */
export function creerScene(canvas, { mouvementReduit = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(AUBE.brouillard, BROUILLARD_DEFAUT);

  const texCiel = textureCielAube();
  const ciel = domeDeCiel(texCiel);
  scene.add(ciel);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const sceneCiel = new THREE.Scene();
  sceneCiel.add(domeDeCiel(texCiel));
  scene.environment = pmrem.fromScene(sceneCiel, 0.02).texture;
  scene.environmentIntensity = 0.34;
  pmrem.dispose();

  // Caméra panoramique large pour embrasser tout l'archipel à 8 îles et ses bras de mer
  const camera = new THREE.PerspectiveCamera(36, 1, 0.8, 1500);
  camera.position.set(32, 62, 126);
  const controles = new OrbitControls(camera, canvas);
  controles.target.set(0.5, 2.0, -0.5);
  controles.enableDamping = true;
  controles.enablePan = false;
  controles.minDistance = 24;
  controles.maxDistance = 240;
  controles.maxPolarAngle = Math.PI * 0.46;
  controles.update();

  scene.add(new THREE.HemisphereLight(AUBE.hemiCiel, AUBE.hemiSol, 0.98));
  const soleil = new THREE.DirectionalLight(AUBE.soleil, 2.05);
  soleil.position.copy(DIRECTION_SOLEIL).multiplyScalar(135);
  soleil.castShadow = true;
  soleil.shadow.mapSize.set(2048, 2048);
  Object.assign(soleil.shadow.camera, { near: 15, far: 310, left: -78, right: 78, top: 78, bottom: -78 });
  soleil.shadow.bias = -0.0005;
  scene.add(soleil);

  const sol = creerTerrain();
  scene.add(sol);

  const decors = creerDecors();
  scene.add(decors.groupe);

  const donneesProf = new Uint8Array(TAILLE_TEX_PROFONDEUR * TAILLE_TEX_PROFONDEUR * 4);
  const carteProfondeur = new THREE.DataTexture(
    donneesProf,
    TAILLE_TEX_PROFONDEUR,
    TAILLE_TEX_PROFONDEUR,
    THREE.RGBAFormat,
  );
  carteProfondeur.magFilter = THREE.LinearFilter;
  carteProfondeur.minFilter = THREE.LinearFilter;
  carteProfondeur.wrapS = THREE.ClampToEdgeWrapping;
  carteProfondeur.wrapT = THREE.ClampToEdgeWrapping;

  const uniformes = {
    uTemps: { value: 0 },
    uAmplitude: { value: amplitudeVagues() },
    uCarteProfondeur: { value: carteProfondeur },
  };
  scene.add(creerOcean(uniformes));

  const fond = new THREE.Mesh(
    new THREE.CircleGeometry(RAYON_MER, 64),
    new THREE.MeshBasicMaterial({ color: COULEURS.abysse }),
  );
  fond.rotation.x = -Math.PI / 2;
  fond.position.y = -3.4;
  scene.add(fond);

  // ---------- Dessiner un état du terrain + arbres, rochers, lave et fumée ----------
  const c = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, new THREE.Color(v)]));
  const couleur = new THREE.Color();
  const veg = new THREE.Color();
  const sable = new THREE.Color();
  const dummy = new THREE.Object3D();
  let volcanActif = null;

  function couleurEtLave(h, warm, volc, river, pente, plage) {
    let er = 0;
    let eg = 0;
    let eb = 0;

    if (river >= 0.5 && h > -0.1) {
      couleur.copy(c.coursDeau);
      return { rgb: couleur, er, eg, eb };
    }

    const tVolc = smoothstep(0.32, 0.5, volc);

    // Sous l'eau : prolonge la matière côtière (sable humide ou roche grise) juste sous la surface
    // pour éviter toute bavure bleue/turquoise sur le bas des falaises grises, puis fond vers les abysses en profondeur.
    if (h < -0.02) {
      if (plage > 0.2) {
        couleur.copy(c.sableHumide);
        if (tVolc > 0) couleur.lerp(c.sableNoir, tVolc);
      } else {
        couleur.copy(tVolc > 0.35 ? c.basalte : c.falaise).multiplyScalar(0.76);
      }
      const tProf = smoothstep(-0.22, -0.85, h);
      couleur.lerp(c.abysse, tProf);
      return { rgb: couleur, er, eg, eb };
    }

    // Fond du cratère volcanique : orange/rouge vif (#FF4500)
    if (h >= 0.65 && volc >= 0.8) {
      const tMag = smoothstep(0.8, 0.96, volc);
      couleur.copy(c.magma).lerp(c.magmaVif, tMag * 0.45);
      er = 0.75 + 0.5 * tMag;
      eg = 0.14 + 0.22 * tMag;
      eb = 0.01;
      return { rgb: couleur, er, eg, eb };
    }

    veg.copy(c.mousse).lerp(c.prairie, smoothstep(0.28, 0.52, warm));
    veg.lerp(c.prairieSoleil, smoothstep(0.45, 1.35, h) * 0.35);

    // Couleur de base : herbe, ou roche uniquement là où c'est géologiquement logique :
    // 1) falaises côtières vraiment raides au bord de l'eau (hors plage) ;
    // 2) parois de montagne raides en altitude ou très hauts pics rocheux (jamais sur une colline verte douce).
    couleur.copy(veg);
    const sansPlage = smoothstep(0.2, 0.0, plage);
    const tRocheCote = sansPlage * smoothstep(0.48, 0.78, pente) * (1 - smoothstep(0.45, 0.78, h));
    const tRocheParoi = smoothstep(0.62, 0.95, pente) * smoothstep(1.1, 1.55, h);
    const tRochePic = smoothstep(2.15, 2.55, h) * (0.4 + 0.6 * smoothstep(0.25, 0.55, pente));
    const tRoche = Math.max(tRocheCote * 0.95, tRocheParoi, tRochePic);
    if (tRoche > 0) couleur.lerp(c.falaise, tRoche);

    // Plage de sable doré plate et franche (transition directe sable → herbe, sans gris entre les deux)
    if (h < 0.52 && plage > 0.02) {
      sable.copy(c.sableHumide).lerp(c.sableDore, smoothstep(-0.02, 0.10, h));
      if (tVolc > 0) sable.lerp(c.sableNoir, tVolc);
      const tSable = plage * (1 - smoothstep(0.32, 0.52, h));
      couleur.lerp(sable, tSable);
    } else if (h < 0.12 && tVolc > 0) {
      couleur.lerp(c.sableNoir, tVolc * (1 - smoothstep(0.04, 0.12, h)));
    }

    if (h > 2.45 && tVolc < 0.45) couleur.lerp(c.neige, smoothstep(2.45, 2.8, h));
    if (tVolc > 0 && h >= 0.12) couleur.lerp(c.basalte, tVolc);

    return { rgb: couleur, er, eg, eb };
  }

  /** Place sapins low-poly (sur herbe douce < 28°, hors volcan) et rochers côtiers via InstancedMesh. */
  function placerDecors(etat) {
    const foyer = etat.foyerVolcan ?? null;
    const tirer = mulberry32(0x202602);
    const arbres = [];
    const rochers = [];
    const distMinArbre = 3.2;

    // Échantillonnage déterministe de candidats dans tout le grand archipel (8 îles)
    for (let essai = 0; essai < 1600 && (arbres.length < MAX_ARBRES || rochers.length < MAX_ROCHERS); essai++) {
      const lx = (tirer() - 0.5) * 34;
      const lz = (tirer() - 0.5) * 34;
      const s = echantillonnerLogique(etat, lx, lz);
      if (s.h < 0.14) continue;
      const pente = penteLogique(etat, lx, lz);
      const plage = facteurPlage(lx, lz, pente);

      // Arbres : strictement sur herbe (0,38 ≤ h ≤ 1,55), pente < 28° (tan 28° ≈ 0,53), jamais dans/sur le volcan
      const loinVolcan = !foyer || Math.hypot(lx - foyer.x, lz - foyer.z) > 2.4;
      if (arbres.length < MAX_ARBRES && s.h >= 0.38 && s.h <= 1.55 && s.volc < 0.25 && pente < 0.52 && loinVolcan) {
        const wx = lx * ECHELLE_MONDE;
        const wz = lz * ECHELLE_MONDE;
        if (arbres.every((a) => Math.hypot(wx - a.x, wz - a.z) >= distMinArbre)) {
          const wy = hauteurLowPoly(lx, lz, s, foyer, plage);
          arbres.push({
            x: wx,
            y: wy - 0.08,
            z: wz,
            echelle: 0.72 + tirer() * 0.58,
            rot: tirer() * Math.PI * 2,
          });
          continue;
        }
      }

      // Rochers côtiers (sur les côtes rocheuses hors plage) ou sur les vraies crêtes rocheuses
      const coteRocheuse = s.h >= 0.08 && s.h <= 0.42 && plage < 0.35 && pente > 0.35;
      if (rochers.length < MAX_ROCHERS && (coteRocheuse || (s.h >= 1.85 && pente > 0.52))) {
        const wx = lx * ECHELLE_MONDE;
        const wz = lz * ECHELLE_MONDE;
        if (rochers.every((r) => Math.hypot(wx - r.x, wz - r.z) >= 3.0)) {
          const wy = hauteurLowPoly(lx, lz, s, foyer, plage);
          rochers.push({
            x: wx,
            y: wy - 0.06,
            z: wz,
            echelle: 0.65 + tirer() * 0.75,
            rot: tirer() * Math.PI * 2,
          });
        }
      }
    }

    decors.troncs.count = arbres.length;
    decors.feuillagesBas.count = arbres.length;
    decors.feuillagesHaut.count = arbres.length;
    for (let i = 0; i < arbres.length; i++) {
      const a = arbres[i];
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0, a.rot, 0);
      dummy.scale.setScalar(a.echelle);
      dummy.updateMatrix();
      decors.troncs.setMatrixAt(i, dummy.matrix);
      decors.feuillagesBas.setMatrixAt(i, dummy.matrix);
      decors.feuillagesHaut.setMatrixAt(i, dummy.matrix);
    }
    decors.troncs.instanceMatrix.needsUpdate = true;
    decors.feuillagesBas.instanceMatrix.needsUpdate = true;
    decors.feuillagesHaut.instanceMatrix.needsUpdate = true;

    decors.rochers.count = rochers.length;
    for (let i = 0; i < rochers.length; i++) {
      const r = rochers[i];
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(r.rot * 0.3, r.rot, r.rot * 0.2);
      dummy.scale.set(r.echelle * 1.15, r.echelle * 0.75, r.echelle);
      dummy.updateMatrix();
      decors.rochers.setMatrixAt(i, dummy.matrix);
    }
    decors.rochers.instanceMatrix.needsUpdate = true;

    // Disque de lave émissif et panache de fumée dès la 1re éruption volcanique
    if (foyer && foyer.eruptions >= 1) {
      const progression = clamp(0.84 + foyer.eruptions * 0.04, 0.84, 1);
      const yBord = 3.75 * progression * ECHELLE_HAUTEUR;
      const yLave = Math.max(foyer.hFond + 0.5, 2.55 * progression) * ECHELLE_HAUTEUR;
      const rayonInterne = 0.5 * ECHELLE_MONDE * (0.72 + 0.28 * progression); // strictement < rayon cratère
      decors.disqueLave.position.set(foyer.x * ECHELLE_MONDE, Math.min(yLave, yBord - 0.65), foyer.z * ECHELLE_MONDE);
      decors.disqueLave.scale.setScalar(rayonInterne);
      decors.disqueLave.visible = true;
      decors.fumee.count = NB_FUMEE;
      volcanActif = {
        x: foyer.x * ECHELLE_MONDE,
        y: yBord - 0.25,
        z: foyer.z * ECHELLE_MONDE,
      };
    } else {
      decors.disqueLave.visible = false;
      decors.fumee.count = 0;
      volcanActif = null;
    }
  }

  /** Anime les bouffées de fumée low-poly qui montent, grossissent et s'effacent au-dessus du cratère. */
  function animerFumee(temps) {
    if (!volcanActif || decors.fumee.count === 0) return;
    for (let i = 0; i < NB_FUMEE; i++) {
      const phase = ((temps * 0.16 + i / NB_FUMEE) % 1 + 1) % 1;
      const altitude = phase * 6.4;
      const deriveX = phase * 2.8 + Math.sin(phase * 5.0 + i * 1.7) * 0.42;
      const deriveZ = -phase * 1.2 + Math.cos(phase * 4.2 + i * 2.3) * 0.36;
      const taille = Math.sin(phase * Math.PI) * (0.68 + phase * 1.05);
      dummy.position.set(volcanActif.x + deriveX, volcanActif.y + altitude, volcanActif.z + deriveZ);
      dummy.rotation.set(phase * 1.4 + i, phase * 1.8 + i * 0.7, i * 0.5);
      dummy.scale.setScalar(Math.max(0.01, taille));
      dummy.updateMatrix();
      decors.fumee.setMatrixAt(i, dummy.matrix);
    }
    decors.fumee.instanceMatrix.needsUpdate = true;
  }

  function afficher(etat) {
    const pos = sol.geometry.attributes.position;
    const col = sol.geometry.attributes.color;
    const emi = sol.geometry.attributes.aEmissive;
    const foyer = etat.foyerVolcan ?? null;

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i) / ECHELLE_MONDE;
      const lz = pos.getZ(i) / ECHELLE_MONDE;
      const s = echantillonnerLogique(etat, lx, lz);
      const pente = s.h > -0.45 ? penteLogique(etat, lx, lz) : 0;
      const plage = s.h > -0.6 && s.h < 1.15 ? facteurPlage(lx, lz, pente) : 0;
      pos.setY(i, hauteurLowPoly(lx, lz, s, foyer, plage));
      const { rgb, er, eg, eb } = couleurEtLave(s.h, s.warm, s.volc, s.river, pente, plage);
      col.setXYZ(i, rgb.r, rgb.g, rgb.b);
      emi.setXYZ(i, er, eg, eb);
    }

    for (let iz = 0; iz < TAILLE_TEX_PROFONDEUR; iz++) {
      const lz = (iz / (TAILLE_TEX_PROFONDEUR - 1) - 0.5) * TAILLE;
      for (let ix = 0; ix < TAILLE_TEX_PROFONDEUR; ix++) {
        const lx = (ix / (TAILLE_TEX_PROFONDEUR - 1) - 0.5) * TAILLE;
        const s = echantillonnerLogique(etat, lx, lz);
        const pente = s.h > -0.45 ? penteLogique(etat, lx, lz) : 0;
        const plage = s.h > -0.6 && s.h < 1.15 ? facteurPlage(lx, lz, pente) : 0;
        const y = hauteurLowPoly(lx, lz, s, foyer, plage);
        const p = (iz * TAILLE_TEX_PROFONDEUR + ix) * 4;
        donneesProf[p] = Math.round(clamp((y + 3.2) / 5.0, 0, 1) * 255);
        donneesProf[p + 1] = Math.round(clamp(s.volc, 0, 1) * 255);
        donneesProf[p + 2] = Math.round(clamp(plage, 0, 1) * 255);
        donneesProf[p + 3] = 255;
      }
    }

    pos.needsUpdate = true;
    col.needsUpdate = true;
    emi.needsUpdate = true;
    carteProfondeur.needsUpdate = true;
    sol.geometry.computeVertexNormals();
    sol.geometry.computeBoundingSphere();

    placerDecors(etat);
    animerFumee(mouvementReduit ? 0.35 : uniformes.uTemps.value);
  }

  // ---------- Taille de l'écran ----------
  function redimensionner() {
    const l = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!l || !h) return;
    renderer.setSize(l, h, false);
    camera.aspect = l / h;
    camera.zoom = Math.min(1, camera.aspect / 1.2);
    if (camera.aspect < 1) camera.setViewOffset(l, h, 0, h * 0.25, l, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  const observateur = new ResizeObserver(redimensionner);
  observateur.observe(canvas);
  redimensionner();

  // ---------- Boucle d'affichage ----------
  const horloge = new THREE.Timer();
  renderer.setAnimationLoop((temps) => {
    horloge.update(temps);
    if (!mouvementReduit) {
      const t = horloge.getElapsed();
      uniformes.uTemps.value = t;
      animerFumee(t);
    }
    controles.update();
    ciel.position.copy(camera.position);
    renderer.render(scene, camera);
  });

  return {
    afficher,
    reglerVagues(amplitude) {
      uniformes.uAmplitude.value = amplitude;
    },
    arreter() {
      renderer.setAnimationLoop(null);
      observateur.disconnect();
      controles.dispose();
      texCiel.dispose();
      carteProfondeur.dispose();
      renderer.dispose();
    },
    scene,
    camera,
  };
}
