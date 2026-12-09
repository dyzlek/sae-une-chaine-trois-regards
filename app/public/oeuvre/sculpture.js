// O2 · Sculpture du terrain par les messages (bible §6.2), sur l'état de terrain.js.
// Module sans rendu ni Three.js de plus que terrain.js : il tourne dans le navigateur et dans Node (tests, T6).
//
// Archipel multi-centres dynamique + volcan à cratère inversé (100 % issu des messages) :
// - Les premiers messages sur la spirale d'angle d'or ouvrent dynamiquement jusqu'à 5 centres d'îles
//   bien espacés (une île principale + des îlots secondaires), séparés par de vrais bras de mer.
// - Un bruit basse fréquence (domain warping fBM) tord les contours pour éviter tout disque rond parfait.
// - Le premier message `colere` désigne l'île volcanique ; au-dessus du seuil `H_cratere`, la courbe
//   s'inverse (`H_cratere - (alt - H_cratere) * 1,5`) pour creuser un vrai cratère à arête vive.

import { mulberry32, graineMessage, smoothstep, clamp } from './alea.js';
import { COTE, PAS, coord, indice, fbm } from './terrain.js';

const ANGLE_OR = (137.5078 * Math.PI) / 180;
const H_MIN = -1.5;
const H_MAX = 3.6;
const MAX_ILES = 8;
const DIST_MIN_ILES = 7.6;

/** Bruit basse fréquence (domain warping) qui tord organiquement les contours des îles et des bras de mer. */
function deformer(x, z) {
  return {
    wx: x + 1.75 * fbm(0.15 * x + 3.1, 0.15 * z - 1.7) + 0.45 * fbm(0.36 * x - 1.2, 0.36 * z + 2.5),
    wz: z + 1.75 * fbm(0.15 * x - 2.4, 0.15 * z + 4.3) + 0.45 * fbm(0.36 * x + 4.1, 0.36 * z - 2.8),
  };
}

/**
 * Point d'impact du message de rang n (spirale d'angle d'or, bible §6.2).
 * `tirer` est le PRNG du message : consomme toujours exactement 2 tirages (① et ②, bible §6.1).
 * Les premiers messages s'écartent suffisamment pour faire émerger un vrai archipel (une île principale + îlots).
 */
export function pointImpact(n, tirer) {
  const t1 = tirer(); // ① décalage d'angle
  const t2 = tirer(); // ② rayon : toujours tiré, même si n < 30 (bible §6.1)
  const theta = n * ANGLE_OR + ((t1 - 0.5) * 28 * Math.PI) / 180;
  let r;
  if (n === 0) r = 1.0; // île principale au cœur de l'archipel
  else if (n < 10) r = Math.min(13.6, 8.8 + 0.55 * n); // anneau large de 7 îles secondaires bien espacées
  else if (n < 30) r = Math.min(13.8, 3.2 + 2.0 * Math.sqrt(n));
  else r = (0.12 + 0.88 * t2) * 14.0;
  return { cx: r * Math.cos(theta), cz: r * Math.sin(theta) };
}

/** Indice du sommet le plus proche de (x, z). */
function sommetProche(x, z) {
  const ix = clamp(Math.round((x - coord(0)) / PAS), 0, COTE - 1);
  const iz = clamp(Math.round((z - coord(0)) / PAS), 0, COTE - 1);
  return indice(ix, iz);
}

/** Masque côtier permanent : 1 jusqu'à 13,5 du centre, 0 au-delà de 17,5 (bible §6.2, étape 3). */
export function masqueCotier(x, z) {
  return 1 - smoothstep(13.5, 17.5, Math.hypot(x, z));
}

/** Trouve l'indice du centre d'île le plus proche de (x, z). */
function centreProche(centres, x, z) {
  let idx = 0;
  let dMin = Infinity;
  for (let k = 0; k < centres.length; k++) {
    const d = Math.hypot(x - centres[k].x, z - centres[k].z);
    if (d < dMin) {
      dMin = d;
      idx = k;
    }
  }
  return idx;
}

