// O3 · Rochers low-poly (même grammaire que phares, bateaux et arbres) : 6 modèles, 1 InstancedMesh chacun.
//   0 bloc        : gros rocher cabossé et deux cailloux à son pied (côtes, arête du cratère)
//   1 éboulis     : tas de 5 pierres (côtes, bas des flancs du volcan)
//   2 dalle       : strates empilées et décalées (côtes)
//   3 aiguille    : pointe rocheuse élancée (crêtes)
//   4 orgue       : colonnes de basalte hexagonales (flancs du volcan)
//   5 bombe       : bloc de lave refroidie dont le cœur incandescent perce entre les facettes (volcan, cratère)
// Teinte par rocher selon le sol (gris de falaise → basalte du volcan), base enfoncée selon la pente et
// rocher incliné comme le terrain : aucun rocher ne flotte. Peu de triangles (≤ 260 par rocher) : pas de LOD.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLAFONDS } from './decors.js';

/** Petit hachage déterministe d'une position : les sommets partagés bougent ensemble (pas de fissure). */
function hachage(x, y, z, graine) {
  let h = 2166136261 ^ graine;
  for (const v of [x, y, z]) {
    h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619);
    h ^= h >>> 13;
  }
  return ((h >>> 0) % 100000) / 100000;
}

function bosseler(g, amp, graine) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 1 + (hachage(x, y, z, graine) - 0.5) * 2 * amp;
    p.setXYZ(i, x * k, y * (1 + (hachage(x, y, z, graine + 1) - 0.5) * amp), z * k);
  }
  return g;
}

/**
 * Peint une pièce face par face : `bas` au pied, `haut` au sommet, plus une variation de clarté par face
 * (aspect taillé). Les couleurs sont claires et neutres : la teinte du sol vient de instanceColor.
 */
function peindre(geo, { bas, haut, varie = 0.1 }, graine = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  const p = g.attributes.position;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < p.count; i++) {
    y0 = Math.min(y0, p.getY(i));
    y1 = Math.max(y1, p.getY(i));
  }
  const cb = new THREE.Color(bas);
  const ch = new THREE.Color(haut);
  const c = new THREE.Color();
  const arr = new Float32Array(p.count * 3);
  for (let f = 0; f + 2 < p.count; f += 3) {
    const cy = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3;
    c.copy(cb).lerp(ch, y1 > y0 ? (cy - y0) / (y1 - y0) : 0);
    const k = 1 + (hachage(p.getX(f), cy, p.getZ(f), graine + 9) - 0.5) * 2 * varie;
    for (let v = 0; v < 3; v++) arr.set([c.r * k, c.g * k, c.b * k], (f + v) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.computeVertexNormals();
  return g;
}

const PIERRE = { bas: 0x8c8f94, haut: 0xd8d8d4 };
const BASALTE = { bas: 0x55555c, haut: 0x9b98a0 };

function caillou(r, x, y, z, { sy = 0.7, graine = 0, detail = 0, teinte = PIERRE, amp = 0.28 } = {}) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  bosseler(g, amp, graine);
  g.scale(1, sy, 1.1);
  g.rotateY(graine * 0.7);
  g.translate(x, y, z);
  return peindre(g, teinte, graine);
}

function bloc() {
  return mergeGeometries([
    caillou(0.62, 0, 0.3, 0, { sy: 0.72, graine: 1, detail: 1, amp: 0.3 }),
    caillou(0.22, 0.62, 0.06, 0.25, { graine: 2 }),
    caillou(0.16, -0.5, 0.04, -0.38, { graine: 3 }),
  ]);
}

function eboulis() {
  const pierres = [[0.36, 0, 0.18, 0], [0.3, 0.42, 0.12, 0.15], [0.27, -0.35, 0.1, 0.22], [0.24, 0.1, 0.1, -0.42], [0.2, 0.05, 0.42, 0.05]];
  return mergeGeometries(pierres.map(([r, x, y, z], k) => caillou(r, x, y, z, { sy: 0.75, graine: 10 + k, amp: 0.32 })));
}

