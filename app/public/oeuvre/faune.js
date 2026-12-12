// O3 · Faune et habitants en low-poly (D-067, redessinés en D-068), d'après campagne.js :
// - moutons bouclés, vaches (six races, une par pré : pie noire, pie rouge, normande, charolaise, limousine,
//   aubrac), chevaux à crinière : ils broutent en mâchant, relèvent la tête, regardent autour d'eux, se
//   tournent puis vont au pas vers une autre touffe de leur case (pas en quatre temps, sabots qui se lèvent,
//   phase du pas liée à la distance : rien ne glisse) ; la queue chasse les mouches ; un berger veille sur
//   chaque troupeau en liberté, son chien trotte en arc autour des moutons ;
// - habitants : ils sortent par leur porte, vont jusqu'à la place, au port ou chez un voisin en contournant
//   les maisons, tiennent leur droite, font une halte en regardant autour d'eux et reviennent ; la nuit, seuls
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

export const PLAFONDS_FAUNE = { moutons: 80, vaches: 24, chevaux: 16, chiens: 3, passants: 40, figurants: 24, pecheurs: 8, dauphins: 6, baleines: 1 };

const P = PARTIES;
const LAINE = rgb(0xf3eee2);
const LAINE_OMBRE = rgb(0xd2c9b6);
const SOMBRE = rgb(0x2f2a26);
const SABOT = rgb(0x26211d);
const ROSE = rgb(0xe0a49a);

/** Patte, jambe ou bras : un tube qui tourne autour de son articulation (hanche, épaule) ; sabot au bout. */
function membre(at, x, yHaut, z, yBas, r0, r1, couleur, partie, { sabot = null, dz = 0 } = {}) {
  const opts = { partie, pivot: [yHaut, z] };
  const yS = sabot ? yBas + 0.032 : yBas;
  at.tube([x, yHaut, z], [x, yS, z + dz], r0, r1, 5, couleur, opts);
  if (sabot) at.tube([x, yS, z + dz], [x, yBas, z + dz + 0.004], r1 * 1.12, r1 * 1.25, 5, sabot, opts);
}

/** Oreille : une feuille (deux triangles) qui part de la tête vers l'extérieur. */
function oreille(at, c, base, bout, couleur, interieur, opts) {
  const [bx, by, bz] = base;
  const [tx, ty, tz] = bout;
  const m = [(bx + tx) / 2, (by + ty) / 2 + 0.008, (bz + tz) / 2];
  at.tri([c * bx, by, bz - 0.014], [c * m[0], m[1], m[2] - 0.016], [c * tx, ty, tz], couleur, opts);
  at.tri([c * bx, by, bz + 0.014], [c * tx, ty, tz], [c * m[0], m[1], m[2] + 0.014], interieur, opts);
  at.tri([c * bx, by, bz - 0.014], [c * tx, ty, tz], [c * bx, by, bz + 0.014], interieur, opts);
}

/** Œil : un petit losange sombre sur le côté de la tête. */
function oeil(at, c, x, y, z, r, opts) {
  at.quad([c * x, y + r, z], [c * x, y, z + r], [c * x, y - r, z], [c * x, y, z - r], rgb(0x15110e), opts);
}

/**
 * Mouton (~0,38 u) : une toison bouclée (trois boules de laine, teinte de l'instance : blanc, parfois noir),
 * face sombre sous un toupet de laine, oreilles à l'horizontale, pattes fines et sombres, petite queue.
 */
export function geometrieMouton() {
  const at = atelier();
  const laine = (ny) => (ny > -0.35 ? LAINE : LAINE_OMBRE);
  const t = { teinte: 1 };
  at.boule(0, 0.2, -0.01, 0.118, 0.098, 0.158, laine, t);
  at.boule(0, 0.262, 0.045, 0.082, 0.056, 0.085, laine, t);
  at.boule(0, 0.255, -0.085, 0.088, 0.058, 0.082, laine, t);
  at.boule(0, 0.215, -0.17, 0.03, 0.032, 0.028, laine, { teinte: 1, partie: P.queue, pivot: [0.24, -0.15] });
  const tete = { partie: P.tete, pivot: [0.2, 0.1] };
  at.boule(0, 0.222, 0.125, 0.06, 0.066, 0.07, laine, { ...tete, teinte: 1 }); // cou laineux
  at.boule(0, 0.232, 0.205, 0.04, 0.05, 0.068, SOMBRE, tete); // face
  at.boule(0, 0.272, 0.18, 0.047, 0.03, 0.046, laine, { ...tete, teinte: 1 }); // toupet
  for (const c of [-1, 1]) {
    oreille(at, c, [0.036, 0.255, 0.19], [0.098, 0.236, 0.175], SOMBRE, rgb(0x6a4a44), tete);
    oeil(at, c, 0.038, 0.245, 0.222, 0.008, tete);
  }
  for (const [x, z, partie] of [[0.052, 0.075, P.avantG], [-0.052, 0.075, P.avantD], [0.052, -0.085, P.arriereG], [-0.052, -0.085, P.arriereD]]) {
    membre(at, x, 0.14, z, 0, 0.017, 0.013, SOMBRE, partie);
  }
  return at.fin();
}

