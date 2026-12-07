// N8 · Filtre avant signature (charte §4.1). Fonctions pures, sans IA ni réseau : appliquées par l'API
// interne du nœud aux messages écrits dans NOTRE application, avant que le nœud ne les signe.
// Un message refusé n'est jamais signé, n'a pas d'id et n'est pas conservé.
//
// Les mêmes fonctions serviront au masquage à l'affichage (P3, charte §4.2) pour les messages des
// autres nœuds, qu'on ne peut pas refuser (spec §8.1).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RACINE_DEPOT } from './chaines-test.js';

// Textes montrés au visiteur (charte §4.1, mot pour mot).
export const TEXTES = Object.freeze({
  PERSONAL_DATA: 'Pas d\'adresse, de numéro ni de lien : votre message serait public pour toujours.',
  FORBIDDEN_WORD: 'Ce message ne respecte pas la charte. Reformulez-le.',
  RATE_LIMIT: 'Doucement : attendez quelques secondes.',
  CONFIRMATION_REQUIRED: 'Si ça ne va pas, vous pouvez appeler le 3114 (gratuit, 24h/24). En urgence : 15 ou 112. '
    + 'Votre message sera public, définitif et lu par une IA extérieure. Voulez-vous vraiment l\'envoyer ?',
  MESSAGE_LIMITS: 'Votre message doit faire de 1 à 280 caractères.',
  CLOCK_SKEW: 'L\'horloge du nœud est désynchronisée : l\'écriture est temporairement en pause.',
  CLOCK_BACKWARD: 'Synchronisation d\'horloge en cours : réessayez dans quelques secondes.',
});

// ---------- Normalisation (même règle que les valeurs locales, charte §2) ----------

/** Sans accents, en minuscules, sans sélecteur de variation emoji. */
export function normaliser(texte) {
  return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/️/g, '').toLowerCase();
}

/** Mots entiers (lettres et chiffres). L'apostrophe coupe : « l'enfoiré » donne « l » et « enfoire ». */
export function mots(texte) {
  return normaliser(texte).match(/[\p{L}\p{N}]+/gu) ?? [];
}

// ---------- Données personnelles ----------

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+/u;
// Téléphone : 10 chiffres français (06 12 34 56 78, 06.12.34.56.78), +33 6…, 0033 6…, ou 9 chiffres et plus d'affilée.
const TELEPHONE = /(?:\+|00)\d{2}[\s.-]?\d(?:[\s.-]?\d{2}){4}|\b0\d(?:[\s.-]?\d{2}){4}\b|\d{9,}/;
const LIEN = /\bhttps?:\/\/|\bwww\.|\b[\p{L}\p{N}-]+\.(?:fr|com|net|org|io|eu|be|ch|info|xyz|me|ly|gg|tv|co|app|dev)\b/iu;

/** @returns {'email'|'telephone'|'lien'|null} */
export function donneePersonnelle(texte) {
  if (EMAIL.test(texte)) return 'email';
  if (TELEPHONE.test(texte)) return 'telephone';
  if (LIEN.test(texte)) return 'lien';
  return null;
}

// ---------- Listes de mots ----------

/**
 * Une liste : un mot ou une expression par ligne, `#` pour un commentaire. Chaque entrée est
 * normalisée en suite de mots, comparée en mots entiers et contigus.
 */
export function lireListe(texte) {
  return texte
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*/, '').trim())
    .filter(Boolean)
    .map(mots)
    .filter((m) => m.length > 0);
}

/** Première entrée de la liste trouvée dans le texte (mots entiers, contigus), sinon null. */
export function trouverDansListe(texte, liste) {
  const m = mots(texte);
  for (const entree of liste) {
    for (let i = 0; i + entree.length <= m.length; i++) {
      if (entree.every((mot, j) => m[i + j] === mot)) return entree.join(' ');
    }
  }
  return null;
}

/**
 * Charge une liste de config/ : le vrai fichier (ignoré par Git, partagé hors du dépôt) s'il existe,
 * sinon l'exemple versionné (dossier §11).
 * @returns {{ liste: string[][], fichier: string, exemple: boolean }}
 */
export function chargerListe(nom, dossier = join(RACINE_DEPOT, 'config')) {
  const vrai = join(dossier, `${nom}.txt`);
  const exemple = join(dossier, `${nom}.example.txt`);
  const choisi = existsSync(vrai) ? vrai : exemple;
  return { liste: lireListe(readFileSync(choisi, 'utf8')), fichier: choisi, exemple: choisi === exemple };
}

// ---------- Débit par visiteur ----------

export const DEBIT_VISITEUR = Object.freeze({ max: 5, fenetreMs: 10_000 }); // charte §4.1, spec §8.2

/**
 * Fenêtre glissante par visiteur, sur l'horloge injectable du nœud.
 * `essayer(visiteur)` compte la tentative et renvoie 0 si elle passe, sinon le nombre de secondes à attendre.
 */
export function creerLimiteur({ horloge, max = DEBIT_VISITEUR.max, fenetreMs = DEBIT_VISITEUR.fenetreMs }) {
  const envois = new Map();
  return {
    essayer(visiteur) {
      const maintenant = horloge.maintenant();
      const recents = (envois.get(visiteur) ?? []).filter((t) => t > maintenant - fenetreMs);
      if (recents.length >= max) {
        envois.set(visiteur, recents);
        return Math.max(1, Math.ceil((recents[0] + fenetreMs - maintenant) / 1000));
      }
      recents.push(maintenant);
      envois.set(visiteur, recents);
      // Ménage : on ne garde pas les visiteurs partis (la carte ne grossit pas sans fin).
      if (envois.size > 1000) for (const [v, t] of envois) if (t.at(-1) <= maintenant - fenetreMs) envois.delete(v);
      return 0;
    },
  };
}

// ---------- Le filtre complet ----------

/**
 * Filtre de contenu (sans le débit, qui dépend du visiteur).
 * @param {string} content
 * @param {{ interdits: string[][], detresse: string[][], confirme?: boolean }} o
 * @returns {null | { statut: number, error: string, detail: string, message: string }}
 */
export function filtrerContenu(content, { interdits, detresse, confirme = false }) {
  const donnee = donneePersonnelle(content);
  if (donnee) return refus(422, 'PERSONAL_DATA', `donnée personnelle (${donnee})`);
  const mot = trouverDansListe(content, interdits);
  // Le mot trouvé n'est pas renvoyé : il finirait dans les journaux et l'onglet réseau.
  if (mot) return refus(422, 'FORBIDDEN_WORD', 'mot de la liste des mots interdits');
  // Détresse : jamais refusé, mais une seconde confirmation est demandée (charte §4.1).
  if (!confirme && trouverDansListe(content, detresse)) return refus(409, 'CONFIRMATION_REQUIRED', 'renvoyer avec confirme: true');
  return null;
}

function refus(statut, error, detail) {
  return { statut, error, detail, message: TEXTES[error] };
}
