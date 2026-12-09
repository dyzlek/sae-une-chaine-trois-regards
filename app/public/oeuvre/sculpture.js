// O2 · Sculpture du terrain par les messages (bible §6.2), sur l'état de terrain.js.
// Module sans rendu ni Three.js de plus que terrain.js : il tourne dans le navigateur et dans Node (tests, T6).
//
// Un message = un point d'impact sur une spirale d'angle d'or, un noyau gaussien autour, une forme selon `emotion`.
// Garde-fous (tenue de 0 à 300 messages) : masque côtier, amortissement par passages, compression vers les bornes,
// plafond absolu. Un message masqué ne touche ni h, ni warm, ni volc (bible §6.3) mais garde son rang n.

import { mulberry32, graineMessage, smoothstep, clamp } from './alea.js';
import { COTE, PAS, coord, indice, fbm } from './terrain.js';

const ANGLE_OR = (137.5078 * Math.PI) / 180;
const H_MIN = -1.5;
const H_MAX = 3.6;

/** Point d'impact du message de rang n (bible §6.2, étape 1). `tirer` est le PRNG du message (tirages ① et ②). */
export function pointImpact(n, tirer) {
  const t1 = tirer(); // ① décalage d'angle
  const t2 = tirer(); // ② rayon : toujours tiré, même si n < 30 (bible §6.1)
  const theta = n * ANGLE_OR + ((t1 - 0.5) * 30 * Math.PI) / 180;
  const r = n < 30 ? Math.min(13, 1.8 * Math.sqrt(n + 1)) : (0.25 + 0.75 * t2) * 13;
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

/**
 * Δh brut d'un sommet selon l'émotion, avant w × mask × f et compression (bible §6.2, tableau des formules).
 * Renvoie null pour une émotion inconnue (le message garde son rang mais ne sculpte rien).
 */
function deltaBrut(emotion, densite, d, x, z, hCentre) {
  switch (emotion) {
    case 'joie':
      return (1.0 + 0.8 * densite) * (0.75 + 0.25 * fbm(x, z));
    case 'calme':
      return 0.7 + 0.5 * densite;
    case 'tristesse':
      // En pleine mer : haut-fond ; sur un rivage ou une terre : baie creusée. Décidé par h_c, pas par sommet.
      return hCentre < -0.1 ? 0.25 + 0.25 * densite : -(0.35 + 0.45 * densite);
    case 'colere':
      return 1.6 + 1.6 * densite - (d < 1.2 ? 0.6 : 0); // cratère retranché avant pondération
    default:
      return null;
  }
}

const CHAMPS = {
  joie: { warm: 0.45, volc: -0.3 },
  calme: { warm: 0.15, volc: -0.2 },
  tristesse: { warm: -0.5, volc: -0.2 },
  colere: { warm: 0, volc: 0.85 },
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
  const R = 2.2 + 2.6 * densite;
  if (v.masquer) return { cx, cz, R, emotion: v.emotion, masque: true };

  const champs = CHAMPS[v.emotion];
  if (!champs) return { cx, cz, R, emotion: v.emotion, masque: false };
  const hCentre = etat.h[sommetProche(cx, cz)];
  const sigma2 = 2 * (R / 2) ** 2;
  const hautFond = v.emotion === 'tristesse' && hCentre < -0.1;

  // Seuls les sommets du carré qui contient le disque de rayon R sont parcourus.
  const ix0 = Math.max(0, Math.floor((cx - R - coord(0)) / PAS));
  const ix1 = Math.min(COTE - 1, Math.ceil((cx + R - coord(0)) / PAS));
  const iz0 = Math.max(0, Math.floor((cz - R - coord(0)) / PAS));
  const iz1 = Math.min(COTE - 1, Math.ceil((cz + R - coord(0)) / PAS));
  for (let iz = iz0; iz <= iz1; iz++) {
    const z = coord(iz);
    for (let ix = ix0; ix <= ix1; ix++) {
      const x = coord(ix);
      const d = Math.hypot(x - cx, z - cz);
      if (d > R) continue;
      const i = indice(ix, iz);
      const w = Math.exp(-(d * d) / sigma2);
      const h = etat.h[i];
      const f = 1 / (1 + 0.3 * Math.max(0, etat.touches[i] - 3));
      const brut = deltaBrut(v.emotion, densite, d, x, z, hCentre);
      const base = brut * w * masqueCotier(x, z) * f;
      let nouveau = brut > 0
        ? h + base * (1 - clamp(h / 3.2, 0, 0.95))
        : h + base * (1 - clamp(-h / 1.5, 0, 0.95));
      // Le haut-fond reste sous l'eau (−0,08 au plus) et ne relève jamais un sommet déjà plus haut.
      if (hautFond) nouveau = h >= -0.08 ? h : Math.min(nouveau, -0.08);
      etat.h[i] = clamp(nouveau, H_MIN, H_MAX);
      etat.warm[i] = clamp(etat.warm[i] + champs.warm * w, 0, 1);
      etat.volc[i] = clamp(etat.volc[i] + champs.volc * w, 0, 1);
      if (w >= 0.1) etat.touches[i]++; // après le calcul (bible §6.2, étape 4)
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
