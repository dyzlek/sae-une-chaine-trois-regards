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

import { echantillonner, pente, facteurPlage } from './decors.js';
import { hacher, distanceSegment, etiqueterIles, ileEn, riviere, obstaclesPort } from './village.js';
import { ordreDeChaine } from './sculpture.js';

export const CULTURES = ['ble', 'lavande', 'tournesol', 'pre', 'foin', 'labour'];
export const ESPECES_ANIMAUX = ['mouton', 'vache', 'cheval'];
export const PLAFONDS_CAMPAGNE = { champs: 18, troupeaux: 3, passants: 36, jardins: 96, bancs: 2 };
export const SEUILS_CAMPAGNE = { troupeau: 30, parTroupeau: 90, dauphins: 25, secondBanc: 120, baleine: 40 };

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

/** Bêtes d'un pré : réparties dans le champ, chacune broute autour de sa place sans en sortir. */
function betesDuPre(c, espece, nb, k) {
  const res = [];
  const errance = espece === 'mouton' ? 0.07 : 0.1;
  const margeA = c.long / 2 - errance - 0.08;
  const margeB = c.large / 2 - errance - 0.08;
  for (let essai = 0; essai < 40 && res.length < nb; essai++) {
    const a = (hacher(c.x + essai, c.z, 50 + k) - 0.5) * 2 * margeA;
    const b = (hacher(c.x, c.z + essai, 51 + k) - 0.5) * 2 * margeB;
    const [x, z] = pointDuChamp(c, a, b);
    if (res.some((r) => Math.hypot(r.x - x, r.z - z) < (espece === 'mouton' ? 0.09 : 0.16))) continue;
    res.push({ espece, x, z, errance, phase: hacher(x, z, 52) * Math.PI * 2, vitesse: 0.8 + 0.4 * hacher(x, z, 53) });
  }
  return res;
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

/**
 * Habitants qui marchent : chacun part de sa maison et suit quelques chemins (marche au hasard, fixée par
 * un hachage), puis revient sur ses pas : un aller-retour sans fin, avec des haltes (rendu : faune.js).
 */
function passantsDuVillage(village) {
  const { noeuds, cle } = grapheChemins(village.chemins);
  const nb = Math.min(PLAFONDS_CAMPAGNE.passants, Math.round(village.maisons.length * 0.75));
  const res = [];
  for (let k = 0; k < nb; k++) {
    const m = village.maisons[k % village.maisons.length];
    const depart = noeuds.get(cle([m.x, m.z]));
    if (!depart || !depart.voisins.length) continue;
    const points = [[depart.x, depart.z]];
    let prec = null;
    let ici = depart;
    let longueur = 0;
    for (let pas = 0; pas < 7; pas++) {
      const choix = ici.voisins.filter((v) => v !== prec);
      const liste = choix.length ? choix : ici.voisins;
      const suivant = liste[Math.floor(hacher(k * 13 + pas, m.x + m.z, 60) * liste.length)];
      longueur += Math.hypot(suivant.x - ici.x, suivant.z - ici.z);
      points.push([suivant.x, suivant.z]);
      prec = ici;
      ici = suivant;
      if (longueur > 3.2) break;
    }
    if (longueur < 0.35) continue;
    const u = (n) => hacher(m.x + k, m.z - k, 61 + n);
    res.push({
      points,
      longueur,
      vitesse: 0.05 + 0.03 * u(0), // u logiques par seconde (~0,2 à 0,27 dans le monde)
      phase: u(1) * longueur * 2,
      habit: Math.floor(u(2) * 8),
      taille: 0.9 + 0.2 * u(3),
      chapeau: u(4) < 0.35,
      noctambule: u(5) < 0.3, // sort encore la nuit, sa lanterne à la main
    });
  }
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
  marche: { etals: [], badauds: [], fontaine: null, puits: null }, dauphins: [], baleine: null,
});

/**
 * Campagne et vie de l'archipel pour l'état `etat`, son village (calculerVillage) et ses messages.
 * Tout en coordonnées logiques.
 */
