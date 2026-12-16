// O3 · Campagne et vie des lieux habités (D-067). Module sans rendu ni Three.js : testé dans Node
// (tests/campagne.test.js). Il part du village (village.js) et ajoute ce qui fait vivre l'archipel :
//
// - Champs autour de chaque lieu, jamais sur une maison ni sur les prochaines places à bâtir : un parcellaire
//   aligné sur le rivage de la fondation, en quinconce, chaque champ un peu différent de son voisin ; un
//   petit champ là où un grand ne tient pas, et jusque sur les îles voisines. Un champ pour deux maisons
//   (18 au plus) ; quand la ville arrive jusqu'à un champ, il recule plus loin. Les cultures
//   suivent l'humeur de la terre (toponymes.js) : blé, tournesols et lavande sur la terre chaude de la joie,
//   prés et labours sur la terre froide de la tristesse… La ville a toujours un champ de blé et un pré.
// - Bêtes : moutons, vaches ou chevaux dans les prés clôturés ; troupeaux de moutons en liberté sur les
//   hauteurs, avec leur berger, à partir du 30e message.
// - Habitants : ils marchent sur les chemins du village (aller et retour sur un trajet de quelques
//   chemins, avec des haltes) ; un pêcheur au bout de chaque ponton ; marché et fontaine sur la place de la
//   ville, puits sur celle d'un village ; fleurs devant les maisons.
// - Mer : des bancs de dauphins qui sautent en eau profonde (25e message), une baleine au large (40e).
// Aucun tirage : tout vient d'un hachage des positions (hacher), comme le village.
// D-068 : rien ne se chevauche. Les champs évitent chemins, phares et balises ; chaque bête a sa case dans
// son pré (elle n'en sort pas et ne marche sur aucune autre) ; les troupeaux libres évitent arbres, rochers
// et chemins ; les habitants sortent par la porte de leur maison et contournent les maisons, la fontaine et
// les étals. `filtrerDecors` dit quels arbres et rochers gardent leur place (pas dans un phare, une maison,
// un champ ou sur un chemin), pour la scène comme pour les tests.

import { echantillonner, pente, facteurPlage } from './decors.js';
import { hacher, distanceSegment, etiqueterIles, ileEn, riviere, obstaclesPort } from './village.js';
import { ordreDeChaine } from './sculpture.js';

export const CULTURES = ['ble', 'lavande', 'tournesol', 'pre', 'foin', 'labour'];
export const ESPECES_ANIMAUX = ['mouton', 'vache', 'cheval'];
export const PLAFONDS_CAMPAGNE = {
  champs: 18, troupeaux: 3, passants: 36, jardins: 96, bancs: 2, groupes: 8, rondes: 4, linges: 12,
  charrettes: 6, papillons: 32, oiseaux: 12, lanternesRue: 8, bancsPlace: 4,
};
export const SEUILS_CAMPAGNE = { troupeau: 30, parTroupeau: 90, dauphins: 25, secondBanc: 120, baleine: 40 };

/**
 * Emprise au sol (rayon, u logiques) de ce qui ne doit pas se chevaucher : maison (× l'échelle du modèle),
 * chapelle, mairie, moulin, phare, tronc et houppier d'un arbre (× son échelle), mobilier de la place,
 * habitant, bêtes (demi-longueur du corps).
 */
export const RAYONS = {
  maison: 0.17, chapelle: 0.3, mairie: 0.3, moulin: 0.26, phare: 0.3, tronc: 0.05, houppier: 0.2, rocher: 0.12,
  fontaine: 0.1, puits: 0.08, etal: 0.1, habitant: 0.03, charrette: 0.055, mouton: 0.034, vache: 0.062, cheval: 0.076, chien: 0.026, // bêtes à l'échelle des gens (D-070)
};
/** Facteur d'emprise de chaque modèle de maison (maisons.js : pêcheur, étage, longère, croupe, colombage, boutique, manoir). */
const EMPRISE_MODELE = [1, 1.05, 1.32, 1.15, 1.08, 1.12, 1.24];
export const rayonMaison = (m) => RAYONS.maison * (m.echelle ?? 1) * (EMPRISE_MODELE[m.modele] ?? 1);

/** Largeur, profondeur et avancée devant la façade (perron / auvent) de chaque modèle de maison, en u du monde (maisons.js). */
const DIMS_MODELE = [
  [1.05, 0.72, 0.14], // 0 pecheur
  [1.00, 0.80, 0.14], // 1 etage
  [1.88, 0.68, 0.14], // 2 longere (centrée avec appentis)
  [1.04, 0.90, 0.29], // 3 croupe (auvent)
  [1.02, 0.86, 0.16], // 4 colombage (encorbellement)
  [1.10, 0.82, 0.26], // 5 boutique (auvent rayé)
  [1.24, 0.92, 0.18], // 6 manoir (tourelle)
];
const MONDE = 3.4; // u du monde par u logique (ECHELLE_MONDE)

