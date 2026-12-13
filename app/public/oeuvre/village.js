// O3 · Village, port et hameaux (sans Three.js : testé dans Node, tests/village.test.js).
//
// Le village grandit avec la chaîne : les habitants s'installent quand l'île est assez grande.
// - Au 12e message, un port s'ouvre sur le meilleur abri de l'archipel : une anse (terre autour d'une
//   eau profonde), avec du terrain doux derrière pour bâtir, loin du volcan. Un ponton de bois d'abord,
//   une digue de pierre avec son feu à partir du 40e message.
// - Puis une maison tous les 6 messages (48 au plus, D-067) : d'abord sur le front de mer, puis en remontant
//   la pente ; à partir de la 7e, une sur trois va dans un hameau d'une autre île (6 maisons au plus,
//   avec son ponton et sa barque). Les volets de chaque maison prennent la couleur du nœud du message
//   qui l'a « bâtie » (le 12e, le 18e, le 24e… de la chaîne).
// - Chaque lieu habité a un nom (toponymes.js) et un rang : le port devient une ville à 14 maisons, un
//   hameau devient un village à 4.
// - Un moulin sur la colline au 60e message, une chapelle au 90e ; leurs places sont réservées dès le
//   début pour que les maisons déjà bâties ne bougent jamais quand ils arrivent.
// - Stabilité : le site du port est choisi sur l'île telle qu'elle était au 12e message (sa fondation),
//   celui des hameaux sur l'île du 60e (la 1re maison de hameau) ; ensuite chaque port reste à moins de
//   1,6 u de sa fondation tant qu'il y trouve un abri valable (il suit le rivage qui avance). Sinon il
//   est refondé sur le site de l'étape suivante (36e, 60e… message) encore valable. Le village ne saute
//   donc pas d'une île à l'autre à chaque message.
// - Des chemins de terre relient les maisons à la place du port (arbre couvrant de poids minimal).
// - Des ponts relient les îles : le 1er au 50e message, puis un tous les 60 (4 au plus), sur les détroits
//   les plus courts (pierre à arches pour le 1er, le 3e et ceux près du village, bois sur chevalets sinon). Chacun est choisi sur
//   l'île de son apparition et gardé tant qu'il enjambe toujours l'eau entre deux îles.
// Aucun tirage : les variations (modèle, teinte, lumière) viennent d'un hachage de la position.

import { smoothstep } from './alea.js';
import { COTE, TAILLE, etatInitial } from './terrain.js';
import { echantillonner, pente, facteurPlage } from './decors.js';
import { ordreDeChaine, sculpter } from './sculpture.js';
import { CAP_FACE_AU_VENT } from './vent.js';
import { humeurDuSite, nommer, rangDuLieu } from './toponymes.js';

export const PLAFONDS_VILLAGE = { maisons: 48, village: 28, hameau: 6, hameaux: 4, barques: 6, ponts: 4 };
export const SEUILS_VILLAGE = { port: 12, parMaison: 6, digue: 40, moulin: 60, mairie: 75, chapelle: 90, pont: 50, parPont: 60 };
/** Maisons bâties au village avant que les hameaux commencent (puis une sur trois va dans un hameau). */
const MAISONS_AVANT_HAMEAUX = 6;
/** Rayons (u logiques) où se bâtissent les maisons autour du centre ; les champs viennent au-delà (campagne.js). */
export const RAYONS_BATIS = { ville: 4.0, hameau: 1.75 };

/** Modèles de maisons (maisons.js) : pêcheur, étage, longère, croupe, colombage, boutique, manoir. */
export const MODELES_MAISONS = ['pecheur', 'etage', 'longere', 'croupe', 'colombage', 'boutique', 'manoir'];

const PAS = 0.2; // grille des emplacements constructibles (unités logiques)
const X0 = -17;
const NG = Math.round(34 / PAS) + 1;
const VISEE = [0.246, 0.969]; // direction de la caméra de départ (scene.js), vue de dessus

/** Hachage déterministe d'une position (mêmes coordonnées → même valeur dans [0 ; 1[). */
export function hacher(x, z, k = 0) {
  let h = 2166136261 ^ Math.imul(k + 1, 0x9e3779b1);
  h = Math.imul(h ^ (Math.round(x * 1000) | 0), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h ^ (Math.round(z * 1000) | 0), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const hauteur = (etat, x, z) => echantillonner(etat, x, z).h;

export function riviere(etat, x, z) {
  const f = (v) => Math.round(((v + TAILLE / 2) / TAILLE) * (COTE - 1));
  const ix = Math.min(COTE - 1, Math.max(0, f(x)));
  const iz = Math.min(COTE - 1, Math.max(0, f(z)));
  return etat.river?.[iz * COTE + ix] ? 1 : 0;
}

/** Îles = composantes connexes de la terre (h > 0,05) sur la grille 48 × 48. */
export function etiqueterIles(etat) {
  const lab = new Int16Array(COTE * COTE).fill(-1);
  const aires = [];
  const pile = [];
  for (let i = 0; i < lab.length; i++) {
    if (lab[i] !== -1 || etat.h[i] <= 0.05) continue;
    const id = aires.length;
    let aire = 0;
    lab[i] = id;
    pile.push(i);
    while (pile.length) {
      const c = pile.pop();
      aire++;
      const cx = c % COTE;
      const cz = (c - cx) / COTE;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= COTE || nz >= COTE) continue;
        const v = nz * COTE + nx;
        if (lab[v] === -1 && etat.h[v] > 0.05) {
          lab[v] = id;
          pile.push(v);
        }
      }
    }
    aires.push(aire);
  }
  return { lab, aires };
}

/** Île d'un point : la cellule de terre la plus proche (le point lui-même peut être sur le rivage). */
export function ileEn(iles, x, z) {
  const fx = ((x + TAILLE / 2) / TAILLE) * (COTE - 1);
  const fz = ((z + TAILLE / 2) / TAILLE) * (COTE - 1);
  let meilleure = -1;
  let dMin = Infinity;
  for (let iz = Math.floor(fz); iz <= Math.floor(fz) + 1; iz++) {
    for (let ix = Math.floor(fx); ix <= Math.floor(fx) + 1; ix++) {
      if (ix < 0 || iz < 0 || ix >= COTE || iz >= COTE) continue;
      const l = iles.lab[iz * COTE + ix];
      const d = (ix - fx) ** 2 + (iz - fz) ** 2;
      if (l >= 0 && d < dMin) {
        dMin = d;
        meilleure = l;
      }
    }
  }
  return meilleure;
}

