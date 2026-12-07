// N3 · Validité des messages et des blocs (spec commune v1.1, section 3).
//
// Module pur, comme crypto.js : l'objet à vérifier arrive déjà lu (JSON.parse fait par la route),
// les clés et l'heure arriveront dans `ctx`. Chaque fonction renvoie `null` si l'objet est valide,
// sinon `{ statut, error, detail }` à la PREMIÈRE règle qui échoue. Seuls `statut` et `error`
// sont contractuels (spec 6.2) ; `detail` est un texte libre pour les journaux.
//
// Fonctions principales :
//   - validerMessage(m, ctx)            règles 3.1.1 à 3.1.5 et 3.1.7
//   - validerBloc(b, precedent, ctx)    règles 3.2.1 à 3.2.10
//   - validerChaine(blocs, ctx)         règle 3.3
// et les règles sans contexte qu'elles utilisent : formatMessage (3.1.1), limitesContenu (3.1.2),
// formatBloc (3.2.1).
//
// Codes HTTP (spec 6.2, 6.3) : MESSAGE_FORMAT et BLOCK_FORMAT → 400 ; BAD_LINK → 409 ; tous les
// autres → 422. 413, 503 et 429 passent avant la validité et relèvent des routes (N5).

import { ORDRE_NOEUDS, blocZero, hashBloc, idMessage, messagesHash, verifier } from './crypto.js';

// ---------- Outils ----------

const HEX64 = /^[0-9a-f]{64}$/; // empreintes et identifiants en minuscules (spec 2)
const BASE64_SIGNATURE = /^[A-Za-z0-9+/]{86}==$/; // exactement 88 caractères (spec 2, 3.1.1)

const CHAMPS_MESSAGE = ['version', 'id', 'node', 'timestamp', 'content', 'signature'];
const CHAMPS_BLOC = ['version', 'index', 'timestamp', 'previous_hash', 'producer', 'messages', 'messages_hash', 'hash', 'signature'];

const erreur = (statut, error, detail) => ({ statut, error, detail });

const estObjet = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);

// Un booléen n'est pas un entier ; `1.0` et `1e3` sont déjà des entiers après JSON.parse (spec 2).
const estEntier = (x) => typeof x === 'number' && Number.isInteger(x);

/** Premier écart entre les clés de l'objet et la liste attendue (champ absent, `null` ou en trop), sinon `null`. */
function ecartDeChamps(objet, attendus) {
  for (const champ of attendus) {
    if (!Object.hasOwn(objet, champ)) return `champ absent : ${champ}`;
    if (objet[champ] === null) return `champ null : ${champ}`;
  }
  for (const champ of Object.keys(objet)) {
    if (!attendus.includes(champ)) return `champ inconnu : ${champ}`;
  }
  return null;
}

// ---------- 3.1.1 · Format d'un message ----------

/**
 * Règle 3.1.1 : exactement les 6 champs de 2.1, avec les bons types, `version` = 1, `timestamp` entier,
 * `id` de 64 caractères hexadécimaux (minuscules) et `signature` de 88 caractères Base64.
 * Ne regarde pas encore le contenu de `content` (règle 3.1.2) ni si `node` est connu (règle 3.1.3).
 */
export function formatMessage(m) {
  const fmt = (detail) => erreur(400, 'MESSAGE_FORMAT', detail);
  if (!estObjet(m)) return fmt('le message doit être un objet JSON');
  const ecart = ecartDeChamps(m, CHAMPS_MESSAGE);
  if (ecart) return fmt(ecart);
  if (m.version !== 1) return fmt('version doit valoir 1');
  if (typeof m.id !== 'string' || !HEX64.test(m.id)) return fmt('id : 64 caractères hexadécimaux en minuscules');
  if (typeof m.node !== 'string') return fmt('node doit être un texte');
  if (!estEntier(m.timestamp)) return fmt('timestamp doit être un entier');
  if (typeof m.content !== 'string') return fmt('content doit être un texte');
  if (typeof m.signature !== 'string' || !BASE64_SIGNATURE.test(m.signature)) {
    return fmt('signature : 88 caractères Base64');
  }
  return null;
}

// ---------- 3.1.2 · Limites de `content` ----------

/** Caractères interdits partout (spec 2.1), y compris les demi-codets isolés. */
function estInterdit(cp) {
  return (
    cp <= 0x1f ||
    (cp >= 0x7f && cp <= 0x9f) ||
    cp === 0x2028 ||
    cp === 0x2029 ||
    cp === 0xfeff ||
    (cp >= 0xd800 && cp <= 0xdfff)
  );
}

/** Espaces interdites au début et à la fin (spec 2.1). Pas de `trim()` : sa liste dépend du langage. */
function estEspaceDeBord(cp) {
  return (
    cp === 0x20 ||
    cp === 0xa0 ||
    cp === 0x1680 ||
    (cp >= 0x2000 && cp <= 0x200a) ||
    cp === 0x202f ||
    cp === 0x205f ||
    cp === 0x3000
  );
}

