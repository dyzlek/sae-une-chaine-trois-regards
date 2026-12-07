// Tests du début de N3 : format d'un message (3.1.1), limites de `content` (3.1.2), format d'un bloc (3.2.1).
// Cas 3, 4 et 30 de la spec 10.2 ; les cas 3 et 4 (binôme 1, pas encore reçus) sont reconstruits
// d'après leur description.
//
// Lancer : node --test "node/*.test.js"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { formatBloc, formatMessage, limitesContenu } from './validite.js';

const lire = (chemin) => JSON.parse(readFileSync(fileURLToPath(new URL(chemin, import.meta.url)), 'utf8'));
const CHAINES = lire('../tests/vectors/chaines.json').chaines;
const CAS30 = lire('../tests/vectors/cas-30.json');

const BLOC1 = CHAINES['genese+bloc1'][1];
const MSG = BLOC1.messages[0]; // message de la spec 2.1

const sans = (objet, champ) => Object.fromEntries(Object.entries(objet).filter(([k]) => k !== champ));
const code = (r) => (r === null ? null : `${r.statut} ${r.error}`);

// ---------- 3.1.1 · Format d'un message ----------

test('formatMessage : le message de la spec 2.1 est bien formé', () => {
  assert.equal(formatMessage(MSG), null);
});

test('formatMessage : tous les messages de chaine-12 sont bien formés', () => {
  for (const b of CHAINES['chaine-12']) for (const m of b.messages) assert.equal(formatMessage(m), null);
});

test('formatMessage : pas un objet → 400 MESSAGE_FORMAT', () => {
  for (const x of [null, [], [MSG], 'texte', 42, true, undefined]) {
    assert.equal(code(formatMessage(x)), '400 MESSAGE_FORMAT', JSON.stringify(x));
  }
});

test('formatMessage : champ absent, null ou en trop → 400 MESSAGE_FORMAT', () => {
  for (const champ of Object.keys(MSG)) {
    assert.equal(code(formatMessage(sans(MSG, champ))), '400 MESSAGE_FORMAT', `sans ${champ}`);
    assert.equal(code(formatMessage({ ...MSG, [champ]: null })), '400 MESSAGE_FORMAT', `${champ} null`);
  }
  assert.equal(code(formatMessage({ ...MSG, author: 'Dylan' })), '400 MESSAGE_FORMAT', 'champ author en trop');
});

test('formatMessage : types et valeurs', () => {
  const mauvais = {
    'version 2': { version: 2 },
    'version texte': { version: '1' },
    'version booléen': { version: true },
    'timestamp 1.5': { timestamp: 1796889603000.5 },
    'timestamp texte': { timestamp: '1796889603000' },
    'timestamp booléen': { timestamp: true },
    'id en majuscules': { id: MSG.id.toUpperCase() },
    'id de 63 caractères': { id: MSG.id.slice(1) },
    'id pas hexadécimal': { id: 'g' + MSG.id.slice(1) },
    'node nombre': { node: 1 },
    'content nombre': { content: 42 },
    'signature de 87 caractères': { signature: MSG.signature.slice(1) },
    'signature sans ==': { signature: MSG.signature.slice(0, 86) + 'AA' },
    'signature Base64 URL': { signature: MSG.signature.replace(/^./, '-') },
    'signature vide': { signature: '' },
  };
  for (const [nom, champ] of Object.entries(mauvais)) {
    assert.equal(code(formatMessage({ ...MSG, ...champ })), '400 MESSAGE_FORMAT', nom);
  }
});

test('formatMessage : 1.0 et 1e3 lus par JSON.parse sont des entiers (spec 2)', () => {
  const m = JSON.parse(JSON.stringify(MSG).replace('"version":1', '"version":1.0').replace('1796889603000', '1796889603e3'));
  assert.equal(m.timestamp, 1796889603000);
  assert.equal(formatMessage(m), null);
});