/**
 * Vache (~0,62 u) : `pie` = robe tachée de blanc (la couleur de l'instance donne les taches : noires,
 * rouges, brunes), sinon robe unie (crème, froment, rousse). Mufle rose, cornes, oreilles, mamelle, sabots,
 * queue à toupet.
 */
export function geometrieVache(pie = false) {
  const at = atelier();
  const BLANC = rgb(0xf1ece3);
  // taches : un motif fixe, en grandes plaques (somme de sinus sur le centre de la face)
  const tache = (x, y, z) => Math.sin(x * 23 + z * 9) + Math.sin(z * 17 - y * 13 + 1.7) + 0.6 * Math.sin(y * 31 + x * 7) > 0.35;
  const robe = (x, y, z, ombre) => {
    if (pie && !tache(x, y, z)) return { c: ombre ? rgb(0xd6d0c6) : BLANC, t: 0 };
    return { c: ombre ? [0.82, 0.82, 0.82] : [1, 1, 1], t: 1 };
  };
  const corps = atelier();
  corps.fuseau([
    { z: -0.27, y: 0.31, r: 0 }, { z: -0.255, y: 0.31, r: 0.095, ry: 0.105 }, { z: -0.13, y: 0.3, r: 0.122, ry: 0.13 },
    { z: 0.04, y: 0.3, r: 0.128, ry: 0.135 }, { z: 0.17, y: 0.32, r: 0.112, ry: 0.122 }, { z: 0.215, y: 0.33, r: 0 },
  ], 8, () => [1, 1, 1]);
  // recolore le tronc face par face (taches, ventre plus sombre)
  const g = corps.fin();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i += 3) {
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const { c, t } = robe(cx, cy, cz, cy < 0.25);
    at.tri([p.getX(i), p.getY(i), p.getZ(i)], [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)], [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)], c, { teinte: t });
  }
  at.boule(0, 0.18, -0.12, 0.042, 0.03, 0.048, ROSE); // mamelle
  const tete = { partie: P.tete, pivot: [0.27, 0.17] };
  const front = pie ? { teinte: 0 } : { teinte: 1 };
  at.tube([0, 0.33, 0.15], [0, 0.32, 0.27], 0.085, 0.06, 6, pie ? BLANC : [1, 1, 1], { ...tete, ...front });
  at.boule(0, 0.318, 0.315, 0.058, 0.066, 0.078, pie ? BLANC : [1, 1, 1], { ...tete, ...front });
  at.boule(0, 0.284, 0.382, 0.05, 0.04, 0.036, rgb(0xcf9f92), tete); // mufle
  for (const c of [-1, 1]) {
    at.tube([c * 0.04, 0.37, 0.3], [c * 0.085, 0.405, 0.305], 0.011, 0.004, 4, rgb(0xeadfc6), tete); // corne
    oreille(at, c, [0.05, 0.345, 0.285], [0.118, 0.33, 0.27], [1, 1, 1], ROSE, { ...tete, teinte: 1 });
    oeil(at, c, 0.055, 0.335, 0.33, 0.011, tete);
  }
  for (const [x, z, partie] of [[0.07, 0.13, P.avantG], [-0.07, 0.13, P.avantD], [0.07, -0.17, P.arriereG], [-0.07, -0.17, P.arriereD]]) {
    membre(at, x, 0.22, z, 0, 0.027, 0.021, pie ? BLANC : rgb(0xcfc8bf), partie, { sabot: SABOT });
  }
  const queue = { partie: P.queue, pivot: [0.4, -0.255] };
  at.tube([0, 0.38, -0.262], [0, 0.17, -0.29], 0.01, 0.008, 4, pie ? BLANC : [1, 1, 1], { ...queue, ...front });
  at.boule(0, 0.15, -0.292, 0.018, 0.035, 0.018, rgb(0x3a302a), queue);
  return at.fin();
}