/**
 * Règle 3.1.2 : 1 à 280 points de code Unicode, sans caractère interdit, sans espace au début ni à la fin.
 * La forme NFC n'est pas vérifiée (2.1, M1). U+200D est autorisé (emojis composés).
 * @param {string} content texte déjà contrôlé par `formatMessage`
 */
export function limitesContenu(content) {
  const lim = (detail) => erreur(422, 'MESSAGE_LIMITS', detail);
  // `for…of` et `[...]` parcourent par point de code : un emoji simple compte 1, pas 2 (cas 30).
  // Un demi-codet isolé ressort seul, avec son propre code entre U+D800 et U+DFFF.
  const points = [...content].map((c) => c.codePointAt(0));
  if (points.length === 0) return lim('content est vide');
  if (points.length > 280) return lim(`content fait ${points.length} points de code (280 au plus)`);
  const interdit = points.find(estInterdit);
  if (interdit !== undefined) return lim(`caractère interdit U+${hex(interdit)}`);
  if (estEspaceDeBord(points[0])) return lim(`espace au début (U+${hex(points[0])})`);
  if (estEspaceDeBord(points.at(-1))) return lim(`espace à la fin (U+${hex(points.at(-1))})`);
  return null;
}

const hex = (cp) => cp.toString(16).toUpperCase().padStart(4, '0');

// ---------- 3.2.1 · Format d'un bloc ----------

/**
 * Règle 3.2.1 : exactement les 9 champs de 2.2, avec les bons types, `version` = 1 et `messages`
 * une liste d'objets. Le contenu des messages se vérifie à la règle 3.2.8 (codes du message, en 422),
 * le nombre de messages (1 à 50) à la règle 3.2.7 (`BAD_MESSAGES`).
 */
export function formatBloc(b) {
  const fmt = (detail) => erreur(400, 'BLOCK_FORMAT', detail);
  if (!estObjet(b)) return fmt('le bloc doit être un objet JSON');
  const ecart = ecartDeChamps(b, CHAMPS_BLOC);
  if (ecart) return fmt(ecart);
  if (b.version !== 1) return fmt('version doit valoir 1');
  if (!estEntier(b.index)) return fmt('index doit être un entier');
  if (!estEntier(b.timestamp)) return fmt('timestamp doit être un entier');
  if (typeof b.previous_hash !== 'string' || !HEX64.test(b.previous_hash)) {
    return fmt('previous_hash : 64 caractères hexadécimaux en minuscules');
  }
  if (typeof b.producer !== 'string') return fmt('producer doit être un texte');
  if (!Array.isArray(b.messages) || !b.messages.every(estObjet)) return fmt('messages doit être une liste d\'objets');
  if (typeof b.messages_hash !== 'string' || !HEX64.test(b.messages_hash)) {
    return fmt('messages_hash : 64 caractères hexadécimaux en minuscules');
  }
  if (typeof b.hash !== 'string' || !HEX64.test(b.hash)) return fmt('hash : 64 caractères hexadécimaux en minuscules');
  if (typeof b.signature !== 'string' || !BASE64_SIGNATURE.test(b.signature)) {
    return fmt('signature : 88 caractères Base64');
  }
  return null;
}

// ---------- 3.1 · Un message ----------

/** Fenêtre d'un message à sa première réception (3.1.7) : « à moins de 60 s ». */
export const FENETRE_MESSAGE_MS = 60_000;

/**
 * Règles 3.1.1 à 3.1.5, puis 3.1.7 selon l'origine du message (3.1.6, « déjà connu », relève de la route).
 * @param {object} m le message, déjà lu par JSON.parse
 * @param {object} ctx
 * @param {Record<string, string>} ctx.cles clés publiques Base64 par nœud (celles de la chaîne : test ou réelles)
 * @param {number} [ctx.heure] heure du nœud en ms (obligatoire pour `post` et `pending`)
 * @param {'post' | 'pending' | 'bloc' | 'disque'} ctx.origine
 *   `post` : première réception par POST /messages ou création depuis l'application, fenêtre de 60 s ;
 *   `pending` : récupéré par GET /messages/pending, seulement la borne future (B1, cas 22) ;
 *   `bloc` ou `disque` : pas de fenêtre.
 */
export function validerMessage(m, ctx) {
  const e = formatMessage(m) ?? limitesContenu(m.content);
  if (e) return e;
  return reglesCalculMessage(m, ctx.cles) ?? fenetreMessage(m, ctx);
}

