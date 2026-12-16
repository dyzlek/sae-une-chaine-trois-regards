// O3 · Ambiance vivante (enrichissement bible §6.5, « en plus ») : herbe et fleurs qui ondulent au vent,
// nuages low-poly qui dérivent, mouettes qui planent au-dessus des phares, des bateaux et du port.
// Fleurs (D-067) : six espèces (vegetation.js), une géométrie et un InstancedMesh chacune ; les pétales
// prennent la couleur de l'instance, les tiges restent vertes (materiaux.js) ; les jardins des maisons
// (campagne.js) s'y ajoutent.
// Herbe, fleurs et nuages suivent le vent commun de la scène (vent.js), celui de la houle.
// Tout est instancié (1 InstancedMesh par sorte) ; le vent et le battement d'ailes sont calculés dans le
// shader (aucune matrice réécrite pour l'herbe). Rien ne projette d'ombre : la carte d'ombre n'est pas
// recalculée pour le vent (D-058), et l'herbe la reçoit.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './alea.js';
import { COULEURS } from './terrain.js';
import { PLAFONDS_VEGETATION, ESPECES_FLEURS } from './vegetation.js';
import { VENT } from './vent.js';
import { materiauVivant, atelier } from './materiaux.js';

export const PLAFONDS_AMBIANCE = { nuages: 14, mouettes: 12 };
const LONGUEUR_COULOIR = 120; // demi-longueur des couloirs de nuages, le long du vent

// ==================== vent (shader) ====================

/**
 * Ajoute le vent à un matériau instancié : chaque sommet est poussé selon le carré de sa hauteur locale
 * (le pied reste planté), par deux rafales qui traversent l'île dans le sens du vent commun (vent.js).
 */
function ajouterVent(mat, uTemps, amplitude) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTemps = uTemps;
    shader.vertexShader = 'uniform float uTemps;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 baseVent = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float hVent = max(position.y, 0.0);
        float rafale = 0.6 * sin(uTemps * 1.6 + baseVent.x * 0.32 + baseVent.z * 0.21)
                     + 0.4 * sin(uTemps * 2.7 + baseVent.x * 0.85 - baseVent.z * 0.64) + 0.35;
        vec3 poussee = vec3(${VENT.x.toFixed(4)}, 0.0, ${VENT.z.toFixed(4)}) * rafale * ${amplitude.toFixed(3)} * hVent * hVent;
        poussee.y = -0.25 * length(poussee.xz); // la tige plie, elle ne s'allonge pas
        mat3 mVent = mat3(instanceMatrix);
        transformed += transpose(mVent) * poussee / dot(mVent[0], mVent[0]);
      #endif`,
    );
  };
  mat.customProgramCacheKey = () => `vent-${amplitude}`;
  return mat;
}

/** Colorie une géométrie non indexée sommet par sommet avec `f(x, y, z) → [r, g, b]`. */
function colorier(g, f) {
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.set(f(p.getX(i), p.getY(i), p.getZ(i)), i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

function geometrie(points) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.computeVertexNormals();
  return g;
}

// ==================== herbe ====================

/** Touffe de 6 brins larges (3 triangles chacun, pliés vers l'extérieur), pied en (0, 0, 0), ~0,3 de haut. */
export function geometrieTouffe() {
  const pts = [];
  const tirer = mulberry32(0x7e4b);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + tirer() * 0.6;
    const h = 0.2 + tirer() * 0.13;
    const pench = 0.1 + tirer() * 0.1;
    const ox = Math.cos(a) * 0.08;
    const oz = Math.sin(a) * 0.08;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const px = -dz * 0.05; // demi-largeur du brin, perpendiculaire à sa direction
    const pz = dx * 0.05;
    const m = [ox + dx * pench * 0.35, h * 0.55, oz + dz * pench * 0.35];
    const t = [ox + dx * pench, h, oz + dz * pench];
    const b1 = [ox - px, 0, oz - pz];
    const b2 = [ox + px, 0, oz + pz];
    const m1 = [m[0] - px * 0.6, m[1], m[2] - pz * 0.6];
    const m2 = [m[0] + px * 0.6, m[1], m[2] + pz * 0.6];
    pts.push(...b1, ...b2, ...m2, ...b1, ...m2, ...m1, ...m1, ...m2, ...t);
  }
  return colorier(geometrie(pts), (x, y) => {
    const k = Math.min(1, y / 0.32);
    return [0.5 + 0.62 * k, 0.56 + 0.5 * k, 0.42 + 0.3 * k]; // pied sombre, pointe claire et un peu jaune
  });
}

