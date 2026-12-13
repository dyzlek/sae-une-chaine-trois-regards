// O3 / O7b / O8 · Enrichissements de la nature, lacs encaissés et rivières réalistes (bible §6.5, D-077 à D-079) :
// - Vrais lacs intérieurs sculptés en cuvette de niveau absolu (berges fermées à 360° au-dessus de l'eau, fond
//   creusé ~0,90 u visible par transparence, zéro eau flottante), ponton de bois riverain, roseaux, nénuphars et canards.
// - Hydrographie logique : rivières issues en priorité de l'exutoire d'un lac ou d'une source rocheuse moussue en
//   altitude, évitant les falaises abruptes, les villages et les champs, coulant dans un vrai lit creusé (~0,48 u)
//   avec surface d'eau encaissée sous les berges, shader fBM organique (zéro motif rayé) et estuaire fondu dans la mer.
// - Ruines solitaires (O7b), cerfs et biches en forêt, champignons de sous-bois et lucioles nocturnes (O8).
// 100 % déterministe (Mulberry32 / hacher, zéro Math.random()), léger et testable dans Node.

import * as THREE from 'three';
import { mulberry32, graineMessage, smoothstep, clamp } from './alea.js';
import { fbm } from './terrain.js';
import { ordreDeChaine, pointImpact } from './sculpture.js';
import { echantillonner, pente, NOEUDS_VISUEL } from './decors.js';
import { hacher, distanceSegment } from './village.js';
import { surUneRue, distanceChamp } from './campagne.js';
import { materiauVivant, atelier, ajouterAnim, rgb, PARTIES } from './materiaux.js';
import { creerFumeeDouce } from './fumee.js';

export const PLAFONDS_NATURE = {
  lacs: 3,
  rivieres: 4,
  ruines: 6,
  cerfs: 12,
  champignons: 48,
  lucioles: 72,
  galets: 240,
  roseaux: 112,
  nenuphars: 42,
  canards: 10,
  rochersSource: 32,
  pontonsLac: 3,
};

const P = PARTIES;

// ==================== utilitaires géométriques & relief ====================

/** Rayon organique d'un lac dans la direction angulaire `a`. */
export function rayonLac(lac, a) {
  return lac.r * (1 + lac.a1 * Math.cos(2 * a + lac.p1) + lac.a2 * Math.sin(3 * a + lac.p2));
}

/** Vrai si le point logique (lx, lz) tombe dans un lac (avec marge optionnelle). */
export function dansLac(lx, lz, lacs, marge = 0) {
  for (const lac of lacs ?? []) {
    const dx = lx - lac.x;
    const dz = lz - lac.z;
    const d = Math.hypot(dx, dz);
    if (d > lac.r * 1.28 + marge) continue;
    const rl = rayonLac(lac, Math.atan2(dz, dx));
    if (d < rl + marge) return true;
  }
  return false;
}

/** Distance logique minimale d'un point (lx, lz) aux rivières et lacs. */
export function distanceRiviere(lx, lz, rivieres, lacs = []) {
  let dMin = Infinity;
  for (const r of rivieres ?? []) {
    const pts = r.points;
    for (let i = 1; i < pts.length; i++) {
      const d = distanceSegment(lx, lz, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
      if (d < dMin) dMin = d;
    }
  }
  for (const lac of lacs ?? []) {
    const dx = lx - lac.x;
    const dz = lz - lac.z;
    const d = Math.hypot(dx, dz);
    const rl = rayonLac(lac, Math.atan2(dz, dx));
    const dl = Math.max(0, d - rl);
    if (dl < dMin) dMin = dl;
  }
  return dMin;
}

/**
 * Calcule le niveau d'eau absolu de chaque lac à partir du terrain terrassé `yAvant(lx, lz)` :
 * `yEau` est calé sous le 15e centile du pourtour naturel, `yBerge = yEau + 0,28` ferme la cuvette
 * sur 360° (zéro eau flottante), et `yFond` creuse un vrai bassin profond (~0,90 u).
 */
export function preparerNiveauxLacs(lacs, yAvant) {
  for (const lac of lacs ?? []) {
    const nb = 32;
    const ys = [];
    let aBas = 0;
    let yBas = Infinity;
    for (let k = 0; k < nb; k++) {
      const a = (k / nb) * Math.PI * 2;
      const rl = rayonLac(lac, a) * 1.18;
      const y = yAvant(lac.x + Math.cos(a) * rl, lac.z + Math.sin(a) * rl);
      ys.push(y);
      if (y < yBas) {
        yBas = y;
        aBas = a;
      }
    }
    ys.sort((a, b) => a - b);
    const yBordRef = ys[Math.floor(ys.length * 0.15)];
    const yCentre = yAvant(lac.x, lac.z);
    const yEau = Math.max(0.32, Math.min(yBordRef, yCentre) - 0.14);
    lac.yEau = yEau;
    lac.yBerge = yEau + 0.28;
    lac.yFond = yEau - (0.76 + 0.24 * (lac.profondeur ?? 0.6));
    lac.aBas = aBas;
    lac.niveauCalcule = true;
  }
  return lacs;
}

/**
 * Sculpteur continu C1 de cuvette de lac en altitude absolue (sans toucher `etat.h`, T6 intact) :
 * - u <= 0,98 : vrai fond concave creusé sous `yEau` jusqu'à `yFond` (~−0,90 u),
 * - 0,98 < u <= 1,34 : berge naturelle continue garantie >= `yBerge` (`yEau + 0,28`) sur 360°,
 * - 1,34 < u < 2,15 : raccord parfaitement lisse vers le terrain naturel `yT`.
 */
export function appliquerLacs(lx, lz, yT, lacs) {
  if (!lacs?.length) return { y: yT, fond: 0, plage: 0, berge: 0, bassin: 0 };
  let y = yT;
  let fond = 0;
  let plage = 0;
  let berge = 0;
  let bassin = 0;
  for (const lac of lacs) {
    if (!lac.niveauCalcule) continue;
    const dx = lx - lac.x;
    const dz = lz - lac.z;
    const d = Math.hypot(dx, dz);
    if (d > lac.r * 2.55) continue;
    const a = Math.atan2(dz, dx);
    const rl = rayonLac(lac, a);
    const u = d / rl;
    if (u >= 2.15) continue;

    const { yEau, yBerge, yFond } = lac;
    const ySolSecurise = Math.max(y, yBerge);
    // Cuvette concave franche : fond profond au centre, pente sous-marine nette jusqu'au rivage u = 1,00
    const profilFond = Math.pow(clamp(u / 1.02, 0, 1), 1.85);
    const grainFond = fbm(lx * 2.1, lz * 2.1) * 0.04 * Math.max(0, 1 - u);
    const yCuvette = yFond + (yEau + 0.02 - yFond) * profilFond + grainFond;

    let yLac;
    if (u <= 0.98) {
      yLac = yCuvette;
    } else if (u <= 1.34) {
      const tBerge = smoothstep(0.98, 1.34, u);
      yLac = yCuvette + (ySolSecurise - yCuvette) * tBerge;
    } else {
      const tExt = smoothstep(1.34, 2.15, u);
      yLac = ySolSecurise + (y - ySolSecurise) * tExt;
    }
    y = yLac;

    if (u < 1.38) bassin = Math.max(bassin, 1 - smoothstep(0.92, 1.38, u));
    if (u < 0.95) fond = Math.max(fond, 1 - smoothstep(0.32, 0.92, u));
    if (u > 0.58 && u < 1.18) {
      plage = Math.max(plage, smoothstep(0.58, 0.94, u) * (1 - smoothstep(0.98, 1.18, u)));
    }
    if (u > 1.02 && u < 1.52) {
      berge = Math.max(berge, smoothstep(1.02, 1.18, u) * (1 - smoothstep(1.24, 1.52, u)));
    }
  }
  return { y, fond, plage, berge, bassin };
}

/**
 * Compatibilité & évaluation rapide de profondeur de cuvette (u monde) en (lx, lz).
 */
export function creuserLacs(lx, lz, lacs) {
  if (!lacs?.length) return { creux: 0, berge: 0 };
  let creux = 0;
  let berge = 0;
  for (const lac of lacs) {
    const dx = lx - lac.x;
    const dz = lz - lac.z;
    const d = Math.hypot(dx, dz);
    if (d > lac.r * 1.65) continue;
    const rl = rayonLac(lac, Math.atan2(dz, dx));
    if (d < rl * 1.38) {
      const u = d / rl;
      const k = 1 - smoothstep(0.14, 1.24, u);
      creux = Math.max(creux, k * (0.76 + 0.24 * (lac.profondeur ?? 0.6)));
      const b = smoothstep(0.58, 1.02, u) * (1 - smoothstep(1.02, 1.36, u));
      berge = Math.max(berge, b);
    }
  }
  return { creux, berge };
}

/**
 * Prépare la ligne d'eau hydraulique `r.yEau` (strictement décroissante de l'amont à l'aval) de chaque rivière
 * à partir du terrain déjà sculpté par les lacs `yAvant(lx, lz)` :
 * - Départ raccordé au niveau exact du lac si la rivière est un exutoire, sinon encaissé sous la source rocheuse.
 * - Arrivée fondue au niveau marin (−0,025) à l'estuaire (jamais suspendue au-dessus de l'océan).
 */
export function preparerNiveauxRivieres(rivieres, yAvant, lacs = []) {
  for (const r of rivieres ?? []) {
    const pts = r.points;
    const n = pts.length;
    if (n < 2) continue;
    const ys = new Float64Array(n);
    const estExutoire = r.origine === 'lac' && r.lacIndex >= 0 && lacs[r.lacIndex]?.niveauCalcule;
    const yLac = estExutoire ? lacs[r.lacIndex].yEau : null;
    for (let i = 0; i < n; i++) {
      const [px, pz] = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      let tx = next[0] - prev[0];
      let tz = next[1] - prev[1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      const nx = -tz;
      const nz = tx;
      const w = r.largeurs?.[i] ?? 0.06;
      const yC = yAvant(px, pz);
      const yG = yAvant(px - nx * w * 1.45, pz - nz * w * 1.45);
      const yD = yAvant(px + nx * w * 1.45, pz + nz * w * 1.45);
      let yRef = Math.min(yC, yG, yD) - 0.14;
      const prog = i / Math.max(1, n - 1);
      if (estExutoire) {
        if (i <= 1) yRef = yLac;
        else if (prog < 0.22) {
          const kLac = 1 - smoothstep(0.06, 0.22, prog);
          yRef = Math.min(yLac, yRef * (1 - kLac) + yLac * kLac);
        }
      }
      if (!r.versLac && prog > 0.72) {
        const kMer = smoothstep(0.72, 0.98, prog);
        yRef = yRef * (1 - kMer) + (-0.025) * kMer;
      }
      ys[i] = Math.max(-0.04, yRef);
    }
    // Monotonie hydraulique stricte : l'eau ne remonte jamais en aval
    for (let i = 1; i < n; i++) {
      const pasMin = estExutoire && i === 1 ? 0 : 0.002;
      ys[i] = Math.max(-0.04, Math.min(ys[i], ys[i - 1] - pasMin));
    }
    // Lissage léger en gardant le seuil d'exutoire exactement au niveau du lac, puis re-monotonie
    const debutLisse = estExutoire ? 2 : 1;
    for (let passe = 0; passe < 2; passe++) {
      const prev = ys.slice();
      for (let i = debutLisse; i < n - 1; i++) ys[i] = 0.25 * prev[i - 1] + 0.5 * prev[i] + 0.25 * prev[i + 1];
      if (estExutoire) {
        ys[0] = yLac;
        ys[1] = yLac;
      }
      for (let i = 1; i < n; i++) {
        const pasMin = estExutoire && i === 1 ? 0 : 0.002;
        ys[i] = Math.max(-0.04, Math.min(ys[i], ys[i - 1] - pasMin));
      }
    }
    if (!r.versLac) ys[n - 1] = clamp(ys[n - 1], -0.04, -0.015);
    r.yEau = ys;
    r.niveauCalcule = true;
  }
  return rivieres;
}

/**
 * Sculpteur continu C1 de chenal de rivière en altitude absolue (sans toucher `etat.h`, T6 intact) :
 * - Fond en U creusé à `min(yT, yEau − 0,28)` (ne remplit jamais le fond d'un lac),
 * - Berges solides garanties >= `yEau + 0,16` des deux côtés sur terre, désactivées dans le bassin d'un lac
 *   (`dansBassin`) pour qu'aucune langue de terre ne s'avance dans l'eau à la sortie du lac,
 * - Estuaire ouvert sans digue artificielle quand `yEau` approche du niveau marin,
 * - Raccord C1 progressif vers le terrain naturel `yT` (u = 0,58 → 1,0).
 */
export function appliquerRivieres(lx, lz, yT, rivieres, dansBassin = 0) {
  if (!rivieres?.length) return { y: yT, lit: 0, berge: 0 };
  let best = null;
  for (const r of rivieres) {
    if (!r.niveauCalcule) continue;
    const pts = r.points;
    const nbSeg = pts.length - 1;
    if (nbSeg < 1) continue;
    const b = r.bbox;
    if (b && (lx < b.x0 || lx > b.x1 || lz < b.z0 || lz > b.z1)) continue;
    for (let i = 1; i < pts.length; i++) {
      const ax = pts[i - 1][0];
      const az = pts[i - 1][1];
      const bx = pts[i][0];
      const bz = pts[i][1];
      const wMax = Math.max(r.largeurs?.[i - 1] ?? 0.06, r.largeurs?.[i] ?? 0.06);
      const wBergeMax = wMax * 2.85;
      if (lx < Math.min(ax, bx) - wBergeMax || lx > Math.max(ax, bx) + wBergeMax
        || lz < Math.min(az, bz) - wBergeMax || lz > Math.max(az, bz) + wBergeMax) continue;
      const vx = bx - ax;
      const vz = bz - az;
      const l2 = vx * vx + vz * vz;
      const tSeg = l2 > 1e-10 ? clamp(((lx - ax) * vx + (lz - az) * vz) / l2, 0, 1) : 0;
      const px = ax + vx * tSeg;
      const pz = az + vz * tSeg;
      const d = Math.hypot(lx - px, lz - pz);
      const wLoc = (r.largeurs?.[i - 1] ?? 0.06) + ((r.largeurs?.[i] ?? 0.06) - (r.largeurs?.[i - 1] ?? 0.06)) * tSeg;
      const u = d / (wLoc * 2.85);
      if (u >= 1) continue;
      if (!best || u < best.u) {
        const prog = (i - 1 + tSeg) / nbSeg;
        const yEauLoc = r.yEau[i - 1] + (r.yEau[i] - r.yEau[i - 1]) * tSeg;
        best = { u, prog, yEauLoc, origine: r.origine };
      }
    }
  }
  if (!best) return { y: yT, lit: 0, berge: 0 };

  const { u, prog, yEauLoc, origine } = best;
  const taperSrc = origine === 'lac' ? 1.0 : smoothstep(0.0, 0.075, prog);
  // Jamais de relèvement de berge à l'intérieur ou au ras d'un bassin de lac (supprime toute langue de terre)
  const kBerge = smoothstep(0.02, 0.22, yEauLoc) * taperSrc * (1 - clamp(dansBassin, 0, 1));
  const yFondCible = Math.min(yT, yEauLoc - 0.28);
  const yFond = yT + (yFondCible - yT) * taperSrc;
  const yBergeMin = yEauLoc + 0.16 * kBerge;
  const ySolSec = kBerge > 0 ? Math.max(yT, yBergeMin) : yT;

  let y;
  if (u <= 0.30) {
    y = yFond;
  } else if (u <= 0.58) {
    const tB = smoothstep(0.30, 0.58, u);
    y = yFond + (ySolSec - yFond) * tB;
  } else {
    const tE = smoothstep(0.58, 1.0, u);
    y = ySolSec + (yT - ySolSec) * tE;
  }
  const lit = (1 - smoothstep(0.28, 0.48, u)) * taperSrc * (1 - clamp(dansBassin, 0, 1) * 0.7);
  const berge = smoothstep(0.34, 0.56, u) * (1 - smoothstep(0.68, 1.0, u)) * taperSrc * (1 - clamp(dansBassin, 0, 1));
  return { y, lit, berge };
}

/**
 * Profil détaillé du lit encaissé des rivières en (lx, lz) : renvoie `{ creux, lit, berge }`
 * où `creux` (u monde, jusqu'à ~0,48 u) creuse un vrai chenal en U à berges inclinées, `lit` (0..1)
 * peint les galets humides du fond et `berge` (0..1) teinte la terre moussue des talus.
 */
export function profilRiviere(lx, lz, rivieres) {
  if (!rivieres?.length) return { creux: 0, lit: 0, berge: 0 };
  let creux = 0;
  let lit = 0;
  let berge = 0;
  for (const r of rivieres) {
    const pts = r.points;
    const nbSeg = pts.length - 1;
    if (nbSeg < 1) continue;
    const b = r.bbox;
    if (b && (lx < b.x0 || lx > b.x1 || lz < b.z0 || lz > b.z1)) continue;
    for (let i = 1; i < pts.length; i++) {
      const ax = pts[i - 1][0];
      const az = pts[i - 1][1];
      const bx = pts[i][0];
      const bz = pts[i][1];
      const w = Math.max(r.largeurs?.[i - 1] ?? 0.06, r.largeurs?.[i] ?? 0.06);
      const wBerge = w * 2.75;
      if (lx < Math.min(ax, bx) - wBerge || lx > Math.max(ax, bx) + wBerge
        || lz < Math.min(az, bz) - wBerge || lz > Math.max(az, bz) + wBerge) continue;
      const vx = bx - ax;
      const vz = bz - az;
      const l2 = vx * vx + vz * vz;
      const tSeg = l2 > 1e-10 ? clamp(((lx - ax) * vx + (lz - az) * vz) / l2, 0, 1) : 0;
      const px = ax + vx * tSeg;
      const pz = az + vz * tSeg;
      const d = Math.hypot(lx - px, lz - pz);
      if (d >= wBerge) continue;
      const wLoc = (r.largeurs?.[i - 1] ?? 0.06) + ((r.largeurs?.[i] ?? 0.06) - (r.largeurs?.[i - 1] ?? 0.06)) * tSeg;
      const u = d / (wLoc * 2.75);
      if (u >= 1) continue;
      const prog = (i - 1 + tSeg) / nbSeg;
      const taperSrc = r.origine === 'lac' ? 1.0 : smoothstep(0.0, 0.075, prog);
      // Chenal en U bien marqué : fond plat jusqu'à u = 0,24, puis talus progressif jusqu'à u = 1
      const k = (1 - smoothstep(0.22, 1.0, u)) * taperSrc;
      const prof = (0.44 + 0.08 * smoothstep(0.15, 0.8, prog)) * k;
      if (prof > creux) creux = prof;
      const l = (1 - smoothstep(0.28, 0.56, u)) * taperSrc;
      if (l > lit) lit = l;
      const bg = smoothstep(0.34, 0.66, u) * (1 - smoothstep(0.74, 1.0, u)) * taperSrc;
      if (bg > berge) berge = bg;
    }
  }
  return { creux, lit, berge };
}

/** Profondeur (u monde) du lit creusé des rivières en (lx, lz). */
export function creuserRivieres(lx, lz, rivieres) {
  return profilRiviere(lx, lz, rivieres).creux;
}

// ==================== calcul déterministe (sans GPU) ====================

function construireObstaclesFixes(village, decors) {
  const obs = [];
  for (const m of village?.maisons ?? []) obs.push({ x: m.x, z: m.z, r: 0.46 });
  if (village?.chapelle) obs.push({ x: village.chapelle.x, z: village.chapelle.z, r: 0.66 });
  if (village?.mairie) obs.push({ x: village.mairie.x, z: village.mairie.z, r: 0.66 });
  if (village?.moulin) obs.push({ x: village.moulin.x, z: village.moulin.z, r: 0.6 });
  for (const pl of village?.places ?? []) obs.push({ x: pl.x, z: pl.z, r: (pl.r ?? 0.36) + 0.4 });
  for (const p of decors?.phares ?? []) obs.push({ x: p.x, z: p.z, r: 0.94 });
  for (const pt of village?.ports ?? []) obs.push({ x: pt.x, z: pt.z, r: 1.05 });
  return obs;
}

function bboxRiviere(points, largeurs) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const m = (largeurs[i] ?? 0.08) * 2.9;
    x0 = Math.min(x0, points[i][0] - m);
    x1 = Math.max(x1, points[i][0] + m);
    z0 = Math.min(z0, points[i][1] - m);
    z1 = Math.max(z1, points[i][1] + m);
  }
  return { x0, x1, z0, z1 };
}

