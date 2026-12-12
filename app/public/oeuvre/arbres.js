// O3 · 4 essences d'arbres low-poly (même grammaire que phares.js et bateaux.js) avec LOD à 3 niveaux :
//   - LOD0 (proche) : troncs à empattement, branches, feuillage en plusieurs masses cabossées, dégradé face par face
//   - LOD1 (moyen)  : tronc et 2 à 3 masses de feuillage, même silhouette
//   - LOD2 (loin)   : 2 ou 3 primitives ; c'est le niveau de la vue large, il garde la forme de l'essence
// Passage d'un niveau à l'autre en fondu tramé sur une bande de distance (fondu-lod.js), sans saut visible.
// Chaque essence fusionne ses pièces en 1 géométrie par niveau → 1 InstancedMesh par essence et par niveau,
// teinte légèrement variée par arbre (instanceColor). Tous les niveaux projettent une ombre.
// Essences, choisies selon l'altitude et le tirage déjà fait dans decors.js (aucun nouveau tirage) :
//   0 sapin (sommets) · 1 feuillu rond (collines) · 2 bouleau (collines) · 3 pin maritime (près des côtes)

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLAFONDS } from './decors.js';
import { niveauxVisibles, niveauDominant, materiauFondu } from './fondu-lod.js';

/** Bandes de fondu (distance caméra, u) : LOD0 ↔ LOD1 puis LOD1 ↔ LOD2 (fondu-lod.js). */
export const BANDES_ARBRES = { bande1: [36, 50], bande2: [84, 106] };

export const ESSENCES = ['sapin', 'feuillu', 'bouleau', 'pin'];

/** Nombre déterministe dans [0 ; 1[ tiré de l'angle de l'arbre (déjà issu de Mulberry32 dans decors.js). */
function fraction(rot, k) {
  const x = Math.sin((rot ?? 0) * (12.9898 + k * 7.233) + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Essence d'un arbre, selon son altitude logique `h` (0,36 à 1,65 dans decors.js) :
 * près des côtes surtout des pins maritimes, sur les collines feuillus et bouleaux, en altitude des sapins.
 */
export function choisirEssence(a) {
  const u = fraction(a.rot, 1);
  const h = a.h ?? 1;
  if (h > 1.2) return u < 0.8 ? 0 : 1;
  if (h > 0.7) return u < 0.5 ? 1 : u < 0.75 ? 2 : 0;
  return u < 0.55 ? 3 : u < 0.85 ? 1 : 2;
}

/** Teinte propre à chaque arbre (multiplie ses couleurs) : un peu plus clair ou sombre, un peu plus jaune ou bleu. */
export function teinteArbre(a) {
  const k = 0.9 + 0.18 * fraction(a.rot, 2);
  const chaud = (fraction(a.rot, 3) - 0.5) * 0.08;
  return [k * (1 + chaud), k, k * (1 - chaud)];
}

// ==================== géométrie ====================

/** Petit hachage déterministe d'une position (mêmes coordonnées → même valeur : pas de fissure entre faces). */
function hachage(x, y, z, graine) {
  let h = 2166136261 ^ graine;
  for (const v of [x, y, z]) {
    h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619);
    h ^= h >>> 13;
  }
  return ((h >>> 0) % 100000) / 100000;
}

/** Cabosse une géométrie : chaque sommet bouge selon sa position (les sommets partagés bougent ensemble). */
function bosseler(g, amp, graine) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    p.setXYZ(
      i,
      x + (hachage(x, y, z, graine) - 0.5) * 2 * amp,
      y + (hachage(x, y, z, graine + 1) - 0.5) * 2 * amp,
      z + (hachage(x, y, z, graine + 2) - 0.5) * 2 * amp,
    );
  }
  return g;
}

/**
 * Peint une pièce face par face : dégradé de `bas` (face la plus basse) à `haut` (la plus haute),
 * plus une petite variation de clarté par face (`varie`), pour le rendu « maquette peinte ».
 */
