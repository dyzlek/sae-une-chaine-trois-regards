// O3 · Faune et habitants en low-poly (D-067), d'après campagne.js :
// - moutons, vaches, chevaux : ils broutent tête basse, puis font quelques pas vers une autre touffe
//   (pattes qui bougent, tête levée) ; un berger veille sur chaque troupeau en liberté ;
// - habitants : ils vont et viennent sur les chemins, s'arrêtent un moment, repartent ; la nuit, seuls
//   quelques-uns sortent encore, une lanterne à la main ; un pêcheur au ciré jaune au bout de chaque
//   ponton, des clients devant les étals du marché ;
// - en mer : des bancs de dauphins qui sautent en arc (gerbe d'écume à l'entrée et à la sortie), une
//   baleine qui fait surface, souffle deux fois, puis sonde en montrant sa queue.
// Tout est fonction du temps (aucun tirage, aucun état) : même chaîne, même instant, même image.
// Ombres : une tache sombre sous chaque bête et chaque habitant (la carte d'ombre n'est pas recalculée pour
// eux, D-058).

import * as THREE from 'three';
import { hacher } from './village.js';
import { pointSurTrajet } from './campagne.js';
import { materiauVivant, atelier, ajouterAnim, rgb, PARTIES } from './materiaux.js';
import { creerFumeeDouce } from './fumee.js';
import { hauteurMer } from './navigation.js';

export const PLAFONDS_FAUNE = { moutons: 80, vaches: 24, chevaux: 16, passants: 40, figurants: 24, pecheurs: 8, dauphins: 6, baleines: 1 };

const P = PARTIES;
const LAINE = rgb(0xf1ece0);
const LAINE_OMBRE = rgb(0xd6cebd);
const SOMBRE = rgb(0x34302c);

// ==================== géométries (u du monde, tête vers +z) ====================

/** Mouton (~0,36 u) : toison en fuseau (teinte de l'instance : blanc, parfois noir), tête et pattes sombres. */
export function geometrieMouton() {
  const at = atelier();
  at.fuseau([
    { z: -0.17, y: 0.2, r: 0 }, { z: -0.14, y: 0.2, r: 0.1, ry: 0.09 }, { z: -0.02, y: 0.21, r: 0.13, ry: 0.11 },
    { z: 0.1, y: 0.21, r: 0.11, ry: 0.1 }, { z: 0.15, y: 0.22, r: 0 },
  ], 6, (dessus) => (dessus ? LAINE : LAINE_OMBRE), { teinte: 1 });
  at.boite(0, 0.235, 0.2, 0.034, 0.038, 0.05, SOMBRE, { partie: P.tete, fond: true });
  at.tri([0.03, 0.26, 0.18], [0.075, 0.25, 0.16], [0.03, 0.24, 0.17], SOMBRE, { partie: P.tete });
  at.tri([-0.03, 0.26, 0.18], [-0.03, 0.24, 0.17], [-0.075, 0.25, 0.16], SOMBRE, { partie: P.tete });
  for (const [x, z, partie] of [[0.055, 0.08, P.pattesA], [-0.055, -0.08, P.pattesA], [-0.055, 0.08, P.pattesB], [0.055, -0.08, P.pattesB]]) {
    at.tube([x, 0.14, z], [x, 0, z], 0.017, 0.015, 4, SOMBRE, { partie });
  }
  return at.fin();
}

/** Vache (~0,55 u) : robe de la couleur de l'instance, mufle clair, cornes, pattes, queue. */
export function geometrieVache() {
  const at = atelier();
  const BLANC = rgb(0xeee8dc);
  at.fuseau([
    { z: -0.28, y: 0.31, r: 0 }, { z: -0.25, y: 0.31, r: 0.11, ry: 0.12 }, { z: -0.05, y: 0.31, r: 0.13, ry: 0.14 },
    { z: 0.15, y: 0.32, r: 0.12, ry: 0.13 }, { z: 0.2, y: 0.32, r: 0 },
  ], 6, (dessus, i) => (dessus || i === 2 ? [1, 1, 1] : [0.85, 0.85, 0.85]), { teinte: 1 });
  at.boite(0, 0.34, 0.28, 0.05, 0.055, 0.075, [1, 1, 1], { partie: P.tete, teinte: 1, fond: true });
  at.boite(0, 0.315, 0.36, 0.045, 0.035, 0.018, BLANC, { partie: P.tete, fond: true });
  at.tri([0.04, 0.39, 0.25], [0.1, 0.43, 0.24], [0.04, 0.4, 0.27], rgb(0xe8dcc0), { partie: P.tete });
  at.tri([-0.04, 0.39, 0.25], [-0.04, 0.4, 0.27], [-0.1, 0.43, 0.24], rgb(0xe8dcc0), { partie: P.tete });
  for (const [x, z, partie] of [[0.075, 0.1, P.pattesA], [-0.075, -0.18, P.pattesA], [-0.075, 0.1, P.pattesB], [0.075, -0.18, P.pattesB]]) {
    at.tube([x, 0.22, z], [x, 0, z], 0.026, 0.022, 4, rgb(0x4a3a2e), { partie });
  }
  at.tri([0, 0.36, -0.27], [0.012, 0.15, -0.31], [-0.012, 0.15, -0.31], SOMBRE);
  return at.fin();
}