/**
 * Calcule tous les enrichissements nature (lacs, rivières, ruines, cerfs, champignons, lucioles) de façon 100 %
 * déterministe, après les règles de base §6.1 et sans chevaucher les villages, rues, champs, troupeaux ou le volcan.
 */
export function calculerNature(etat, village, campagne, decors, messages = []) {
  const res = { lacs: [], rivieres: [], ruines: [], cerfs: [], champignons: [], lucioles: [] };
  if (!etat) return res;
  const ordonnes = ordreDeChaine(messages ?? []);
  if (ordonnes.length < 10) return res;

  const foyer = etat.foyerVolcan ?? null;
  const loinVolcan = (x, z, marge = 3.6) => !foyer || Math.hypot(x - foyer.x, z - foyer.z) > marge;
  const obs = construireObstaclesFixes(village, decors);
  const arbres = decors?.arbres ?? [];
  const rochers = decors?.rochers ?? [];
  const balises = decors?.balises ?? [];
  const champs = campagne?.champs ?? [];
  const bergers = campagne?.bergers ?? [];
  const animaux = campagne?.animaux ?? [];
  const chiens = campagne?.chiens ?? [];

  const toucheObs = (x, z, marge = 0) => obs.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + marge);
  const touchePont = (x, z, marge = 0.45) =>
    (village?.ponts ?? []).some((p) => distanceSegment(x, z, p.a[0], p.a[1], p.b[0], p.b[1]) < marge);
  const toucheChamp = (x, z, marge = 0.16) => champs.some((c) => distanceChamp(c, x, z) < marge);
  const toucheBalise = (x, z, marge = 0) => balises.some((b) => Math.hypot(b.x - x, b.z - z) < 0.34 + marge);
  const toucheTroupeau = (x, z, marge = 0) =>
    bergers.some((b) => Math.hypot(b.cx - x, b.cz - z) < 0.92 + marge || Math.hypot(b.x - x, b.z - z) < 0.65 + marge)
    || animaux.some((a) => Math.hypot(a.x - x, a.z - z) < 0.48 + marge)
    || chiens.some((c) => Math.hypot(c.x - x, c.z - z) < (c.r ?? 0.45) + 0.42 + marge);

  // Points d'impact des messages `tristesse` (pour lacs, rivières et ruines, bible §6.5)
  const tristes = [];
  for (let n = 0; n < ordonnes.length; n++) {
    const m = ordonnes[n];
    if (!m?.id || !m.values || m.values.masquer || m.values.emotion !== 'tristesse') continue;
    const tirer = mulberry32(graineMessage(m.id));
    const { cx, cz } = pointImpact(n, tirer);
    const s = echantillonner(etat, cx, cz);
    const noeud = Object.hasOwn(NOEUDS_VISUEL, m.node) ? m.node : 'noeud-c';
    tristes.push({ x: cx, z: cz, h: s.h, warm: s.warm, volc: s.volc, noeud, rang: n });
  }

  // ---------- 1. Vrais lacs intérieurs (cuvettes plates/concaves, loin des villages, champs, troupeaux & falaises) ----------
  const cibleLacs = Math.min(PLAFONDS_NATURE.lacs, Math.max(ordonnes.length >= 25 ? 1 : 0, Math.floor(ordonnes.length / 80)));
  if (cibleLacs > 0) {
    const bruts = [];
    for (const t of tristes) {
      if (t.h >= 0.34 && t.h <= 1.28 && t.volc < 0.18) bruts.push({ x: t.x, z: t.z, bonus: 0.14 });
    }
    const tirerLac = mulberry32(0x20260790);
    for (let k = 0; k < 720; k++) {
      const x = (tirerLac() - 0.5) * 28;
      const z = (tirerLac() - 0.5) * 28;
      const s = echantillonner(etat, x, z);
      if (s.h >= 0.34 && s.h <= 1.28 && s.volc < 0.18) bruts.push({ x, z, bonus: 0 });
    }

    const evalues = [];
    for (const c of bruts) {
      if (Math.hypot(c.x, c.z) > 14.2 || !loinVolcan(c.x, c.z, 4.0)) continue;
      const p = pente(etat, c.x, c.z);
      if (p >= 0.32) continue;
      const r = 0.54 + 0.28 * hacher(c.x, c.z, 91);
      if (toucheObs(c.x, c.z, r + 0.5) || touchePont(c.x, c.z, r + 0.58) || toucheChamp(c.x, c.z, r + 0.34)) continue;
      if (toucheTroupeau(c.x, c.z, r + 0.42) || toucheBalise(c.x, c.z, r + 0.22)) continue;
      if (campagne && surUneRue(campagne, c.x, c.z, r + 0.34)) continue;

      const hc = echantillonner(etat, c.x, c.z).h;
      let rimOk = true;
      let hRimMin = Infinity;
      let hRimMax = -Infinity;
      let hRimSomme = 0;
      let aExutoire = 0;
      const nbPts = 16;
      for (let i = 0; i < nbPts; i++) {
        const a = (i / nbPts) * Math.PI * 2;
        const rx = c.x + Math.cos(a) * (r * 1.35);
        const rz = c.z + Math.sin(a) * (r * 1.35);
        const sr = echantillonner(etat, rx, rz);
        if (sr.h < 0.18 || sr.volc >= 0.25 || Math.abs(sr.h - hc) > 0.36) {
          rimOk = false;
          break;
        }
        if (toucheObs(rx, rz, 0.24) || toucheChamp(rx, rz, 0.2) || toucheTroupeau(rx, rz, 0.32)) {
          rimOk = false;
          break;
        }
        if (campagne && surUneRue(campagne, rx, rz, 0.2)) {
          rimOk = false;
          break;
        }
        if (sr.h < hRimMin) {
          hRimMin = sr.h;
          aExutoire = a;
        }
        if (sr.h > hRimMax) hRimMax = sr.h;
        hRimSomme += sr.h;
      }
      if (!rimOk) continue;
      const denivRim = hRimMax - hRimMin;
      if (denivRim > 0.56) continue;
      const concavite = clamp((hRimSomme / nbPts) - hc, -0.15, 0.2);
      const score = denivRim * 2.4 + p * 2.0 - concavite * 1.6 - c.bonus;
      evalues.push({ ...c, r, hc, aExutoire, score });
    }
    evalues.sort((a, b) => a.score - b.score || a.x - b.x || a.z - b.z);

    for (const c of evalues) {
      if (res.lacs.length >= cibleLacs) break;
      if (res.lacs.some((l) => Math.hypot(l.x - c.x, l.z - c.z) < 4.5)) continue;
      const a1 = 0.06 + 0.07 * hacher(c.x, c.z, 92);
      const a2 = 0.03 + 0.045 * hacher(c.x, c.z, 93);
      const p1 = hacher(c.x, c.z, 94) * Math.PI * 2;
      const p2 = hacher(c.x, c.z, 95) * Math.PI * 2;
      const profondeur = 0.55 + 0.22 * hacher(c.x, c.z, 96);
      const nbCanards = 2 + (hacher(c.x, c.z, 97) > 0.42 ? 1 : 0);
      res.lacs.push({
        x: c.x,
        z: c.z,
        r: c.r,
        a1,
        a2,
        p1,
        p2,
        profondeur,
        nbCanards,
        aExutoire: c.aExutoire,
        phase: hacher(c.x, c.z, 98) * 20,
      });
    }
  }

  // ---------- 2. Rivières logiques : scoring hydrographique (exutoires de lacs + sources rocheuses vers vallons doux) ----------
  const cibleRivieres = Math.min(PLAFONDS_NATURE.rivieres, Math.max(1, Math.floor(ordonnes.length / 60)));

  const tracerDepuis = (sx, sz, meta) => {
    const pts = [[sx, sz]];
    let cx = sx;
    let cz = sz;
    let vx = meta.dirX ?? 0;
    let vz = meta.dirZ ?? 0;
    let valide = true;
    let atteintEau = false;
    let stagne = 0;
    let sommePente = 0;
    let maxPente = 0;
    let maxPenteCote = 0;
    const pas = 0.2;

    for (let step = 0; step < 68; step++) {
      const h0 = echantillonner(etat, cx, cz).h;
      if (h0 <= -0.08) {
        atteintEau = true;
        break;
      }
      if (step > 4 && dansLac(cx, cz, res.lacs, -0.05)) {
        atteintEau = true;
        break;
      }
      const e = 0.22;
      let gx = -(echantillonner(etat, cx + e, cz).h - echantillonner(etat, cx - e, cz).h) / (2 * e);
      let gz = -(echantillonner(etat, cx, cz + e).h - echantillonner(etat, cx, cz - e).h) / (2 * e);
      const gl = Math.hypot(gx, gz);
      if (gl < 0.02) {
        stagne++;
        if (stagne >= 3) break;
        if (Math.hypot(vx, vz) > 1e-4) {
          gx = vx;
          gz = vz;
        } else break;
      } else {
        stagne = 0;
        gx /= gl;
        gz /= gl;
      }

      const meandre = fbm(cx * 0.58 + 4.1, cz * 0.58 - 2.3) * 0.26;
      let dxBase = gx - gz * meandre;
      let dzBase = gz + gx * meandre;
      for (const o of obs) {
        const rx = cx - o.x;
        const rz = cz - o.z;
        const d = Math.hypot(rx, rz);
        const zone = o.r + 0.62;
        if (d < zone && d > 1e-4) {
          const f = ((zone - d) / zone) * 1.6;
          dxBase += (rx / d) * f;
          dzBase += (rz / d) * f;
        }
      }
      for (const ch of champs) {
        const dc = distanceChamp(ch, cx, cz);
        if (dc < 0.58) {
          const rx = cx - ch.x;
          const rz = cz - ch.z;
          const dlC = Math.hypot(rx, rz) || 1;
          const f = ((0.58 - dc) / 0.58) * 1.8;
          dxBase += (rx / dlC) * f;
          dzBase += (rz / dlC) * f;
        }
      }
      if (Math.hypot(vx, vz) > 1e-4) {
        dxBase = dxBase * 0.66 + vx * 0.34;
        dzBase = dzBase * 0.66 + vz * 0.34;
      }
      const dlBase = Math.hypot(dxBase, dzBase);
      if (dlBase < 1e-4) break;
      dxBase /= dlBase;
      dzBase /= dlBase;

      // Choisit le meilleur cap (tout droit ou détour ±26°/±50°) pour suivre les thalwegs et contourner les falaises
      let best = null;
      for (const ang of [0, 0.45, -0.45, 0.88, -0.88]) {
        const cs = Math.cos(ang);
        const sn = Math.sin(ang);
        const ux = dxBase * cs - dzBase * sn;
        const uz = dxBase * sn + dzBase * cs;
        const nx = cx + ux * pas;
        const nz = cz + uz * pas;
        if (Math.hypot(nx, nz) > 16.6 || !loinVolcan(nx, nz, 2.9)) continue;
        const h1 = echantillonner(etat, nx, nz).h;
        if (h1 > h0 + (step < 3 ? 0.055 : 0.042)) continue;
        const p1 = pente(etat, nx, nz);
        // Pénalise le dévers latéral (préfère le fond des vallons plutôt que le flanc d'une colline)
        const hG = echantillonner(etat, nx - uz * 0.22, nz + ux * 0.22).h;
        const hD = echantillonner(etat, nx + uz * 0.22, nz - ux * 0.22).h;
        const devers = Math.abs(hG - hD);
        const penPente = Math.max(0, p1 - 0.36) * 4.2 + Math.max(0, p1 - 0.58) * 12.0 + devers * 2.8;
        const penAng = Math.abs(ang) * 0.5;
        const gainDescente = (h0 - h1) * 2.1;
        const score = penPente + penAng - gainDescente;
        if (!best || score < best.score) best = { nx, nz, ux, uz, h1, p1, score };
      }
      if (!best) break;

      const { nx, nz, ux, uz, h1, p1 } = best;
      if (toucheObs(nx, nz, 0.12) || touchePont(nx, nz, 0.36) || toucheChamp(nx, nz, 0.18)) {
        valide = false;
        break;
      }
      if (campagne && surUneRue(campagne, nx, nz, 0.18)) {
        valide = false;
        break;
      }
      if (toucheBalise(nx, nz, 0.1)) {
        valide = false;
        break;
      }
      if (p1 > 0.92) {
        valide = false;
        break;
      }
      sommePente += p1;
      if (p1 > maxPente) maxPente = p1;
      if (h1 >= -0.02 && h1 <= 0.36 && p1 > maxPenteCote) maxPenteCote = p1;
      if (pts.length > 4 && pts.slice(0, -3).some(([px, pz]) => Math.hypot(px - nx, pz - nz) < 0.38)) break;

      pts.push([nx, nz]);
      vx = ux;
      vz = uz;
      cx = nx;
      cz = nz;
    }

    if (!valide || !atteintEau || pts.length < 7) return null;
    if (maxPenteCote > 0.82) return null; // rejette les plongeons sur falaise verticale en basalte

    // Double lissage doux pour des méandres fluides (extrémités ancrées)
    let lisses = pts;
    for (let passe = 0; passe < 2; passe++) {
      const suiv = [lisses[0]];
      for (let i = 1; i < lisses.length - 1; i++) {
        suiv.push([
          lisses[i - 1][0] * 0.24 + lisses[i][0] * 0.52 + lisses[i + 1][0] * 0.24,
          lisses[i - 1][1] * 0.24 + lisses[i][1] * 0.52 + lisses[i + 1][1] * 0.24,
        ]);
      }
      suiv.push(lisses[lisses.length - 1]);
      lisses = suiv;
    }
    if (lisses.some(([px, pz]) => toucheChamp(px, pz, 0.12) || (campagne && surUneRue(campagne, px, pz, 0.1)))) return null;

    // Pour un exutoire de lac, ancre le départ bien à l'intérieur du lac (0,80 × rl) pour une jonction en entonnoir sans couture
    if (meta.origine === 'lac' && meta.seuilLac) {
      lisses = [meta.seuilLac, ...lisses];
    }

    const largeurs = lisses.map((_, i) => {
      const u = i / Math.max(1, lisses.length - 1);
      const base = meta.origine === 'lac' ? 0.056 : 0.036;
      const gorgeLac = meta.origine === 'lac' ? (1 - smoothstep(0, 0.18, u)) * 0.052 : 0;
      const estuaire = u > 0.78 ? Math.pow((u - 0.78) / 0.22, 1.35) * 0.088 : 0;
      return base + gorgeLac + 0.068 * Math.pow(u, 0.85) + estuaire;
    });
    const penteMoy = sommePente / Math.max(1, pts.length - 1);
    const bonusLac = meta.origine === 'lac' ? 0.45 : 0;
    const bonusLong = Math.min(0.28, (pts.length - 7) * 0.014);
    const score = penteMoy * 1.8 + maxPenteCote * 2.4 + maxPente * 0.8 - bonusLac - bonusLong;
    return {
      points: lisses,
      largeurs,
      origine: meta.origine,
      lacIndex: meta.lacIndex ?? -1,
      versLac: dansLac(lisses[lisses.length - 1][0], lisses[lisses.length - 1][1], res.lacs, 0.1),
      bbox: bboxRiviere(lisses, largeurs),
      score,
    };
  };

  // Recense TOUTES les rivières candidates (exutoires de lacs + sources en altitude) puis choisit les vallons les plus doux
  const candRivieres = [];
  for (let li = 0; li < res.lacs.length; li++) {
    const lac = res.lacs[li];
    for (const dAng of [0, 0.35, -0.35, 0.75, -0.75]) {
      const a = lac.aExutoire + dAng;
      const rl = rayonLac(lac, a);
      const sx = lac.x + Math.cos(a) * (rl * 1.0);
      const sz = lac.z + Math.sin(a) * (rl * 1.0);
      const seuilLac = [lac.x + Math.cos(a) * (rl * 0.78), lac.z + Math.sin(a) * (rl * 0.78)];
      const riv = tracerDepuis(sx, sz, { origine: 'lac', lacIndex: li, seuilLac, dirX: Math.cos(a), dirZ: Math.sin(a) });
      if (riv) {
        candRivieres.push(riv);
        break;
      }
    }
  }

  const sources = [];
  for (const t of tristes) {
    if (t.h >= 0.56 && t.h <= 1.55 && t.volc < 0.24 && loinVolcan(t.x, t.z, 3.6)) sources.push({ x: t.x, z: t.z, h: t.h });
  }
  const tirerRiv = mulberry32(0x20260791);
  for (let k = 0; k < 650 && sources.length < 130; k++) {
    const x = (tirerRiv() - 0.5) * 28;
    const z = (tirerRiv() - 0.5) * 28;
    if (!loinVolcan(x, z, 3.8)) continue;
    const s = echantillonner(etat, x, z);
    if (s.h >= 0.56 && s.h <= 1.55 && s.volc < 0.22 && pente(etat, x, z) < 0.48) sources.push({ x, z, h: s.h });
  }
  for (const src of sources) {
    if (dansLac(src.x, src.z, res.lacs, 0.35)) continue;
    if (toucheObs(src.x, src.z, 0.55) || touchePont(src.x, src.z, 0.65) || toucheChamp(src.x, src.z, 0.3)) continue;
    if (campagne && surUneRue(campagne, src.x, src.z, 0.32)) continue;
    const riv = tracerDepuis(src.x, src.z, { origine: 'source' });
    if (riv) candRivieres.push(riv);
  }
  candRivieres.sort((a, b) => a.score - b.score || a.points[0][0] - b.points[0][0]);

  for (const cand of candRivieres) {
    if (res.rivieres.length >= cibleRivieres) break;
    if (res.rivieres.some((r) => Math.hypot(r.points[0][0] - cand.points[0][0], r.points[0][1] - cand.points[0][1]) < 3.2)) continue;
    if (cand.points.some(([px, pz]) => distanceRiviere(px, pz, res.rivieres) < 1.15)) continue;
    const { score: _s, ...propre } = cand;
    res.rivieres.push(propre);
  }

  // ---------- 3. Ruines solitaires à lanterne du nœud (O7b, bible §6.5) ----------
  const cibleRuines = Math.min(PLAFONDS_NATURE.ruines, Math.max(0, Math.floor(ordonnes.length / 40)));
  const candidatsRuines = [...tristes];
  const tirerRuine = mulberry32(0x20260772);
  const nomsNoeuds = Object.keys(NOEUDS_VISUEL);
  for (let k = 0; k < 180; k++) {
    const x = (tirerRuine() - 0.5) * 30;
    const z = (tirerRuine() - 0.5) * 30;
    const s = echantillonner(etat, x, z);
    if (s.h >= 0.24 && s.h <= 1.55 && s.volc < 0.3) {
      candidatsRuines.push({ x, z, h: s.h, warm: s.warm, volc: s.volc, noeud: nomsNoeuds[k % 3], rang: k });
    }
  }
  for (const c of candidatsRuines) {
    if (res.ruines.length >= cibleRuines) break;
    if (Math.hypot(c.x, c.z) > 15.8 || !loinVolcan(c.x, c.z, 3.6)) continue;
    if (dansLac(c.x, c.z, res.lacs, 0.52)) continue;
    const s = echantillonner(etat, c.x, c.z);
    if (s.h < 0.24 || s.h > 1.55 || s.volc >= 0.32 || pente(etat, c.x, c.z) >= 0.44) continue;
    if (toucheObs(c.x, c.z, 0.65) || touchePont(c.x, c.z, 0.65) || toucheChamp(c.x, c.z, 0.25)) continue;
    if (campagne && surUneRue(campagne, c.x, c.z, 0.32)) continue;
    if (distanceRiviere(c.x, c.z, res.rivieres) < 0.48) continue;
    if (arbres.some((a) => Math.hypot(a.x - c.x, a.z - c.z) < 0.46)) continue;
    if (rochers.some((r) => Math.hypot(r.x - c.x, r.z - c.z) < 0.55)) continue;
    if (res.ruines.some((r) => Math.hypot(r.x - c.x, r.z - c.z) < 3.6)) continue;
    res.ruines.push({
      x: c.x,
      z: c.z,
      rot: hacher(c.x, c.z, 72) * Math.PI * 2,
      noeud: c.noeud,
      phase: hacher(c.x, c.z, 73) * 10,
    });
  }

  // ---------- 4. Cerfs & biches dans les massifs forestiers (O8) ----------
  const cibleCerfs = Math.min(PLAFONDS_NATURE.cerfs, Math.floor(arbres.length / 26));
  const hardes = [];
  if (cibleCerfs > 0 && arbres.length >= 6) {
    const tirerCerf = mulberry32(0x20260773);
    for (let essai = 0; essai < 280 && res.cerfs.length < cibleCerfs; essai++) {
      const a = arbres[Math.floor(tirerCerf() * arbres.length)];
      const ang = tirerCerf() * Math.PI * 2;
      const dist = 0.24 + tirerCerf() * 0.42;
      const cx = a.x + Math.cos(ang) * dist;
      const cz = a.z + Math.sin(ang) * dist;
      if (Math.hypot(cx, cz) > 15.8 || !loinVolcan(cx, cz, 3.4) || dansLac(cx, cz, res.lacs, 0.42)) continue;
      let voisins = 0;
      let tropPresTronc = false;
      for (const t of arbres) {
        const d = Math.hypot(t.x - cx, t.z - cz);
        if (d < 0.22) { tropPresTronc = true; break; }
        if (d < 1.65) voisins++;
      }
      if (tropPresTronc || voisins < 3) continue;
      const s = echantillonner(etat, cx, cz);
      if (s.h < 0.3 || s.h > 1.78 || s.volc >= 0.22 || pente(etat, cx, cz) >= 0.45) continue;
      if (toucheObs(cx, cz, 0.75) || touchePont(cx, cz, 0.5) || toucheChamp(cx, cz, 0.25)) continue;
      if (campagne && surUneRue(campagne, cx, cz, 0.35)) continue;
      if (distanceRiviere(cx, cz, res.rivieres) < 0.36) continue;
      if (res.ruines.some((r) => Math.hypot(r.x - cx, r.z - cz) < 0.6)) continue;
      if (hardes.some((h) => Math.hypot(h.x - cx, h.z - cz) < 2.8)) continue;

      const tailleHarde = Math.min(3, cibleCerfs - res.cerfs.length, 2 + (hacher(cx, cz, 74) > 0.45 ? 1 : 0));
      const membres = [];
      for (let m = 0; m < tailleHarde; m++) {
        const ma = ang + m * 2.15 + 0.4;
        const md = m === 0 ? 0 : 0.24 + 0.14 * hacher(cx + m, cz, 75);
        const mx = cx + Math.cos(ma) * md;
        const mz = cz + Math.sin(ma) * md;
        if (dansLac(mx, mz, res.lacs, 0.36)) continue;
        if (arbres.some((t) => Math.hypot(t.x - mx, t.z - mz) < 0.18)) continue;
        if (toucheObs(mx, mz, 0.4) || toucheChamp(mx, mz, 0.15) || (campagne && surUneRue(campagne, mx, mz, 0.25))) continue;
        if (distanceRiviere(mx, mz, res.rivieres) < 0.3) continue;
        const sm = echantillonner(etat, mx, mz);
        if (sm.h < 0.28 || sm.volc >= 0.25) continue;
        membres.push({
          x: mx,
          z: mz,
          bois: m === 0,
          cap: hacher(mx, mz, 76) * Math.PI * 2,
          errance: 0.12 + 0.06 * hacher(mx, mz, 77),
          phase: hacher(mx, mz, 78) * 30,
          robe: Math.floor(hacher(mx, mz, 79) * 4),
          taille: m === 0 ? 1.04 : 0.88 + 0.08 * hacher(mx, mz, 80),
        });
      }
      if (membres.length) {
        hardes.push({ x: cx, z: cz });
        res.cerfs.push(...membres);
      }
    }
  }

  // ---------- 5. Champignons de sous-bois au pied des arbres (O8) ----------
  const cibleChampi = Math.min(PLAFONDS_NATURE.champignons, Math.floor(arbres.length * 0.22));
  if (cibleChampi > 0 && arbres.length > 0) {
    const tirerCh = mulberry32(0x20260774);
    for (let essai = 0; essai < 360 && res.champignons.length < cibleChampi; essai++) {
      const a = arbres[Math.floor(tirerCh() * arbres.length)];
      const ang = tirerCh() * Math.PI * 2;
      const dist = 0.14 + tirerCh() * 0.16;
      const x = a.x + Math.cos(ang) * dist;
      const z = a.z + Math.sin(ang) * dist;
      if (dansLac(x, z, res.lacs, 0.28)) continue;
      const s = echantillonner(etat, x, z);
      if (s.h < 0.28 || s.h > 1.82 || s.volc >= 0.25 || !loinVolcan(x, z, 2.8)) continue;
      if (toucheObs(x, z, 0.22) || toucheChamp(x, z, 0.08)) continue;
      if (campagne && surUneRue(campagne, x, z, 0.18)) continue;
      if (distanceRiviere(x, z, res.rivieres) < 0.26) continue;
      if (res.champignons.some((c) => Math.hypot(c.x - x, c.z - z) < 0.35)) continue;
      res.champignons.push({
        x,
        z,
        rot: tirerCh() * Math.PI * 2,
        echelle: 0.78 + tirerCh() * 0.52,
        espece: Math.floor(tirerCh() * 4),
      });
    }
  }

  // ---------- 6. Lucioles nocturnes (berges de lacs, rivières, ruines, clairières) ----------
  const cibleLucioles = Math.min(PLAFONDS_NATURE.lucioles, Math.max(8, Math.floor(ordonnes.length * 0.32)));
  const tirerLuc = mulberry32(0x20260775);
  for (const lac of res.lacs) {
    for (let k = 0; k < 6 && res.lucioles.length < cibleLucioles; k++) {
      const ang = (k / 6) * Math.PI * 2 + tirerLuc() * 0.6;
      const rl = rayonLac(lac, ang) * (0.98 + 0.18 * tirerLuc());
      res.lucioles.push({
        x: lac.x + Math.cos(ang) * rl,
        z: lac.z + Math.sin(ang) * rl,
        r: 0.12 + tirerLuc() * 0.14,
        hVol: 0.26 + tirerLuc() * 0.34,
        phase: tirerLuc() * 40,
        teinte: tirerLuc() < 0.6 ? 0 : 1,
      });
    }
  }
  for (const r of res.rivieres) {
    for (let i = 1; i < r.points.length - 1 && res.lucioles.length < cibleLucioles; i += 3) {
      const [px, pz] = r.points[i];
      const ang = tirerLuc() * Math.PI * 2;
      res.lucioles.push({
        x: px + Math.cos(ang) * 0.18,
        z: pz + Math.sin(ang) * 0.18,
        r: 0.1 + tirerLuc() * 0.14,
        hVol: 0.24 + tirerLuc() * 0.34,
        phase: tirerLuc() * 40,
        teinte: tirerLuc() < 0.6 ? 0 : 1,
      });
    }
  }
  for (const ru of res.ruines) {
    for (let k = 0; k < 2 && res.lucioles.length < cibleLucioles; k++) {
      const ang = tirerLuc() * Math.PI * 2;
      res.lucioles.push({
        x: ru.x + Math.cos(ang) * 0.22,
        z: ru.z + Math.sin(ang) * 0.22,
        r: 0.12 + tirerLuc() * 0.12,
        hVol: 0.28 + tirerLuc() * 0.36,
        phase: tirerLuc() * 40,
        teinte: 0,
      });
    }
  }
  for (let essai = 0; essai < 400 && res.lucioles.length < cibleLucioles; essai++) {
    let x;
    let z;
    if (arbres.length && essai % 3 !== 0) {
      const a = arbres[Math.floor(tirerLuc() * arbres.length)];
      const ang = tirerLuc() * Math.PI * 2;
      const d = 0.25 + tirerLuc() * 0.55;
      x = a.x + Math.cos(ang) * d;
      z = a.z + Math.sin(ang) * d;
    } else {
      x = (tirerLuc() - 0.5) * 28;
      z = (tirerLuc() - 0.5) * 28;
    }
    const s = echantillonner(etat, x, z);
    if (s.h < 0.22 || s.h > 1.7 || s.volc >= 0.28 || s.warm < 0.42 || !loinVolcan(x, z, 3.2)) continue;
    res.lucioles.push({
      x,
      z,
      r: 0.12 + tirerLuc() * 0.18,
      hVol: 0.22 + tirerLuc() * 0.42,
      phase: tirerLuc() * 40,
      teinte: tirerLuc() < 0.65 ? 0 : 1,
    });
  }

  return res;
}