/** Cheval (~0,62 u) : robe de l'instance, longue encolure, crinière et queue sombres, balzanes, sabots. */
export function geometrieCheval() {
  const at = atelier();
  const CRIN = rgb(0x221b16);
  const t = { teinte: 1 };
  at.fuseau([
    { z: -0.27, y: 0.42, r: 0 }, { z: -0.252, y: 0.42, r: 0.082, ry: 0.098 }, { z: -0.12, y: 0.41, r: 0.098, ry: 0.112 },
    { z: 0.04, y: 0.41, r: 0.102, ry: 0.122 }, { z: 0.17, y: 0.43, r: 0.09, ry: 0.112 }, { z: 0.215, y: 0.44, r: 0 },
  ], 8, (dessus) => (dessus ? [1, 1, 1] : [0.84, 0.84, 0.84]), t);
  const tete = { partie: P.tete, pivot: [0.36, 0.12] };
  at.tube([0, 0.42, 0.13], [0, 0.63, 0.29], 0.068, 0.042, 6, [1, 1, 1], { ...tete, ...t }); // encolure
  at.tube([0, 0.655, 0.275], [0, 0.56, 0.44], 0.042, 0.026, 6, [1, 1, 1], { ...tete, ...t }); // tête
  at.boule(0, 0.555, 0.445, 0.03, 0.026, 0.024, [0.55, 0.55, 0.55], { ...tete, ...t }); // bout du nez
  // crinière : une crête de mèches le long de l'encolure, et le toupet
  for (let k = 0; k < 6; k++) {
    const f0 = k / 6;
    const f1 = (k + 1) / 6;
    const pt = (f, h) => [0, 0.45 + f * 0.21 + h, 0.1 + f * 0.17 - h * 0.6];
    at.tri(pt(f0, 0.035), pt(f1, 0.035), pt((f0 + f1) / 2, 0.085 - 0.01 * k), CRIN, tete);
    at.tri(pt(f0, 0.035), pt((f0 + f1) / 2, 0.085 - 0.01 * k), pt(f1, 0.035), CRIN, tete);
  }
  at.tri([0.012, 0.68, 0.3], [-0.012, 0.68, 0.3], [0, 0.63, 0.345], CRIN, tete);
  for (const c of [-1, 1]) {
    at.tri([c * 0.012, 0.67, 0.27], [c * 0.03, 0.725, 0.262], [c * 0.03, 0.668, 0.29], [1, 1, 1], { ...tete, ...t }); // oreille
    oeil(at, c, 0.037, 0.625, 0.335, 0.01, tete);
  }
  for (const [x, z, partie] of [[0.058, 0.14, P.avantG], [-0.058, 0.14, P.avantD], [0.058, -0.17, P.arriereG], [-0.058, -0.17, P.arriereD]]) {
    const opts = { partie, pivot: [0.34, z] };
    at.tube([x, 0.34, z], [x, 0.13, z], 0.026, 0.017, 5, [1, 1, 1], { ...opts, ...t });
    at.tube([x, 0.13, z], [x, 0.032, z], 0.017, 0.016, 5, [0.62, 0.62, 0.62], { ...opts, ...t });
    at.tube([x, 0.032, z], [x, 0, z + 0.004], 0.019, 0.022, 5, SABOT, opts);
  }
  const queue = { partie: P.queue, pivot: [0.43, -0.25] };
  at.tube([0, 0.43, -0.25], [0, 0.36, -0.31], 0.022, 0.028, 5, CRIN, queue);
  at.tube([0, 0.36, -0.31], [0, 0.16, -0.32], 0.028, 0.008, 5, CRIN, queue);
  return at.fin();
}