// ==================== fleurs ====================

/** Bouquet de 3 fleurs : tiges (vert) et corolles à 5 pétales (blanc, cœur sombre) ; deux géométries. */
export function geometriesBouquet() {
  const tiges = [];
  const corolles = [];
  const fleurs = [[0, 0, 0.36], [0.11, 0.06, 0.29], [-0.08, 0.1, 0.24]];
  for (const [fx, fz, h] of fleurs) {
    const l = 0.012;
    tiges.push(fx - l, 0, fz, fx + l, 0, fz, fx, h, fz, fx, 0, fz - l, fx, 0, fz + l, fx, h, fz);
    // feuille
    tiges.push(fx, h * 0.3, fz, fx + 0.07, h * 0.45, fz + 0.02, fx + 0.01, h * 0.5, fz);
    // corolle : étoile à 5 pétales, légèrement en coupe, et cœur en petite pyramide
    const r1 = 0.1;
    const r0 = 0.04;
    for (let k = 0; k < 10; k++) {
      const a0 = (k / 10) * Math.PI * 2;
      const a1 = ((k + 1) / 10) * Math.PI * 2;
      const ra = k % 2 === 0 ? r1 : r0;
      const rb = k % 2 === 0 ? r0 : r1;
      const ya = k % 2 === 0 ? 0.02 : 0;
      const yb = k % 2 === 0 ? 0 : 0.02;
      corolles.push(fx, h, fz, fx + Math.cos(a1) * rb, h + yb, fz + Math.sin(a1) * rb, fx + Math.cos(a0) * ra, h + ya, fz + Math.sin(a0) * ra);
    }
    for (let k = 0; k < 4; k++) {
      const a0 = (k / 4) * Math.PI * 2;
      const a1 = ((k + 1) / 4) * Math.PI * 2;
      corolles.push(fx, h + 0.035, fz, fx + Math.cos(a1) * 0.022, h + 0.008, fz + Math.sin(a1) * 0.022, fx + Math.cos(a0) * 0.022, h + 0.008, fz + Math.sin(a0) * 0.022);
    }
  }
  return {
    tiges: colorier(geometrie(tiges), (x, y) => (y < 0.12 ? [0.2, 0.42, 0.18] : [0.33, 0.6, 0.26])),
    corolles: colorier(geometrie(corolles), (x, y, z) => {
      // cœur (au-dessus du plan des pétales et près de l'axe d'une fleur) : sombre et chaud
      const coeur = fleurs.some(([fx, fz, h]) => Math.hypot(x - fx, z - fz) < 0.024 && y > h + 0.004);
      return coeur ? [0.55, 0.38, 0.12] : [1, 1, 1];
    }),
  };
}

/** Fleurs des autres espèces (pétales aTeinte = 1, tiges et cœurs aTeinte = 0) ; ≤ 60 triangles chacune. */
const TIGE = [0.27, 0.52, 0.22];
const TIGE_SOMBRE = [0.2, 0.4, 0.17];
const BLANC = [1, 1, 1];

function tige(at, x, z, h, penche = 0) {
  at.tri([x - 0.011, 0, z], [x + 0.011, 0, z], [x + penche, h, z], TIGE_SOMBRE);
  at.tri([x, 0, z - 0.011], [x, 0, z + 0.011], [x + penche, h, z], TIGE);
}

/** Échelle des fleurs dans la scène (D-070) : leurs modèles font ~0,4 u, un habitant 0,385 u. */
export const ECHELLE_FLEURS = 0.36;