// ==================== géométries low-poly ====================

/** Cerf ou biche low-poly (~0,44 u de haut au garrot, face à +z), pattes articulées aux genoux, bois optionnels. */
export function geometrieCerf(avecBois = false) {
  const at = atelier();
  const VENTRE = rgb(0xe7dcc6);
  const QUEUE = rgb(0xf5f1e6);
  const SABOT = rgb(0x27211d);
  const BOIS = rgb(0xcab693);
  const NOIR = rgb(0x1e1a17);
  const anneaux = [
    { z: -0.17, y: 0.255, r: 0.014, ry: 0.018 },
    { z: -0.13, y: 0.26, r: 0.068, ry: 0.072 },
    { z: -0.02, y: 0.255, r: 0.072, ry: 0.078 },
    { z: 0.10, y: 0.268, r: 0.066, ry: 0.074 },
    { z: 0.16, y: 0.278, r: 0.036, ry: 0.044 },
  ];
  at.fuseau(anneaux, 6, (dessus) => (dessus ? [1, 1, 1] : VENTRE), { teinte: 1 });
  for (const [x, z, partie] of [[0.04, 0.095, P.avantG], [-0.04, 0.095, P.avantD], [0.04, -0.105, P.arriereG], [-0.04, -0.105, P.arriereD]]) {
    const haut = { partie, pivot: [0.22, z], teinte: 1 };
    const bas = { partie: partie + P.bas, pivot: [0.22, z] };
    at.tube([x, 0.22, z], [x, 0.11, z], 0.017, 0.012, 4, [1, 1, 1], haut);
    at.tube([x, 0.11, z], [x, 0.016, z], 0.012, 0.01, 4, VENTRE, bas);
    at.prisme(x, 0, z, 0.018, 0.011, 0.01, 4, SABOT, { ...bas, fond: true });
  }
  const tete = { partie: P.tete, pivot: [0.29, 0.13] };
  at.tube([0, 0.28, 0.125], [0, 0.395, 0.185], 0.032, 0.024, 5, [1, 1, 1], { ...tete, teinte: 1 });
  at.boule(0, 0.42, 0.205, 0.032, 0.03, 0.048, [1, 1, 1], { ...tete, teinte: 1 });
  at.tube([0, 0.412, 0.23], [0, 0.402, 0.28], 0.018, 0.012, 4, VENTRE, tete);
  at.boule(0, 0.404, 0.285, 0.008, 0.007, 0.007, NOIR, tete);
  for (const s of [-1, 1]) {
    at.tri([s * 0.02, 0.445, 0.19], [s * 0.052, 0.478, 0.176], [s * 0.036, 0.44, 0.204], [1, 1, 1], { ...tete, teinte: 1 });
    if (avecBois) {
      at.tube([s * 0.016, 0.445, 0.198], [s * 0.056, 0.525, 0.185], 0.007, 0.0045, 3, BOIS, tete);
      at.tube([s * 0.056, 0.525, 0.185], [s * 0.088, 0.575, 0.208], 0.0045, 0.0025, 3, BOIS, tete);
      at.tube([s * 0.044, 0.502, 0.19], [s * 0.072, 0.538, 0.238], 0.0045, 0.0025, 3, BOIS, tete);
    }
  }
  const queue = { partie: P.queue, pivot: [0.26, -0.16] };
  at.tube([0, 0.26, -0.155], [0, 0.285, -0.205], 0.018, 0.006, 4, QUEUE, queue);
  return at.fin();
}