function peindre(geo, teinte, graine = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.attributes.uv) g.deleteAttribute('uv');
  const t = typeof teinte === 'object' ? teinte : { bas: teinte };
  const bas = new THREE.Color(t.bas);
  const haut = new THREE.Color(t.haut ?? t.bas);
  const varie = t.varie ?? 0;
  const p = g.attributes.position;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < p.count; i++) {
    y0 = Math.min(y0, p.getY(i));
    y1 = Math.max(y1, p.getY(i));
  }
  const arr = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let f = 0; f + 2 < p.count; f += 3) {
    const cy = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3;
    c.copy(bas).lerp(haut, y1 > y0 ? (cy - y0) / (y1 - y0) : 0);
    const k = 1 + (hachage(p.getX(f), cy, p.getZ(f), graine + 7) - 0.5) * 2 * varie;
    for (let v = 0; v < 3; v++) {
      arr[(f + v) * 3] = c.r * k;
      arr[(f + v) * 3 + 1] = c.g * k;
      arr[(f + v) * 3 + 2] = c.b * k;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.computeVertexNormals();
  return g;
}

function cylindre(rt, rb, h, seg, x, y, z) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  g.translate(x, y, z);
  return g;
}
/** Barre entre deux points (tronc courbé, branches). */
function barre(a, b, rA, rB, seg) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(rB, rA, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  const m = A.add(B).multiplyScalar(0.5);
  g.translate(m.x, m.y, m.z);
  return g;
}
/** Masse de feuillage : icosaèdre (détail 0 ou 1), étiré, cabossé, posé en (x, y, z). */
function masse(r, detail, x, y, z, { sy = 1, sx = 1, amp = 0, graine = 0 } = {}) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.scale(sx, sy, sx);
  if (amp) bosseler(g, amp, graine);
  g.translate(x, y, z);
  return g;
}
/** Étage de sapin : cône dont la base forme une étoile (pointes basses et rentrées en alternance). */
function etage(r, h, seg, yBase, rotY, { etoile = true, amp = 0, graine = 0 } = {}) {
  const g = new THREE.ConeGeometry(r, h, seg, 1);
  const p = g.attributes.position;
  if (etoile) {
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      if (Math.abs(p.getY(i) + h / 2) > 1e-6 || Math.hypot(x, z) < 1e-6) continue;
      const idx = Math.round(Math.atan2(z, x) / ((Math.PI * 2) / seg));
      if (Math.abs(idx) % 2 === 1) p.setXYZ(i, x * 0.8, p.getY(i) + h * 0.07, z * 0.8);
      else p.setXYZ(i, x, p.getY(i) - h * 0.04, z);
    }
  }
  if (amp) bosseler(g, amp, graine);
  g.rotateY(rotY);
  g.translate(0, yBase + h / 2, 0);
  return g;
}

// palette (verts plus riches que l'ancien sapin, troncs chauds)
const TRONC = 0x6b4423;
const TRONC_SOMBRE = 0x4e3119;
const TRONC_PIN = 0x8a4b2f;
const ECORCE_BOULEAU = 0xe8e4d8;
const MARQUE_BOULEAU = 0x3a3a3a;

// ==================== 0 · Sapin ====================

function sapin(n) {
  const seg = [10, 7, 5][n];
  const etages = [
    [0.95, 1.0, 0.45],
    [0.8, 0.92, 0.92],
    [0.62, 0.82, 1.36],
    [0.42, 0.7, 1.76],
  ];
  // LOD0 : 6 étages plus serrés ; LOD1 : 3 ; LOD2 : 2 (même enveloppe)
  const hero = [
    [1.0, 0.82, 0.42],
    [0.88, 0.78, 0.74],
    [0.76, 0.74, 1.04],
    [0.63, 0.7, 1.33],
    [0.5, 0.64, 1.6],
    [0.36, 0.6, 1.86],
  ];
  const garder = n === 0 ? hero : n === 1 ? [etages[0], etages[1], etages[3]] : [etages[0], etages[2]];
  const pieces = [
    peindre(cylindre(0.07, 0.12, 0.75, [6, 5, 4][n], 0, 0.3, 0), { bas: TRONC_SOMBRE, haut: TRONC }),
  ];
  if (n === 0) pieces.push(peindre(new THREE.ConeGeometry(0.2, 0.16, 6).translate(0, -0.02, 0), TRONC_SOMBRE));
  garder.forEach(([r, h, y], k) => {
    const g = etage(r, h * (n === 2 && k === 1 ? 1.5 : 1), seg, y, k * 0.55, { etoile: n < 2, amp: n === 0 ? 0.035 : 0, graine: 11 + k });
    pieces.push(peindre(g, { bas: 0x1c5232, haut: k >= garder.length / 2 ? 0x4a9450 : 0x3a8146, varie: n === 0 ? 0.05 : 0 }, k));
  });
  if (n === 0) pieces.push(peindre(new THREE.ConeGeometry(0.12, 0.34, 5).translate(0, 2.5, 0), 0x4a9450));
  return mergeGeometries(pieces);
}

