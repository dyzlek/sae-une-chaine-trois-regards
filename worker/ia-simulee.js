// A2a · IA simulée (IA_MODE=simulee, dossier §5) : répond comme l'IA réelle (même format, charte §3),
// sans aucun appel réseau, donc sans quota. Sert au développement, à la chaîne d'essai et à la
// démonstration de la solidification (prévision → observation) avant l'appel réel (A2b, S2).
//
// Les valeurs sont « plausibles », pas justes : quelques mots repérés choisissent l'émotion, le reste
// vient de l'empreinte SHA-256 du texte. Même texte = mêmes valeurs (déterministe, utile aux tests).
// Elles sont VOLONTAIREMENT différentes des valeurs locales (charte §2) : sinon la solidification
// ne changerait rien à l'écran et on ne verrait pas l'arrivée des valeurs.

import { createHash } from 'node:crypto';
import { ErreurIA } from './erreur-ia.js';

export const MODELE_SIMULE = 'simulee';

const MOTS = {
  joie: ['heureux', 'heureuse', 'joie', 'genial', 'super', 'bravo', 'merci', 'aime', 'soleil', 'permis', '🎉', '😀', '❤'],
  tristesse: ['triste', 'fatigue', 'fatiguee', 'seul', 'seule', 'pleure', 'partiels', 'manque', 'perdu', '😢'],
  colere: ['colere', 'marre', 'menti', 'injuste', 'enerve', 'enervee', 'rage', 'deteste', '😡'],
};

const normaliser = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/️/g, '').toLowerCase();
const r2 = (x) => Math.round(Math.min(1, Math.max(0, x)) * 100) / 100;

/** Les valeurs simulées d'un texte (charte §2 : energie, chaleur, densite, emotion, masquer). */
export function valeursSimulees(texte) {
  const h = createHash('sha256').update(texte, 'utf8').digest();
  const o = (i) => h[i] / 255; // 0 à 1, tiré de l'empreinte
  const t = normaliser(texte);
  const mots = new Set(t.match(/[\p{L}\p{N}']+|\p{Extended_Pictographic}/gu) ?? []);
  const score = Object.fromEntries(Object.entries(MOTS).map(([e, liste]) => [e, liste.filter((m) => mots.has(m)).length]));
  const meilleure = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  const emotion = meilleure[1] > 0 ? meilleure[0] : 'calme';
  const cris = (texte.match(/!/g) ?? []).length + (texte === texte.toUpperCase() && /\p{L}/u.test(texte) ? 2 : 0);
  const base = { joie: [0.7, 0.85], calme: [0.2, 0.55], tristesse: [0.2, 0.2], colere: [0.7, 0.2] }[emotion];
  return {
    energie: r2(base[0] + 0.08 * cris + (o(0) - 0.5) * 0.3),
    chaleur: r2(base[1] + (o(1) - 0.5) * 0.3),
    densite: r2(0.1 + 0.8 * Math.min(1, [...texte].length / 200) + (o(2) - 0.5) * 0.2),
    emotion,
    masquer: false, // le masquage local (charte §4.2) reste fait par le serveur de l'application
  };
}

/**
 * Même contrat que l'appel réel (A2b) : un lot `[{ n, texte }]` → la réponse brute et le modèle qui a répondu.
 * @param {{ n: number, texte: string }[]} lot
 * @param {{ modele?: string }} [options] `modele` : celui que le worker demande (enregistré tel quel)
 * @returns {Promise<{ texte: string, modele: string }>}
 */
export async function appelerIASimulee(lot, { modele = MODELE_SIMULE } = {}) {
  const resultats = lot.map(({ n, texte }) => ({ n, ...valeursSimulees(texte) }));
  return { texte: JSON.stringify({ resultats }), modele };
}

/**
 * A3 · IA simulée qui imite une panne (`IA_PANNE`), pour voir le worker la traverser sans quota :
 *   - `delai`, `hors_format`, `lot_incomplet` : le PREMIER essai d'un lot échoue, le nouvel essai réussit ;
 *   - `429` : le premier appel du processus reçoit un 429 (Retry-After 10 s), les suivants passent ;
 *   - `refus` : tout lot est refusé ; `quota` : quota du jour épuisé à chaque appel.
 * @param {{ panne?: string }} [o]
 */
export function creerIASimulee({ panne = 'aucune' } = {}) {
  let premier429 = true;
  return async function appeler(lot, options = {}) {
    const premierEssai = (options.essai ?? 1) === 1;
    switch (panne) {
      case 'delai':
        if (premierEssai) throw new ErreurIA('TIMEOUT', 'simulé : pas de réponse dans le délai');
        break;
      case 'hors_format':
        if (premierEssai) return { texte: 'Bien sûr ! Voici mon analyse des messages : ils sont variés.', modele: options.modele ?? MODELE_SIMULE };
        break;
      case 'lot_incomplet':
        if (premierEssai && lot.length > 1) return appelerIASimulee(lot.slice(0, -1), options);
        break;
      case '429':
        if (premier429) {
          premier429 = false;
          throw new ErreurIA('HTTP_429', 'simulé : trop de requêtes', { retryAfter: 10 });
        }
        break;
      case 'refus':
        throw new ErreurIA('REFUSED', 'simulé : le modèle refuse de répondre');
      case 'quota':
        throw new ErreurIA('QUOTA', "simulé : 50 requêtes gratuites déjà faites aujourd'hui");
      default:
        break;
    }
    return appelerIASimulee(lot, options);
  };
}