/** Point (x, z) dans le repère de la maison m : u le long de la façade, v vers l'avant. */
function repereMaison(m, x, z) {
  const dx = x - m.x;
  const dz = z - m.z;
  return [dx * Math.cos(m.rot) - dz * Math.sin(m.rot), dx * Math.sin(m.rot) + dz * Math.cos(m.rot)];
}
/** Demi-largeur, profondeur derrière et devant la maison m (soubassement compris), en u logiques. */
function cadreMaison(m) {
  const [W, D, avant] = DIMS_MODELE[m.modele] ?? DIMS_MODELE[0];
  const e = (m.echelle ?? 1) / MONDE;
  return { hw: (W / 2 + 0.03) * e, arriere: (D / 2 + 0.03) * e, avant: (D / 2 + 0.03 + avant) * e };
}
/** Le segment [a, b] passe-t-il à moins de `marge` de la maison m (rectangle orienté) ? */
export function traverseMaison(m, a, b, marge = 0) {
  const { hw, arriere, avant } = cadreMaison(m);
  const [u0, v0] = repereMaison(m, ...a);
  const [u1, v1] = repereMaison(m, ...b);
  // découpage de Liang-Barsky du segment par le rectangle agrandi de la marge
  let t0 = 0;
  let t1 = 1;
  const du = u1 - u0;
  const dv = v1 - v0;
  for (const [p, q] of [[-du, u0 + hw + marge], [du, hw + marge - u0], [-dv, v0 + arriere + marge], [dv, avant + marge - v0]]) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/**
 * Arbres, rochers, phares et balises qui gardent leur place une fois le village et la campagne posés : pas
 * d'arbre ni de rocher sous une maison, sur la place, un chemin, le port, dans un champ ou contre un phare.
 * (Les décors de decors.js naissent message après message, avant les phares et le village.)
 */
export function filtrerDecors(decors, village, campagne) {
  if (!village) return { arbres: decors.arbres, rochers: decors.rochers, phares: decors.phares, balises: decors.balises };
  const batis = [
    ...village.maisons.map((m) => ({ x: m.x, z: m.z, r: Math.max(rayonMaison(m), 0.34 * (m.modele === 2 ? 1.35 : 1)) })),
    ...(village.chapelle ? [{ x: village.chapelle.x, z: village.chapelle.z, r: Math.max(RAYONS.chapelle, 0.5) }] : []),
    ...(village.mairie ? [{ x: village.mairie.x, z: village.mairie.z, r: Math.max(RAYONS.mairie, 0.48) }] : []),
    ...(village.moulin ? [{ x: village.moulin.x, z: village.moulin.z, r: Math.max(RAYONS.moulin, 0.42) }] : []),
    ...village.places.map((p) => ({ x: p.x, z: p.z, r: p.r + 0.08 })),
  ];
  const surBati = (x, z, marge) => batis.some((b) => Math.hypot(x - b.x, z - b.z) < b.r + marge);
  const surChemin = (x, z, marge) => village.chemins.some((c) => distanceSegment(x, z, ...c.a, ...c.b) < c.largeur * 0.8 + marge);
  const surPont = (x, z, marge) => (village.ponts ?? []).some((p) => distanceSegment(x, z, ...p.a, ...p.b) < 0.2 + marge);
  const obstacles = obstaclesPort(village);
  const surPort = (x, z, marge = 0) => obstacles.some((o) => distanceSegment(x, z, ...o.a, ...o.b) < 0.3 + marge);
  const contrePhare = (x, z, r) => decors.phares.some((p) => Math.hypot(x - p.x, z - p.z) < RAYONS.phare + r);
  const champs = campagne?.champs ?? [];
  const dansUnChamp = (x, z, marge) => champs.some((c) => distanceChamp(c, x, z) <= marge);
  const rondes = campagne?.vie?.rondes ?? [];
  const dansUneRonde = (x, z, marge) => rondes.some((rd) => Math.hypot(rd.x - x, rd.z - z) < rd.r + marge);
  const arbres = decors.arbres.filter((a) => {
    const houp = RAYONS.houppier * (a.echelle ?? 1);
    return !surBati(a.x, a.z, Math.max(0.08, houp * 0.65))
      && !surChemin(a.x, a.z, 0.06)
      && !surPont(a.x, a.z, RAYONS.tronc + 0.04)
      && !surPort(a.x, a.z, 0.1)
      && !surUneRue(campagne, a.x, a.z, RAYONS.tronc + 0.05)
      && !dansUnChamp(a.x, a.z, 0.12)
      && !dansUneRonde(a.x, a.z, RAYONS.tronc + 0.06)
      && !contrePhare(a.x, a.z, houp + 0.02);
  });
  const rochers = decors.rochers.filter((r) => !surBati(r.x, r.z, 0.15)
    && !surChemin(r.x, r.z, 0.05)
    && !surPont(r.x, r.z, 0.05)
    && !surPort(r.x, r.z)
    && !surUneRue(campagne, r.x, r.z, 0.09)
    && !dansUnChamp(r.x, r.z, 0.08)
    && !contrePhare(r.x, r.z, 0.1)
    && !arbres.some((a) => Math.hypot(a.x - r.x, a.z - r.z) < 0.14 * (r.echelle ?? 1) + RAYONS.tronc));

  // Dégage chaque balise qui tomberait dans un phare, une maison, un édifice, un arbre, un rocher, un pont,
  // un champ ou une rue : elle est glissée déterministement au point libre le plus proche (D-075).
  const balises = [];
  const baliseLibre = (x, z) => {
    if (contrePhare(x, z, 0.18)) return false;
    if (village.maisons.some((m) => traverseMaison(m, [x, z], [x, z], 0.12))) return false;
    if (surBati(x, z, 0.12)) return false;
    if (surPont(x, z, 0.1)) return false;
    if (surPort(x, z, 0.08)) return false;
    if (surUneRue(campagne, x, z, 0.11)) return false;
    if (dansUnChamp(x, z, 0.07)) return false;
    if (dansUneRonde(x, z, 0.08)) return false;
    if (arbres.some((a) => Math.hypot(a.x - x, a.z - z) < 0.22)) return false;
    if (rochers.some((r) => Math.hypot(r.x - x, r.z - z) < 0.16 * (r.echelle ?? 1) + 0.08)) return false;
    if (balises.some((o) => Math.hypot(o.x - x, o.z - z) < 0.18)) return false;
    return true;
  };
  for (const b of decors.balises ?? []) {
    if (baliseLibre(b.x, b.z)) {
      balises.push(b);
      continue;
    }
    let place = null;
    for (const ray of [0.24, 0.38, 0.54, 0.74, 0.98, 1.28, 1.65, 2.1]) {
      for (let k = 0; k < 16; k++) {
        const a = (b.phase ?? 0) + (k / 16) * Math.PI * 2;
        const nx = b.x + Math.cos(a) * ray;
        const nz = b.z + Math.sin(a) * ray;
        if (Math.hypot(nx, nz) > 16.8) continue;
        if (baliseLibre(nx, nz)) {
          place = { ...b, x: nx, z: nz };
          break;
        }
      }
      if (place) break;
    }
    balises.push(place ?? b);
  }
  return {
    arbres,
    rochers,
    phares: decors.phares,
    balises,
  };
}

/**
 * Filtre de l'herbe et des fleurs sauvages (ambiance.js) : vrai là où rien ne doit pousser (sous une maison,
 * sur la place, un chemin, le port, dans un champ cultivé ; les prés gardent leur herbe). D-068 : l'ancien
 * filtre demandait une distance négative au champ, jamais atteinte (elle vaut 0 dedans), et laissait herbe et
 * lupins au milieu de la lavande.
 */
export function filtreVegetation(village, campagne) {
  if (!village) return null;
  const batis = [
    ...village.maisons.map((m) => ({ x: m.x, z: m.z, r: 0.34 * (m.modele === 2 ? 1.35 : 1) })),
    ...(village.chapelle ? [{ x: village.chapelle.x, z: village.chapelle.z, r: 0.5 }] : []),
    ...(village.mairie ? [{ x: village.mairie.x, z: village.mairie.z, r: 0.48 }] : []),
    ...(village.moulin ? [{ x: village.moulin.x, z: village.moulin.z, r: 0.42 }] : []),
    ...village.places.map((p) => ({ x: p.x, z: p.z, r: p.r + 0.08 })),
  ];
  const obstacles = obstaclesPort(village);
  const cultives = (campagne?.champs ?? []).filter((c) => c.culture !== 'pre');
  const surRue = (x, z) => surUneRue(campagne, x, z, 0.075);
  return (x, z) => surRue(x, z) || batis.some((b) => Math.hypot(x - b.x, z - b.z) < b.r - 0.04)
    || village.chemins.some((c) => distanceSegment(x, z, ...c.a, ...c.b) < c.largeur * 0.8)
    || obstacles.some((o) => distanceSegment(x, z, ...o.a, ...o.b) < 0.35)
    || cultives.some((c) => distanceChamp(c, x, z) <= 0.015);
}

/** Largeur des rues de terre battue (u logiques, ~0,34 dans le monde : deux passants s'y croisent). */
export const LARGEUR_RUE = 0.1;

/** Le point (x, z) est-il sur une rue (à `marge` de son axe) ? */
export function surUneRue(campagne, x, z, marge = LARGEUR_RUE / 2) {
  for (const r of campagne?.rues ?? []) {
    for (let k = 1; k < r.length; k++) {
      const [ax, az] = r[k - 1];
      const [bx, bz] = r[k];
      if (x < Math.min(ax, bx) - marge || x > Math.max(ax, bx) + marge || z < Math.min(az, bz) - marge || z > Math.max(az, bz) + marge) continue;
      if (distanceSegment(x, z, ax, az, bx, bz) < marge) return true;
    }
  }
  return false;
}

/** Taille d'un champ (u logiques ; ~3,2 × 2,1 dans le monde) et écart entre deux champs (haies, chemins). */
const CHAMP = { long: 0.95, large: 0.62, ecart: 0.12 };
/** Direction de la caméra de départ vue de dessus (village.js) : la baleine nage entre elle et les îles. */
const VISEE = [0.246, 0.969];

/** Cultures possibles selon l'humeur du lieu (une case tirée par champ). */
const ASSOLEMENTS = {
  joie: ['ble', 'tournesol', 'lavande', 'ble', 'pre', 'tournesol'],
  calme: ['ble', 'pre', 'lavande', 'foin', 'ble', 'labour'],
  tristesse: ['pre', 'labour', 'pre', 'foin', 'ble', 'ble'],
  colere: ['labour', 'ble', 'pre', 'foin', 'ble', 'tournesol'],
  neutre: ['ble', 'pre', 'foin', 'labour', 'tournesol', 'lavande'],
};

// ==================== repère d'un champ ====================

/** Coordonnées (a le long du champ, b en travers) du point (x, z) dans le repère du champ `c`. */
export function dansChamp(c, x, z) {
  const px = x - c.x;
  const pz = z - c.z;
  return [px * c.ux + pz * c.uz, -px * c.uz + pz * c.ux];
}

/** Point du monde (logique) aux coordonnées (a, b) du champ `c`. */
export function pointDuChamp(c, a, b) {
  return [c.x + c.ux * a - c.uz * b, c.z + c.uz * a + c.ux * b];
}

/** Distance du point (x, z) au champ `c` (0 dedans). */
export function distanceChamp(c, x, z) {
  const [a, b] = dansChamp(c, x, z);
  return Math.hypot(Math.max(0, Math.abs(a) - c.long / 2), Math.max(0, Math.abs(b) - c.large / 2));
}

/** Le point (x, z) est-il dans un champ (à `marge` près) ? */
export function surChamp(campagne, x, z, marge = 0) {
  return (campagne?.champs ?? []).some((c) => distanceChamp(c, x, z) <= marge);
}

const ECHANTILLONS = [];
for (const a of [-0.5, -1 / 6, 1 / 6, 0.5]) for (const b of [-0.5, 0, 0.5]) ECHANTILLONS.push([a, b]);

/**
 * Champ sur une terre douce (en terrasses jusqu'à une pente de 0,5), d'un seul tenant, hors plage, rivière
 * et volcan, sur une seule île (celle du lieu, ou une île voisine : dans l'archipel, on cultive aussi en face).
 */
function champValide(etat, iles, c) {
  const foyer = etat.foyerVolcan ?? null;
  let hMin = Infinity;
  let hMax = -Infinity;
  let ile = null;
  for (const [a, b] of ECHANTILLONS) {
    const [x, z] = pointDuChamp(c, a * c.long, b * c.large);
    const s = echantillonner(etat, x, z);
    if (s.h < 0.2 || s.h > 1.55 || s.volc >= 0.15 || Math.hypot(x, z) > 16.6) return false;
    if (foyer && Math.hypot(x - foyer.x, z - foyer.z) < 3.8) return false;
    const p = pente(etat, x, z);
    if (p >= 0.5) return false;
    if (s.h < 0.65 && facteurPlage(x, z, p) > 0.25) return false;
    if (riviere(etat, x, z)) return false;
    const i = ileEn(iles, x, z);
    if (i < 0 || (ile !== null && i !== ile)) return false;
    ile = i;
    hMin = Math.min(hMin, s.h);
    hMax = Math.max(hMax, s.h);
  }
  return hMax - hMin < 0.55;
}

/**
 * Cases du parcellaire d'un lieu : en quinconce, alignées sur le rivage de sa fondation (donc fixes), de la
 * place jusqu'à quelques unités au-delà des maisons, et jusque sur les îles voisines. Priorité : la distance
 * au lieu (un peu moins pour la ville), à peine brouillée par un hachage.
 */
function casesDuLieu(lieu, l) {
  const [dx, dz] = lieu.dir; // vers le large
  const rx = -dz; // le long du rivage
  const rz = dx;
  const pasI = CHAMP.long + CHAMP.ecart;
  const pasJ = CHAMP.large + CHAMP.ecart;
  const rMin = lieu.principal ? 0.75 : 0.5;
  const rMax = lieu.rayon + (lieu.principal ? 4.6 : 4.0);
  const K = Math.ceil(rMax / pasJ) + 1;
  const g0 = lieu.x * 7.3 + lieu.z * 3.1;
  const cases = [];
  for (let j = -K; j <= K; j++) {
    for (let i = -K; i <= K; i++) {
      const a = i * pasI + (j & 1 ? pasI / 2 : 0);
      const b = j * pasJ;
      const x = lieu.x + rx * a + dx * b;
      const z = lieu.z + rz * a + dz * b;
      const d = Math.hypot(x - lieu.x, z - lieu.z);
      if (d < rMin || d > rMax) continue;
      const u = (k) => hacher(g0 + i, j, k);
      cases.push({ l, x, z, rx, rz, u, prio: d * (lieu.principal ? 0.85 : 1) + 0.6 * u(40) });
    }
  }
  return cases;
}

/** Champ posé sur une case : un grand, sinon un petit (lopin) au même endroit ; null si rien ne tient. */
function champSurCase(etat, iles, c, gene) {
  const t = (c.u(43) - 0.5) * 0.12; // à peine tourné : un parcellaire, pas un damier
  for (const f of [1, 0.62]) {
    const essai = {
      x: c.x,
      z: c.z,
      ux: c.rx * Math.cos(t) - c.rz * Math.sin(t),
      uz: c.rx * Math.sin(t) + c.rz * Math.cos(t),
      long: CHAMP.long * (0.84 + 0.16 * c.u(41)) * f,
      large: CHAMP.large * (0.8 + 0.2 * c.u(42)) * (0.5 + 0.5 * f),
      graine: c.u(44),
    };
    if (champValide(etat, iles, essai) && !gene(essai)) return essai;
  }
  return null;
}

/**
 * Bêtes d'un pré : le pré est découpé en cases (une par bête, à distance de la clôture) ; chacune broute et se
 * déplace dans sa case seulement, donc ne sort jamais du pré et ne marche jamais sur une autre bête.
 */
function betesDuPre(c, espece, nb, k) {
  const corps = RAYONS[espece];
  const margeClo = 0.03; // entre le bout du nez et la clôture
  const A = c.long - 2 * margeClo;
  const B = c.large - 2 * margeClo;
  // assez de cases pour nb bêtes, aussi carrées que possible ; on retire des bêtes si les cases sont trop petites
  for (let n = nb; n >= 1; n--) {
    const cols = Math.max(1, Math.round(Math.sqrt((n * A) / B)));
    const lignes = Math.ceil(n / cols);
    const cw = A / cols;
    const ch = B / lignes;
    const errance = Math.min(cw, ch) / 2 - corps - 0.008;
    if (errance < 0.022) continue;
    const cases = [];
    for (let i = 0; i < cols; i++) for (let j = 0; j < lignes; j++) cases.push({ i, j, u: hacher(c.x + i * 1.7, c.z + j * 2.3, 50 + k) });
    cases.sort((p, q) => p.u - q.u);
    return cases.slice(0, n).map(({ i, j, u }) => {
      const [x, z] = pointDuChamp(c, -A / 2 + cw * (i + 0.5), -B / 2 + ch * (j + 0.5));
      return { espece, x, z, errance, phase: u * Math.PI * 2, vitesse: 0.8 + 0.4 * hacher(x, z, 53) };
    });
  }
  return [];
}

// ==================== habitants ====================

/** Graphe des chemins : nœuds aux bouts des segments (maisons, place, têtes de pont). */
function grapheChemins(chemins) {
  const noeuds = new Map();
  const cle = (p) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
  const noeud = (p) => {
    const k = cle(p);
    if (!noeuds.has(k)) noeuds.set(k, { x: p[0], z: p[1], voisins: [] });
    return noeuds.get(k);
  };
  for (const s of chemins) {
    const a = noeud(s.a);
    const b = noeud(s.b);
    if (a !== b) {
      a.voisins.push(b);
      b.voisins.push(a);
    }
  }
  return { noeuds, cle };
}

const MARGE_PASSANT = RAYONS.habitant + 0.012;

/** Pousse le point (x, z) hors des obstacles `genants` (cercles { x, z, r }). */
function pousser([x, z], genants) {
  for (let it = 0; it < 4; it++) {
    let bouge = false;
    for (const o of genants) {
      const dx = x - o.x;
      const dz = z - o.z;
      const d = Math.hypot(dx, dz);
      const r = o.r + MARGE_PASSANT;
      if (d >= r) continue;
      if (d > 1e-6) {
        x = o.x + (dx / d) * r;
        z = o.z + (dz / d) * r;
      } else x = o.x + r;
      bouge = true;
    }
    if (!bouge) break;
  }
  return [x, z];
}

/** Seuil d'une maison : devant sa porte, au milieu de la façade avant (qui regarde vers (sin rot, cos rot)). */
export function seuil(m) {
  const r = cadreMaison(m).avant + MARGE_PASSANT + 0.006;
  return [m.x + Math.sin(m.rot) * r, m.z + Math.cos(m.rot) * r];
}

/** Coins d'une maison, un peu au-delà de la marge des passants (pour la contourner au plus court). */
function coinsMaison(m, marge) {
  const { hw, arriere, avant } = cadreMaison(m);
  const c = Math.cos(m.rot);
  const s = Math.sin(m.rot);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sv]) => {
    const u = su * (hw + marge);
    const v = sv > 0 ? avant + marge : -(arriere + marge);
    return [m.x + u * c + v * s, m.z - u * s + v * c];
  });
}