/** Grappe de 3 champignons de sous-bois (~0,11 u de haut), pieds crème et chapeaux teintés par instance. */
export function geometrieChampignon() {
  const at = atelier();
  const PIED = rgb(0xf0e7d5);
  const TACHE = rgb(0xfbf8f0);
  const specs = [
    [0, 0, 0.092, 0.046, 0.032],
    [0.042, 0.028, 0.064, 0.034, 0.024],
    [-0.038, 0.022, 0.052, 0.026, 0.02],
  ];
  for (const [x, z, h, r, hChap] of specs) {
    at.prisme(x, -0.015, z, h * 0.72, r * 0.28, r * 0.22, 4, PIED);
    at.prisme(x, h * 0.68, z, h + hChap * 0.45, r, r * 0.45, 5, [1, 1, 1], { teinte: 1, fond: true });
    at.prisme(x, h + hChap * 0.45, z, h + hChap, r * 0.45, 0.002, 5, [1, 1, 1], { teinte: 1 });
  }
  at.tri([0.014, 0.114, 0.01], [0.024, 0.106, 0.018], [0.008, 0.106, 0.024], TACHE);
  at.tri([-0.018, 0.112, -0.008], [-0.028, 0.104, 0.002], [-0.012, 0.104, -0.02], TACHE);
  return at.fin();
}

/** Touffe de roseaux & massettes de berge (~0,44 u de haut, enracinée à −0,18 u), ondule dans le vent commun. */
export function geometrieRoseau() {
  const at = atelier();
  const TIGE = rgb(0x4b7a3d);
  const TIGE_CLAIRE = rgb(0x639148);
  const MASSETTE = rgb(0x5a3822);
  const tiges = [
    [0, 0, 0.42, 0.03, 0.01, true],
    [0.045, 0.025, 0.35, 0.05, -0.02, true],
    [-0.04, 0.03, 0.31, -0.04, 0.03, false],
    [0.015, -0.04, 0.27, 0.01, -0.05, false],
  ];
  for (const [x, z, h, dx, dz, aTete] of tiges) {
    at.tube([x, -0.18, z], [x + dx, h, z + dz], 0.0085, 0.005, 3, aTete ? TIGE : TIGE_CLAIRE);
    if (aTete) {
      at.tube([x + dx * 0.72, h * 0.72, z + dz * 0.72], [x + dx * 0.94, h * 0.94, z + dz * 0.94], 0.015, 0.014, 4, MASSETTE);
    }
  }
  return at.fin();
}

