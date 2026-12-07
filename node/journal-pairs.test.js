// `peers_log` (dossier §4) et preuves de double signature (spec 8.3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { blocZero, hashBloc, idMessage, messagesHash, signer } from './crypto.js';
import { chargerCles } from './cles.js';
import { horlogeFixe } from './horloge.js';
import { creerNoeud } from './noeud.js';
import { ouvrirStockage } from './stockage.js';
import { creneau } from './validite.js';

const lire = (chemin) => JSON.parse(readFileSync(fileURLToPath(new URL(chemin, import.meta.url)), 'utf8'));
const CHAINES = lire('../tests/vectors/chaines.json').chaines;
const TEST = lire('../tests/vectors/cles-de-test.json').noeuds;
const { cles: CLES, graine } = chargerCles({ chaine: 'essai', nodeId: 'noeud-c' });
const BLOC1 = CHAINES['genese+bloc1'][1];
const HEURE = BLOC1.timestamp + 5000;

function message(node, timestamp, content) {
  const id = idMessage({ node, timestamp, content });
  return { version: 1, id, node, timestamp, content, signature: signer(TEST[node].graine_privee_hex, id) };
}

/** Un bloc signé par `producer` avec sa clé de test. */
function bloc({ index, timestamp, previous_hash, producer, messages }) {
  const b = { version: 1, index, timestamp, previous_hash, producer, messages, messages_hash: messagesHash(messages) };
  b.hash = hashBloc(b);
  b.signature = signer(TEST[producer].graine_privee_hex, b.hash);
  return b;
}

function monter({ chaine = 'genese+bloc1', pairs = [], client } = {}) {
  const stockage = ouvrirStockage(':memory:', { blocZero: blocZero('essai') });
  for (const b of CHAINES[chaine].slice(1)) stockage.ajouterBloc(b, HEURE);
  const avertis = [];
  const noeud = creerNoeud({
    nodeId: 'noeud-c',
    chaine: 'essai',
    cles: CLES,
    graine,
    stockage,
    horloge: horlogeFixe(HEURE),
    pairs,
    client,
    attendre: async () => {},
    journal: { info: () => {}, warn: (m) => avertis.push(m) },
  });
  return { noeud, stockage, avertis };
}

// Un second bloc 1, même producteur et même créneau que BLOC1, mais d'autres messages : une double signature.
const JUMEAU = bloc({
  index: 1,
  timestamp: BLOC1.timestamp + 1000,
  previous_hash: BLOC1.previous_hash,
  producer: BLOC1.producer,
  messages: [message(BLOC1.producer, BLOC1.timestamp - 3000, 'un autre message, même créneau')],
});

test('le jumeau est bien au même créneau, du même producteur, avec un autre hash', () => {
  assert.equal(creneau(JUMEAU.timestamp), creneau(BLOC1.timestamp));
  assert.equal(JUMEAU.producer, BLOC1.producer);
  assert.notEqual(JUMEAU.hash, BLOC1.hash);
});

test('double signature reçue par POST /blocks : les deux blocs gardés comme preuve, une seule fois', () => {
  const { noeud, stockage, avertis } = monter();
  const r = noeud.recevoirBloc(JUMEAU, 'noeud-b');
  assert.ok(r.statut >= 400, 'la validation ne change pas : le bloc est refusé (même hauteur)');
  const preuves = stockage.lireDoublesSignatures();
  assert.equal(preuves.length, 1);
  assert.equal(preuves[0].producer, BLOC1.producer);
  assert.equal(preuves[0].creneau, creneau(BLOC1.timestamp));
  assert.deepEqual(new Set([preuves[0].bloc_a.hash, preuves[0].bloc_b.hash]), new Set([BLOC1.hash, JUMEAU.hash]));
  assert.ok(preuves[0].hash_a < preuves[0].hash_b);
  assert.match(preuves[0].source, /noeud-b/);
  assert.ok(avertis.some((m) => m.includes('DOUBLE SIGNATURE')));

  noeud.recevoirBloc(JUMEAU, 'noeud-a'); // revu par un autre chemin
  assert.equal(stockage.lireDoublesSignatures().length, 1, 'la même paire n\'est gardée qu\'une fois');
});