/** Cheval (~0,6 u) : robe de l'instance, encolure relevée, crinière et queue sombres, longues jambes. */
export function geometrieCheval() {
  const at = atelier();
  const CRIN = rgb(0x231d18);
  at.fuseau([
    { z: -0.25, y: 0.4, r: 0 }, { z: -0.22, y: 0.4, r: 0.085, ry: 0.1 }, { z: -0.02, y: 0.4, r: 0.1, ry: 0.11 },
    { z: 0.15, y: 0.42, r: 0.085, ry: 0.1 }, { z: 0.19, y: 0.43, r: 0 },
  ], 6, (dessus) => (dessus ? [1, 1, 1] : [0.82, 0.82, 0.82]), { teinte: 1 });
  // encolure et tête (pivot du cou : elles plongent ensemble pour brouter)
  at.tube([0, 0.44, 0.13], [0, 0.62, 0.24], 0.05, 0.035, 5, [1, 1, 1], { partie: P.tete, teinte: 1 });
  at.tube([0, 0.64, 0.22], [0, 0.56, 0.38], 0.034, 0.024, 5, [1, 1, 1], { partie: P.tete, teinte: 1 });
  at.tri([0, 0.67, 0.22], [0, 0.48, 0.1], [0, 0.62, 0.17], CRIN, { partie: P.tete });
  at.tri([0.015, 0.67, 0.25], [0.025, 0.71, 0.23], [0.01, 0.66, 0.22], CRIN, { partie: P.tete });
  at.tri([-0.015, 0.67, 0.25], [-0.01, 0.66, 0.22], [-0.025, 0.71, 0.23], CRIN, { partie: P.tete });
  for (const [x, z, partie] of [[0.055, 0.1, P.pattesA], [-0.055, -0.16, P.pattesA], [-0.055, 0.1, P.pattesB], [0.055, -0.16, P.pattesB]]) {
    at.tube([x, 0.34, z], [x, 0, z], 0.022, 0.016, 4, [0.8, 0.8, 0.8], { partie, teinte: 1 });
  }
  at.tri([0, 0.44, -0.23], [0.02, 0.2, -0.33], [-0.02, 0.2, -0.33], CRIN);
  return at.fin();
}

/** Habitant (~0,36 u) : jambes, buste et bras de la couleur de l'habit, tête, cheveux ou chapeau de paille. */
export function geometrieHabitant(chapeau = false) {
  const at = atelier();
  const PEAU = rgb(0xe2b48c);
  const BAS = rgb(0x3a3a46);
  at.tube([0.024, 0.16, 0], [0.024, 0, 0.005], 0.017, 0.014, 4, BAS, { partie: P.pattesA });
  at.tube([-0.024, 0.16, 0], [-0.024, 0, 0.005], 0.017, 0.014, 4, BAS, { partie: P.pattesB });
  at.prisme(0, 0.15, 0, 0.29, 0.05, 0.042, 6, [1, 1, 1], { teinte: 1 });
  at.tube([0.058, 0.28, 0], [0.064, 0.17, 0.01], 0.014, 0.012, 4, [1, 1, 1], { teinte: 1, partie: P.brasA });
  at.tube([-0.058, 0.28, 0], [-0.064, 0.17, 0.01], 0.014, 0.012, 4, [1, 1, 1], { teinte: 1, partie: P.brasB });
  at.prisme(0, 0.29, 0, 0.35, 0.031, 0.028, 5, PEAU);
  if (chapeau) {
    at.prisme(0, 0.345, 0, 0.352, 0.065, 0.065, 8, rgb(0xd9b75e), { fond: true });
    at.prisme(0, 0.352, 0, 0.385, 0.033, 0.024, 6, rgb(0xd9b75e));
  } else {
    at.prisme(0, 0.335, -0.004, 0.365, 0.034, 0.018, 5, rgb(0x4a3424));
  }
  return at.fin();
}

