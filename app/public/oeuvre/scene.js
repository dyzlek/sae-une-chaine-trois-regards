// O1 / O2 · Scène Three.js low-poly de l'œuvre (bible §6, §6.4 ; aube chaude de l'esquisse 1 & relief esquisse 3).
//
// - Terrain low-poly à finesse adaptative (128 × 128 → 512 × 512 selon le nombre de réponses, perturbé par Mulberry32, `flatShading: true`) :
//   arête vive du cratère volcanique inversé, basalte anthracite `#2C2C34` et fond de cratère `#FF4500`,
//   disque de lave émissif interne, plages dorées plates, collines vertes, falaises grises et neiges d'altitude.
// - Transition douce en 1,5 s (T4 / bible §6.3) entre deux états de la chaîne en direct.
// - Belle mer lisse d'aube (zéro polygone visible) à carte de profondeur radiale (récifs turquoise + vagues blanches)
//   fondue dans l'horizon pêche `#EAC9A4` de la bible DA.
// (Les objets 3D instanciés — arbres, balises, phares, voiliers, rochers, fumée — relèvent de O3.)

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAILLE, COTE, COULEURS, fbm, n as bruitTerrain } from './terrain.js';
import { mulberry32, smoothstep, clamp } from './alea.js';
import { PLAFONDS, NOEUDS_VISUEL, calculerDecors } from './decors.js';
import { trajetVoilier, hauteurMer } from './navigation.js';
import { calculerVegetation } from './vegetation.js';
import { creerAmbiance } from './ambiance.js';
import { creerSystemeRochers } from './rochers.js';
import { creerSystemePhares } from './phares.js';
import { creerSystemeBateaux } from './bateaux.js';
import { creerSystemeArbres } from './arbres.js';
import { calculerVillage, obstaclesPort, distanceSegment } from './village.js';
import { creerSystemeMaisons } from './maisons.js';
import { creerSystemePort } from './port.js';
import { creerSystemePonts } from './ponts.js';
import { creerFumeeDouce } from './fumee.js';
import { VENT } from './vent.js';
import { calculerCampagne, dansChamp, filtrerDecors, filtreVegetation, surUneRue } from './campagne.js';
import { creerSystemeCultures } from './cultures.js';
import { creerSystemeFaune } from './faune.js';
import { creerRues } from './rues.js';
import { creerEtiquettes } from './etiquettes.js';
import { creerNavigationCamera } from './camera.js';
import {
  calculerNature, creerSystemeNature, preparerNiveauxLacs, appliquerLacs,
  preparerNiveauxRivieres, appliquerRivieres, dansLac, distanceRiviere,
} from './nature.js';
import { creerPaysageSonore } from './son.js';
import { Y_PONTON } from './port.js';

const ECHELLE_MONDE_MIN = 3.4;
const ECHELLE_MONDE_MAX = 5.6;
export const ECHELLE_HAUTEUR = 3.0;
export const BROUILLARD_DEFAUT = 0.0013;

/** Finesse initiale et adaptative du terrain et de la carte de profondeur (128 → 512 selon la chaîne, D-072). */
const SEGMENTS_MIN = 128;
const GRAINE_MAILLAGE = 0x1337;
const RAYON_MER = 1050;
const RAYON_CIEL = 1200;
const NB_FUMEE = 22;

/**
 * Échelle physique de l'archipel (u monde par u logique) selon le nombre de réponses :
 * démarre à 3,4 (~122 × 122 u) et s'agrandit progressivement avec la chaîne jusqu'à 5,6 (~202 × 202 u,
 * soit ×2,7 en surface) tout en gardant maisons, arbres, bateaux et habitants à l'échelle humaine (D-073).
 */
export function echelleMonde(nbMessages = 0) {
  const n = Math.max(0, Number(nbMessages) || 0);
  return ECHELLE_MONDE_MIN + (ECHELLE_MONDE_MAX - ECHELLE_MONDE_MIN) * smoothstep(8, 300, n);
}

/** Échelle verticale assortie : les sommets grandissent avec l'archipel tout en gardant des pentes douces. */
function echelleHauteurPour(E) {
  return ECHELLE_HAUTEUR * Math.pow(E / ECHELLE_MONDE_MIN, 0.55);
}

/**
 * Résolution du maillage du terrain (et de la carte de profondeur) selon le nombre de réponses :
 * plus la chaîne grandit, plus la finesse globale monte, jusqu'en 512 × 512.
 */
export function resolutionTerrain(nbMessages = 0) {
  const n = Math.max(0, Number(nbMessages) || 0);
  if (n < 15) return 128;
  if (n < 60) return 192;
  if (n < 130) return 256;
  if (n < 220) return 384;
  return 512;
}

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

// Luminosité du ciel selon `chaleur` (bible DA §6.3) : 0 = nuit/brume bleue, 0,5 = aube, 1 = plein soleil doré.
// Trois ambiances, interpolées linéairement entre elles par reglerCiel().
const AMBIANCES = [
  { teinteCiel: '#28345C', brouillard: '#1E2A47', hemiCiel: '#6C7FB8', hemiSol: '#0A1626', hemi: 0.42, soleil: '#9DB4FF', intensite: 0.45, exposition: 0.72 },
  { teinteCiel: '#FFFFFF', brouillard: AUBE.brouillard, hemiCiel: '#EEF5FF', hemiSol: '#133C59', hemi: 0.98, soleil: '#FFF3DF', intensite: 2.05, exposition: 1.06 },
  { teinteCiel: '#FFF4D6', brouillard: '#F2DDB0', hemiCiel: '#FFF6E0', hemiSol: '#2A5470', hemi: 1.15, soleil: '#FFE1A6', intensite: 2.6, exposition: 1.14 },
];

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
  return {
    h: bilerp(etat.h, i00, i10, i01, i11, tx, tz),
    warm: bilerp(etat.warm, i00, i10, i01, i11, tx, tz),
    volc: bilerp(etat.volc, i00, i10, i01, i11, tx, tz),
    river: bilerp(etat.river, i00, i10, i01, i11, tx, tz),
  };
}

function bilerp(arr, i00, i10, i01, i11, tx, tz) {
  return (arr[i00] * (1 - tx) + arr[i10] * tx) * (1 - tz) + (arr[i01] * (1 - tx) + arr[i11] * tx) * tz;
}

/** Comme echantillonnerLogique(...).h, sans lire les autres champs (4 appels par point pour la pente). */
function echantillonnerH(etat, lx, lz) {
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
  return bilerp(etat.h, i00, i00 + 1, i00 + COTE, i00 + COTE + 1, tx, tz);
}

function penteLogique(etat, lx, lz) {
  const e = 0.42;
  const hx = (echantillonnerH(etat, lx + e, lz) - echantillonnerH(etat, lx - e, lz)) / (2 * e);
  const hz = (echantillonnerH(etat, lx, lz + e) - echantillonnerH(etat, lx, lz - e)) / (2 * e);
  return Math.hypot(hx, hz);
}

/**
 * Détermine organiquement si un tronçon de côte est une anse de plage sableuse douce (→ 1)
 * ou une côte rocheuse / herbeuse sans plage (→ 0), sans zone grise intermédiaire.
 */
function facteurPlage(lx, lz, pente, exposition = expositionPlage(lx, lz)) {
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
/** Bruit d'exposition des plages : ne dépend que de la position (pré-calculé par point dans `afficher`). */
function expositionPlage(lx, lz) {
  return fbm(0.15 * lx + 5.3, 0.15 * lz - 2.9);
}

/** Facettes low-poly des collines : ne dépendent que de la position (pré-calculées par point). */
function facettesColline(lx, lz) {
  return 0.55 * fbm(lx * 0.58 + 1.2, lz * 0.58 - 0.8) + 0.45 * bruitTerrain(lx * 1.4, lz * 1.4);
}

function hauteurLowPoly(lx, lz, s, foyer, plage = 0.5, facettesPre = undefined, echH = ECHELLE_HAUTEUR) {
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
      return h * echH;
    }
  }

  if (h <= 0) {
    // Sous l'eau : pente très douce en continuité directe avec la plage plate (aucune marche à h = 0)
    const hSousPlage = h * (0.10 + 0.90 * smoothstep(-0.05, -0.85, h));
    return (h * (1 - plage) + hSousPlage * plage) * echH;
  }

  // Plages très plates qui glissent en douceur hors de l'eau, puis remontent progressivement vers les collines
  const hPlage = h * (0.06 + 0.94 * smoothstep(0.05, 1.15, h));
  const hCote = h * (0.68 + 0.32 * smoothstep(0.0, 0.52, h));
  h = hCote * (1 - plage) + hPlage * plage;

  const horsPlage = smoothstep(0.45, 0.95, s.h);
  const facettes = facettesPre ?? facettesColline(lx, lz);
  h += horsPlage * 0.16 * facettes;
  return h * echH;
}

// ==================== 3. TERRAIN ADAPTATIF 128 × 128 → 512 × 512 PERTURBÉ (`flatShading: true`) ====================