// ==================== 1 · Feuillu rond (chêne) ====================

function feuillu(n) {
  const pieces = [
    // LOD0 : le tronc s'arrête aux branches ; LOD1 et LOD2 (sans branches) : il monte jusque dans le feuillage
    peindre(n === 0 ? cylindre(0.09, 0.15, 1.0, 7, 0, 0.45, 0) : cylindre(0.08, 0.15, 1.35, [7, 5, 4][n], 0, 0.62, 0), { bas: TRONC_SOMBRE, haut: TRONC }),
  ];
  const vert = { bas: 0x2f6b2a, haut: 0x7bb342, varie: n === 0 ? 0.06 : 0 };
  if (n === 0) {
    pieces.push(
      peindre(new THREE.ConeGeometry(0.26, 0.2, 7).translate(0, 0.0, 0), TRONC_SOMBRE),
      peindre(barre([0, 0.7, 0], [0.42, 1.3, 0.12], 0.06, 0.035, 5), TRONC),
      peindre(barre([0, 0.78, 0], [-0.36, 1.32, -0.18], 0.055, 0.03, 5), TRONC),
      peindre(barre([0, 0.85, 0], [0.05, 1.4, -0.4], 0.05, 0.03, 5), TRONC),
    );
    const masses = [
      [0.62, 0, 1.62, 0],
      [0.5, 0.45, 1.38, 0.15],
      [0.48, -0.42, 1.42, -0.18],
      [0.46, 0.08, 1.45, -0.46],
      [0.42, 0.1, 2.02, 0.12],
    ];
    masses.forEach(([r, x, y, z], k) => pieces.push(peindre(masse(r, 1, x, y, z, { sy: 0.9, amp: 0.05, graine: 30 + k }), vert, k)));
  } else if (n === 1) {
    pieces.push(
      peindre(masse(0.68, 0, 0, 1.75, 0, { sy: 0.9 }), vert),
      peindre(masse(0.52, 0, 0.42, 1.38, 0.1, { sy: 0.9 }), vert, 1),
      peindre(masse(0.5, 0, -0.38, 1.42, -0.2, { sy: 0.9 }), vert, 2),
    );
  } else {
    pieces.push(peindre(masse(0.85, 0, 0, 1.62, 0, { sy: 0.85 }), vert));
  }
  return mergeGeometries(pieces);
}

// ==================== 2 · Bouleau ====================

function bouleau(n) {
  const tronc = [[0, 0, 0], [0.04, 0.8, 0.02], [0.1, 1.6, 0.04]];
  const pieces = [];
  if (n < 2) {
    pieces.push(
      peindre(barre(tronc[0], tronc[1], 0.075, 0.06, [6, 5][n]), ECORCE_BOULEAU),
      peindre(barre(tronc[1], tronc[2], 0.06, 0.04, [6, 5][n]), ECORCE_BOULEAU),
    );
  } else {
    pieces.push(peindre(barre(tronc[0], tronc[2], 0.07, 0.04, 4), ECORCE_BOULEAU));
  }
  const vert = { bas: 0x6f9f3a, haut: 0xc2d66a, varie: n === 0 ? 0.06 : 0 };
  if (n === 0) {
    // marques sombres de l'écorce et deux branches
    for (const [y, r] of [[0.25, 0.076], [0.55, 0.07], [0.95, 0.062], [1.3, 0.052]]) {
      pieces.push(peindre(cylindre(r, r, 0.04, 6, 0.05 * y, y, 0.025 * y), MARQUE_BOULEAU));
    }
    pieces.push(
      peindre(barre([0.04, 1.0, 0.02], [0.36, 1.55, 0.1], 0.03, 0.018, 4), ECORCE_BOULEAU),
      peindre(barre([0.06, 1.15, 0.03], [-0.25, 1.75, -0.12], 0.028, 0.016, 4), ECORCE_BOULEAU),
    );
    const masses = [
      [0.4, 0.12, 1.95, 0.05],
      [0.34, 0.38, 1.62, 0.12],
      [0.32, -0.24, 1.8, -0.14],
      [0.28, 0.1, 2.35, 0.0],
    ];
    masses.forEach(([r, x, y, z], k) => pieces.push(peindre(masse(r, 1, x, y, z, { sy: 1.35, amp: 0.035, graine: 50 + k }), vert, k)));
  } else if (n === 1) {
    pieces.push(
      peindre(masse(0.42, 0, 0.12, 1.95, 0.05, { sy: 1.4 }), vert),
      peindre(masse(0.34, 0, 0.3, 1.62, 0.1, { sy: 1.3 }), vert, 1),
    );
  } else {
    pieces.push(peindre(masse(0.5, 0, 0.12, 1.9, 0.04, { sy: 1.45 }), vert));
  }
  return mergeGeometries(pieces);
}

