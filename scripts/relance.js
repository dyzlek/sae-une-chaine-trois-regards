// Règle de relance du lanceur, isolée pour être testée sans lancer de processus.
//
// - Un processus qui s'arrête est relancé après 1 s, puis 2, 4, 8, 16, 30 s au plus
//   s'il retombe aussitôt (évite une boucle qui sature la console et le disque).
// - S'il a tenu au moins 60 s, on repart de 1 s : c'était une panne isolée.
// - Code CODE_CONFIG_INVALIDE : pas de relance, il faut corriger le .env.

import { CODE_CONFIG_INVALIDE } from './codes-sortie.js';

export const DELAI_MIN = 1_000;
export const DELAI_MAX = 30_000;
export const DUREE_STABLE = 60_000;

// echecsRapides : nombre d'arrêts consécutifs survenus moins de DUREE_STABLE après le démarrage.
export function delaiRelance(echecsRapides) {
  return Math.min(DELAI_MIN * 2 ** Math.max(0, echecsRapides), DELAI_MAX);
}

// Décide ce qu'il faut faire quand un processus s'arrête.
// Renvoie { relancer, delai, echecsRapides } (le nouveau compteur).
export function apresArret({ code, dureeMs, echecsRapides, arretDemande }) {
  if (arretDemande) return { relancer: false, delai: 0, echecsRapides };
  if (code === CODE_CONFIG_INVALIDE) return { relancer: false, delai: 0, echecsRapides };
  const compteur = dureeMs >= DUREE_STABLE ? 0 : echecsRapides + 1;
  return { relancer: true, delai: delaiRelance(compteur - 1), echecsRapides: compteur };
}