/**
 * Rues, habitants et charrettes (D-070+). Un graphe « à vue » relie les seuils, les coins des maisons, le tour
 * de la place et des obstacles, les édifices, le port et les têtes de pont : chaque lien reste sur terre sèche
 * sans falaise et ne traverse ni maison, ni champ, ni obstacle.
 * - Les rues sont dédupliquées en chaînes maximales sans superposition (zéro z-fighting), classées en rues
 *   pavées (artères de la ville) et chemins de terre (ruelles, hameaux, sentiers).
 * - Les habitants et les charrettes circulent uniquement sur ce réseau de rues.
 */
function vieDesRues(etat, village, genants, place, champs) {
  const M = MARGE_PASSANT;
  const M2 = M + 0.012;
  const { noeuds, cle } = grapheChemins(village.chemins);
  const maisonEn = new Map(village.maisons.map((m) => [cle([m.x, m.z]), m]));
  const dansUneMaison = (p) => village.maisons.some((m) => traverseMaison(m, p, p, M));
  const dansUnObstacle = (p) => genants.some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < o.r + M)
    || champs.some((c) => distanceChamp(c, ...p) < 0.03);
  const etapes = village.maisons.map((m) => ({ p: seuil(m), maison: m, but: true }));
  const etapeDuNoeud = new Map();
  for (const e of etapes) etapeDuNoeud.set(cle([e.maison.x, e.maison.z]), e);
  const ajouter = (p, but = false, extra = {}) => {
    if (dansUneMaison(p) || dansUnObstacle(p)) return null;
    if (echantillonner(etat, p[0], p[1]).h < 0.06) return null;
    const e = { p, but, ...extra };
    etapes.push(e);
    return e;
  };
  // seuils des édifices (chapelle, mairie, moulin)
  for (const [ed, rEd] of [[village.chapelle, RAYONS.chapelle + 0.08], [village.mairie, RAYONS.mairie + 0.08], [village.moulin, RAYONS.moulin + 0.08]]) {
    if (!ed) continue;
    const e = ajouter(pousser([ed.x + Math.sin(ed.rot) * rEd, ed.z + Math.cos(ed.rot) * rEd], genants), true, { edifice: true });
    if (e) etapeDuNoeud.set(cle([ed.x, ed.z]), e);
  }
  for (const n of noeuds.values()) {
    const k = cle([n.x, n.z]);
    if (maisonEn.has(k) || etapeDuNoeud.has(k)) continue;
    const e = ajouter(pousser([n.x, n.z], genants), true);
    if (e) etapeDuNoeud.set(k, e);
  }
  // points relais sur les longs chemins d'origine (vers le moulin ou un pont) pour qu'ils deviennent de vraies rues
  for (const c of village.chemins) {
    const l = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
    if (l > 1.25 && l < 3.4) {
      const nbRelais = Math.ceil(l / 1.1);
      for (let k = 1; k < nbRelais; k++) {
        const px = c.a[0] + ((c.b[0] - c.a[0]) * k) / nbRelais;
        const pz = c.a[1] + ((c.b[1] - c.a[1]) * k) / nbRelais;
        ajouter(pousser([px, pz], genants), false);
      }
    }
  }
  if (place) for (let k = 0; k < 8; k++) ajouter(pousser([place.x + Math.cos(k * 0.785 + 0.2) * 0.22, place.z + Math.sin(k * 0.785 + 0.2) * 0.22], genants), true, { surPlace: true });
  for (const m of village.maisons) for (const c of coinsMaison(m, M2)) ajouter(c);
  const pres = (o) => village.maisons.some((m) => Math.hypot(m.x - o.x, m.z - o.z) < 1.4);
  for (const o of genants) {
    if (!pres(o)) continue;
    const nbPts = o.r >= 0.28 ? 8 : 6;
    for (let k = 0; k < nbPts; k++) {
      const a = (k / nbPts) * Math.PI * 2 + 0.4;
      ajouter([o.x + Math.cos(a) * (o.r + M2) * 1.12, o.z + Math.sin(a) * (o.r + M2) * 1.12]);
    }
  }
  etapes.forEach((e, i) => {
    e.i = i;
    e.h = echantillonner(etat, e.p[0], e.p[1]).h;
    e.voisins = [];
  });
  const profilSol = (a, b, ha, hb, d) => {
    const n = Math.max(2, Math.ceil(d / 0.1));
    let maxP = 0;
    let bosse = 0;
    const hMaxBout = Math.max(ha, hb);
    const hMinBout = Math.min(ha, hb);
    for (let k = 1; k < n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n;
      const z = a[1] + ((b[1] - a[1]) * k) / n;
      const h = echantillonner(etat, x, z).h;
      const p = pente(etat, x, z);
      if (h < 0.05 || p > 0.72) return null;
      if (p > maxP) maxP = p;
      // pénalise les bosses inutiles (monter une colline pour redescendre juste derrière)
      if (h > hMaxBout) bosse = Math.max(bosse, h - hMaxBout);
      if (h < hMinBout) bosse = Math.max(bosse, hMinBout - h);
    }
    const dh = Math.abs(hb - ha);
    // coût relief : privilégie fortement les courbes de niveau et évite les escalades
    const w = d + 4.2 * dh + 6.5 * bosse + 1.6 * d * Math.max(0, maxP - 0.24);
    return { d, w };
  };
  for (let i = 0; i < etapes.length; i++) {
    for (let j = i + 1; j < etapes.length; j++) {
      const a = etapes[i].p;
      const b = etapes[j].p;
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d > 1.6 || d < 0.02) continue;
      if (village.maisons.some((m) => traverseMaison(m, a, b, M))) continue;
      if (genants.some((o) => distanceSegment(o.x, o.z, ...a, ...b) < o.r + M)) continue;
      if (champs.some((c) => distanceChampSegment(c, a, b) < 0.03)) continue;
      const prof = profilSol(a, b, etapes[i].h, etapes[j].h, d);
      if (!prof) continue;
      etapes[i].voisins.push([etapes[j], prof.d, prof.w]);
      etapes[j].voisins.push([etapes[i], prof.d, prof.w]);
    }
  }
  const arete = (a, b) => (a.i < b.i ? `${a.i}|${b.i}` : `${b.i}|${a.i}`);
  /** Plus courts chemins (Dijkstra) depuis `sources`, par les liens permis ; arrêt à `vers` s'il est donné. */
  const dijkstra = (sources, { vers = null, permis = null, limite = 8, cout = null } = {}) => {
    const dist = new Map(sources.map((s) => [s, 0]));
    const avant = new Map();
    const ouverts = new Set(sources);
    while (ouverts.size) {
      let ici = null;
      for (const n of ouverts) if (!ici || dist.get(n) < dist.get(ici)) ici = n;
      ouverts.delete(ici);
      if (ici === vers || (vers === true && ici.carrefour)) {
        vers = ici;
        break;
      }
      for (const [v, d, w] of ici.voisins) {
        if (permis && !permis.has(arete(ici, v))) continue;
        const nd = dist.get(ici) + (cout ? cout(ici, v, d, w) : d);
        if (nd < (dist.get(v) ?? Infinity) && nd < limite) {
          dist.set(v, nd);
          avant.set(v, ici);
          ouverts.add(v);
        }
      }
    }
    return { dist, avant, arrivee: vers };
  };
  const remonter = (n, avant) => {
    const res = [n];
    while (avant.has(res[res.length - 1])) res.push(avant.get(res[res.length - 1]));
    return res;
  };
  // ---- les rues (collecte d'arêtes uniques + fréquentation, en suivant le relief doux) ----
  const aretes = new Set();
  const usage = new Map();
  const paires = new Map();
  const enregistrer = (liste, poids = 1) => {
    if (liste.length < 2) return;
    for (let k = 1; k < liste.length; k++) {
      const u = liste[k - 1];
      const v = liste[k];
      const cleA = arete(u, v);
      aretes.add(cleA);
      usage.set(cleA, (usage.get(cleA) ?? 0) + poids);
      if (!paires.has(cleA)) paires.set(cleA, [u, v]);
    }
  };
  const carrefours = etapes.filter((e) => e.but && !e.maison);
  for (const c of carrefours) c.carrefour = true;
  if (carrefours.length) {
    const proche = dijkstra(carrefours, { limite: 14, cout: (a, b, d, w) => w });
    const portes = etapes.filter((e) => e.maison && proche.dist.has(e)).sort((a, b) => proche.dist.get(a) - proche.dist.get(b));
    const cout = (a, b, d, w) => (aretes.has(arete(a, b)) ? w * 0.42 : w);
    for (const e of portes) {
      const r = dijkstra([e], { vers: true, cout, limite: 14 });
      if (r.arrivee && r.arrivee !== true) enregistrer(remonter(r.arrivee, r.avant), 1);
    }
  }
  for (const c of village.chemins) {
    const A = etapeDuNoeud.get(cle(c.a));
    const B = etapeDuNoeud.get(cle(c.b));
    if (!A || !B || A === B || (A.maison && B.maison)) continue;
    const r = dijkstra([A], { vers: B, limite: 14, cout: (a, b, d, w) => (aretes.has(arete(a, b)) ? w * 0.5 : w) });
    if (r.dist.has(B)) enregistrer(remonter(B, r.avant), 2);
  }
  // déduplication : extrait des chaînes maximales sans croisement (chaque arête tracée une seule fois → zéro z-fighting)
  const estVille = village.lieux?.[0]?.rang === 'ville';
  const estPave = (u, v, cleA) => {
    if (!estVille || !place) return false;
    const mx = (u.p[0] + v.p[0]) / 2;
    const mz = (u.p[1] + v.p[1]) / 2;
    if (Math.hypot(mx - place.x, mz - place.z) > 2.65) return false;
    return (usage.get(cleA) ?? 0) >= 2 || u.surPlace || v.surPlace || u.edifice || v.edifice || Math.hypot(mx - place.x, mz - place.z) < 1.35;
  };
  const adj = new Map();
  for (const [cleA, [u, v]] of paires) {
    const pave = estPave(u, v, cleA);
    if (!adj.has(u)) adj.set(u, []);
    if (!adj.has(v)) adj.set(v, []);
    adj.get(u).push({ v, cleA, pave });
    adj.get(v).push({ v: u, cleA, pave });
  }
  // évite un minuscule tronçon de terre coincé entre deux rues pavées
  if (estVille) {
    for (const [u, ls] of adj) {
      for (const l of ls) {
        if (l.pave) continue;
        const dist = Math.hypot(u.p[0] - l.v.p[0], u.p[1] - l.v.p[1]);
        const uPave = ls.some((o) => o.pave);
        const vPave = (adj.get(l.v) ?? []).some((o) => o.pave);
        if ((uPave && vPave && dist < 0.35) || ((uPave || vPave) && dist < 0.1)) {
          l.pave = true;
          const inv = (adj.get(l.v) ?? []).find((o) => o.cleA === l.cleA);
          if (inv) inv.pave = true;
        }
      }
    }
  }
  const segmentPropre = (a, b) => !village.maisons.some((m) => traverseMaison(m, a, b, 0.012))
    && !genants.some((o) => distanceSegment(o.x, o.z, ...a, ...b) < o.r + 0.008)
    && !champs.some((c) => distanceChampSegment(c, a, b) < 0.015);
  const arrondirSur = (pts, r = 0.055) => {
    if (pts.length < 3) return pts;
    const res = [pts[0]];
    const pousser = (q) => {
      const p = res[res.length - 1];
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.008) res.push(q);
    };
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const c = pts[i + 1];
      const l1 = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      const l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
      let ray = Math.min(r, l1 * 0.42, l2 * 0.42);
      let ok = false;
      while (ray >= 0.012) {
        const p0 = [b[0] + ((a[0] - b[0]) / l1) * ray, b[1] + ((a[1] - b[1]) / l1) * ray];
        const p2 = [b[0] + ((c[0] - b[0]) / l2) * ray, b[1] + ((c[1] - b[1]) / l2) * ray];
        const arc = [0, 0.25, 0.5, 0.75, 1].map((t) => {
          const w0 = (1 - t) * (1 - t);
          const w1 = 2 * t * (1 - t);
          const w2 = t * t;
          return [w0 * p0[0] + w1 * b[0] + w2 * p2[0], w0 * p0[1] + w1 * b[1] + w2 * p2[1]];
        });
        if (arc.every((q, k) => k === 0 || segmentPropre(arc[k - 1], q))) {
          for (const q of arc) pousser(q);
          ok = true;
          break;
        }
        ray *= 0.5;
      }
      if (!ok) pousser(b);
    }
    const fin = pts[pts.length - 1];
    if (res.length === 1 || Math.hypot(fin[0] - res[res.length - 1][0], fin[1] - res[res.length - 1][1]) > 1e-4) res.push(fin);
    return res;
  };
  const rues = [];
  const ruesMeta = [];
  const vu = new Set();
  const estNoeudArret = (n) => {
    const ls = adj.get(n);
    if (!ls || ls.length !== 2) return true;
    return ls[0].pave !== ls[1].pave;
  };
  const suivreChaine = (depart, lien) => {
    vu.add(lien.cleA);
    const chaine = [depart, lien.v];
    let prec = depart;
    let cur = lien.v;
    while (!estNoeudArret(cur)) {
      const next = adj.get(cur).find((l) => l.v !== prec && !vu.has(l.cleA));
      if (!next) break;
      vu.add(next.cleA);
      chaine.push(next.v);
      prec = cur;
      cur = next.v;
    }
    rues.push(arrondirSur(chaine.map((e) => e.p), 0.055));
    ruesMeta.push({ pave: lien.pave, largeur: lien.pave ? 0.12 : LARGEUR_RUE });
  };
  for (const [n, ls] of adj) {
    if (!estNoeudArret(n)) continue;
    for (const l of ls) if (!vu.has(l.cleA)) suivreChaine(n, l);
  }
  for (const [n, ls] of adj) {
    for (const l of ls) if (!vu.has(l.cleA)) suivreChaine(n, l);
  }
  // carrefours arrondis (disques de raccord aux embranchements)
  const jonctions = [];
  for (const [n, ls] of adj) {
    if (ls.length < 3 && !n.carrefour) continue;
    const pave = ls.some((l) => l.pave);
    jonctions.push({ x: n.p[0], z: n.p[1], pave, r: pave ? 0.078 : 0.062, deg: ls.length });
  }
  // ---- les habitants et les charrettes, par les rues seulement ----
  const reseau = { rues };
  const libre = (a, b) => {
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (dist > 1.55) return false;
    if (village.maisons.some((m) => traverseMaison(m, a, b, M))) return false;
    if (genants.some((o) => distanceSegment(o.x, o.z, ...a, ...b) < o.r + M)) return false;
    const n = Math.max(2, Math.ceil(dist / 0.02));
    for (let k = 1; k < n; k++) {
      if (!surUneRue(reseau, a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, 0.042)) return false;
    }
    return true;
  };
  /** « Tirer la corde » : d'une étape, droit à la plus lointaine encore joignable sur la chaussée (plus d'épingle à cheveux aux embranchements). */
  const tirer = (pts) => {
    const res = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !libre(pts[i], pts[j])) j--;
      res.push(pts[j]);
      i = j;
    }
    return res;
  };
  const epingle = (pts) => pts.some((q, i) => {
    if (i === 0 || i === pts.length - 1) return false;
    const [a, b] = [pts[i - 1], pts[i + 1]];
    const ux = q[0] - a[0];
    const uz = q[1] - a[1];
    const vx = b[0] - q[0];
    const vz = b[1] - q[1];
    return (ux * vx + uz * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1) < -0.5;
  });
  const arrondirSurRue = (pts, r = 0.055) => {
    if (pts.length < 3) return pts;
    const res = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const c = pts[i + 1];
      const l1 = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      const l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
      let ray = Math.min(r, l1 * 0.42, l2 * 0.42);
      let ok = false;
      while (ray >= 0.012) {
        const p0 = [b[0] + ((a[0] - b[0]) / l1) * ray, b[1] + ((a[1] - b[1]) / l1) * ray];
        const p2 = [b[0] + ((c[0] - b[0]) / l2) * ray, b[1] + ((c[1] - b[1]) / l2) * ray];
        const arc = [0, 0.25, 0.5, 0.75, 1].map((t) => {
          const w0 = (1 - t) * (1 - t);
          const w1 = 2 * t * (1 - t);
          const w2 = t * t;
          return [w0 * p0[0] + w1 * b[0] + w2 * p2[0], w0 * p0[1] + w1 * b[1] + w2 * p2[1]];
        });
        if (arc.every((q) => surUneRue(reseau, q[0], q[1], 0.044)) && arc.every((q, k) => k === 0 || segmentPropre(arc[k - 1], q))) {
          res.push(...arc);
          ok = true;
          break;
        }
        ray *= 0.5;
      }
      if (!ok) res.push(b);
    }
    res.push(pts[pts.length - 1]);
    return res;
  };
  const longueurPoly = (points) => {
    let L = 0;
    for (let e = 1; e < points.length; e++) L += Math.hypot(points[e][0] - points[e - 1][0], points[e][1] - points[e - 1][1]);
    return L;
  };
  const buts = etapes.filter((e) => e.but && adj.has(e));
  const nb = Math.min(PLAFONDS_CAMPAGNE.passants, Math.round(village.maisons.length * 0.75));
  const passants = [];
  for (let k = 0; k < nb; k++) {
    const m = village.maisons[k % village.maisons.length];
    const depart = etapes.find((e) => e.maison === m);
    if (!depart || !adj.has(depart)) continue;
    const possibles = buts.filter((e) => e !== depart && Math.hypot(e.p[0] - depart.p[0], e.p[1] - depart.p[1]) > 0.5 && Math.hypot(e.p[0] - depart.p[0], e.p[1] - depart.p[1]) < 3.2);
    let corde = null;
    for (let essai = 0; essai < 10 && !corde && possibles.length; essai++) {
      const but = possibles[Math.floor(hacher(k * 13 + essai, m.x + m.z, 60) * possibles.length)];
      const r = dijkstra([depart], { vers: but, permis: aretes, limite: 4.5 });
      if (!r.dist.has(but) || r.dist.get(but) < 0.35) continue;
      const c = tirer(remonter(but, r.avant).reverse().map((e) => e.p));
      if (!epingle(c)) corde = c;
    }
    if (!corde) continue;
    const u = (n) => hacher(m.x + k, m.z - k, 61 + n);
    const points = arrondirSurRue(corde);
    const longueur = longueurPoly(points);
    passants.push({
      points,
      longueur,
      vitesse: 0.065 + 0.03 * u(0),
      phase: u(1) * longueur * 2,
      habit: Math.floor(u(2) * 8),
      taille: 0.9 + 0.2 * u(3),
      chapeau: u(4) < 0.35,
      noctambule: u(5) < 0.3,
    });
  }
  // ---- charrettes : traversent chaque ville et chaque village par les plus longs axes de rues ----
  const charrettes = [];
  for (let l = 0; l < village.lieux.length && charrettes.length < PLAFONDS_CAMPAGNE.charrettes; l++) {
    const lieu = village.lieux[l];
    const butsLieu = buts.filter((e) => Math.hypot(e.p[0] - lieu.x, e.p[1] - lieu.z) <= lieu.rayon + 1.4);
    if (butsLieu.length < 2) continue;
    const trajets = [];
    for (let i = 0; i < butsLieu.length; i++) {
      const r = dijkstra([butsLieu[i]], { permis: aretes, limite: 5.5 });
      for (let j = i + 1; j < butsLieu.length; j++) {
        const d = r.dist.get(butsLieu[j]);
        if (!d || d < (lieu.principal ? 0.85 : 0.42)) continue;
        const brut = remonter(butsLieu[j], r.avant).reverse().map((e) => e.p);
        const c = tirer(brut);
        if (epingle(c)) continue;
        const points = arrondirSurRue(c, 0.06);
        const L = longueurPoly(points);
        if (L < (lieu.principal ? 0.8 : 0.4)) continue;
        // bonus si le trajet passe près du cœur du lieu (place/port)
        const dCentre = Math.min(...points.map((q) => Math.hypot(q[0] - lieu.x, q[1] - lieu.z)));
        const score = L + (dCentre < 0.7 ? 0.6 : 0);
        trajets.push({ points, longueur: L, score, a: butsLieu[i].p, b: butsLieu[j].p });
      }
    }
    trajets.sort((p, q) => q.score - p.score);
    const maxParLieu = lieu.principal && lieu.rang === 'ville' ? 2 : 1;
    const prisLieu = [];
    for (const tr of trajets) {
      if (prisLieu.length >= maxParLieu || charrettes.length >= PLAFONDS_CAMPAGNE.charrettes) break;
      // deuxième charrette en ville sur un axe distinct
      if (prisLieu.some((o) => Math.hypot(o.a[0] - tr.a[0], o.a[1] - tr.a[1]) < 0.7 && Math.hypot(o.b[0] - tr.b[0], o.b[1] - tr.b[1]) < 0.7)) continue;
      const idx = charrettes.length;
      const u = (n) => hacher(tr.a[0] + idx, tr.b[1] - l, 150 + n);
      charrettes.push({
        points: tr.points,
        longueur: tr.longueur,
        vitesse: 0.046 + 0.014 * u(0),
        phase: u(1) * tr.longueur * 2,
        chargement: Math.floor(u(2) * 4), // 0 sacs de grain, 1 tonneaux, 2 caisses/poissons, 3 foin
        habit: Math.floor(u(3) * 8),
        chapeau: u(4) < 0.65,
        lieu: l,
      });
      prisLieu.push(tr);
    }
  }
  const maisons = new Set(village.maisons.map((m) => cle([m.x, m.z])));
  const horsRues = village.chemins.filter((c) => {
    if (maisons.has(cle(c.a)) && maisons.has(cle(c.b))) return false;
    let couvert = 0;
    for (let t = 0.1; t < 0.95; t += 0.1) if (surUneRue(reseau, c.a[0] + (c.b[0] - c.a[0]) * t, c.a[1] + (c.b[1] - c.a[1]) * t, 0.15)) couvert++;
    return couvert < 6;
  });
  return { passants, rues, ruesMeta, jonctions, horsRues, charrettes };
}