/** Grille des emplacements (pas 0,2) : altitude, île, et si l'on peut y bâtir (terre douce, hors volcan et rivière). */
function grilleTerrain(etat, iles) {
  const foyer = etat.foyerVolcan ?? null;
  const g = {
    h: new Float32Array(NG * NG),
    ile: new Int16Array(NG * NG),
    ok: new Uint8Array(NG * NG),
    haut: new Uint8Array(NG * NG), // emplacement de moulin (colline dégagée)
    warm: new Float32Array(NG * NG),
  };
  for (let iz = 0; iz < NG; iz++) {
    for (let ix = 0; ix < NG; ix++) {
      const i = iz * NG + ix;
      const x = X0 + ix * PAS;
      const z = X0 + iz * PAS;
      const s = echantillonner(etat, x, z);
      g.h[i] = s.h;
      g.warm[i] = s.warm;
      g.ile[i] = s.h > -0.3 ? ileEn(iles, x, z) : -1;
      if (s.h < 0.2 || s.h > 1.7 || s.volc >= 0.2 || Math.hypot(x, z) > 16.4) continue;
      if (foyer && Math.hypot(x - foyer.x, z - foyer.z) < 3.6) continue;
      if (riviere(etat, x, z)) continue;
      const p = pente(etat, x, z);
      if (s.h <= 1.45 && p < 0.42) g.ok[i] = 1;
      if (s.h >= 0.55 && p < 0.5) g.haut[i] = 1;
    }
  }
  return g;
}

const indexDe = (x, z) => {
  const ix = Math.round((x - X0) / PAS);
  const iz = Math.round((z - X0) / PAS);
  return ix < 0 || iz < 0 || ix >= NG || iz >= NG ? -1 : iz * NG + ix;
};

/** Parcourt les points de la grille à moins de `r` de (x, z). */
function autour(x, z, r, f) {
  const i0 = Math.max(0, Math.floor((x - r - X0) / PAS));
  const i1 = Math.min(NG - 1, Math.ceil((x + r - X0) / PAS));
  const j0 = Math.max(0, Math.floor((z - r - X0) / PAS));
  const j1 = Math.min(NG - 1, Math.ceil((z + r - X0) / PAS));
  for (let iz = j0; iz <= j1; iz++) {
    for (let ix = i0; ix <= i1; ix++) {
      const px = X0 + ix * PAS;
      const pz = X0 + iz * PAS;
      const d = Math.hypot(px - x, pz - z);
      if (d <= r) f(iz * NG + ix, px, pz, d);
    }
  }
}

/**
 * Note d'un site de port au point de rivage (x, z) : eau profonde droit devant (pour la digue et les
 * bateaux), passe ouverte vers le large, abri (terre autour de l'eau du port), terrain à bâtir derrière,
 * plage à côté, phare non loin, et de préférence tourné vers le visiteur. null si le site ne convient pas.
 */
function noterSite(etat, g, phares, x, z, ile, souple = false, ponton = false) {
  const e = 0.3;
  const gx = (hauteur(etat, x + e, z) - hauteur(etat, x - e, z)) / (2 * e);
  const gz = (hauteur(etat, x, z + e) - hauteur(etat, x, z - e)) / (2 * e);
  const gn = Math.hypot(gx, gz);
  if (gn < 0.12) return null;
  const dx = -gx / gn;
  const dz = -gz / gn;
  // eau de plus en plus profonde droit devant, et sur les côtés de la digue
  // (un port déjà fondé est gardé avec des exigences plus souples : on ne déménage pas pour si peu)
  // (un hameau n'a qu'un ponton et une barque : un peu d'eau devant lui suffit)
  const seuils = ponton
    ? [[0.45, souple ? -0.04 : -0.08], [0.9, souple ? -0.12 : -0.2]]
    : souple
      ? [[0.45, -0.05], [0.9, -0.2], [1.35, -0.28], [1.8, -0.3]]
      : [[0.45, -0.1], [0.9, -0.28], [1.35, -0.38], [1.8, -0.42]];
  for (const [d, s] of seuils) if (hauteur(etat, x + dx * d, z + dz * d) > s) return null;
  if (!ponton) for (const c of [-0.45, 0.45]) if (hauteur(etat, x + dx * 1.1 - dz * c, z + dz * 1.1 + dx * c) > (souple ? -0.12 : -0.2)) return null;
  // rivage en pente douce jusqu'à la place (pas de falaise entre le village et son port), place basse
  // le port s'ouvre sur une plage (le rendu y garde le sol plat jusqu'à l'eau, sans falaise)
  const plageIci = facteurPlage(x, z, pente(etat, x, z));
  if (plageIci < (souple ? 0.12 : 0.25)) return null;
  // jusqu'à la place : de la plage (que le rendu garde plate) ou une pente douce, jamais de falaise
  const doux = (px, pz, max) => {
    const p = pente(etat, px, pz);
    return p <= max || facteurPlage(px, pz, p) >= 0.2;
  };
  for (let d = 0.1; d <= 0.9; d += 0.1) {
    if (!doux(x - dx * d, z - dz * d, souple ? 0.5 : 0.42)) return null;
    for (const c of [-0.3, 0.3]) if (!doux(x - dx * d - dz * c, z - dz * d + dx * c, souple ? 0.62 : 0.55)) return null;
  }
  if (hauteur(etat, x - dx * 0.62, z - dz * 0.62) > (souple ? 0.62 : 0.5)) return null;
  // passe vers le large (un chenal entre deux îles suffit)
  if (!souple && !ponton) for (let d = 2.0; d <= 2.8; d += 0.4) if (hauteur(etat, x + dx * d, z + dz * d) > -0.2) return null;
  // abri : part des 24 rayons partis de l'eau du port qui touchent une terre à moins de 3,5
  const wx = x + dx * 0.9;
  const wz = z + dz * 0.9;
  let touches = 0;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    for (let d = 0.5; d <= 3.5; d += 0.3) {
      if (hauteur(etat, wx + Math.cos(a) * d, wz + Math.sin(a) * d) > 0) {
        touches++;
        break;
      }
    }
  }
  const abri = touches / 24;
  const noteAbri = 1 - Math.min(1, Math.abs(abri - 0.6) / 0.4);
  // terrain à bâtir derrière le rivage, sur la même île
  let plat = 0;
  autour(x - dx * 1.2, z - dz * 1.2, 2.4, (i) => {
    if (g.ok[i] && g.ile[i] === ile) plat++;
  });
  const notePlat = Math.min(1, plat / 70);
  if (notePlat < (souple ? 0.05 : 0.12)) return null;
  const plage = plageIci;
  const phare = phares.some((p) => {
    const d = Math.hypot(p.x - wx, p.z - wz);
    return d > 1.2 && d < 5;
  }) ? 1 : 0;
  const face = Math.max(0, dx * VISEE[0] + dz * VISEE[1]);
  const central = 1 - Math.min(1, Math.hypot(x, z) / 17);
  const note = 2 * notePlat + 1.2 * noteAbri + 0.5 * plage + 0.3 * phare + 0.3 * face + 0.2 * central;
  // humeur de la terre à bâtir (pour le nom du lieu, toponymes.js), relevée au moment de la fondation
  const foyer = etat.foyerVolcan ?? null;
  const humeur = humeurDuSite({
    warm: echantillonner(etat, x - dx * 1.2, z - dz * 1.2).warm,
    plage,
    volcan: foyer ? Math.hypot(x - foyer.x, z - foyer.z) : Infinity,
  });
  return { x, z, dx, dz, ile, note, plat: notePlat, abri, humeur };
}