/**
 * Masque de bras de mer entre les îles de l'archipel :
 * vaut 1 sur l'île cible, descend en douceur à 0 dans le chenal qui la sépare d'une autre île.
 */
function gardeBrasDeMer(centres, wx, wz, idxCible) {
  if (centres.length <= 1) return 1;
  const c = centres[idxCible];
  const dPropre = Math.hypot(wx - c.x, wz - c.z) / c.echelle;
  let dAutre = Infinity;
  for (let k = 0; k < centres.length; k++) {
    if (k === idxCible) continue;
    const d = Math.hypot(wx - centres[k].x, wz - centres[k].z) / centres[k].echelle;
    if (d < dAutre) dAutre = d;
  }
  return smoothstep(1.35, 3.6, dAutre - dPropre);
}

/** Enveloppe douce d'une île (évite les plateaux plats en galette : plage étroite, montée vers l'intérieur). */
function enveloppeCentre(centre, wx, wz) {
  const d = Math.hypot(wx - centre.x, wz - centre.z);
  const e = clamp(1 - d / (centre.rayon * 1.68), 0, 1);
  return Math.pow(e, 1.35);
}

/**
 * Sculpte le volcan avec inversion brutale du sommet au-dessus de H_cratere :
 * si alt > H_cratere → alt = H_cratere - (alt - H_cratere) * 1,5 (creuse un vrai cratère à arête vive).
 */
function sculpterVolcan(etat, vx, vz, densite, idxIle) {
  const R = 4.3;
  const H_CRATERE = 2.32;
  const SOMMET_MAX = 3.45;
  const ix0 = Math.max(0, Math.floor((vx - R - coord(0)) / PAS));
  const ix1 = Math.min(COTE - 1, Math.ceil((vx + R - coord(0)) / PAS));
  const iz0 = Math.max(0, Math.floor((vz - R - coord(0)) / PAS));
  const iz1 = Math.min(COTE - 1, Math.ceil((vz + R - coord(0)) / PAS));
  const eruptionsAvant = etat.foyerVolcan?.eruptions ?? 0;
  // Forte poussée dès la 1re éruption (vrai volcan tout de suite), puis évolution très progressive
  const poussee = (1.15 + 0.45 * densite) / (1 + 0.28 * eruptionsAvant);

  for (let iz = iz0; iz <= iz1; iz++) {
    const z = coord(iz);
    for (let ix = ix0; ix <= ix1; ix++) {
      const x = coord(ix);
      const d = Math.hypot(x - vx, z - vz);
      if (d > R) continue;
      const i = indice(ix, iz);
      const { wx, wz } = deformer(x, z);
      const mask = masqueCotier(x, z) * gardeBrasDeMer(etat.centresIles, wx, wz, idxIle);
      if (mask <= 0.001) continue;
      const f = 1 / (1 + 0.14 * Math.max(0, etat.touches[i] - 3));

      // Cône volcanique équilibré et organique (bruit radial léger pour ne pas être un cône géométrique lisse)
      const nervure = 0.92 + 0.12 * fbm(0.65 * x, 0.65 * z);
      let alt = SOMMET_MAX * Math.exp(-(d * d) / (2 * 1.95 * 1.95)) * nervure;

      // Inversion du sommet au-dessus de H_cratere : creuse un cratère net à arête vive !
      const dansCratere = alt > H_CRATERE;
      if (dansCratere) {
        alt = H_CRATERE - (alt - H_CRATERE) * 1.5;
      }

      const cible = alt * mask;
      const h = etat.h[i];
      if (dansCratere) {
        const pas = (cible - h) * Math.min(0.75, 0.52 * poussee * f);
        etat.h[i] = clamp(h + pas, H_MIN, H_MAX);
      } else if (cible > h) {
        const pas = (cible - h) * Math.min(0.72, 0.48 * poussee * f);
        etat.h[i] = clamp(h + pas, H_MIN, H_MAX);
      }

      // Basalte anthracite (#2c2c34) sur les flancs raides, magma (#ff4500) uniquement dans le cratère interne
      const flancBasalte = smoothstep(3.9, 1.5, d) * 0.72 * mask;
      const coeurCratere = dansCratere ? clamp(0.84 + 0.16 * (1 - d / 1.15), 0, 1) : 0;
      etat.volc[i] = clamp(Math.max(etat.volc[i], flancBasalte, coeurCratere), 0, 1);

      if (d < 3.0) etat.touches[i]++;
    }
  }

  // Mémorise la géométrie exacte du cratère pour le disque de lave et la fumée low-poly de scene.js
  const hCentre = etat.h[sommetProche(vx, vz)];
  etat.foyerVolcan = {
    x: vx,
    z: vz,
    idxIle,
    hBord: H_CRATERE * masqueCotier(vx, vz),
    hFond: hCentre,
    rayonCratere: 1.05,
    eruptions: (etat.foyerVolcan?.eruptions ?? 0) + 1,
  };
}