/** Pêcheur assis au bord du ponton (face à +z), ciré jaune, canne et ligne qui descend à l'eau. */
export function geometriePecheur() {
  const at = atelier();
  const CIRE = rgb(0xe9c23a);
  const BAS = rgb(0x2f3a4a);
  at.boite(0, 0.04, -0.02, 0.05, 0.04, 0.05, BAS, { fond: true });
  for (const x of [-0.025, 0.025]) {
    at.tube([x, 0.04, 0.03], [x, 0.03, 0.12], 0.016, 0.015, 4, BAS);
    at.tube([x, 0.03, 0.12], [x, -0.12, 0.14], 0.015, 0.013, 4, BAS);
  }
  at.prisme(0, 0.06, -0.02, 0.2, 0.05, 0.042, 6, CIRE);
  at.tube([0.05, 0.18, 0], [0.03, 0.12, 0.1], 0.013, 0.012, 4, CIRE);
  at.tube([-0.05, 0.18, 0], [-0.02, 0.12, 0.1], 0.013, 0.012, 4, CIRE);
  at.prisme(0, 0.2, -0.01, 0.26, 0.031, 0.028, 5, rgb(0xe2b48c));
  at.prisme(0, 0.255, -0.01, 0.29, 0.045, 0.02, 6, CIRE); // suroît
  at.tube([0, 0.12, 0.1], [0, 0.55, 0.62], 0.006, 0.003, 3, rgb(0x5a4030));
  at.tube([0, 0.55, 0.62], [0, -0.35, 0.7], 0.0015, 0.0015, 3, rgb(0xe8e8e8));
  return at.fin();
}

/** Berger debout, cape brune, chapeau, appuyé sur son bâton. */
export function geometrieBerger() {
  const at = atelier();
  const CAPE = rgb(0x6a4e34);
  at.tube([0.024, 0.16, 0], [0.024, 0, 0], 0.017, 0.014, 4, rgb(0x3a3430));
  at.tube([-0.024, 0.16, 0], [-0.024, 0, 0], 0.017, 0.014, 4, rgb(0x3a3430));
  at.prisme(0, 0.08, 0, 0.29, 0.07, 0.042, 6, CAPE);
  at.prisme(0, 0.29, 0, 0.35, 0.031, 0.028, 5, rgb(0xd9a882));
  at.prisme(0, 0.345, 0, 0.352, 0.07, 0.07, 8, rgb(0x3a2c20), { fond: true });
  at.prisme(0, 0.352, 0, 0.39, 0.034, 0.028, 6, rgb(0x3a2c20));
  at.tube([0.06, 0.25, 0.02], [0.09, 0.2, 0.06], 0.013, 0.012, 4, CAPE);
  at.tube([0.1, 0, 0.08], [0.1, 0.46, 0.06], 0.007, 0.006, 4, rgb(0x6a4c30));
  return at.fin();
}

/** Lanterne tenue à la main : petite cage lumineuse. */
export function geometrieLanterne() {
  return atelier().boite(0, 0, 0, 0.018, 0.024, 0.018, [1, 1, 1], { fond: true }).fin();
}

/** Dauphin (~1,1 u) : dos gris-bleu, ventre clair, rostre, aileron, nageoires et caudale. */
export function geometrieDauphin() {
  const at = atelier();
  const DOS = rgb(0x5d6f80);
  const VENTRE = rgb(0xd7dde2);
  at.fuseau([
    { z: -0.55, y: 0, r: 0 }, { z: -0.45, y: 0, r: 0.045, ry: 0.05 }, { z: -0.2, y: 0, r: 0.1, ry: 0.115 },
    { z: 0.05, y: 0.01, r: 0.125, ry: 0.135 }, { z: 0.3, y: 0, r: 0.095, ry: 0.1 }, { z: 0.42, y: -0.02, r: 0.045, ry: 0.04 },
    { z: 0.56, y: -0.035, r: 0 },
  ], 6, (dessus) => (dessus ? DOS : VENTRE));
  at.tri([0, 0.1, 0.0], [0, 0.26, -0.18], [0, 0.11, -0.2], DOS);
  for (const c of [-1, 1]) {
    at.tri([c * 0.09, -0.05, 0.16], [c * 0.24, -0.12, 0.02], [c * 0.09, -0.06, 0.06], DOS);
    at.tri([0, 0, -0.5], [c * 0.2, 0.01, -0.66], [c * 0.05, 0, -0.6], DOS);
  }
  return at.fin();
}

