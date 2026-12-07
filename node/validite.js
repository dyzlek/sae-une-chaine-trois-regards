// N3 · Validité des messages et des blocs (spec commune v1.1, section 3).
//
// Module pur, comme crypto.js : l'objet à vérifier arrive déjà lu (JSON.parse fait par la route),
// les clés et l'heure arriveront dans `ctx`. Chaque fonction renvoie `null` si l'objet est valide,
// sinon `{ statut, error, detail }` à la PREMIÈRE règle qui échoue. Seuls `statut` et `error`
// sont contractuels (spec 6.2) ; `detail` est un texte libre pour les journaux.
//
// Fait ici (07/12, avant le daily) : les règles qui ne dépendent pas du contexte.
//   - 3.1.1 format d'un message  → 400 MESSAGE_FORMAT
//   - 3.1.2 limites de `content` → 422 MESSAGE_LIMITS
//   - 3.2.1 format d'un bloc     → 400 BLOCK_FORMAT
// La suite (validerMessage, validerBloc, validerChaine avec `ctx`) attend la forme validée au daily.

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
