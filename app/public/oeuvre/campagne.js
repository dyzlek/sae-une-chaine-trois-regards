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
export const PLAFONDS_CAMPAGNE = { champs: 18, troupeaux: 3, passants: 36, jardins: 96, bancs: 2 };
export const SEUILS_CAMPAGNE = { troupeau: 30, parTroupeau: 90, dauphins: 25, secondBanc: 120, baleine: 40 };

/**
 * Emprise au sol (rayon, u logiques) de ce qui ne doit pas se chevaucher : maison (× l'échelle du modèle),
 * chapelle, moulin, phare, tronc et houppier d'un arbre (× son échelle), mobilier de la place, habitant, bêtes
 * (demi-longueur du corps).
 */
export const RAYONS = {
  maison: 0.17, chapelle: 0.3, moulin: 0.26, phare: 0.3, tronc: 0.05, houppier: 0.2, rocher: 0.12,
  fontaine: 0.1, puits: 0.08, etal: 0.1, habitant: 0.03, mouton: 0.055, vache: 0.085, cheval: 0.095, chien: 0.045,
};
/** Facteur d'emprise de chaque modèle de maison (maisons.js : pêcheur, à étage, longère, à auvent). */
const EMPRISE_MODELE = [1, 1.05, 1.3, 1.15];
export const rayonMaison = (m) => RAYONS.maison * (m.echelle ?? 1) * (EMPRISE_MODELE[m.modele] ?? 1);

/** Largeur, profondeur et avancée devant la façade (auvent) de chaque modèle de maison, en u du monde (maisons.js). */
const DIMS_MODELE = [[1.05, 0.72, 0], [1.0, 0.8, 0], [1.7, 0.68, 0], [1.04, 0.9, 0.29]];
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
    ...village.maisons.map((m) => ({ x: m.x, z: m.z, r: 0.34 * (m.modele === 2 ? 1.35 : 1) })),
    ...(village.chapelle ? [{ x: village.chapelle.x, z: village.chapelle.z, r: 0.5 }] : []),
    ...(village.moulin ? [{ x: village.moulin.x, z: village.moulin.z, r: 0.42 }] : []),
    ...village.places.map((p) => ({ x: p.x, z: p.z, r: p.r + 0.08 })),
  ];
  const surBati = (x, z, marge) => batis.some((b) => Math.hypot(x - b.x, z - b.z) < b.r + marge);
  const surChemin = (x, z, marge) => village.chemins.some((c) => distanceSegment(x, z, ...c.a, ...c.b) < c.largeur * 0.8 + marge);
  const obstacles = obstaclesPort(village);
  const surPort = (x, z, marge = 0) => obstacles.some((o) => distanceSegment(x, z, ...o.a, ...o.b) < 0.3 + marge);
  const contrePhare = (x, z, r) => decors.phares.some((p) => Math.hypot(x - p.x, z - p.z) < RAYONS.phare + r);
  const champs = campagne?.champs ?? [];
  const dansUnChamp = (x, z, marge) => champs.some((c) => distanceChamp(c, x, z) <= marge);
  return {
    arbres: decors.arbres.filter((a) => !surBati(a.x, a.z, 0.06) && !surChemin(a.x, a.z, 0.05) && !surPort(a.x, a.z, 0.1)
      && !dansUnChamp(a.x, a.z, 0.12) && !contrePhare(a.x, a.z, RAYONS.houppier * (a.echelle ?? 1))),
    rochers: decors.rochers.filter((r) => !surBati(r.x, r.z, 0.15) && !surChemin(r.x, r.z, 0.05) && !surPort(r.x, r.z)
      && !dansUnChamp(r.x, r.z, 0.08) && !contrePhare(r.x, r.z, 0.1)),
    phares: decors.phares,
    balises: decors.balises,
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
    ...(village.moulin ? [{ x: village.moulin.x, z: village.moulin.z, r: 0.42 }] : []),
    ...village.places.map((p) => ({ x: p.x, z: p.z, r: p.r + 0.08 })),
  ];
  const obstacles = obstaclesPort(village);
  const cultives = (campagne?.champs ?? []).filter((c) => c.culture !== 'pre');
  return (x, z) => batis.some((b) => Math.hypot(x - b.x, z - b.z) < b.r - 0.04)
    || village.chemins.some((c) => distanceSegment(x, z, ...c.a, ...c.b) < c.largeur * 0.8)
    || obstacles.some((o) => distanceSegment(x, z, ...o.a, ...o.b) < 0.35)
    || cultives.some((c) => distanceChamp(c, x, z) <= 0.015);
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
 * Habitants qui marchent : chacun sort par sa porte et va, par le plus court chemin, jusqu'à la place, au
 * port, à une tête de pont ou chez un voisin (but tiré par un hachage), puis revient sur ses pas : un
 * aller-retour sans fin, avec des haltes (rendu : faune.js). Le plus court chemin est cherché dans un graphe
 * « à vue » : les seuils, les coins des maisons, le tour de la place et des obstacles, reliés quand le pas
 * ne traverse aucune maison (rectangle de son plan au sol), la fontaine, un étal, le puits, un client ou un
 * tronc (`genants`). On contourne donc les maisons par leurs coins, comme dans une rue.
 */
