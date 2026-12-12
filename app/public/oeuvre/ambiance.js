// O3 · Ambiance vivante (enrichissement bible §6.5, « en plus ») : herbe et fleurs qui ondulent au vent,
// nuages low-poly qui dérivent, mouettes qui tournent au-dessus des phares et des bateaux.
// Tout est instancié (1 InstancedMesh par sorte) ; le vent et le battement d'ailes sont calculés dans le
// shader (aucune matrice réécrite pour l'herbe). Rien ne projette d'ombre : la carte d'ombre n'est pas
// recalculée pour le vent (D-058), et l'herbe la reçoit.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './alea.js';
import { COULEURS } from './terrain.js';
import { PLAFONDS_VEGETATION, COULEURS_FLEURS } from './vegetation.js';

export const PLAFONDS_AMBIANCE = { nuages: 14, mouettes: 12 };

// ==================== vent (shader) ====================

/**
 * Ajoute le vent à un matériau instancié : chaque sommet est poussé selon le carré de sa hauteur locale
 * (le pied reste planté), par deux rafales qui traversent l'île (même direction pour toutes les touffes).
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
        vec3 poussee = vec3(0.85, 0.0, 0.5) * rafale * ${amplitude.toFixed(3)} * hVent * hVent;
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

/** Mouette : corps en losange, deux ailes coudées (le battement est fait dans le shader selon |x|). */
export function geometrieMouette() {
  const pts = [];
  // corps (le long de z, tête vers +z)
  pts.push(0, 0.04, 0.32, -0.05, 0, 0, 0.05, 0, 0, 0, 0.04, 0.32, 0.05, 0, 0, 0, -0.03, 0);
  pts.push(-0.05, 0, 0, 0, 0.03, -0.3, 0.05, 0, 0, 0, 0.04, 0.32, 0, -0.03, 0, -0.05, 0, 0);
  // ailes : épaule → coude → pointe, de chaque côté
  for (const c of [-1, 1]) {
    pts.push(c * 0.04, 0.01, 0.1, c * 0.42, 0.04, 0.02, c * 0.04, 0.01, -0.08);
    pts.push(c * 0.42, 0.04, 0.02, c * 0.8, -0.04, -0.14, c * 0.4, 0.04, -0.1);
  }
  return colorier(geometrie(pts), (x) => (Math.abs(x) > 0.6 ? [0.25, 0.27, 0.3] : [0.96, 0.96, 0.95]));
}

