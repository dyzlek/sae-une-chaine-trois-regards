// O1 / O2 · Scène Three.js low-poly de l'œuvre (bible §6, §6.4 ; aube chaude de l'esquisse 1 & relief esquisse 3).
//
// - Terrain low-poly haute finesse (`192 × 192` perturbé par Mulberry32, `flatShading: true`) :
//   arête vive du cratère volcanique inversé, basalte anthracite `#2C2C34` et fond de cratère `#FF4500`,
//   disque de lave émissif interne, plages dorées plates, collines vertes, falaises grises et neiges d'altitude.
// - Transition douce en 1,5 s (T4 / bible §6.3) entre deux états de la chaîne en direct.
// - Belle mer lisse d'aube (zéro polygone visible) à carte de profondeur radiale (récifs turquoise + vagues blanches)
//   fondue dans l'horizon pêche `#EAC9A4` de la bible DA.
// (Les objets 3D instanciés — arbres, balises, phares, voiliers, rochers, fumée — relèvent de O3.)

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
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
import { Y_PONTON } from './port.js';

const ECHELLE_MONDE = 3.4;
const TAILLE_MONDE = TAILLE * ECHELLE_MONDE; // 122,4 unités (grand archipel aéré)
export const ECHELLE_HAUTEUR = 3.0;
export const BROUILLARD_DEFAUT = 0.0013;

/** 192 × 192 segments : cratère net et 8 îles fines tout en restant bien sous la limite CPU/GPU (250×250). */
const SEGMENTS_TERRAIN = 256;
const TAILLE_TEX_PROFONDEUR = 256;
const GRAINE_MAILLAGE = 0x1337;
const RAYON_MER = 1050;
const RAYON_CIEL = 1200;
const NB_FUMEE = 22;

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

function hauteurLowPoly(lx, lz, s, foyer, plage = 0.5, facettesPre = undefined) {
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
  const facettes = facettesPre ?? facettesColline(lx, lz);
  h += horsPlage * 0.16 * facettes;
  return h * ECHELLE_HAUTEUR;
}