/**
 * Trajet arrondi à chaque coude (D-069) : un arc (courbe de Bézier) de 0,07 u au plus de part et d'autre du
 * coude, au lieu d'un virage sec ; l'habitant tourne en marchant, comme on le fait.
 */
function arrondir(points, r = 0.07) {
  if (points.length < 3) return points;
  const res = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const [cx, cz] = points[i + 1];
    const l1 = Math.hypot(ax - bx, az - bz) || 1;
    const l2 = Math.hypot(cx - bx, cz - bz) || 1;
    const ra = Math.min(r, l1 * 0.45);
    const rb = Math.min(r, l2 * 0.45);
    const p0 = [bx + ((ax - bx) / l1) * ra, bz + ((az - bz) / l1) * ra];
    const p2 = [bx + ((cx - bx) / l2) * rb, bz + ((cz - bz) / l2) * rb];
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const a = (1 - t) * (1 - t);
      const b = 2 * t * (1 - t);
      const c = t * t;
      res.push([a * p0[0] + b * bx + c * p2[0], a * p0[1] + b * bz + c * p2[1]]);
    }
  }
  res.push(points[points.length - 1]);
  return res;
}

// ==================== mer ====================

/** Bancs de dauphins en eau profonde (loin des côtes) et baleine au large, devant la caméra de départ. */
function vieMarine(etat, N) {
  const bancs = [];
  const nb = N < SEUILS_CAMPAGNE.dauphins ? 0 : N < SEUILS_CAMPAGNE.secondBanc ? 1 : PLAFONDS_CAMPAGNE.bancs;
  if (nb) {
    const profond = (x, z) => echantillonner(etat, x, z).h < -0.55
      && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => echantillonner(etat, x + Math.cos(k * 0.785) * 1.5, z + Math.sin(k * 0.785) * 1.5).h < -0.4);
    const cands = [];
    for (const r of [7, 9, 11, 13, 15]) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2 + r * 0.37;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (profond(x, z)) cands.push({ x, z, prio: hacher(x, z, 70) });
      }
    }
    cands.sort((p, q) => p.prio - q.prio);
    for (const c of cands) {
      if (bancs.length >= nb) break;
      if (bancs.some((b) => Math.hypot(b.x - c.x, b.z - c.z) < 7)) continue;
      bancs.push({ x: c.x, z: c.z, r: 0.95 + 0.4 * hacher(c.x, c.z, 71), sens: hacher(c.x, c.z, 72) < 0.5 ? -1 : 1, phase: hacher(c.x, c.z, 73) * 40 });
    }
  }
  const baleine = N >= SEUILS_CAMPAGNE.baleine
    ? { x: VISEE[0] * 20.5 - VISEE[1] * 4, z: VISEE[1] * 20.5 + VISEE[0] * 4, r: 3.2, sens: 1, phase: 6 }
    : null;
  return { dauphins: bancs, baleine };
}