function passantsDuVillage(village, genants, place) {
  const M = MARGE_PASSANT;
  const M2 = M + 0.012;
  const { noeuds, cle } = grapheChemins(village.chemins);
  const maisonEn = new Map(village.maisons.map((m) => [cle([m.x, m.z]), m]));
  const dansUneMaison = (p) => village.maisons.some((m) => traverseMaison(m, p, p, M));
  const dansUnObstacle = (p) => genants.some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < o.r + M);
  const etapes = village.maisons.map((m) => ({ p: seuil(m), maison: m, but: true }));
  const ajouter = (p, but = false) => {
    if (!dansUneMaison(p) && !dansUnObstacle(p)) etapes.push({ p, but });
  };
  for (const n of noeuds.values()) if (!maisonEn.has(cle([n.x, n.z]))) ajouter(pousser([n.x, n.z], genants), true);
  if (place) for (let k = 0; k < 8; k++) ajouter(pousser([place.x + Math.cos(k * 0.785 + 0.2) * 0.22, place.z + Math.sin(k * 0.785 + 0.2) * 0.22], genants), true);
  for (const m of village.maisons) for (const c of coinsMaison(m, M2)) ajouter(c);
  const pres = (o) => village.maisons.some((m) => Math.hypot(m.x - o.x, m.z - o.z) < 1.4);
  for (const o of genants) {
    if (!pres(o)) continue;
    for (let k = 0; k < 6; k++) ajouter([o.x + Math.cos(k * 1.047 + 0.5) * (o.r + M2) * 1.08, o.z + Math.sin(k * 1.047 + 0.5) * (o.r + M2) * 1.08]);
  }
  for (const e of etapes) e.voisins = [];
  for (let i = 0; i < etapes.length; i++) {
    for (let j = i + 1; j < etapes.length; j++) {
      const a = etapes[i].p;
      const b = etapes[j].p;
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d > 1.6 || d < 0.02) continue;
      if (village.maisons.some((m) => traverseMaison(m, a, b, M))) continue;
      if (genants.some((o) => distanceSegment(o.x, o.z, ...a, ...b) < o.r + M)) continue;
      etapes[i].voisins.push([etapes[j], d]);
      etapes[j].voisins.push([etapes[i], d]);
    }
  }
  /** Plus court chemin (Dijkstra) de `de` à `vers`, ou null. */
  const chemin = (de, vers) => {
    const dist = new Map([[de, 0]]);
    const avant = new Map();
    const ouverts = new Set([de]);
    while (ouverts.size) {
      let ici = null;
      for (const n of ouverts) if (!ici || dist.get(n) < dist.get(ici)) ici = n;
      ouverts.delete(ici);
      if (ici === vers) break;
      for (const [v, d] of ici.voisins) {
        const nd = dist.get(ici) + d;
        if (nd < (dist.get(v) ?? Infinity) && nd < 4) {
          dist.set(v, nd);
          avant.set(v, ici);
          ouverts.add(v);
        }
      }
    }
    if (!dist.has(vers)) return null;
    const res = [vers];
    while (res[0] !== de) res.unshift(avant.get(res[0]));
    return { etapes: res, longueur: dist.get(vers) };
  };
  const buts = etapes.filter((e) => e.but);
  const nb = Math.min(PLAFONDS_CAMPAGNE.passants, Math.round(village.maisons.length * 0.75));
  const res = [];
  for (let k = 0; k < nb; k++) {
    const m = village.maisons[k % village.maisons.length];
    const depart = etapes.find((e) => e.maison === m);
    if (!depart?.voisins.length) continue;
    // un but entre 0,6 et 3 u de chez soi, tiré au hasard (hachage)
    const possibles = buts.filter((e) => e !== depart && Math.hypot(e.p[0] - depart.p[0], e.p[1] - depart.p[1]) > 0.6 && Math.hypot(e.p[0] - depart.p[0], e.p[1] - depart.p[1]) < 3);
    let route = null;
    for (let essai = 0; essai < 4 && !route && possibles.length; essai++) {
      route = chemin(depart, possibles[Math.floor(hacher(k * 13 + essai, m.x + m.z, 60) * possibles.length)]);
    }
    if (!route || route.longueur < 0.35) continue;
    const u = (n) => hacher(m.x + k, m.z - k, 61 + n);
    const points = arrondir(route.etapes.map((e) => e.p));
    let longueur = 0;
    for (let e = 1; e < points.length; e++) longueur += Math.hypot(points[e][0] - points[e - 1][0], points[e][1] - points[e - 1][1]);
    res.push({
      points,
      longueur,
      vitesse: 0.06 + 0.03 * u(0), // u logiques par seconde (~0,2 à 0,3 dans le monde)
      phase: u(1) * route.longueur * 2,
      habit: Math.floor(u(2) * 8),
      taille: 0.9 + 0.2 * u(3),
      chapeau: u(4) < 0.35,
      noctambule: u(5) < 0.3, // sort encore la nuit, sa lanterne à la main
    });
  }
  return res;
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
    const ERRANCE = 0.075;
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
        const r = 0.178 * Math.sqrt(i + 0.5);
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
    for (const e of etals) {
      // un ou deux clients devant chaque étal, côté fontaine
      for (let c = 0; c < 1 + (hacher(e.x, e.z, 65) < 0.5 ? 1 : 0); c++) {
        const lat = (c === 0 ? -1 : 1) * 0.05;
        const x = e.x + Math.sin(e.cap) * 0.14 + Math.cos(e.cap) * lat;
        const z = e.z + Math.cos(e.cap) * 0.14 - Math.sin(e.cap) * lat;
        if (genantsPlace.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + RAYONS.habitant)) continue;
        res.marche.badauds.push({ x, z, cap: e.cap + Math.PI, habit: Math.floor(hacher(e.x + c, e.z, 66) * 8) });
      }
    }
  } else if (place) {
    res.marche.puits = { x: place.x, z: place.z }; // le puits du port, jusqu'à ce qu'il devienne une ville
  }
  for (const p of village.ports) {
    const [ax, az] = p.ponton.a;
    const [bx, bz] = p.ponton.b;
    const l = Math.hypot(bx - ax, bz - az) || 1;
    // au bout du ponton, assis face au large
    res.pecheurs.push({ x: bx - ((bx - ax) / l) * 0.08, z: bz - ((bz - az) / l) * 0.08, cap: Math.atan2(bx - ax, bz - az) });
  }
  const genants = [
    ...(village.chapelle ? [{ x: village.chapelle.x, z: village.chapelle.z, r: RAYONS.chapelle }] : []),
    ...(village.moulin ? [{ x: village.moulin.x, z: village.moulin.z, r: RAYONS.moulin }] : []),
    ...(res.marche.fontaine ? [{ ...res.marche.fontaine, r: RAYONS.fontaine }] : []),
    ...(res.marche.puits ? [{ ...res.marche.puits, r: RAYONS.puits }] : []),
    ...res.marche.etals.map((e) => ({ x: e.x, z: e.z, r: RAYONS.etal })),
    ...res.marche.badauds.map((b) => ({ x: b.x, z: b.z, r: RAYONS.habitant })),
    ...troncs,
  ];
  res.passants = passantsDuVillage(village, genants, place);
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
      res.jardins.push({ x, z, rot: u * 6.283, espece: u < 0.6 ? 'tulipe' : u < 0.85 ? 'marguerite' : 'lavande', couleur: Math.floor(hacher(x, z, 69) * 5), echelle: 0.8 + 0.3 * u });
    }
  }
  return res;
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