/** Meilleur site de port de chaque île (les îles sans site convenable n'en ont pas). */
function sitesParIle(etat, g, iles, phares, ponton = false) {
  const foyer = etat.foyerVolcan ?? null;
  const meilleurs = new Map();
  for (let iz = 0; iz < NG; iz += 1) {
    for (let ix = 0; ix < NG; ix += 1) {
      const i = iz * NG + ix;
      const h = g.h[i];
      if (h < 0.02 || h > 0.22) continue;
      const ile = g.ile[i];
      if (ile < 0 || iles.aires[ile] < 6) continue;
      const x = X0 + ix * PAS;
      const z = X0 + iz * PAS;
      if (Math.hypot(x, z) > 15.5) continue;
      if (foyer && Math.hypot(x - foyer.x, z - foyer.z) < 5) continue;
      if (echantillonner(etat, x, z).volc > 0.15) continue;
      const site = noterSite(etat, g, phares, x, z, ile, false, ponton);
      if (site && (!meilleurs.has(ile) || site.note > meilleurs.get(ile).note)) meilleurs.set(ile, site);
    }
  }
  return [...meilleurs.values()].sort((a, b) => b.note - a.note);
}

/** Meilleur site à moins de `rayon` de `cible` (rivage qui a avancé ou reculé depuis la fondation). */
function siteProche(etat, g, phares, cible, rayon, ponton = false) {
  const foyer = etat.foyerVolcan ?? null;
  let meilleur = null;
  autour(cible.x, cible.z, rayon, (i, x, z) => {
    const h = g.h[i];
    if (h < 0.02 || h > 0.22 || g.ile[i] < 0) return;
    if (foyer && Math.hypot(x - foyer.x, z - foyer.z) < 5) return;
    if (echantillonner(etat, x, z).volc > 0.15) return;
    const site = noterSite(etat, g, phares, x, z, g.ile[i], true, ponton);
    // à note égale, le plus proche de la fondation
    if (site) site.note -= 0.4 * Math.hypot(x - cible.x, z - cible.z);
    if (site && (!meilleur || site.note > meilleur.note)) meilleur = site;
  });
  return meilleur;
}

/** Sites de fondation : meilleurs sites par île de l'île telle qu'elle était après `n` messages. */
const fondations = new Map();
function sitesDeFondation(ordonnes, n, ponton = false) {
  const cle = ordonnes.slice(0, n).map((m) => `${m.id}:${m.values?.emotion}:${m.values?.energie}:${m.values?.chaleur}:${m.values?.densite}:${m.values?.masquer}`).join('|');
  const cleMode = `${ponton ? 'ponton' : 'port'}|${cle}`;
  if (fondations.has(cleMode)) return fondations.get(cleMode);
  const e = etatInitial();
  sculpter(e, ordonnes.slice(0, n));
  const iles = etiqueterIles(e);
  const sites = sitesParIle(e, grilleTerrain(e, iles), iles, [], ponton);
  if (fondations.size > 64) fondations.clear();
  fondations.set(cleMode, sites);
  return sites;
}

/** Distance d'un point au segment [A ; B]. */
export function distanceSegment(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * vx + (pz - az) * vz) / l2)) : 0;
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

/**
 * Ouvrages d'un port au site `s` : digue de pierre (longueur selon l'eau), ponton de bois sur le côté le
 * plus dégagé, place au fond du port. Tout en coordonnées logiques.
 */
function ouvrages(etat, s, { digue, hameau }) {
  const { x, z, dx, dz } = s;
  const lat = (c, d) => [x + dx * d - dz * c, z + dz * d + dx * c];
  // côté du ponton : celui où l'eau est la plus profonde
  const prof = (c) => hauteur(etat, ...lat(c, 0.7)) + hauteur(etat, ...lat(c, 1.0));
  const cote = prof(0.42) <= prof(-0.42) ? 1 : -1;
  let longueur = 0.9;
  for (let d = 0.9; d <= 1.6; d += 0.1) {
    if (hauteur(etat, x + dx * d, z + dz * d) > -0.3) break;
    longueur = d;
  }
  const decalage = hameau ? 0 : cote * 0.42;
  // ponton : il part du bord de l'eau (pas du milieu de la plage) et va jusqu'à une eau assez profonde
  // pour que les barques flottent à son bout
  const sous = (d) => hauteur(etat, ...lat(decalage, d));
  let debut = -0.2;
  for (let d = -0.3; d <= 0.7; d += 0.05) {
    if (sous(d) < 0.03) {
      debut = d - 0.1;
      break;
    }
  }
  const finMin = hameau ? debut + 0.6 : 0.15 + longueur * 0.65;
  const finMax = hameau ? debut + 1.4 : longueur - 0.1;
  let fin = finMin;
  for (let d = finMin; d <= finMax; d += 0.05) {
    fin = d;
    if (sous(d) < -0.26) break;
  }
  const ponton = { a: lat(decalage, debut), b: lat(decalage, fin), decalage, debut, fin };
  return {
    x, z, dx, dz, cote,
    digue: digue ? { a: lat(0, -0.3), b: lat(0, longueur), longueur } : null,
    ponton,
    place: hameau ? null : { x: x - dx * 0.62, z: z - dz * 0.62, r: 0.36 },
  };
}

/** Segments à éviter par les voiliers (navigation.js) : digues, pontons et ponts, avec leur marge. */
export function obstaclesPort(village) {
  const obs = [];
  for (const p of village?.ports ?? []) {
    if (p.digue) obs.push({ a: p.digue.a, b: p.digue.b, r: 0.32 });
    obs.push({ a: p.ponton.a, b: p.ponton.b, r: 0.42 });
  }
  for (const p of village?.ponts ?? []) obs.push({ a: p.a, b: p.b, r: 0.34 });
  return obs;
}