/** Règles 3.1.3 à 3.1.5 (le format et les limites sont déjà passés). */
function reglesCalculMessage(m, cles) {
  if (!Object.hasOwn(cles, m.node)) return erreur(422, 'UNKNOWN_NODE', `nœud inconnu : ${m.node}`);
  if (idMessage(m) !== m.id) return erreur(422, 'BAD_ID', 'id différent de l\'empreinte recalculée');
  if (!verifier(cles[m.node], m.id, m.signature)) return erreur(422, 'BAD_SIGNATURE', `signature invalide pour ${m.node}`);
  return null;
}

/** Règle 3.1.7. */
function fenetreMessage(m, { heure, origine }) {
  if (origine === 'bloc' || origine === 'disque') return null;
  if (origine !== 'post' && origine !== 'pending') throw new TypeError(`origine inconnue : ${origine}`);
  if (!estEntier(heure)) throw new TypeError('ctx.heure est obligatoire pour une origine post ou pending');
  const ecart = m.timestamp - heure; // positif : message dans le futur
  if (origine === 'post' && Math.abs(ecart) >= FENETRE_MESSAGE_MS) {
    return erreur(422, 'BAD_TIMESTAMP', `message à ${ecart} ms de l'heure du nœud (moins de 60 s exigé)`);
  }
  if (origine === 'pending' && ecart > FENETRE_MESSAGE_MS) {
    // Pour GET /messages/pending, la route saute ce message sans erreur (3.1.7, B1).
    return erreur(422, 'BAD_TIMESTAMP', `message à ${ecart} ms dans le futur (60 s au plus)`);
  }
  return null;
}

// ---------- 3.2 · Un bloc, par rapport au précédent ----------

/** Durée d'un créneau (4.2) et fenêtres d'horloge d'un bloc (3.2.9). */
export const CRENEAU_MS = 20_000;
export const BORNE_FUTURE_BLOC_MS = 5_000;
export const BORNE_PASSEE_BLOC_MS = 30_000;
export const MESSAGES_PAR_BLOC_MAX = 50;

/** Numéro de créneau d'un horodatage : `timestamp // 20000`. */
export const creneau = (timestamp) => Math.floor(timestamp / CRENEAU_MS);

/** Producteur attendu d'un créneau : `ordre[(timestamp // 20000) mod 3]` (modulo positif, comme Python). */
export const producteurDu = (timestamp) => ORDRE_NOEUDS[((creneau(timestamp) % 3) + 3) % 3];

/** Ordre strict des messages d'un bloc (2.2) : `timestamp` comme nombre, puis `id` comme texte. */
function estStrictementApres(a, b) {
  return b.timestamp > a.timestamp || (b.timestamp === a.timestamp && b.id > a.id);
}

/**
 * Règles 3.2.1 à 3.2.10, dans l'ordre ; s'arrête à la première qui échoue.
 * @param {object} b le bloc, déjà lu par JSON.parse
 * @param {object} precedent le bloc sur lequel il s'enchaîne (déjà validé)
 * @param {object} ctx
 * @param {Record<string, string>} ctx.cles clés publiques Base64 par nœud
 * @param {number} ctx.heure heure du nœud en ms (borne 9a toujours, 9b si `post`)
 * @param {boolean} [ctx.post] true pour un bloc nouveau reçu par POST /blocks : ajoute la borne passée 9b
 * @param {{ has(id: string): boolean }} [ctx.idsDejaDansLaChaine] ids des messages des blocs plus anciens
 *   (un Set, ou un objet qui interroge la base)
 */
