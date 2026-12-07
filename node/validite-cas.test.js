// Tests de N3 : les cas de calcul et de validité du lundi (spec v1.1, table 10.2), rejoués par appel
// de fonction, sans HTTP ni disque : 3 à 8, 10 à 14, 18, 19, 23, 28 à 32 (3, 4, 30 et 31 dans validite.test.js).
//
// Nos cas (23, 30, 32) sont lus dans tests/vectors/. Ceux des binômes 1 et 2 ne sont pas encore reçus :
// ils sont reconstruits ici d'après la table 10.2, avec les clés de test (10.1). On les remplacera
// par leurs fichiers dès leur dépôt (lanceur T1).
//
// Lancer : npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ORDRE_NOEUDS, hashBloc, idMessage, messagesHash, signer } from './crypto.js';
import { creneau, producteurDu, validerBloc, validerChaine, validerMessage } from './validite.js';

const lire = (chemin) => JSON.parse(readFileSync(fileURLToPath(new URL(chemin, import.meta.url)), 'utf8'));
const CLES_TEST = lire('../tests/vectors/cles-de-test.json').noeuds;
const CHAINES = lire('../tests/vectors/chaines.json').chaines;
const CLES = Object.fromEntries(ORDRE_NOEUDS.map((n) => [n, CLES_TEST[n].cle_publique_base64]));

const HEURE_SIMULEE = 1796889615000; // spec 10.2
const GENESE = CHAINES.genese[0];
const BLOC1 = CHAINES['genese+bloc1'][1];
const MSG = BLOC1.messages[0];

const code = (r) => (r === null ? null : `${r.statut} ${r.error}`);
const copie = (x) => structuredClone(x);

// « Recalculé » (10.2) : id ou hash refaits, puis la signature, avec la clé donnée.
function message(node, timestamp, content, signePar = node) {
  const id = idMessage({ node, timestamp, content });
  return { version: 1, id, node, timestamp, content, signature: signer(CLES_TEST[signePar].graine_privee_hex, id) };
}
function bloc({ index, timestamp, previous_hash, producer, messages, messages_hash, signePar = producer }) {
  const b = { version: 1, index, timestamp, previous_hash, producer, messages, messages_hash: messages_hash ?? messagesHash(messages) };
  const hash = hashBloc(b);
  return { ...b, hash, signature: signer(CLES_TEST[signePar].graine_privee_hex, hash) };
}
const recalculer = (b, champs) => bloc({ ...b, ...champs });

const ctxPost = (heure = HEURE_SIMULEE) => ({ cles: CLES, heure, origine: 'post' });
const ctxBloc = (heure = HEURE_SIMULEE, autres = {}) => ({ cles: CLES, heure, post: true, ...autres });

// ---------- Les références ----------

test('cas 1 : le message de 2.1 est valide (POST, heure simulée)', () => {
  assert.equal(validerMessage(MSG, ctxPost()), null);
});

test('cas 9 : le bloc 1 de 2.2 est valide sur la chaîne « genese »', () => {
  assert.equal(validerBloc(BLOC1, GENESE, ctxBloc()), null);
});

test('créneaux et producteurs (4.2, exemple de 3.2)', () => {
  assert.equal(creneau(1796889610000), 89844480);
  assert.equal(producteurDu(1796889610000), 'noeud-a');
  assert.equal(producteurDu(1796889623000), 'noeud-b');
  assert.equal(producteurDu(1796889645000), 'noeud-c');
  assert.equal(producteurDu(-1), ORDRE_NOEUDS[(((-1) % 3) + 3) % 3], 'modulo positif, comme Python');
});

// ---------- Messages (3.1) ----------

test('cas 19 : id de « Café à Béziers 🎨 »', () => {
  const m = message('noeud-a', 1796889604000, 'Café à Béziers 🎨');
  assert.equal(m.id, 'cd52fdfe602e662dd141a704350ccdcf605089af37fc7c48f8768fcd4db7bd1d');
  assert.equal(validerMessage(m, ctxPost()), null);
});