export function geometrieFleur(espece) {
  if (espece === 'marguerite') {
    const b = geometriesBouquet();
    const g = mergeGeometries([b.tiges, b.corolles].map((x, i) => {
      const n = x.attributes.position.count;
      const t = new Float32Array(n);
      if (i === 1) {
        // pétales teintés, cœurs (couleur sombre) gardés
        const c = x.attributes.color;
        for (let k = 0; k < n; k++) t[k] = c.getX(k) > 0.9 ? 1 : 0;
      }
      x.setAttribute('aTeinte', new THREE.BufferAttribute(t, 1));
      return x;
    }));
    return g;
  }
  const at = atelier();
  if (espece === 'tulipe') {
    for (const [fx, fz, h] of [[0, 0, 0.34], [0.09, 0.05, 0.28], [-0.07, 0.08, 0.25]]) {
      tige(at, fx, fz, h);
      // coupe à 5 pétales, fermée en bouton évasé
      for (let k = 0; k < 5; k++) {
        const a0 = (k / 5) * Math.PI * 2;
        const a1 = ((k + 1) / 5) * Math.PI * 2;
        const am = (a0 + a1) / 2;
        const p = (a, r, y) => [fx + Math.cos(a) * r, y, fz + Math.sin(a) * r];
        at.quad(p(a0, 0.022, h), p(a1, 0.022, h), p(a1, 0.038, h + 0.05), p(a0, 0.038, h + 0.05), BLANC, { teinte: 1 });
        at.tri(p(a0, 0.038, h + 0.05), p(a1, 0.038, h + 0.05), p(am, 0.032, h + 0.085), BLANC, { teinte: 1 });
      }
    }
    at.tri([0, 0, 0], [0.09, 0.2, 0.03], [0.02, 0.06, 0], TIGE);
    at.tri([0, 0, 0.02], [-0.08, 0.17, 0.06], [-0.01, 0.05, 0.03], TIGE);
  } else if (espece === 'coquelicot') {
    for (const [fx, fz, h] of [[0, 0, 0.4], [0.1, 0.04, 0.33], [-0.06, 0.09, 0.3], [0.03, -0.09, 0.36]]) {
      tige(at, fx, fz, h, 0.015);
      const c = [fx + 0.015, h, fz];
      for (let k = 0; k < 4; k++) {
        const a0 = (k / 4) * Math.PI * 2 + 0.3;
        const a1 = ((k + 1) / 4) * Math.PI * 2 + 0.3;
        const p = (a, r, y) => [c[0] + Math.cos(a) * r, y, c[2] + Math.sin(a) * r];
        at.quad(p(a0, 0.012, h), p(a1, 0.012, h), p(a1, 0.06, h + 0.035), p(a0, 0.06, h + 0.035), BLANC, { teinte: 1 });
      }
      at.tri([c[0], h + 0.012, c[2]], [c[0] + 0.018, h + 0.004, c[2]], [c[0], h + 0.004, c[2] + 0.018], [0.08, 0.06, 0.06]);
    }
  } else if (espece === 'lavande') {
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const ox = Math.cos(a) * 0.035;
      const oz = Math.sin(a) * 0.035;
      const tx = ox + Math.cos(a) * 0.05;
      const tz = oz + Math.sin(a) * 0.05;
      const h = 0.27 + 0.06 * ((k * 37) % 5) / 5;
      at.tri([ox - 0.008, 0, oz], [ox + 0.008, 0, oz], [tx, h * 0.62, tz], [0.42, 0.5, 0.36]);
      for (const [qx, qz] of [[0.016, 0], [0, 0.016]]) {
        at.tri([tx, h * 0.6, tz], [tx + qx, h * 0.8, tz + qz], [tx, h, tz], BLANC, { teinte: 1 });
        at.tri([tx, h * 0.6, tz], [tx, h, tz], [tx - qx, h * 0.8, tz - qz], BLANC, { teinte: 1 });
      }
    }
  } else if (espece === 'lupin') {
    for (const [fx, fz, h] of [[0, 0, 0.46], [0.08, 0.06, 0.38]]) {
      tige(at, fx, fz, h * 0.5);
      at.prisme(fx, h * 0.45, fz, h * 0.78, 0.042, 0.026, 5, BLANC, { teinte: 1 });
      at.prisme(fx, h * 0.78, fz, h, 0.026, 0.0, 5, BLANC, { teinte: 1 });
    }
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      at.tri([0, 0.05, 0], [Math.cos(a) * 0.11, 0.09, Math.sin(a) * 0.11], [Math.cos(a + 0.5) * 0.09, 0.08, Math.sin(a + 0.5) * 0.09], TIGE);
    }
  } else if (espece === 'campanule') {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.5;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const m = [dx * 0.04, 0.2, dz * 0.04];
      const t = [dx * 0.1, 0.26, dz * 0.1];
      at.tri([-0.01, 0, 0], [0.01, 0, 0], m, TIGE_SOMBRE);
      at.tri([m[0] - 0.008, m[1], m[2]], [m[0] + 0.008, m[1], m[2]], t, TIGE);
      // clochette pendante, ouverte vers le bas
      for (let j = 0; j < 5; j++) {
        const b0 = (j / 5) * Math.PI * 2;
        const b1 = ((j + 1) / 5) * Math.PI * 2;
        at.tri([t[0], t[1] - 0.005, t[2]], [t[0] + Math.cos(b1) * 0.03, t[1] - 0.06, t[2] + Math.sin(b1) * 0.03], [t[0] + Math.cos(b0) * 0.03, t[1] - 0.06, t[2] + Math.sin(b0) * 0.03], BLANC, { teinte: 1 });
      }
    }
  }
  return at.fin();
}