function creerGeometrieTerrain(segments, ech = ECHELLE_MONDE_MIN) {
  const geo = new THREE.PlaneGeometry(TAILLE, TAILLE, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const pas = TAILLE / segments;
  const tirer = mulberry32(GRAINE_MAILLAGE);
  const bord = TAILLE / 2 - pas;
  // Déplacement léger X/Z déterministe en coordonnées logiques, puis mis à l'échelle du monde courant
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let z = pos.getZ(i);
    if (Math.abs(x) < bord && Math.abs(z) < bord) {
      x += (tirer() - 0.5) * pas * 0.28;
      z += (tirer() - 0.5) * pas * 0.28;
    }
    pos.setX(i, x * ech);
    pos.setZ(i, z * ech);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
  geo.setAttribute('aEmissive', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
  return geo;
}

function creerTerrain(segments = SEGMENTS_MIN) {
  const geo = creerGeometrieTerrain(segments);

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

// ==================== 4. LAVE VOLCANIQUE (O2) & ÉLÉMENTS 3D INSTANCIÉS (O3) ====================

const HAUT_POTEAU_BALISE = 1.25;

/**
 * Poteau de balise (D-066) : perche de bois sombre, bande blanche sous le voyant, pied lesté (une pierre à
 * terre, un flotteur dans l'eau : la même petite masse). Couleurs par sommet, un seul InstancedMesh.
 */
function geometriePoteauBalise() {
  const parts = [
    [new THREE.CylinderGeometry(0.11, 0.15, 0.16, 6).translate(0, 0.02, 0), 0x55504a],
    [new THREE.CylinderGeometry(0.035, 0.045, HAUT_POTEAU_BALISE, 5).translate(0, HAUT_POTEAU_BALISE / 2, 0), 0x3d3128],
    [new THREE.CylinderGeometry(0.05, 0.05, 0.16, 5).translate(0, HAUT_POTEAU_BALISE - 0.2, 0), 0xf1eee6],
  ].map(([g, hex]) => {
    const n = g.toNonIndexed();
    n.deleteAttribute('uv');
    const c = new THREE.Color(hex);
    const col = new Float32Array(n.attributes.position.count * 3);
    for (let k = 0; k < col.length; k += 3) col.set([c.r, c.g, c.b], k);
    n.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return n;
  });
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return g;
}
function creerDecorsO3() {
  const groupe = new THREE.Group();

  // 1. Disque de lave émissif au fond du cratère (O2)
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

  // 2. Panache au-dessus du volcan : même fumée douce que les cheminées (fumee.js, D-066), en gris de cendre,
  // au lieu de blocs anguleux qui juraient avec elle
  const { mesh: fumee, opacites: opacitesFumee, uLumiere: lumiereFumee } = creerFumeeDouce(NB_FUMEE, 0x5f6670);
  fumee.userData.opacites = opacitesFumee;
  fumee.userData.lumiere = lumiereFumee;
  groupe.add(fumee);

  // 3. Balises de nœuds (double encodage forme + couleur WCAG AAA, bible §3.2 & §6.3) : de vraies balises
  // maritimes (D-066), un poteau planté à terre ou lesté dans l'eau, coiffé d'un voyant à la forme et à la
  // couleur du nœud (pyramide A, cube B, losange C), au lieu de gemmes lumineuses qui flottaient en l'air
  const voyant = (geo, noeud) => new THREE.InstancedMesh(
    geo,
    new THREE.MeshStandardMaterial({
      color: NOEUDS_VISUEL[noeud].couleur,
      emissive: NOEUDS_VISUEL[noeud].couleur,
      emissiveIntensity: 0.28,
      flatShading: true,
      roughness: 0.45,
    }),
    PLAFONDS.balises,
  );
  const baliseA = voyant(new THREE.ConeGeometry(0.2, 0.34, 3), 'noeud-a');
  const baliseB = voyant(new THREE.BoxGeometry(0.27, 0.27, 0.27), 'noeud-b');
  const baliseC = voyant(new THREE.OctahedronGeometry(0.2, 0).scale(0.85, 1.15, 0.85), 'noeud-c');
  const poteaux = new THREE.InstancedMesh(geometriePoteauBalise(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 }), PLAFONDS.balises);
  for (const m of [baliseA, baliseB, baliseC, poteaux]) {
    m.count = 0;
    m.castShadow = true;
  }
  groupe.add(baliseA, baliseB, baliseC, poteaux);

  // 4. Quatre essences d'arbres (sapin, feuillu, bouleau, pin maritime) avec système LOD à 3 niveaux
  const arbres = creerSystemeArbres();
  groupe.add(arbres.groupe);

  // 5. Quatre modèles de phares côtiers (planche v2) avec système LOD (LOD0 détaillé / LOD1 léger) + faisceaux Fresnel
  const phares = creerSystemePhares();
  groupe.add(phares.groupe);

  // 6. Quatre modèles de bateaux (sloop, chalutier, goélette, baliseur) avec système LOD à 3 niveaux
  const bateaux = creerSystemeBateaux();
  groupe.add(bateaux.groupe);

  // 6 bis. Ambiance vivante : herbe et fleurs au vent, nuages qui dérivent, mouettes (enrichissement §6.5)
  const ambiance = creerAmbiance();
  groupe.add(ambiance.groupe);

  // 7. Rochers : 4 modèles (bloc, éboulis, dalle, aiguille) sur les côtes et les crêtes, jamais sur le volcan
  const rochers = creerSystemeRochers();
  groupe.add(rochers.groupe);

  // 8. Village : maisons, chapelle et moulin (LOD), ports (digue, ponton, barques), fumée des cheminées
  const maisons = creerSystemeMaisons();
  groupe.add(maisons.groupe);
  const port = creerSystemePort();
  groupe.add(port.groupe);
  // 9. Ponts entre les îles (pierre à arches ou bois sur chevalets), lanternes la nuit
  const ponts = creerSystemePonts();
  groupe.add(ponts.groupe);
  // 10. Campagne (D-067) : champs, clôtures, marché ; bêtes, habitants, dauphins et baleine
  const cultures = creerSystemeCultures();
  groupe.add(cultures.groupe);
  const faune = creerSystemeFaune();
  groupe.add(faune.groupe);
  // 11. Rues pavées et chemins de terre (D-070+), place pavée, réverbères et bancs
  const rues = creerRues();
  groupe.add(rues.groupe);
  // 12. Forêts vivantes & eau douce (D-077, O7b/O8) : rivières animées, ruines à lanterne, cerfs, champignons, lucioles
  const nature = creerSystemeNature();
  groupe.add(nature.groupe);

  const tous = [
    fumee, baliseA, baliseB, baliseC, poteaux,
  ];
  for (const m of tous) m.frustumCulled = false;

  return {
    groupe, disqueLave, fumee,
    baliseA, baliseB, baliseC, poteaux,
    arbres,
    phares,
    bateaux,
    ambiance,
    rochers,
    maisons,
    port,
    ponts,
    cultures,
    rues,
    faune,
    nature,
  };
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
      uTailleMonde: uniformes.uTailleMonde,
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
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(AUBE.brouillard, BROUILLARD_DEFAUT);

  // O7a · Post-processing Bloom léger (seuil HDR 0,98 : magma, phares, lanternes et lucioles uniquement)
  let composer = null;
  let bloomPass = null;
  let bloomActif = true;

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
  const camera = new THREE.PerspectiveCamera(36, 1, 0.25, 2000);
  camera.position.set(32, 62, 126);
  const controles = new OrbitControls(camera, canvas);
  controles.target.set(0.5, 2.0, -0.5);

  const hemi = new THREE.HemisphereLight(AUBE.hemiCiel, AUBE.hemiSol, 0.98);
  scene.add(hemi);
  const soleil = new THREE.DirectionalLight(AUBE.soleil, 2.05);
  soleil.position.copy(DIRECTION_SOLEIL).multiplyScalar(135);
  soleil.castShadow = true;
  soleil.shadow.mapSize.set(2048, 2048);
  Object.assign(soleil.shadow.camera, { near: 15, far: 310, left: -78, right: 78, top: 78, bottom: -78 });
  soleil.shadow.bias = -0.0005;
  scene.add(soleil);

  // Carte d'ombre à la demande : elle n'est recalculée que si une ombre peut avoir changé (terrain,
  // décors posés, bascule de LOD, bateaux qui tanguent), au lieu de l'être à chaque image.
  soleil.shadow.autoUpdate = false;
  soleil.shadow.needsUpdate = true;
  const demanderOmbre = () => {
    soleil.shadow.needsUpdate = true;
  };
  // Bateaux qui tanguent : leur ombre est remise à jour 20 fois par seconde. En 50 ms un bateau bouge
  // au plus de ~0,015 u, soit un cinquième d'un texel de la carte d'ombre (156 u / 2048 ≈ 0,076 u) : invisible.
  const PERIODE_OMBRE_BATEAUX = 1 / 20;
  let derniereOmbreBateaux = -Infinity;

  let segCourant = SEGMENTS_MIN;
  let echelleCourante = ECHELLE_MONDE_MIN;
  let depuisEchelle = ECHELLE_MONDE_MIN;
  let versEchelle = ECHELLE_MONDE_MIN;
  const sol = creerTerrain(segCourant);
  scene.add(sol);

  let hauteurSol = null;
  const navigation = creerNavigationCamera({
    camera,
    controles,
    canvas,
    sol,
    mouvementReduit,
    obtenirHauteurSol: (lx, lz) => hauteurSol?.(lx, lz) ?? 0,
    obtenirEchelle: () => echelleCourante,
    tailleLogique: TAILLE,
  });

  const decors = creerDecorsO3();
  scene.add(decors.groupe);
  // noms des lieux, en HTML au-dessus de la scène (D-067) : cliquables pour s'approcher en douceur (D-074)
  const etiquettes = creerEtiquettes(canvas, { onClic: (nom) => navigation.allerVersLieu(nom) });
  // Paysage sonore procédural (D-077, Web Audio API, strictement muet au démarrage)
  const son = creerPaysageSonore();
  let etatSon = { lacs: [], rivieres: [], arbres: [], ports: [], nbMessages: 0, nuit: 0.2 };

  // Monte la chaîne de bloom (HalfFloatType sans MSAA sur le FBO : évite l'invalidation WebGL2 lors
  // du blend additif d'UnrealBloomPass dans readBuffer) + OutputPass + FXAAPass pour des arêtes nettes.
  try {
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(Math.max(1, canvas.clientWidth || 1), Math.max(1, canvas.clientHeight || 1)), 0.24, 0.36, 0.98);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
    composer.addPass(new FXAAPass());
  } catch {
    composer = null;
    bloomPass = null;
    bloomActif = false;
  }

  function creerCarteProfondeur(taille) {
    const donnees = new Uint8Array(taille * taille * 4);
    const tex = new THREE.DataTexture(donnees, taille, taille, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return { donnees, tex };
  }
  let { donnees: donneesProf, tex: carteProfondeur } = creerCarteProfondeur(segCourant + 1);

  const uniformes = {
    uTemps: { value: 0 },
    uAmplitude: { value: amplitudeVagues() },
    uCarteProfondeur: { value: carteProfondeur },
    uTailleMonde: { value: TAILLE * echelleCourante },
  };
  const ocean = creerOcean(uniformes);
  scene.add(ocean);

  const fond = new THREE.Mesh(
    new THREE.CircleGeometry(RAYON_MER, 64),
    new THREE.MeshBasicMaterial({ color: COULEURS.abysse }),
  );
  fond.rotation.x = -Math.PI / 2;
  fond.position.y = -5.2;
  scene.add(fond);

  // ---------- Postes de rendu (compteur de /admin) : chaque objet porte le nom de son poste ----------
  const marquer = (objets, nom) => {
    for (const o of objets) o.traverse((x) => { x.userData.poste = nom; });
  };
  marquer([decors.groupe], 'Autres décors');
  marquer([ciel], 'Ciel');
  marquer([sol], 'Terrain');
  marquer([ocean], 'Mer');
  marquer([fond], 'Fond marin');
  marquer([decors.disqueLave], 'Lave');
  marquer([decors.fumee], 'Fumée');
  marquer([decors.baliseA, decors.baliseB, decors.baliseC, decors.poteaux], 'Balises');
  marquer([decors.arbres.groupe], 'Arbres');
  marquer([decors.rochers.groupe], 'Rochers');
  marquer([decors.phares.groupe], 'Phares');
  marquer([decors.bateaux.groupe], 'Bateaux');
  marquer([decors.ambiance.groupe], 'Herbe, fleurs, nuages, mouettes');
  marquer([decors.maisons.groupe, decors.port.groupe, decors.ponts.groupe], 'Village et port');
  marquer([decors.cultures.groupe], 'Champs et place');
  marquer([decors.faune.groupe], 'Bêtes, habitants, vie marine');
  marquer([decors.rues.groupe], 'Rues');
  marquer([decors.nature.groupe], 'Forêts vivantes et rivières');
  const perf = { triangles: 0, appels: 0, fps: 0, msImage: 0, images: 0, depuis: performance.now(), ombresImage: 0, ombresParSeconde: 0 };

  // ---------- Dessiner un état du terrain + transition douce T4 (1,5 s) ----------
  const c = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, new THREE.Color(v)]));
  const couleur = new THREE.Color();
  const veg = new THREE.Color();
  const sable = new THREE.Color();
  const dummy = new THREE.Object3D();
  const couleursNoeuds = Object.fromEntries(
    Object.entries(NOEUDS_VISUEL).map(([k, v]) => [k, new THREE.Color(v.couleur)]),
  );
  let volcanActif = null;
  let balisesActives = { a: [], b: [], c: [] };

  let nbPts = sol.geometry.attributes.position.count;
  let depuisY = new Float32Array(nbPts);
  let depuisC = new Float32Array(nbPts * 3);
  let depuisE = new Float32Array(nbPts * 3);
  let versY = new Float32Array(nbPts);
  let versC = new Float32Array(nbPts * 3);
  let versE = new Float32Array(nbPts * 3);
  const DUREE_TRANSITION = 1.5;
  let transitionDebut = null;
  let dejaRendu = false;

  // Points du sol : leurs coordonnées logiques et bruits statiques sont calculés une seule fois par palier
  // de résolution (128, 192, 256, 384, 512) et mis en cache pour des changements fluides dans /admin.
  const cachePointsSol = new Map();
  function preparerPointsSol(seg, posArray, ech = ECHELLE_MONDE_MIN) {
    const existant = cachePointsSol.get(seg);
    if (existant) return existant;
    const n = (seg + 1) * (seg + 1);
    const lx = new Float32Array(n);
    const lz = new Float32Array(n);
    const expo = new Float32Array(n);
    const facettes = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = posArray[3 * i] / ech;
      const z = posArray[3 * i + 2] / ech;
      lx[i] = x;
      lz[i] = z;
      expo[i] = expositionPlage(x, z);
      facettes[i] = facettesColline(x, z);
    }
    const entree = { lx, lz, expo, facettes };
    cachePointsSol.set(seg, entree);
    return entree;
  }
  let pointsSol = preparerPointsSol(segCourant, sol.geometry.attributes.position.array, echelleCourante);

  /**
   * Adapte dynamiquement la finesse du maillage et de la carte de profondeur (128 → 512) quand le
   * nombre de messages franchit un palier. Ré-échantillonne l'état courant si une transition est demandée.
   */
  function assurerResolution(segCible, garderTransition = false) {
    if (segCible === segCourant) return false;
    const ancienSeg = segCourant;
    const ancienPos = sol.geometry.attributes.position.array;
    const ancienCol = sol.geometry.attributes.color.array;
    const ancienEmi = sol.geometry.attributes.aEmissive.array;

    const geoNeuve = creerGeometrieTerrain(segCible, echelleCourante);
    const nouvNbPts = geoNeuve.attributes.position.count;
    const nDepuisY = new Float32Array(nouvNbPts);
    const nDepuisC = new Float32Array(nouvNbPts * 3);
    const nDepuisE = new Float32Array(nouvNbPts * 3);
    if (garderTransition && dejaRendu) {
      const wOld = ancienSeg + 1;
      const wNew = segCible + 1;
      for (let iz = 0; iz < wNew; iz++) {
        const fz = (iz / segCible) * ancienSeg;
        const z0 = Math.min(ancienSeg - 1, Math.floor(fz));
        const tz = fz - z0;
        for (let ix = 0; ix < wNew; ix++) {
          const fx = (ix / segCible) * ancienSeg;
          const x0 = Math.min(ancienSeg - 1, Math.floor(fx));
          const tx = fx - x0;
          const i00 = z0 * wOld + x0;
          const i10 = i00 + 1;
          const i01 = i00 + wOld;
          const i11 = i01 + 1;
          const w00 = (1 - tx) * (1 - tz);
          const w10 = tx * (1 - tz);
          const w01 = (1 - tx) * tz;
          const w11 = tx * tz;
          const dst = iz * wNew + ix;
          nDepuisY[dst] = ancienPos[3 * i00 + 1] * w00 + ancienPos[3 * i10 + 1] * w10 + ancienPos[3 * i01 + 1] * w01 + ancienPos[3 * i11 + 1] * w11;
          for (let c0 = 0; c0 < 3; c0++) {
            const dj = 3 * dst + c0;
            nDepuisC[dj] = ancienCol[3 * i00 + c0] * w00 + ancienCol[3 * i10 + c0] * w10 + ancienCol[3 * i01 + c0] * w01 + ancienCol[3 * i11 + c0] * w11;
            nDepuisE[dj] = ancienEmi[3 * i00 + c0] * w00 + ancienEmi[3 * i10 + c0] * w10 + ancienEmi[3 * i01 + c0] * w01 + ancienEmi[3 * i11 + c0] * w11;
          }
        }
      }
    }

    sol.geometry.dispose();
    sol.geometry = geoNeuve;
    segCourant = segCible;
    nbPts = nouvNbPts;
    depuisY = nDepuisY;
    depuisC = nDepuisC;
    depuisE = nDepuisE;
    versY = new Float32Array(nbPts);
    versC = new Float32Array(nbPts * 3);
    versE = new Float32Array(nbPts * 3);
    pointsSol = preparerPointsSol(segCourant, sol.geometry.attributes.position.array, echelleCourante);

    const ancienneTex = carteProfondeur;
    const nouvProf = creerCarteProfondeur(segCourant + 1);
    donneesProf = nouvProf.donnees;
    carteProfondeur = nouvProf.tex;
    uniformes.uCarteProfondeur.value = carteProfondeur;
    ancienneTex.dispose();
    return true;
  }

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

  /**
   * Nappes des lieux habités (D-069 / D-072) : autour de la ville et de chaque hameau (phares voisins
   * inclus), le relief au-dessus de la base du lieu est adouci (× k) sans jamais créer de falaise artificielle.
   */
  function appliquerNappes(wx, wz, y, nappes) {
    if (!nappes.length || y < 0.02) return y;
    let res = y;
    for (let k = 0; k < nappes.length; k++) {
      const t = nappes[k];
      if (res <= t.base || wx < t.x0 || wx > t.x1 || wz < t.z0 || wz > t.z1) continue;
      let d2 = Infinity;
      for (let p = 0; p < t.pts.length; p++) {
        const dx = wx - t.pts[p][0];
        const dz = wz - t.pts[p][1];
        const v = dx * dx + dz * dz;
        if (v < d2) d2 = v;
      }
      if (d2 >= t.r1 * t.r1) continue;
      const f = 1 - smoothstep(t.r0, t.r1, Math.sqrt(d2));
      res += (t.base + t.k * (res - t.base) - res) * f;
    }
    return res;
  }

  /**
   * Indexe les terrasses locales (phares, bâtiments, places, assises de rues) dans une grille spatiale 32 × 32
   * afin que le calcul du maillage en 512 × 512 (263 169 sommets) reste quasi instantané.
   */
  const GRILLE_T = 32;
  function preparerTerrasses(nappes, locales, tailleMonde) {
    const demi = tailleMonde / 2;
    const invPas = GRILLE_T / tailleMonde;
    const grille = new Array(GRILLE_T * GRILLE_T).fill(null);
    let nx0 = Infinity; let nx1 = -Infinity; let nz0 = Infinity; let nz1 = -Infinity;
    for (const n of nappes) {
      if (n.x0 < nx0) nx0 = n.x0;
      if (n.x1 > nx1) nx1 = n.x1;
      if (n.z0 < nz0) nz0 = n.z0;
      if (n.z1 > nz1) nz1 = n.z1;
    }
    let lx0 = Infinity; let lx1 = -Infinity; let lz0 = Infinity; let lz1 = -Infinity;
    for (const t of locales) {
      const r1 = t.r1 ?? 4.2;
      const x0 = (t.bx !== undefined ? Math.min(t.wx, t.bx) : t.wx) - r1;
      const x1 = (t.bx !== undefined ? Math.max(t.wx, t.bx) : t.wx) + r1;
      const z0 = (t.bz !== undefined ? Math.min(t.wz, t.bz) : t.wz) - r1;
      const z1 = (t.bz !== undefined ? Math.max(t.wz, t.bz) : t.wz) + r1;
      t.x0 = x0; t.x1 = x1; t.z0 = z0; t.z1 = z1;
      if (x0 < lx0) lx0 = x0;
      if (x1 > lx1) lx1 = x1;
      if (z0 < lz0) lz0 = z0;
      if (z1 > lz1) lz1 = z1;
      const cx0 = clamp(Math.floor((x0 + demi) * invPas), 0, GRILLE_T - 1);
      const cx1 = clamp(Math.floor((x1 + demi) * invPas), 0, GRILLE_T - 1);
      const cz0 = clamp(Math.floor((z0 + demi) * invPas), 0, GRILLE_T - 1);
      const cz1 = clamp(Math.floor((z1 + demi) * invPas), 0, GRILLE_T - 1);
      for (let cz = cz0; cz <= cz1; cz++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const idx = cz * GRILLE_T + cx;
          if (!grille[idx]) grille[idx] = [t];
          else grille[idx].push(t);
        }
      }
    }
    return { nappes, grille, nx0, nx1, nz0, nz1, lx0, lx1, lz0, lz1, demi, invPas };
  }

  /**
   * Aplatit doucement le maillage visuel : d'abord la nappe globale du lieu habité, puis les terrasses
   * locales (phares, maisons + perrons, chapelle, mairie, moulin, place et assises douces des rues)
   * fondues par moyenne pondérée (les plateaux des bâtiments priment toujours sur les talus de rues).
   */
  function appliquerTerrasses(wx, wz, y, bloc) {
    if (!bloc || y < -0.35) return y;
    let res = y;
    if (res >= 0.02 && wx >= bloc.nx0 && wx <= bloc.nx1 && wz >= bloc.nz0 && wz <= bloc.nz1) {
      res = appliquerNappes(wx, wz, res, bloc.nappes);
    }
    if (wx < bloc.lx0 || wx > bloc.lx1 || wz < bloc.lz0 || wz > bloc.lz1) return res;
    const cx = clamp(Math.floor((wx + bloc.demi) * bloc.invPas), 0, GRILLE_T - 1);
    const cz = clamp(Math.floor((wz + bloc.demi) * bloc.invPas), 0, GRILLE_T - 1);
    const cell = bloc.grille[cz * GRILLE_T + cx];
    if (!cell) return res;
    let sommeP = 0;
    let sommeY = 0;
    let fMax = 0;
    const fonduRivage = y > 0 ? smoothstep(0.0, 0.08, y) : 0;
    for (let k = 0; k < cell.length; k++) {
      const t = cell[k];
      if (t.sec && y <= 0) continue; // une terrasse du village ne comble jamais l'eau (D-066)
      if (wx < t.x0 || wx > t.x1 || wz < t.z0 || wz > t.z1) continue;
      const r1 = t.r1 ?? 4.2;
      const dist = t.bx !== undefined
        ? distanceSegment(wx, wz, t.wx, t.wz, t.bx, t.bz)
        : Math.hypot(wx - t.wx, wz - t.wz);
      if (dist >= r1) continue;
      let f = 1 - smoothstep(t.r0 ?? 1.75, r1, dist);
      if (t.sec) f *= fonduRivage;
      if (f <= 0) continue;
      const w = (f / (1.02 - f)) * (t.poids ?? 1);
      sommeP += w;
      sommeY += w * t.y;
      if (f > fMax) fMax = f;
    }
    if (sommeP > 0) res += (sommeY / sommeP - res) * fMax;
    return res;
  }

  /**
   * Darse du port (D-066) : sous la digue et le ponton, le fond est creusé (−0,85 u monde au plus près) pour
   * que l'eau s'y voie comme de l'eau et que les barques flottent, au lieu d'un haut-fond qui passe pour du
   * sable. Seuls les points déjà sous l'eau sont creusés : la plage et le trait de côte ne bougent pas.
   */
  function creuserDarses(wx, wz, y, darses) {
    if (y >= 0 || !darses.length) return y;
    let res = y;
    for (const d of darses) {
      const dist = distanceSegment(wx, wz, d.ax, d.az, d.bx, d.bz);
      if (dist >= d.r1) continue;
      const f = 1 - smoothstep(d.r0, d.r1, dist);
      res = Math.min(res, y + (d.prof - y) * f * smoothstep(0, -0.03, y)); // bord du quai franc
    }
    return res;
  }

  function darsesDu(village, E) {
    const seg = (a, b, r0, r1, prof) => ({ ax: a[0] * E, az: a[1] * E, bx: b[0] * E, bz: b[1] * E, r0, r1, prof });
    const res = [];
    for (const p of village?.ports ?? []) {
      res.push(seg(p.ponton.a, p.ponton.b, 0.7, 2.0, -0.85));
      if (p.digue) res.push(seg(p.digue.a, p.digue.b, 0.9, 2.4, -0.7));
    }
    return res;
  }

  /** Chemins de terre et pavés de la place du village : part (0 à 1) de chacun au point logique (lx, lz). */
  function marqueVillage(village, lx, lz) {
    let chemin = 0;
    let place = 0;
    for (const s of village.cheminsPeints ?? village.chemins) {
      const l = s.largeur;
      if (lx < Math.min(s.a[0], s.b[0]) - l || lx > Math.max(s.a[0], s.b[0]) + l) continue;
      if (lz < Math.min(s.a[1], s.b[1]) - l || lz > Math.max(s.a[1], s.b[1]) + l) continue;
      const d = distanceSegment(lx, lz, s.a[0], s.a[1], s.b[0], s.b[1]);
      if (d < l) chemin = Math.max(chemin, smoothstep(l, l * 0.4, d));
    }
    for (const p of village.places) {
      const d = Math.hypot(lx - p.x, lz - p.z);
      if (d < p.r * 1.05) place = Math.max(place, smoothstep(p.r * 1.05, p.r * 0.72, d));
    }
    return { chemin, place };
  }

  /** Sol des champs (D-067) : couleur de la culture et part (0 à 1) au point logique (lx, lz), bord adouci. */
  const SOLS_CHAMPS = {
    ble: [new THREE.Color('#C8A447'), 0.85],
    lavande: [new THREE.Color('#7F7266'), 0.6],
    tournesol: [new THREE.Color('#5F7F35'), 0.55],
    pre: [new THREE.Color('#6CA04B'), 0.3],
    foin: [new THREE.Color('#CDBB76'), 0.8],
    labour: [new THREE.Color('#76553A'), 0.9],
  };
  function marqueChamps(campagne, lx, lz) {
    for (const c of campagne.champs) {
      if (Math.abs(lx - c.x) > 0.8 || Math.abs(lz - c.z) > 0.8) continue;
      const [a, b] = dansChamp(c, lx, lz);
      const d = Math.hypot(Math.max(0, Math.abs(a) - c.long / 2), Math.max(0, Math.abs(b) - c.large / 2));
      if (d < 0.07) {
        const [col, force] = SOLS_CHAMPS[c.culture] ?? SOLS_CHAMPS.pre;
        return { col, part: force * smoothstep(0.07, 0.0, d) };
      }
    }
    return null;
  }

  /**
   * Hauteur exacte du maillage affiché du terrain (D-070) au point logique (lx, lz), avec les hauteurs finales
   * `ys` de ses sommets : on retrouve le triangle (grille déformée de 256 × 256) et on interpole. Les facettes
   * du rendu s'écartent de la hauteur lisse : les rues et les pieds des gens et des bêtes suivent le vrai sol.
   */
  function hauteurMaillage(ys, E) {
    const P = pointsSol;
    const N = segCourant;
    const W = N + 1;
    const pas = TAILLE / N;
    const demi = TAILLE / 2;
    return (lx, lz) => {
      const cx = Math.floor((lx + demi) / pas);
      const cz = Math.floor((lz + demi) / pas);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ix = cx + dx;
          const iy = cz + dz;
          if (ix < 0 || iy < 0 || ix >= N || iy >= N) continue;
          const a = ix + W * iy;
          const b = ix + W * (iy + 1);
          const c = ix + 1 + W * (iy + 1);
          const d = ix + 1 + W * iy;
          for (const [i, j, k] of [[a, b, d], [b, c, d]]) {
            const x1 = P.lx[i]; const z1 = P.lz[i];
            const x2 = P.lx[j]; const z2 = P.lz[j];
            const x3 = P.lx[k]; const z3 = P.lz[k];
            const det = (z2 - z3) * (x1 - x3) + (x3 - x2) * (z1 - z3);
            if (Math.abs(det) < 1e-12) continue;
            const u = ((z2 - z3) * (lx - x3) + (x3 - x2) * (lz - z3)) / det;
            const v = ((z3 - z1) * (lx - x3) + (x1 - x3) * (lz - z3)) / det;
            const w = 1 - u - v;
            if (u >= -1e-6 && v >= -1e-6 && w >= -1e-6) return u * ys[i] + v * ys[j] + w * ys[k];
          }
        }
      }
      return null;
    };
  }

  function placerDecorsO3(etat, d, terrasses, messages = [], village = null, darses = [], campagne = null, E = ECHELLE_MONDE_MIN, echH = ECHELLE_HAUTEUR, libresPre = null, naturePre = null) {
    const foyer = etat.foyerVolcan ?? null;
    if (foyer && foyer.eruptions >= 1) {
      const progression = clamp(0.84 + foyer.eruptions * 0.04, 0.84, 1);
      const yBord = 3.75 * progression * echH;
      const yLave = Math.max(foyer.hFond + 0.5, 2.55 * progression) * echH;
      const rayonInterne = 0.5 * E * (0.72 + 0.28 * progression);
      decors.disqueLave.position.set(foyer.x * E, Math.min(yLave, yBord - 0.65), foyer.z * E);
      decors.disqueLave.scale.setScalar(rayonInterne);
      decors.disqueLave.visible = true;
      decors.fumee.count = NB_FUMEE;
      volcanActif = { x: foyer.x * E, y: yBord - 0.25, z: foyer.z * E };
    } else {
      decors.disqueLave.visible = false;
      decors.fumee.count = 0;
      volcanActif = null;
    }

    const yTerrain = (lx, lz) => {
      const s = echantillonnerLogique(etat, lx, lz);
      const p = s.h > -0.45 ? penteLogique(etat, lx, lz) : 0;
      const pl = s.h > -0.6 && s.h < 1.15 ? facteurPlage(lx, lz, p) : 0;
      const yBrut = hauteurLowPoly(lx, lz, s, foyer, pl, undefined, echH);
      return creuserDarses(lx * E, lz * E, appliquerTerrasses(lx * E, lz * E, yBrut, terrasses), darses);
    };
    // le sol tel qu'il est dessiné (facettes comprises), pour les rues et les pieds des gens et des bêtes
    const ySol = (lx, lz) => hauteurSol?.(lx, lz) ?? yTerrain(lx, lz);

    // Village : on dégage les arbres, rochers, balises, herbes et fleurs des bâtiments, phares, rues et champs
    const batis = village ? [
      ...village.maisons.map((m) => ({ x: m.x, z: m.z, r: 0.34 * (m.modele === 2 ? 1.35 : 1) })),
      ...(village.chapelle ? [{ x: village.chapelle.x, z: village.chapelle.z, r: 0.5 }] : []),
      ...(village.mairie ? [{ x: village.mairie.x, z: village.mairie.z, r: 0.48 }] : []),
      ...(village.moulin ? [{ x: village.moulin.x, z: village.moulin.z, r: 0.42 }] : []),
      ...village.places.map((p) => ({ x: p.x, z: p.z, r: p.r + 0.08 })),
    ] : [];
    const surBati = (x, z, marge = 0) => batis.some((b) => Math.hypot(x - b.x, z - b.z) < b.r + marge);
    const surChemin = (x, z, marge = 0) => village?.chemins.some((s) => distanceSegment(x, z, s.a[0], s.a[1], s.b[0], s.b[1]) < s.largeur * 0.8 + marge);
    // arbres, rochers et balises dégagés des maisons, phares, chemins, rues, ponts, port, champs, lacs et rivières (D-068 / D-075 / D-079)
    const libres = libresPre ?? filtrerDecors(d, village, campagne, etat);
    const nature = naturePre ?? calculerNature(etat, village, campagne, { ...d, arbres: libres.arbres, rochers: libres.rochers, balises: libres.balises }, messages);
    const arbresLibres = (nature.lacs.length || nature.rivieres.length)
      ? libres.arbres.filter((a) => !dansLac(a.x, a.z, nature.lacs, 0.22) && distanceRiviere(a.x, a.z, nature.rivieres) >= 0.24)
      : libres.arbres;
    const rochersLibres = (nature.lacs.length || nature.rivieres.length)
      ? libres.rochers.filter((r) => !dansLac(r.x, r.z, nature.lacs, 0.18) && distanceRiviere(r.x, r.z, nature.rivieres) >= 0.18)
      : libres.rochers;

    // 1. Balises de nœuds (dégagées des phares, maisons, arbres, ponts et rues ; double encodage WCAG AAA)
    balisesActives = { a: [], b: [], c: [] };
    for (const b of libres.balises) {
      const sol = ySol(b.x, b.z);
      const item = { x: b.x * E, y: Math.max(0, sol), z: b.z * E, phase: b.phase, eau: sol < 0.02 };
      if (b.noeud === 'noeud-a') balisesActives.a.push(item);
      else if (b.noeud === 'noeud-b') balisesActives.b.push(item);
      else balisesActives.c.push(item);
    }
    decors.baliseA.count = balisesActives.a.length;
    decors.baliseB.count = balisesActives.b.length;
    decors.baliseC.count = balisesActives.c.length;
    decors.poteaux.count = balisesActives.a.length + balisesActives.b.length + balisesActives.c.length;

    // 2. Arbres : essence selon l'altitude, LOD selon la distance à la caméra
    decors.arbres.poser(arbresLibres, E, ySol, camera.position);

    // 3. Quatre modèles de phares côtiers avec système LOD selon la distance à la caméra + faisceaux Fresnel
    decors.phares.poser(d.phares, E, ySol, camera.position);

    // 4. Bateaux : modèle selon le nœud (~25 % de baliseurs), LOD selon la distance, tangage dans animerO3
    const obstacles = obstaclesPort(village);
    const trajets = d.voiliers.map((_, i) => trajetVoilier(etat, d.voiliers, i, obstacles));
    decors.bateaux.poser(d.voiliers, E, camera.position, trajets);

    // 4 bis. Herbe et fleurs (terre chaude = prairies fleuries), nuages, mouettes au-dessus des phares et bateaux
    const vegetation = calculerVegetation(etat);
    const avecValeurs = messages.filter((m) => m?.values);
    const filtreVegBase = filtreVegetation(village, campagne);
    const filtreVeg = (nature.rivieres.length || nature.lacs.length)
      ? (x, z) => filtreVegBase(x, z) || distanceRiviere(x, z, nature.rivieres, nature.lacs) < 0.24
      : filtreVegBase;
    decors.ambiance.poser({
      ...vegetation,
      eviter: d.phares,
      filtre: filtreVeg,
      jardins: campagne?.jardins ?? [],
      filtreJardins: (x, z) => surChemin(x, z) || surBati(x, z, -0.08) || surUneRue(campagne, x, z, 0.07),
      reperes: [...d.phares, ...d.voiliers, ...(village?.ports.slice(0, 1).map((p) => ({ x: p.x + p.dx * 0.8, z: p.z + p.dz * 0.8 })) ?? [])],
      tristesse: avecValeurs.length ? avecValeurs.filter((m) => m.values.emotion === 'tristesse').length / avecValeurs.length : 0,
      nbMessages: messages.length,
    }, E, ySol);

    // 5. Rochers des côtes et des crêtes (aucun sur le volcan ni dans un lac), enfoncés et inclinés selon le sol
    decors.rochers.poser(rochersLibres, E, ySol);

    // 6. Village : maisons, chapelle, mairie, moulin (posés sur le maillage réel ySol pour zéro porte dans le vide)
    const v = village ?? { maisons: [], chapelle: null, mairie: null, moulin: null, ports: [], barques: [], chemins: [], places: [], ponts: [] };
    decors.maisons.poser(v, E, ySol, camera.position);
    decors.port.poser(v, E, ySol);
    decors.ponts.poser(v, E, ySol);

    // 7. Rues d'abord pour connaître la hauteur exacte de la chaussée et de la place (D-075 : zéro pied dans le sol)
    const cp = campagne ?? calculerCampagne(etat, null, messages);
    decors.rues.poser(cp.rues, E, ySol, {
      meta: cp.ruesMeta,
      jonctions: cp.jonctions,
      places: v.places,
      lanternes: cp.vie?.lanternes,
      bancs: cp.vie?.bancs,
      ville: v.lieux?.[0]?.rang === 'ville',
    });
    const ySurface = (lx, lz) => {
      const ys = ySol(lx, lz);
      const yr = decors.rues.hauteur(lx, lz);
      return yr !== null ? Math.max(ys, yr) : ys;
    };
    decors.cultures.poser(cp, E, ySurface, (x, z) => surChemin(x, z, 0.03) || surBati(x, z, 0.04) || surUneRue(cp, x, z, 0.07));
    decors.faune.poser(cp, E, ySurface, { yPonton: Y_PONTON, amplitude: () => uniformes.uAmplitude.value });
    decors.nature.poser(nature, E, ySol);
    marquer([decors.nature.groupe], 'Forêts vivantes et rivières');
    etiquettes.poser(v.lieux ?? [], E, ySol);
    navigation.mettreAJourMonde({ lieux: v.lieux ?? [], volcan: volcanActif });
    etatSon = {
      lacs: nature.lacs,
      rivieres: nature.rivieres,
      arbres: arbresLibres,
      ports: v.ports ?? [],
      nbMessages: messages.length,
      nuit: etatSon.nuit,
    };

    animerO3(mouvementReduit ? 0.35 : uniformes.uTemps.value);
  }

  /** Anime la fumée du volcan, la lévitation lente des balises et le tangage des voiliers sur les vagues. */
  function animerO3(temps) {
    if (volcanActif && decors.fumee.count > 0) {
      for (let i = 0; i < NB_FUMEE; i++) {
        const phase = ((temps * 0.16 + i / NB_FUMEE) % 1 + 1) % 1;
        const altitude = phase * 6.4;
        // le panache se couche dans le vent commun (vent.js), comme la fumée des cheminées
        const deriveX = VENT.x * phase * 3.0 + Math.sin(phase * 5.0 + i * 1.7) * 0.42;
        const deriveZ = VENT.z * phase * 3.0 + Math.cos(phase * 4.2 + i * 2.3) * 0.36;
        dummy.position.set(volcanActif.x + deriveX, volcanActif.y + altitude, volcanActif.z + deriveZ);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1.6 + phase * 4.2); // diamètre : le panache s'élargit en montant
        dummy.updateMatrix();
        decors.fumee.setMatrixAt(i, dummy.matrix);
        decors.fumee.userData.opacites.setX(i, 0.78 * smoothstep(0, 0.08, phase) * (1 - phase) ** 1.3);
      }
      decors.fumee.instanceMatrix.needsUpdate = true;
      decors.fumee.userData.opacites.needsUpdate = true;
    }

    // balises : à terre, immobiles ; dans l'eau, le poteau lesté suit la houle et penche un peu
    let iPoteau = 0;
    const animerGroupeBalises = (mesh, liste) => {
      if (!liste.length) return;
      for (let i = 0; i < liste.length; i++) {
        const b = liste[i];
        let y = b.y;
        let rx = 0;
        let rz = 0;
        if (b.eau) {
          y = hauteurMer(b.x, b.z, temps, uniformes.uAmplitude.value) - 0.15;
          rx = Math.sin(temps * 0.9 + b.phase) * 0.07;
          rz = Math.cos(temps * 0.75 + b.phase * 1.3) * 0.07;
        }
        dummy.position.set(b.x, y, b.z);
        dummy.rotation.set(rx, b.phase, rz);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        decors.poteaux.setMatrixAt(iPoteau++, dummy.matrix);
        // voyant au sommet du poteau (1,25 u), dans le même repère penché
        dummy.translateY(HAUT_POTEAU_BALISE + 0.17);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    animerGroupeBalises(decors.baliseA, balisesActives.a);
    animerGroupeBalises(decors.baliseB, balisesActives.b);
    animerGroupeBalises(decors.baliseC, balisesActives.c);
    if (iPoteau) decors.poteaux.instanceMatrix.needsUpdate = true;

    decors.phares.animerFaisceaux(temps);

    decors.bateaux.animer(temps, uniformes.uAmplitude.value);
    decors.ambiance.animer(temps);
    decors.maisons.animer(temps);
    decors.port.animer(temps, uniformes.uAmplitude.value);
    decors.cultures.animer(temps);
    decors.faune.animer(temps);
    decors.nature.animer(temps);
    if (son.estActif()) {
      const E = echelleCourante;
      const clx = camera.position.x / E;
      const clz = camera.position.z / E;
      const dRiv = (etatSon.rivieres.length || etatSon.lacs.length)
        ? distanceRiviere(clx, clz, etatSon.rivieres, etatSon.lacs) * E
        : Infinity;
      const dVolc = volcanActif ? Math.hypot(camera.position.x - volcanActif.x, camera.position.z - volcanActif.z) : Infinity;
      let dPort = Infinity;
      for (const p of etatSon.ports) {
        const d = Math.hypot(camera.position.x - p.x * E, camera.position.z - p.z * E);
        if (d < dPort) dPort = d;
      }
      let proches = 0;
      for (const a of etatSon.arbres) {
        if (Math.hypot(a.x - clx, a.z - clz) < 3.2) proches++;
      }
      son.mettreAJour({
        altitude: camera.position.y,
        amplitude: uniformes.uAmplitude.value,
        nuit: etatSon.nuit,
        distVolcan: dVolc,
        distRiviere: dRiv,
        densiteForet: Math.min(1, proches / 18),
        distPort: dPort,
        nbMessages: etatSon.nbMessages,
      }, temps);
    }
  }

  function poser(t) {
    const pos = sol.geometry.attributes.position;
    const col = sol.geometry.attributes.color;
    const emi = sol.geometry.attributes.aEmissive;
    const k = smoothstep(0, 1, t);
    const posA = pos.array;
    const colA = col.array;
    const emiA = emi.array;
    const ech = depuisEchelle + (versEchelle - depuisEchelle) * k;
    echelleCourante = ech;
    const P = pointsSol;
    for (let i = 0; i < nbPts; i++) {
      const j = 3 * i;
      posA[j] = P.lx[i] * ech;
      posA[j + 1] = depuisY[i] + (versY[i] - depuisY[i]) * k;
      posA[j + 2] = P.lz[i] * ech;
    }
    uniformes.uTailleMonde.value = TAILLE * ech;
    for (let j = 0; j < colA.length; j++) {
      colA[j] = depuisC[j] + (versC[j] - depuisC[j]) * k;
      emiA[j] = depuisE[j] + (versE[j] - depuisE[j]) * k;
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    emi.needsUpdate = true;
    // flatShading : l'éclairage prend la normale des facettes, pas celle des sommets (et normalBias = 0),
    // donc les normales ne sont recalculées qu'à la fin de la transition, pas à chaque image.
    if (t >= 1) sol.geometry.computeVertexNormals();
    sol.geometry.computeBoundingSphere();
    demanderOmbre();
  }

  function afficher(etat, { transition = false, messages = [] } = {}) {
    const resCible = resolutionTerrain(messages.length);
    const E = echelleMonde(messages.length);
    const echH = echelleHauteurPour(E);
    const tailleMonde = TAILLE * E;
    const kMonde = E / ECHELLE_MONDE_MIN;
    const changee = assurerResolution(resCible, transition && !mouvementReduit);
    depuisEchelle = dejaRendu ? echelleCourante : E;
    versEchelle = E;

    // Adapte la boîte d'ombre et la brume à la taille réelle de l'archipel (portée caméra gérée par camera.js)
    const rayonOmbre = Math.ceil(tailleMonde * 0.64);
    if (soleil.shadow.camera.right !== rayonOmbre) {
      Object.assign(soleil.shadow.camera, { left: -rayonOmbre, right: rayonOmbre, top: rayonOmbre, bottom: -rayonOmbre });
      soleil.shadow.camera.updateProjectionMatrix();
    }
    scene.fog.density = BROUILLARD_DEFAUT * Math.pow(1 / kMonde, 0.45);

    const pos = sol.geometry.attributes.position;
    const col = sol.geometry.attributes.color;
    const emi = sol.geometry.attributes.aEmissive;
    const foyer = etat.foyerVolcan ?? null;

    // Calcule les décors O3 en amont pour terrasser doucement le sol sous les lieux habités, phares, rues et rivières
    const decorsCalcules = calculerDecors(etat, messages);
    const village = calculerVillage(etat, messages, decorsCalcules);
    const campagne = calculerCampagne(etat, village, messages, decorsCalcules);
    const libres = filtrerDecors(decorsCalcules, village, campagne, etat);
    const natureCalculee = calculerNature(etat, village, campagne, { ...decorsCalcules, arbres: libres.arbres, rochers: libres.rochers, balises: libres.balises }, messages);
    village.cheminsPeints = campagne.cheminsHorsRues; // les liens de maison à maison sont devenus des rues (D-070)
    const yBrut = (x, z) => {
      const s = echantillonnerLogique(etat, x, z);
      const pe = s.h > -0.45 ? penteLogique(etat, x, z) : 0;
      const pl = s.h > -0.6 && s.h < 1.15 ? facteurPlage(x, z, pe) : 0;
      return hauteurLowPoly(x, z, s, foyer, pl, undefined, echH);
    };
    // 1. Nappes des lieux habités (D-069 / D-072) : calculées AVANT toute terrasse locale (y compris phares),
    // en incluant tout phare proche d'un lieu pour ne jamais dresser un piton vertical au milieu de la ville.
    const groupes = new Map();
    for (const m of village.maisons) {
      if (!groupes.has(m.hameau)) groupes.set(m.hameau, []);
      groupes.get(m.hameau).push(m);
    }
    const nappes = [];
    for (const [j, ms] of groupes) {
      const pts = [...ms, ...(j < 0 ? [village.chapelle, village.mairie, village.moulin, ...village.places].filter(Boolean) : [])];
      for (const ph of decorsCalcules.phares) {
        if (pts.some((q) => Math.hypot(q.x - ph.x, q.z - ph.z) < 2.2)) pts.push(ph);
      }
      const hs = pts.map((p) => yBrut(p.x, p.z)).sort((a, b) => a - b);
      const W = pts.map((p) => [p.x * E, p.z * E]);
      const r0 = 2.0 * kMonde;
      const r1 = 5.8 * kMonde;
      nappes.push({
        base: Math.max(0.14, hs[Math.floor(hs.length * 0.25)]), k: 0.26, pts: W, r0, r1,
        x0: Math.min(...W.map((p) => p[0])) - r1, x1: Math.max(...W.map((p) => p[0])) + r1,
        z0: Math.min(...W.map((p) => p[1])) - r1, z1: Math.max(...W.map((p) => p[1])) + r1,
      });
    }
    const yNappe = (x, z) => appliquerNappes(x * E, z * E, yBrut(x, z), nappes);

    // 2. Terrasses locales : phares (à la hauteur de la nappe s'ils sont proches d'un lieu), bâtiments, places, rues
    const locales = decorsCalcules.phares.map((p) => ({
      wx: p.x * E, wz: p.z * E,
      y: Math.max(0.32, yNappe(p.x, p.z)), r0: 1.25, r1: 4.8 * Math.sqrt(kMonde), poids: 1,
    }));
    const terrasse = (x, z, r0, r1, rot = null, avanceMonde = 0, poids = 1) => {
      const y = Math.max(0.14, yNappe(x, z));
      const t = { wx: x * E, wz: z * E, y, r0, r1, sec: true, poids };
      if (rot !== null && avanceMonde > 0) {
        t.bx = x * E + Math.sin(rot) * avanceMonde;
        t.bz = z * E + Math.cos(rot) * avanceMonde;
      }
      locales.push(t);
    };
    const darses = darsesDu(village, E);
    for (const m of village.maisons) terrasse(m.x, m.z, m.modele === 2 ? 1.15 : 0.88, m.modele === 2 ? 2.55 : 2.25, m.rot, 0.48, 1);
    if (village.chapelle) terrasse(village.chapelle.x, village.chapelle.z, 1.28, 2.75, village.chapelle.rot, 0.68, 1);
    if (village.mairie) terrasse(village.mairie.x, village.mairie.z, 1.2, 2.65, village.mairie.rot, 0.62, 1);
    if (village.moulin) terrasse(village.moulin.x, village.moulin.z, 0.85, 2.25, village.moulin.rot, 0.42, 1);
    for (const p of village.places) terrasse(p.x, p.z, p.r * E * 1.24, p.r * E * 2.75, null, 0, 4);

    // Assises de rues : nivellent doucement le dévers latéral sous chaque chaussée (poids 0,24 → les perrons priment)
    for (const r of campagne.rues) {
      const echant = [];
      for (let k = 1; k < r.length; k++) {
        const [ax, az] = r[k - 1];
        const [bx, bz] = r[k];
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.18));
        for (let i = k === 1 ? 0 : 1; i <= n; i++) echant.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
      }
      if (echant.length < 2) continue;
      const ys = echant.map(([x, z]) => Math.max(0.14, yNappe(x, z)));
      for (let passe = 0; passe < 2; passe++) {
        const prev = ys.slice();
        for (let i = 1; i < ys.length - 1; i++) ys[i] = 0.25 * prev[i - 1] + 0.5 * prev[i] + 0.25 * prev[i + 1];
      }
      for (let i = 1; i < echant.length; i++) {
        const [ax, az] = echant[i - 1];
        const [bx, bz] = echant[i];
        locales.push({
          wx: ax * E, wz: az * E,
          bx: bx * E, bz: bz * E,
          y: (ys[i - 1] + ys[i]) * 0.5, r0: 0.36, r1: 1.55, sec: true, poids: 0.24,
        });
      }
    }
    const terrasses = preparerTerrasses(nappes, locales, tailleMonde);
    const yTerrasse = (lx, lz) => appliquerTerrasses(lx * E, lz * E, yBrut(lx, lz), terrasses);
    preparerNiveauxLacs(natureCalculee.lacs, yTerrasse);
    preparerNiveauxRivieres(
      natureCalculee.rivieres,
      (lx, lz) => appliquerLacs(lx, lz, yTerrasse(lx, lz), natureCalculee.lacs).y,
      natureCalculee.lacs,
    );

    // Boîtes englobantes rapides pour les champs, chemins peints et darses (clé de la rapidité en 512 × 512)
    let chX0 = Infinity; let chX1 = -Infinity; let chZ0 = Infinity; let chZ1 = -Infinity;
    for (const ch of campagne.champs) {
      if (ch.x - 0.8 < chX0) chX0 = ch.x - 0.8;
      if (ch.x + 0.8 > chX1) chX1 = ch.x + 0.8;
      if (ch.z - 0.8 < chZ0) chZ0 = ch.z - 0.8;
      if (ch.z + 0.8 > chZ1) chZ1 = ch.z + 0.8;
    }
    let vilX0 = Infinity; let vilX1 = -Infinity; let vilZ0 = Infinity; let vilZ1 = -Infinity;
    for (const s of village.cheminsPeints ?? []) {
      const l = s.largeur;
      vilX0 = Math.min(vilX0, s.a[0] - l, s.b[0] - l);
      vilX1 = Math.max(vilX1, s.a[0] + l, s.b[0] + l);
      vilZ0 = Math.min(vilZ0, s.a[1] - l, s.b[1] - l);
      vilZ1 = Math.max(vilZ1, s.a[1] + l, s.b[1] + l);
    }
    for (const p of village.places) {
      const r = p.r * 1.1;
      vilX0 = Math.min(vilX0, p.x - r); vilX1 = Math.max(vilX1, p.x + r);
      vilZ0 = Math.min(vilZ0, p.z - r); vilZ1 = Math.max(vilZ1, p.z + r);
    }
    let darX0 = Infinity; let darX1 = -Infinity; let darZ0 = Infinity; let darZ1 = -Infinity;
    for (const d of darses) {
      darX0 = Math.min(darX0, d.ax - d.r1, d.bx - d.r1);
      darX1 = Math.max(darX1, d.ax + d.r1, d.bx + d.r1);
      darZ0 = Math.min(darZ0, d.az - d.r1, d.bz - d.r1);
      darZ1 = Math.max(darZ1, d.az + d.r1, d.bz + d.r1);
    }
    let rivX0 = Infinity; let rivX1 = -Infinity; let rivZ0 = Infinity; let rivZ1 = -Infinity;
    for (const r of natureCalculee.rivieres) {
      for (const [rx, rz] of r.points) {
        rivX0 = Math.min(rivX0, rx - 0.65); rivX1 = Math.max(rivX1, rx + 0.65);
        rivZ0 = Math.min(rivZ0, rz - 0.65); rivZ1 = Math.max(rivZ1, rz + 0.65);
      }
    }
    let lacX0 = Infinity; let lacX1 = -Infinity; let lacZ0 = Infinity; let lacZ1 = -Infinity;
    for (const l of natureCalculee.lacs) {
      const m = l.r * 2.55;
      lacX0 = Math.min(lacX0, l.x - m); lacX1 = Math.max(lacX1, l.x + m);
      lacZ0 = Math.min(lacZ0, l.z - m); lacZ1 = Math.max(lacZ1, l.z + m);
    }

    const terreChemin = new THREE.Color('#A88D66');
    const paves = new THREE.Color('#C4BEB2');
    const pelousePlace = new THREE.Color('#4f8f4b');
    const litRiviere = new THREE.Color('#484b44');
    const bergeHumide = new THREE.Color('#436b47');
    const fondLac = new THREE.Color('#274348');
    const riveLac = new THREE.Color('#a89e82');

    const posA = pos.array;
    if (!changee) {
      for (let i = 0; i < nbPts; i++) depuisY[i] = posA[3 * i + 1];
      depuisC.set(col.array);
      depuisE.set(emi.array);
    }
    const P = pointsSol;
    const aChamps = campagne.champs.length > 0;
    const aMarqueVil = (village.cheminsPeints?.length ?? 0) > 0 || village.places.length > 0;
    const aDarses = darses.length > 0;
    const aRivieres = natureCalculee.rivieres.length > 0;
    const aLacs = natureCalculee.lacs.length > 0;

    for (let i = 0; i < nbPts; i++) {
      const j = 3 * i;
      const lx = P.lx[i];
      const lz = P.lz[i];
      const wx = lx * E;
      const wz = lz * E;
      const s = echantillonnerLogique(etat, lx, lz);
      const pente = s.h > -0.45 ? penteLogique(etat, lx, lz) : 0;
      const plage = s.h > -0.6 && s.h < 1.15 ? facteurPlage(lx, lz, pente, P.expo[i]) : 0;
      const yBase = hauteurLowPoly(lx, lz, s, foyer, plage, P.facettes[i], echH);
      const yT = appliquerTerrasses(wx, wz, yBase, terrasses);
      const lacInfo = (aLacs && lx >= lacX0 && lx <= lacX1 && lz >= lacZ0 && lz <= lacZ1)
        ? appliquerLacs(lx, lz, yT, natureCalculee.lacs)
        : { y: yT, fond: 0, plage: 0, berge: 0, bassin: 0 };
      const rivInfo = (aRivieres && lx >= rivX0 && lx <= rivX1 && lz >= rivZ0 && lz <= rivZ1)
        ? appliquerRivieres(lx, lz, lacInfo.y, natureCalculee.rivieres, lacInfo.bassin)
        : { y: lacInfo.y, lit: 0, berge: 0 };
      const yR = rivInfo.y;
      const yFinal = (aDarses && yR < 0 && wx >= darX0 && wx <= darX1 && wz >= darZ0 && wz <= darZ1)
        ? creuserDarses(wx, wz, yR, darses)
        : yR;
      versY[i] = yFinal;
      const { rgb, er, eg, eb } = couleurEtLave(s.h, s.warm, s.volc, s.river, pente, plage);
      if (lacInfo.fond > 0) rgb.lerp(fondLac, lacInfo.fond * 0.85);
      if (lacInfo.plage > 0) rgb.lerp(riveLac, lacInfo.plage * 0.72);
      if (lacInfo.berge > 0) rgb.lerp(bergeHumide, lacInfo.berge * 0.55);
      if (rivInfo.lit > 0) rgb.lerp(litRiviere, rivInfo.lit * 0.78);
      else if (rivInfo.berge > 0) rgb.lerp(bergeHumide, rivInfo.berge * 0.62);
      if (aChamps && s.h > 0.1 && lx >= chX0 && lx <= chX1 && lz >= chZ0 && lz <= chZ1) {
        const ch = marqueChamps(campagne, lx, lz);
        if (ch) rgb.lerp(ch.col, ch.part);
      }
      // Abords soignés de la place (pas de sable/terre boueuse qui mord sur la place du marché)
      let dansZonePlace = false;
      for (const pl of village.places) {
        const dp = Math.hypot(lx - pl.x, lz - pl.z);
        if (dp < pl.r * 1.35) dansZonePlace = true;
        if (dp < pl.r * 1.85 && yFinal > 0.22) {
          if (plage > 0.05) {
            const kVer = (1 - smoothstep(pl.r * 1.12, pl.r * 1.85, dp)) * Math.min(1, plage * 1.2);
            rgb.lerp(pelousePlace, kVer * 0.78);
          }
          if (dp < pl.r * 1.24) {
            rgb.lerp(paves, (1 - smoothstep(pl.r * 0.96, pl.r * 1.24, dp)) * 0.7);
          }
        }
      }
      if (aMarqueVil && s.h > -0.05 && lx >= vilX0 && lx <= vilX1 && lz >= vilZ0 && lz <= vilZ1) {
        const mv = marqueVillage(village, lx, lz);
        if (!dansZonePlace && mv.chemin > 0 && !surUneRue(campagne, lx, lz, 0.15)) rgb.lerp(terreChemin, mv.chemin * 0.52);
        if (mv.place > 0) rgb.lerp(paves, mv.place * 0.65);
      }
      versC[j] = rgb.r;
      versC[j + 1] = rgb.g;
      versC[j + 2] = rgb.b;
      versE[j] = er;
      versE[j + 1] = eg;
      versE[j + 2] = eb;

      // Carte de profondeur de l'océan : remplie au fil du maillage (même finesse jusqu'en 512 × 512)
      const p4 = i * 4;
      donneesProf[p4] = Math.round(clamp((yFinal + 3.2) / 5.0, 0, 1) * 255);
      donneesProf[p4 + 1] = Math.round(clamp(s.volc, 0, 1) * 255);
      donneesProf[p4 + 2] = Math.round(clamp(plage, 0, 1) * 255);
      donneesProf[p4 + 3] = 255;
    }
    carteProfondeur.needsUpdate = true;

    if (transition && !mouvementReduit && (!changee || dejaRendu)) {
      transitionDebut = horloge.getElapsed();
    } else {
      transitionDebut = null;
      poser(1);
    }
    dejaRendu = true;

    hauteurSol = hauteurMaillage(versY.slice(), E);
    placerDecorsO3(etat, decorsCalcules, terrasses, messages, village, darses, campagne, E, echH, libres, natureCalculee);
    demanderOmbre();
  }

  // ---------- Taille de l'écran ----------
  function redimensionner() {
    const l = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!l || !h) return;
    renderer.setSize(l, h, false);
    composer?.setPixelRatio(renderer.getPixelRatio());
    composer?.setSize(l, h);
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
  let tempsPrec = 0;
  renderer.setAnimationLoop((temps) => {
    horloge.update(temps);
    const maintenant = horloge.getElapsed();
    const dt = Math.max(0.001, Math.min(0.08, maintenant - tempsPrec || 1 / 60));
    tempsPrec = maintenant;
    if (!mouvementReduit) {
      uniformes.uTemps.value = maintenant;
      animerO3(maintenant);
    }
    if (transitionDebut !== null) {
      const t = (maintenant - transitionDebut) / DUREE_TRANSITION;
      poser(Math.min(1, t));
      if (t >= 1) transitionDebut = null;
    }
    navigation.mettreAJour(dt);
    etiquettes.mettreAJour(camera, controles.target);
    if (decors.phares.mettreAJourLOD(camera.position)) demanderOmbre();
    if (decors.arbres.mettreAJourLOD(camera.position)) demanderOmbre();
    if (decors.bateaux.mettreAJourLOD(camera.position)) demanderOmbre();
    if (decors.maisons.mettreAJourLOD(camera.position)) demanderOmbre();
    if (!mouvementReduit && decors.bateaux.ombresMobiles() > 0 && maintenant - derniereOmbreBateaux >= PERIODE_OMBRE_BATEAUX) {
      derniereOmbreBateaux = maintenant;
      demanderOmbre();
    }
    if (soleil.shadow.needsUpdate && renderer.shadowMap.enabled) perf.ombresImage++;
    ciel.position.copy(camera.position);
    const t0 = performance.now();
    renderer.info.reset();
    if (bloomActif && composer) composer.render();
    else renderer.render(scene, camera);
    // compteur de /admin : ce que le GPU a vraiment dessiné pour cette image (passe d'ombre + bloom compris)
    perf.triangles = renderer.info.render.triangles;
    perf.appels = renderer.info.render.calls;
    perf.msImage = perf.msImage * 0.9 + (performance.now() - t0) * 0.1;
    perf.images++;
    const ecoule = performance.now() - perf.depuis;
    if (ecoule >= 1000) {
      perf.fps = (perf.images * 1000) / ecoule;
      perf.ombresParSeconde = (perf.ombresImage * 1000) / ecoule;
      perf.images = 0;
      perf.ombresImage = 0;
      perf.depuis = performance.now();
    }
  });

  /**
   * Bilan du rendu pour /admin : ce que le GPU dessine par image (renderer.info, ombres comprises)
   * et, par poste de la scène, les triangles des objets visibles (instances comprises).
   */
  function statsRendu() {
    const postes = new Map();
    scene.traverseVisible((o) => {
      if (!o.isMesh || !o.geometry) return;
      const instances = o.isInstancedMesh ? o.count : 1;
      if (!instances) return;
      const g = o.geometry;
      const sommets = g.index ? g.index.count : g.attributes.position.count;
      const tri = Math.round((Math.min(sommets, g.drawRange.count) / 3) * instances);
      let nom = o.userData.poste ?? 'Autre';
      if (o.userData.niveau !== undefined) nom += ` LOD${o.userData.niveau}`;
      if (o.userData.detail) nom += ` (${o.userData.detail})`;
      const p = postes.get(nom) ?? { nom, triangles: 0, objets: 0, appels: 0, ombre: 0 };
      p.triangles += tri;
      p.objets += instances;
      p.appels += 1;
      if (o.castShadow && renderer.shadowMap.enabled) p.ombre += tri;
      postes.set(nom, p);
    });
    const liste = [...postes.values()].sort((a, b) => b.triangles - a.triangles);
    const taille = renderer.getDrawingBufferSize(new THREE.Vector2());
    return {
      image: { triangles: perf.triangles, appels: perf.appels },
      fps: perf.fps,
      ombresParSeconde: perf.ombresParSeconde,
      msImage: perf.msImage,
      scene: {
        triangles: liste.reduce((s, p) => s + p.triangles, 0),
        ombre: liste.reduce((s, p) => s + p.ombre, 0),
        appels: liste.reduce((s, p) => s + p.appels, 0),
      },
      postes: liste,
      memoire: { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programmes: renderer.info.programs?.length ?? 0 },
      ecran: { largeur: taille.x, hauteur: taille.y, ratio: renderer.getPixelRatio() },
      terrain: { segments: segCourant, profondeur: segCourant + 1, tailleMonde: Math.round(TAILLE * echelleCourante), echelle: +echelleCourante.toFixed(2) },
      ombres: renderer.shadowMap.enabled,
    };
  }

  return {
    afficher,
    statsLOD: () => decors.phares.statsLOD(),
    statsLODBateaux: () => decors.bateaux.statsLOD(),
    statsLODArbres: () => decors.arbres.statsLOD(),
    statsAmbiance: () => decors.ambiance.stats(),
    statsVillage: () => ({ ...decors.maisons.statsLOD(), ...decors.port.stats(), ...decors.ponts.stats() }),
    statsCampagne: () => ({ ...decors.cultures.stats(), ...decors.faune.stats(), ...decors.rues.stats(), lieux: etiquettes.noms() }),
    statsNature: () => decors.nature.stats(),
    statsRendu,
    /**
     * Banc d'essai pour /admin : dessine `n` images d'affilée puis attend la fin du travail de la
     * carte graphique (lecture d'un pixel : gl.finish ne bloque pas avec ANGLE), sans dépendre du
     * rythme du navigateur. Renvoie des ms par image.
     * `ombreChaqueImage` force le recalcul de la carte d'ombre à chaque image (comparaison).
     */
    mesurerRendu(n = 60, { ombreChaqueImage = false, largeur = 0, hauteur = 0 } = {}) {
      const gl = renderer.getContext();
      const pixel = new Uint8Array(4);
      const attendreGPU = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      const avant = renderer.getSize(new THREE.Vector2());
      const ratioAvant = renderer.getPixelRatio();
      const aspectAvant = camera.aspect;
      if (largeur && hauteur) {
        // taille d'écran fixe (pixels physiques) pour comparer d'une machine ou d'un réglage à l'autre
        renderer.setPixelRatio(1);
        renderer.setSize(largeur, hauteur, false);
        camera.aspect = largeur / hauteur;
        camera.updateProjectionMatrix();
      }
      renderer.render(scene, camera);
      attendreGPU();
      const t0 = performance.now();
      for (let i = 0; i < n; i++) {
        if (ombreChaqueImage) soleil.shadow.needsUpdate = true;
        renderer.render(scene, camera);
      }
      attendreGPU();
      const ms = (performance.now() - t0) / n;
      if (largeur && hauteur) {
        renderer.setPixelRatio(ratioAvant);
        renderer.setSize(avant.x, avant.y, false);
        camera.aspect = aspectAvant;
        camera.updateProjectionMatrix();
      }
      return ms;
    },
    /** Coupe ou remet les ombres (essai d'optimisation depuis /admin). */
    reglerOmbres(actives) {
      renderer.shadowMap.enabled = Boolean(actives);
      demanderOmbre();
      scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    },
    /** Coupe ou remet le post-processing Bloom léger (O7a, depuis /admin). */
    reglerBloom(actif) {
      bloomActif = Boolean(actif) && Boolean(composer);
    },
    /** Résolution de rendu : 1 = pixels CSS, 2 = écran Retina. */
    reglerRatio(ratio) {
      const r = Math.min(Number(ratio) || 1, 2);
      renderer.setPixelRatio(r);
      composer?.setPixelRatio(r);
    },
    reglerVagues(amplitude) {
      uniformes.uAmplitude.value = amplitude;
    },
    /** Lumière du ciel selon `chaleur` entre 0 (nuit) et 1 (plein soleil) ; 0,5 = l'aube par défaut. */
    reglerCiel(chaleur) {
      const c = Math.min(1, Math.max(0, Number(chaleur) || 0)) * 2;
      const a = AMBIANCES[c < 1 ? 0 : 1];
      const b = AMBIANCES[c < 1 ? 1 : 2];
      const t = c < 1 ? c : c - 1;
      const mel = (x, y) => new THREE.Color(x).lerp(new THREE.Color(y), t);
      const num = (x, y) => x + (y - x) * t;
      ciel.material.color.copy(mel(a.teinteCiel, b.teinteCiel));
      scene.fog.color.copy(mel(a.brouillard, b.brouillard));
      hemi.color.copy(mel(a.hemiCiel, b.hemiCiel));
      hemi.groundColor.copy(mel(a.hemiSol, b.hemiSol));
      hemi.intensity = num(a.hemi, b.hemi);
      soleil.color.copy(mel(a.soleil, b.soleil));
      soleil.intensity = num(a.intensite, b.intensite);
      renderer.toneMappingExposure = num(a.exposition, b.exposition);
      // fenêtres du village et feux du port : allumés la nuit, quelques-uns à l'aube
      const nuit = 1 - smoothstep(0.18, 0.62, Math.min(1, Math.max(0, Number(chaleur) || 0)));
      decors.maisons.reglerNuit(nuit);
      decors.port.reglerNuit(nuit);
      decors.ponts.reglerNuit(nuit);
      decors.rues.reglerNuit(nuit);
      decors.faune.reglerNuit(nuit);
      decors.nature.reglerNuit(nuit);
      decors.fumee.userData.lumiere.value = 1 - 0.55 * nuit;
      etatSon.nuit = nuit;
      if (bloomPass) bloomPass.strength = 0.2 + 0.24 * nuit;
    },
    arreter() {
      renderer.setAnimationLoop(null);
      son.detruire();
      navigation.detruire();
      etiquettes.detruire();
      observateur.disconnect();
      controles.dispose();
      composer?.dispose();
      texCiel.dispose();
      sol.geometry.dispose();
      sol.material.dispose();
      cachePointsSol.clear();
      carteProfondeur.dispose();
      renderer.dispose();
    },
    scene,
    camera,
    controles, // pour les captures et le débogage (window.oeuvre.scene.controles)
    navigation, // pilotage fluide (vol, lieux, réinitialisation, orbite douce)
    son, // paysage sonore procédural (muet par défaut, activable au clic ou touche M)
  };
}