test('cas 5 : un caractère de content modifié → 422 BAD_ID', () => {
  const m = { ...MSG, content: 'll pleut sur Béziers ce matin.' };
  assert.equal(code(validerMessage(m, ctxPost())), '422 BAD_ID');
});

test('cas 6 : signature de noeud-b sur un message de noeud-a → 422 BAD_SIGNATURE', () => {
  const m = { ...MSG, signature: signer(CLES_TEST['noeud-b'].graine_privee_hex, MSG.id) };
  assert.equal(code(validerMessage(m, ctxPost())), '422 BAD_SIGNATURE');
});

test('cas 7 : node = noeud-z, autres champs inchangés → 422 UNKNOWN_NODE', () => {
  assert.equal(code(validerMessage({ ...MSG, node: 'noeud-z' }, ctxPost())), '422 UNKNOWN_NODE');
});

test('cas 8 : timestamp = heure simulée − 120000, recalculé → 422 BAD_TIMESTAMP', () => {
  const m = message('noeud-a', HEURE_SIMULEE - 120000, MSG.content);
  assert.equal(code(validerMessage(m, ctxPost())), '422 BAD_TIMESTAMP');
});

test('3.1.7 : fenêtre de 60 s par POST seulement, « à moins de 60 s » (borne exclue)', () => {
  const avant = (d) => message('noeud-a', HEURE_SIMULEE - d, MSG.content);
  const apres = (d) => message('noeud-a', HEURE_SIMULEE + d, MSG.content);
  assert.equal(validerMessage(avant(59999), ctxPost()), null);
  assert.equal(code(validerMessage(avant(60000), ctxPost())), '422 BAD_TIMESTAMP');
  assert.equal(validerMessage(apres(59999), ctxPost()), null);
  assert.equal(code(validerMessage(apres(60000), ctxPost())), '422 BAD_TIMESTAMP');
  // Récupération de la file d'un pair : seule la borne future (B1, cas 22).
  const pending = { cles: CLES, heure: HEURE_SIMULEE, origine: 'pending' };
  assert.equal(validerMessage(avant(120000), pending), null, 'cas 22 : message ancien pris');
  assert.equal(validerMessage(apres(60000), pending), null, '60 s pile dans le futur : pris');
  assert.equal(code(validerMessage(apres(60001), pending)), '422 BAD_TIMESTAMP');
  // Message d'un bloc ou rechargé du disque : jamais de fenêtre.
  assert.equal(validerMessage(avant(10 ** 9), { cles: CLES, origine: 'bloc' }), null);
  assert.equal(validerMessage(avant(10 ** 9), { cles: CLES, origine: 'disque' }), null);
});

test("cas 22 (le nôtre) : message de la file d'un pair, vieux de 120 s → pris par GET /messages/pending, refusé par POST", () => {
  const cas = lire('../tests/vectors/cas-22.json');
  const [m] = cas.pair_simule.reponse_GET_messages_pending.messages;
  const heure = cas.etat_initial.heure_du_noeud;
  assert.equal(m.id, cas.attendu.message_en_file);
  assert.equal(validerMessage(m, { cles: CLES, heure, origine: 'pending' }), null);
  assert.equal(code(validerMessage(cas.contre_exemple.requete.corps, { cles: CLES, heure, origine: 'post' })), '422 BAD_TIMESTAMP');
});

test('ordre des règles : le format passe avant tout (cas 27, seconde partie)', () => {
  const { signature, ...sansSignature } = MSG;
  assert.equal(code(validerMessage(sansSignature, ctxPost())), '400 MESSAGE_FORMAT');
  // Contenu trop long ET nœud inconnu : la règle 2 passe avant la règle 3.
  assert.equal(code(validerMessage({ ...MSG, node: 'noeud-z', content: 'a'.repeat(281) }, ctxPost())), '422 MESSAGE_LIMITS');
  // Nœud inconnu ET id faux : la règle 3 passe avant la règle 4.
  assert.equal(code(validerMessage({ ...MSG, node: 'noeud-z', content: 'autre' }, ctxPost())), '422 UNKNOWN_NODE');
});