const CHAMPS = {
  joie: { warm: 0.44, volc: -0.1 },
  calme: { warm: 0.18, volc: -0.08 },
  tristesse: { warm: -0.44, volc: -0.08 },
};

/**
 * Applique le message de rang `n` à `etat` (modifié sur place). Renvoie ce qu'il a fait, pour le journal et O3/O4 :
 * { cx, cz, R, emotion, masque } ou null si le message n'a pas de valeurs.
 */
export function appliquerMessage(etat, message, n) {
  const v = message?.values;
  if (!v) return null;
  const tirer = mulberry32(graineMessage(message.id));
  const { cx, cz } = pointImpact(n, tirer);
  const densite = clamp(Number(v.densite) || 0, 0, 1);
  if (!etat.centresIles) etat.centresIles = [];

  // Enregistre dynamiquement jusqu'à 8 centres d'îles bien espacés à partir des premiers messages
  if (!v.masquer && etat.centresIles.length < MAX_ILES) {
    const loinDeTous = etat.centresIles.every((c) => Math.hypot(cx - c.x, cz - c.z) >= DIST_MIN_ILES);
    if (loinDeTous) {
      const estPrincipale = etat.centresIles.length === 0;
      etat.centresIles.push({
        x: cx,
        z: cz,
        rayon: estPrincipale ? 3.1 : 2.15 + 0.65 * densite,
        echelle: estPrincipale ? 1.06 : 0.88 + 0.14 * densite,
        maxH: estPrincipale ? 2.65 : 1.7 + 0.9 * densite,
      });
    }
  }

  if (v.emotion === 'colere') {
    const R = 4.3;
    if (v.masquer) return { cx, cz, R, emotion: v.emotion, masque: true };
    if (!etat.foyerVolcan) {
      const idxIle = etat.centresIles.length ? centreProche(etat.centresIles, cx, cz) : 0;
      const cible = etat.centresIles[idxIle] ?? { x: cx, z: cz };
      if (!etat.centresIles.length) {
        etat.centresIles.push({ x: cx, z: cz, rayon: 3.8, echelle: 1.0, maxH: 2.5 });
      }
      etat.foyerVolcan = { x: cible.x, z: cible.z, idxIle, eruptions: 0 };
    }
    const { x: vx, z: vz, idxIle } = etat.foyerVolcan;
    sculpterVolcan(etat, vx, vz, densite, idxIle);
    return { cx: vx, cz: vz, R, emotion: v.emotion, masque: false };
  }

  // Courbe logarithmique : les premiers messages bâtissent de vraies îles tout de suite,
  // puis chaque nouveau message fait évoluer le relief de plus en plus doucement.
  const elan = (1 + 1.85 * Math.exp(-n / 10)) / (1 + 0.015 * Math.max(0, n - 16));
  const R = 2.25 + 2.05 * densite + 0.95 * Math.exp(-n / 9);
  if (v.masquer) return { cx, cz, R, emotion: v.emotion, masque: true };

  const champs = CHAMPS[v.emotion];
  if (!champs) return { cx, cz, R, emotion: v.emotion, masque: false };

  const idxIle = etat.centresIles.length ? centreProche(etat.centresIles, cx, cz) : 0;
  const centre = etat.centresIles[idxIle] ?? { x: cx, z: cz, rayon: 3.5, echelle: 1, maxH: 2.2 };

  const hCentre = etat.h[sommetProche(cx, cz)];
  const sigma2 = 2 * (R / 1.9) ** 2;
  const hautFond = v.emotion === 'tristesse' && hCentre < -0.1;
  const { wx: wcx, wz: wcz } = deformer(cx, cz);

  const marge = R + 2.2;
  const ix0 = Math.max(0, Math.floor((cx - marge - coord(0)) / PAS));
  const ix1 = Math.min(COTE - 1, Math.ceil((cx + marge - coord(0)) / PAS));
  const iz0 = Math.max(0, Math.floor((cz - marge - coord(0)) / PAS));
  const iz1 = Math.min(COTE - 1, Math.ceil((cz + marge - coord(0)) / PAS));

  for (let iz = iz0; iz <= iz1; iz++) {
    const z = coord(iz);
    for (let ix = ix0; ix <= ix1; ix++) {
      const x = coord(ix);
      const { wx, wz } = deformer(x, z);
      const d = Math.hypot(wx - wcx, wz - wcz);
      if (d > R) continue;
      const i = indice(ix, iz);
      const w = Math.exp(-(d * d) / sigma2);
      const h = etat.h[i];
      const f = 1 / (1 + 0.42 * Math.max(0, etat.touches[i] - 2));
      const mask = masqueCotier(x, z) * gardeBrasDeMer(etat.centresIles, wx, wz, idxIle);
      if (mask <= 0.001) continue;

      const env = enveloppeCentre(centre, wx, wz);
      const crete = 0.55 + 0.45 * fbm(0.28 * x, 0.28 * z);
      const plafond = v.emotion === 'calme'
        ? 0.55 + 1.05 * env
        : 0.65 + centre.maxH * (0.32 + 0.68 * env) * (0.7 + 0.45 * crete);

      let brut;
      if (v.emotion === 'joie') {
        brut = (0.95 + 0.72 * densite) * (0.78 + 0.22 * fbm(0.28 * x, 0.28 * z)) * elan;
      } else if (v.emotion === 'calme') {
        brut = (0.75 + 0.48 * densite) * (0.86 + 0.14 * fbm(0.22 * x, 0.22 * z)) * elan;
      } else {
        brut = hautFond ? 0.25 + 0.25 * densite : -(0.32 + 0.38 * densite) * Math.min(1.15, elan);
      }

      const base = brut * w * mask * f;
      let nouveau = brut > 0
        ? h + base * (1 - clamp(h / plafond, 0, 0.96))
        : h + base * (1 - clamp(-h / 1.5, 0, 0.95));

      if (hautFond) nouveau = h >= -0.08 ? h : Math.min(nouveau, -0.08);
      etat.h[i] = clamp(nouveau, H_MIN, H_MAX);
      etat.warm[i] = clamp(etat.warm[i] + champs.warm * w, 0, 1);
      if (etat.volc[i] < 0.5) {
        etat.volc[i] = clamp(etat.volc[i] + champs.volc * w, 0, 1);
      }
      if (w >= 0.1) etat.touches[i]++;
    }
  }
  return { cx, cz, R, emotion: v.emotion, masque: false };
}

/** Rejoue des messages déjà dans l'ordre de la chaîne (bloc, puis position) sur `etat`. Renvoie les impacts. */
export function sculpter(etat, messages) {
  return messages.map((m, n) => appliquerMessage(etat, m, n));
}

/** Trie des messages dans l'ordre de la chaîne : index du bloc, puis position ; jamais timestamp (spec §5.3). */
export function ordreDeChaine(messages) {
  return messages
    .filter((m) => Number.isInteger(m.block_index))
    .sort((a, b) => a.block_index - b.block_index || a.position - b.position);
}