// ==================== 3 · Pin maritime (parasol, près des côtes) ====================

function pin(n) {
  const points = [[0, 0, 0], [0.12, 0.7, 0], [0.32, 1.4, 0.04], [0.42, 2.05, 0.06]];
  const segT = [6, 5, 4][n];
  const pieces = [];
  if (n === 2) {
    pieces.push(peindre(barre(points[0], points[3], 0.11, 0.06, 4), TRONC_PIN));
  } else {
    for (let k = 0; k < points.length - 1; k++) {
      const r0 = 0.11 - k * 0.02;
      pieces.push(peindre(barre(points[k], points[k + 1], r0, r0 - 0.02, segT), { bas: TRONC_SOMBRE, haut: TRONC_PIN }));
    }
  }
  const vert = { bas: 0x2b6236, haut: 0x5c9b4a, varie: n === 0 ? 0.05 : 0 };
  const [cx, cy, cz] = points[3];
  if (n === 0) {
    pieces.push(
      peindre(new THREE.ConeGeometry(0.2, 0.15, 6).translate(0, -0.01, 0), TRONC_SOMBRE),
      peindre(barre([0.3, 1.5, 0.04], [-0.2, 1.95, 0.25], 0.04, 0.025, 4), TRONC_PIN),
      peindre(barre([0.36, 1.7, 0.05], [0.85, 1.95, -0.2], 0.04, 0.025, 4), TRONC_PIN),
    );
    const masses = [
      [0.72, cx, cy + 0.12, cz, 0.42],
      [0.48, -0.2, 2.02, 0.25, 0.4],
      [0.46, 0.85, 2.02, -0.2, 0.4],
      [0.42, cx + 0.05, cy + 0.36, cz - 0.05, 0.4],
    ];
    masses.forEach(([r, x, y, z, sy], k) => pieces.push(peindre(masse(r, 1, x, y, z, { sy, sx: 1.15, amp: 0.04, graine: 70 + k }), vert, k)));
  } else if (n === 1) {
    pieces.push(
      peindre(masse(0.75, 0, cx, cy + 0.14, cz, { sy: 0.42, sx: 1.15 }), vert),
      peindre(masse(0.48, 0, 0.2, 2.0, 0.05, { sy: 0.42, sx: 1.4 }), vert, 1),
    );
  } else {
    pieces.push(peindre(masse(0.85, 0, cx, cy + 0.12, cz, { sy: 0.4, sx: 1.25 }), vert));
  }
  return mergeGeometries(pieces);
}

const CONSTRUCTEURS = [sapin, feuillu, bouleau, pin];

/** Géométrie d'une essence (0..3) à un niveau (0..2), pied en (0, 0, 0), à l'échelle 1. */
export function construireArbre(essence, niveau) {
  const g = CONSTRUCTEURS[essence](niveau);
  g.computeBoundingSphere();
  return g;
}

// ==================== système instancié avec LOD ====================