export function calculerCampagne(etat, village, messages = []) {
  const N = ordreDeChaine(messages ?? []).length;
  const res = VIDE();
  Object.assign(res, vieMarine(etat, N));
  if (!village?.lieux?.length) return res;
  res.lieux = village.lieux.map((l) => ({ x: l.x, z: l.z }));
  const iles = etiqueterIles(etat);

  // ---- champs : un parcellaire autour de chaque lieu, qui grandit avec lui ----
  const obstacles = obstaclesPort(village);
  const gene = (c) => village.reserves.some((r) => distanceChamp(c, r.x, r.z) < r.r + 0.05)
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

  // ---- troupeaux en liberté sur les hauteurs, avec leur berger ----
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
    const troupeaux = [];
    for (const c of cands) {
      if (troupeaux.length >= nbTroupeaux) break;
      if (troupeaux.some((t) => Math.hypot(t.x - c.x, t.z - c.z) < 4)) continue;
      troupeaux.push(c);
    }
    troupeaux.forEach((t, k) => {
      const nb = 6 + Math.floor(hacher(t.x, t.z, 57) * 4);
      for (let i = 0; i < nb; i++) {
        const a = hacher(t.x + i, t.z, 58) * Math.PI * 2;
        const r = 0.1 + 0.4 * Math.sqrt(hacher(t.x, t.z + i, 59));
        const x = t.x + Math.cos(a) * r;
        const z = t.z + Math.sin(a) * r;
        if (echantillonner(etat, x, z).h < 0.4) continue;
        res.animaux.push({ espece: 'mouton', x, z, errance: 0.16, phase: hacher(x, z, 52) * Math.PI * 2, vitesse: 0.8 + 0.4 * hacher(x, z, 53), champ: -1 - k });
      }
      const ab = hacher(t.x, t.z, 62) * Math.PI * 2;
      res.bergers.push({ x: t.x + Math.cos(ab) * 0.6, z: t.z + Math.sin(ab) * 0.6, cap: ab + Math.PI });
    });
  }

  // ---- habitants, pêcheurs, marché, puits, jardins ----
  res.passants = passantsDuVillage(village);
  for (const p of village.ports) {
    const [ax, az] = p.ponton.a;
    const [bx, bz] = p.ponton.b;
    const l = Math.hypot(bx - ax, bz - az) || 1;
    // au bout du ponton, assis face au large
    res.pecheurs.push({ x: bx - ((bx - ax) / l) * 0.08, z: bz - ((bz - az) / l) * 0.08, cap: Math.atan2(bx - ax, bz - az) });
  }
  const principal = village.lieux[0];
  const place = village.places[0];
  if (place && principal.rang === 'ville') {
    res.marche.fontaine = { x: place.x, z: place.z };
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + hacher(place.x, place.z, 63) * 1.2;
      const x = place.x + Math.cos(a) * place.r * 0.74;
      const z = place.z + Math.sin(a) * place.r * 0.74;
      const cap = Math.atan2(place.x - x, place.z - z); // l'étal regarde la fontaine
      res.marche.etals.push({ x, z, cap, couleur: Math.floor(hacher(x, z, 64) * 5) });
      // un ou deux clients devant chaque étal
      for (let c = 0; c < 1 + (hacher(x, z, 65) < 0.5 ? 1 : 0); c++) {
        const lat = (c === 0 ? -1 : 1) * 0.05;
        res.marche.badauds.push({
          x: x + Math.sin(cap) * 0.12 + Math.cos(cap) * lat,
          z: z + Math.cos(cap) * 0.12 - Math.sin(cap) * lat,
          cap: cap + Math.PI,
          habit: Math.floor(hacher(x + c, z, 66) * 8),
        });
      }
    }
  } else if (place && principal.rang === 'village') {
    res.marche.puits = { x: place.x, z: place.z };
  }
  for (const m of village.maisons) {
    if (res.jardins.length >= PLAFONDS_CAMPAGNE.jardins) break;
    const fx = Math.sin(m.rot);
    const fz = Math.cos(m.rot);
    for (const cote of [-1, 1]) {
      const u = hacher(m.x, m.z, cote < 0 ? 67 : 68);
      if (u < 0.25) continue; // pas de fleurs de ce côté-là
      const x = m.x + fx * 0.2 * m.echelle + fz * 0.13 * cote * m.echelle;
      const z = m.z + fz * 0.2 * m.echelle - fx * 0.13 * cote * m.echelle;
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
