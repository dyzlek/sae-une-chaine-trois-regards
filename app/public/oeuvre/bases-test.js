// O1 · Trois bases de test pour l'œuvre : vide, 10 et 300 messages (backlog O1, bible §7 et §6.4).
//
// Ce sont des listes de messages de la même forme que /api/chaine (rang n, id, node, bloc, état, values,
// values_source), fabriquées par un tirage Mulberry32 à graine fixe : sans nœud, sans base SQLite, sans IA,
// identiques à chaque chargement, dans le navigateur (?base=10) comme dans Node (tests, empreinte de T6).
// La suite est stable par préfixe : les 10 premiers messages de la base 300 sont ceux de la base 10,
// seuls leur état et leur source de valeurs dépendent de la taille de la base.
// Les textes sont neutres (« Message de test n° … ») : on n'invente pas de vrais messages.

import { mulberry32 } from './alea.js';

export const BASES = { vide: 0, 10: 10, 300: 300 };
const GRAINE_BASES = 0x20261209;
const HEURE_DEPART = 1796889615000; // même horloge que le mode test (README, spec v1.1 §10.2)
const NOEUDS = ['noeud-a', 'noeud-b', 'noeud-c'];
// Répartition voulue d'une chaîne « équilibrée » (bible §6.2, vérification à 300 messages).
const EMOTIONS = [['joie', 0.35], ['calme', 0.25], ['tristesse', 0.25], ['colere', 0.15]];

function arrondi2(v) {
  return Math.round(v * 100) / 100;
}

function choisirEmotion(u) {
  let cumul = 0;
  for (const [e, p] of EMOTIONS) {
    cumul += p;
    if (u < cumul) return e;
  }
  return EMOTIONS.at(-1)[0];
}

// Valeurs plausibles pour l'émotion (charte §2) : la colère est plutôt énergique et froide, la joie chaude, etc.
function tirerValeurs(tirer, emotion) {
  const autour = (centre, ecart) => arrondi2(Math.min(1, Math.max(0, centre + (tirer() - 0.5) * 2 * ecart)));
  const profils = {
    joie: { energie: 0.65, chaleur: 0.8 },
    calme: { energie: 0.25, chaleur: 0.6 },
    tristesse: { energie: 0.2, chaleur: 0.2 },
    colere: { energie: 0.8, chaleur: 0.3 },
  };
  const p = profils[emotion];
  return { energie: autour(p.energie, 0.2), chaleur: autour(p.chaleur, 0.2), densite: autour(0.45, 0.4), emotion };
}

function idHex(tirer) {
  let s = '';
  for (let i = 0; i < 8; i++) s += (Math.floor(tirer() * 0x1_0000_0000) >>> 0).toString(16).padStart(8, '0');
  return s; // 64 caractères hexadécimaux, comme une empreinte SHA-256
}

/**
 * Base de test de `total` messages, dans l'ordre de la chaîne (rang n croissant).
 * - 1 à 4 messages par bloc ; le bloc 1 est le premier après le bloc zéro.
 * - Les 3 derniers blocs sont « dans un bloc », les autres « confirmés » (spec 5.3).
 * - Les 3 derniers messages sont encore en prévision (values_source = local) : le filaire de O4 a de quoi s'afficher.
 * - Environ 3 % de messages masqués, et toujours au moins un dans la base 10 (esquisse 2 de la bible §7).
 */
export function genererBase(total) {
  if (!Number.isSafeInteger(total) || total < 0) throw new Error(`taille de base invalide : ${total}`);
  const tirer = mulberry32(GRAINE_BASES);
  const messages = [];
  let bloc = 1;
  let restantsDansBloc = 0;
  let position = 0;
  for (let n = 0; n < total; n++) {
    // Toujours les mêmes tirages, dans le même ordre, pour que la suite reste stable par préfixe.
    const uBloc = tirer();
    const uNoeud = tirer();
    const uEmotion = tirer();
    const uMasque = tirer();
    const id = idHex(tirer);
    const values = tirerValeurs(tirer, choisirEmotion(uEmotion));
    if (restantsDansBloc === 0) {
      if (n > 0) bloc++;
      restantsDansBloc = 1 + Math.floor(uBloc * 4);
      position = 0;
    }
    restantsDansBloc--;
    values.masquer = uMasque < 0.03 || n === 6; // n = 6 : le message masqué de la base 10
    messages.push({
      n,
      id,
      node: NOEUDS[Math.floor(uNoeud * 3)],
      timestamp: HEURE_DEPART + n * 3_000,
      content: `Message de test n° ${n + 1}`,
      block_index: bloc,
      position: position++,
      values,
    });
  }
  const dernierBloc = messages.at(-1)?.block_index ?? 0;
  for (const m of messages) {
    m.state = m.block_index > dernierBloc - 3 ? 'dans_un_bloc' : 'confirme';
    m.values_source = m.n >= total - 3 ? 'local' : 'ia';
  }
  return messages;
}

/** Nom de base lu dans l'adresse (?base=vide, ?base=10, ?base=300) ; null pour la vraie chaîne. */
export function baseDemandee(recherche) {
  const nom = new URLSearchParams(recherche).get('base');
  return nom !== null && Object.hasOwn(BASES, nom) ? nom : null;
}