export function creerSystemeArbres() {
  const groupe = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.86, metalness: 0 });
  const materiaux = [0, 1, 2].map((n) => materiauFondu(mat, n, BANDES_ARBRES));
  const meshs = CONSTRUCTEURS.map((_, e) => [0, 1, 2].map((n) => {
    const m = new THREE.InstancedMesh(construireArbre(e, n), materiaux[n], PLAFONDS.arbres);
    m.castShadow = true; // tous les niveaux : la vue large (LOD2) garde l'ombre des arbres
    m.receiveShadow = n < 2;
    m.count = 0;
    m.frustumCulled = false;
    m.userData.niveau = n;
    // teinte par instance créée dès le départ : le shader est compilé avec elle
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PLAFONDS.arbres * 3).fill(1), 3);
    groupe.add(m);
    return m;
  }));

  const dummy = new THREE.Object3D();
  const couleur = new THREE.Color();
  const derniereCam = new THREE.Vector3(Infinity, Infinity, Infinity);
  let instances = [];
  let stats = { lod0: 0, lod1: 0, lod2: 0, total: 0, parEssence: [0, 0, 0, 0] };

  function reconstruire() {
    const compte = meshs.map(() => [0, 0, 0]);
    const parNiveau = [0, 0, 0];
    const parEssence = [0, 0, 0, 0];
    for (const a of instances) {
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0, a.rot, 0);
      dummy.scale.setScalar(a.echelle);
      dummy.updateMatrix();
      couleur.setRGB(...a.teinte);
      // dans une bande de fondu, l'arbre est posé aux deux niveaux ; le shader partage les pixels
      for (const n of a.niveaux) {
        const m = meshs[a.essence][n];
        const k = compte[a.essence][n]++;
        m.setMatrixAt(k, dummy.matrix);
        m.setColorAt(k, couleur);
      }
      parNiveau[a.niveau]++;
      parEssence[a.essence]++;
    }
    for (let e = 0; e < meshs.length; e++) {
      for (let n = 0; n < 3; n++) {
        const m = meshs[e][n];
        m.count = compte[e][n];
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    }
    stats = { lod0: parNiveau[0], lod1: parNiveau[1], lod2: parNiveau[2], total: instances.length, parEssence };
  }

  /** Pose les arbres (liste `arbres` de calculerDecors) sur le terrain. */
  function poser(arbres, echelleMonde, yTerrain, cameraPos) {
    instances = arbres.map((a) => {
      const x = a.x * echelleMonde;
      const z = a.z * echelleMonde;
      const y = yTerrain(a.x, a.z) - 0.08;
      const essence = choisirEssence(a);
      // les sapins un peu plus élancés, les pins un peu plus larges que hauts
      const echelle = a.echelle * (essence === 0 ? 1.08 : essence === 3 ? 0.95 : 1);
      const dist = cameraPos ? Math.hypot(cameraPos.x - x, cameraPos.y - y, cameraPos.z - z) : 100;
      return { x, y, z, rot: a.rot, echelle, essence, teinte: teinteArbre(a), niveau: niveauDominant(dist, BANDES_ARBRES), niveaux: niveauxVisibles(dist, BANDES_ARBRES) };
    });
    reconstruire();
    if (cameraPos) derniereCam.copy(cameraPos);
  }

  /** Met à jour les niveaux dessinés seulement quand la caméra a bougé ; renvoie vrai s'ils ont changé. */
  function mettreAJourLOD(cameraPos) {
    if (!instances.length || !cameraPos) return false;
    if (derniereCam.distanceToSquared(cameraPos) < 0.16) return false;
    derniereCam.copy(cameraPos);
    let modifie = false;
    for (const a of instances) {
      const d = Math.hypot(cameraPos.x - a.x, cameraPos.y - a.y, cameraPos.z - a.z);
      a.niveau = niveauDominant(d, BANDES_ARBRES);
      const niveaux = niveauxVisibles(d, BANDES_ARBRES);
      if (niveaux.join() !== a.niveaux.join()) {
        a.niveaux = niveaux;
        modifie = true;
      }
    }
    if (modifie) reconstruire();
    return modifie; // la scène recalcule alors la carte d'ombre
  }

  /** Comptes pour /admin : chaque arbre compté à son niveau dominant (celui qui a le plus de pixels). */
  function statsLOD() {
    const n = [0, 0, 0];
    for (const a of instances) n[a.niveau]++;
    return { ...stats, lod0: n[0], lod1: n[1], lod2: n[2] };
  }

  return { groupe, poser, mettreAJourLOD, statsLOD };
}