/** Nénuphar flottant avec petite fleur rose/crème (~0,20 u de diamètre). */
export function geometrieNenuphar() {
  const at = atelier();
  const FEUILLE = rgb(0x3a8248);
  const FEUILLE_CLAIRE = rgb(0x4d9956);
  const n = 7;
  const r = 0.1;
  for (let k = 0; k < n - 1; k++) {
    const a0 = (k / n) * Math.PI * 2 + 0.2;
    const a1 = ((k + 1) / n) * Math.PI * 2 + 0.2;
    at.tri([0, 0.008, 0], [Math.cos(a1) * r, 0.008, Math.sin(a1) * r], [Math.cos(a0) * r, 0.008, Math.sin(a0) * r], k % 2 ? FEUILLE : FEUILLE_CLAIRE);
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.3;
    const a1 = a + 0.65;
    at.tri([0, 0.01, 0], [Math.cos(a) * 0.036, 0.032, Math.sin(a) * 0.036], [Math.cos(a1) * 0.03, 0.028, Math.sin(a1) * 0.03], [1, 1, 1], { teinte: 1 });
  }
  return at.fin();
}

/** Petit canard / colvert flottant sur le lac (~0,16 u de long, face à +z). */
export function geometrieCanard() {
  const at = atelier();
  const CORPS = rgb(0x9a8c7a);
  const AILE = rgb(0x6e6254);
  const BEC = rgb(0xe5a82e);
  at.boule(0, 0.032, 0, 0.034, 0.028, 0.056, CORPS);
  at.boule(0, 0.04, -0.048, 0.016, 0.016, 0.024, AILE);
  at.boule(0, 0.072, 0.044, 0.022, 0.022, 0.024, [1, 1, 1], { teinte: 1 });
  at.boite(0, 0.066, 0.074, 0.011, 0.006, 0.016, BEC);
  return at.fin();
}

/** Petit ponton de bois riverain sur pieux ancrés au fond du lac (z = −0,35 côté berge → z = +0,85 sur l'eau). */
export function geometriePontonLac() {
  const at = atelier();
  const BOIS = rgb(0x9c7651);
  const BOIS_CLAIR = rgb(0xab845c);
  const PIEU = rgb(0x543c27);
  // Longerons sous les planches
  for (const s of [-0.14, 0.14]) {
    at.boite(s, 0.09, 0.25, 0.026, 0.026, 0.62, PIEU);
  }
  // 8 planches légèrement espacées au-dessus de l'eau (y = 0,13)
  for (let k = 0; k < 8; k++) {
    const z = -0.3 + k * 0.155;
    at.boite(0, 0.13, z, 0.22, 0.018, 0.064, k % 2 ? BOIS : BOIS_CLAIR);
  }
  // 4 pieux profondément ancrés dans le fond du lac (y = −0,95 → +0,24)
  for (const z of [-0.18, 0.32, 0.78]) {
    for (const s of [-0.18, 0.18]) {
      const h = z > 0.5 ? 0.27 : 0.19;
      at.prisme(s, -0.95, z, h, 0.032, 0.028, 5, PIEU);
    }
  }
  return at.fin();
}

/** Rocher moussu de source / berge (socle profondément ancré à −0,35 u, couronne de mousse). */
export function geometrieRocherSource() {
  const at = atelier();
  const PIERRE = rgb(0x7c8083);
  const PIERRE_CLAIRE = rgb(0x969999);
  const MOUSSE = rgb(0x527a48);
  at.prisme(0, -0.35, 0, 0.18, 0.24, 0.17, 6, PIERRE, { fond: true });
  at.boule(0.03, 0.14, -0.02, 0.18, 0.12, 0.16, PIERRE_CLAIRE);
  at.boule(-0.04, 0.22, 0.01, 0.12, 0.045, 0.11, MOUSSE);
  return at.fin();
}

/** Ruine solitaire en pierre moussue (arche brisée + socle profond à y = −0,45 + potence de lanterne). */
export function geometrieRuine() {
  const at = atelier();
  const PIERRE = rgb(0x8a8c90);
  const PIERRE_CLAIRE = rgb(0xa3a5a8);
  const PIERRE_SOMBRE = rgb(0x6c7076);
  const MOUSSE = rgb(0x5b7c54);
  const FER = rgb(0x2b2e33);
  at.boite(0, -0.2, 0, 0.34, 0.25, 0.24, PIERRE_SOMBRE, { fond: true });
  at.boite(0, 0.075, 0, 0.29, 0.035, 0.2, PIERRE_CLAIRE);
  at.boite(-0.19, 0.36, 0, 0.072, 0.26, 0.072, PIERRE);
  at.boite(-0.19, 0.64, 0, 0.09, 0.032, 0.09, PIERRE_CLAIRE);
  at.boite(0.19, 0.28, 0, 0.072, 0.18, 0.072, PIERRE);
  at.boite(0.19, 0.475, 0.01, 0.068, 0.032, 0.066, MOUSSE);
  at.boite(-0.07, 0.72, 0, 0.18, 0.055, 0.068, PIERRE_CLAIRE);
  at.boite(-0.16, 0.785, -0.005, 0.085, 0.025, 0.06, MOUSSE);
  at.boite(0.12, 0.135, 0.12, 0.055, 0.045, 0.05, PIERRE);
  at.boite(-0.06, 0.12, -0.1, 0.048, 0.032, 0.046, PIERRE_SOMBRE);
  at.tube([0.04, 0.67, 0], [0.04, 0.585, 0], 0.009, 0.009, 4, FER);
  at.prisme(0.04, 0.56, 0, 0.59, 0.042, 0.012, 5, FER, { fond: true });
  return at.fin();
}

/** Lanterne lumineuse de la ruine (teintée par instance à la couleur du nœud, capte le bloom). */
export function geometrieLanterneRuine() {
  const g = new THREE.OctahedronGeometry(0.052, 0);
  g.scale(0.85, 1.25, 0.85);
  g.translate(0.04, 0.515, 0);
  return g;
}

// ==================== mouvement fluide des cerfs ====================

const ALLURE_CERF = { vitesse: 0.085, foulee: 0.44, bond: 0.014 };

/** État d'un cerf / biche au temps `t` (s) : broute, relève vivement la tête en guettant, avance entre deux arbres. */
export function etatCerf(c, t, E) {
  const duree = 11 + 6 * hacher(c.x, c.z, 81);
  const cycle = Math.floor((t + c.phase) / duree);
  const tau = (t + c.phase) - cycle * duree;
  const cible = (k) => {
    const a = hacher(c.x + k * 1.7, c.z - k * 2.3, 82) * Math.PI * 2;
    const d = c.errance * (0.35 + 0.65 * hacher(c.z + k * 2.1, c.x, 83));
    return [c.x + Math.cos(a) * d, c.z + Math.sin(a) * d];
  };
  const [x0, z0] = cible(cycle);
  const [x1, z1] = cible(cycle + 1);
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const tMarche = Math.min(duree * 0.42, Math.max(0.8, dist / ALLURE_CERF.vitesse));
  const tRepos = duree - tMarche;

  let lx = x0;
  let lz = z0;
  let marche = 0;
  let cap = Math.atan2(x1 - x0, z1 - z0);
  let phase = cycle * 12;
  let tete = 0;
  let tourne = 0;

  if (tau < tMarche) {
    const u = tau / tMarche;
    const s = u * u * (3 - 2 * u);
    const vit = 6 * u * (1 - u);
    lx = x0 + (x1 - x0) * s;
    lz = z0 + (z1 - z0) * s;
    marche = Math.min(1, vit * 0.85);
    phase += ((dist * s) / ALLURE_CERF.foulee) * Math.PI * 2;
    tete = -0.06;
    tourne = 0.14 * Math.sin(tau * 1.1 + c.phase);
  } else {
    lx = x1;
    lz = z1;
    const tr = (tau - tMarche) / Math.max(0.1, tRepos);
    const [x2, z2] = cible(cycle + 2);
    const capSuiv = Math.atan2(x2 - x1, z2 - z1);
    const diff = Math.atan2(Math.sin(capSuiv - cap), Math.cos(capSuiv - cap));
    if (tr > 0.78) {
      const u = (tr - 0.78) / 0.22;
      cap += diff * (u * u * (3 - 2 * u));
    }
    if (tr < 0.34) {
      tete = -0.14;
      tourne = 0.58 * Math.sin(tr * Math.PI * 2.6);
    } else if (tr < 0.78) {
      const b = Math.sin(((tr - 0.34) / 0.44) * Math.PI);
      tete = 0.72 * b + 0.06 * Math.sin(t * 4.5 + c.phase) * b;
      tourne = 0.1 * Math.sin(t * 0.8 + c.phase);
    }
  }
  const bond = ALLURE_CERF.bond * marche * (0.5 - 0.5 * Math.cos(phase * 2));
  return { x: lx * E, z: lz * E, lx, lz, cap, marche, phase, bond, tete, tourne };
}

// ==================== eau encaissée des rivières & bassins de lacs (D-079) ====================

/**
 * Construit les plans d'eau des rivières encaissés DANS le chenal creusé :
 * - Surface horizontale en travers qui rentre proprement dans les deux berges inclinées (zéro ruban posé sur l'herbe).
 * - Altitude strictement décroissante de l'amont (lac ou source rocheuse) jusqu'au niveau marin (−0,025) à l'estuaire.
 * - Attribut `aProg` (0 → 1) pour fondre imperceptiblement source et estuaire dans la mer.
 */