function ajouterBattement(mat, uTemps) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTemps = uTemps;
    shader.vertexShader = 'uniform float uTemps;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 baseVol = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float battement = sin(uTemps * 7.0 + baseVol.x * 1.7 + baseVol.z * 1.3);
        transformed.y += battement * abs(position.x) * 0.55;
      #endif`,
    );
  };
  mat.customProgramCacheKey = () => 'battement';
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
  const bouquet = geometriesBouquet();
  const tiges = new THREE.InstancedMesh(
    bouquet.tiges,
    ajouterVent(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, side: THREE.DoubleSide }), uTemps, 0.9),
    PLAFONDS_VEGETATION.fleurs,
  );
  const corolles = new THREE.InstancedMesh(
    bouquet.corolles,
    ajouterVent(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.7, side: THREE.DoubleSide }), uTemps, 0.9),
    PLAFONDS_VEGETATION.fleurs,
  );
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
  for (const m of [herbes, tiges, corolles, nuages, mouettes]) {
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = false;
    groupe.add(m);
  }
  herbes.receiveShadow = true;
  // teintes par instance créées dès le départ : le shader est compilé avec elles
  for (const m of [herbes, corolles]) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3).fill(1), 3);
  tiges.receiveShadow = true;
  corolles.receiveShadow = true;
  herbes.userData.detail = 'herbe';
  tiges.userData.detail = 'fleurs';
  corolles.userData.detail = 'fleurs';
  nuages.userData.detail = 'nuages';
  mouettes.userData.detail = 'mouettes';

  const dummy = new THREE.Object3D();
  const couleur = new THREE.Color();
  const prairie = new THREE.Color(COULEURS.prairie);
  const mousse = new THREE.Color(COULEURS.mousse);
  const couleursFleurs = COULEURS_FLEURS.map((c) => new THREE.Color(c));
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
    const eviter = v.eviter ?? [];
    let k = 0;
    for (const h of v.herbes) {
      if (eviter.some((p) => Math.hypot(p.x - h.x, p.z - h.z) < 0.75)) continue;
      if (v.filtre?.(h.x, h.z)) continue; // maisons, place et chemins du village
      dummy.position.set(h.x * echelleMonde, yTerrain(h.x, h.z) - 0.03, h.z * echelleMonde);
      dummy.rotation.set(0, h.rot, 0);
      dummy.scale.set(h.echelle, h.echelle * (0.85 + h.chaleur * 0.35), h.echelle);
      dummy.updateMatrix();
      herbes.setMatrixAt(k, dummy.matrix);
      // couleur du sol (mousse froide → prairie chaude), un peu plus soutenue que lui pour ressortir
      herbes.setColorAt(k++, couleur.copy(mousse).lerp(prairie, h.chaleur).multiplyScalar(0.95 + 0.1 * ((h.rot * 7) % 1)));
    }
    herbes.count = k;
    k = 0;
    for (const f of v.fleurs) {
      if (eviter.some((p) => Math.hypot(p.x - f.x, p.z - f.z) < 0.75)) continue;
      if (v.filtre?.(f.x, f.z)) continue;
      dummy.position.set(f.x * echelleMonde, yTerrain(f.x, f.z) - 0.02, f.z * echelleMonde);
      dummy.rotation.set(0, f.rot, 0);
      dummy.scale.setScalar(f.echelle);
      dummy.updateMatrix();
      tiges.setMatrixAt(k, dummy.matrix);
      corolles.setMatrixAt(k, dummy.matrix);
      corolles.setColorAt(k++, couleursFleurs[f.couleur]);
    }
    tiges.count = k;
    corolles.count = k;
    for (const m of [herbes, tiges, corolles]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    // nuages : une couronne au-dessus de la mer autour de l'archipel, plus nombreux si les messages sont tristes
    const tirer = mulberry32(0x6e7a6e);
    const nb = v.nbMessages > 0 ? Math.min(PLAFONDS_AMBIANCE.nuages, 6 + Math.round((v.tristesse ?? 0) * 16)) : 0;
    listeNuages = [];
    for (let i = 0; i < PLAFONDS_AMBIANCE.nuages; i++) {
      const a = tirer() * Math.PI * 2;
      const r = 48 + tirer() * 42;
      const y = 20 + tirer() * 9;
      const e = 1.1 + tirer() * 1.1;
      const rot = tirer() * Math.PI;
      if (i < nb) listeNuages.push({ a, r, y, e, rot, vitesse: 0.004 + tirer() * 0.004 });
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
          y: sol + 7 + tirer() * 4,
          r: 2.6 + tirer() * 2.6,
          vitesse: (0.35 + tirer() * 0.2) * (tirer() < 0.5 ? -1 : 1),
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
    for (let i = 0; i < listeNuages.length; i++) {
      const n = listeNuages[i];
      const a = n.a + temps * n.vitesse;
      dummy.position.set(Math.cos(a) * n.r, n.y + Math.sin(temps * 0.2 + i) * 0.4, Math.sin(a) * n.r);
      dummy.rotation.set(0, n.rot - a, 0);
      dummy.scale.setScalar(n.e);
      dummy.updateMatrix();
      nuages.setMatrixAt(i, dummy.matrix);
    }
    if (listeNuages.length) nuages.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < listeMouettes.length; i++) {
      const m = listeMouettes[i];
      const a = m.phase + temps * m.vitesse;
      const s = Math.sign(m.vitesse);
      dummy.position.set(m.cx + Math.cos(a) * m.r, m.y + Math.sin(temps * 0.7 + m.phase) * 0.5, m.cz + Math.sin(a) * m.r);
      // tête dans le sens du vol, penchée vers l'intérieur du cercle
      dummy.rotation.set(0, Math.atan2(-Math.sin(a) * s, Math.cos(a) * s), -0.35 * s, 'YXZ');
      dummy.scale.setScalar(1.25);
      dummy.updateMatrix();
      mouettes.setMatrixAt(i, dummy.matrix);
    }
    if (listeMouettes.length) mouettes.instanceMatrix.needsUpdate = true;
  }

  return {
    groupe,
    poser,
    animer,
    stats: () => ({ herbes: herbes.count, fleurs: tiges.count, nuages: nuages.count, mouettes: mouettes.count }),
  };
}