test('pas de preuve sans signature valide, ni pour un autre créneau', () => {
  const { noeud, stockage } = monter();
  noeud.recevoirBloc({ ...JUMEAU, signature: BLOC1.signature }, 'noeud-b');
  const ailleurs = bloc({ ...JUMEAU, timestamp: BLOC1.timestamp + 3 * 20_000 });
  noeud.recevoirBloc(ailleurs, 'noeud-b');
  assert.equal(stockage.lireDoublesSignatures().length, 0);
});

test('peers_log : nos refus de ce qu\'un pair envoie (sens reception)', () => {
  const { noeud, stockage } = monter();
  noeud.recevoirBloc({ pas: 'un bloc' }, 'noeud-a');
  noeud.recevoirMessage({ ...message('noeud-a', HEURE, 'bonjour'), signature: message('noeud-a', HEURE, 'autre').signature }, 'noeud-a');
  const log = stockage.lireJournalPairs();
  assert.deepEqual(
    log.map((l) => [l.pair, l.sens, l.route, l.statut, l.error]).reverse(),
    [
      ['noeud-a', 'reception', 'POST /blocks', 400, 'BLOCK_FORMAT'],
      ['noeud-a', 'reception', 'POST /messages', 422, 'BAD_SIGNATURE'],
    ],
  );
});

test('peers_log : refus et silence d\'un pair à qui on envoie (sens envoi)', async () => {
  const pairs = [
    { id: 'noeud-a', hote: '127.0.0.1', port: 1 },
    { id: 'noeud-b', hote: '127.0.0.2', port: 1 },
  ];
  const client = async ({ hote }) => {
    if (hote === '127.0.0.1') return { statut: 409, corps: { error: 'BAD_LINK', detail: 'pas la même tête' } };
    throw new Error('ECONNREFUSED');
  };
  const { noeud, stockage } = monter({ pairs, client });
  noeud.creerMessage('un message pour les pairs');
  await noeud.attendreEnvois();
  const log = stockage.lireJournalPairs().map((l) => [l.pair, l.sens, l.route, l.statut, l.error]);
  assert.deepEqual(
    log.sort(),
    [
      ['noeud-a', 'envoi', 'POST /messages', 409, 'BAD_LINK'],
      ['noeud-b', 'envoi', 'POST /messages', null, 'INJOIGNABLE'],
    ].sort(),
  );
});

test('peers_log : un pair muet au sondage donne une ligne par passage, pas une toutes les 10 s', async () => {
  let muet = true;
  const client = async ({ chemin }) => {
    if (muet) throw new Error('ETIMEDOUT');
    if (chemin === '/api/v1/status') {
      return { statut: 200, corps: { version: 1, node: 'noeud-a', height: 1, tip_hash: BLOC1.hash, genesis_hash: blocZero('essai').hash, queue_size: 0, time: HEURE, syncing: false } };
    }
    return { statut: 200, corps: { messages: [], blocks: [] } };
  };
  const { noeud, stockage } = monter({ pairs: [{ id: 'noeud-a', hote: '127.0.0.1', port: 1 }], client });
  await noeud.sonder();
  await noeud.sonder();
  await noeud.sonder();
  assert.equal(stockage.lireJournalPairs().length, 1);
  muet = false;
  await noeud.sonder();
  muet = true;
  await noeud.sonder();
  const log = stockage.lireJournalPairs();
  assert.equal(log.length, 2, 'redevenu muet : une nouvelle ligne');
  assert.ok(log.every((l) => l.sens === 'sondage' && l.error === 'INJOIGNABLE'));
});