// ==================== calcul ====================

const VIDE = () => ({
  champs: [], animaux: [], bergers: [], passants: [], pecheurs: [], jardins: [], lieux: [],
  marche: { etals: [], badauds: [], fontaine: null, puits: null }, dauphins: [], baleine: null, chiens: [],
  rues: [], ruesMeta: [], jonctions: [], cheminsHorsRues: [],
  vie: { marchands: [], groupes: [], rondes: [], linges: [], charrettes: [], papillons: [], oiseaux: [], bancs: [], lanternes: [], assis: [], guirlandes: [] },
});

/** Distance d'un champ à un segment [a, b] (échantillonné tous les 0,04 u). */
function distanceChampSegment(c, a, b) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (distanceSegment(c.x, c.z, ...a, ...b) > Math.hypot(c.long, c.large) / 2 + 0.1) return Infinity;
  const n = Math.max(1, Math.ceil(l / 0.04));
  let d = Infinity;
  for (let k = 0; k <= n; k++) d = Math.min(d, distanceChamp(c, a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n));
  return d;
}

/**
 * Campagne et vie de l'archipel pour l'état `etat`, son village (calculerVillage), ses messages et ses
 * décors (calculerDecors : phares, balises, arbres et rochers à éviter ; facultatifs). Tout en coordonnées
 * logiques.
 */