function dalle() {
  const strates = [[0.72, 0.16, 0, 0, 0], [0.58, 0.14, 0.12, 0.08, 0.4], [0.42, 0.13, -0.06, 0.16, 0.9]];
  const pieces = strates.map(([r, h, dx, dz, rot], k) => {
    const g = new THREE.CylinderGeometry(r * 0.92, r, h, 7);
    bosseler(g, 0.12, 20 + k);
    g.rotateY(rot);
    g.rotateZ(0.06 * (k - 1));
    g.translate(dx, h / 2 + strates.slice(0, k).reduce((t, s) => t + s[1] * 0.92, 0), dz);
    return peindre(g, { bas: 0x9a9890, haut: 0xd6d2c6, varie: 0.08 }, k);
  });
  pieces.push(caillou(0.16, 0.7, 0.05, -0.3, { graine: 24 }));
  return mergeGeometries(pieces);
}

function aiguille() {
  const g = new THREE.ConeGeometry(0.42, 1.7, 6, 3);
  bosseler(g, 0.2, 30);
  g.rotateZ(0.08);
  g.translate(0, 0.78, 0);
  const pointe2 = new THREE.ConeGeometry(0.24, 0.95, 5, 2);
  bosseler(pointe2, 0.2, 31);
  pointe2.rotateZ(-0.2);
  pointe2.translate(0.38, 0.42, 0.12);
  return mergeGeometries([
    peindre(g, PIERRE, 30),
    peindre(pointe2, PIERRE, 31),
    caillou(0.25, -0.38, 0.08, 0.3, { graine: 32 }),
  ]);
}

function orgue() {
  // colonnes hexagonales serrées, sommets plats à des hauteurs différentes (prismes de basalte)
  const colonnes = [[0, 0, 1.25], [0.3, 0.05, 1.0], [-0.28, 0.12, 0.88], [0.12, 0.3, 0.7], [0.08, -0.3, 1.1], [-0.22, -0.24, 0.62], [0.38, -0.28, 0.5]];
  return mergeGeometries(colonnes.map(([x, z, h], k) => {
    const g = new THREE.CylinderGeometry(0.17, 0.18, h, 6);
    g.rotateY(k * 0.37);
    g.translate(x, h / 2 - 0.05, z);
    return peindre(g, { ...BASALTE, varie: 0.07 }, 40 + k);
  }));
}

/** Coque de la bombe volcanique (sombre, bosselée) ; son cœur incandescent est une géométrie à part. */
function bombe() {
  return mergeGeometries([
    caillou(0.5, 0, 0.26, 0, { sy: 0.75, graine: 50, detail: 1, teinte: { bas: 0x3c3a40, haut: 0x6c6870 }, amp: 0.42 }),
    caillou(0.17, 0.5, 0.05, -0.2, { graine: 51, teinte: { bas: 0x3c3a40, haut: 0x6c6870 } }),
  ]);
}
/** Cœur de lave de la bombe, un peu plus petit que la coque : il ne perce qu'entre ses bosses. */
function coeurBombe() {
  const g = new THREE.IcosahedronGeometry(0.43, 1);
  g.scale(1, 0.72, 1.06);
  g.translate(0, 0.26, 0);
  return g;
}

const CONSTRUCTEURS = [bloc, eboulis, dalle, aiguille, orgue, bombe];

/** Géométrie d'un modèle de rocher (0..5), pied en (0, 0, 0), à l'échelle 1. */
export function construireRocher(modele) {
  const g = CONSTRUCTEURS[modele]();
  g.computeBoundingSphere();
  return g;
}