// ==================== 3. TERRAIN 256 × 256 PERTURBÉ (`flatShading: true`) ====================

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
  // 11. Rues de terre battue (D-070) : de chaque porte à la place, au port ou à une tête de pont
  const rues = creerRues();
  groupe.add(rues.mesh);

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

  const sol = creerTerrain();
  scene.add(sol);

  const decors = creerDecorsO3();
  scene.add(decors.groupe);
  // noms des lieux, en HTML au-dessus de la scène (D-067)
  const etiquettes = creerEtiquettes(canvas);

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
  const ocean = creerOcean(uniformes);
  scene.add(ocean);

  const fond = new THREE.Mesh(
    new THREE.CircleGeometry(RAYON_MER, 64),
    new THREE.MeshBasicMaterial({ color: COULEURS.abysse }),
  );
  fond.rotation.x = -Math.PI / 2;
  fond.position.y = -3.4;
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
  marquer([decors.rues.mesh], 'Rues');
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

  const nbPts = sol.geometry.attributes.position.count;
  const depuisY = new Float32Array(nbPts);
  const depuisC = new Float32Array(nbPts * 3);
  const depuisE = new Float32Array(nbPts * 3);
  const versY = new Float32Array(nbPts);
  const versC = new Float32Array(nbPts * 3);
  const versE = new Float32Array(nbPts * 3);
  const DUREE_TRANSITION = 1.5;
  let transitionDebut = null;

  // Points du sol et de la carte de profondeur : leur position et les bruits qui n'en dépendent
  // que d'elle sont calculés une seule fois ici, au lieu de l'être à chaque message (même résultat).
  const pointsSol = (() => {
    const a = sol.geometry.attributes.position.array;
    const lx = new Float64Array(nbPts);
    const lz = new Float64Array(nbPts);
    const expo = new Float64Array(nbPts);
    const facettes = new Float64Array(nbPts);
    for (let i = 0; i < nbPts; i++) {
      lx[i] = a[3 * i] / ECHELLE_MONDE;
      lz[i] = a[3 * i + 2] / ECHELLE_MONDE;
      expo[i] = expositionPlage(lx[i], lz[i]);
      facettes[i] = facettesColline(lx[i], lz[i]);
    }
    return { lx, lz, expo, facettes };
  })();
  const pointsProf = (() => {
    const n = TAILLE_TEX_PROFONDEUR * TAILLE_TEX_PROFONDEUR;
    const lx = new Float64Array(n);
    const lz = new Float64Array(n);
    const expo = new Float64Array(n);
    const facettes = new Float64Array(n);
    for (let iz = 0; iz < TAILLE_TEX_PROFONDEUR; iz++) {
      for (let ix = 0; ix < TAILLE_TEX_PROFONDEUR; ix++) {
        const i = iz * TAILLE_TEX_PROFONDEUR + ix;
        lx[i] = (ix / (TAILLE_TEX_PROFONDEUR - 1) - 0.5) * TAILLE;
        lz[i] = (iz / (TAILLE_TEX_PROFONDEUR - 1) - 0.5) * TAILLE;
        expo[i] = expositionPlage(lx[i], lz[i]);
        facettes[i] = facettesColline(lx[i], lz[i]);
      }
    }
    return { lx, lz, expo, facettes };
  })();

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
   * Aplatit doucement le maillage visuel en petite terrasse naturelle sous chaque phare (rayons 1,75 → 4,2)
   * et sous chaque maison, la chapelle, le moulin et la place du village (rayons plus petits).
   * Nappe d'un lieu habité (D-069) : autour de ses bâtiments, le relief au-dessus de la base du lieu est
   * écrasé (× k) et ses bosses adoucies ; la ville ne grimpe plus à flanc de colline, maison par maison.
   */
  function appliquerTerrasses(wx, wz, y, terrasses) {
    if (!terrasses.length || y < -0.35) return y;
    let res = y;
    for (let k = 0; k < terrasses.length; k++) {
      const t = terrasses[k];
      if (t.nappe) {
        if (res < 0.02 || res <= t.base || wx < t.x0 || wx > t.x1 || wz < t.z0 || wz > t.z1) continue;
        let d2 = Infinity;
        for (const p of t.pts) d2 = Math.min(d2, (wx - p[0]) ** 2 + (wz - p[1]) ** 2);
        if (d2 >= t.r1 * t.r1) continue;
        const f = 1 - smoothstep(t.r0, t.r1, Math.sqrt(d2));
        res += (t.base + t.k * (res - t.base) - res) * f;
        continue;
      }
      if (t.sec && y < 0) continue; // une terrasse du village ne comble jamais l'eau (D-066)
      const r1 = t.r1 ?? 4.2;
      const dx = wx - t.wx;
      const dz = wz - t.wz;
      if (dx >= r1 || dx <= -r1 || dz >= r1 || dz <= -r1) continue; // loin : rien à faire
      const dist = Math.hypot(dx, dz);
      if (dist >= r1) continue;
      const f = 1 - smoothstep(t.r0 ?? 1.75, r1, dist);
      res += (t.y - res) * f;
    }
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

  function darsesDu(village) {
    const E = ECHELLE_MONDE;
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
      if (d < p.r * 1.15) place = Math.max(place, smoothstep(p.r * 1.15, p.r * 0.75, d));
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
  function hauteurMaillage(ys) {
    const p = sol.geometry.attributes.position.array;
    const N = SEGMENTS_TERRAIN;
    const W = N + 1;
    const pas = TAILLE_MONDE / N;
    const demi = TAILLE_MONDE / 2;
    return (lx, lz) => {
      const wx = lx * ECHELLE_MONDE;
      const wz = lz * ECHELLE_MONDE;
      const cx = Math.floor((wx + demi) / pas);
      const cz = Math.floor((wz + demi) / pas);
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
            const x1 = p[3 * i]; const z1 = p[3 * i + 2];
            const x2 = p[3 * j]; const z2 = p[3 * j + 2];
            const x3 = p[3 * k]; const z3 = p[3 * k + 2];
            const det = (z2 - z3) * (x1 - x3) + (x3 - x2) * (z1 - z3);
            if (Math.abs(det) < 1e-12) continue;
            const u = ((z2 - z3) * (wx - x3) + (x3 - x2) * (wz - z3)) / det;
            const v = ((z3 - z1) * (wx - x3) + (x1 - x3) * (wz - z3)) / det;
            const w = 1 - u - v;
            if (u >= -1e-6 && v >= -1e-6 && w >= -1e-6) return u * ys[i] + v * ys[j] + w * ys[k];
          }
        }
      }
      return null;
    };
  }
  let hauteurSol = null;

  function placerDecorsO3(etat, d, terrasses, messages = [], village = null, darses = [], campagne = null) {
    const foyer = etat.foyerVolcan ?? null;
    if (foyer && foyer.eruptions >= 1) {
      const progression = clamp(0.84 + foyer.eruptions * 0.04, 0.84, 1);
      const yBord = 3.75 * progression * ECHELLE_HAUTEUR;
      const yLave = Math.max(foyer.hFond + 0.5, 2.55 * progression) * ECHELLE_HAUTEUR;
      const rayonInterne = 0.5 * ECHELLE_MONDE * (0.72 + 0.28 * progression);
      decors.disqueLave.position.set(foyer.x * ECHELLE_MONDE, Math.min(yLave, yBord - 0.65), foyer.z * ECHELLE_MONDE);
      decors.disqueLave.scale.setScalar(rayonInterne);
      decors.disqueLave.visible = true;
      decors.fumee.count = NB_FUMEE;
      volcanActif = { x: foyer.x * ECHELLE_MONDE, y: yBord - 0.25, z: foyer.z * ECHELLE_MONDE };
    } else {
      decors.disqueLave.visible = false;
      decors.fumee.count = 0;
      volcanActif = null;
    }

    const yTerrain = (lx, lz) => {
      const s = echantillonnerLogique(etat, lx, lz);
      const p = s.h > -0.45 ? penteLogique(etat, lx, lz) : 0;
      const pl = s.h > -0.6 && s.h < 1.15 ? facteurPlage(lx, lz, p) : 0;
      const yBrut = hauteurLowPoly(lx, lz, s, foyer, pl);
      return creuserDarses(lx * ECHELLE_MONDE, lz * ECHELLE_MONDE, appliquerTerrasses(lx * ECHELLE_MONDE, lz * ECHELLE_MONDE, yBrut, terrasses), darses);
    };
    // le sol tel qu'il est dessiné (facettes comprises), pour les rues et les pieds des gens et des bêtes
    const ySol = (lx, lz) => hauteurSol?.(lx, lz) ?? yTerrain(lx, lz);

    // 1. Balises de nœuds (séparées par forme : A pyramide Cyan, B cube Ambre, C losange Violet)
    balisesActives = { a: [], b: [], c: [] };
    for (const b of d.balises) {
      const sol = yTerrain(b.x, b.z);
      const item = { x: b.x * ECHELLE_MONDE, y: Math.max(0, sol), z: b.z * ECHELLE_MONDE, phase: b.phase, eau: sol < 0.02 };
      if (b.noeud === 'noeud-a') balisesActives.a.push(item);
      else if (b.noeud === 'noeud-b') balisesActives.b.push(item);
      else balisesActives.c.push(item);
    }
    decors.baliseA.count = balisesActives.a.length;
    decors.baliseB.count = balisesActives.b.length;
    decors.baliseC.count = balisesActives.c.length;
    decors.poteaux.count = balisesActives.a.length + balisesActives.b.length + balisesActives.c.length;

    // Village : on dégage les arbres, rochers, herbes et fleurs sous les maisons, sur la place et les chemins
    const batis = village ? [
      ...village.maisons.map((m) => ({ x: m.x, z: m.z, r: 0.34 * (m.modele === 2 ? 1.35 : 1) })),
      ...(village.chapelle ? [{ x: village.chapelle.x, z: village.chapelle.z, r: 0.5 }] : []),
      ...(village.moulin ? [{ x: village.moulin.x, z: village.moulin.z, r: 0.42 }] : []),
      ...village.places.map((p) => ({ x: p.x, z: p.z, r: p.r + 0.08 })),
    ] : [];
    const surBati = (x, z, marge = 0) => batis.some((b) => Math.hypot(x - b.x, z - b.z) < b.r + marge);
    const surChemin = (x, z, marge = 0) => village?.chemins.some((s) => distanceSegment(x, z, s.a[0], s.a[1], s.b[0], s.b[1]) < s.largeur * 0.8 + marge);
    // arbres et rochers dégagés des maisons, chemins, port, champs et phares (campagne.js, D-068)
    const libres = filtrerDecors(d, village, campagne);
    const arbresLibres = libres.arbres;

    // 2. Arbres : essence selon l'altitude, LOD selon la distance à la caméra
    decors.arbres.poser(arbresLibres, ECHELLE_MONDE, yTerrain, camera.position);

    // 3. Quatre modèles de phares côtiers avec système LOD selon la distance à la caméra + faisceaux Fresnel
    decors.phares.poser(d.phares, ECHELLE_MONDE, yTerrain, camera.position);

    // 4. Bateaux : modèle selon le nœud (~25 % de baliseurs), LOD selon la distance, tangage dans animerO3
    // (chacun suit une boucle douce en eau libre, sinon il reste à l'ancre ; navigation.js)
    // (ils contournent la digue et le ponton des ports)
    const obstacles = obstaclesPort(village);
    const trajets = d.voiliers.map((_, i) => trajetVoilier(etat, d.voiliers, i, obstacles));
    decors.bateaux.poser(d.voiliers, ECHELLE_MONDE, camera.position, trajets);

    // 4 bis. Herbe et fleurs (terre chaude = prairies fleuries), nuages, mouettes au-dessus des phares et bateaux
    const vegetation = calculerVegetation(etat);
    const avecValeurs = messages.filter((m) => m?.values);
    decors.ambiance.poser({
      ...vegetation,
      eviter: d.phares,
      filtre: filtreVegetation(village, campagne),
      jardins: campagne?.jardins ?? [],
      filtreJardins: (x, z) => surChemin(x, z) || surBati(x, z, -0.08),
      reperes: [...d.phares, ...d.voiliers, ...(village?.ports.slice(0, 1).map((p) => ({ x: p.x + p.dx * 0.8, z: p.z + p.dz * 0.8 })) ?? [])],
      tristesse: avecValeurs.length ? avecValeurs.filter((m) => m.values.emotion === 'tristesse').length / avecValeurs.length : 0,
      nbMessages: messages.length,
    }, ECHELLE_MONDE, yTerrain);

    // 5. Rochers des côtes et des crêtes (aucun sur le volcan), enfoncés et inclinés selon le sol
    decors.rochers.poser(libres.rochers, ECHELLE_MONDE, yTerrain);

    // 6. Village : maisons, chapelle, moulin (terrasses déjà creusées dans le sol), ports et barques
    const v = village ?? { maisons: [], chapelle: null, moulin: null, ports: [], barques: [], chemins: [], places: [], ponts: [] };
    decors.maisons.poser(v, ECHELLE_MONDE, yTerrain, camera.position);
    decors.port.poser(v, ECHELLE_MONDE, yTerrain);
    decors.ponts.poser(v, ECHELLE_MONDE, yTerrain);

    // 7. Campagne (D-067) : cultures et place, bêtes et habitants, vie marine ; noms des lieux
    const cp = campagne ?? calculerCampagne(etat, null, messages);
    decors.cultures.poser(cp, ECHELLE_MONDE, yTerrain, (x, z) => surChemin(x, z, 0.03) || surBati(x, z, 0.04) || surUneRue(cp, x, z, 0.07));
    decors.rues.poser(cp.rues, ECHELLE_MONDE, ySol);
    decors.faune.poser(cp, ECHELLE_MONDE, ySol, { yPonton: Y_PONTON, amplitude: () => uniformes.uAmplitude.value });
    etiquettes.poser(v.lieux ?? [], ECHELLE_MONDE, yTerrain);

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
  }

  function poser(t) {
    const pos = sol.geometry.attributes.position;
    const col = sol.geometry.attributes.color;
    const emi = sol.geometry.attributes.aEmissive;
    const k = smoothstep(0, 1, t);
    const posA = pos.array;
    const colA = col.array;
    const emiA = emi.array;
    for (let i = 0; i < nbPts; i++) posA[3 * i + 1] = depuisY[i] + (versY[i] - depuisY[i]) * k;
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
    const pos = sol.geometry.attributes.position;
    const col = sol.geometry.attributes.color;
    const emi = sol.geometry.attributes.aEmissive;
    const foyer = etat.foyerVolcan ?? null;

    // Calcule les décors O3 en amont pour terrasser doucement le sol sous chaque phare
    const decorsCalcules = calculerDecors(etat, messages);
    const village = calculerVillage(etat, messages, decorsCalcules);
    const campagne = calculerCampagne(etat, village, messages, decorsCalcules);
    village.cheminsPeints = campagne.cheminsHorsRues; // les liens de maison à maison sont devenus des rues (D-070)
    const yBrut = (x, z) => {
      const s = echantillonnerLogique(etat, x, z);
      const pe = s.h > -0.45 ? penteLogique(etat, x, z) : 0;
      const pl = s.h > -0.6 && s.h < 1.15 ? facteurPlage(x, z, pe) : 0;
      return hauteurLowPoly(x, z, s, foyer, pl);
    };
    const terrasses = decorsCalcules.phares.map((p) => (
      { wx: p.x * ECHELLE_MONDE, wz: p.z * ECHELLE_MONDE, y: Math.max(0.32, yBrut(p.x, p.z)) }
    ));
    // nappes des lieux habités (D-069) : sous la ville et chaque hameau, le relief est écrasé vers la base du
    // lieu (le quart le plus bas de ses bâtiments) ; puis les terrasses des maisons se posent sur la nappe
    const groupes = new Map();
    for (const m of village.maisons) {
      if (!groupes.has(m.hameau)) groupes.set(m.hameau, []);
      groupes.get(m.hameau).push(m);
    }
    const nappes = [];
    for (const [j, ms] of groupes) {
      const pts = [...ms, ...(j < 0 ? [village.chapelle, village.moulin, ...village.places].filter(Boolean) : [])];
      const hs = pts.map((p) => yBrut(p.x, p.z)).sort((a, b) => a - b);
      const W = pts.map((p) => [p.x * ECHELLE_MONDE, p.z * ECHELLE_MONDE]);
      const r1 = 3.4;
      nappes.push({
        nappe: true, base: Math.max(0.14, hs[Math.floor(hs.length * 0.25)]), k: 0.42, pts: W, r0: 1.3, r1,
        x0: Math.min(...W.map((p) => p[0])) - r1, x1: Math.max(...W.map((p) => p[0])) + r1,
        z0: Math.min(...W.map((p) => p[1])) - r1, z1: Math.max(...W.map((p) => p[1])) + r1,
      });
    }
    terrasses.push(...nappes);
    const yNappe = (x, z) => appliquerTerrasses(x * ECHELLE_MONDE, z * ECHELLE_MONDE, yBrut(x, z), nappes);
    // terrasses du village : maisons (selon leur taille), chapelle, moulin, place
    const terrasse = (x, z, r0, r1) => terrasses.push({ wx: x * ECHELLE_MONDE, wz: z * ECHELLE_MONDE, y: Math.max(0.12, yNappe(x, z)), r0, r1, sec: true });
    const darses = darsesDu(village);
    for (const m of village.maisons) terrasse(m.x, m.z, m.modele === 2 ? 1.15 : 0.8, m.modele === 2 ? 2.2 : 1.75);
    if (village.chapelle) terrasse(village.chapelle.x, village.chapelle.z, 1.25, 2.4);
    if (village.moulin) terrasse(village.moulin.x, village.moulin.z, 0.75, 1.7);
    for (const p of village.places) terrasse(p.x, p.z, p.r * ECHELLE_MONDE * 0.8, p.r * ECHELLE_MONDE * 1.9);
    const terreChemin = new THREE.Color('#A88D66');
    const paves = new THREE.Color('#B8AE9E');

    const posA = pos.array;
    for (let i = 0; i < nbPts; i++) depuisY[i] = posA[3 * i + 1];
    depuisC.set(col.array);
    depuisE.set(emi.array);
    const P = pointsSol;

    for (let i = 0; i < nbPts; i++) {
      const j = 3 * i;
      const wx = posA[j];
      const wz = posA[j + 2];
      const lx = P.lx[i];
      const lz = P.lz[i];
      const s = echantillonnerLogique(etat, lx, lz);
      const pente = s.h > -0.45 ? penteLogique(etat, lx, lz) : 0;
      const plage = s.h > -0.6 && s.h < 1.15 ? facteurPlage(lx, lz, pente, P.expo[i]) : 0;
      versY[i] = creuserDarses(wx, wz, appliquerTerrasses(wx, wz, hauteurLowPoly(lx, lz, s, foyer, plage, P.facettes[i]), terrasses), darses);
      const { rgb, er, eg, eb } = couleurEtLave(s.h, s.warm, s.volc, s.river, pente, plage);
      if (campagne.champs.length && s.h > 0.1) {
        const ch = marqueChamps(campagne, lx, lz);
        if (ch) rgb.lerp(ch.col, ch.part);
      }
      if (village.chemins.length && s.h > -0.05) {
        const mv = marqueVillage(village, lx, lz);
        if (mv.chemin > 0) rgb.lerp(terreChemin, mv.chemin * 0.8);
        if (mv.place > 0) rgb.lerp(paves, mv.place * 0.9);
      }
      versC[j] = rgb.r;
      versC[j + 1] = rgb.g;
      versC[j + 2] = rgb.b;
      versE[j] = er;
      versE[j + 1] = eg;
      versE[j + 2] = eb;
    }

    const Q = pointsProf;
    for (let i = 0; i < Q.lx.length; i++) {
      const lx = Q.lx[i];
      const lz = Q.lz[i];
      const s = echantillonnerLogique(etat, lx, lz);
      const pente = s.h > -0.45 ? penteLogique(etat, lx, lz) : 0;
      const plage = s.h > -0.6 && s.h < 1.15 ? facteurPlage(lx, lz, pente, Q.expo[i]) : 0;
      const y = creuserDarses(lx * ECHELLE_MONDE, lz * ECHELLE_MONDE, hauteurLowPoly(lx, lz, s, foyer, plage, Q.facettes[i]), darses);
      const p = i * 4;
      donneesProf[p] = Math.round(clamp((y + 3.2) / 5.0, 0, 1) * 255);
      donneesProf[p + 1] = Math.round(clamp(s.volc, 0, 1) * 255);
      donneesProf[p + 2] = Math.round(clamp(plage, 0, 1) * 255);
      donneesProf[p + 3] = 255;
    }
    carteProfondeur.needsUpdate = true;

    if (transition && !mouvementReduit) {
      transitionDebut = horloge.getElapsed();
    } else {
      transitionDebut = null;
      poser(1);
    }

    hauteurSol = hauteurMaillage(versY.slice());
    placerDecorsO3(etat, decorsCalcules, terrasses, messages, village, darses, campagne);
    demanderOmbre();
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
    const maintenant = horloge.getElapsed();
    if (!mouvementReduit) {
      uniformes.uTemps.value = maintenant;
      animerO3(maintenant);
    }
    if (transitionDebut !== null) {
      const t = (maintenant - transitionDebut) / DUREE_TRANSITION;
      poser(Math.min(1, t));
      if (t >= 1) transitionDebut = null;
    }
    controles.update();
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
    renderer.render(scene, camera);
    // compteur de /admin : ce que le GPU a vraiment dessiné pour cette image (passe d'ombre comprise)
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
    statsCampagne: () => ({ ...decors.cultures.stats(), ...decors.faune.stats(), lieux: etiquettes.noms() }),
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
    /** Résolution de rendu : 1 = pixels CSS, 2 = écran Retina. */
    reglerRatio(ratio) {
      renderer.setPixelRatio(Math.min(Number(ratio) || 1, 2));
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
      decors.faune.reglerNuit(nuit);
      decors.fumee.userData.lumiere.value = 1 - 0.55 * nuit;
    },
    arreter() {
      renderer.setAnimationLoop(null);
      etiquettes.detruire();
      observateur.disconnect();
      controles.dispose();
      texCiel.dispose();
      carteProfondeur.dispose();
      renderer.dispose();
    },
    scene,
    camera,
    controles, // pour les captures et le débogage (window.oeuvre.scene.controles)
  };
}