// ---------- Blocs (3.2) ----------

test('cas 10 : previous_hash = 64 fois « 1 », autres champs inchangés → 409 BAD_LINK', () => {
  assert.equal(code(validerBloc({ ...BLOC1, previous_hash: '1'.repeat(64) }, GENESE, ctxBloc())), '409 BAD_LINK');
  assert.equal(code(validerBloc({ ...BLOC1, index: 2 }, GENESE, ctxBloc())), '409 BAD_LINK', 'index qui saute');
});

test('cas 11 : producer = noeud-b au créneau de noeud-a, recalculé et signé par noeud-b → 422 WRONG_PRODUCER', () => {
  const b = recalculer(BLOC1, { producer: 'noeud-b' });
  assert.equal(code(validerBloc(b, GENESE, ctxBloc())), '422 WRONG_PRODUCER');
});

test('cas 12 : messages_hash = 64 zéros, recalculé → 422 BAD_MESSAGES ; sans recalcul → 422 BAD_HASH', () => {
  const recalc = recalculer(BLOC1, { messages_hash: '0'.repeat(64) });
  assert.equal(code(validerBloc(recalc, GENESE, ctxBloc())), '422 BAD_MESSAGES');
  assert.equal(code(validerBloc({ ...BLOC1, messages_hash: '0'.repeat(64) }, GENESE, ctxBloc())), '422 BAD_HASH');
});

test('cas 13 : bloc 1 de 51 messages valides triés, recalculé → 422 BAD_MESSAGES ; 50 acceptés', () => {
  const ms = Array.from({ length: 51 }, (_, i) => message('noeud-a', 1796889603000 + i, `Message ${i + 1}`));
  const b51 = recalculer(BLOC1, { messages: ms, messages_hash: undefined });
  assert.equal(code(validerBloc(b51, GENESE, ctxBloc())), '422 BAD_MESSAGES');
  const b50 = recalculer(BLOC1, { messages: ms.slice(0, 50), messages_hash: undefined });
  assert.equal(validerBloc(b50, GENESE, ctxBloc()), null);
  const b0 = recalculer(BLOC1, { messages: [], messages_hash: undefined });
  assert.equal(code(validerBloc(b0, GENESE, ctxBloc())), '422 BAD_MESSAGES', 'pas de bloc vide (2.2)');
});

test('cas 14 : bloc 2 de noeud-b qui reprend le message du bloc 1 → 422 DUPLICATE', () => {
  const b2 = bloc({ index: 2, timestamp: 1796889623000, previous_hash: BLOC1.hash, producer: 'noeud-b', messages: [MSG] });
  const ctx = ctxBloc(1796889625000, { idsDejaDansLaChaine: new Set([MSG.id]) });
  assert.equal(code(validerBloc(b2, BLOC1, ctx)), '422 DUPLICATE');
  // Le même bloc avec un message neuf passe : seul le doublon le fait échouer.
  const neuf = message('noeud-b', 1796889620000, 'Le soleil revient sur le canal.');
  const b2bis = bloc({ index: 2, timestamp: 1796889623000, previous_hash: BLOC1.hash, producer: 'noeud-b', messages: [neuf] });
  assert.equal(validerBloc(b2bis, BLOC1, ctx), null);
});

test('cas 18 : bloc 2 de noeud-a au même créneau que le bloc 1 → 422 BAD_TIMESTAMP', () => {
  const autre = message('noeud-a', 1796889605000, 'Le vent se lève sur le port.');
  const b2 = bloc({ index: 2, timestamp: 1796889619000, previous_hash: BLOC1.hash, producer: 'noeud-a', messages: [autre] });
  assert.equal(creneau(b2.timestamp), creneau(BLOC1.timestamp));
  assert.equal(code(validerBloc(b2, BLOC1, ctxBloc(1796889619000))), '422 BAD_TIMESTAMP');
});