/** Chien de berger (~0,26 u) : robe noire et blanche, oreilles mi-dressées, queue en panache. */
export function geometrieChien() {
  const at = atelier();
  const NOIR = rgb(0x24211f);
  const BLANC = rgb(0xefeae2);
  at.fuseau([
    { z: -0.13, y: 0.15, r: 0 }, { z: -0.12, y: 0.15, r: 0.045, ry: 0.05 }, { z: -0.02, y: 0.15, r: 0.052, ry: 0.058 },
    { z: 0.08, y: 0.16, r: 0.05, ry: 0.06 }, { z: 0.11, y: 0.165, r: 0 },
  ], 6, (dessus) => (dessus ? NOIR : BLANC));
  const tete = { partie: P.tete, pivot: [0.17, 0.08] };
  at.boule(0, 0.2, 0.11, 0.045, 0.05, 0.045, BLANC, tete); // poitrail et collerette
  at.boule(0, 0.235, 0.15, 0.038, 0.036, 0.042, NOIR, tete);
  at.boule(0, 0.222, 0.19, 0.02, 0.018, 0.03, BLANC, tete); // museau
  at.boule(0, 0.226, 0.218, 0.009, 0.008, 0.008, NOIR, tete); // truffe
  for (const c of [-1, 1]) {
    at.tri([c * 0.018, 0.262, 0.14], [c * 0.04, 0.3, 0.132], [c * 0.038, 0.258, 0.152], NOIR, tete);
    oeil(at, c, 0.03, 0.245, 0.172, 0.006, tete);
  }
  for (const [x, z, partie] of [[0.03, 0.07, P.avantG], [-0.03, 0.07, P.avantD], [0.03, -0.09, P.arriereG], [-0.03, -0.09, P.arriereD]]) {
    membre(at, x, 0.12, z, 0, 0.012, 0.01, BLANC, partie);
  }
  const queue = { partie: P.queue, pivot: [0.16, -0.12] };
  at.tube([0, 0.16, -0.12], [0, 0.12, -0.22], 0.016, 0.012, 4, NOIR, queue);
  at.tube([0, 0.12, -0.22], [0, 0.13, -0.27], 0.012, 0.004, 4, BLANC, queue);
  return at.fin();
}

