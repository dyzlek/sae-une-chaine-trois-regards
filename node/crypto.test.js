// Tests de N2 : les 15 valeurs de la spec v1.1 que tests/vectors/generer.mjs contrôle déjà,
// plus le comportement de `verifier` sur des entrées mal formées (spec 2.1, 6.2 : 88 caractères).
//
// Lancer : node --test "node/*.test.js"

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ORDRE_NOEUDS,
  blocZero,
  clePubliqueDepuisGraine,
  empreinteCles,
  hashBloc,
  idMessage,
  messagesHash,
  sha256,
  signer,
  verifier,
} from './crypto.js';

const lire = (chemin) => JSON.parse(readFileSync(fileURLToPath(new URL(chemin, import.meta.url)), 'utf8'));
const CLES = lire('../tests/vectors/cles-de-test.json').noeuds;
const CHAINES = lire('../tests/vectors/chaines.json').chaines;
const PUBLIQUES = Object.fromEntries(ORDRE_NOEUDS.map((n) => [n, CLES[n].cle_publique_base64]));

// Fabrique un message et un bloc complets, comme generer.mjs (pour comparer à chaines.json).
function message(node, timestamp, content) {
  const id = idMessage({ node, timestamp, content });
  return { version: 1, id, node, timestamp, content, signature: signer(CLES[node].graine_privee_hex, id) };
}
function bloc(index, timestamp, previous_hash, producer, messages) {
  const messages_hash = messagesHash(messages);
  const hash = hashBloc({ index, timestamp, previous_hash, producer, messages_hash });
  return { version: 1, index, timestamp, previous_hash, producer, messages, messages_hash, hash, signature: signer(CLES[producer].graine_privee_hex, hash) };
}

const GENESE = blocZero('essai');
const MSG = message('noeud-a', 1796889603000, 'Il pleut sur Béziers ce matin.');
const BLOC1 = bloc(1, 1796889610000, GENESE.hash, 'noeud-a', [MSG]);

// ---------- Les 15 valeurs de la spec ----------

test('1. bloc zéro d\'essai (2.3)', () => {
  assert.equal(GENESE.hash, '9af1db54d0c85ea360676841bb029ce5371987373ad199f80ba7d3f5ba652b08');
  assert.deepEqual(GENESE, CHAINES.genese[0]);
});

for (const [i, n] of ORDRE_NOEUDS.entries()) {
  test(`${2 + i}. clé publique de test de ${n} (10.1)`, () => {
    assert.equal(clePubliqueDepuisGraine(CLES[n].graine_privee_hex), CLES[n].cle_publique_base64);
  });
}

test('5. empreinte du contenu (2.1)', () => {
  assert.equal(sha256(MSG.content), '6ee194b701f6073d0200e38d314c14d9451c59bd946eeb640a0daea2127afc67');
});

test('6. id du message (2.1)', () => {
  assert.equal(MSG.id, 'b3bca9b7e87d09c8e6754051d2ec82ce06a3107ebf2f401e6e8945283e71192e');
});

test('7. signature du message (2.1)', () => {
  assert.equal(MSG.signature, 'MDaU5p5ra2cUCfZuZeLzwTu/pAZQEmYH/AGL1c9fv0jQM9GdFIShIfxFq6Kx8ZtVU4+zLMM2++mKECqsdrRhDg==');
  assert.equal(verifier(PUBLIQUES['noeud-a'], MSG.id, MSG.signature), true);
});

test('8. messages_hash du bloc 1 (2.2)', () => {
  assert.equal(BLOC1.messages_hash, '4960c0f56cd9d1c72f0cd9788cb50d3ddf89623a8bd6fe6fa4d86d2772d85cab');
});

test('9. hash du bloc 1 (2.2)', () => {
  assert.equal(BLOC1.hash, '7c8f7209446cda42875929688c6e65510decac8e0119d7cdc7ddf2b5ed5bc6be');
});

test('10. signature du bloc 1 (2.2)', () => {
  assert.equal(BLOC1.signature, 'i8Ahb43JUK56FnatEVe4e4lAEkvmMPOLJzBUhbpvS5YNUk4QlwlJpwweuKtpdC+Mzk/xC4RjE3CYMt4Z+FJsDw==');
  assert.equal(verifier(PUBLIQUES['noeud-a'], BLOC1.hash, BLOC1.signature), true);
});

test('11. id du cas 19 : « Café à Béziers 🎨 » (10.2)', () => {
  assert.equal(
    idMessage({ node: 'noeud-a', timestamp: 1796889604000, content: 'Café à Béziers 🎨' }),
    'cd52fdfe602e662dd141a704350ccdcf605089af37fc7c48f8768fcd4db7bd1d',
  );
});