// ==================== nuages ====================

/** Nuage low-poly : 5 boules aplaties, ventre gris-bleu, dessus blanc. ~6 u de long à l'échelle 1. */
export function geometrieNuage() {
  const boules = [[0, 0.3, 0, 1.5], [1.5, 0.05, 0.25, 1.15], [-1.45, 0, -0.15, 1.1], [0.6, 0.85, -0.2, 1.0], [-2.6, -0.25, 0.1, 0.7]];
  const parts = boules.map(([x, y, z, r]) => {
    const g = new THREE.IcosahedronGeometry(r, 1).toNonIndexed();
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    g.scale(1, 0.62, 0.9);
    g.translate(x, y, z);
    return g;
  });
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return colorier(g, (x, y) => {
    const k = Math.min(1, Math.max(0, (y + 0.6) / 1.6));
    return [0.74 + 0.26 * k, 0.78 + 0.22 * k, 0.86 + 0.14 * k];
  });
}

// ==================== mouettes ====================

/**
 * Mouette (envergure ~1 u, tête vers +z) : corps fuselé blanc, bec jaune, queue en éventail ; ailes en
 * « M » (bras relevé, main abaissée et rejetée en arrière), dessus gris perle et bouts noirs.
 */
export function geometrieMouette() {
  const pts = [];
  const cols = [];
  const tri = (a, b, c, col) => {
    pts.push(...a, ...b, ...c);
    cols.push(...col, ...col, ...col);
  };
  const BLANC = [0.97, 0.97, 0.96];
  const OMBRE = [0.82, 0.84, 0.86];
  const GRIS = [0.62, 0.66, 0.71];
  const NOIR = [0.12, 0.12, 0.14];
  const BEC = [0.95, 0.72, 0.18];
  // corps : fuseau à 6 faces entre le bec et la queue
  const nez = [0, 0.012, 0.2];
  const cul = [0, 0.015, -0.17];
  const anneau = [[0, 0.05, 0.03], [0.045, 0.008, 0.03], [0, -0.035, 0.03], [-0.045, 0.008, 0.03]];
  for (let k = 0; k < 4; k++) {
    const p = anneau[k];
    const q = anneau[(k + 1) % 4];
    const dessous = p[1] < 0 || q[1] < 0;
    tri(nez, q, p, dessous ? OMBRE : BLANC);
    tri(cul, p, q, dessous ? OMBRE : BLANC);
  }
  tri([0, 0.006, 0.195], [0.008, 0.0, 0.2], [0, -0.004, 0.26], BEC);
  tri([0, 0.006, 0.195], [0, -0.004, 0.26], [-0.008, 0.0, 0.2], BEC);
  // queue en éventail
  tri([0, 0.016, -0.13], [0.06, 0.012, -0.24], [-0.06, 0.012, -0.24], BLANC);
  // ailes : bras (épaule → poignet, relevé) puis main (poignet → pointe, abaissée, rejetée en arrière)
  for (const c of [-1, 1]) {
    const e1 = [c * 0.035, 0.02, 0.07];
    const e2 = [c * 0.035, 0.02, -0.06];
    const p1 = [c * 0.25, 0.075, 0.05];
    const p2 = [c * 0.23, 0.07, -0.07];
    const m1 = [c * 0.38, 0.05, 0.0];
    const pointe = [c * 0.52, 0.0, -0.12];
    const m2 = [c * 0.36, 0.05, -0.1];
    tri(e1, p1, e2, GRIS);
    tri(e2, p1, p2, GRIS);
    tri(p1, m1, p2, GRIS);
    tri(p2, m1, m2, GRIS);
    tri(m1, pointe, m2, NOIR);
  }
  const g = geometrie(pts);
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
}