test('formatMessage : clé répétée, la dernière compte (JSON.parse)', () => {
  const texte = JSON.stringify(MSG).replace('{', '{"version":7,');
  assert.equal(formatMessage(JSON.parse(texte)), null);
});

test('formatMessage : ne juge ni le contenu ni le nœud (règles suivantes)', () => {
  assert.equal(formatMessage({ ...MSG, content: '' }), null);
  assert.equal(formatMessage({ ...MSG, node: 'noeud-z' }), null);
});

// ---------- 3.1.2 · Limites de `content` ----------

test('limitesContenu : texte de la spec accepté', () => {
  assert.equal(limitesContenu(MSG.content), null);
});

test('cas 3 : 281 points de code → 422 MESSAGE_LIMITS ; 280 acceptés', () => {
  assert.equal(limitesContenu('a'.repeat(280)), null);
  assert.equal(code(limitesContenu('a'.repeat(281))), '422 MESSAGE_LIMITS');
});

test('cas 4 : finit par U+00A0 → 422 MESSAGE_LIMITS', () => {
  assert.equal(code(limitesContenu('Bonjour ')), '422 MESSAGE_LIMITS');
});

test('cas 30 : 280 emojis (560 unités UTF-16) acceptés, 281 refusés', () => {
  const [ok, ko] = CAS30.etapes.map((e) => e.requete.corps.content);
  assert.equal(ok.length, 560, 'texte.length compterait 560');
  assert.equal(limitesContenu(ok), null);
  assert.equal(code(limitesContenu(ko)), '422 MESSAGE_LIMITS');
  assert.equal(formatMessage(CAS30.etapes[0].requete.corps), null);
  assert.equal(formatMessage(CAS30.etapes[1].requete.corps), null, 'le 281e emoji ne touche pas au format');
});

test('limitesContenu : texte vide → 422 MESSAGE_LIMITS', () => {
  assert.equal(code(limitesContenu('')), '422 MESSAGE_LIMITS');
});

test('limitesContenu : emojis composés comptés en points de code (spec 2.1)', () => {
  const famille = '👨‍👩‍👧'; // 5 points de code, U+200D autorisé
  assert.equal([...famille].length, 5);
  assert.equal(limitesContenu(famille), null);
  assert.equal(limitesContenu(famille.repeat(56)), null, '56 × 5 = 280');
  assert.equal(code(limitesContenu(famille.repeat(56) + 'a')), '422 MESSAGE_LIMITS', '281');
  assert.equal(limitesContenu('🇫🇷'), null);
  assert.equal(limitesContenu('❤️'), null);
});

test('limitesContenu : chaque caractère interdit est refusé, même au milieu', () => {
  const interdits = [0x00, 0x09, 0x0a, 0x0d, 0x1f, 0x7f, 0x85, 0x9f, 0x2028, 0x2029, 0xfeff];
  for (const cp of interdits) {
    assert.equal(code(limitesContenu(`a${String.fromCodePoint(cp)}b`)), '422 MESSAGE_LIMITS', `U+${cp.toString(16)}`);
  }
  // Demi-codets isolés (impossibles en UTF-8 valide, mais JSON.parse les accepte via \\uD800).
  assert.equal(code(limitesContenu(JSON.parse('"a\\ud800b"'))), '422 MESSAGE_LIMITS', 'U+D800 isolé');
  assert.equal(code(limitesContenu(JSON.parse('"a\\udfffb"'))), '422 MESSAGE_LIMITS', 'U+DFFF isolé');
  assert.equal(limitesContenu(JSON.parse('"\\ud83c\\udf0b"')), null, 'paire valide (🌋)');
});