/** Teinte d'un rocher selon son sol : gris de falaise, gris-vert sur la mousse froide, anthracite sur le volcan. */
export function teinteRocher(r) {
  const v = Math.min(1, Math.max(0, ((r.volc ?? 0) - 0.3) / 0.5));
  const k = 0.92 + 0.16 * (((r.rot ?? 0) * 3.7) % 1);
  const gris = [0.78, 0.8, 0.84];
  const basalte = [0.26, 0.24, 0.28];
  return gris.map((c, i) => (c + (basalte[i] - c) * v) * k);
}

export function creerSystemeRochers() {
  const groupe = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.93, metalness: 0 });
  const plafond = PLAFONDS.rochers + PLAFONDS.rochersVolcan;
  const meshs = CONSTRUCTEURS.map((_, m) => {
    const mesh = new THREE.InstancedMesh(construireRocher(m), mat, plafond);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.userData.modele = m;
    // teinte par instance créée dès le départ : le shader est compilé avec elle (sinon elle serait ignorée)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(plafond * 3).fill(1), 3);
    groupe.add(mesh);
    return mesh;
  });
  const braises = new THREE.InstancedMesh(
    coeurBombe(),
    new THREE.MeshStandardMaterial({ color: 0xff7a26, emissive: 0xff4a10, emissiveIntensity: 2.1, flatShading: true, roughness: 0.6 }),
    plafond,
  );
  braises.count = 0;
  braises.frustumCulled = false;
  braises.userData.detail = 'braises';
  groupe.add(braises);

  const dummy = new THREE.Object3D();
  const couleur = new THREE.Color();
  let comptes = [0, 0, 0, 0, 0, 0];

  /**
   * Pose les rochers (liste `rochers` de calculerDecors) : enfoncés selon la pente, inclinés comme le sol.
   * `yTerrain(lx, lz)` donne la hauteur du sol dans le monde aux coordonnées logiques.
   */
  function poser(rochers, echelleMonde, yTerrain) {
    const compte = [0, 0, 0, 0, 0, 0];
    let nbBraises = 0;
    const e = 0.18;
    for (const r of rochers) {
      const mesh = meshs[r.modele ?? 0];
      const y = yTerrain(r.x, r.z);
      const gx = (yTerrain(r.x + e, r.z) - yTerrain(r.x - e, r.z)) / (2 * e * echelleMonde);
      const gz = (yTerrain(r.x, r.z + e) - yTerrain(r.x, r.z - e)) / (2 * e * echelleMonde);
      const raideur = Math.min(1.5, Math.hypot(gx, gz));
      const echelle = r.echelle * (r.modele === 3 ? 1.15 : 1.05);
      dummy.position.set(r.x * echelleMonde, y - echelle * (0.08 + 0.32 * raideur), r.z * echelleMonde);
      // inclinaison vers la pente (60 % de celle du sol) : les orgues restent presque droites
      const suivre = r.modele === 4 ? 0.2 : 0.6;
      // (normale du sol ∝ (−gx, 1, −gz) : rotation autour de z de atan(gx), autour de x de −atan(gz)),
      // limitée à ±0,35 rad : sur les flancs très raides du volcan, le rocher reste posé, il ne pointe pas dehors
      const borne = (a) => Math.max(-0.35, Math.min(0.35, a * suivre));
      dummy.rotation.set(borne(-Math.atan(gz)), r.rot, borne(Math.atan(gx)), 'XZY');
      dummy.scale.set(echelle, echelle * (r.modele === 2 ? 0.9 : 1), echelle);
      dummy.updateMatrix();
      const k = compte[r.modele ?? 0]++;
      mesh.setMatrixAt(k, dummy.matrix);
      mesh.setColorAt(k, couleur.setRGB(...teinteRocher(r)));
      if (r.modele === 5) braises.setMatrixAt(nbBraises++, dummy.matrix);
    }
    meshs.forEach((m, i) => {
      m.count = compte[i];
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
    braises.count = nbBraises;
    braises.instanceMatrix.needsUpdate = true;
    comptes = compte;
  }

  return { groupe, poser, stats: () => ({ parModele: [...comptes], total: comptes.reduce((a, b) => a + b, 0) }) };
}
