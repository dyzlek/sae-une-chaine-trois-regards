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

export const PLAFONDS_FAUNE = {
  moutons: 80, vaches: 24, chevaux: 16, chiens: 3, passants: 40, figurants: 48, figurantsChapeau: 24,
  assis: 10, assisChapeau: 6, marchands: 6, enfants: 16, charrettes: 8, papillons: 36, oiseaux: 16, pecheurs: 8, dauphins: 6, baleines: 1,
};

const P = PARTIES;
const LAINE = rgb(0xf3eee2);
const LAINE_OMBRE = rgb(0xd2c9b6);
const SOMBRE = rgb(0x2f2a26);
const SABOT = rgb(0x26211d);
const ROSE = rgb(0xe0a49a);

/** Patte, jambe ou bras : un tube qui tourne autour de son articulation (hanche, épaule) ; sabot au bout. */
/** Patte (D-070) : cuisse puis canon, articulés au genou (à mi-hauteur, `GENOU_BETES`) ; le bas plie en marchant. */
function membre(at, x, yHaut, z, yBas, r0, r1, couleur, partie, { sabot = null, dz = 0 } = {}) {
  const opts = { partie, pivot: [yHaut, z] };
  const bas = { partie: partie + P.bas, pivot: [yHaut, z] };
  const yS = sabot ? yBas + 0.032 : yBas;
  const yG = yHaut * GENOU_BETES;
  const rG = r0 + (r1 - r0) * ((yHaut - yG) / (yHaut - yS));
  at.tube([x, yHaut, z], [x, yG, z + dz * 0.5], r0, rG, 5, couleur, opts);
  at.tube([x, yG, z + dz * 0.5], [x, yS, z + dz], rG, r1, 5, couleur, bas);
  if (sabot) at.tube([x, yS, z + dz], [x, yBas, z + dz + 0.004], r1 * 1.12, r1 * 1.25, 5, sabot, bas);
}
const GENOU_BETES = 0.5;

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
    const bas = { partie: partie + P.bas, pivot: [0.34, z] };
    at.tube([x, 0.34, z], [x, 0.17, z], 0.026, 0.019, 5, [1, 1, 1], { ...opts, ...t });
    at.tube([x, 0.17, z], [x, 0.13, z], 0.019, 0.017, 5, [1, 1, 1], { ...bas, ...t });
    at.tube([x, 0.13, z], [x, 0.032, z], 0.017, 0.016, 5, [0.62, 0.62, 0.62], { ...bas, ...t });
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

/** Corps d'un habitant : genou à 0,09 sur 0,165 de hanche, pli de 0,9 rad, buste qui tourne et se penche (D-070). */
const CORPS_HABITANT = { foulee: 0.5, genou: 0.545, plie: 0.9, buste: true };