test('cas 23 (le nôtre) : même producteur que le bloc précédent → 422 SAME_PRODUCER, à l\'heure du cas', () => {
  const cas = lire('../tests/vectors/cas-23.json');
  const b2 = cas.etapes[0].requete.corps;
  const heure = cas.etat_initial.heure_du_noeud;
  const ctx = ctxBloc(heure, { idsDejaDansLaChaine: new Set([MSG.id]) });
  assert.equal(code(validerBloc(b2, BLOC1, ctx)), `${cas.etapes[0].attendu.statut} ${cas.etapes[0].attendu.error}`);
  assert.equal(code(validerBloc(b2, BLOC1, ctxBloc())), '422 BAD_TIMESTAMP', 'à l\'heure par défaut, la règle 9 passe avant');
});

// Cas 28 et 29 : trois messages, dont deux à la même milliseconde.
const M28 = [
  message('noeud-a', 1796889601000, 'Premier café, premier message.'),
  message('noeud-b', 1796889603000, 'Deux messages à la même milliseconde.'),
  message('noeud-c', 1796889603000, 'Le second, départagé par son id.'),
];
const triesParId = [M28[0], ...[M28[1], M28[2]].sort((a, b) => (a.id < b.id ? -1 : 1))];

test('cas 28 : deux messages à la même milliseconde triés par id → valide, même hash partout', () => {
  const b = recalculer(BLOC1, { messages: triesParId, messages_hash: undefined });
  assert.equal(validerBloc(b, GENESE, ctxBloc()), null);
  assert.equal(b.messages_hash, messagesHash(triesParId));
});

test('cas 29 : les deux mêmes messages inversés, recalculé → 422 BAD_MESSAGES', () => {
  const inverses = [triesParId[0], triesParId[2], triesParId[1]];
  const b = recalculer(BLOC1, { messages: inverses, messages_hash: undefined });
  assert.equal(code(validerBloc(b, GENESE, ctxBloc())), '422 BAD_MESSAGES');
});

test('M5 : le même message deux fois dans un bloc → 422 BAD_MESSAGES (pas strictement trié)', () => {
  const b = recalculer(BLOC1, { messages: [MSG, MSG], messages_hash: undefined });
  assert.equal(code(validerBloc(b, GENESE, ctxBloc())), '422 BAD_MESSAGES');
});

test('cas 31 : content pas en NFC (e + U+0301), recalculé et signé → valide, dans un message comme dans un bloc', () => {
  const m = message('noeud-a', 1796889604000, 'Café au port');
  assert.equal(validerMessage(m, ctxPost()), null);
  const b = recalculer(BLOC1, { messages: [m], messages_hash: undefined });
  assert.equal(validerBloc(b, GENESE, ctxBloc()), null);
});

test('cas 32 (le nôtre) : bloc 1 à 6 s dans le futur, puis 31 s dans le passé → 422 BAD_TIMESTAMP deux fois', () => {
  const cas = lire('../tests/vectors/cas-32.json');
  for (const etape of cas.etapes) {
    const r = validerBloc(etape.requete.corps, GENESE, ctxBloc(etape.heure_du_noeud));
    assert.equal(code(r), `${etape.attendu.statut} ${etape.attendu.error}`);
  }
  // Les bornes sont incluses : exactement 5 s ou 30 s, accepté.
  assert.equal(validerBloc(BLOC1, GENESE, ctxBloc(BLOC1.timestamp - 5000)), null);
  assert.equal(validerBloc(BLOC1, GENESE, ctxBloc(BLOC1.timestamp + 30000)), null);
  // La borne passée 9b ne vaut que pour POST /blocks.
  assert.equal(validerBloc(BLOC1, GENESE, ctxBloc(BLOC1.timestamp + 31000, { post: false })), null);
});