/** Baleine à bosse (~6,5 u) : dos sombre, ventre clair, longues nageoires blanches, large caudale. */
export function geometrieBaleine() {
  const at = atelier();
  const DOS = rgb(0x384656);
  const VENTRE = rgb(0xc9ced2);
  const BLANC = rgb(0xdfe3e6);
  at.fuseau([
    { z: -3.0, y: 0, r: 0 }, { z: -2.6, y: 0.02, r: 0.24, ry: 0.2 }, { z: -1.6, y: 0.05, r: 0.66, ry: 0.58 },
    { z: -0.2, y: 0.05, r: 0.98, ry: 0.86 }, { z: 1.2, y: 0.02, r: 0.95, ry: 0.8 }, { z: 2.3, y: -0.06, r: 0.7, ry: 0.56 },
    { z: 2.9, y: -0.14, r: 0.44, ry: 0.3 }, { z: 3.08, y: -0.18, r: 0 }, // tête large et plate, pas un rostre
  ], 8, (dessus) => (dessus ? DOS : VENTRE));
  at.tri([0, 0.7, -1.4], [0, 0.98, -1.85], [0, 0.6, -2.0], DOS); // petite bosse dorsale
  for (const c of [-1, 1]) {
    // nageoires pectorales, très longues (dessus sombre, dessous blanc)
    at.quad([c * 0.85, -0.35, 1.2], [c * 2.6, -0.85, 0.2], [c * 2.7, -0.9, -0.05], [c * 0.85, -0.4, 0.55], BLANC);
    // caudale
    at.tri([0, 0.0, -2.8], [c * 1.35, 0.06, -3.6], [c * 0.35, 0.02, -3.25], DOS);
    at.tri([0, 0.0, -2.8], [c * 0.35, 0.02, -3.25], [0, 0, -3.15], DOS);
  }
  return at.fin();
}

// ==================== mouvement ====================

/**
 * Bête qui broute puis change de place : toutes les D secondes, elle va d'une touffe à la suivante (dernier
 * quart du cycle) ; le reste du temps elle broute, tête basse.
 */
export function etatBete(b, t, E) {
  const D = 7 + 5 * hacher(b.x, b.z, 110);
  const u = (t * b.vitesse + b.phase * 3) / D;
  const k = Math.floor(u);
  const f = u - k;
  const place = (n) => {
    const a = hacher(b.x + n, b.z, 111) * Math.PI * 2;
    const r = b.errance * Math.sqrt(hacher(b.x, b.z + n, 112));
    return [(b.x + Math.cos(a) * r) * E, (b.z + Math.sin(a) * r) * E];
  };
  const p0 = place(k);
  const p1 = place(k + 1);
  const m = f < 0.72 ? 0 : (f - 0.72) / 0.28;
  const s = m * m * (3 - 2 * m);
  const dx = p1[0] - p0[0];
  const dz = p1[1] - p0[1];
  // en marche : regarde où elle va ; en broutant : garde le cap de son arrivée
  const pm = place(k - 1);
  const cap = m > 0 ? Math.atan2(dx, dz) : Math.atan2(p0[0] - pm[0], p0[1] - pm[1]);
  const marche = Math.sin(Math.PI * m);
  return {
    x: p0[0] + dx * s,
    z: p0[1] + dz * s,
    cap,
    marche: Math.min(1, marche * 1.6),
    broute: (1 - Math.min(1, marche * 2)) * (0.8 + 0.2 * Math.sin(t * 0.7 + b.phase)),
  };
}

/** Habitant qui marche : avance par étapes (il marche les trois quarts du temps, s'arrête un moment). */
export function etatPassant(p, t, E) {
  const D = 8 + 5 * hacher(p.longueur, p.phase, 113);
  const u = t / D;
  const k = Math.floor(u);
  const f = u - k;
  const marche = f < 0.75 ? 1 : 0;
  const s = p.phase + p.vitesse * D * (k * 0.75 + Math.min(f, 0.75));
  const q = pointSurTrajet(p.points, p.longueur, s);
  const lisse = Math.min(1, Math.min(f, Math.max(0, 0.75 - f)) * 8);
  return { x: q.x * E, z: q.z * E, cap: Math.atan2(q.dx, q.dz), marche: marche * lisse };
}

/** Saut d'un dauphin : `tau` dans le cycle ; y, tangage, et phase de la gerbe (0 à 1 à l'entrée/sortie). */
function sautDauphin(tau) {
  const DUREE = 1.25;
  if (tau < DUREE) {
    const s = tau / DUREE;
    const y = -0.5 + 1.55 * Math.sin(Math.PI * s);
    const vy = (1.55 * Math.PI * Math.cos(Math.PI * s)) / DUREE;
    return { y, tangage: Math.atan2(vy, 3.2), saut: true };
  }
  return { y: -0.55 + 0.05 * Math.sin(tau * 2), tangage: 0.05 * Math.sin(tau * 1.3), saut: false };
}