/** Habitant (~0,37 u) : jambes, buste et bras de la couleur de l'habit, mains, tête, cheveux ou chapeau. */
export function geometrieHabitant(chapeau = false) {
  const at = atelier();
  const PEAU = rgb(0xe2b48c);
  const BAS = rgb(0x3a3a46);
  const SOULIER = rgb(0x2a211b);
  for (const [x, partie] of [[0.025, P.jambeG], [-0.025, P.jambeD]]) {
    const opts = { partie, pivot: [0.165, 0] };
    const bas = { partie: partie + P.bas, pivot: [0.165, 0] }; // tibia et soulier : ils plient au genou
    at.tube([x, 0.165, 0], [x, 0.09, 0], 0.019, 0.017, 5, BAS, opts);
    at.tube([x, 0.09, 0], [x, 0.022, 0], 0.017, 0.015, 5, BAS, bas);
    at.boite(x, 0.011, 0.012, 0.016, 0.011, 0.028, SOULIER, { ...bas, fond: true });
  }
  at.prisme(0, 0.15, 0, 0.295, 0.056, 0.049, 7, [1, 1, 1], { teinte: 1 });
  at.prisme(0, 0.295, 0, 0.307, 0.049, 0.022, 7, [1, 1, 1], { teinte: 1 }); // épaules
  for (const [x, partie] of [[0.049, P.brasG], [-0.049, P.brasD]]) {
    const opts = { partie, pivot: [0.285, 0] };
    at.tube([x, 0.286, 0], [x * 1.24, 0.18, 0.006], 0.016, 0.013, 5, [1, 1, 1], { ...opts, teinte: 1 });
    at.boule(x * 1.24, 0.168, 0.006, 0.013, 0.015, 0.013, PEAU, opts); // main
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

/** Habitant assis sur un banc (~0,26 u au-dessus de l'assise y = 0, pieds sur les pavés à y = −0,116), face à +z. */
export function geometrieAssis(chapeau = false) {
  const at = atelier();
  const PEAU = rgb(0xe2b48c);
  const BAS = rgb(0x3a3a46);
  const SOULIER = rgb(0x2a211b);
  // Assise et jambes pliées devant le banc (pieds posés sur la place)
  at.boite(0, 0.024, -0.004, 0.046, 0.024, 0.032, BAS, { fond: true });
  for (const x of [0.025, -0.025]) {
    at.tube([x, 0.026, 0.018], [x, 0.018, 0.082], 0.018, 0.016, 4, BAS);
    at.tube([x, 0.018, 0.082], [x, -0.098, 0.088], 0.016, 0.014, 4, BAS);
    at.boite(x, -0.106, 0.1, 0.015, 0.01, 0.024, SOULIER, { fond: true });
  }
  // Buste et bras articulés (peuvent gesticuler en bavardant sur le banc)
  at.prisme(0, 0.036, -0.008, 0.175, 0.054, 0.047, 7, [1, 1, 1], { teinte: 1 });
  at.prisme(0, 0.175, -0.008, 0.186, 0.047, 0.022, 7, [1, 1, 1], { teinte: 1 });
  for (const [x, partie] of [[0.047, P.brasG], [-0.047, P.brasD]]) {
    const opts = { partie, pivot: [0.165, -0.008] };
    at.tube([x, 0.168, -0.008], [x * 0.92, 0.082, 0.052], 0.015, 0.012, 4, [1, 1, 1], { ...opts, teinte: 1 });
    at.boule(x * 0.92, 0.072, 0.058, 0.012, 0.013, 0.012, PEAU, opts);
  }
  const tete = { partie: P.tete, pivot: [0.182, -0.006] };
  at.prisme(0, 0.182, -0.006, 0.198, 0.015, 0.015, 5, PEAU, tete);
  at.boule(0, 0.224, -0.002, 0.033, 0.036, 0.033, PEAU, tete);
  if (chapeau) {
    at.prisme(0, 0.242, -0.004, 0.248, 0.064, 0.064, 8, rgb(0xd9b75e), { ...tete, fond: true });
    at.prisme(0, 0.248, -0.004, 0.275, 0.034, 0.026, 6, rgb(0xd9b75e), tete);
  } else {
    at.boule(0, 0.236, -0.01, 0.035, 0.03, 0.034, rgb(0x4a3424), tete);
  }
  return at.fin();
}

/** Marchand (~0,38 u) : tunique teintée, tablier blanc d'artisan, béret, bras et tête articulés. */
export function geometrieMarchand() {
  const at = atelier();
  const PEAU = rgb(0xe2b48c);
  const BAS = rgb(0x36343c);
  const TABLIER = rgb(0xf4efe4);
  const BERET = rgb(0x3a2e28);
  for (const x of [0.025, -0.025]) {
    at.tube([x, 0.165, 0], [x, 0.015, 0], 0.019, 0.015, 5, BAS);
    at.boite(x, 0.01, 0.01, 0.016, 0.01, 0.026, rgb(0x261f1a), { fond: true });
  }
  at.prisme(0, 0.15, 0, 0.30, 0.057, 0.050, 7, [1, 1, 1], { teinte: 1 });
  // tablier blanc ajusté sur la taille et le haut du buste
  at.boite(0, 0.195, 0.044, 0.036, 0.048, 0.008, TABLIER);
  for (const [x, partie] of [[0.050, P.brasG], [-0.050, P.brasD]]) {
    const opts = { partie, pivot: [0.285, 0] };
    at.tube([x, 0.286, 0], [x * 1.16, 0.20, 0.045], 0.016, 0.013, 5, [1, 1, 1], { ...opts, teinte: 1 });
    at.boule(x * 1.16, 0.19, 0.055, 0.013, 0.014, 0.013, PEAU, opts);
  }
  const tete = { partie: P.tete, pivot: [0.3, 0] };
  at.prisme(0, 0.3, 0, 0.318, 0.016, 0.016, 5, PEAU, tete);
  at.boule(0, 0.345, 0.004, 0.034, 0.038, 0.034, PEAU, tete);
  at.prisme(0, 0.365, -0.004, 0.388, 0.048, 0.042, 7, BERET, { ...tete, fond: true }); // béret / toque
  return at.fin();
}

/**
 * Charretier (~0,39 u) : jambes articulées à genoux, chapeau de paille et bras tendus vers l'arrière
 * qui agrippent directement les deux brancards de la charrette (mains en [±0,068 ; 0,172 ; −0,025]).
 */
export function geometrieCharretier() {
  const at = atelier();
  const PEAU = rgb(0xe2b48c);
  const BAS = rgb(0x3a3a46);
  const SOULIER = rgb(0x2a211b);
  for (const [x, partie] of [[0.025, P.jambeG], [-0.025, P.jambeD]]) {
    const opts = { partie, pivot: [0.165, 0] };
    const bas = { partie: partie + P.bas, pivot: [0.165, 0] };
    at.tube([x, 0.165, 0], [x, 0.09, 0], 0.019, 0.017, 5, BAS, opts);
    at.tube([x, 0.09, 0], [x, 0.022, 0], 0.017, 0.015, 5, BAS, bas);
    at.boite(x, 0.011, 0.012, 0.016, 0.011, 0.028, SOULIER, { ...bas, fond: true });
  }
  at.prisme(0, 0.15, 0, 0.295, 0.056, 0.049, 7, [1, 1, 1], { teinte: 1 });
  at.prisme(0, 0.295, 0, 0.307, 0.049, 0.022, 7, [1, 1, 1], { teinte: 1 });
  // bras fixes sur le buste (ne lâchent jamais les brancards pendant la marche)
  for (const s of [-1, 1]) {
    at.tube([s * 0.049, 0.284, -0.002], [s * 0.068, 0.1745, -0.025], 0.016, 0.013, 5, [1, 1, 1], { teinte: 1 });
    at.boule(s * 0.068, 0.1745, -0.025, 0.014, 0.014, 0.014, PEAU); // main refermée sur la poignée
  }
  const tete = { partie: P.tete, pivot: [0.3, 0] };
  at.prisme(0, 0.3, 0, 0.318, 0.016, 0.016, 5, PEAU, tete);
  at.boule(0, 0.345, 0.004, 0.034, 0.038, 0.034, PEAU, tete);
  at.prisme(0, 0.364, 0, 0.37, 0.068, 0.068, 9, rgb(0xd9b75e), { ...tete, fond: true });
  at.prisme(0, 0.37, 0, 0.4, 0.036, 0.028, 7, rgb(0xd9b75e), tete);
  at.prisme(0, 0.366, 0, 0.374, 0.0365, 0.0365, 7, rgb(0x7a3a2a), tete);
  return at.fin();
}

/**
 * Charrette à bras en bois (~0,38 u de long, tournée vers +z) : plancher, ridelles à barreaux, essieu,
 * deux brancards vers l'avant (vers les mains du charretier) et chargement (sacs, tonneau, caisse teintée).
 * Les roues tournantes sont portées par `geometrieRoue()`.
 */
export function geometrieCharrette() {
  const at = atelier();
  const BOIS = rgb(0x88623d);
  const BOIS_SOMBRE = rgb(0x5c4026);
  const FER = rgb(0x303238);
  const SAC = rgb(0xd8c7a0);
  const TONNEAU = rgb(0x744b2c);
  // essieu métallique à y = 0,095
  at.tube([-0.155, 0.095, -0.02], [0.155, 0.095, -0.02], 0.011, 0.011, 5, FER);
  // plancher de la caisse
  at.boite(0, 0.115, -0.02, 0.115, 0.014, 0.16, BOIS, { fond: true });
  // ridelles gauche, droite et arrière (montants + lisses)
  for (const s of [-1, 1]) {
    at.boite(s * 0.112, 0.175, -0.02, 0.008, 0.012, 0.165, BOIS_SOMBRE);
    at.boite(s * 0.112, 0.225, -0.02, 0.008, 0.012, 0.165, BOIS);
    for (const z of [-0.16, -0.02, 0.12]) at.boite(s * 0.112, 0.175, z, 0.01, 0.06, 0.01, BOIS_SOMBRE);
    // brancards qui s'étirent vers l'avant (+z) jusque dans les mains du charretier (z = +0,31)
    at.tube([s * 0.088, 0.115, 0.11], [s * 0.068, 0.172, 0.325], 0.011, 0.009, 4, BOIS_SOMBRE);
  }
  at.boite(0, 0.175, -0.175, 0.115, 0.055, 0.01, BOIS); // panneau arrière
  at.boite(0, 0.155, 0.135, 0.115, 0.035, 0.01, BOIS); // panneau avant bas
  // chargement varié : sacs de farine/grain, tonneau et caisse colorée (teinte de l'instance)
  at.boule(-0.045, 0.185, -0.075, 0.055, 0.052, 0.068, SAC);
  at.boule(0.045, 0.18, -0.08, 0.05, 0.048, 0.064, rgb(0xcab68a));
  at.prisme(-0.04, 0.13, 0.05, 0.255, 0.048, 0.044, 7, TONNEAU);
  at.boite(0.05, 0.175, 0.055, 0.048, 0.046, 0.055, [1, 1, 1], { teinte: 1 }); // caisse / bâche teintée
  return at.fin();
}

/** Roue à rayons de charrette (rayon 0,095 u, axe x), centrée sur l'essieu (0, 0, 0). */
export const RAYON_ROUE = 0.095;
export function geometrieRoue() {
  const at = atelier();
  const BOIS = rgb(0x6c4c2e);
  const FER = rgb(0x3a3c42);
  const R = RAYON_ROUE;
  const n = 8;
  // jante en 8 segments (bois + bandage fer)
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2;
    const a1 = ((k + 1) / n) * Math.PI * 2;
    const p0 = [0, Math.sin(a0) * R, Math.cos(a0) * R];
    const p1 = [0, Math.sin(a1) * R, Math.cos(a1) * R];
    at.tube(p0, p1, 0.012, 0.012, 4, FER);
  }
  // quatre diamètres (8 rayons) et moyeu
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI;
    at.tube([0, -Math.sin(a) * R * 0.94, -Math.cos(a) * R * 0.94], [0, Math.sin(a) * R * 0.94, Math.cos(a) * R * 0.94], 0.006, 0.006, 3, BOIS);
  }
  at.tube([-0.02, 0, 0], [0.02, 0, 0], 0.02, 0.02, 6, BOIS);
  return at.fin();
}

/** Papillon (~0,075 u d'envergure) : ailes teintées en V (le battement est animé par l'échelle/roulis). */
export function geometriePapillon() {
  const at = atelier();
  const CORPS = rgb(0x2a2420);
  at.tube([0, 0, -0.02], [0, 0, 0.022], 0.004, 0.003, 3, CORPS);
  for (const s of [-1, 1]) {
    at.tri([0, 0, 0.014], [s * 0.038, 0.024, 0.024], [s * 0.026, 0.012, -0.004], [1, 1, 1], { teinte: 1 });
    at.tri([0, 0, -0.002], [s * 0.028, 0.014, -0.002], [s * 0.018, 0.008, -0.024], [0.88, 0.88, 0.88], { teinte: 1 });
  }
  return at.fin();
}