export function validerBloc(b, precedent, ctx) {
  const { cles, heure, post = false, idsDejaDansLaChaine = new Set() } = ctx;
  if (!estEntier(heure)) throw new TypeError('ctx.heure est obligatoire');

  // 1. Format
  const e1 = formatBloc(b);
  if (e1) return e1;

  // 2. Lien
  if (b.index !== precedent.index + 1 || b.previous_hash !== precedent.hash) {
    return erreur(409, 'BAD_LINK', `ne s'enchaîne pas sur le bloc ${precedent.index} (${precedent.hash.slice(0, 8)}…)`);
  }

  // 3. Empreinte (avec le messages_hash du bloc, contrôlé à la règle 7)
  if (hashBloc(b) !== b.hash) return erreur(422, 'BAD_HASH', 'hash différent de l\'empreinte recalculée');

  // 4. Producteur du créneau
  const attendu = producteurDu(b.timestamp);
  if (b.producer !== attendu) {
    return erreur(422, 'WRONG_PRODUCER', `créneau ${creneau(b.timestamp)} : producteur attendu ${attendu}`);
  }

  // 5. Un seul bloc par créneau
  if (creneau(b.timestamp) <= creneau(precedent.timestamp)) {
    return erreur(422, 'BAD_TIMESTAMP', `créneau ${creneau(b.timestamp)} pas après celui du bloc précédent`);
  }

  // 6. Signature du producteur
  if (!verifier(cles[b.producer], b.hash, b.signature)) {
    return erreur(422, 'BAD_SIGNATURE', `signature invalide pour ${b.producer}`);
  }

  // 7. Nombre, tri strict et messages_hash
  const ms = b.messages;
  if (ms.length < 1 || ms.length > MESSAGES_PAR_BLOC_MAX) {
    return erreur(422, 'BAD_MESSAGES', `${ms.length} messages (1 à ${MESSAGES_PAR_BLOC_MAX})`);
  }
  for (let i = 1; i < ms.length; i++) {
    if (!estStrictementApres(ms[i - 1], ms[i])) {
      return erreur(422, 'BAD_MESSAGES', `messages ${i - 1} et ${i} pas strictement triés (timestamp, puis id)`);
    }
  }
  if (messagesHash(ms) !== b.messages_hash) return erreur(422, 'BAD_MESSAGES', 'messages_hash faux');

  // 8. Chaque message (règles 3.1.1 à 3.1.5, toujours en 422) et pas déjà dans un bloc plus ancien
  for (const [i, m] of ms.entries()) {
    const e = formatMessage(m) ?? limitesContenu(m.content) ?? reglesCalculMessage(m, cles);
    if (e) return erreur(422, e.error, `message ${i} : ${e.detail}`);
    if (idsDejaDansLaChaine.has(m.id)) return erreur(422, 'DUPLICATE', `message ${i} déjà dans un bloc plus ancien`);
  }

  // 9. Fenêtre d'horloge : 9a toujours, 9b seulement pour un bloc nouveau reçu par POST /blocks
  const ecart = b.timestamp - heure;
  if (ecart > BORNE_FUTURE_BLOC_MS) return erreur(422, 'BAD_TIMESTAMP', `bloc ${ecart} ms dans le futur (5 s au plus)`);
  if (post && -ecart > BORNE_PASSEE_BLOC_MS) {
    return erreur(422, 'BAD_TIMESTAMP', `bloc ${-ecart} ms dans le passé (30 s au plus)`);
  }

  // 10. Pas deux blocs de suite du même producteur
  if (b.producer === precedent.producer) return erreur(422, 'SAME_PRODUCER', `${b.producer} a aussi produit le bloc précédent`);

  return null;
}

// ---------- 3.3 · Une chaîne ----------

const CHAMPS_BLOC_ZERO = CHAMPS_BLOC;

/** Le bloc zéro reçu est-il exactement celui attendu (mêmes 9 champs, mêmes valeurs) ? */
function estBlocZeroExact(recu, attendu) {
  if (!estObjet(recu) || ecartDeChamps(recu, CHAMPS_BLOC_ZERO)) return false;
  return CHAMPS_BLOC_ZERO.every((c) =>
    c === 'messages' ? Array.isArray(recu.messages) && recu.messages.length === 0 : recu[c] === attendu[c],
  );
}

/**
 * Règle 3.3 : bloc zéro exact, chaque bloc valide par rapport au précédent (sans borne passée 9b),
 * index sans trou (règle 3.2.2) et `id` de messages uniques dans toute la chaîne.
 * Le résultat porte en plus `index`, le numéro du premier bloc refusé.
 * @param {object[]} blocs la chaîne entière, bloc zéro compris
 * @param {object} ctx
 * @param {Record<string, string>} ctx.cles clés publiques Base64 par nœud
 * @param {number} ctx.heure heure du nœud au moment de la vérification (borne future 9a)
 * @param {'essai' | 'reelle'} [ctx.chaine] réglage du nœud, qui choisit le bloc zéro (essai par défaut)
 * @param {number} [ctx.ouverture] heure d'ouverture de la chaîne réelle (n° 1 par défaut)
 */
export function validerChaine(blocs, ctx) {
  const { cles, heure, chaine = 'essai', ouverture } = ctx;
  if (!Array.isArray(blocs) || blocs.length === 0) {
    return { ...erreur(400, 'BLOCK_FORMAT', 'la chaîne doit être une liste de blocs non vide'), index: 0 };
  }
  const zero = blocZero(chaine, cles, ouverture);
  if (!estBlocZeroExact(blocs[0], zero)) {
    // La spec ne donne pas de code : un pair au bloc zéro différent est ignoré (6.2). On réutilise BAD_LINK.
    return { ...erreur(409, 'BAD_LINK', `bloc zéro différent de celui de la chaîne ${chaine}`), index: 0 };
  }
  const ids = new Set();
  for (let i = 1; i < blocs.length; i++) {
    const e = validerBloc(blocs[i], blocs[i - 1], { cles, heure, post: false, idsDejaDansLaChaine: ids });
    if (e) return { ...e, index: i };
    for (const m of blocs[i].messages) ids.add(m.id);
  }
  return null;
}