/** Peut-on bâtir au point (x, z) de l'île `ile` : terre douce, hors volcan, rivière et bord du monde, emprise sèche. */
function constructible(etat, iles, x, z, ile) {
  const s = echantillonner(etat, x, z);
  if (s.h < 0.2 || s.h > 1.45 || s.volc >= 0.2 || Math.hypot(x, z) > 16.4) return null;
  const foyer = etat.foyerVolcan;
  if (foyer && Math.hypot(x - foyer.x, z - foyer.z) < 3.6) return null;
  if (riviere(etat, x, z) || pente(etat, x, z) >= 0.42 || ileEn(iles, x, z) !== ile) return null;
  // emprise au sol : les quatre côtés restent sur la terre ferme, sans à-pic (évite les portes ou murs dans le vide)
  for (const [dx, dz] of [[0.14, 0], [-0.14, 0], [0, 0.14], [0, -0.14]]) {
    const hc = hauteur(etat, x + dx, z + dz);
    if (hc < 0.13 || Math.abs(hc - s.h) > 0.22) return null;
  }
  return s;
}

/**
 * Orientation optimale d'une maison : porte tournée vers un sol plat, sec et dégagé (jamais vers l'eau,
 * un à-pic ou le mur d'un voisin), en privilégiant la vue sur la place, le rivage ou le niveau de la pente.
 */
function orienterMaison(etat, c, centre, eau, autres, reserves, placeCentre = null) {
  const e = 0.28;
  const gx = -(hauteur(etat, c.x + e, c.z) - hauteur(etat, c.x - e, c.z));
  const gz = -(hauteur(etat, c.x, c.z + e) - hauteur(etat, c.x, c.z - e));
  const gn = Math.hypot(gx, gz) || 1;
  const px = -gz / gn;
  const pz = gx / gn; // suivant la courbe de niveau : seuil à plat
  const cx = centre.x - c.x;
  const cz = centre.z - c.z;
  const cn = Math.hypot(cx, cz) || 1;
  const ex = eau[0] - c.x;
  const ez = eau[1] - c.z;
  const en = Math.hypot(ex, ez) || 1;
  const dirEau = versEau(etat, c, eau, 0.45);
  const dirs = [
    [cx / cn, cz / cn],
    dirEau,
    [px, pz],
    [-px, -pz],
    [ex / en, ez / en],
  ];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    dirs.push([Math.cos(a), Math.sin(a)]);
  }
  let meilleure = dirEau;
  let scoreMax = -Infinity;
  for (const [fx, fz] of dirs) {
    const fn = Math.hypot(fx, fz);
    if (fn < 1e-6) continue;
    const ux = fx / fn;
    const uz = fz / fn;
    const x1 = c.x + ux * 0.21;
    const z1 = c.z + uz * 0.21;
    const x2 = c.x + ux * 0.30;
    const z2 = c.z + uz * 0.30;
    const h1 = hauteur(etat, x1, z1);
    const h2 = hauteur(etat, x2, z2);
    const p2 = pente(etat, x2, z2);
    let score = 0;
    // porte jamais vers l'eau ni vers une chute de terrain
    if (h1 < 0.16 || h2 < 0.15) score -= 20;
    const d1 = Math.abs(h1 - c.h);
    const d2 = Math.abs(h2 - c.h);
    if (d1 > 0.14) score -= 12 * (d1 - 0.14);
    if (p2 > 0.42) score -= 8 * (p2 - 0.42);
    // seuil jamais collé dans une autre maison ni dans une réserve (sauf la place, qu'on aime regarder)
    for (const o of autres) {
      if (o === c) continue;
      const dist1 = Math.hypot(o.x - x1, o.z - z1);
      const dist2 = Math.hypot(o.x - x2, o.z - z2);
      if (dist1 < 0.28 || dist2 < 0.25) score -= 18;
      else if (dist2 < 0.36) score -= 3;
    }
    for (const r of reserves) {
      if (placeCentre && Math.hypot(r.x - placeCentre.x, r.z - placeCentre.z) < 0.05) continue;
      if (Math.hypot(r.x - x2, r.z - z2) < r.r + 0.04) score -= 15;
    }
    // préférence : seuil à niveau, face à la place (proche du centre) ou vers le rivage
    score -= d1 * 9 + d2 * 4;
    const presCentre = c.d < 1.85 ? 0.85 : 0.3;
    score += (ux * (cx / cn) + uz * (cz / cn)) * presCentre;
    score += (ux * (ex / en) + uz * (ez / en)) * 0.45;
    if (score > scoreMax) {
      scoreMax = score;
      meilleure = [ux, uz];
    }
  }
  return meilleure;
}

/**
 * Emplacements de maisons autour de `centre` : les nœuds d'une trame en quinconce (pas `sep`), alignée sur
 * le rivage de la fondation (`dir` vers le large), à peine décalés pour ne pas faire damier ; du plus proche
 * au plus lointain. La trame est fixe : si une place devient impossible (pente, phare…), seule sa maison
 * change de place, les autres ne bougent pas.
 */
function emplacements(etat, iles, centre, dir, ile, rayon, { reserves, eviterSegments, sep, nbMax, eau, placeCentre = null }) {
  const [ux, uz] = dir; // vers le large
  const rx = -uz; // le long du rivage
  const rz = ux;
  const pasJ = sep * 0.866;
  const K = Math.ceil(rayon / pasJ) + 1;
  const cands = [];
  for (let j = -K; j <= K; j++) {
    for (let i = -K; i <= K; i++) {
      const a = i * sep + (j & 1 ? sep / 2 : 0) + (hacher(i, j, 21) - 0.5) * sep * 0.14;
      const b = j * pasJ + (hacher(i, j, 22) - 0.5) * sep * 0.14;
      const px = centre.x + rx * a + ux * b;
      const pz = centre.z + rz * a + uz * b;
      const d = Math.hypot(px - centre.x, pz - centre.z);
      if (d > rayon) continue;
      if (reserves.some((r) => Math.hypot(px - r.x, pz - r.z) < r.r)) continue;
      if (eviterSegments.some((sg) => distanceSegment(px, pz, ...sg.a, ...sg.b) < sg.r)) continue;
      const s = constructible(etat, iles, px, pz, ile);
      if (!s) continue;
      const priorite = d * (0.85 + 0.3 * hacher(i, j, 1)) + 0.5 * Math.max(0, s.h - (centre.h ?? 0.3));
      cands.push({ x: px, z: pz, h: s.h, warm: s.warm, priorite, d });
    }
  }
  cands.sort((p, q) => p.priorite - q.priorite || p.x - q.x || p.z - q.z);
  const retenus = cands.slice(0, nbMax);
  return retenus.map((c) => ({ ...c, front: orienterMaison(etat, c, centre, eau, retenus, reserves, placeCentre) }));
}