/** Petit oiseau / pigeon de la place (~0,07 u) : corps gris-bleu, tête, queue, bec et deux petites pattes posées. */
export function geometrieOiseau() {
  const at = atelier();
  const PLUME = rgb(0x8896a4);
  const SOMBRE = rgb(0x525d68);
  const BEC = rgb(0xd99b38);
  const PATTE = rgb(0xc77746);
  // deux petites pattes ancrées à y = 0 (l'oiseau ne flotte plus au-dessus des pavés)
  for (const s of [-1, 1]) {
    at.tube([s * 0.008, 0.02, 0.001], [s * 0.008, 0.001, 0.002], 0.0028, 0.0022, 3, PATTE);
    at.tube([s * 0.008, 0.002, -0.003], [s * 0.008, 0.002, 0.011], 0.0022, 0.0018, 3, PATTE);
  }
  at.boule(0, 0.032, 0, 0.018, 0.02, 0.03, PLUME);
  at.boule(0, 0.052, 0.022, 0.013, 0.014, 0.014, SOMBRE);
  at.tri([0, 0.054, 0.034], [0.005, 0.048, 0.034], [0, 0.048, 0.046], BEC);
  at.tri([0, 0.054, 0.034], [-0.005, 0.048, 0.034], [0, 0.048, 0.046], BEC);
  at.tri([-0.01, 0.032, -0.024], [0.01, 0.032, -0.024], [0, 0.024, -0.054], SOMBRE);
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
  at.prisme(0, 0.06, -0.02, 0.2, 0.05, 0.044, 6, CIRE);
  at.tube([0.042, 0.18, -0.01], [0.024, 0.12, 0.1], 0.013, 0.012, 4, CIRE);
  at.tube([-0.042, 0.18, -0.01], [-0.018, 0.12, 0.1], 0.013, 0.012, 4, CIRE);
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

/**
 * Taille de chaque espèce dans la scène, à l'échelle des habitants (0,385 u ≈ 1,75 m, D-070) : mouton ~80 cm
 * au dos, vache ~1,4 m au garrot, cheval ~1,6 m, chien ~55 cm.
 */
export const TAILLES = { mouton: 0.6, vache: 0.72, cheval: 0.8, chien: 0.55, habitant: 1 };
/** Allure de chaque espèce : foulée (u logiques par cycle de pas), tête baissée pour brouter (rad), bond du dos (u du monde). */
export const ALLURES = {
  mouton: { foulee: 0.085 * TAILLES.mouton, broute: 1.25, bond: 0.008 * TAILLES.mouton },
  vache: { foulee: 0.13 * TAILLES.vache, broute: 1.2, bond: 0.01 * TAILLES.vache },
  cheval: { foulee: 0.15 * TAILLES.cheval, broute: 1.5, bond: 0.012 * TAILLES.cheval },
  chien: { foulee: 0.11 * TAILLES.chien, broute: 0.5, bond: 0.012 * TAILLES.chien },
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

/** Écart voulu entre deux habitants (u logiques, centre à centre : ~0,26 dans le monde ; épaules à 0,045). */
export const ESPACE_PERSONNEL = 0.075;

/**
 * Foule (D-070) : les habitants ne se touchent plus. Chacun garde son horaire (`etatPassant`), mais le suit
 * avec sa propre horloge :
 * - derrière quelqu'un qui va dans le même sens, il règle son pas sur lui (jusqu'à s'arrêter s'il le faut) ;
 * - face à quelqu'un qui vient vers lui ou qui se tient sur son chemin, il s'écarte du côté libre (sa droite
 *   quand on se croise) et ralentit un peu ;
 * - deux habitants trop proches (au même but, par exemple) se décalent l'un de l'autre.
 * Les cibles se calculent sur les positions de l'horaire (sans les écarts), puis allure et écarts les suivent
 * en douceur : pas de va-et-vient, rien ne saute. Un retard pris ne se rattrape pas : l'horaire est cyclique.
 */
export function creerFoule(passants) {
  const n = passants.length;
  const horloge = new Float64Array(n);
  const allure = new Float64Array(n).fill(1);
  const ox = new Float64Array(n);
  const oz = new Float64Array(n);
  const cible = new Float64Array(n);
  const patience = new Float64Array(n); // temps passé à attendre
  let attend = new Int32Array(n).fill(-1); // qui chacun attend (image précédente)
  let attendNouveau = new Int32Array(n).fill(-1);
  const tx = new Float64Array(n);
  const tz = new Float64Array(n);
  const bx = new Float64Array(n);
  const bz = new Float64Array(n);
  const px = new Float64Array(n); // où l'horaire le mènera dans 1 s (on anticipe : les écarts se prennent en douceur)
  const pz = new Float64Array(n);
  const etats = new Array(n);
  let avant = null;
  const D = ESPACE_PERSONNEL;
  const VUE = 0.3;
  /** a réagit à b (dx, dz : de a vers b). */
  const gener = (a, b, dx, dz) => {
    const ea = etats[a];
    const eb = etats[b];
    if (ea.marche < 0.05) return;
    const fx = Math.sin(ea.cap);
    const fz = Math.cos(ea.cap);
    const devant = dx * fx + dz * fz;
    if (devant <= -0.06) return; // déjà dépassé
    const enFace = devant > 0.005;
    const cote = dx * -fz + dz * fx; // > 0 : b est à sa droite
    if (Math.abs(cote) > D * 1.2) return;
    const gx = Math.sin(eb.cap);
    const gz = Math.cos(eb.cap);
    const meme = fx * gx + fz * gz;
    // deux qui s'attendent l'un l'autre depuis plus de 1,5 s : le premier des deux repart (et contourne l'autre)
    const garde = (marge, dist = devant) => {
      if (attend[b] === a && patience[a] > 1.5 && a < b) return 0.6;
      const g = Math.min(1, Math.max(0, (dist - marge) / 0.1));
      if (g < 0.3 && g < cible[a]) attendNouveau[a] = b;
      return g;
    };
    if (meme > 0.3) {
      // il suit quelqu'un : il garde ses distances (et s'arrête si l'autre s'arrête). Deux qui convergent se
      // voient chacun « devant » : seul celui qui est derrière cède (sinon ils s'attendraient sans fin).
      const devantAutre = -(dx * gx + dz * gz);
      const derriere = eb.marche < 0.3 || devant > devantAutre + 1e-4 || (Math.abs(devant - devantAutre) <= 1e-4 && a < b);
      if (enFace && derriere) cible[a] = Math.min(cible[a], garde(D * 1.15));
      return;
    }
    if (!enFace) return;
    const croise = fx * gz - fz * gx;
    if (eb.marche >= 0.3 && meme > -0.6 && Math.abs(croise) > 0.3) {
      // chemins qui se croisent (à un carrefour) : le plus loin du point de rencontre attend que l'autre passe
      const sa = (dx * gz - dz * gx) / croise; // distance de a au point de rencontre
      const sb = (dx * fz - dz * fx) / croise; // distance de b au point de rencontre
      if (sa > 0 && sb > -D && (sa > sb + 1e-4 || (Math.abs(sa - sb) <= 1e-4 && a < b))) {
        cible[a] = Math.min(cible[a], garde(D * 1.1, sa));
        return;
      }
    }
    if (eb.marche < 0.3) {
      // quelqu'un se tient sur son chemin : il s'arrête avant lui, le temps qu'il reparte
      cible[a] = Math.min(cible[a], garde(D * 1.1));
    } else if (meme < -0.3) {
      // de face : il ne passe que si l'écart de côté suffit ; sinon il attend le temps de s'écarter
      const ok = Math.min(1, Math.max(0, (Math.abs(cote) - 0.035) / 0.02));
      cible[a] = Math.min(cible[a], Math.max(ok * (0.55 + 0.45 * garde(D)), garde(D * 0.9)));
    } else {
      // il croise quelqu'un : il ralentit un peu
      cible[a] = Math.min(cible[a], 0.55 + 0.45 * garde(D));
    }
  };
  return {
    etats,
    /**
     * Un pas de la foule au temps `temps` (s) ; `dehors(i)` dit si l'habitant i est sorti ;
     * `obstaclesMobiles` (charrettes : [{ x, z, cap, r }]) font céder le passage aux piétons.
     */
    pas(temps, E, dehors = null, obstaclesMobiles = []) {
      let dt = avant === null ? 0 : temps - avant;
      if (avant === null || dt < 0 || dt > 1) {
        // premier pas, ou retour d'un onglet resté caché : on recale les horloges sans rien éviter
        for (let i = 0; i < n; i++) horloge[i] = avant === null ? temps : horloge[i] + Math.max(0, dt);
        dt = 0;
      }
      avant = temps;
      attendNouveau.fill(-1);
      for (let i = 0; i < n; i++) {
        etats[i] = etatPassant(passants[i], horloge[i], E);
        bx[i] = etats[i].x / E;
        bz[i] = etats[i].z / E;
        const plus = etatPassant(passants[i], horloge[i] + 1, E); // où il veut aller, même s'il attend
        px[i] = plus.x / E;
        pz[i] = plus.z / E;
        cible[i] = 1;
        tx[i] = 0;
        tz[i] = 0;
      }
      for (let i = 0; i < n; i++) {
        if (dehors && !dehors(i)) continue;
        for (let j = i + 1; j < n; j++) {
          if (dehors && !dehors(j)) continue;
          // Écart (D-070) : où les deux horaires passeront le plus près l'un de l'autre dans la seconde qui vient.
          // Sa grandeur se lit sur les horaires ; sa direction sur les positions réelles (écarts compris),
          // perpendiculaire au mouvement de l'un par rapport à l'autre : la même pour les deux (ils s'écartent
          // chacun de son côté), et qui ne se retourne pas quand ils se dépassent.
          const rx = bx[j] - bx[i];
          const rz = bz[j] - bz[i];
          const wx = px[j] - bx[j] - (px[i] - bx[i]);
          const wz = pz[j] - bz[j] - (pz[i] - bz[i]);
          const w2 = wx * wx + wz * wz;
          // l'un derrière l'autre dans le même sens : seul compte l'écart présent (celui de derrière ralentit)
          const memeSens = Math.sin(etats[i].cap) * Math.sin(etats[j].cap) + Math.cos(etats[i].cap) * Math.cos(etats[j].cap) > 0.3;
          const tc = w2 > 1e-8 && !memeSens ? Math.min(1, Math.max(0, -(rx * wx + rz * wz) / w2)) : 0;
          const proche = Math.min(Math.hypot(rx, rz), Math.hypot(rx + wx * tc, rz + wz * tc));
          const dx = bx[j] + ox[j] - bx[i] - ox[i];
          const dz = bz[j] + oz[j] - bz[i] - oz[i];
          if (Math.min(proche, Math.hypot(dx, dz)) > VUE) continue;
          if (proche < D * 1.5) {
            let ux = dx + wx * tc;
            let uz = dz + wz * tc;
            let r = Math.hypot(ux, uz);
            if (r < 1e-4) {
              if (w2 > 1e-8) {
                ux = -wz;
                uz = wx;
              } else {
                const a = hacher(i, j, 117) * Math.PI * 2;
                ux = Math.cos(a);
                uz = Math.sin(a);
              }
              r = Math.hypot(ux, uz);
            }
            ux /= r;
            uz /= r;
            const k = (D - proche * (2 / 3)) * 0.55 * lisse((D * 1.5 - proche) / (D * 0.5)) * (1 - 0.5 * tc);
            tx[i] -= ux * k;
            tz[i] -= uz * k;
            tx[j] += ux * k;
            tz[j] += uz * k;
          }
          gener(i, j, dx, dz);
          gener(j, i, -dx, -dz);
        }
      }
      [attend, attendNouveau] = [attendNouveau, attend];
      // les piétons laissent la place aux charrettes qui traversent la rue
      if (obstaclesMobiles.length) {
        for (let i = 0; i < n; i++) {
          if (dehors && !dehors(i)) continue;
          const ix = bx[i] + ox[i];
          const iz = bz[i] + oz[i];
          for (const ch of obstaclesMobiles) {
            const dx = ch.x - ix;
            const dz = ch.z - iz;
            const dist = Math.hypot(dx, dz);
            const R = (ch.r ?? 0.065) + D * 1.15;
            if (dist >= R * 1.8) continue;
            // s'écarte sur le côté de la charrette et ralentit si elle arrive devant
            const cx = Math.sin(ch.cap);
            const cz = Math.cos(ch.cap);
            const cote = (ix - ch.x) * -cz + (iz - ch.z) * cx >= 0 ? 1 : -1;
            const f = lisse((R * 1.8 - dist) / (R * 0.9));
            tx[i] += -cz * cote * 0.045 * f;
            tz[i] += cx * cote * 0.045 * f;
            const fx = Math.sin(etats[i].cap);
            const fz = Math.cos(etats[i].cap);
            if (dx * fx + dz * fz > 0 && dist < R * 1.25) cible[i] = Math.min(cible[i], Math.max(0.15, (dist - R * 0.7) / (R * 0.55)));
          }
        }
      }
      for (let i = 0; i < n; i++) {
        const l = Math.hypot(tx[i], tz[i]);
        if (l > 0.05) {
          tx[i] *= 0.05 / l;
          tz[i] *= 0.05 / l;
        }
        // on freine plus vite qu'on ne repart ; un écart se prend et se rend en ~0,5 s
        const ka = 1 - Math.exp(-dt * (cible[i] < allure[i] ? 4 : 1.5));
        const ko = 1 - Math.exp(-dt * 3);
        allure[i] += (cible[i] - allure[i]) * ka;
        patience[i] = attendNouveau[i] >= 0 && attendNouveau[i] === attend[i] ? patience[i] + dt : 0;
        ox[i] += (tx[i] - ox[i]) * ko;
        oz[i] += (tz[i] - oz[i]) * ko;
        horloge[i] += dt * allure[i];
        const e = etats[i];
        e.x += ox[i] * E;
        e.z += oz[i] * E;
        e.marche *= allure[i];
      }
      return etats;
    },
  };
}

/**
 * Charrette à bras et son charretier : aller-retour doux le long des rues de la ville ou du village, avec
 * haltes de livraison aux deux bouts et demi-tour posé. Renvoie la position de la charrette, celle du
 * charretier juste devant entre les brancards, la vitesse de pas et l'angle exact de rotation des roues.
 */
export function etatCharrette(ch, t, E) {
  const L = ch.longueur;
  const v = ch.vitesse;
  const Tp = 4.2 + 2.5 * hacher(L, ch.phase, 151);
  const tr = troncon(L, v, 0, 1.1);
  const jambe = tr.T + Tp;
  const C = 2 * jambe;
  const tau = (((t + ch.phase / v) % C) + C) % C;
  const retour = tau >= jambe;
  const tj = retour ? tau - jambe : tau;
  let d = L;
  let vit = 0;
  let fin = -1;
  if (tj < tr.T) {
    const e = troncon(L, v, tj, 1.1);
    d = e.s;
    vit = e.vit;
  } else {
    fin = Math.min(1, (tj - tr.T) / Tp);
  }
  const s = retour ? L - d : d;
  const sens = retour ? -1 : 1;
  const ici = pointSurTrajet(ch.points, L, s);
  const en = (ds) => pointSurTrajet(ch.points, L, Math.min(L, Math.max(0, s + ds * sens)));
  const avant = en(0.08);
  const arriere = en(-0.08);
  let dx = avant.x - arriere.x;
  let dz = avant.z - arriere.z;
  if (Math.hypot(dx, dz) < 1e-5) {
    dx = ici.dx * sens;
    dz = ici.dz * sens;
  }
  let cap = Math.atan2(dx, dz);
  let marche = vit / v;
  const distTot = d + (retour ? L : 0);
  let phase = (distTot / ALLURES.habitant.foulee) * Math.PI * 2;
  if (fin >= 0) {
    const u = lisse((fin - 0.25) / 0.5);
    cap = versAngle(cap, cap + Math.PI - 1e-3, u);
    marche = 0.35 * Math.sin(Math.PI * u);
    phase += u * Math.PI * 2.5;
  }
  // charretier placé à distance physique fixe (0,335 u monde) devant le centre de la charrette,
  // quelle que soit l'échelle E du monde : ses mains (z = −0,025) tiennent exactement les brancards (z = +0,31)
  const sepLog = E > 1.5 ? 0.335 / E : 0.1;
  const cx = ici.x - Math.sin(cap) * sepLog * 0.28;
  const cz = ici.z - Math.cos(cap) * sepLog * 0.28;
  const hx = cx + Math.sin(cap) * sepLog;
  const hz = cz + Math.cos(cap) * sepLog;
  const angleRoue = (distTot * E) / RAYON_ROUE;
  const bond = ALLURES.habitant.bond * 0.85 * marche * (0.5 - 0.5 * Math.cos(phase * 2));
  return {
    x: cx * E, z: cz * E, lx: cx, lz: cz,
    hx: hx * E, hz: hz * E, hlx: hx, hlz: hz,
    cap, marche, phase, angleRoue, bond,
  };
}

/**
 * Flâneur de la place du marché (D-078) : circule d'étal en étal et autour de la fontaine par arcs polaires
 * (sans jamais traverser le bassin central), s'arrête pour regarder les étals ou bavarder puis repart en douceur.
 */
export function etatFlaneur(f, t, E) {
  const arrets = f.arrets;
  if (!arrets || arrets.length < 2 || !f.centre) {
    return { x: f.x * E, z: f.z * E, lx: f.x, lz: f.z, cap: f.cap, marche: 0, phase: 0, bond: 0, tete: 0, tourne: 0 };
  }
  const [cx, cz] = f.centre;
  const n = arrets.length;
  const dureeEtape = 7.4 + 2.4 * hacher(f.x, f.z, 161);
  const C = dureeEtape * n;
  const tau = (((t + (f.phase ?? 0)) % C) + C) % C;
  const idx = Math.floor(tau / dureeEtape);
  const tj = tau - idx * dureeEtape;
  const A = arrets[idx];
  const B = arrets[(idx + 1) % n];

  const aA = Math.atan2(A.z - cz, A.x - cx);
  const rA = Math.max(0.148, Math.hypot(A.x - cx, A.z - cz));
  const aB = Math.atan2(B.z - cz, B.x - cx);
  const rB = Math.max(0.148, Math.hypot(B.x - cx, B.z - cz));
  const dA = Math.atan2(Math.sin(aB - aA), Math.cos(aB - aA));
  const distArc = Math.hypot(dA * ((rA + rB) * 0.5), rB - rA);
  const v = f.vitesse ?? 0.062;
  const tMarche = Math.min(dureeEtape * 0.56, Math.max(1.4, distArc / v));
  const tPause = dureeEtape - tMarche;

  let lx = A.x;
  let lz = A.z;
  let cap = A.cap;
  let marche = 0;
  let phase = idx * 14;
  let tete = 0;
  let tourne = 0;

  const ptArc = (s) => {
    const ang = aA + dA * s;
    // léger écartement au milieu de l'arc pour contourner confortablement la fontaine centrale
    const r = Math.max(0.152, rA + (rB - rA) * s + 0.025 * Math.sin(Math.PI * s));
    return [cx + Math.cos(ang) * r, cz + Math.sin(ang) * r];
  };

  if (tj < tMarche) {
    const u = tj / tMarche;
    const s = u * u * (3 - 2 * u);
    const vit = 6 * u * (1 - u);
    [lx, lz] = ptArc(s);
    const [nx, nz] = ptArc(Math.min(1, s + 0.04));
    const [px, pz] = ptArc(Math.max(0, s - 0.04));
    cap = Math.atan2(nx - px, nz - pz);
    marche = Math.min(1, vit * 0.82);
    phase += ((distArc * s) / ALLURES.habitant.foulee) * Math.PI * 2;
    tourne = 0.22 * Math.sin(t * 0.9 + (f.phase ?? 0));
  } else {
    lx = B.x;
    lz = B.z;
    const tp = (tj - tMarche) / Math.max(0.1, tPause);
    const [ax0, az0] = ptArc(0.95);
    const capArr = Math.atan2(B.x - ax0, B.z - az0);
    const C2 = arrets[(idx + 2) % n];
    const dA2 = Math.atan2(Math.sin(Math.atan2(C2.z - cz, C2.x - cx) - aB), Math.cos(Math.atan2(C2.z - cz, C2.x - cx) - aB));
    const capDep = Math.atan2(-Math.sin(aB) * dA2, Math.cos(aB) * dA2);
    if (tp < 0.16) {
      const u = lisse(tp / 0.16);
      cap = versAngle(capArr, B.cap, u);
      marche = 0.28 * Math.sin(Math.PI * u);
      phase += u * Math.PI * 1.4;
    } else if (tp > 0.84) {
      const u = lisse((tp - 0.84) / 0.16);
      cap = versAngle(B.cap, capDep, u);
      marche = 0.28 * Math.sin(Math.PI * u);
      phase += u * Math.PI * 1.4;
    } else {
      cap = B.cap;
      // Regarde les étals / discute avec le marchand ou observe la fontaine
      tete = 0.14 * Math.sin(t * 2.8 + (f.phase ?? 0));
      tourne = 0.42 * Math.sin(t * 1.15 + (f.phase ?? 0));
      marche = B.role === 'etal' ? 0.14 * Math.max(0, Math.sin(t * 2.4 + (f.phase ?? 0))) : 0;
    }
  }
  const bond = ALLURES.habitant.bond * 0.9 * marche * (0.5 - 0.5 * Math.cos(phase * 2));
  return { x: lx * E, z: lz * E, lx, lz, cap, marche, phase, bond, tete, tourne };
}

/**
 * Enfant qui joue en ronde dans l'herbe : alterne une course joyeuse mais calme (profil trapézoïdal lissé,
 * zéro dérive avec le temps) et une pause tournée vers ses camarades avant de repartir dans l'autre sens.
 */
export function etatEnfant(en, t, E) {
  const r = en.r;
  const L = Math.max(0.28, 2 * Math.PI * r * (0.85 + 0.25 * hacher(en.cx, en.cz, 139)));
  const v = 0.072; // trot d'enfant naturel (~0,24 u/s monde)
  const tr = troncon(L, v, 0, 1.1);
  const Tp = 4.2 + 2.0 * hacher(en.cx, en.cz, 140);
  const jambe = tr.T + Tp;
  const tempsDecale = t + en.phase;
  const cycle = Math.floor(tempsDecale / jambe);
  const tj = tempsDecale - cycle * jambe;
  const sens = (cycle & 1) === 0 ? 1 : -1;

  let d = L;
  let marche = 0;
  let fin = -1;
  if (tj < tr.T) {
    const e = troncon(L, v, tj, 1.1);
    d = e.s;
    marche = e.vit / v;
  } else {
    fin = Math.min(1, (tj - tr.T) / Tp);
  }

  const posAng = (sens > 0 ? d : L - d) / r;
  const ang = posAng + (en.idx / en.total) * Math.PI * 2;
  const point = (a) => {
    const rEff = r * (0.94 + 0.06 * Math.sin(a * 2 + en.idx * 2.1));
    return [en.cx + Math.cos(a) * rEff, en.cz + Math.sin(a) * rEff];
  };
  const [lx, lz] = point(ang);
  const tangente = (s) => {
    const pAv = point(ang + 0.025 * s);
    const pAr = point(ang - 0.025 * s);
    return Math.atan2(pAv[0] - pAr[0], pAv[1] - pAr[1]);
  };
  let cap = tangente(sens);
  let tourne = 0.12 * Math.sin(ang * 2 + en.idx);
  let tete = -0.04;
  const distTot = cycle * L + d;
  let phase = (distTot / 0.074) * Math.PI * 2 + en.idx * 1.4;
  let bond = 0.011 * marche * (0.5 - 0.5 * Math.cos(phase * 2));

  if (fin >= 0) {
    const capCentre = Math.atan2(en.cx - lx, en.cz - lz);
    const capSuiv = tangente(-sens);
    if (fin < 0.22) {
      const u = lisse(fin / 0.22);
      cap = versAngle(cap, capCentre, u);
      marche = 0.22 * Math.sin(Math.PI * u);
      phase += u * Math.PI * 1.2;
    } else if (fin > 0.78) {
      const u = lisse((fin - 0.78) / 0.22);
      cap = versAngle(capCentre, capSuiv, u);
      marche = 0.22 * Math.sin(Math.PI * u);
      phase += u * Math.PI * 1.2;
    } else {
      cap = capCentre;
      tourne = 0.28 * Math.sin(t * 1.3 + en.idx * 2.3);
      tete = 0.08 * Math.sin(t * 2.4 + en.idx);
      const saut = Math.max(0, Math.sin(t * 1.8 + en.idx * 1.9) - 0.85) / 0.15;
      bond = 0.014 * saut * saut;
    }
  }
  return { x: lx * E, z: lz * E, lx, lz, cap, marche, phase, bond, tete, tourne };
}

/**
 * Chien de berger : il trotte en arc autour du troupeau, d'un bout à l'autre de son arc, s'arrête un moment
 * le nez vers les moutons, puis repart dans l'autre sens.
 */
export function etatChien(c, t, E) {
  const al = ALLURES.chien;
  const longueur = c.r * c.arc;
  const v = 0.12;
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
const HABITS_ENFANTS = [0xd95642, 0x4586c6, 0xe8b638, 0x67a854, 0xb662a4, 0xe27c38, 0x4aa69e, 0xd46a88];
const COULEURS_CHARGEMENT = [0xc8553d, 0x3d7aa8, 0x5c9648, 0xdca83d];
const COULEURS_PAPILLONS = [0xf7dc52, 0xf6f3ea, 0x7cc8f0, 0xf29544, 0xe88ac4];

export function creerSystemeFaune() {
  const groupe = new THREE.Group();
  const uTemps = { value: 0 };
  const sortes = {
    moutons: { geo: geometrieMouton(), corps: { foulee: 0.5, genou: GENOU_BETES, plie: 0.7 }, cap: PLAFONDS_FAUNE.moutons, ombre: 0.14, espece: 'mouton' },
    vaches: { geo: geometrieVache(false), corps: { foulee: 0.42, genou: GENOU_BETES, plie: 0.6 }, cap: PLAFONDS_FAUNE.vaches, ombre: 0.24, espece: 'vache' },
    vachesPie: { geo: geometrieVache(true), corps: { foulee: 0.42, genou: GENOU_BETES, plie: 0.6 }, cap: PLAFONDS_FAUNE.vaches, ombre: 0.24, espece: 'vache' },
    chevaux: { geo: geometrieCheval(), corps: { foulee: 0.45, genou: 0.5, plie: 0.75 }, cap: PLAFONDS_FAUNE.chevaux, ombre: 0.24, espece: 'cheval' },
    chiens: { geo: geometrieChien(), corps: { foulee: 0.65, genou: GENOU_BETES, plie: 0.8 }, cap: PLAFONDS_FAUNE.chiens, ombre: 0.1, espece: 'chien' },
    passants: { geo: geometrieHabitant(false), corps: CORPS_HABITANT, cap: PLAFONDS_FAUNE.passants, ombre: 0.07 },
    passantsChapeau: { geo: geometrieHabitant(true), corps: CORPS_HABITANT, cap: PLAFONDS_FAUNE.passants, ombre: 0.07 },
    figurants: { geo: geometrieHabitant(false), corps: CORPS_HABITANT, cap: PLAFONDS_FAUNE.figurants, ombre: 0.07 },
    figurantsChapeau: { geo: geometrieHabitant(true), corps: CORPS_HABITANT, cap: PLAFONDS_FAUNE.figurantsChapeau, ombre: 0.07 },
    assis: { geo: geometrieAssis(false), corps: { foulee: 0.22, genou: 0.5, plie: 0, buste: false }, cap: PLAFONDS_FAUNE.assis, ombre: 0.06 },
    assisChapeau: { geo: geometrieAssis(true), corps: { foulee: 0.22, genou: 0.5, plie: 0, buste: false }, cap: PLAFONDS_FAUNE.assisChapeau, ombre: 0.06 },
    marchands: { geo: geometrieMarchand(), corps: { foulee: 0.42, genou: 0.5, plie: 0.2, buste: false }, cap: PLAFONDS_FAUNE.marchands, ombre: 0.07 },
    enfants: { geo: geometrieHabitant(false), corps: { foulee: 0.44, genou: 0.545, plie: 0.72, buste: true }, cap: PLAFONDS_FAUNE.enfants, ombre: 0.05 },
    charretiers: { geo: geometrieCharretier(), corps: { foulee: 0.45, genou: 0.545, plie: 0.85, buste: false }, cap: PLAFONDS_FAUNE.charrettes, ombre: 0.07 },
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
  meshes.charrettes = simple(geometrieCharrette(), PLAFONDS_FAUNE.charrettes, { teinte: true });
  meshes.charrettes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PLAFONDS_FAUNE.charrettes * 3).fill(1), 3);
  meshes.roues = simple(geometrieRoue(), PLAFONDS_FAUNE.charrettes * 2);
  meshes.papillons = simple(geometriePapillon(), PLAFONDS_FAUNE.papillons, { teinte: true, roughness: 0.7 });
  meshes.papillons.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PLAFONDS_FAUNE.papillons * 3).fill(1), 3);
  meshes.oiseaux = simple(geometrieOiseau(), PLAFONDS_FAUNE.oiseaux);
  meshes.pecheurs = simple(geometriePecheur(), PLAFONDS_FAUNE.pecheurs);
  meshes.bergers = simple(geometrieBerger(), 4);
  meshes.dauphins = simple(geometrieDauphin(), PLAFONDS_FAUNE.dauphins * 2, { roughness: 0.45 });
  meshes.baleines = simple(geometrieBaleine(), PLAFONDS_FAUNE.baleines, { roughness: 0.6 });
  meshes.lanternes = new THREE.InstancedMesh(geometrieLanterne(), new THREE.MeshBasicMaterial({ color: 0xffd47a, toneMapped: false }), PLAFONDS_FAUNE.passants + PLAFONDS_FAUNE.charrettes);
  // taches d'ombre au sol
  const geoOmbre = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
  const matOmbre = new THREE.MeshBasicMaterial({ color: 0x0b1a10, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  meshes.ombres = new THREE.InstancedMesh(geoOmbre, matOmbre, 360);
  // gerbes d'écume des dauphins et souffle de la baleine
  const ecume = creerFumeeDouce(PLAFONDS_FAUNE.dauphins * 2 + 24, 0xf3f7fa);
  meshes.ecume = ecume.mesh;
  // halo des lanternes : la même particule douce, en lumière qui s'ajoute (visible de loin la nuit)
  const halo = creerFumeeDouce(PLAFONDS_FAUNE.passants + PLAFONDS_FAUNE.charrettes, 0xffc46a);
  halo.mesh.material.blending = THREE.AdditiveBlending;
  meshes.halos = halo.mesh;

  for (const [nom, m] of Object.entries(meshes)) {
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = !['ombres', 'lanternes', 'ecume', 'halos', 'papillons'].includes(nom);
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
    const vie = campagne.vie ?? {};
    etat = {
      campagne, E, yTerrain, amplitude,
      betes: { moutons: [], vaches: [], vachesPie: [], chevaux: [], chiens: [] },
      passants: [[], []],
      figurants: [[], []], // [sans chapeau (flâneurs + bavards), avec chapeau (flâneurs + bavards)]
      assis: [[], []], // villageois assis sur les bancs de la place (D-078)
      marchands: (vie.marchands ?? []).slice(0, PLAFONDS_FAUNE.marchands),
      enfants: [],
      charrettes: (vie.charrettes ?? []).slice(0, PLAFONDS_FAUNE.charrettes),
      papillons: (vie.papillons ?? []).slice(0, PLAFONDS_FAUNE.papillons),
      oiseaux: (vie.oiseaux ?? []).slice(0, PLAFONDS_FAUNE.oiseaux),
    };
    for (const b of campagne.animaux) {
      let sorte = 'chevaux';
      let robe = ROBES_CHEVAUX[Math.floor(hacher(b.x, b.z, 114) * ROBES_CHEVAUX.length)];
      if (b.espece === 'mouton') {
        sorte = 'moutons';
        robe = hacher(b.x, b.z, 114) < 0.09 ? 0x3e3834 : 0xffffff;
      } else if (b.espece === 'vache') {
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
    etat.tousPassants = [...etat.passants[0], ...etat.passants[1]];
    etat.rang = new Map(etat.tousPassants.map((p, i) => [p, i]));
    etat.foule = creerFoule(etat.tousPassants);
    // figurants : flâneurs animés de la place du marché + voisins qui bavardent en petits groupes
    for (const f of campagne.marche.badauds) {
      const idx = f.chapeau ? 1 : 0;
      const cap = idx === 1 ? PLAFONDS_FAUNE.figurantsChapeau : PLAFONDS_FAUNE.figurants;
      if (etat.figurants[idx].length < cap) {
        etat.figurants[idx].push({ ...f, taille: 0.94 + 0.12 * hacher(f.x, f.z, 115), role: f.arrets ? 'flaneur' : 'badaud', groupe: -1, rang: 0, total: 1 });
      }
    }
    for (const a of vie.assis ?? []) {
      const idx = a.chapeau ? 1 : 0;
      const cap = idx === 1 ? PLAFONDS_FAUNE.assisChapeau : PLAFONDS_FAUNE.assis;
      if (etat.assis[idx].length < cap) etat.assis[idx].push(a);
    }
    (vie.groupes ?? []).forEach((g, gi) => {
      g.membres.forEach((mb, mi) => {
        const idx = mb.chapeau ? 1 : 0;
        const cap = idx === 1 ? PLAFONDS_FAUNE.figurantsChapeau : PLAFONDS_FAUNE.figurants;
        if (etat.figurants[idx].length < cap) {
          etat.figurants[idx].push({ ...mb, role: 'bavard', groupe: gi, rang: mi, total: g.membres.length });
        }
      });
    });
    // enfants qui courent en ronde dans l'herbe
    (vie.rondes ?? []).forEach((r, ri) => {
      for (let k = 0; k < (r.n ?? 3); k++) {
        if (etat.enfants.length >= PLAFONDS_FAUNE.enfants) break;
        etat.enfants.push({
          cx: r.x, cz: r.z, r: r.r, phase: r.phase, idx: k, total: r.n ?? 3, ronde: ri,
          habit: r.habits?.[k] ?? (k + ri), taille: 0.58 + 0.08 * hacher(r.x + k, r.z, 138),
        });
      }
    });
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
    ['figurants', 'figurantsChapeau'].forEach((nom, j) => {
      const m = meshes[nom];
      etat.figurants[j].forEach((f, i) => m.setColorAt(i, couleur.set(HABITS[f.habit % HABITS.length])));
      m.count = etat.figurants[j].length;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
    ['assis', 'assisChapeau'].forEach((nom, j) => {
      const m = meshes[nom];
      etat.assis[j].forEach((a, i) => m.setColorAt(i, couleur.set(HABITS[a.habit % HABITS.length])));
      m.count = etat.assis[j].length;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
    etat.marchands.forEach((ma, i) => meshes.marchands.setColorAt(i, couleur.set(HABITS[ma.habit % HABITS.length])));
    meshes.marchands.count = etat.marchands.length;
    if (meshes.marchands.instanceColor) meshes.marchands.instanceColor.needsUpdate = true;

    etat.enfants.forEach((en, i) => meshes.enfants.setColorAt(i, couleur.set(HABITS_ENFANTS[en.habit % HABITS_ENFANTS.length])));
    meshes.enfants.count = etat.enfants.length;
    if (meshes.enfants.instanceColor) meshes.enfants.instanceColor.needsUpdate = true;

    etat.charrettes.forEach((ch, i) => {
      meshes.charrettes.setColorAt(i, couleur.set(COULEURS_CHARGEMENT[ch.chargement % COULEURS_CHARGEMENT.length]));
      meshes.charretiers.setColorAt(i, couleur.set(HABITS[ch.habit % HABITS.length]));
    });
    meshes.charrettes.count = etat.charrettes.length;
    meshes.roues.count = etat.charrettes.length * 2;
    meshes.charretiers.count = etat.charrettes.length;
    if (meshes.charrettes.instanceColor) meshes.charrettes.instanceColor.needsUpdate = true;
    if (meshes.charretiers.instanceColor) meshes.charretiers.instanceColor.needsUpdate = true;

    etat.papillons.forEach((pa, i) => meshes.papillons.setColorAt(i, couleur.set(COULEURS_PAPILLONS[pa.couleur % COULEURS_PAPILLONS.length])));
    meshes.papillons.count = etat.papillons.length;
    if (meshes.papillons.instanceColor) meshes.papillons.instanceColor.needsUpdate = true;
    meshes.oiseaux.count = etat.oiseaux.length;

    // immobiles : pêcheurs assis tout au bord du ponton (assise sur la dernière planche, jambes au-dessus de l'eau) et bergers
    let n = 0;
    for (const p of campagne.pecheurs.slice(0, PLAFONDS_FAUNE.pecheurs)) {
      const px = p.bout ? p.bout[0] * E - (p.dir?.[0] ?? Math.sin(p.cap)) * 0.065 : p.x * E;
      const pz = p.bout ? p.bout[1] * E - (p.dir?.[1] ?? Math.cos(p.cap)) * 0.065 : p.z * E;
      dummy.position.set(px, yPonton + 0.015, pz);
      dummy.rotation.set(0, p.cap, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      meshes.pecheurs.setMatrixAt(n++, dummy.matrix);
    }
    meshes.pecheurs.count = n;
    n = 0;
    for (const b of campagne.bergers.slice(0, 4)) {
      dummy.position.set(b.x * E, yTerrain(b.x, b.z) + 0.002, b.z * E);
      dummy.rotation.set(0, b.cap, 0);
      dummy.scale.setScalar(1.05);
      dummy.updateMatrix();
      meshes.bergers.setMatrixAt(n++, dummy.matrix);
    }
    meshes.bergers.count = n;
    for (const nom of ['pecheurs', 'bergers']) meshes[nom].instanceMatrix.needsUpdate = true;
    meshes.dauphins.count = Math.min(campagne.dauphins.length * 3, meshes.dauphins.instanceMatrix.count);
    meshes.baleines.count = campagne.baleine ? 1 : 0;
    animer(uTemps.value);
  }

  /** Une ombre de contact au sol. */
  let nOmbres = 0;
  const ombre = (x, y, z, r, cap, allonge = 1.4) => {
    if (nOmbres >= meshes.ombres.instanceMatrix.count) return;
    dummy.position.set(x, y + 0.008, z);
    dummy.rotation.set(0, cap, 0);
    dummy.scale.set(r, 1, r * allonge);
    dummy.updateMatrix();
    meshes.ombres.setMatrixAt(nOmbres++, dummy.matrix);
  };

  function animer(temps) {
    uTemps.value = temps;
    if (!etat) return;
    const { E, yTerrain, campagne } = etat;
    // Quand le monde grandit (E > 3,4), garde une vitesse physique et des foulées réalistes (aucun glissement)
    const kEch = E / 3.4;
    const tMonde = temps / kEch;
    nOmbres = 0;
    // bêtes et chiens de berger
    for (const nom of [...BETES, 'chiens']) {
      const m = meshes[nom];
      const anim = sortes[nom].anim;
      etat.betes[nom].forEach((b, i) => {
        const s = nom === 'chiens' ? etatChien(b, tMonde, E) : etatBete(b, tMonde, E);
        const y = yTerrain(s.x / E, s.z / E);
        dummy.position.set(s.x, y + s.bond, s.z);
        dummy.rotation.set(0, s.cap, 0);
        dummy.scale.setScalar(TAILLES[b.espece] * (nom === 'moutons' ? 0.94 + 0.14 * hacher(b.x, b.z, 116) : 0.96 + 0.08 * hacher(b.x, b.z, 116)));
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        anim.setXYZW(i, s.tete, s.marche, s.phase * kEch, s.tourne);
        ombre(s.x, y, s.z, sortes[nom].ombre * TAILLES[b.espece], s.cap);
      });
      if (m.count) {
        m.instanceMatrix.needsUpdate = true;
        anim.needsUpdate = true;
      }
    }
    // ---- charrettes et charretiers : traversent chaque ville et village, roues tournantes, inclinées sur la pente ----
    const jourActif = nuit < 0.45;
    const charrettesDehors = nuit < 0.72;
    let nLanternes = 0;
    const obstaclesMobiles = [];
    const animCh = sortes.charretiers.anim;
    etat.charrettes.forEach((ch, i) => {
      const s = etatCharrette(ch, tMonde, E);
      const yCh = yTerrain(s.lx, s.lz) + 0.012;
      const yAv = yTerrain(s.lx + Math.sin(s.cap) * 0.06, s.lz + Math.cos(s.cap) * 0.06);
      const yAr = yTerrain(s.lx - Math.sin(s.cap) * 0.06, s.lz - Math.cos(s.cap) * 0.06);
      const tangage = Math.atan2(yAr - yAv, 0.12 * E);
      // corps de la charrette
      dummy.position.set(s.x, yCh, s.z);
      dummy.rotation.set(tangage, s.cap, 0, 'YXZ');
      dummy.scale.setScalar(charrettesDehors ? 1 : 0.0001);
      dummy.updateMatrix();
      meshes.charrettes.setMatrixAt(i, dummy.matrix);
      // les deux roues gauche et droite tournent sur l'essieu au rythme exact de la distance parcourue
      const cs = Math.cos(s.cap);
      const sn = Math.sin(s.cap);
      for (let w = 0; w < 2; w++) {
        const cote = w === 0 ? -0.14 : 0.14;
        const wx = s.x + cs * cote - sn * 0.02;
        const wz = s.z - sn * cote - cs * 0.02;
        dummy.position.set(wx, yCh + RAYON_ROUE, wz);
        dummy.rotation.set(s.angleRoue, s.cap, 0, 'YXZ');
        dummy.scale.setScalar(charrettesDehors ? 1 : 0.0001);
        dummy.updateMatrix();
        meshes.roues.setMatrixAt(i * 2 + w, dummy.matrix);
      }
      // charretier qui tire les brancards devant la charrette (mains verrouillées sur les poignées)
      const yH = yTerrain(s.hlx, s.hlz) + 0.002;
      dummy.position.set(s.hx, yH + s.bond * 0.35, s.hz);
      dummy.rotation.set(0, s.cap, 0);
      dummy.scale.setScalar(charrettesDehors ? 1.02 : 0.0001);
      dummy.updateMatrix();
      meshes.charretiers.setMatrixAt(i, dummy.matrix);
      animCh.setXYZW(i, 0.05, s.marche, s.phase * kEch, 0);
      if (!charrettesDehors) return;
      obstaclesMobiles.push({ x: s.lx, z: s.lz, cap: s.cap, r: 0.075 });
      ombre(s.x, yCh, s.z, 0.14, s.cap, 1.35);
      ombre(s.hx, yH, s.hz, 0.07, s.cap, 1);
      // petite lanterne accrochée à la charrette au crépuscule
      if (nuit > 0.3 && nLanternes < meshes.lanternes.instanceMatrix.count) {
        dummy.position.set(s.x + cs * 0.11 + sn * 0.13, yCh + 0.25, s.z - sn * 0.11 + cs * 0.13);
        dummy.rotation.set(0, s.cap, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        meshes.lanternes.setMatrixAt(nLanternes, dummy.matrix);
        dummy.scale.setScalar(0.68);
        dummy.updateMatrix();
        meshes.halos.setMatrixAt(nLanternes, dummy.matrix);
        halo.opacites.setX(nLanternes++, 0.6 * Math.min(1, (nuit - 0.3) * 3));
      }
    });
    if (etat.charrettes.length) {
      meshes.charrettes.instanceMatrix.needsUpdate = true;
      meshes.roues.instanceMatrix.needsUpdate = true;
      meshes.charretiers.instanceMatrix.needsUpdate = true;
      animCh.needsUpdate = true;
    }

    // ---- habitants en marche : la nuit, seuls les noctambules sortent, avec leur lanterne ----
    const foule = etat.foule.pas(tMonde, E, (i) => jourActif || etat.tousPassants[i].noctambule, obstaclesMobiles);
    ['passants', 'passantsChapeau'].forEach((nom, j) => {
      const m = meshes[nom];
      const anim = sortes[nom].anim;
      etat.passants[j].forEach((p, i) => {
        const s = foule[etat.rang.get(p)];
        const y = yTerrain(s.x / E, s.z / E) + 0.002;
        const dehors = jourActif || p.noctambule;
        dummy.position.set(s.x, y + s.bond, s.z);
        dummy.rotation.set(0, s.cap, 0);
        dummy.scale.setScalar(dehors ? p.taille : 0.0001);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        anim.setXYZW(i, 0, s.marche, s.phase * kEch, s.tourne);
        if (!dehors) return;
        ombre(s.x, y, s.z, sortes[nom].ombre, s.cap, 1);
        if (nuit > 0.3 && p.noctambule && nLanternes < meshes.lanternes.instanceMatrix.count) {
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

    // ---- bergers, flâneurs du marché, voisins qui bavardent, villageois assis, marchands ----
    for (const b of campagne.bergers.slice(0, 4)) ombre(b.x * E, yTerrain(b.x, b.z) + 0.002, b.z * E, 0.08, b.cap, 1);
    ['figurants', 'figurantsChapeau'].forEach((nom, j) => {
      const m = meshes[nom];
      const anim = sortes[nom].anim;
      etat.figurants[j].forEach((f, i) => {
        if (f.role === 'flaneur') {
          const s = etatFlaneur(f, tMonde, E);
          const y = yTerrain(s.lx, s.lz) + 0.002;
          dummy.position.set(s.x, y + s.bond, s.z);
          dummy.rotation.set(0, s.cap, 0);
          dummy.scale.setScalar(jourActif ? f.taille : 0.0001);
          dummy.updateMatrix();
          m.setMatrixAt(i, dummy.matrix);
          anim.setXYZW(i, s.tete, s.marche, s.phase * kEch, s.tourne);
          if (jourActif) ombre(s.x, y, s.z, 0.07, s.cap, 1);
          return;
        }
        const y = yTerrain(f.x, f.z) + 0.002;
        dummy.position.set(f.x * E, y, f.z * E);
        dummy.rotation.set(0, f.cap, 0);
        dummy.scale.setScalar(jourActif ? f.taille : 0.0001);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        if (f.role === 'bavard') {
          // chacun parle à son tour : hochement de tête, petits gestes, les autres écoutent et acquiescent
          const tour = Math.floor(temps * 0.42 + f.groupe * 1.7) % Math.max(1, f.total);
          const parle = tour === f.rang;
          const hoche = parle ? 0.16 * Math.sin(temps * 4.2 + i) : 0.06 * Math.max(0, Math.sin(temps * 1.4 + i * 2));
          const tourne = parle ? 0.25 * Math.sin(temps * 1.5 + i) : 0.18 * Math.sin(temps * 0.7 + i * 2.1);
          const geste = parle ? 0.24 * (0.5 + 0.5 * Math.sin(temps * 3.1 + i)) : 0;
          anim.setXYZW(i, hoche, geste, temps * 3.2 + i, tourne);
        } else {
          anim.setXYZW(i, 0.12 * Math.max(0, Math.sin(temps * 0.5 + i * 2.1)), 0, 0, 0.5 * Math.sin(temps * 0.23 + i * 1.7) * Math.max(0, Math.sin(temps * 0.41 + i)));
        }
        if (jourActif) ombre(f.x * E, y, f.z * E, 0.07, f.cap, 1);
      });
      if (m.count) {
        m.instanceMatrix.needsUpdate = true;
        anim.needsUpdate = true;
      }
    });

    // villageois assis sur les bancs de la place : regardent passer les gens et bavardent entre voisins
    ['assis', 'assisChapeau'].forEach((nom, j) => {
      const m = meshes[nom];
      const anim = sortes[nom].anim;
      etat.assis[j].forEach((a, i) => {
        const y = yTerrain(a.x, a.z) + 0.116;
        const wx = a.x * E + Math.cos(a.rot) * a.lat;
        const wz = a.z * E - Math.sin(a.rot) * a.lat;
        dummy.position.set(wx, y, wz);
        dummy.rotation.set(0, a.rot, 0);
        dummy.scale.setScalar(jourActif ? 1 : 0.0001);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        const tete = 0.1 * Math.sin(temps * 2.1 + a.phase);
        const tourne = a.voisin
          ? a.voisin * 0.35 * (0.5 + 0.5 * Math.sin(temps * 0.7 + a.phase)) + 0.22 * Math.sin(temps * 0.45 + i)
          : 0.48 * Math.sin(temps * 0.55 + a.phase);
        const geste = 0.25 * Math.max(0, Math.sin(temps * 1.6 + a.phase));
        anim.setXYZW(i, tete, geste, temps * 2.8 + a.phase, tourne);
      });
      if (m.count) {
        m.instanceMatrix.needsUpdate = true;
        anim.needsUpdate = true;
      }
    });

    // marchands derrière chaque étal : interpellent, servent et regardent leurs clients (rentrent la nuit)
    etat.marchands.forEach((ma, i) => {
      const y = yTerrain(ma.x, ma.z) + 0.002;
      dummy.position.set(ma.x * E, y, ma.z * E);
      dummy.rotation.set(0, ma.cap + 0.12 * Math.sin(temps * 0.8 + i * 1.7), 0);
      dummy.scale.setScalar(jourActif ? 1.02 : 0.0001);
      dummy.updateMatrix();
      meshes.marchands.setMatrixAt(i, dummy.matrix);
      const actif = 0.58 * (0.35 + 0.65 * Math.abs(Math.sin(temps * 1.45 + i * 2.1)));
      sortes.marchands.anim.setXYZW(i, 0.14 * Math.sin(temps * 3.2 + i), actif, temps * 4.8 + i, 0.52 * Math.sin(temps * 0.85 + i * 1.9));
      if (jourActif) ombre(ma.x * E, y, ma.z * E, 0.075, ma.cap, 1);
    });
    if (etat.marchands.length) {
      meshes.marchands.instanceMatrix.needsUpdate = true;
      sortes.marchands.anim.needsUpdate = true;
    }

    // ---- enfants qui jouent en ronde dans l'herbe (le jour seulement, course calme + pauses ensemble) ----
    etat.enfants.forEach((en, i) => {
      const s = etatEnfant(en, tMonde, E);
      const y = yTerrain(s.lx, s.lz) + 0.002;
      dummy.position.set(s.x, y + s.bond, s.z);
      dummy.rotation.set(0, s.cap, 0);
      dummy.scale.setScalar(jourActif ? en.taille : 0.0001);
      dummy.updateMatrix();
      meshes.enfants.setMatrixAt(i, dummy.matrix);
      sortes.enfants.anim.setXYZW(i, s.tete, s.marche, s.phase * kEch, s.tourne);
      if (jourActif) ombre(s.x, y, s.z, 0.05, s.cap, 1);
    });
    if (etat.enfants.length) {
      meshes.enfants.instanceMatrix.needsUpdate = true;
      sortes.enfants.anim.needsUpdate = true;
    }

    // ---- papillons dans les champs fleuris et jardins (le jour seulement) ----
    etat.papillons.forEach((pa, i) => {
      const t = temps * 0.9 + pa.phase;
      const lx = pa.x + Math.sin(t) * pa.r;
      const lz = pa.z + Math.sin(t * 2) * pa.r * 0.55;
      const vx = Math.cos(t) * pa.r;
      const vz = 2 * Math.cos(t * 2) * pa.r * 0.55;
      const y = yTerrain(lx, lz) + 0.32 + 0.12 * Math.sin(t * 2.7 + i);
      const bat = 0.45 + 0.55 * Math.abs(Math.sin(temps * 13 + pa.phase));
      dummy.position.set(lx * E, y, lz * E);
      dummy.rotation.set(0.15 * Math.sin(t * 3), Math.atan2(vx, vz), 0, 'YXZ');
      dummy.scale.set(jourActif ? bat : 0.0001, jourActif ? 1 : 0.0001, jourActif ? 1 : 0.0001);
      dummy.updateMatrix();
      meshes.papillons.setMatrixAt(i, dummy.matrix);
    });
    if (etat.papillons.length) meshes.papillons.instanceMatrix.needsUpdate = true;

    // ---- petits oiseaux / pigeons vifs sur la place : trottinent, picorent et volettent en petits arcs ----
    etat.oiseaux.forEach((oi, i) => {
      const cycle = 5.5 + (i % 3) * 1.4;
      const t = temps + oi.phase;
      const k = Math.floor(t / cycle);
      const u = (t - k * cycle) / cycle;
      const pt = (m) => {
        const a = hacher(oi.x + m * 2.1, oi.z - m * 1.7, 171) * Math.PI * 2;
        const r = 0.045 + 0.045 * hacher(oi.z + m, oi.x, 172);
        return [oi.x + Math.cos(a) * r, oi.z + Math.sin(a) * r];
      };
      const [x0, z0] = pt(k);
      const [x1, z1] = pt(k + 1);
      const vole = (k + i) % 3 === 0; // un déplacement sur trois est un petit vol rasant
      let lx = x1;
      let lz = z1;
      let hop = 0;
      let picore = 0;
      let cap = Math.atan2(x1 - x0, z1 - z0);
      if (u < 0.32) {
        const s = lisse(u / 0.32);
        lx = x0 + (x1 - x0) * s;
        lz = z0 + (z1 - z0) * s;
        hop = vole
          ? Math.sin(Math.PI * (u / 0.32)) * 0.19
          : Math.abs(Math.sin(u * 38)) * 0.028;
      } else {
        cap += Math.sin(t * 0.8 + i) * 0.7;
        picore = Math.max(0, Math.sin(t * 2.6 + i)) > 0.52 ? 0.5 * Math.abs(Math.sin(t * 15)) : 0;
      }
      const ySolO = yTerrain(lx, lz) + 0.002;
      dummy.position.set(lx * E, ySolO + hop, lz * E);
      dummy.rotation.set(vole && u < 0.32 ? -0.18 : picore, cap, 0, 'YXZ');
      dummy.scale.setScalar(jourActif ? 1 : 0.0001);
      dummy.updateMatrix();
      meshes.oiseaux.setMatrixAt(i, dummy.matrix);
      if (jourActif) ombre(lx * E, ySolO, lz * E, Math.max(0.014, 0.026 - hop * 0.04), cap, 1.3);
    });
    if (etat.oiseaux.length) meshes.oiseaux.instanceMatrix.needsUpdate = true;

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