test('règle 8 : un message invalide dans un bloc donne son code, toujours en 422', () => {
  const faux = { ...MSG, signature: signer(CLES_TEST['noeud-b'].graine_privee_hex, MSG.id) };
  const b = recalculer(BLOC1, { messages: [faux], messages_hash: undefined });
  assert.equal(code(validerBloc(b, GENESE, ctxBloc())), '422 BAD_SIGNATURE');
  const sansContenu = { ...MSG, content: 42 };
  const b2 = recalculer(BLOC1, { messages: [sansContenu], messages_hash: undefined });
  assert.equal(code(validerBloc(b2, GENESE, ctxBloc())), '422 MESSAGE_FORMAT', '400 devient 422 dans un bloc');
  // Un message ancien dans un bloc : jamais de fenêtre de 60 s.
  const vieux = message('noeud-a', HEURE_SIMULEE - 3_600_000, 'Écrit il y a une heure.');
  const b3 = recalculer(BLOC1, { messages: [vieux], messages_hash: undefined });
  assert.equal(validerBloc(b3, GENESE, ctxBloc()), null);
});

test('règle 6 : signature d\'un autre nœud sur le bloc → 422 BAD_SIGNATURE (cas 36, étape 4)', () => {
  const b = { ...BLOC1, signature: signer(CLES_TEST['noeud-b'].graine_privee_hex, BLOC1.hash) };
  assert.equal(code(validerBloc(b, GENESE, ctxBloc())), '422 BAD_SIGNATURE');
});

// ---------- Chaînes (3.3) ----------

test('3.3 : toutes les chaînes de chaines.json sont valides', () => {
  for (const [nom, blocs] of Object.entries(CHAINES)) {
    assert.equal(validerChaine(blocs, { cles: CLES, heure: HEURE_SIMULEE + 10 ** 9 }), null, nom);
  }
});

test('3.3 : chaîne téléchargée, borne future 9a seulement (pas 9b)', () => {
  const chaine = CHAINES['chaine-12'];
  const tete = chaine.at(-1);
  assert.equal(validerChaine(chaine, { cles: CLES, heure: tete.timestamp + 10 ** 9 }), null, 'blocs très anciens acceptés');
  const r = validerChaine(chaine, { cles: CLES, heure: tete.timestamp - 6000 });
  assert.equal(code(r), '422 BAD_TIMESTAMP');
  assert.equal(r.index, chaine.length - 1, 'le premier bloc refusé est la tête');
});

test('3.3 : le même message dans deux blocs → 422 DUPLICATE au bloc 2', () => {
  const b2 = bloc({ index: 2, timestamp: 1796889623000, previous_hash: BLOC1.hash, producer: 'noeud-b', messages: [MSG] });
  const r = validerChaine([GENESE, BLOC1, b2], { cles: CLES, heure: 1796889625000 });
  assert.equal(code(r), '422 DUPLICATE');
  assert.equal(r.index, 2);
});

test('3.3 : bloc zéro exact exigé', () => {
  const ctx = { cles: CLES, heure: HEURE_SIMULEE };
  assert.equal(code(validerChaine([{ ...GENESE, timestamp: GENESE.timestamp + 1 }, BLOC1], ctx)), '409 BAD_LINK');
  assert.equal(code(validerChaine([{ ...GENESE, signature: 'x' }], ctx)), '409 BAD_LINK');
  assert.equal(code(validerChaine([{ ...GENESE, extra: 1 }], ctx)), '409 BAD_LINK');
  assert.equal(code(validerChaine([], ctx)), '400 BLOCK_FORMAT');
  // Chaîne réelle : le bloc zéro d'essai n'est pas le bon.
  assert.equal(code(validerChaine([GENESE], { ...ctx, chaine: 'reelle' })), '409 BAD_LINK');
  assert.equal(validerChaine([GENESE], ctx), null);
});

test('3.3 : un bloc qui ne suit pas → 409 BAD_LINK à son index', () => {
  const chaine = copie(CHAINES['chaine-12']);
  chaine.splice(5, 1);
  const r = validerChaine(chaine, { cles: CLES, heure: HEURE_SIMULEE + 10 ** 9 });
  assert.equal(code(r), '409 BAD_LINK');
  assert.equal(r.index, 5);
});
