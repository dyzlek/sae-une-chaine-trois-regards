// O1 · Grille du terrain, bruit et état initial (bible §6.1, §6.4) ; règle de couleur d'un sommet (bible §6.2).
// Module sans rendu : il calcule des tableaux de nombres, la scène (scene.js) les dessine.
// Il tourne aussi dans Node (tests, empreinte de T6) : « three/addons/ » y est résolu par les exports du paquet three.
// La sculpture message par message (§6.2) viendra avec O2, sur l'état renvoyé par etatInitial().

import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { smoothstep } from './alea.js';

/** Bassin carré [-18 ; +18] × [-18 ; +18] (36 unités), maillage continu de 48 × 48 sommets (bible §6, §6.4). */
export const TAILLE = 36;
export const COTE = 48; // sommets par côté
export const PAS = TAILLE / (COTE - 1); // ≈ 0,766 unité entre deux sommets
export const NB_SOMMETS = COTE * COTE;
export const OFFSET_BRUIT = 2026.1125; // bible §6.1

/** Coordonnée (x ou z) du sommet d'indice i sur un côté (0 à 47). */
export function coord(i) {
  return -TAILLE / 2 + i * PAS;
}

/** Indice dans les tableaux de l'état : ligne iz, colonne ix (même ordre que PlaneGeometry tournée vers le haut). */
export function indice(ix, iz) {
  return iz * COTE + ix;
}

const bruit = new ImprovedNoise(); // table de permutation fixe : même bruit partout, sans graine

/** n(x, z) = noise(x + OFFSET, z + OFFSET, 0,5), dans [−1 ; +1] (bible §6.1). */
export function n(x, z) {
  return bruit.noise(x + OFFSET_BRUIT, z + OFFSET_BRUIT, 0.5);
}

/** fBM à 3 octaves : 0,60 × n(x, z) + 0,30 × n(2x, 2z) + 0,10 × n(4x, 4z) (bible §6.1). */
export function fbm(x, z) {
  return 0.6 * n(x, z) + 0.3 * n(2 * x, 2 * z) + 0.1 * n(4 * x, 4 * z);
}

/** Altitude initiale (0 message) : plateau sous-marin vers −0,4 au centre, −0,9 au bord (bible §6.1). */
export function h0(x, z) {
  const dc = Math.hypot(x, z);
  return -0.4 - 0.5 * smoothstep(0, 16, dc) + 0.2 * fbm(0.12 * x, 0.12 * z);
}

/**
 * État du terrain avant tout message (bible §6.1) : un tableau par champ, indicé par indice(ix, iz).
 * h : altitude · warm = 0,50 · volc = 0 · touches = 0 · river = false.
 */
export function etatInitial() {
  const etat = {
    h: new Float64Array(NB_SOMMETS),
    warm: new Float64Array(NB_SOMMETS).fill(0.5),
    volc: new Float64Array(NB_SOMMETS),
    touches: new Uint16Array(NB_SOMMETS),
    river: new Uint8Array(NB_SOMMETS),
  };
  for (let iz = 0; iz < COTE; iz++) {
    for (let ix = 0; ix < COTE; ix++) etat.h[indice(ix, iz)] = h0(coord(ix), coord(iz));
  }
  return etat;
}

/** Couleurs des biomes et de l'océan (bible §3.1). */
export const COULEURS = {
  coursDeau: '#3B82A6',
  abysse: '#133C59',
  lagon: '#36B5BC',
  magma: '#FF7626',
  sableNoir: '#3E363A',
  sableDore: '#E4CA94',
  basalte: '#30242C',
  prairie: '#56A85C',
  mousse: '#607A70',
  falaise: '#7A808A',
  neige: '#ECF2F8',
};

/** Biome d'un sommet, dans l'ordre de priorité strict de la bible §6.2. */
export function biome(h, warm, volc, river = false) {
  if (river && h > -0.1) return 'coursDeau';
  if (h < -0.5) return 'abysse';
  if (h < 0) return 'lagon';
  if (h >= 0.9 && volc >= 0.8) return 'magma';
  if (h < 0.35) return volc >= 0.45 ? 'sableNoir' : 'sableDore';
  if (h < 2.0) return volc >= 0.45 ? 'basalte' : warm >= 0.45 ? 'prairie' : 'mousse';
  if (h < 2.9) return volc >= 0.45 ? 'basalte' : 'falaise';
  return 'neige';
}

/** Part du bassin émergée (h ≥ 0), de 0 à 1 : le « % de terre » de l'en-tête (calculé ici, affiché par O2). */
export function partDeTerre(etat) {
  let terre = 0;
  for (let i = 0; i < NB_SOMMETS; i++) if (etat.h[i] >= 0) terre++;
  return terre / NB_SOMMETS;
}