/** Habitant (~0,37 u) : jambes, buste et bras de la couleur de l'habit, mains, tête, cheveux ou chapeau. */
export function geometrieHabitant(chapeau = false) {
  const at = atelier();
  const PEAU = rgb(0xe2b48c);
  const BAS = rgb(0x3a3a46);
  const SOULIER = rgb(0x2a211b);
  for (const [x, partie] of [[0.025, P.jambeG], [-0.025, P.jambeD]]) {
    const opts = { partie, pivot: [0.165, 0] };
    at.tube([x, 0.165, 0], [x, 0.022, 0], 0.019, 0.015, 5, BAS, opts);
    at.boite(x, 0.011, 0.012, 0.016, 0.011, 0.028, SOULIER, { ...opts, fond: true });
  }
  at.prisme(0, 0.15, 0, 0.295, 0.055, 0.045, 7, [1, 1, 1], { teinte: 1 });
  at.prisme(0, 0.295, 0, 0.305, 0.045, 0.02, 7, [1, 1, 1], { teinte: 1 }); // épaules
  for (const [x, partie] of [[0.058, P.brasG], [-0.058, P.brasD]]) {
    const opts = { partie, pivot: [0.285, 0] };
    at.tube([x, 0.285, 0], [x * 1.12, 0.18, 0.006], 0.015, 0.013, 5, [1, 1, 1], { ...opts, teinte: 1 });
    at.boule(x * 1.12, 0.168, 0.006, 0.013, 0.015, 0.013, PEAU, opts); // main
  }
  const tete = { partie: P.tete, pivot: [0.3, 0] };
  at.prisme(0, 0.3, 0, 0.318, 0.016, 0.016, 5, PEAU, tete); // cou
  at.boule(0, 0.345, 0.004, 0.034, 0.038, 0.034, PEAU, tete);
  if (chapeau) {
    at.prisme(0, 0.364, 0, 0.37, 0.068, 0.068, 9, rgb(0xd9b75e), { ...tete, fond: true });
    at.prisme(0, 0.37, 0, 0.4, 0.036, 0.028, 7, rgb(0xd9b75e), tete);
    at.prisme(0, 0.366, 0, 0.374, 0.0365, 0.0365, 7, rgb(0x7a3a2a), tete); // ruban
  } else {
    at.boule(0, 0.358, -0.006, 0.037, 0.032, 0.036, rgb(0x4a3424), tete);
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

const lisse = (u) => {
  const v = Math.min(1, Math.max(0, u));
  return v * v * (3 - 2 * v);
};
/** Angle de a vers b par le plus court chemin, à la fraction f. */
const versAngle = (a, b, f) => a + ((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) * f;

/** Allure de chaque espèce : foulée (u logiques par cycle de pas), tête baissée pour brouter (rad), bond du dos (u du monde). */
export const ALLURES = {
  mouton: { foulee: 0.085, broute: 1.25, bond: 0.008 },
  vache: { foulee: 0.13, broute: 1.2, bond: 0.01 },
  cheval: { foulee: 0.15, broute: 1.5, bond: 0.012 },
  chien: { foulee: 0.11, broute: 0.5, bond: 0.012 },
  habitant: { foulee: 0.09, broute: 0, bond: 0.008 },
};

/**
 * Bête qui broute puis change de place, sans jamais quitter sa case (campagne.js) : dans chaque cycle de D
 * secondes, elle broute tête basse en mâchant (55 %), relève la tête et regarde autour d'elle, se tourne
 * vers sa prochaine touffe, y va au pas (la phase du pas suit la distance : les sabots ne glissent pas),
 * puis rebaisse la tête.
 */
export function etatBete(b, t, E) {
  const al = ALLURES[b.espece] ?? ALLURES.mouton;
  const D = 10 + 7 * hacher(b.x, b.z, 110);
  const u = (t * b.vitesse + b.phase * 3) / D;
  const k = Math.floor(u);
  const f = u - k;
  const place = (n) => {
    const a = hacher(b.x + n, b.z, 111) * Math.PI * 2;
    const r = b.errance * Math.sqrt(hacher(b.x, b.z + n, 112));
    return [b.x + Math.cos(a) * r, b.z + Math.sin(a) * r];
  };
  const pm = place(k - 1);
  const p0 = place(k);
  const p1 = place(k + 1);
  const capDe = (a, c) => Math.atan2(c[0] - a[0], c[1] - a[1]);
  const c0 = Math.hypot(p0[0] - pm[0], p0[1] - pm[1]) > 1e-4 ? capDe(pm, p0) : b.phase;
  const c1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 1e-4 ? capDe(p0, p1) : c0;
  const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const mache = 0.05 * Math.sin(t * 5.5 + b.phase * 3);
  const regard = (amp) => amp * Math.sin(t * 0.9 + b.phase * 5) * Math.sin(t * 0.37 + b.phase);
  let x = p0[0];
  let z = p0[1];
  let cap = c0;
  let tete = al.broute + mache;
  let tourne = regard(0.12);
  let marche = 0;
  let phase = 0;
  if (f >= 0.55 && f < 0.68) {
    // relève la tête, regarde autour
    const s = lisse((f - 0.55) / 0.04);
    tete = (al.broute + mache) * (1 - s) - 0.12 * s;
    tourne = regard(0.12 + 0.55 * s);
  } else if (f >= 0.68 && f < 0.76) {
    // se tourne vers sa prochaine touffe en piétinant
    const s = lisse((f - 0.68) / 0.08);
    cap = versAngle(c0, c1, s);
    tete = -0.12 + 0.2 * s;
    tourne = regard(0.67) * (1 - s);
    marche = 0.35 * Math.sin(Math.PI * s);
    phase = s * Math.PI * 2;
  } else if (f >= 0.76 && f < 0.97) {
    // au pas, vers la touffe suivante
    const m = (f - 0.76) / 0.21;
    const s = lisse(m);
    x = p0[0] + (p1[0] - p0[0]) * s;
    z = p0[1] + (p1[1] - p0[1]) * s;
    cap = c1;
    marche = Math.min(1, Math.sin(Math.PI * m) * 1.8) * Math.min(1, L / (al.foulee * 0.5));
    phase = Math.PI * 2 + (L * s / al.foulee) * Math.PI * 2;
    tete = 0.08 + 0.05 * Math.sin(phase * 2) * marche;
    tourne = 0;
  } else if (f >= 0.97) {
    const s = lisse((f - 0.97) / 0.03);
    x = p1[0];
    z = p1[1];
    cap = c1;
    tete = 0.08 + (al.broute - 0.08) * s;
    tourne = 0;
  }
  const bond = al.bond * marche * (0.5 - 0.5 * Math.cos(phase * 2));
  return { x: x * E, z: z * E, cap, marche, phase, tete, tourne, bond };
}

/** Avance sur un tronçon de longueur Ls à la vitesse v, avec un démarrage et un arrêt en douceur (`rampe` s). */
function troncon(Ls, v, t, rampe = 0.8) {
  const tr = Math.min(rampe, Ls / v);
  const T = Ls / v + tr;
  if (t <= 0) return { s: 0, vit: 0, T };
  if (t < tr) return { s: (v * t * t) / (2 * tr), vit: (v * t) / tr, T };
  if (t < T - tr) return { s: (v * tr) / 2 + v * (t - tr), vit: v, T };
  if (t < T) {
    const u = T - t;
    return { s: Ls - (v * u * u) / (2 * tr), vit: (v * u) / tr, T };
  }
  return { s: Ls, vit: 0, T };
}

/**
 * Habitant qui fait l'aller-retour sur son trajet (arrondi aux coudes, campagne.js) : il démarre et s'arrête
 * en douceur (sa vitesse monte et descend, ses pas avec elle), fait une halte en chemin en regardant autour
 * de lui, puis au bout fait demi-tour en piétinant avant de repartir. Il tient sa droite (deux passants qui
 * se croisent ne se rentrent pas dedans). La phase du pas suit la distance : les pieds ne glissent pas.
 */
export function etatPassant(p, t, E) {
  const L = p.longueur;
  const v = p.vitesse;
  const Tp = 3 + 3 * hacher(L, p.phase, 113);
  const fm = 0.35 + 0.3 * hacher(p.phase, L, 114);
  const Th = L > 0.8 ? 1.5 + 2.5 * hacher(p.phase, p.vitesse, 115) : 0;
  const troncons = Th ? [fm * L, (1 - fm) * L] : [L];
  const durees = troncons.map((Ls) => troncon(Ls, v, 0).T);
  const jambe = durees.reduce((a, b) => a + b, 0) + Th + Tp;
  const C = 2 * jambe;
  const tau = (((t + p.phase / v) % C) + C) % C;
  const retour = tau >= jambe;
  let tj = retour ? tau - jambe : tau;
  // où en est-il sur cette jambe de l'aller-retour ?
  let d = 0;
  let vit = 0;
  let halte = false;
  let fin = -1; // 0 à 1 pendant la pause du bout
  for (let k = 0; k < troncons.length; k++) {
    if (tj < durees[k]) {
      const e = troncon(troncons[k], v, tj);
      d += e.s;
      vit = e.vit;
      tj = -1;
      break;
    }
    tj -= durees[k];
    d += troncons[k];
    if (k === 0 && Th) {
      if (tj < Th) {
        halte = true;
        tj = -1;
        break;
      }
      tj -= Th;
    }
  }
  if (tj >= 0) fin = Math.min(1, tj / Tp);
  d = Math.min(L, d);
  const s = retour ? L - d : d;
  const sens = retour ? -1 : 1;
  const ici = pointSurTrajet(p.points, L, s);
  const en = (ds) => pointSurTrajet(p.points, L, Math.min(L, Math.max(0, s + ds * sens)));
  const avant = en(0.06);
  const arriere = en(-0.06);
  let dx = avant.x - arriere.x;
  let dz = avant.z - arriere.z;
  // dans un virage serré, il ne serre plus sa droite (sinon il reculerait à l'intérieur du virage)
  const loinA = en(-0.18);
  const loinB = en(0.18);
  const ua = [ici.x - loinA.x, ici.z - loinA.z];
  const ub = [loinB.x - ici.x, loinB.z - ici.z];
  const la = Math.hypot(...ua);
  const lb = Math.hypot(...ub);
  const droit = la > 1e-6 && lb > 1e-6 ? lisse(((ua[0] * ub[0] + ua[1] * ub[1]) / (la * lb) + 0.2) / 1.15) : 1;
  // côté de la droite : selon la direction générale (lissée sur 0,36 u), pas celle du pas en cours
  let ox = loinB.x - loinA.x;
  let oz = loinB.z - loinA.z;
  if (Math.hypot(ox, oz) < 1e-6) {
    ox = dx;
    oz = dz;
  }
  if (Math.hypot(dx, dz) < 1e-5) {
    dx = ici.dx * sens;
    dz = ici.dz * sens;
  }
  let cap = Math.atan2(dx, dz);
  let marche = vit / v;
  let phase = ((d + (retour ? L : 0)) / ALLURES.habitant.foulee) * Math.PI * 2;
  if (fin >= 0) {
    // demi-tour au bout, en trois petits pas
    const u = lisse((fin - 0.2) / 0.45);
    cap = versAngle(cap, cap + Math.PI - 1e-3, u);
    marche = 0.45 * Math.sin(Math.PI * u);
    phase += u * Math.PI * 3;
  }
  // il tient sa droite, sauf aux deux bouts (seuil de sa porte)
  const l = Math.hypot(ox, oz) || 1;
  const droite = 0.024 * droit * lisse(Math.min(d, L - d) / 0.2);
  const x = ici.x - (oz / l) * droite;
  const z = ici.z + (ox / l) * droite;
  const regard = 0.6 * Math.sin(t * 0.8 + p.phase * 3) * Math.sin(t * 0.31 + p.phase);
  const tourne = halte || (fin >= 0 && (fin < 0.2 || fin > 0.7)) ? regard : 0;
  const bond = ALLURES.habitant.bond * marche * (0.5 - 0.5 * Math.cos(phase * 2));
  return { x: x * E, z: z * E, cap, marche, phase, tourne, bond };
}

/**
 * Chien de berger : il trotte en arc autour du troupeau, d'un bout à l'autre de son arc, s'arrête un moment
 * le nez vers les moutons, puis repart dans l'autre sens.
 */
export function etatChien(c, t, E) {
  const al = ALLURES.chien;
  const longueur = c.r * c.arc;
  const v = 0.16;
  const Tw = longueur / v;
  const Tp = 4 + 3 * hacher(c.x, c.z, 116);
  const C = 2 * (Tw + Tp);
  const tau = (((t + c.phase) % C) + C) % C;
  const retour = tau >= Tw + Tp;
  const tj = retour ? tau - Tw - Tp : tau;
  const m = Math.min(1, tj / Tw);
  const s = lisse(m);
  const a = c.a0 + c.arc * (retour ? 1 - s : s);
  const x = c.x + Math.cos(a) * c.r;
  const z = c.z + Math.sin(a) * c.r;
  const sens = retour ? -1 : 1;
  // tangente au cercle dans le sens de la course ; à l'arrêt, il se tourne vers le troupeau
  const capCourse = Math.atan2(-Math.sin(a) * sens, Math.cos(a) * sens);
  const capTroupeau = Math.atan2(c.x - x, c.z - z);
  const arret = tj >= Tw ? lisse((tj - Tw) / 1.2) : 0;
  const cap = versAngle(capCourse, capTroupeau, arret);
  const marche = tj < Tw ? Math.min(1, Math.sin(Math.PI * m) * 3) : 0;
  const phase = ((longueur * (retour ? 1 + s : s)) / al.foulee) * Math.PI * 2;
  return { x: x * E, z: z * E, cap, marche, phase, tete: -0.15 + 0.35 * arret, tourne: 0, bond: al.bond * marche * Math.abs(Math.sin(phase)) };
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

/** Robes : un pré n'a qu'une race de vaches (pie noire, pie rouge, normande ; ou unie : charolaise, limousine, aubrac). */
const RACES_VACHES = [{ pie: true, robe: 0x23201e }, { pie: true, robe: 0x8a4526 }, { pie: true, robe: 0x5b3a28 }, { pie: false, robe: 0xe9e0cf }, { pie: false, robe: 0xa65f34 }, { pie: false, robe: 0xc29a6c }];
const ROBES_CHEVAUX = [0x6a3e22, 0x8a5030, 0x2a2420, 0xb8b2a8, 0xc8a878, 0x5a3420];
const HABITS = [0x3f6aa0, 0xb0583f, 0x6a8a4a, 0xd8c8a6, 0x2e3e5a, 0xc8a040, 0x7a5a8a, 0x9a3a3a];

export function creerSystemeFaune() {
  const groupe = new THREE.Group();
  const uTemps = { value: 0 };
  const sortes = {
    moutons: { geo: geometrieMouton(), corps: { foulee: 0.5 }, cap: PLAFONDS_FAUNE.moutons, ombre: 0.14, espece: 'mouton' },
    vaches: { geo: geometrieVache(false), corps: { foulee: 0.42 }, cap: PLAFONDS_FAUNE.vaches, ombre: 0.24, espece: 'vache' },
    vachesPie: { geo: geometrieVache(true), corps: { foulee: 0.42 }, cap: PLAFONDS_FAUNE.vaches, ombre: 0.24, espece: 'vache' },
    chevaux: { geo: geometrieCheval(), corps: { foulee: 0.45 }, cap: PLAFONDS_FAUNE.chevaux, ombre: 0.24, espece: 'cheval' },
    chiens: { geo: geometrieChien(), corps: { foulee: 0.65 }, cap: PLAFONDS_FAUNE.chiens, ombre: 0.1, espece: 'chien' },
    passants: { geo: geometrieHabitant(false), corps: { foulee: 0.5 }, cap: PLAFONDS_FAUNE.passants, ombre: 0.07 },
    passantsChapeau: { geo: geometrieHabitant(true), corps: { foulee: 0.5 }, cap: PLAFONDS_FAUNE.passants, ombre: 0.07 },
    figurants: { geo: geometrieHabitant(false), corps: { foulee: 0.5 }, cap: PLAFONDS_FAUNE.figurants, ombre: 0.07 },
  };
  const BETES = ['moutons', 'vaches', 'vachesPie', 'chevaux'];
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
    etat = { campagne, E, yTerrain, amplitude, betes: { moutons: [], vaches: [], vachesPie: [], chevaux: [], chiens: [] }, passants: [[], []] };
    for (const b of campagne.animaux) {
      let sorte = 'chevaux';
      let robe = ROBES_CHEVAUX[Math.floor(hacher(b.x, b.z, 114) * ROBES_CHEVAUX.length)];
      if (b.espece === 'mouton') {
        sorte = 'moutons';
        robe = hacher(b.x, b.z, 114) < 0.09 ? 0x3e3834 : 0xffffff; // un mouton noir de temps en temps
      } else if (b.espece === 'vache') {
        // une race par pré
        const race = RACES_VACHES[Math.floor(hacher(b.champ, 3.7, 117) * RACES_VACHES.length)];
        sorte = race.pie ? 'vachesPie' : 'vaches';
        robe = race.robe;
      }
      if (etat.betes[sorte].length >= sortes[sorte].cap) continue;
      etat.betes[sorte].push({ ...b, robe });
    }
    for (const c of (campagne.chiens ?? []).slice(0, PLAFONDS_FAUNE.chiens)) etat.betes.chiens.push({ ...c, espece: 'chien', robe: 0xffffff });
    for (const p of campagne.passants) {
      const liste = etat.passants[p.chapeau ? 1 : 0];
      if (liste.length < PLAFONDS_FAUNE.passants) liste.push(p);
    }
    for (const nom of [...BETES, 'chiens']) {
      const liste = etat.betes[nom];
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
    sortes.figurants.anim.needsUpdate = true;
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
    // bêtes et chiens de berger
    for (const nom of [...BETES, 'chiens']) {
      const m = meshes[nom];
      const anim = sortes[nom].anim;
      etat.betes[nom].forEach((b, i) => {
        const s = nom === 'chiens' ? etatChien(b, temps, E) : etatBete(b, temps, E);
        const y = yTerrain(s.x / E, s.z / E) - 0.015;
        dummy.position.set(s.x, y + s.bond, s.z);
        dummy.rotation.set(0, s.cap, 0);
        dummy.scale.setScalar(nom === 'moutons' ? 0.94 + 0.14 * hacher(b.x, b.z, 116) : 0.96 + 0.08 * hacher(b.x, b.z, 116));
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        anim.setXYZW(i, s.tete, s.marche, s.phase, s.tourne);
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
        dummy.position.set(s.x, y + s.bond, s.z);
        dummy.rotation.set(0, s.cap, 0);
        dummy.scale.setScalar(dehors ? p.taille : 0.0001);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        anim.setXYZW(i, 0, s.marche, s.phase, s.tourne);
        if (!dehors) return;
        ombre(s.x, y, s.z, sortes[nom].ombre, s.cap, 1);
        if (nuit > 0.3 && p.noctambule && nLanternes < meshes.lanternes.instanceMatrix.count) {
          // lanterne à la main droite, qui balance au pas
          const bal = -Math.sin(s.phase - Math.PI / 2) * 0.03 * s.marche * p.taille;
          dummy.position.set(
            s.x - Math.cos(s.cap) * 0.066 * p.taille + Math.sin(s.cap) * bal,
            y + 0.15 * p.taille,
            s.z + Math.sin(s.cap) * 0.066 * p.taille + Math.cos(s.cap) * bal,
          );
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
    campagne.marche.badauds.slice(0, PLAFONDS_FAUNE.figurants).forEach((f, i) => {
      ombre(f.x * E, yTerrain(f.x, f.z) - 0.02, f.z * E, 0.07, f.cap, 1);
      // les clients regardent l'étal, puis leur voisin, de temps en temps
      sortes.figurants.anim.setXYZW(i, 0.12 * Math.max(0, Math.sin(temps * 0.5 + i * 2.1)), 0, 0, 0.5 * Math.sin(temps * 0.23 + i * 1.7) * Math.max(0, Math.sin(temps * 0.41 + i)));
    });
    if (meshes.figurants.count) sortes.figurants.anim.needsUpdate = true;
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