/** Arbre couvrant de poids minimal (Prim) : les chemins de terre entre les points donnés. */
function chemins(points) {
  const segs = [];
  if (points.length < 2) return segs;
  const dans = new Uint8Array(points.length);
  const dist = new Float64Array(points.length).fill(Infinity);
  const parent = new Int16Array(points.length).fill(-1);
  dist[0] = 0;
  for (let n = 0; n < points.length; n++) {
    let u = -1;
    for (let i = 0; i < points.length; i++) if (!dans[i] && (u < 0 || dist[i] < dist[u])) u = i;
    dans[u] = 1;
    if (parent[u] >= 0) segs.push({ a: [points[parent[u]].x, points[parent[u]].z], b: [points[u].x, points[u].z] });
    for (let v = 0; v < points.length; v++) {
      if (dans[v]) continue;
      const w = Math.hypot(points[u].x - points[v].x, points[u].z - points[v].z) + 2 * Math.abs((points[u].h ?? 0) - (points[v].h ?? 0));
      if (w < dist[v]) {
        dist[v] = w;
        parent[v] = u;
      }
    }
  }
  return segs;
}

/** Barques amarrées le long du ponton d'un port (sur l'eau seulement). */
function barques(etat, p, nb) {
  const res = [];
  const cap = Math.atan2(p.dx, p.dz);
  // du bout du ponton (l'eau la plus profonde) vers la plage
  for (let k = 0; k < 10 && res.length < nb; k++) {
    const d = p.ponton.fin - 0.12 - Math.floor(k / 2) * 0.3;
    if (d < p.ponton.debut + 0.2) break;
    const c = p.ponton.decalage + (k % 2 === 0 ? 1 : -1) * 0.17;
    if (!p.digue && Math.abs(c) < 0.01) continue;
    if (p.digue && Math.abs(c) < 0.24) continue; // pas collée à la digue
    const x = p.x + p.dx * d - p.dz * c;
    const z = p.z + p.dz * d + p.dx * c;
    if (hauteur(etat, x, z) > -0.12) continue; // à flot, jamais posée sur le sable
    res.push({ x, z, cap: cap + (hacher(x, z, 5) - 0.5) * 0.3, phase: hacher(x, z, 6) * Math.PI * 2 });
  }
  return res;
}

// ==================== ponts ====================

const LONGUEUR_PONT_MAX = 4.4; // u logiques (~15 u monde) : au-delà, ce serait une digue, plus un pont

/** L'intérieur du segment [A ; B] passe au-dessus de l'eau (pas de terre au milieu). */
function enjambeEau(etat, ax, az, bx, bz) {
  let eau = 0;
  let n = 0;
  for (let t = 0.12; t <= 0.885; t += 0.045) {
    const h = hauteur(etat, ax + (bx - ax) * t, az + (bz - az) * t);
    if (h > 0.04) return false;
    n++;
    if (h < -0.05) eau++;
  }
  return eau >= 0.6 * n;
}

/** Meilleur pont pour chaque couple d'îles : le plus court entre deux appuis bas et doux, au bord de l'eau. */
export function candidatsPonts(etat, iles = etiqueterIles(etat)) {
  const foyer = etat.foyerVolcan ?? null;
  const appuis = [];
  for (let z = -16; z <= 16; z += 0.3) {
    for (let x = -16; x <= 16; x += 0.3) {
      const s = echantillonner(etat, x, z);
      if (s.h < 0.12 || s.h > 0.7 || s.volc > 0.15) continue;
      if (foyer && Math.hypot(x - foyer.x, z - foyer.z) < 4.5) continue;
      let bord = false;
      for (let k = 0; k < 8 && !bord; k++) {
        const a = (k * Math.PI) / 4;
        if (hauteur(etat, x + Math.cos(a) * 0.6, z + Math.sin(a) * 0.6) < -0.05) bord = true;
      }
      if (!bord) continue;
      const p = pente(etat, x, z);
      if (p > 0.55 && facteurPlage(x, z, p) < 0.2) continue;
      const ile = ileEn(iles, x, z);
      if (ile >= 0) appuis.push({ x, z, h: s.h, ile });
    }
  }
  const meilleurs = new Map();
  for (let i = 0; i < appuis.length; i++) {
    const A = appuis[i];
    for (let j = i + 1; j < appuis.length; j++) {
      const B = appuis[j];
      if (A.ile === B.ile) continue;
      const d = Math.hypot(A.x - B.x, A.z - B.z);
      if (d < 0.9 || d > LONGUEUR_PONT_MAX) continue;
      const note = d + 1.5 * Math.abs(A.h - B.h);
      const cle = A.ile < B.ile ? `${A.ile}-${B.ile}` : `${B.ile}-${A.ile}`;
      if (meilleurs.has(cle) && meilleurs.get(cle).note <= note) continue;
      if (!enjambeEau(etat, A.x, A.z, B.x, B.z)) continue;
      meilleurs.set(cle, { a: [A.x, A.z], b: [B.x, B.z], note, longueur: d });
    }
  }
  return [...meilleurs.values()].sort((p, q) => p.note - q.note || p.a[0] - q.a[0]);
}

/** Ponts possibles sur l'île telle qu'elle était après `n` messages (mis en cache, comme les fondations). */
function pontsDeFondation(ordonnes, n) {
  const cle = `ponts|${ordonnes.slice(0, n).map((m) => `${m.id}:${m.values?.emotion}:${m.values?.energie}:${m.values?.chaleur}:${m.values?.densite}:${m.values?.masquer}`).join('|')}`;
  if (fondations.has(cle)) return fondations.get(cle);
  const e = etatInitial();
  sculpter(e, ordonnes.slice(0, n));
  const res = candidatsPonts(e, etiqueterIles(e));
  if (fondations.size > 64) fondations.clear();
  fondations.set(cle, res);
  return res;
}

/** Un pont fondé tient toujours : ses deux appuis sur deux îles différentes, l'eau toujours dessous. */
function pontTient(etat, iles, c) {
  const ha = hauteur(etat, ...c.a);
  const hb = hauteur(etat, ...c.b);
  if (ha < 0.05 || hb < 0.05 || ha > 1.0 || hb > 1.0) return false;
  const ia = ileEn(iles, ...c.a);
  const ib = ileEn(iles, ...c.b);
  return ia >= 0 && ib >= 0 && ia !== ib && enjambeEau(etat, ...c.a, ...c.b);
}

const VIDE = { ports: [], maisons: [], chapelle: null, moulin: null, mairie: null, barques: [], chemins: [], places: [], ponts: [], lieux: [], reserves: [], terrainsABatir: [] };

/**
 * Village, port et hameaux de l'état `etat`, pour les `messages` de la chaîne.
 * @param decors  sortie de calculerDecors (phares, pour l'abri et pour ne pas bâtir dessus)
 * @returns {{ ports, maisons, chapelle, moulin, barques, chemins, places, ponts, lieux }} coordonnées logiques
 */