export function construireGeometrieRivieres(rivieres, E, yTerrain, niveauxLacs = []) {
  const pos = [];
  const uvs = [];
  const pentes = [];
  const bords = [];
  const progs = [];
  const origLacs = [];
  const idx = [];
  let baseIdx = 0;

  for (const r of rivieres) {
    const pts = r.points;
    if (pts.length < 2) continue;

    // Ré-échantillonne finement tous les ~0,18 u monde pour épouser le lit creusé 512 × 512
    const fins = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const wa = r.largeurs[i];
      const wb = r.largeurs[i + 1];
      const ya = r.niveauCalcule ? r.yEau[i] : null;
      const yb = r.niveauCalcule ? r.yEau[i + 1] : null;
      const segM = Math.hypot(bx - ax, bz - az) * E;
      const nb = Math.max(2, Math.ceil(segM / 0.18));
      for (let k = i === 0 ? 0 : 1; k <= nb; k++) {
        const u = k / nb;
        fins.push({
          x: ax + (bx - ax) * u,
          z: az + (bz - az) * u,
          w: wa + (wb - wa) * u,
          yPre: ya !== null && yb !== null ? ya + (yb - ya) * u : null,
        });
      }
    }

    let distCum = 0;
    const sections = [];
    for (let i = 0; i < fins.length; i++) {
      const cur = fins[i];
      const prev = fins[Math.max(0, i - 1)];
      const next = fins[Math.min(fins.length - 1, i + 1)];
      if (i > 0) distCum += Math.hypot(cur.x - prev.x, cur.z - prev.z) * E;
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      const nx = -tz;
      const nz = tx;
      const demiLog = cur.w;
      const prog = i / Math.max(1, fins.length - 1);
      const yLit = yTerrain(cur.x, cur.z);
      let yEau;
      if (cur.yPre !== null) {
        // Ligne d'eau exacte sculptée par `appliquerRivieres` : encaissée sous les berges et au-dessus du lit creusé
        yEau = cur.yPre;
      } else {
        const yBergeG = yTerrain(cur.x - nx * demiLog * 2.35, cur.z - nz * demiLog * 2.35);
        const yBergeD = yTerrain(cur.x + nx * demiLog * 2.35, cur.z + nz * demiLog * 2.35);
        yEau = Math.max(yLit + 0.11, Math.min(yLit + 0.23, Math.min(yBergeG, yBergeD) - 0.085));
        if (r.origine === 'lac' && r.lacIndex >= 0 && Number.isFinite(niveauxLacs[r.lacIndex]) && prog < 0.1) {
          const kLac = 1 - smoothstep(0, 0.1, prog);
          yEau = yEau * (1 - kLac) + niveauxLacs[r.lacIndex] * kLac;
        }
        if (!r.versLac && prog > 0.78) {
          const kMer = smoothstep(0.78, 0.98, prog);
          yEau = yEau * (1 - kMer) + Math.max(-0.025, Math.min(yEau, -0.02)) * kMer;
        }
      }
      sections.push({ cur, nx, nz, demi: demiLog * E, distCum, prog, yLit, yEau });
    }

    if (!r.niveauCalcule) {
      for (let i = 1; i < sections.length; i++) {
        const capAmont = sections[i - 1].yEau + 0.002;
        if (sections[i].yEau > capAmont) {
          sections[i].yEau = Math.max(sections[i].yLit > -0.04 ? sections[i].yLit + 0.085 : -0.025, capAmont);
        }
      }
      for (let passe = 0; passe < 2; passe++) {
        const prevY = sections.map((s) => s.yEau);
        for (let i = 1; i < sections.length - 1; i++) {
          const lisse = 0.25 * prevY[i - 1] + 0.5 * prevY[i] + 0.25 * prevY[i + 1];
          sections[i].yEau = Math.max(sections[i].yLit > -0.04 ? sections[i].yLit + 0.085 : -0.025, lisse);
        }
      }
    }

    // 5 sommets en travers à altitude plane `yEau` : les bords extérieurs (±1,48 × demi) rentrent dans les berges solides
    const profils = [
      [-1.48, 0.0, 1.0],
      [-0.86, 0.22, 0.42],
      [0.0, 0.5, 0.0],
      [0.86, 0.78, 0.42],
      [1.48, 1.0, 1.0],
    ];
    const estOrigLac = r.origine === 'lac' ? 1.0 : 0.0;
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      const sp = sections[Math.max(0, i - 1)];
      const dH = i > 0 ? Math.max(0, sp.yEau - s.yEau) : 0;
      const dL = i > 0 ? Math.max(0.05, s.distCum - sp.distCum) : 1;
      const penteLoc = clamp(dH / dL, 0, 1.5);
      const wx = s.cur.x * E;
      const wz = s.cur.z * E;
      for (const [f, u, bord] of profils) {
        pos.push(wx + s.nx * s.demi * f, s.yEau, wz + s.nz * s.demi * f);
        uvs.push(u, s.distCum * 0.48);
        pentes.push(penteLoc);
        bords.push(bord);
        progs.push(s.prog);
        origLacs.push(estOrigLac);
      }
      if (i > 0) {
        const a0 = baseIdx + (i - 1) * 5;
        const b0 = baseIdx + i * 5;
        for (let k = 0; k < 4; k++) {
          idx.push(a0 + k, b0 + k, b0 + k + 1, a0 + k, b0 + k + 1, a0 + k + 1);
        }
      }
    }
    baseIdx += sections.length * 5;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aPente', new THREE.Float32BufferAttribute(pentes, 1));
  geo.setAttribute('aBord', new THREE.Float32BufferAttribute(bords, 1));
  geo.setAttribute('aProg', new THREE.Float32BufferAttribute(progs, 1));
  geo.setAttribute('aOrigLac', new THREE.Float32BufferAttribute(origLacs, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Construit les plans d'eau parfaitement plats des lacs intérieurs :
 * - Utilise l'altitude `lac.yEau` sculptée en cuvette fermée à 360° (repli sûr sur le pourtour si appelé seul en test).
 * - 5 anneaux concentriques (jusqu'à 1,12 × rl) avec vraie profondeur locale `aProf` et fondu `aFondu` vers 0
 *   au droit d'un exutoire de rivière pour supprimer toute arête rectiligne visible sur l'eau.
 */
export function construireGeometrieLacs(lacs, E, yTerrain, rivieres = []) {
  const pos = [];
  const uvs = [];
  const profs = [];
  const fondus = [];
  const idx = [];
  const niveaux = [];
  let baseIdx = 0;

  lacs.forEach((lac, li) => {
    const segs = 36;
    let yEau = lac.yEau;
    if (!Number.isFinite(yEau)) {
      let yRimMin = Infinity;
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const rl = rayonLac(lac, a) * 1.16;
        const yr = yTerrain(lac.x + Math.cos(a) * rl, lac.z + Math.sin(a) * rl);
        if (yr < yRimMin) yRimMin = yr;
      }
      const yFond = yTerrain(lac.x, lac.z);
      yEau = Math.min(yRimMin - 0.04, Math.max(yFond + 0.16, yRimMin - 0.06));
    }
    niveaux.push(yEau);

    const exutoires = (rivieres ?? []).filter((r) => r.origine === 'lac' && r.lacIndex === li);
    const fonduSortie = (lx, lz, kR) => {
      if (!exutoires.length || kR <= 0.74) return 1.0;
      let dMin = Infinity;
      let wRef = 0.08;
      for (const r of exutoires) {
        const lim = Math.min(r.points.length - 1, 3);
        for (let i = 1; i <= lim; i++) {
          const d = distanceSegment(lx, lz, r.points[i - 1][0], r.points[i - 1][1], r.points[i][0], r.points[i][1]);
          if (d < dMin) {
            dMin = d;
            wRef = r.largeurs?.[i - 1] ?? 0.08;
          }
        }
      }
      const dansGorge = 1 - smoothstep(wRef * 1.1, wRef * 2.4, dMin);
      const fadeRayon = 1 - smoothstep(0.76, 1.04, kR);
      return 1 - dansGorge * (1 - fadeRayon);
    };

    const wx = lac.x * E;
    const wz = lac.z * E;
    const centreIdx = baseIdx++;
    const profC = clamp((yEau - yTerrain(lac.x, lac.z)) / 0.85, 0.35, 1.0);
    pos.push(wx, yEau, wz);
    uvs.push(0.5, 0.5);
    profs.push(profC);
    fondus.push(1.0);

    const anneaux = [0.35, 0.68, 0.86, 1.0, 1.12];
    for (const kR of anneaux) {
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const rlLog = rayonLac(lac, a) * kR;
        const lx = lac.x + Math.cos(a) * rlLog;
        const lz = lac.z + Math.sin(a) * rlLog;
        const ySol = yTerrain(lx, lz);
        const prof = kR >= 1.05 ? 0.0 : clamp((yEau - ySol) / 0.82, 0.02, 1.0);
        pos.push(lx * E, yEau, lz * E);
        uvs.push(0.5 + Math.cos(a) * 0.5 * kR, 0.5 + Math.sin(a) * 0.5 * kR);
        profs.push(prof);
        fondus.push(fonduSortie(lx, lz, kR));
      }
    }
    const stride = segs + 1;
    const r0 = centreIdx + 1;
    for (let s = 0; s < segs; s++) idx.push(centreIdx, r0 + s, r0 + s + 1);
    for (let ri = 0; ri < anneaux.length - 1; ri++) {
      const a0 = r0 + ri * stride;
      const b0 = r0 + (ri + 1) * stride;
      for (let s = 0; s < segs; s++) {
        idx.push(a0 + s, b0 + s, b0 + s + 1, a0 + s, b0 + s + 1, a0 + s + 1);
      }
    }
    baseIdx = r0 + anneaux.length * stride;
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aProf', new THREE.Float32BufferAttribute(profs, 1));
  geo.setAttribute('aFondu', new THREE.Float32BufferAttribute(fondus, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return { geo, niveaux };
}

const GLSL_BRUIT_EAU = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbmEau(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      p = p * 2.07 + vec2(17.1, 31.7);
      a *= 0.48;
    }
    return v;
  }
`;

function materiauRiviere(uTemps, uNuit) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
    uniforms: { uTemps, uNuit },
    vertexShader: /* glsl */ `
      attribute float aPente;
      attribute float aBord;
      attribute float aProg;
      attribute float aOrigLac;
      varying vec2 vUv;
      varying float vPente;
      varying float vBord;
      varying float vProg;
      varying float vOrigLac;
      varying vec3 vWPos;
      void main() {
        vUv = uv;
        vPente = aPente;
        vBord = aBord;
        vProg = aProg;
        vOrigLac = aOrigLac;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTemps;
      uniform float uNuit;
      varying vec2 vUv;
      varying float vPente;
      varying float vBord;
      varying float vProg;
      varying float vOrigLac;
      varying vec3 vWPos;
      ${GLSL_BRUIT_EAU}
      void main() {
        // Courant organique fBM étiré dans le sens de l'écoulement (zéro rayures ou points réguliers)
        vec2 p1 = vec2(vUv.x * 3.1, vUv.y * 1.15 - uTemps * 1.15);
        vec2 p2 = vec2(vUv.x * 5.2 + 2.3, vUv.y * 2.1 - uTemps * 1.65);
        float n1 = fbmEau(p1);
        float n2 = fbmEau(p2 + vec2(n1 * 0.65, -n1 * 0.45));
        float courant = n1 * 0.55 + n2 * 0.45;

        // Reflets solaires fins et naturels + écume légère uniquement sur les vrais rapides (calme en sortie de lac)
        float calmeSortie = 1.0 - vOrigLac * (1.0 - smoothstep(0.08, 0.22, vProg));
        float reflet = smoothstep(0.66, 0.92, courant) * (1.0 - vBord * 0.55);
        float rapide = smoothstep(0.24, 0.62, vPente) * calmeSortie;
        float ecumeRapide = smoothstep(0.56, 0.86, n2 + rapide * 0.25) * rapide * 0.72;
        float bordClapot = smoothstep(0.62, 0.92, vBord) * smoothstep(0.52, 0.84, n1) * 0.22 * calmeSortie;
        float ecume = clamp(ecumeRapide + bordClapot, 0.0, 0.88);

        // Teinte d'eau claire de rivière : harmonisée avec le lac à l'exutoire
        vec3 eauCentre = mix(vec3(0.09, 0.39, 0.52), vec3(0.04, 0.14, 0.24), uNuit * 0.72);
        vec3 eauBord = mix(vec3(0.20, 0.58, 0.62), vec3(0.08, 0.22, 0.30), uNuit * 0.72);
        vec3 col = mix(eauCentre, eauBord, smoothstep(0.15, 0.88, vBord));
        col += vec3(0.16, 0.23, 0.25) * reflet * (1.0 - uNuit * 0.55);
        col = mix(col, vec3(0.92, 0.97, 0.99), ecume * (1.0 - uNuit * 0.38));

        // Fondu croisé imperceptible à la sortie du lac (0 → 0,14), à la source (0 → 0,065) et dans l'estuaire marin
        float fonduAmont = mix(smoothstep(0.0, 0.065, vProg), smoothstep(0.01, 0.14, vProg), vOrigLac);
        float fonduExt = fonduAmont * (1.0 - smoothstep(0.82, 1.0, vProg));
        float alpha = mix(0.84, 0.32, smoothstep(0.52, 0.96, vBord)) * fonduExt;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function materiauLac(uTemps, uNuit) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTemps, uNuit },
    vertexShader: /* glsl */ `
      attribute float aProf;
      attribute float aFondu;
      varying vec2 vUv;
      varying float vProf;
      varying float vFondu;
      varying vec3 vWPos;
      void main() {
        vUv = uv;
        vProf = aProf;
        vFondu = aFondu;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTemps;
      uniform float uNuit;
      varying vec2 vUv;
      varying float vProf;
      varying float vFondu;
      varying vec3 vWPos;
      ${GLSL_BRUIT_EAU}
      void main() {
        // Ondulations fBM organiques poussées par la brise (zéro cercles concentriques artificiels)
        vec2 w1 = vWPos.xz * 0.75 + vec2(uTemps * 0.16, uTemps * 0.10);
        vec2 w2 = vWPos.xz * 1.45 + vec2(-uTemps * 0.12, uTemps * 0.14);
        float n1 = fbmEau(w1);
        float n2 = fbmEau(w2 + vec2(n1 * 0.55, n1 * 0.45));
        float onde = n1 * 0.55 + n2 * 0.45;

        // Absorption réaliste selon la vraie profondeur du bassin creusé
        float d = smoothstep(0.02, 0.88, vProf);
        vec3 hautFond = mix(vec3(0.24, 0.65, 0.64), vec3(0.09, 0.24, 0.30), uNuit * 0.72);
        vec3 profond = mix(vec3(0.06, 0.30, 0.46), vec3(0.03, 0.11, 0.20), uNuit * 0.74);
        vec3 col = mix(hautFond, profond, d);

        // Reflets du ciel d'aube et scintillements délicats sur le miroir d'eau
        float reflet = smoothstep(0.64, 0.90, onde);
        float scintille = smoothstep(0.76, 0.96, n2) * smoothstep(0.55, 0.85, n1);
        vec3 teinteCiel = mix(vec3(0.32, 0.40, 0.42), vec3(0.10, 0.16, 0.24), uNuit);
        col += teinteCiel * reflet * 0.32;
        col += vec3(0.34, 0.38, 0.36) * scintille * (1.0 - uNuit * 0.55);

        // Léger liseré clair organique au contact de la berge (atténué dans l'exutoire)
        float liseret = smoothstep(0.16, 0.03, vProf) * smoothstep(0.42, 0.78, n1) * 0.42 * vFondu;
        col = mix(col, vec3(0.92, 0.97, 0.96), liseret * (1.0 - uNuit * 0.4));

        // Bord translucide laissant voir le gravier submergé, centre dense et profond, fondu sans couture vers l'exutoire
        float alpha = mix(0.32, 0.91, smoothstep(0.02, 0.58, vProf)) * vFondu;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// ==================== système Three.js ====================

const ROBES_CERFS = [0x9e6a42, 0x8a5836, 0xb07c50, 0x7c5032];
const COULEURS_CHAMPIGNONS = [0xc93b2f, 0xb67b3e, 0xe2a83b, 0xd8c8a2];
const COULEURS_LUCIOLES = [0xffe97a, 0xc7ff74];
const COULEURS_NENUPHARS = [0xf7b8ca, 0xfdf5e6, 0xf29cb8];
const COULEURS_CANARDS = [0x1f6b47, 0x6f543d, 0x225e42];

export function creerSystemeNature() {
  const groupe = new THREE.Group();
  const uTemps = { value: 0 };
  const uNuit = { value: 0.2 };
  const matRiv = materiauRiviere(uTemps, uNuit);
  const matLac = materiauLac(uTemps, uNuit);
  let meshRivieres = null;
  let meshLacs = null;

  // Galets de berge (rivières + lacs)
  const geoGalet = new THREE.IcosahedronGeometry(0.075, 0);
  geoGalet.scale(1.35, 0.55, 1.1);
  const matGalet = new THREE.MeshStandardMaterial({ color: 0x8d8e87, flatShading: true, roughness: 0.92 });
  const galets = new THREE.InstancedMesh(geoGalet, matGalet, PLAFONDS_NATURE.galets);
  galets.userData.detail = 'galets';

  // Rochers moussus autour des sources de rivières et sur les berges des lacs
  const matRocherSource = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.94, side: THREE.DoubleSide });
  const rochersSource = new THREE.InstancedMesh(geometrieRocherSource(), matRocherSource, PLAFONDS_NATURE.rochersSource);
  rochersSource.castShadow = true;
  rochersSource.receiveShadow = true;
  rochersSource.userData.detail = 'rochers-source';

  // Petits pontons de bois au bord des lacs
  const matPontonLac = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.88, side: THREE.DoubleSide });
  const pontonsLac = new THREE.InstancedMesh(geometriePontonLac(), matPontonLac, PLAFONDS_NATURE.pontonsLac);
  pontonsLac.castShadow = true;
  pontonsLac.receiveShadow = true;
  pontonsLac.userData.detail = 'pontons-lac';

  // Roseaux au bord des lacs et rivières (ondulent dans le vent)
  const roseaux = new THREE.InstancedMesh(
    geometrieRoseau(),
    materiauVivant({ uTemps, vent: 1.15, roughness: 0.88, side: THREE.DoubleSide }),
    PLAFONDS_NATURE.roseaux,
  );
  roseaux.userData.detail = 'roseaux';

  // Nénuphars fleuris sur les lacs
  const nenuphars = new THREE.InstancedMesh(
    geometrieNenuphar(),
    materiauVivant({ uTemps, teinte: true, roughness: 0.72, side: THREE.DoubleSide }),
    PLAFONDS_NATURE.nenuphars,
  );
  nenuphars.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PLAFONDS_NATURE.nenuphars * 3).fill(1), 3);
  nenuphars.renderOrder = 3;
  nenuphars.userData.detail = 'nenuphars';

  // Canards nageant sur les lacs + rides concentriques
  const canards = new THREE.InstancedMesh(
    geometrieCanard(),
    materiauVivant({ uTemps, teinte: true, roughness: 0.75, side: THREE.DoubleSide }),
    PLAFONDS_NATURE.canards,
  );
  canards.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PLAFONDS_NATURE.canards * 3).fill(1), 3);
  canards.renderOrder = 3;
  canards.userData.detail = 'canards';

  const geoRide = new THREE.RingGeometry(0.07, 0.1, 12).rotateX(-Math.PI / 2);
  const matRide = new THREE.MeshBasicMaterial({ color: 0xf4fcff, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
  const ridesCanards = new THREE.InstancedMesh(geoRide, matRide, PLAFONDS_NATURE.canards);
  ridesCanards.renderOrder = 3;
  ridesCanards.userData.detail = 'rides-canards';

  // Ruines solitaires + lanternes de nœud (émissives HDR pour le bloom) + halos
  const matRuine = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.94, side: THREE.DoubleSide });
  const ruines = new THREE.InstancedMesh(geometrieRuine(), matRuine, PLAFONDS_NATURE.ruines);
  ruines.castShadow = true;
  ruines.receiveShadow = true;
  ruines.userData.detail = 'ruines';

  const matLanterne = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const lanternesRuines = new THREE.InstancedMesh(geometrieLanterneRuine(), matLanterne, PLAFONDS_NATURE.ruines);
  lanternesRuines.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PLAFONDS_NATURE.ruines * 3).fill(1), 3);
  lanternesRuines.userData.detail = 'lanternes-ruines';

  const haloRuines = creerFumeeDouce(PLAFONDS_NATURE.ruines, 0xffffff);
  haloRuines.mesh.material.blending = THREE.AdditiveBlending;
  haloRuines.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PLAFONDS_NATURE.ruines * 3).fill(1), 3);
  haloRuines.mesh.userData.detail = 'halos-ruines';

  // Cerfs et biches
  const CORPS_CERF = { foulee: 0.48, genou: 0.5, plie: 0.72 };
  const geoCerf = geometrieCerf(true);
  const animCerf = ajouterAnim(geoCerf, PLAFONDS_NATURE.cerfs);
  const cerfs = new THREE.InstancedMesh(geoCerf, materiauVivant({ uTemps, teinte: true, corps: CORPS_CERF, side: THREE.DoubleSide }), PLAFONDS_NATURE.cerfs);
  cerfs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PLAFONDS_NATURE.cerfs * 3).fill(1), 3);
  cerfs.userData.detail = 'cerfs';

  const geoBiche = geometrieCerf(false);
  const animBiche = ajouterAnim(geoBiche, PLAFONDS_NATURE.cerfs);
  const biches = new THREE.InstancedMesh(geoBiche, materiauVivant({ uTemps, teinte: true, corps: CORPS_CERF, side: THREE.DoubleSide }), PLAFONDS_NATURE.cerfs);
  biches.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PLAFONDS_NATURE.cerfs * 3).fill(1), 3);
  biches.userData.detail = 'biches';

  const geoOmbre = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
  const matOmbre = new THREE.MeshBasicMaterial({ color: 0x0b1a10, transparent: true, opacity: 0.25, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const ombres = new THREE.InstancedMesh(geoOmbre, matOmbre, PLAFONDS_NATURE.cerfs);
  ombres.userData.detail = 'ombres-cerfs';

  // Champignons
  const champignons = new THREE.InstancedMesh(
    geometrieChampignon(),
    materiauVivant({ uTemps, teinte: true, roughness: 0.85, side: THREE.DoubleSide }),
    PLAFONDS_NATURE.champignons,
  );
  champignons.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PLAFONDS_NATURE.champignons * 3).fill(1), 3);
  champignons.receiveShadow = true;
  champignons.userData.detail = 'champignons';

  // Lucioles
  const geoLuciole = new THREE.IcosahedronGeometry(0.022, 0);
  const matLuciole = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const lucioles = new THREE.InstancedMesh(geoLuciole, matLuciole, PLAFONDS_NATURE.lucioles);
  lucioles.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PLAFONDS_NATURE.lucioles * 3).fill(1), 3);
  lucioles.userData.detail = 'lucioles';

  const halosLucioles = creerFumeeDouce(PLAFONDS_NATURE.lucioles, 0xffe476);
  halosLucioles.mesh.material.blending = THREE.AdditiveBlending;
  halosLucioles.mesh.userData.detail = 'halos-lucioles';

  for (const m of [
    galets, rochersSource, pontonsLac, roseaux, nenuphars, canards, ridesCanards,
    ruines, lanternesRuines, haloRuines.mesh, cerfs, biches, ombres, champignons, lucioles, halosLucioles.mesh,
  ]) {
    m.count = 0;
    m.frustumCulled = false;
    groupe.add(m);
  }

  const dummy = new THREE.Object3D();
  const couleur = new THREE.Color();
  let etat = null;
  let nuit = 0.2;

  function viderEau() {
    for (const m of [meshRivieres, meshLacs]) {
      if (!m) continue;
      groupe.remove(m);
      m.geometry.dispose();
    }
    meshRivieres = null;
    meshLacs = null;
  }

  function poser(nature, E, yTerrain) {
    viderEau();
    const n = nature ?? { lacs: [], rivieres: [], ruines: [], cerfs: [], champignons: [], lucioles: [] };
    etat = {
      E,
      yTerrain,
      lacs: (n.lacs ?? []).slice(0, PLAFONDS_NATURE.lacs),
      rivieres: (n.rivieres ?? []).slice(0, PLAFONDS_NATURE.rivieres),
      ruines: (n.ruines ?? []).slice(0, PLAFONDS_NATURE.ruines),
      cerfs: (n.cerfs ?? []).filter((c) => c.bois).slice(0, PLAFONDS_NATURE.cerfs),
      biches: (n.cerfs ?? []).filter((c) => !c.bois).slice(0, PLAFONDS_NATURE.cerfs),
      champignons: (n.champignons ?? []).slice(0, PLAFONDS_NATURE.champignons),
      lucioles: (n.lucioles ?? []).slice(0, PLAFONDS_NATURE.lucioles),
      canards: [],
    };

    // 1. Lacs intérieurs + ponton de bois, rochers de berge, roseaux, nénuphars, galets et canards
    let ng = 0;
    let nr = 0;
    let nn = 0;
    let nrs = 0;
    let npl = 0;
    let niveauxLacs = [];
    if (etat.lacs.length) {
      const { geo, niveaux } = construireGeometrieLacs(etat.lacs, E, yTerrain, etat.rivieres);
      niveauxLacs = niveaux;
      if (geo.attributes.position.count > 0) {
        meshLacs = new THREE.Mesh(geo, matLac);
        meshLacs.userData.detail = 'lacs';
        meshLacs.renderOrder = 2;
        groupe.add(meshLacs);
      } else geo.dispose();

      etat.lacs.forEach((lac, li) => {
        const yEau = niveaux[li];
        // Petit ponton de bois sur la berge calme (opposée à l'exutoire s'il y en a un)
        const aPonton = (lac.aExutoire ?? 0) + Math.PI * 0.72;
        if (npl < PLAFONDS_NATURE.pontonsLac) {
          const rlP = rayonLac(lac, aPonton) * 0.99;
          const px = lac.x + Math.cos(aPonton) * rlP;
          const pz = lac.z + Math.sin(aPonton) * rlP;
          const dirX = -Math.cos(aPonton);
          const dirZ = -Math.sin(aPonton);
          dummy.position.set(px * E, yEau + 0.02, pz * E);
          dummy.rotation.set(0, Math.atan2(dirX, dirZ), 0);
          dummy.scale.setScalar(1.1);
          dummy.updateMatrix();
          pontonsLac.setMatrixAt(npl++, dummy.matrix);
        }

        // 3 rochers moussus posés naturellement au ras de l'eau
        for (let k = 0; k < 3 && nrs < PLAFONDS_NATURE.rochersSource; k++) {
          const a = aPonton + 1.35 + k * 1.9;
          const rl = rayonLac(lac, a) * (1.03 + 0.06 * hacher(lac.x + k, lac.z, 112));
          const rx = lac.x + Math.cos(a) * rl;
          const rz = lac.z + Math.sin(a) * rl;
          dummy.position.set(rx * E, Math.max(yTerrain(rx, rz), yEau - 0.04), rz * E);
          dummy.rotation.set(0, hacher(rx, rz, 113) * 6.28, 0);
          dummy.scale.setScalar(0.85 + 0.55 * hacher(rx, rz, 114));
          dummy.updateMatrix();
          rochersSource.setMatrixAt(nrs++, dummy.matrix);
        }

        // Roseaux en bouquets organiques dans l'eau peu profonde (évite le ponton et la gorge d'exutoire)
        for (let k = 0; k < 28 && nr < PLAFONDS_NATURE.roseaux; k++) {
          const a = (k / 28) * Math.PI * 2 + lac.p1;
          const dPont = Math.abs(Math.atan2(Math.sin(a - aPonton), Math.cos(a - aPonton)));
          if (dPont < 0.34 || Math.sin(a * 2.5 + lac.p2) < -0.15) continue;
          const rl = rayonLac(lac, a) * (0.94 + 0.1 * hacher(lac.x + k, lac.z, 101));
          const rx = lac.x + Math.cos(a) * rl;
          const rz = lac.z + Math.sin(a) * rl;
          if (distanceRiviere(rx, rz, etat.rivieres) < 0.18) continue;
          const yr = yTerrain(rx, rz);
          dummy.position.set(rx * E, Math.min(yr + 0.04, yEau + 0.02), rz * E);
          dummy.rotation.set(0, hacher(rx, rz, 102) * 6.28, 0);
          dummy.scale.setScalar(0.85 + 0.48 * hacher(rx, rz, 103));
          dummy.updateMatrix();
          roseaux.setMatrixAt(nr++, dummy.matrix);
        }

        // Galets le long de la rive (hors gorge d'exutoire)
        for (let k = 0; k < 16 && ng < PLAFONDS_NATURE.galets; k++) {
          const a = (k / 16) * Math.PI * 2 + lac.p2;
          const rl = rayonLac(lac, a) * (1.0 + 0.1 * hacher(lac.x, lac.z + k, 104));
          const gx = lac.x + Math.cos(a) * rl;
          const gz = lac.z + Math.sin(a) * rl;
          if (distanceRiviere(gx, gz, etat.rivieres) < 0.18) continue;
          dummy.position.set(gx * E, yTerrain(gx, gz) - 0.015, gz * E);
          dummy.rotation.set(0, hacher(gx, gz, 105) * 6.28, 0);
          dummy.scale.setScalar(0.95 + 0.85 * hacher(gx, gz, 106));
          dummy.updateMatrix();
          galets.setMatrixAt(ng++, dummy.matrix);
        }

        // Nénuphars fleuris sur l'eau calme
        for (let k = 0; k < 12 && nn < PLAFONDS_NATURE.nenuphars; k++) {
          const a = (k / 12) * Math.PI * 2 + lac.p1 * 1.4;
          const f = 0.44 + 0.36 * hacher(lac.x + k, lac.z - k, 107);
          const rl = rayonLac(lac, a) * f;
          const nx = lac.x + Math.cos(a) * rl;
          const nz = lac.z + Math.sin(a) * rl;
          if (yEau - yTerrain(nx, nz) < 0.08) continue;
          dummy.position.set(nx * E, yEau + 0.006, nz * E);
          dummy.rotation.set(0, hacher(nx, nz, 108) * 6.28, 0);
          dummy.scale.setScalar(0.85 + 0.55 * hacher(nx, nz, 109));
          dummy.updateMatrix();
          nenuphars.setMatrixAt(nn, dummy.matrix);
          nenuphars.setColorAt(nn++, couleur.set(COULEURS_NENUPHARS[k % COULEURS_NENUPHARS.length]));
        }

        // Canards nageant paisiblement
        for (let k = 0; k < lac.nbCanards && etat.canards.length < PLAFONDS_NATURE.canards; k++) {
          etat.canards.push({
            lac,
            yEau,
            rayon: lac.r * (0.28 + 0.22 * hacher(lac.x + k, lac.z, 110)),
            vitesse: (k % 2 === 0 ? 1 : -1) * (0.22 + 0.1 * hacher(lac.x, lac.z + k, 111)),
            phase: lac.phase + k * 2.2,
            couleur: k % COULEURS_CANARDS.length,
          });
        }
      });
    }
    pontonsLac.count = npl;
    if (npl) pontonsLac.instanceMatrix.needsUpdate = true;

    // 2. Rivières encaissées, rochers moussus de source, galets et roseaux de berge
    if (etat.rivieres.length) {
      const geoR = construireGeometrieRivieres(etat.rivieres, E, yTerrain, niveauxLacs);
      if (geoR.attributes.position.count > 0) {
        meshRivieres = new THREE.Mesh(geoR, matRiv);
        meshRivieres.userData.detail = 'rivieres';
        meshRivieres.renderOrder = 2;
        groupe.add(meshRivieres);
      } else geoR.dispose();
    }
    for (const r of etat.rivieres) {
      // Cluster de rochers moussus qui abritent l'émergence de la source (zéro coupure rectangulaire)
      if (r.origine !== 'lac' && r.points.length >= 2) {
        const [sx, sz] = r.points[0];
        const [nx, nz] = r.points[1];
        const angAmont = Math.atan2(sz - nz, sx - nx);
        for (let k = 0; k < 5 && nrs < PLAFONDS_NATURE.rochersSource; k++) {
          const a = angAmont + (k - 2) * 0.62;
          const dist = (0.04 + 0.06 * (k % 2)) * (r.largeurs[0] / 0.04);
          const rx = sx + Math.cos(a) * dist;
          const rz = sz + Math.sin(a) * dist;
          dummy.position.set(rx * E, yTerrain(rx, rz) + 0.02, rz * E);
          dummy.rotation.set(0, hacher(rx, rz, 115 + k) * 6.28, 0);
          dummy.scale.setScalar(0.82 + 0.52 * hacher(rx, rz, 116 + k));
          dummy.updateMatrix();
          rochersSource.setMatrixAt(nrs++, dummy.matrix);
        }
      }
      for (let i = r.origine === 'lac' ? 2 : 1; i < r.points.length - 1; i++) {
        const a = r.points[i - 1];
        const b = r.points[i];
        let tx = b[0] - a[0];
        let tz = b[1] - a[1];
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl;
        tz /= tl;
        const side = (i % 2 === 0 ? 1 : -1);
        const w = (r.largeurs[i] ?? 0.06) * 1.45;
        const gx = b[0] - tz * side * w;
        const gz = b[1] + tx * side * w;
        if (dansLac(gx, gz, etat.lacs, 0.12)) continue;
        const gy = yTerrain(gx, gz);
        if (gy < 0.02) continue;
        if (i % 2 === 0 && ng < PLAFONDS_NATURE.galets) {
          dummy.position.set(gx * E, gy - 0.015, gz * E);
          dummy.rotation.set(0, hacher(gx, gz, 84) * 6.28, 0);
          dummy.scale.setScalar(0.85 + 0.75 * hacher(gx, gz, 85));
          dummy.updateMatrix();
          galets.setMatrixAt(ng++, dummy.matrix);
        }
        if (i % 5 === 2 && nr < PLAFONDS_NATURE.roseaux) {
          dummy.position.set(gx * E, gy - 0.02, gz * E);
          dummy.rotation.set(0, hacher(gx, gz, 86) * 6.28, 0);
          dummy.scale.setScalar(0.75 + 0.35 * hacher(gx, gz, 87));
          dummy.updateMatrix();
          roseaux.setMatrixAt(nr++, dummy.matrix);
        }
      }
    }
    rochersSource.count = nrs;
    if (nrs) rochersSource.instanceMatrix.needsUpdate = true;
    galets.count = ng;
    if (ng) galets.instanceMatrix.needsUpdate = true;
    roseaux.count = nr;
    if (nr) roseaux.instanceMatrix.needsUpdate = true;
    nenuphars.count = nn;
    if (nn) {
      nenuphars.instanceMatrix.needsUpdate = true;
      if (nenuphars.instanceColor) nenuphars.instanceColor.needsUpdate = true;
    }
    etat.canards.forEach((ca, i) => canards.setColorAt(i, couleur.set(COULEURS_CANARDS[ca.couleur])));
    canards.count = etat.canards.length;
    ridesCanards.count = etat.canards.length;
    if (etat.canards.length && canards.instanceColor) canards.instanceColor.needsUpdate = true;

    // 3. Ruines solitaires + lanternes aux couleurs du nœud
    etat.ruines.forEach((ru, i) => {
      const y = yTerrain(ru.x, ru.z);
      dummy.position.set(ru.x * E, y - 0.02, ru.z * E);
      dummy.rotation.set(0, ru.rot, 0);
      dummy.scale.setScalar(1.35);
      dummy.updateMatrix();
      ruines.setMatrixAt(i, dummy.matrix);
      lanternesRuines.setMatrixAt(i, dummy.matrix);
      const col = new THREE.Color(NOEUDS_VISUEL[ru.noeud]?.couleur ?? NOEUDS_VISUEL['noeud-c'].couleur);
      lanternesRuines.setColorAt(i, col.clone().multiplyScalar(1.55));
      haloRuines.mesh.setColorAt(i, col);
      const lx = ru.x * E + Math.cos(ru.rot) * 0.04 * 1.35;
      const lz = ru.z * E - Math.sin(ru.rot) * 0.04 * 1.35;
      dummy.position.set(lx, y - 0.02 + 0.515 * 1.35, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.75);
      dummy.updateMatrix();
      haloRuines.mesh.setMatrixAt(i, dummy.matrix);
    });
    ruines.count = etat.ruines.length;
    lanternesRuines.count = etat.ruines.length;
    haloRuines.mesh.count = etat.ruines.length;
    if (etat.ruines.length) {
      ruines.instanceMatrix.needsUpdate = true;
      lanternesRuines.instanceMatrix.needsUpdate = true;
      haloRuines.mesh.instanceMatrix.needsUpdate = true;
      if (lanternesRuines.instanceColor) lanternesRuines.instanceColor.needsUpdate = true;
      if (haloRuines.mesh.instanceColor) haloRuines.mesh.instanceColor.needsUpdate = true;
    }

    // 4. Cerfs & biches
    etat.cerfs.forEach((c, i) => cerfs.setColorAt(i, couleur.set(ROBES_CERFS[c.robe % ROBES_CERFS.length])));
    cerfs.count = etat.cerfs.length;
    if (cerfs.instanceColor) cerfs.instanceColor.needsUpdate = true;
    etat.biches.forEach((c, i) => biches.setColorAt(i, couleur.set(ROBES_CERFS[(c.robe + 1) % ROBES_CERFS.length])));
    biches.count = etat.biches.length;
    if (biches.instanceColor) biches.instanceColor.needsUpdate = true;

    // 5. Champignons
    etat.champignons.forEach((ch, i) => {
      const y = yTerrain(ch.x, ch.z);
      dummy.position.set(ch.x * E, y + 0.002, ch.z * E);
      dummy.rotation.set(0, ch.rot, 0);
      dummy.scale.setScalar(ch.echelle);
      dummy.updateMatrix();
      champignons.setMatrixAt(i, dummy.matrix);
      champignons.setColorAt(i, couleur.set(COULEURS_CHAMPIGNONS[ch.espece % COULEURS_CHAMPIGNONS.length]));
    });
    champignons.count = etat.champignons.length;
    if (etat.champignons.length) {
      champignons.instanceMatrix.needsUpdate = true;
      if (champignons.instanceColor) champignons.instanceColor.needsUpdate = true;
    }

    // 6. Lucioles (couleurs HDR dorées)
    etat.lucioles.forEach((l, i) => {
      couleur.set(COULEURS_LUCIOLES[l.teinte % COULEURS_LUCIOLES.length]).multiplyScalar(1.85);
      lucioles.setColorAt(i, couleur);
    });
    lucioles.count = etat.lucioles.length;
    halosLucioles.mesh.count = etat.lucioles.length;
    if (etat.lucioles.length && lucioles.instanceColor) lucioles.instanceColor.needsUpdate = true;

    animer(uTemps.value);
  }

  function animer(temps) {
    uTemps.value = temps;
    if (!etat) return;
    const { E, yTerrain } = etat;
    const kEch = E / 3.4;
    const tMonde = temps / kEch;

    // Canards nageant doucement en huit sur leur lac + rides derrière eux
    if (etat.canards.length) {
      etat.canards.forEach((ca, i) => {
        const a = temps * ca.vitesse + ca.phase;
        const rx = ca.rayon * E;
        const x = ca.lac.x * E + Math.cos(a) * rx;
        const z = ca.lac.z * E + Math.sin(a * 2) * rx * 0.55;
        const vx = -Math.sin(a) * ca.vitesse;
        const vz = 2 * Math.cos(a * 2) * 0.55 * ca.vitesse;
        const cap = Math.atan2(vx, vz);
        dummy.position.set(x, ca.yEau + 0.005 + Math.sin(temps * 3 + ca.phase) * 0.004, z);
        dummy.rotation.set(0, cap, Math.sin(temps * 2.5 + ca.phase) * 0.04, 'YXZ');
        dummy.scale.setScalar(1.1);
        dummy.updateMatrix();
        canards.setMatrixAt(i, dummy.matrix);

        const onde = ((temps * 0.7 + ca.phase) % 1 + 1) % 1;
        dummy.position.set(x - Math.sin(cap) * 0.04, ca.yEau + 0.009, z - Math.cos(cap) * 0.04);
        dummy.rotation.set(0, cap, 0);
        dummy.scale.setScalar(0.8 + onde * 1.4);
        dummy.updateMatrix();
        ridesCanards.setMatrixAt(i, dummy.matrix);
      });
      canards.instanceMatrix.needsUpdate = true;
      ridesCanards.instanceMatrix.needsUpdate = true;
    }

    // Cerfs et biches en sous-bois
    let nOmb = 0;
    const majHarde = (liste, mesh, anim) => {
      liste.forEach((c, i) => {
        const s = etatCerf(c, tMonde, E);
        const y = yTerrain(s.lx, s.lz) + 0.002;
        dummy.position.set(s.x, y + s.bond, s.z);
        dummy.rotation.set(0, s.cap, 0);
        dummy.scale.setScalar(c.taille);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        anim.setXYZW(i, s.tete, s.marche, s.phase * kEch, s.tourne);
        if (nOmb < ombres.instanceMatrix.count) {
          dummy.position.set(s.x, y + 0.008, s.z);
          dummy.rotation.set(0, s.cap, 0);
          dummy.scale.set(0.14 * c.taille, 1, 0.22 * c.taille);
          dummy.updateMatrix();
          ombres.setMatrixAt(nOmb++, dummy.matrix);
        }
      });
      if (mesh.count) {
        mesh.instanceMatrix.needsUpdate = true;
        anim.needsUpdate = true;
      }
    };
    majHarde(etat.cerfs, cerfs, animCerf);
    majHarde(etat.biches, biches, animBiche);
    ombres.count = nOmb;
    ombres.instanceMatrix.needsUpdate = true;

    // Halos des lanternes de ruines
    if (etat.ruines.length) {
      const baseOp = 0.22 + 0.65 * nuit;
      etat.ruines.forEach((ru, i) => {
        const sc = 0.85 + 0.15 * Math.sin(temps * 3.1 + ru.phase);
        haloRuines.opacites.setX(i, baseOp * sc);
      });
      haloRuines.opacites.needsUpdate = true;
    }

    // Lucioles : apparaissent dès le crépuscule / aube (nuit >= 0,08) et scintillent la nuit
    const presenceLuc = smoothstep(0.08, 0.55, nuit);
    if (etat.lucioles.length) {
      etat.lucioles.forEach((l, i) => {
        const t = temps * 0.55 + l.phase;
        const lx = l.x + Math.sin(t * 0.9) * l.r;
        const lz = l.z + Math.cos(t * 0.72 + i) * l.r;
        const y = yTerrain(lx, lz) + l.hVol + Math.sin(t * 1.9 + i) * 0.11;
        const cligne = Math.pow(0.5 + 0.5 * Math.sin(temps * 2.4 + l.phase * 1.7), 2.2);
        const vis = presenceLuc * (0.28 + 0.72 * cligne);
        dummy.position.set(lx * E, y, lz * E);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(vis > 0.03 ? 0.65 + 0.65 * vis : 0.0001);
        dummy.updateMatrix();
        lucioles.setMatrixAt(i, dummy.matrix);
        dummy.scale.setScalar(vis > 0.03 ? 0.36 + 0.34 * vis : 0.0001);
        dummy.updateMatrix();
        halosLucioles.mesh.setMatrixAt(i, dummy.matrix);
        halosLucioles.opacites.setX(i, vis * 0.72);
      });
      lucioles.instanceMatrix.needsUpdate = true;
      halosLucioles.mesh.instanceMatrix.needsUpdate = true;
      halosLucioles.opacites.needsUpdate = true;
    }
  }

  function reglerNuit(v) {
    nuit = clamp(Number(v) || 0, 0, 1);
    uNuit.value = nuit;
    matLanterne.color.setScalar(0.75 + 1.35 * nuit);
  }

  reglerNuit(0.2);

  return {
    groupe,
    poser,
    animer,
    reglerNuit,
    stats: () => ({
      lacs: etat?.lacs.length ?? 0,
      rivieres: etat?.rivieres.length ?? 0,
      ruines: etat?.ruines.length ?? 0,
      cerfs: (etat?.cerfs.length ?? 0) + (etat?.biches.length ?? 0),
      champignons: etat?.champignons.length ?? 0,
      lucioles: etat?.lucioles.length ?? 0,
      canards: etat?.canards.length ?? 0,
    }),
  };
}