/**
 * Vol des mouettes (dans le shader) : elles planent la plupart du temps, ailes à peine fléchies, et battent
 * des ailes par courtes reprises ; le bout de l'aile bouge plus que le bras.
 */
function ajouterBattement(mat, uTemps) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTemps = uTemps;
    shader.vertexShader = 'uniform float uTemps;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 baseVol = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float ph = baseVol.x * 0.37 + baseVol.z * 0.29;
        float reprise = smoothstep(0.55, 0.9, sin(uTemps * 0.42 + ph * 3.1));
        float battement = sin(uTemps * 8.5 + ph * 5.0) * reprise;
        float flexion = 0.05 * sin(uTemps * 1.3 + ph * 2.0);
        float ax = abs(position.x);
        transformed.y += (battement * 0.75 + flexion) * ax * (0.45 + 0.9 * smoothstep(0.22, 0.5, ax));
      #endif`,
    );
  };
  mat.customProgramCacheKey = () => 'battement-planeur';
  return mat;
}

// ==================== système ====================

export function creerAmbiance() {
  const groupe = new THREE.Group();
  const uTemps = { value: 0 };

  const herbes = new THREE.InstancedMesh(
    geometrieTouffe(),
    ajouterVent(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.DoubleSide }), uTemps, 1.6),
    PLAFONDS_VEGETATION.herbes,
  );
  // une espèce de fleurs = un InstancedMesh (pétales teintés par instance, tiges vertes)
  const CAP_FLEURS = PLAFONDS_VEGETATION.fleurs + 100; // + jardins des maisons
  const fleurs = Object.fromEntries(Object.keys(ESPECES_FLEURS).map((e) => {
    const m = new THREE.InstancedMesh(geometrieFleur(e), materiauVivant({ uTemps, vent: 0.9, teinte: true, side: THREE.DoubleSide, roughness: 0.75 }), CAP_FLEURS);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP_FLEURS * 3).fill(1), 3);
    m.userData.detail = `fleurs ${e}`;
    return [e, m];
  }));
  const nuages = new THREE.InstancedMesh(
    geometrieNuage(),
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, emissive: 0xffe8d6, emissiveIntensity: 0.12 }),
    PLAFONDS_AMBIANCE.nuages,
  );
  const mouettes = new THREE.InstancedMesh(
    geometrieMouette(),
    ajouterBattement(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8, side: THREE.DoubleSide }), uTemps),
    PLAFONDS_AMBIANCE.mouettes,
  );
  for (const m of [herbes, ...Object.values(fleurs), nuages, mouettes]) {
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = false;
    groupe.add(m);
  }
  herbes.receiveShadow = true;
  // teintes par instance créées dès le départ : le shader est compilé avec elles
  herbes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(herbes.instanceMatrix.count * 3).fill(1), 3);
  for (const m of Object.values(fleurs)) m.receiveShadow = true;
  herbes.userData.detail = 'herbe';
  nuages.userData.detail = 'nuages';
  mouettes.userData.detail = 'mouettes';

  const dummy = new THREE.Object3D();
  const couleur = new THREE.Color();
  const prairie = new THREE.Color(COULEURS.prairie);
  const mousse = new THREE.Color(COULEURS.mousse);
  const couleursFleurs = Object.fromEntries(Object.entries(ESPECES_FLEURS).map(([e, l]) => [e, l.map((c) => new THREE.Color(c))]));
  let listeNuages = [];
  let listeMouettes = [];

  /**
   * Pose l'herbe, les fleurs, les nuages et les mouettes.
   * @param v.herbes, v.fleurs  calculerVegetation (coordonnées logiques)
   * @param v.filtre   (x, z) → vrai pour ne rien poser là (maisons, place et chemins du village)
   * @param v.reperes  points au-dessus desquels tournent les mouettes ({x, z} logiques : phares, bateaux, port)
   * @param v.tristesse part des messages tristes (0 à 1) : plus de nuages
   * @param v.nbMessages  aucun nuage ni mouette sur l'océan vierge
   */
  function poser(v, echelleMonde, yTerrain) {
    const kMonde = Math.max(1, echelleMonde / 3.4);
    const kHerbe = 1 + 0.22 * (kMonde - 1);
    const eviter = v.eviter ?? [];
    let k = 0;
    for (const h of v.herbes) {
      if (eviter.some((p) => Math.hypot(p.x - h.x, p.z - h.z) < 0.75)) continue;
      if (v.filtre?.(h.x, h.z)) continue; // maisons, place et chemins du village
      dummy.position.set(h.x * echelleMonde, yTerrain(h.x, h.z) - 0.03, h.z * echelleMonde);
      dummy.rotation.set(0, h.rot, 0);
      // D-070 : à l'échelle des habitants (0,385 u ≈ 1,75 m) : touffes de 20 à 40 cm, pas à hauteur d'homme
      dummy.scale.set(h.echelle * 0.72 * kHerbe, h.echelle * (0.85 + h.chaleur * 0.35) * 0.4, h.echelle * 0.72 * kHerbe);
      dummy.updateMatrix();
      herbes.setMatrixAt(k, dummy.matrix);
      // couleur du sol (mousse froide → prairie chaude), un peu plus soutenue que lui pour ressortir
      herbes.setColorAt(k++, couleur.copy(mousse).lerp(prairie, h.chaleur).multiplyScalar(0.95 + 0.1 * ((h.rot * 7) % 1)));
    }
    herbes.count = k;
    const nf = Object.fromEntries(Object.keys(fleurs).map((e) => [e, 0]));
    const planter = (f) => {
      const e = fleurs[f.espece] ? f.espece : 'marguerite';
      const m = fleurs[e];
      if (nf[e] >= CAP_FLEURS) return;
      dummy.position.set(f.x * echelleMonde, yTerrain(f.x, f.z) - 0.02, f.z * echelleMonde);
      dummy.rotation.set(0, f.rot, 0);
      dummy.scale.setScalar(f.echelle * ECHELLE_FLEURS); // D-070 : de 40 à 80 cm, plus petites que les gens
      dummy.updateMatrix();
      m.setMatrixAt(nf[e], dummy.matrix);
      m.setColorAt(nf[e]++, couleursFleurs[e][f.couleur % 5]);
    };
    for (const f of v.fleurs) {
      if (eviter.some((p) => Math.hypot(p.x - f.x, p.z - f.z) < 0.75)) continue;
      if (v.filtre?.(f.x, f.z)) continue;
      planter(f);
    }
    // jardins devant les maisons (campagne.js) : plantés par les habitants, même sur la terre froide
    for (const f of v.jardins ?? []) if (!v.filtreJardins?.(f.x, f.z)) planter(f);
    for (const [e, m] of Object.entries(fleurs)) m.count = nf[e];
    for (const m of [herbes, ...Object.values(fleurs)]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    // nuages : ils avancent dans le vent, en deux couloirs de part et d'autre de l'archipel (jamais entre
    // la caméra et les îles) ; plus nombreux si les messages sont tristes
    const tirer = mulberry32(0x6e7a6e);
    const nb = v.nbMessages > 0 ? Math.min(PLAFONDS_AMBIANCE.nuages, 6 + Math.round((v.tristesse ?? 0) * 16)) : 0;
    listeNuages = [];
    for (let i = 0; i < PLAFONDS_AMBIANCE.nuages; i++) {
      const u = (tirer() - 0.5) * 2 * LONGUEUR_COULOIR;
      const w = (i % 2 === 0 ? 1 : -1) * (50 + tirer() * 38) * kMonde;
      const y = (20 + tirer() * 9) * (1 + 0.18 * (kMonde - 1));
      const e = (1.1 + tirer() * 1.1) * (1 + 0.25 * (kMonde - 1));
      const rot = (tirer() - 0.5) * 0.5;
      if (i < nb) listeNuages.push({ u, w, y, e, rot, vitesse: 0.9 + tirer() * 0.7 });
    }
    nuages.count = listeNuages.length;

    // mouettes : jusqu'à 12, chacune tourne au-dessus d'un repère (phare ou bateau)
    listeMouettes = [];
    if (v.nbMessages > 0) {
      const reperes = v.reperes ?? [];
      for (let i = 0; i < Math.min(PLAFONDS_AMBIANCE.mouettes, reperes.length); i++) {
        const p = reperes[i];
        const sol = Math.max(0, yTerrain(p.x, p.z));
        listeMouettes.push({
          cx: p.x * echelleMonde,
          cz: p.z * echelleMonde,
          y: sol + 6 + tirer() * 4,
          r: 3 + tirer() * 3,
          vitesse: (0.28 + tirer() * 0.14) * (tirer() < 0.5 ? -1 : 1),
          phase: tirer() * Math.PI * 2,
        });
      }
    }
    mouettes.count = listeMouettes.length;
    animer(uTemps.value);
  }

  /** Vent, dérive des nuages et vol des mouettes. */
  function animer(temps) {
    uTemps.value = temps;
    const capVent = Math.atan2(VENT.x, VENT.z);
    for (let i = 0; i < listeNuages.length; i++) {
      const n = listeNuages[i];
      // position le long du vent, qui reboucle ; le nuage naît et se dissout aux deux bouts du couloir
      const L = LONGUEUR_COULOIR;
      const u = ((((n.u + temps * n.vitesse) + L) % (2 * L)) + 2 * L) % (2 * L) - L;
      const fondu = Math.min(1, (L - Math.abs(u)) / 25);
      dummy.position.set(VENT.x * u - VENT.z * n.w, n.y + Math.sin(temps * 0.2 + i) * 0.4, VENT.z * u + VENT.x * n.w);
      dummy.rotation.set(0, capVent + Math.PI / 2 + n.rot, 0);
      dummy.scale.setScalar(Math.max(0.001, n.e * fondu));
      dummy.updateMatrix();
      nuages.setMatrixAt(i, dummy.matrix);
    }
    if (listeNuages.length) nuages.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < listeMouettes.length; i++) {
      const m = listeMouettes[i];
      const a = m.phase + temps * m.vitesse;
      const s = Math.sign(m.vitesse);
      // le cercle s'élargit et se resserre lentement, la mouette monte et descend dans les ascendances,
      // et poussée par le vent son cercle dérive un peu
      const r = m.r * (1 + 0.28 * Math.sin(temps * 0.11 + m.phase));
      const derive = 1.2 * Math.sin(temps * 0.05 + m.phase);
      dummy.position.set(
        m.cx + Math.cos(a) * r + VENT.x * derive,
        m.y + Math.sin(temps * 0.23 + m.phase) * 0.9,
        m.cz + Math.sin(a) * r + VENT.z * derive,
      );
      // tête dans le sens du vol, inclinée vers l'intérieur du virage (plus le cercle est serré, plus elle penche)
      const inclinaison = Math.min(0.6, 1.4 / r);
      dummy.rotation.set(-0.04 * Math.cos(temps * 0.23 + m.phase), Math.atan2(-Math.sin(a) * s, Math.cos(a) * s), -inclinaison * s, 'YXZ');
      dummy.scale.setScalar(1.05);
      dummy.updateMatrix();
      mouettes.setMatrixAt(i, dummy.matrix);
    }
    if (listeMouettes.length) mouettes.instanceMatrix.needsUpdate = true;
  }

  return {
    groupe,
    poser,
    animer,
    stats: () => ({
      herbes: herbes.count,
      fleurs: Object.values(fleurs).reduce((s, m) => s + m.count, 0),
      especes: Object.fromEntries(Object.entries(fleurs).map(([e, m]) => [e, m.count])),
      nuages: nuages.count,
      mouettes: mouettes.count,
    }),
  };
}