export function calculerVillage(etat, messages, decors = { phares: [] }) {
  const ordonnes = ordreDeChaine(messages ?? []);
  const N = ordonnes.length;
  if (N < SEUILS_VILLAGE.port) return structuredClone(VIDE);

  const iles = etiqueterIles(etat);
  const g = grilleTerrain(etat, iles);
  const phares = decors.phares ?? [];
  // fondation : le meilleur site de l'île au 12e message, gardé tant qu'il reste un abri valable ; sinon
  // celui de l'étape suivante (tous les 24 messages) qui l'est encore : jamais le « meilleur du moment »,
  // qui changerait à chaque message
  let fondation = null;
  let principal = null;
  for (let etape = SEUILS_VILLAGE.port; etape <= N && !principal; etape += 24) {
    const f = sitesDeFondation(ordonnes, etape)[0];
    if (!f) continue;
    principal = siteProche(etat, g, phares, f, 1.6);
    if (principal) fondation = f;
  }
  if (!principal) {
    // aucune fondation passée ne convient plus : le meilleur site du moment, en attendant l'étape suivante
    principal = sitesParIle(etat, g, iles, phares)[0] ?? null;
    fondation = principal;
  }
  if (!principal) return structuredClone(VIDE);

  // ---- port principal et réserves (place, chapelle, moulin) ----
  const port = ouvrages(etat, principal, { digue: N >= SEUILS_VILLAGE.digue, hameau: false });
  // place et centre fixes depuis la fondation : les maisons se choisissent toujours dans le même ordre,
  // même si le port glisse un peu avec le rivage
  const centre = { x: fondation.x - fondation.dx * 0.62, z: fondation.z - fondation.dz * 0.62 };
  centre.h = hauteur(etat, centre.x, centre.z);
  const place = { ...centre, r: 0.36 };

  // chapelle et moulin : au point valable le plus proche d'une cible fixée par la fondation (en remontant
  // la pente depuis le port), pour que leur place, réservée dès le début, ne bouge pas avec le relief
  const cible = (dist, angle) => {
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    const ux = -fondation.dx * c + fondation.dz * sn;
    const uz = -fondation.dz * c - fondation.dx * sn;
    return { x: centre.x + ux * dist, z: centre.z + uz * dist };
  };
  const loinDesPhares = (px, pz) => phares.every((f) => Math.hypot(px - f.x, pz - f.z) > 1.0);
  const plusProche = (t, rayon, valide) => {
    let res = null;
    let dMin = Infinity;
    autour(t.x, t.z, rayon, (i, px, pz, d) => {
      if (d < dMin && g.ile[i] === principal.ile && loinDesPhares(px, pz) && valide(i, px, pz)) {
        dMin = d;
        res = { x: px, z: pz, h: g.h[i] };
      }
    });
    return res;
  };
  const spotChapelle = plusProche(cible(1.5, -0.45), 1.2, (i, px, pz) => g.ok[i] && pente(etat, px, pz) < 0.32);
  // mairie / beffroi à horloge : en bordure de la place, tournée vers elle (réservée dès le départ)
  const spotMairie = plusProche(cible(1.05, 0.55), 1.2, (i, px, pz) => g.ok[i] && pente(etat, px, pz) < 0.32
    && Math.hypot(px - place.x, pz - place.z) > place.r + 0.45
    && (!spotChapelle || Math.hypot(px - spotChapelle.x, pz - spotChapelle.z) > 1.1));
  // moulin : sur une hauteur dégagée, en essayant les directions toujours dans le même ordre
  let spotMoulin = null;
  for (const [dist, angle] of [[3.2, 0.6], [3.2, -0.6], [2.6, 0], [3.6, 1.2], [3.6, -1.2], [4.2, 0.3], [4.2, -0.3]]) {
    spotMoulin = plusProche(cible(dist, angle), 1.2, (i, px, pz) => g.haut[i]
      && (!spotChapelle || Math.hypot(px - spotChapelle.x, pz - spotChapelle.z) > 1.2)
      && (!spotMairie || Math.hypot(px - spotMairie.x, pz - spotMairie.z) > 1.1));
    if (spotMoulin) break;
  }

  // ---- ponts : le 1er au 50e message, puis un tous les 60 ; chacun fondé sur l'île de son apparition ----
  const nbPonts = N >= SEUILS_VILLAGE.pont
    ? Math.min(PLAFONDS_VILLAGE.ponts, 1 + Math.floor((N - SEUILS_VILLAGE.pont) / SEUILS_VILLAGE.parPont)) : 0;
  const ponts = [];
  const ouvragesPort = obstaclesPort({ ports: [port] });
  const genants = [...phares, ...(spotChapelle ? [spotChapelle] : []), ...(spotMairie ? [spotMairie] : []), ...(spotMoulin ? [spotMoulin] : []), place];
  const iles2 = (c) => {
    const a = ileEn(iles, ...c.a);
    const b = ileEn(iles, ...c.b);
    return a < b ? `${a}-${b}` : `${b}-${a}`;
  };
  for (let k = 0; k < nbPonts; k++) {
    for (const c of pontsDeFondation(ordonnes, SEUILS_VILLAGE.pont + k * SEUILS_VILLAGE.parPont)) {
      if (!pontTient(etat, iles, c)) continue;
      if (ponts.some((p) => iles2(p) === iles2(c) || Math.hypot(p.a[0] - c.a[0], p.a[1] - c.a[1]) < 3)) continue;
      if (genants.some((f) => distanceSegment(f.x, f.z, ...c.a, ...c.b) < 0.75)) continue;
      if (ouvragesPort.some((o) => [o.a, o.b, c.a, c.b].some((q, i) => (i < 2
        ? distanceSegment(...q, ...c.a, ...c.b)
        : distanceSegment(...q, ...o.a, ...o.b)) < 0.8))) continue;
      // le 1er et le 3e pont sont de pierre (ouvrages du bourg), les autres de bois ; près du village, pierre
      const pierre = k % 2 === 0 || distanceSegment(place.x, place.z, ...c.a, ...c.b) < 6;
      ponts.push({ a: c.a, b: c.b, longueur: c.longueur, type: pierre ? 'pierre' : 'bois' });
      break;
    }
  }

  const reserves = [
    { x: place.x, z: place.z, r: place.r + 0.16 },
    ...phares.map((p) => ({ x: p.x, z: p.z, r: 0.7 })),
    ...ponts.flatMap((p) => [{ x: p.a[0], z: p.a[1], r: 0.5 }, { x: p.b[0], z: p.b[1], r: 0.5 }]),
  ];
  if (spotChapelle) reserves.push({ x: spotChapelle.x, z: spotChapelle.z, r: 0.64 });
  if (spotMairie) reserves.push({ x: spotMairie.x, z: spotMairie.z, r: 0.64 });
  if (spotMoulin) reserves.push({ x: spotMoulin.x, z: spotMoulin.z, r: 0.6 });
  const segsPort = [
    { a: [centre.x, centre.z], b: [fondation.x + fondation.dx * 0.3, fondation.z + fondation.dz * 0.3], r: 0.32 },
    ...ponts.map((p) => ({ a: p.a, b: p.b, r: 0.3 })),
  ];
  const eauPrincipal = [port.x + port.dx * 0.6, port.z + port.dz * 0.6];
  const spotsVillage = emplacements(etat, iles, centre, [fondation.dx, fondation.dz], principal.ile, RAYONS_BATIS.ville, {
    reserves, eviterSegments: segsPort, sep: 0.5, nbMax: PLAFONDS_VILLAGE.village, eau: eauPrincipal, placeCentre: place,
  });

  // ---- hameaux : meilleurs sites des autres îles, loin du port principal ----
  const hameaux = [];
  const debutHameaux = SEUILS_VILLAGE.port + (MAISONS_AVANT_HAMEAUX + 2) * SEUILS_VILLAGE.parMaison; // 1re maison de hameau (60e message)
  const candidatsHameaux = N >= debutHameaux ? sitesDeFondation(ordonnes, debutHameaux, true) : [];
  for (const f of candidatsHameaux) {
    if (hameaux.length >= PLAFONDS_VILLAGE.hameaux) break;
    if (f.plat < 0.18 || Math.hypot(f.x - principal.x, f.z - principal.z) < 6) continue;
    const s = siteProche(etat, g, phares, f, 1.6, true);
    if (!s || s.ile === principal.ile || hameaux.some((h) => h.port.x === s.x && h.port.z === s.z)) continue;
    const p = ouvrages(etat, s, { digue: false, hameau: true });
    const centreH = { x: f.x - f.dx * 0.75, z: f.z - f.dz * 0.75 };
    centreH.h = hauteur(etat, centreH.x, centreH.z);
    const spots = emplacements(etat, iles, centreH, [f.dx, f.dz], s.ile, RAYONS_BATIS.hameau, {
      reserves: reserves.slice(1),
      eviterSegments: [
        { a: [s.x - s.dx * 0.5, s.z - s.dz * 0.5], b: [s.x + s.dx * 0.2, s.z + s.dz * 0.2], r: 0.26 },
        ...ponts.map((p) => ({ a: p.a, b: p.b, r: 0.3 })),
      ],
      sep: 0.58,
      nbMax: PLAFONDS_VILLAGE.hameau,
      eau: [s.x + s.dx * 0.4, s.z + s.dz * 0.4],
    });
    if (spots.length) hameaux.push({ port: p, spots, centre: centreH, fondation: f, ile: s.ile });
  }

  // ---- maisons : une tous les 6 messages ; à partir de la 7e, une sur trois va dans un hameau ----
  const nbMaisons = Math.min(PLAFONDS_VILLAGE.maisons, 1 + Math.floor((N - SEUILS_VILLAGE.port) / SEUILS_VILLAGE.parMaison));
  const maisons = [];
  const prisHameau = hameaux.map(() => 0);
  let prisVillage = 0;
  let tour = 0;
  let nbManoirs = 0;
  for (let k = 0; k < nbMaisons; k++) {
    const versHameau = k >= MAISONS_AVANT_HAMEAUX && (k - MAISONS_AVANT_HAMEAUX) % 3 === 2;
    const libresHameaux = hameaux.some((h, j) => prisHameau[j] < h.spots.length);
    let spot = null;
    let lieu = null;
    if ((versHameau || prisVillage >= spotsVillage.length) && libresHameaux) {
      for (let essai = 0; essai < hameaux.length && !spot; essai++) {
        const j = (tour + essai) % hameaux.length;
        if (prisHameau[j] < hameaux[j].spots.length) {
          spot = hameaux[j].spots[prisHameau[j]++];
          lieu = j;
          tour = j + 1;
        }
      }
    } else if (prisVillage < spotsVillage.length) {
      spot = spotsVillage[prisVillage++];
      lieu = -1;
    }
    if (!spot) break;
    const m = ordonnes[SEUILS_VILLAGE.port - 1 + k * SEUILS_VILLAGE.parMaison];
    const u = hacher(spot.x, spot.z, 3);
    let modele;
    if (lieu < 0) {
      // cœur de ville (près de la place/port) : boutiques, colombages, maisons à étage ; plus loin : pêcheurs, croupes, manoir
      if (spot.d < 1.35) modele = u < 0.42 ? 5 : u < 0.72 ? 4 : u < 0.9 ? 1 : 0;
      else if (spot.d < 2.45) modele = u < 0.24 ? 4 : u < 0.46 ? 1 : u < 0.68 ? 5 : u < 0.84 ? 3 : (nbManoirs < 2 ? 6 : 1);
      else modele = u < 0.3 ? 0 : u < 0.56 ? 3 : u < 0.76 ? 1 : u < 0.88 ? 4 : (nbManoirs < 3 ? 6 : 3);
    } else {
      // villages et hameaux : longères, maisons de pêcheur, croupes, quelques colombages et une échoppe
      modele = u < 0.34 ? 2 : u < 0.56 ? 0 : u < 0.74 ? 3 : u < 0.88 ? 4 : 5;
    }
    if (modele === 6) nbManoirs++;
    maisons.push({
      x: spot.x,
      z: spot.z,
      h: spot.h,
      rot: Math.atan2(spot.front[0], spot.front[1]) + (hacher(spot.x, spot.z, 4) - 0.5) * 0.1,
      modele,
      style: spot.warm > 0.62 ? 2 : spot.warm < 0.42 ? 0 : 1, // 0 nord (ardoise), 1 entre-deux, 2 sud (tuiles)
      teinte: hacher(spot.x, spot.z, 7),
      noeud: m?.node in { 'noeud-a': 1, 'noeud-b': 1, 'noeud-c': 1 } ? m.node : 'noeud-c',
      lumiere: hacher(spot.x, spot.z, 8) < 0.75 ? 0.65 + 0.35 * hacher(spot.x, spot.z, 9) : 0,
      echelle: 0.93 + 0.14 * hacher(spot.x, spot.z, 10),
      // le feu ne brûle pas partout : plus de cheminées qui fument au nord (froid) qu'au sud
      fume: hacher(spot.x, spot.z, 11) < [0.45, 0.33, 0.2][spot.warm > 0.62 ? 2 : spot.warm < 0.42 ? 0 : 1],
      hameau: lieu,
    });
  }

  // ---- édifices, ports actifs, barques, chemins ----
  const chapelle = N >= SEUILS_VILLAGE.chapelle && spotChapelle
    ? { ...spotChapelle, rot: Math.atan2(place.x - spotChapelle.x, place.z - spotChapelle.z), style: 1 }
    : null;
  const mairie = N >= SEUILS_VILLAGE.mairie && spotMairie
    ? { ...spotMairie, rot: Math.atan2(place.x - spotMairie.x, place.z - spotMairie.z), style: 1 }
    : null;
  const moulin = N >= SEUILS_VILLAGE.moulin && spotMoulin
    ? { ...spotMoulin, rot: CAP_FACE_AU_VENT + (hacher(spotMoulin.x, spotMoulin.z, 2) - 0.5) * 0.2 } // ailes face au vent
    : null;

  // ---- lieux habités : nom (tiré à la fondation) et rang selon le nombre de maisons ----
  const pris = new Set();
  const lieux = [{
    x: centre.x, z: centre.z, dir: [fondation.dx, fondation.dz], rayon: RAYONS_BATIS.ville, ile: principal.ile, principal: true,
    humeur: fondation.humeur ?? 'neutre',
    nom: nommer(hacher(fondation.x, fondation.z, 31), fondation.humeur ?? 'neutre', 'port', pris),
    maisons: maisons.filter((m) => m.hameau < 0).length,
    fondateur: ordonnes[SEUILS_VILLAGE.port - 1]?.node ?? 'noeud-c',
  }];
  hameaux.forEach((h, j) => {
    const n = maisons.filter((m) => m.hameau === j).length;
    if (!n) return;
    lieux.push({
      x: h.centre.x, z: h.centre.z, dir: [h.fondation.dx, h.fondation.dz], rayon: RAYONS_BATIS.hameau, ile: h.ile, principal: false,
      humeur: h.fondation.humeur ?? 'neutre',
      nom: nommer(hacher(h.fondation.x, h.fondation.z, 31), h.fondation.humeur ?? 'neutre', 'village', pris),
      maisons: n,
      fondateur: maisons.find((m) => m.hameau === j)?.noeud ?? 'noeud-c',
    });
  });
  for (const l of lieux) l.rang = rangDuLieu(l.maisons, l.principal);

  const ports = [port];
  const lesBarques = barques(etat, port, Math.min(PLAFONDS_VILLAGE.barques, 1 + Math.floor(prisVillage / 3)));
  const lesChemins = [];
  const duVillage = maisons.filter((m) => m.hameau < 0);
  const noeuds = [place, ...duVillage];
  if (chapelle) noeuds.push(chapelle);
  if (mairie) noeuds.push(mairie);
  if (moulin) noeuds.push(moulin);
  lesChemins.push(...chemins(noeuds).map((s) => ({ ...s, largeur: 0.13 })));
  lesChemins.push({ a: [place.x, place.z], b: [port.x - port.dx * 0.1, port.z - port.dz * 0.1], largeur: 0.17 });
  hameaux.forEach((h, j) => {
    const leurs = maisons.filter((m) => m.hameau === j);
    if (!leurs.length) return;
    ports.push(h.port);
    lesBarques.push(...barques(etat, h.port, 1));
    const racine = { x: h.port.x - h.port.dx * 0.15, z: h.port.z - h.port.dz * 0.15, h: 0.1 };
    lesChemins.push(...chemins([racine, ...leurs]).map((s) => ({ ...s, largeur: 0.11 })));
  });
  // chaque bout de pont se prolonge par un chemin, jusqu'à la maison la plus proche s'il y en a une
  for (const p of ponts) {
    for (const [e, o] of [[p.a, p.b], [p.b, p.a]]) {
      const l = Math.hypot(e[0] - o[0], e[1] - o[1]);
      const tete = [e[0] + ((e[0] - o[0]) / l) * 0.35, e[1] + ((e[1] - o[1]) / l) * 0.35];
      lesChemins.push({ a: e, b: tete, largeur: 0.12 });
      let proche = null;
      let dMin = 2.6;
      for (const m of [...maisons, place]) {
        const d = Math.hypot(m.x - tete[0], m.z - tete[1]);
        if (d < dMin) {
          dMin = d;
          proche = m;
        }
      }
      if (proche) lesChemins.push({ a: tete, b: [proche.x, proche.z], largeur: 0.11 });
    }
  }

  return {
    ports,
    maisons,
    chapelle,
    moulin,
    mairie,
    barques: lesBarques,
    chemins: lesChemins,
    places: [{ x: place.x, z: place.z, r: place.r }],
    ponts,
    lieux,
    // places réservées (place, chapelle et moulin à venir, phares, têtes de pont) : les champs les évitent
    reserves: reserves.map((r) => ({ x: r.x, z: r.z, r: r.r })),
    // places de maisons bâties et des prochaines à bâtir (6 au bourg, 2 par hameau) : les champs les
    // laissent libres ; plus loin, la ville grandit sur ses champs, qui reculent devant elle (campagne.js)
    terrainsABatir: [...spotsVillage.slice(0, prisVillage + 6), ...hameaux.flatMap((h, j) => h.spots.slice(0, prisHameau[j] + 2))]
      .map((t) => ({ x: t.x, z: t.z })),
  };
}