export function calculerCampagne(etat, village, messages = [], decors = null) {
  const N = ordreDeChaine(messages ?? []).length;
  const res = VIDE();
  Object.assign(res, vieMarine(etat, N));
  if (!village?.lieux?.length) return res;
  res.lieux = village.lieux.map((l) => ({ x: l.x, z: l.z }));
  const iles = etiqueterIles(etat);

  // ---- champs : un parcellaire autour de chaque lieu, qui grandit avec lui ----
  const obstacles = obstaclesPort(village);
  const phares = decors?.phares ?? [];
  const balises = decors?.balises ?? [];
  const gene = (c) => village.reserves.some((r) => distanceChamp(c, r.x, r.z) < r.r + 0.05)
    || phares.some((p) => distanceChamp(c, p.x, p.z) < RAYONS.phare + 0.06)
    || balises.some((b) => distanceChamp(c, b.x, b.z) < 0.06)
    || village.chemins.some((ch) => distanceChampSegment(c, ch.a, ch.b) < ch.largeur * 0.5 + 0.04)
    || village.maisons.some((m) => distanceChamp(c, m.x, m.z) < 0.34)
    || village.terrainsABatir.some((m) => distanceChamp(c, m.x, m.z) < 0.3)
    || village.places.some((p) => distanceChamp(c, p.x, p.z) < p.r + 0.15)
    || obstacles.some((o) => [o.a, o.b, [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2]].some((p) => distanceChamp(c, ...p) < 0.35))
    || res.champs.some((f) => ECHANTILLONS.some(([a, b]) => distanceChamp(f, ...pointDuChamp(c, a * c.long, b * c.large)) < 0.06)
      || ECHANTILLONS.some(([a, b]) => distanceChamp(c, ...pointDuChamp(f, a * f.long, b * f.large)) < 0.06));
  // un champ pour deux maisons (18 au plus), autour des lieux, des plus proches aux plus lointains
  const nbChamps = Math.min(PLAFONDS_CAMPAGNE.champs, Math.floor(village.maisons.length / 2));
  const cases = village.lieux.flatMap((lieu, l) => casesDuLieu(lieu, l));
  cases.sort((p, q) => p.prio - q.prio || p.x - q.x || p.z - q.z);
  for (const c of cases) {
    if (res.champs.length >= nbChamps) break;
    const champ = champSurCase(etat, iles, c, gene);
    if (!champ) continue;
    const liste = ASSOLEMENTS[village.lieux[c.l].humeur] ?? ASSOLEMENTS.neutre;
    res.champs.push({ ...champ, culture: liste[Math.floor(c.u(45) * liste.length)], lieu: c.l });
  }
  // la ville a toujours son blé et son pré (ses deux premiers champs, s'il n'y en a pas d'autres)
  const deLaVille = res.champs.filter((c) => c.lieu === 0);
  if (deLaVille.length >= 1 && !deLaVille.some((c) => c.culture === 'ble')) deLaVille[0].culture = 'ble';
  if (deLaVille.length >= 2 && !deLaVille.some((c) => c.culture === 'pre')) deLaVille[1].culture = 'pre';

  // ---- bêtes des prés ----
  let pres = 0;
  res.champs.forEach((c, k) => {
    if (c.culture !== 'pre') return;
    const lieu = village.lieux[c.lieu];
    const u = hacher(c.x, c.z, 54);
    let espece;
    if (lieu.principal && pres === 0) espece = ['joie', 'calme', 'colere'].includes(lieu.humeur) ? 'vache' : 'mouton';
    else espece = u < 0.5 ? 'mouton' : u < 0.8 ? 'vache' : 'cheval';
    pres++;
    const v = hacher(c.x, c.z, 55);
    const nb = espece === 'mouton' ? 6 + Math.floor(v * 3) : espece === 'vache' ? 3 + (v < 0.5 ? 1 : 0) : 2 + (v < 0.4 ? 1 : 0);
    res.animaux.push(...betesDuPre(c, espece, nb, k).map((b) => ({ ...b, champ: k })));
  });

  // arbres et rochers qui restent une fois les champs posés (ceux que la scène affiche)
  const libres = decors ? filtrerDecors(decors, village, res) : { arbres: [], rochers: [] };
  const troncs = libres.arbres.map((a) => ({ x: a.x, z: a.z, r: RAYONS.tronc }));
  const rocs = libres.rochers.map((r) => ({ x: r.x, z: r.z, r: RAYONS.rocher * (r.echelle ?? 1) }));
  const batis = [
    ...village.maisons.map((m) => ({ x: m.x, z: m.z, r: rayonMaison(m) })),
    ...village.reserves,
  ];
  const libre = (x, z, r, penteMax = 0.5) => !troncs.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)
    && !rocs.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)
    && !batis.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)
    && !village.chemins.some((c) => distanceSegment(x, z, ...c.a, ...c.b) < c.largeur * 0.5 + r)
    && !res.champs.some((c) => distanceChamp(c, x, z) < r + 0.02)
    && !phares.some((p) => Math.hypot(p.x - x, p.z - z) < RAYONS.phare + r)
    && echantillonner(etat, x, z).h > 0.35 && pente(etat, x, z) < penteMax;

  // ---- troupeaux en liberté sur les hauteurs, avec leur berger et son chien ----
  const nbTroupeaux = N < SEUILS_CAMPAGNE.troupeau ? 0
    : Math.min(PLAFONDS_CAMPAGNE.troupeaux, 1 + Math.floor((N - SEUILS_CAMPAGNE.troupeau) / SEUILS_CAMPAGNE.parTroupeau));
  if (nbTroupeaux) {
    const foyer = etat.foyerVolcan ?? null;
    const cands = [];
    for (let z = -15; z <= 15; z += 0.6) {
      for (let x = -15; x <= 15; x += 0.6) {
        const s = echantillonner(etat, x, z);
        if (s.h < 0.75 || s.h > 1.75 || s.volc >= 0.1 || riviere(etat, x, z)) continue;
        if (foyer && Math.hypot(x - foyer.x, z - foyer.z) < 4.5) continue;
        if (pente(etat, x, z) >= 0.42) continue;
        if (village.maisons.some((m) => Math.hypot(m.x - x, m.z - z) < 2.2)) continue;
        if (village.reserves.some((r) => Math.hypot(r.x - x, r.z - z) < r.r + 0.6)) continue;
        if (res.champs.some((c) => distanceChamp(c, x, z) < 0.9)) continue;
        cands.push({ x, z, prio: hacher(x, z, 56) });
      }
    }
    cands.sort((p, q) => p.prio - q.prio);
    const ERRANCE = 0.06;
    const corps = RAYONS.mouton;
    let k = 0;
    for (const c of cands) {
      if (k >= nbTroupeaux) break;
      if (res.bergers.some((t) => Math.hypot(t.cx - c.x, t.cz - c.z) < 4)) continue;
      // moutons en tournesol autour du centre : chacun sa place, assez loin de ses voisins pour ne pas se toucher
      const nb = 6 + Math.floor(hacher(c.x, c.z, 57) * 4);
      const rot = hacher(c.x, c.z, 58) * Math.PI * 2;
      const moutons = [];
      for (let i = 0; i < 24 && moutons.length < nb; i++) {
        const r = 0.15 * Math.sqrt(i + 0.5);
        const x = c.x + Math.cos(i * 2.39996 + rot) * r;
        const z = c.z + Math.sin(i * 2.39996 + rot) * r;
        if (!libre(x, z, ERRANCE + corps)) continue;
        moutons.push({ espece: 'mouton', x, z, errance: ERRANCE, phase: hacher(x, z, 52) * Math.PI * 2, vitesse: 0.8 + 0.4 * hacher(x, z, 53), champ: -1 - k });
      }
      if (moutons.length < 4) continue;
      const rTroupeau = Math.max(...moutons.map((m) => Math.hypot(m.x - c.x, m.z - c.z))) + ERRANCE + corps;
      // le berger, appuyé sur son bâton, regarde ses bêtes ; le chien trotte en arc de l'autre côté
      let berger = null;
      for (let e = 0; e < 8 && !berger; e++) {
        const a = hacher(c.x, c.z, 62) * Math.PI * 2 + e * 0.785;
        const x = c.x + Math.cos(a) * (rTroupeau + 0.08);
        const z = c.z + Math.sin(a) * (rTroupeau + 0.08);
        if (libre(x, z, RAYONS.habitant + 0.02)) berger = { x, z, cap: Math.atan2(c.x - x, c.z - z), a, cx: c.x, cz: c.z };
      }
      if (!berger) continue;
      res.animaux.push(...moutons);
      res.bergers.push(berger);
      const R = rTroupeau + RAYONS.chien + 0.05;
      // son arc : de préférence à l'opposé du berger, sinon le côté libre le plus proche (pas dans l'eau, ni
      // sur une pente trop raide, ni dans un arbre ou un rocher)
      chien: for (const arc of [2.2, 1.6, 1.1]) {
        for (const d of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5, Math.PI]) {
          const a0 = berger.a + Math.PI + d - arc / 2;
          const ok = Array.from({ length: 13 }, (_, n) => a0 + (arc * n) / 12)
            .every((a) => libre(c.x + Math.cos(a) * R, c.z + Math.sin(a) * R, RAYONS.chien + 0.01, 0.85)
              && Math.hypot(c.x + Math.cos(a) * R - berger.x, c.z + Math.sin(a) * R - berger.z) > RAYONS.chien + RAYONS.habitant + 0.03);
          if (ok) {
            res.chiens.push({ x: c.x, z: c.z, r: R, a0, arc, phase: hacher(c.x, c.z, 63) * 30 });
            break chien;
          }
        }
      }
      k++;
    }
  }

  // ---- marché, puits, pêcheurs, habitants, jardins ----
  const principal = village.lieux[0];
  const place = village.places[0];
  if (place && principal.rang === 'ville') {
    res.marche.fontaine = { x: place.x, z: place.z };
    const etals = [];
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + hacher(place.x, place.z, 63) * 1.2;
      const x = place.x + Math.cos(a) * place.r * 0.86;
      const z = place.z + Math.sin(a) * place.r * 0.86;
      if (batis.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + RAYONS.etal + 0.03 && o.r < 0.3)) continue; // pas contre une maison
      etals.push({ x, z, cap: Math.atan2(place.x - x, place.z - z), couleur: Math.floor(hacher(x, z, 64) * 5) }); // l'étal regarde la fontaine
    }
    res.marche.etals = etals;
    const genantsPlace = [...batis.filter((o) => o.r < 0.3), { x: place.x, z: place.z, r: RAYONS.fontaine }, ...etals.map((e) => ({ x: e.x, z: e.z, r: RAYONS.etal }))];
    // Points d'intérêt vivants autour de la place (devant chaque étal + points de vue sur la fontaine)
    const arretsPlace = [];
    for (const e of etals) {
      for (const lat of [-0.045, 0.045]) {
        const x = e.x + Math.sin(e.cap) * 0.135 + Math.cos(e.cap) * lat;
        const z = e.z + Math.cos(e.cap) * 0.135 - Math.sin(e.cap) * lat;
        if (genantsPlace.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + RAYONS.habitant)) continue;
        arretsPlace.push({ x, z, cap: e.cap + Math.PI, role: 'etal' });
      }
      // le marchand derrière son étal, face à ses clients (hors réserve de la place et hors son propre étal)
      const x = e.x - Math.sin(e.cap) * 0.132;
      const z = e.z - Math.cos(e.cap) * 0.132;
      if (echantillonner(etat, x, z).h > 0.1
        && !batis.some((o) => o.r < 0.3 && Math.hypot(o.x - x, o.z - z) < o.r + RAYONS.habitant)
        && !village.maisons.some((m) => traverseMaison(m, [x, z], [x, z], RAYONS.habitant))
        && !genantsPlace.some((o) => (Math.abs(o.x - e.x) > 1e-6 || Math.abs(o.z - e.z) > 1e-6) && Math.hypot(o.x - x, o.z - z) < o.r + RAYONS.habitant)) {
        res.vie.marchands.push({ x, z, cap: e.cap, habit: Math.floor(hacher(e.x, e.z + 1, 66) * 8) });
      }
    }
    // Ajoute 4 arrêts de contemplation / discussion au bord de la fontaine
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.45 + hacher(place.x, place.z, 63);
      const rf = 0.158;
      const fx = place.x + Math.cos(a) * rf;
      const fz = place.z + Math.sin(a) * rf;
      if (!genantsPlace.some((o) => Math.hypot(o.x - fx, o.z - fz) < o.r + RAYONS.habitant)) {
        arretsPlace.push({ x: fx, z: fz, cap: Math.atan2(place.x - fx, place.z - fz), role: 'fontaine' });
      }
    }
    // Flâneurs de la place (8 à 10 visiteurs qui circulent d'étal en étal et autour de la fontaine, D-078)
    const nbFlaneurs = Math.min(10, arretsPlace.length);
    for (let i = 0; i < nbFlaneurs; i++) {
      const premier = arretsPlace[i];
      const circuit = [premier];
      for (let s = 1; s <= 3; s++) {
        const idx = (i + s * (1 + (i % 3))) % arretsPlace.length;
        const cand = arretsPlace[idx];
        if (!circuit.some((q) => Math.hypot(q.x - cand.x, q.z - cand.z) < 0.04)) circuit.push(cand);
      }
      res.marche.badauds.push({
        x: premier.x,
        z: premier.z,
        cap: premier.cap,
        habit: Math.floor(hacher(premier.x + i, premier.z, 66) * 8),
        chapeau: hacher(premier.x, premier.z + i, 67) < 0.32,
        centre: [place.x, place.z],
        arrets: circuit,
        vitesse: 0.052 + 0.022 * hacher(i, place.x, 68),
        phase: i * 4.7 + hacher(premier.x, premier.z, 69) * 8,
      });
    }
    // Guirlandes festives de fanions tendues entre les étals autour de la place (D-078)
    if (etals.length >= 2) {
      for (let k = 0; k < etals.length; k++) {
        const a = etals[k];
        const b = etals[(k + 1) % etals.length];
        res.vie.guirlandes.push({ a: [a.x, a.z], b: [b.x, b.z], graine: k });
      }
    }
  } else if (place) {
    res.marche.puits = { x: place.x, z: place.z }; // le puits du port, jusqu'à ce qu'il devienne une ville
  }
  for (const p of village.ports) {
    const [ax, az] = p.ponton.a;
    const [bx, bz] = p.ponton.b;
    const l = Math.hypot(bx - ax, bz - az) || 1;
    const ux = (bx - ax) / l;
    const uz = (bz - az) / l;
    // au bout exact du ponton, jambes pendantes au-dessus de l'eau (bout + dir utilisés en coordonnées monde)
    res.pecheurs.push({ x: bx - ux * 0.08, z: bz - uz * 0.08, bout: [bx, bz], dir: [ux, uz], cap: Math.atan2(ux, uz) });
  }
  const genants = [
    ...(village.chapelle ? [{ x: village.chapelle.x, z: village.chapelle.z, r: RAYONS.chapelle }] : []),
    ...(village.mairie ? [{ x: village.mairie.x, z: village.mairie.z, r: RAYONS.mairie }] : []),
    ...(village.moulin ? [{ x: village.moulin.x, z: village.moulin.z, r: RAYONS.moulin }] : []),
    ...phares.map((p) => ({ x: p.x, z: p.z, r: RAYONS.phare + 0.14 })),
    ...(res.marche.fontaine ? [{ ...res.marche.fontaine, r: RAYONS.fontaine }] : []),
    ...(res.marche.puits ? [{ ...res.marche.puits, r: RAYONS.puits }] : []),
    ...res.marche.etals.map((e) => ({ x: e.x, z: e.z, r: RAYONS.etal })),
    ...res.marche.badauds.map((b) => ({ x: b.x, z: b.z, r: RAYONS.habitant })),
    ...res.vie.marchands.map((b) => ({ x: b.x, z: b.z, r: RAYONS.habitant })),
    ...troncs,
    ...rocs,
  ];
  const vie = vieDesRues(etat, village, genants, place, res.champs);
  res.passants = vie.passants;
  res.rues = vie.rues;
  res.ruesMeta = vie.ruesMeta;
  res.jonctions = vie.jonctions;
  res.cheminsHorsRues = vie.horsRues;
  res.vie.charrettes = vie.charrettes;
  for (const m of village.maisons) {
    if (res.jardins.length >= PLAFONDS_CAMPAGNE.jardins) break;
    const fx = Math.sin(m.rot);
    const fz = Math.cos(m.rot);
    for (const cote of [-1, 1]) {
      const u = hacher(m.x, m.z, cote < 0 ? 67 : 68);
      if (u < 0.25) continue; // pas de fleurs de ce côté-là
      const x = m.x + fx * 0.2 * m.echelle + fz * 0.13 * cote * m.echelle;
      const z = m.z + fz * 0.2 * m.echelle - fx * 0.13 * cote * m.echelle;
      if (res.champs.some((c) => distanceChamp(c, x, z) < 0.03)) continue;
      if (village.chemins.some((c) => distanceSegment(x, z, ...c.a, ...c.b) < c.largeur * 0.5 + 0.02)) continue;
      if (surUneRue(res, x, z, LARGEUR_RUE / 2 + 0.03)) continue;
      res.jardins.push({ x, z, rot: u * 6.283, espece: u < 0.6 ? 'tulipe' : u < 0.85 ? 'marguerite' : 'lavande', couleur: Math.floor(hacher(x, z, 69) * 5), echelle: 0.8 + 0.3 * u });
    }
  }
  vieDesVilles(etat, res, village, genants, troncs, rocs, phares, place);
  return res;
}