test('12. id après « Il » → « ll » (3.1)', () => {
  assert.equal(
    idMessage({ node: 'noeud-a', timestamp: 1796889603000, content: 'll pleut sur Béziers ce matin.' }),
    'b138a215d7d950cdaf13d96b9efad582f5a0c6c359dca73f97873863017b09cc',
  );
});

test('13. empreinte des clés de test (2.3.1)', () => {
  assert.equal(empreinteCles(PUBLIQUES), 'ee98b5f5955490f7d16442fd8071cfddfcc8f0561f239b4452c567f5db1ba1f9');
});

test('14. bloc zéro réel d\'exemple (2.3.1)', () => {
  const zero = blocZero('reelle', PUBLIQUES, 1796889600000);
  assert.equal(zero.hash, 'ec91e835ee5a01baa0d962afa32d8b2a7270e5baeb1c24912866214adaef0a7f');
  assert.equal(zero.previous_hash, 'ee98b5f5955490f7d16442fd8071cfddfcc8f0561f239b4452c567f5db1ba1f9');
  assert.equal(blocZero('reelle', PUBLIQUES).hash, zero.hash, 'ouverture n° 1 par défaut');
});

test('15. chaines.json : bloc 1 de « genese+bloc1 » identique au calcul', () => {
  assert.deepEqual(BLOC1, CHAINES['genese+bloc1'][1]);
});

// ---------- Compléments ----------

test('messagesHash([]) = empreinte du texte vide', () => {
  assert.equal(messagesHash([]), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
});

test('chaine-12 : chaque hash recalculé, chaque signature vérifiée', () => {
  const chaine = CHAINES['chaine-12'];
  for (const b of chaine.slice(1)) {
    assert.equal(b.messages_hash, messagesHash(b.messages), `messages_hash du bloc ${b.index}`);
    assert.equal(b.hash, hashBloc(b), `hash du bloc ${b.index}`);
    assert.equal(verifier(PUBLIQUES[b.producer], b.hash, b.signature), true, `signature du bloc ${b.index}`);
    for (const m of b.messages) {
      assert.equal(m.id, idMessage(m));
      assert.equal(verifier(PUBLIQUES[m.node], m.id, m.signature), true);
    }
  }
});

test('verifier : mauvaise clé ou texte modifié → false (cas 6)', () => {
  assert.equal(verifier(PUBLIQUES['noeud-b'], MSG.id, MSG.signature), false);
  assert.equal(verifier(PUBLIQUES['noeud-a'], MSG.id.replace(/^b/, 'c'), MSG.signature), false);
});

test('verifier : entrées mal formées → false, jamais d\'erreur', () => {
  const cle = PUBLIQUES['noeud-a'];
  const sig = MSG.signature;
  const malFormees = [
    [cle, MSG.id, ''], // signature vide (celle du bloc zéro n'est jamais validée)
    [cle, MSG.id, sig.slice(0, 87)], // 87 caractères
    [cle, MSG.id, sig + 'A'], // 89 caractères
    [cle, MSG.id, '!' + sig.slice(1)], // caractère hors Base64
    [cle, MSG.id, sig.replace(/^./, '-')], // Base64 URL
    [cle, MSG.id, null],
    [cle, MSG.id, 42],
    [cle, null, sig],
    ['', MSG.id, sig],
    ['pas une clé', MSG.id, sig],
    [cle.slice(0, 43), MSG.id, sig],
    [undefined, MSG.id, sig],
  ];
  for (const args of malFormees) {
    assert.doesNotThrow(() => verifier(...args));
    assert.equal(verifier(...args), false, JSON.stringify(args));
  }
});

test('verifier : pas plus strict que la spec (bits de bourrage non nuls acceptés, comme Python et PHP)', () => {
  // Le dernier caractère avant « == » porte 2 bits utiles et 4 bits de bourrage : « g » → « h » ne change pas les octets.
  assert.equal(MSG.signature[85], 'g');
  const variante = MSG.signature.slice(0, 85) + 'h==';
  assert.equal(verifier(PUBLIQUES['noeud-a'], MSG.id, variante), true);
});

test('signer : graine mal formée → erreur explicite', () => {
  assert.throws(() => signer('abc', MSG.id), TypeError);
});

test('blocZero : réglage inconnu ou clé manquante → erreur', () => {
  assert.throws(() => blocZero('test'), TypeError);
  assert.throws(() => blocZero('reelle'), TypeError);
  assert.throws(() => blocZero('reelle', { 'noeud-a': PUBLIQUES['noeud-a'] }), TypeError);
});