/** Direction de façade d'un emplacement : bas de la pente, tirée de `poids` vers le point d'eau `eau`. */
function versEau(etat, c, eau, poids) {
  const e = 0.3;
  const gx = -(hauteur(etat, c.x + e, c.z) - hauteur(etat, c.x - e, c.z));
  const gz = -(hauteur(etat, c.x, c.z + e) - hauteur(etat, c.x, c.z - e));
  const gn = Math.hypot(gx, gz) || 1;
  const ex = eau[0] - c.x;
  const ez = eau[1] - c.z;
  const en = Math.hypot(ex, ez) || 1;
  const fx = (gx / gn) * (1 - poids) + (ex / en) * poids;
  const fz = (gz / gn) * (1 - poids) + (ez / en) * poids;
  const fn = Math.hypot(fx, fz) || 1;
  return [fx / fn, fz / fn];
}

/** Lissage pour les tests et la scène : part d'un point sur un chemin (1 au milieu, 0 au-delà de la largeur). */
export function surChemin(village, x, z) {
  let f = 0;
  for (const c of village.chemins) {
    const d = distanceSegment(x, z, ...c.a, ...c.b);
    if (d < c.largeur) f = Math.max(f, smoothstep(c.largeur, c.largeur * 0.45, d));
  }
  for (const p of village.places) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r) f = Math.max(f, smoothstep(p.r, p.r * 0.7, d));
  }
  return f;
}