/**
 * Vie des villes et des campagnes (D-070+), hors des rues, des maisons, des champs, des jardins et des bêtes :
 * - voisins qui bavardent au bord des rues (ville et villages) ;
 * - enfants qui courent en ronde dans l'herbe près de chaque lieu d'au moins 4 maisons ;
 * - linge qui sèche sur une corde derrière ou à côté de certaines maisons (emprise orientée) ;
 * - réverbères aux carrefours pavés, bancs sur la place, papillons dans les fleurs, oiseaux sur la place.
 */
function vieDesVilles(etat, res, village, genants, troncs, rocs, phares, place) {
  const pris = [];
  const occupe = (x, z, r) => pris.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r);
  const solLibre = (x, z, r, rue, { penteMax = 0.45, hMin = 0.2, horsPlace = true } = {}) => {
    const s = echantillonner(etat, x, z);
    if (s.h < hMin || s.volc >= 0.15 || pente(etat, x, z) >= penteMax) return false;
    if (horsPlace && place && Math.hypot(place.x - x, place.z - z) < place.r + r) return false;
    if (troncs.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)) return false;
    if (rocs.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)) return false;
    if (phares.some((p) => Math.hypot(p.x - x, p.z - z) < RAYONS.phare + r)) return false;
    if (genants.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)) return false;
    if (village.maisons.some((m) => traverseMaison(m, [x, z], [x, z], r))) return false;
    if (rue > 0 && surUneRue(res, x, z, rue)) return false;
    if (res.champs.some((c) => distanceChamp(c, x, z) < r + 0.02)) return false;
    if (res.jardins.some((j) => Math.hypot(j.x - x, j.z - z) < r + 0.02)) return false;
    if (res.animaux.some((b) => Math.hypot(b.x - x, b.z - z) < r + b.errance + RAYONS[b.espece])) return false;
    if (res.bergers.some((b) => Math.hypot(b.x - x, b.z - z) < r + RAYONS.habitant)) return false;
    if (res.chiens.some((c) => Math.hypot(c.x - x, c.z - z) < r + c.r + 0.06)) return false;
    if (occupe(x, z, r)) return false;
    return true;
  };
  const pres = (x, z, d) => village.maisons.some((m) => Math.hypot(m.x - x, m.z - z) < d);

  // 1. Voisins qui bavardent au bord des rues (à 0,16 u de l'axe : hors de portée des passants et charrettes)
  const BORD = 0.16;
  const candidats = [];
  res.rues.forEach((r, k) => {
    for (let i = 1; i < r.length - 1; i += 2) {
      const [x, z] = r[i];
      const dx = r[i + 1][0] - r[i - 1][0];
      const dz = r[i + 1][1] - r[i - 1][1];
      const l = Math.hypot(dx, dz) || 1;
      for (const cote of [-1, 1]) {
        candidats.push({
          x: x - (dz / l) * (BORD + 0.035) * cote,
          z: z + (dx / l) * (BORD + 0.035) * cote,
          cap: Math.atan2(dx, dz),
          u: hacher(x * 3 + cote, z + k, 130),
        });
      }
    }
  });
  candidats.sort((a, b) => a.u - b.u);
  const nbGroupes = Math.min(PLAFONDS_CAMPAGNE.groupes, Math.max(2, Math.round(village.maisons.length / 4)));
  for (const c of candidats) {
    if (res.vie.groupes.length >= nbGroupes) break;
    const R = 0.05;
    if (!pres(c.x, c.z, 0.95) || !solLibre(c.x, c.z, R + RAYONS.habitant, BORD)) continue;
    const n = c.u < 0.5 ? 2 : 3;
    const membres = [];
    for (let k = 0; k < n; k++) {
      const a = c.cap + (k / n) * Math.PI * 2 + 0.4;
      const x = c.x + Math.cos(a) * R;
      const z = c.z + Math.sin(a) * R;
      membres.push({ x, z, cap: Math.atan2(c.x - x, c.z - z), habit: Math.floor(hacher(x, z, 131) * 8), taille: 0.92 + 0.16 * hacher(x, z, 132), chapeau: hacher(x, z, 133) < 0.3 });
    }
    res.vie.groupes.push({ x: c.x, z: c.z, membres });
    pris.push({ x: c.x, z: c.z, r: R + RAYONS.habitant + 0.08 });
  }

  // 2. Enfants qui jouent en ronde : recherche en spirale dans l'herbe autour de chaque lieu d'au moins 4 maisons
  for (let li = 0; li < village.lieux.length && res.vie.rondes.length < PLAFONDS_CAMPAGNE.rondes; li++) {
    const lieu = village.lieux[li];
    if (lieu.maisons < 4) continue;
    let trouve = false;
    for (const R of [0.095, 0.08]) {
      const clearR = R + 0.045;
      for (let dist = 0.45; dist <= lieu.rayon + 0.45 && !trouve; dist += 0.15) {
        for (let k = 0; k < 18 && !trouve; k++) {
          const a = (k / 18) * Math.PI * 2 + hacher(lieu.x, lieu.z, 134) * 6.28;
          const x = lieu.x + Math.cos(a) * dist;
          const z = lieu.z + Math.sin(a) * dist;
          if (!pres(x, z, 1.05)) continue;
          if (!solLibre(x, z, clearR, 0.16, { penteMax: 0.38 })) continue;
          res.vie.rondes.push({
            x, z, r: R, n: 3, phase: hacher(x, z, 134) * 10, lieu: li,
            habits: [0, 1, 2].map((j) => Math.floor(hacher(x + j * 1.3, z, 135) * 8)),
          });
          pris.push({ x, z, r: clearR + 0.06 });
          trouve = true;
        }
      }
      if (trouve) break;
    }
  }

  // 3. Linge qui sèche sur une corde derrière ou sur le côté des maisons (cadre orienté exact, sans auto-collision)
  for (const m of village.maisons) {
    if (res.vie.linges.length >= PLAFONDS_CAMPAGNE.linges) break;
    if (hacher(m.x, m.z, 136) > 0.58) continue;
    const { hw, arriere } = cadreMaison(m);
    const fx = Math.sin(m.rot);
    const fz = Math.cos(m.rot);
    const rx = Math.cos(m.rot);
    const rz = -Math.sin(m.rot);
    // essaie derrière la maison, puis côté droit, puis côté gauche
    const essais = [
      [m.x - fx * (arriere + 0.085), m.z - fz * (arriere + 0.085), m.rot],
      [m.x + rx * (hw + 0.085), m.z + rz * (hw + 0.085), m.rot + Math.PI / 2],
      [m.x - rx * (hw + 0.085), m.z - rz * (hw + 0.085), m.rot + Math.PI / 2],
    ];
    for (const [x, z, rot] of essais) {
      const demiL = 0.068;
      const pA = [x + Math.cos(rot) * demiL, z - Math.sin(rot) * demiL];
      const pB = [x - Math.cos(rot) * demiL, z + Math.sin(rot) * demiL];
      if (!solLibre(x, z, 0.055, 0.1, { penteMax: 0.45, hMin: 0.18 })) continue;
      if (village.maisons.some((o) => traverseMaison(o, pA, pB, 0.025))) continue;
      if (surUneRue(res, pA[0], pA[1], 0.075) || surUneRue(res, pB[0], pB[1], 0.075)) continue;
      if (echantillonner(etat, pA[0], pA[1]).h < 0.16 || echantillonner(etat, pB[0], pB[1]).h < 0.16) continue;
      res.vie.linges.push({ x, z, rot, couleurs: hacher(x, z, 137) });
      pris.push({ x, z, r: 0.1 });
      break;
    }
  }

  // 4. Réverbères de rue au bord des rues pavées de la ville (allumés le soir)
  const candLanternes = [...(res.jonctions ?? []).filter((j) => j.pave).map((j) => [j.x, j.z])];
  res.rues.forEach((r, ri) => {
    if (!res.ruesMeta?.[ri]?.pave) return;
    for (let i = 1; i < r.length - 1; i += 3) candLanternes.push(r[i]);
  });
  for (const [jx, jz] of candLanternes) {
    if (res.vie.lanternes.length >= PLAFONDS_CAMPAGNE.lanternesRue) break;
    if (res.vie.lanternes.some((l) => Math.hypot(l.x - jx, l.z - jz) < 0.62)) continue;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + hacher(jx, jz, 140) * 1.5;
      const lx = jx + Math.cos(a) * 0.105;
      const lz = jz + Math.sin(a) * 0.105;
      if (!solLibre(lx, lz, 0.025, 0.072, { horsPlace: false, hMin: 0.14 })) continue;
      res.vie.lanternes.push({ x: lx, z: lz, rot: a });
      pris.push({ x: lx, z: lz, r: 0.045 });
      break;
    }
  }

  // 5. Bancs de bois autour de la place (entre les étals, face à la fontaine ou au puits) + villageois assis dessus
  if (place) {
    const baseAngle = hacher(place.x, place.z, 63) * 1.2;
    for (let k = 0; k < 4 && res.vie.bancs.length < PLAFONDS_CAMPAGNE.bancsPlace; k++) {
      const a = ((k + 0.5) / 4) * Math.PI * 2 + baseAngle;
      for (const ray of [place.r * 0.88, place.r * 0.72]) {
        const bx = place.x + Math.cos(a) * ray;
        const bz = place.z + Math.sin(a) * ray;
        if (!solLibre(bx, bz, 0.038, 0.06, { horsPlace: false, hMin: 0.14 })) continue;
        const rot = Math.atan2(place.x - bx, place.z - bz);
        res.vie.bancs.push({ x: bx, z: bz, rot });
        pris.push({ x: bx, z: bz, r: 0.075 });
        // 1 ou 2 habitants assis tranquillement sur ce banc à regarder la place et bavarder (D-078)
        const nbAssis = hacher(bx, bz, 150) < 0.6 ? 2 : 1;
        for (let s = 0; s < nbAssis; s++) {
          const lat = nbAssis === 1 ? 0 : (s === 0 ? -0.072 : 0.072);
          res.vie.assis.push({
            x: bx, z: bz, rot, lat,
            habit: Math.floor(hacher(bx + s, bz, 151) * 8),
            chapeau: hacher(bx, bz + s, 152) < 0.35,
            phase: hacher(bx + s * 2, bz, 153) * 20,
            voisin: nbAssis === 2 ? (s === 0 ? 1 : -1) : 0,
          });
        }
        break;
      }
    }
  }

  // 6. Papillons qui volettent au-dessus des champs fleuris (lavande, tournesols, blé) et des jardins
  for (const c of res.champs) {
    if (!['lavande', 'tournesol', 'ble'].includes(c.culture)) continue;
    const nb = c.culture === 'lavande' ? 4 : c.culture === 'tournesol' ? 3 : 2;
    for (let k = 0; k < nb && res.vie.papillons.length < PLAFONDS_CAMPAGNE.papillons; k++) {
      const a = (hacher(c.x + k, c.z, 141) - 0.5) * c.long * 0.75;
      const b = (hacher(c.x, c.z + k, 142) - 0.5) * c.large * 0.75;
      const [px, pz] = pointDuChamp(c, a, b);
      res.vie.papillons.push({ x: px, z: pz, r: 0.08 + 0.06 * hacher(px, pz, 143), phase: hacher(px, pz, 144) * 20, couleur: Math.floor(hacher(px, pz, 145) * 5) });
    }
  }
  for (let i = 0; i < res.jardins.length && res.vie.papillons.length < PLAFONDS_CAMPAGNE.papillons; i += 4) {
    const j = res.jardins[i];
    res.vie.papillons.push({ x: j.x, z: j.z, r: 0.06, phase: hacher(j.x, j.z, 144) * 20, couleur: Math.floor(hacher(j.x, j.z, 145) * 5) });
  }

  // 7. Petits oiseaux / pigeons vifs qui courent, picorent et volettent autour de la fontaine et sur la place
  if (place) {
    for (let k = 0; k < 9 && res.vie.oiseaux.length < PLAFONDS_CAMPAGNE.oiseaux; k++) {
      const a = (k / 9) * Math.PI * 2 + 0.3;
      const r = 0.145 + 0.12 * hacher(place.x + k, place.z, 146);
      const ox = place.x + Math.cos(a) * r;
      const oz = place.z + Math.sin(a) * r;
      if (genants.some((o) => Math.hypot(o.x - ox, o.z - oz) < o.r + 0.02)) continue;
      res.vie.oiseaux.push({
        x: ox, z: oz, cap: a + Math.PI * 0.7, phase: hacher(ox, oz, 147) * 15,
        centre: [place.x, place.z], rayon: r,
      });
    }
  }
}

/** Point d'un trajet (polyligne) à l'abscisse curviligne `s` (aller puis retour) : position et direction. */
export function pointSurTrajet(points, longueur, s) {
  const periode = 2 * longueur;
  let t = ((s % periode) + periode) % periode;
  const retour = t > longueur;
  if (retour) t = periode - t;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const l = Math.hypot(bx - ax, bz - az);
    if (t <= l || i === points.length - 1) {
      const f = l > 0 ? Math.min(1, t / l) : 0;
      const sens = retour ? -1 : 1;
      return { x: ax + (bx - ax) * f, z: az + (bz - az) * f, dx: ((bx - ax) / (l || 1)) * sens, dz: ((bz - az) / (l || 1)) * sens };
    }
    t -= l;
  }
  const [x, z] = points[points.length - 1];
  return { x, z, dx: 0, dz: 1 };
}

export { distanceSegment };
