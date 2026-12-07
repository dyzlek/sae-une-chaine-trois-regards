// A2a · IA simulée (IA_MODE=simulee, dossier §5) : répond comme l'IA réelle (même format, charte §3),
// sans aucun appel réseau, donc sans quota. Sert au développement, à la chaîne d'essai et à la
// démonstration de la solidification (prévision → observation) avant l'appel réel (A2b, S2).
//
// Les valeurs sont « plausibles », pas justes : quelques mots repérés choisissent l'émotion, le reste
// vient de l'empreinte SHA-256 du texte. Même texte = mêmes valeurs (déterministe, utile aux tests).
// Elles sont VOLONTAIREMENT différentes des valeurs locales (charte §2) : sinon la solidification
// ne changerait rien à l'écran et on ne verrait pas l'arrivée des valeurs.

import { createHash } from 'node:crypto';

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
 * @returns {Promise<{ texte: string, modele: string }>}
 */
export async function appelerIASimulee(lot) {
  const resultats = lot.map(({ n, texte }) => ({ n, ...valeursSimulees(texte) }));
  return { texte: JSON.stringify({ resultats }), modele: MODELE_SIMULE };
}