test('limitesContenu : chaque espace de la liste est refusée au début et à la fin, acceptée au milieu', () => {
  const espaces = [0x20, 0xa0, 0x1680, 0x2000, 0x2005, 0x200a, 0x202f, 0x205f, 0x3000];
  for (const cp of espaces) {
    const e = String.fromCodePoint(cp);
    assert.equal(code(limitesContenu(`${e}a`)), '422 MESSAGE_LIMITS', `début U+${cp.toString(16)}`);
    assert.equal(code(limitesContenu(`a${e}`)), '422 MESSAGE_LIMITS', `fin U+${cp.toString(16)}`);
    assert.equal(limitesContenu(`a${e}b`), null, `milieu U+${cp.toString(16)}`);
  }
});

test('limitesContenu : pas de trim() — U+200B et U+200D au bord ne sont pas dans la liste', () => {
  // trim() de JavaScript ne retire pas U+200B, mais retire U+FEFF (interdit partout de toute façon).
  assert.equal(limitesContenu('​a'), null);
  assert.equal(limitesContenu('a‍'), null);
});

test('cas 31 : content pas en NFC accepté (la NFC n\'est pas vérifiée, M1)', () => {
  const nfd = 'Café';
  assert.notEqual(nfd, nfd.normalize('NFC'));
  assert.equal(limitesContenu(nfd), null);
});

// ---------- 3.2.1 · Format d'un bloc ----------

test('formatBloc : bloc 1 de la spec et tous les blocs de chaine-12 bien formés', () => {
  assert.equal(formatBloc(BLOC1), null);
  for (const b of CHAINES['chaine-12'].slice(1)) assert.equal(formatBloc(b), null, `bloc ${b.index}`);
});

test('formatBloc : pas un objet → 400 BLOCK_FORMAT', () => {
  for (const x of [null, [], [BLOC1], 'bloc', 1]) {
    assert.equal(code(formatBloc(x)), '400 BLOCK_FORMAT', JSON.stringify(x)?.slice(0, 20));
  }
});

test('formatBloc : champ absent, null ou en trop → 400 BLOCK_FORMAT', () => {
  for (const champ of Object.keys(BLOC1)) {
    assert.equal(code(formatBloc(sans(BLOC1, champ))), '400 BLOCK_FORMAT', `sans ${champ}`);
    assert.equal(code(formatBloc({ ...BLOC1, [champ]: null })), '400 BLOCK_FORMAT', `${champ} null`);
  }
  assert.equal(code(formatBloc({ ...BLOC1, nonce: 0 })), '400 BLOCK_FORMAT');
});

test('formatBloc : types et valeurs', () => {
  const mauvais = {
    'version 2': { version: 2 },
    'index 1.5': { index: 1.5 },
    'index texte': { index: '1' },
    'timestamp booléen': { timestamp: false },
    'previous_hash en majuscules': { previous_hash: BLOC1.previous_hash.toUpperCase() },
    'producer nombre': { producer: 3 },
    'messages objet': { messages: BLOC1.messages[0] },
    'messages avec null': { messages: [null] },
    'messages avec un texte': { messages: [MSG.id] },
    'messages avec une liste': { messages: [[MSG]] },
    'messages_hash court': { messages_hash: BLOC1.messages_hash.slice(2) },
    'hash en majuscules': { hash: BLOC1.hash.toUpperCase() },
    'signature vide (celle du bloc zéro)': { signature: '' },
  };
  for (const [nom, champ] of Object.entries(mauvais)) {
    assert.equal(code(formatBloc({ ...BLOC1, ...champ })), '400 BLOCK_FORMAT', nom);
  }
});

test('formatBloc : ne juge pas les messages eux-mêmes ni leur nombre (règles 3.2.7 et 3.2.8)', () => {
  assert.equal(formatBloc({ ...BLOC1, messages: [] }), null, 'liste vide : BAD_MESSAGES plus tard');
  assert.equal(formatBloc({ ...BLOC1, messages: [{ version: 2 }] }), null, 'message mal formé : code du message en 422 plus tard');
  assert.equal(formatBloc({ ...BLOC1, messages: Array(51).fill(MSG) }), null, '51 messages : BAD_MESSAGES plus tard (cas 13)');
});