// ==================== système ====================

const ROBES = { mouton: [0xffffff, 0xffffff, 0xffffff, 0xffffff, 0x4a4440], vache: [0x7a4a2a, 0x2c2826, 0xe8e2d6, 0xb07a48, 0x9a5a34], cheval: [0x6a3e22, 0x8a5030, 0x2a2420, 0xb8b2a8] };
const HABITS = [0x3f6aa0, 0xb0583f, 0x6a8a4a, 0xd8c8a6, 0x2e3e5a, 0xc8a040, 0x7a5a8a, 0x9a3a3a];

export function creerSystemeFaune() {
  const groupe = new THREE.Group();
  const uTemps = { value: 0 };
  const corpsBete = (cou, hanche) => ({ cou, hanche });
  const sortes = {
    moutons: { geo: geometrieMouton(), corps: corpsBete([0.24, 0.1], 0.14), cap: PLAFONDS_FAUNE.moutons, ombre: 0.14 },
    vaches: { geo: geometrieVache(), corps: corpsBete([0.36, 0.14], 0.22), cap: PLAFONDS_FAUNE.vaches, ombre: 0.24 },
    chevaux: { geo: geometrieCheval(), corps: corpsBete([0.44, 0.12], 0.34), cap: PLAFONDS_FAUNE.chevaux, ombre: 0.24 },
    passants: { geo: geometrieHabitant(false), corps: { cou: [0.3, 0], hanche: 0.16, epaule: 0.28 }, cap: PLAFONDS_FAUNE.passants, ombre: 0.07 },
    passantsChapeau: { geo: geometrieHabitant(true), corps: { cou: [0.3, 0], hanche: 0.16, epaule: 0.28 }, cap: PLAFONDS_FAUNE.passants, ombre: 0.07 },
  };
  const meshes = {};
  for (const [nom, s] of Object.entries(sortes)) {
    s.anim = ajouterAnim(s.geo, s.cap);
    const m = new THREE.InstancedMesh(s.geo, materiauVivant({ uTemps, teinte: true, corps: s.corps, side: THREE.DoubleSide }), s.cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(s.cap * 3).fill(1), 3);
    meshes[nom] = m;
  }
  const simple = (geo, cap, opts = {}) => new THREE.InstancedMesh(geo, materiauVivant({ uTemps, side: THREE.DoubleSide, ...opts }), cap);
  meshes.pecheurs = simple(geometriePecheur(), PLAFONDS_FAUNE.pecheurs);
  meshes.bergers = simple(geometrieBerger(), 4);
  meshes.dauphins = simple(geometrieDauphin(), PLAFONDS_FAUNE.dauphins * 2, { roughness: 0.45 });
  meshes.baleines = simple(geometrieBaleine(), PLAFONDS_FAUNE.baleines, { roughness: 0.6 });
  meshes.lanternes = new THREE.InstancedMesh(geometrieLanterne(), new THREE.MeshBasicMaterial({ color: 0xffd47a, toneMapped: false }), PLAFONDS_FAUNE.passants);
  // figurants : clients du marché (habitants immobiles)
  meshes.figurants = new THREE.InstancedMesh(geometrieHabitant(false), materiauVivant({ uTemps, teinte: true, side: THREE.DoubleSide }), PLAFONDS_FAUNE.figurants);
  meshes.figurants.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PLAFONDS_FAUNE.figurants * 3).fill(1), 3);
  // taches d'ombre au sol
  const geoOmbre = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
  const matOmbre = new THREE.MeshBasicMaterial({ color: 0x0b1a10, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  meshes.ombres = new THREE.InstancedMesh(geoOmbre, matOmbre, 220);
  // gerbes d'écume des dauphins et souffle de la baleine
  const ecume = creerFumeeDouce(PLAFONDS_FAUNE.dauphins * 2 + 24, 0xf3f7fa);
  meshes.ecume = ecume.mesh;
  // halo des lanternes : la même particule douce, en lumière qui s'ajoute (visible de loin la nuit)
  const halo = creerFumeeDouce(PLAFONDS_FAUNE.passants, 0xffc46a);
  halo.mesh.material.blending = THREE.AdditiveBlending;
  meshes.halos = halo.mesh;

  for (const [nom, m] of Object.entries(meshes)) {
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = !['ombres', 'lanternes', 'ecume', 'halos'].includes(nom);
    m.userData.detail = nom;
    groupe.add(m);
  }

  const dummy = new THREE.Object3D();
  const couleur = new THREE.Color();
  let etat = null;
  let nuit = 0;

  /**
   * @param campagne  calculerCampagne (coordonnées logiques)
   * @param yTerrain  hauteur du sol (u du monde) au point logique
   * @param yPonton   hauteur du tablier des pontons (u du monde)
   */
  function poser(campagne, E, yTerrain, { yPonton = 0.32, amplitude = () => 0.3 } = {}) {
    etat = { campagne, E, yTerrain, amplitude, betes: { moutons: [], vaches: [], chevaux: [] }, passants: [[], []] };
    for (const b of campagne.animaux) {
      const sorte = b.espece === 'mouton' ? 'moutons' : b.espece === 'vache' ? 'vaches' : 'chevaux';
      if (etat.betes[sorte].length >= sortes[sorte].cap) continue;
      const robes = ROBES[b.espece];
      etat.betes[sorte].push({ ...b, robe: robes[Math.floor(hacher(b.x, b.z, 114) * robes.length)] });
    }
    for (const p of campagne.passants) {
      const liste = etat.passants[p.chapeau ? 1 : 0];
      if (liste.length < PLAFONDS_FAUNE.passants) liste.push(p);
    }
    for (const [nom, liste] of [['moutons', etat.betes.moutons], ['vaches', etat.betes.vaches], ['chevaux', etat.betes.chevaux]]) {
      const m = meshes[nom];
      liste.forEach((b, i) => m.setColorAt(i, couleur.set(b.robe)));
      m.count = liste.length;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    ['passants', 'passantsChapeau'].forEach((nom, j) => {
      const m = meshes[nom];
      etat.passants[j].forEach((p, i) => m.setColorAt(i, couleur.set(HABITS[p.habit % HABITS.length])));
      m.count = etat.passants[j].length;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
    // immobiles : pêcheurs, bergers, clients du marché
    let n = 0;
    for (const p of campagne.pecheurs.slice(0, PLAFONDS_FAUNE.pecheurs)) {
      dummy.position.set(p.x * E, yPonton + 0.02, p.z * E);
      dummy.rotation.set(0, p.cap, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      meshes.pecheurs.setMatrixAt(n++, dummy.matrix);
    }
    meshes.pecheurs.count = n;
    n = 0;
    for (const b of campagne.bergers.slice(0, 4)) {
      dummy.position.set(b.x * E, yTerrain(b.x, b.z) - 0.02, b.z * E);
      dummy.rotation.set(0, b.cap, 0);
      dummy.scale.setScalar(1.05);
      dummy.updateMatrix();
      meshes.bergers.setMatrixAt(n++, dummy.matrix);
    }
    meshes.bergers.count = n;
    n = 0;
    for (const f of campagne.marche.badauds.slice(0, PLAFONDS_FAUNE.figurants)) {
      dummy.position.set(f.x * E, yTerrain(f.x, f.z) - 0.02, f.z * E);
      dummy.rotation.set(0, f.cap, 0);
      dummy.scale.setScalar(0.95 + 0.1 * hacher(f.x, f.z, 115));
      dummy.updateMatrix();
      meshes.figurants.setMatrixAt(n, dummy.matrix);
      meshes.figurants.setColorAt(n++, couleur.set(HABITS[f.habit % HABITS.length]));
    }
    meshes.figurants.count = n;
    for (const nom of ['pecheurs', 'bergers', 'figurants']) {
      meshes[nom].instanceMatrix.needsUpdate = true;
      if (meshes[nom].instanceColor) meshes[nom].instanceColor.needsUpdate = true;
    }
    meshes.dauphins.count = Math.min(campagne.dauphins.length * 3, meshes.dauphins.instanceMatrix.count);
    meshes.baleines.count = campagne.baleine ? 1 : 0;
    animer(uTemps.value);
  }

  /** Une ombre de contact au sol. */
  let nOmbres = 0;
  const ombre = (x, y, z, r, cap, allonge = 1.4) => {
    if (nOmbres >= meshes.ombres.instanceMatrix.count) return;
    dummy.position.set(x, y + 0.012, z);
    dummy.rotation.set(0, cap, 0);
    dummy.scale.set(r, 1, r * allonge);
    dummy.updateMatrix();
    meshes.ombres.setMatrixAt(nOmbres++, dummy.matrix);
  };

  function animer(temps) {
    uTemps.value = temps;
    if (!etat) return;
    const { E, yTerrain, campagne } = etat;
    nOmbres = 0;
    // bêtes
    for (const nom of ['moutons', 'vaches', 'chevaux']) {
      const m = meshes[nom];
      const anim = sortes[nom].anim;
      etat.betes[nom].forEach((b, i) => {
        const s = etatBete(b, temps, E);
        const y = yTerrain(s.x / E, s.z / E) - 0.02;
        dummy.position.set(s.x, y, s.z);
        dummy.rotation.set(0, s.cap, 0);
        dummy.scale.setScalar(nom === 'moutons' ? 0.95 + 0.12 * hacher(b.x, b.z, 116) : 1);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        anim.setXYZ(i, s.broute, s.marche, b.phase * 7);
        ombre(s.x, y, s.z, sortes[nom].ombre, s.cap);
      });
      if (m.count) {
        m.instanceMatrix.needsUpdate = true;
        anim.needsUpdate = true;
      }
    }
    // habitants : la nuit, seuls les noctambules sortent, avec leur lanterne
    let nLanternes = 0;
    ['passants', 'passantsChapeau'].forEach((nom, j) => {
      const m = meshes[nom];
      const anim = sortes[nom].anim;
      etat.passants[j].forEach((p, i) => {
        const s = etatPassant(p, temps, E);
        const y = yTerrain(s.x / E, s.z / E) - 0.015;
        const dehors = nuit < 0.45 || p.noctambule;
        dummy.position.set(s.x, y, s.z);
        dummy.rotation.set(0, s.cap, 0);
        dummy.scale.setScalar(dehors ? p.taille : 0.0001);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        anim.setXYZ(i, 0, s.marche, p.phase * 5);
        if (!dehors) return;
        ombre(s.x, y, s.z, sortes[nom].ombre, s.cap, 1);
        if (nuit > 0.3 && p.noctambule && nLanternes < meshes.lanternes.instanceMatrix.count) {
          // lanterne à la main droite, qui balance un peu au pas
          const bal = Math.sin(temps * 9 + p.phase * 5) * 0.02 * s.marche;
          dummy.position.set(s.x + Math.cos(s.cap) * 0.07 * p.taille, y + 0.15 * p.taille, s.z - Math.sin(s.cap) * 0.07 * p.taille + bal);
          dummy.rotation.set(0, s.cap, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          meshes.lanternes.setMatrixAt(nLanternes, dummy.matrix);
          dummy.scale.setScalar(0.62);
          dummy.updateMatrix();
          meshes.halos.setMatrixAt(nLanternes, dummy.matrix);
          halo.opacites.setX(nLanternes++, 0.55 * Math.min(1, (nuit - 0.3) * 3) * (0.9 + 0.1 * Math.sin(temps * 7 + p.phase)));
        }
      });
      if (m.count) {
        m.instanceMatrix.needsUpdate = true;
        anim.needsUpdate = true;
      }
    });
    meshes.lanternes.count = nLanternes;
    meshes.halos.count = nLanternes;
    if (nLanternes) {
      meshes.lanternes.instanceMatrix.needsUpdate = true;
      meshes.halos.instanceMatrix.needsUpdate = true;
      halo.opacites.needsUpdate = true;
    }
    for (const b of campagne.bergers.slice(0, 4)) ombre(b.x * E, yTerrain(b.x, b.z) - 0.02, b.z * E, 0.08, b.cap, 1);
    for (const f of campagne.marche.badauds.slice(0, PLAFONDS_FAUNE.figurants)) ombre(f.x * E, yTerrain(f.x, f.z) - 0.02, f.z * E, 0.07, f.cap, 1);
    meshes.ombres.count = nOmbres;
    meshes.ombres.instanceMatrix.needsUpdate = true;

    // dauphins : chaque banc tourne en rond en eau profonde, chacun saute à son tour
    let nE = 0;
    const gerbe = (x, z, age, taille) => {
      if (age < 0 || age > 0.7 || nE >= ecume.opacites.count) return;
      dummy.position.set(x, 0.18 + age * 0.5, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(taille * (0.5 + age));
      dummy.updateMatrix();
      meshes.ecume.setMatrixAt(nE, dummy.matrix);
      ecume.opacites.setX(nE++, 0.8 * (1 - age / 0.7));
    };
    let nD = 0;
    for (const banc of campagne.dauphins) {
      const R = banc.r * E;
      const V = 3.2;
      for (let k = 0; k < 3 && nD < meshes.dauphins.count; k++) {
        const t = temps + banc.phase;
        const ang = banc.sens * ((t * V) / R) - k * 0.32 * banc.sens;
        const r = R + (k - 1) * 0.45;
        const x = banc.x * E + Math.cos(ang) * r;
        const z = banc.z * E + Math.sin(ang) * r;
        const tau = (((t + k * 0.55) % 5.4) + 5.4) % 5.4;
        const sd = sautDauphin(tau);
        const tx = -Math.sin(ang) * banc.sens;
        const tz = Math.cos(ang) * banc.sens;
        dummy.position.set(x, sd.y + hauteurMer(x, z, temps, etat.amplitude()) * 0.6, z);
        dummy.rotation.set(-sd.tangage, Math.atan2(tx, tz), 0, 'YXZ');
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        meshes.dauphins.setMatrixAt(nD++, dummy.matrix);
        // gerbes à la sortie (début du saut) et à l'entrée (fin)
        gerbe(x - tx * tau * V, z - tz * tau * V, tau, 0.9);
        gerbe(x - tx * (tau - 1.25) * V, z - tz * (tau - 1.25) * V, tau - 1.25, 1.1);
      }
    }
    if (nD) meshes.dauphins.instanceMatrix.needsUpdate = true;

    // baleine : 40 s par cycle ; elle remonte, nage en surface en soufflant deux fois, puis sonde
    const bal = campagne.baleine;
    if (bal) {
      const R = bal.r * E;
      const V = 1.3;
      const t = temps + bal.phase;
      const ang = (t * V) / R;
      const x = bal.x * E + Math.cos(ang) * R;
      const z = bal.z * E + Math.sin(ang) * R;
      const cap = Math.atan2(-Math.sin(ang), Math.cos(ang));
      const tau = ((t % 40) + 40) % 40;
      let y;
      let tangage;
      if (tau < 3) {
        const s = tau / 3;
        y = -2.6 + 2.35 * (s * s * (3 - 2 * s));
        tangage = 0.12 * Math.sin(Math.PI * s);
      } else if (tau < 13) {
        y = -0.25 + 0.06 * Math.sin((tau - 3) * 1.1);
        tangage = 0.03 * Math.sin((tau - 3) * 0.8);
      } else if (tau < 18) {
        // elle sonde : la tête plonge, la queue sort de l'eau puis disparaît
        const s = (tau - 13) / 5;
        y = -0.25 - 2.35 * s * s;
        tangage = -0.62 * Math.sin(Math.PI * Math.min(1, s * 1.15));
      } else {
        y = -2.6;
        tangage = 0;
      }
      dummy.position.set(x, y + hauteurMer(x, z, temps, etat.amplitude()) * 0.4, z);
      dummy.rotation.set(-tangage, cap, 0, 'YXZ');
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      meshes.baleines.setMatrixAt(0, dummy.matrix);
      meshes.baleines.instanceMatrix.needsUpdate = true;
      // souffle : deux colonnes de vapeur, à 3,6 s et 9 s
      const ouverture = new THREE.Vector3(0, 0.85, 1.15).applyMatrix4(dummy.matrix); // l'évent
      for (const t0 of [3.6, 9]) {
        const age = tau - t0;
        if (age < 0 || age > 2.6) continue;
        for (let k = 0; k < 10 && nE < ecume.opacites.count; k++) {
          const p = (age / 2.6 + k * 0.035) % 1;
          dummy.position.set(ouverture.x + Math.sin(k * 2.3) * 0.25 * p, ouverture.y + 0.3 + p * 4.2, ouverture.z + Math.cos(k * 1.7) * 0.25 * p);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(0.6 + p * 2.4);
          dummy.updateMatrix();
          meshes.ecume.setMatrixAt(nE, dummy.matrix);
          ecume.opacites.setX(nE++, 0.75 * Math.min(1, age / 0.25) * (1 - p) * (1 - age / 2.6));
        }
      }
    }
    meshes.ecume.count = nE;
    if (nE) {
      meshes.ecume.instanceMatrix.needsUpdate = true;
      ecume.opacites.needsUpdate = true;
    }
  }

  function reglerNuit(v) {
    nuit = v;
    ecume.uLumiere.value = 1 - 0.6 * v;
  }

  return {
    groupe,
    poser,
    animer,
    reglerNuit,
    stats: () => {
      const res = {};
      let triangles = 0;
      for (const [k, m] of Object.entries(meshes)) {
        res[k] = m.count;
        if (!['ombres', 'ecume', 'halos'].includes(k)) triangles += (m.geometry.attributes.position.count / 3) * m.count;
      }
      res.trianglesFaune = Math.round(triangles);
      return res;
    },
  };
}
