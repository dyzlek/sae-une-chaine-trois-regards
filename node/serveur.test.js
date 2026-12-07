// Tests de N5 : les 5 routes de la spec §6 par HTTP, avec un vrai serveur sur 127.0.0.1.
// Palier 1, seconde moitié (backlog, mardi) : les cas 1, 2, 9, 27 et 36 passent par HTTP,
// et tous les vecteurs « requete » de tests/vectors/ sont rejoués par HTTP.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { blocZero, hashBloc, idMessage, messagesHash, signer } from './crypto.js';
import { chargerCles } from './cles.js';
import { horlogeFixe } from './horloge.js';
import { creerNoeud } from './noeud.js';
import { appeler } from './reseau.js';
import { creerServeur } from './serveur.js';
import { ouvrirStockage } from './stockage.js';
import { trouverVecteurs } from '../tests/vecteurs.js';

const lire = (chemin) => JSON.parse(readFileSync(fileURLToPath(new URL(chemin, import.meta.url)), 'utf8'));
const CHAINES = lire('../tests/vectors/chaines.json').chaines;
const TEST = lire('../tests/vectors/cles-de-test.json').noeuds;
const { cles: CLES } = chargerCles({ chaine: 'essai', nodeId: 'noeud-c' });
const HEURE = 1796889615000;
const MSG = CHAINES['genese+bloc1'][1].messages[0];
const BLOC1 = CHAINES['genese+bloc1'][1];

const serveurs = [];
after(() => Promise.all(serveurs.map((s) => new Promise((r) => s.close(r)))));

/** Un nœud de test en mémoire derrière un vrai serveur HTTP, sans pair. */
async function demarrer({ chaine = 'genese', heure = HEURE } = {}) {
  const stockage = ouvrirStockage(':memory:', { blocZero: blocZero('essai') });
  for (const b of CHAINES[chaine].slice(1)) stockage.ajouterBloc(b, heure);
  const horloge = horlogeFixe(heure);
  const { graine } = chargerCles({ chaine: 'essai', nodeId: 'noeud-c' });
  const noeud = creerNoeud({ nodeId: 'noeud-c', chaine: 'essai', cles: CLES, graine, stockage, horloge, pairs: [] });
  const serveur = creerServeur(noeud);
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  serveurs.push(serveur);
  const port = serveur.address().port;
  const http = (methode, chemin, corps, extra = {}) => appeler({ hote: '127.0.0.1', port, methode, chemin, corps, ...extra });
  return { noeud, horloge, stockage, http, port };
}

function message(node, timestamp, content) {
  const id = idMessage({ node, timestamp, content });
  return { version: 1, id, node, timestamp, content, signature: signer(TEST[node].graine_privee_hex, id) };
}

// ---------- Les vecteurs de tests/vectors/ par HTTP ----------

for (const { fichier, cas } of trouverVecteurs()) {
  if (cas.type !== 'requete') continue;
  test(`HTTP · cas ${cas.numero} [${fichier}]`, async () => {
    const ei = cas.etat_initial;
    const n = await demarrer({ chaine: ei.chaine, heure: ei.heure_du_noeud ?? HEURE });
    for (const m of ei.file_d_attente ?? []) n.stockage.ajouterEnFile(m, HEURE);
    if (ei.etat_du_noeud === 'SYNCING') n.noeud.forcerSyncing(true);
    for (const [i, etape] of cas.etapes.entries()) {
      if (etape.heure_du_noeud !== undefined) n.horloge.regler(etape.heure_du_noeud);
      if (etape.apres) n.noeud.forcerSyncing(false);
      const q = etape.requete;
      const r = await n.http(q.methode, q.chemin.replace(/^\/api\/v1/, '/api/v1'), q.corps, q.corps_brut !== undefined ? { corpsBrut: q.corps_brut } : {});
      assert.equal(r.statut, etape.attendu.statut, `étape ${i + 1} : statut`);
      if (etape.attendu.error) assert.equal(r.corps.error, etape.attendu.error, `étape ${i + 1} : code`);
      if (etape.attendu.syncing !== undefined) assert.equal(r.corps.syncing, etape.attendu.syncing);
    }
  });
}

// ---------- Les cas du mardi (backlog §3) ----------

test('cas 1 et 2 : le message de 2.1 → 201 accepted, puis 200 known', async () => {
  const { http } = await demarrer();
  const r1 = await http('POST', '/api/v1/messages', MSG);
  assert.deepEqual([r1.statut, r1.corps], [201, { status: 'accepted' }]);
  const r2 = await http('POST', '/api/v1/messages', MSG);
  assert.deepEqual([r2.statut, r2.corps], [200, { status: 'known' }]);
  const p = await http('GET', '/api/v1/messages/pending');
  assert.deepEqual(p.corps, { messages: [MSG] });
});

test('cas 9 : le bloc 1 de 2.2 → 201 accepted ; rejoué → 200 known ; son message sort de la file', async () => {
  const { http } = await demarrer();
  await http('POST', '/api/v1/messages', MSG);
  const r = await http('POST', '/api/v1/blocks', BLOC1);
  assert.deepEqual([r.statut, r.corps], [201, { status: 'accepted' }]);
  assert.deepEqual((await http('POST', '/api/v1/blocks', BLOC1)).corps, { status: 'known' });
  const s = await http('GET', '/api/v1/status');
  assert.equal(s.corps.height, 1);
  assert.equal(s.corps.tip_hash, BLOC1.hash);
  assert.equal(s.corps.queue_size, 0);
  // Après le bloc 1, le message est connu (dans la chaîne) : 200 known.
  assert.equal((await http('POST', '/api/v1/messages', MSG)).statut, 200);
});

test('cas 27 : JSON illisible, puis message sans signature → 400 MESSAGE_FORMAT deux fois', async () => {
  const { http } = await demarrer();
  const r1 = await http('POST', '/api/v1/messages', undefined, { corpsBrut: '{"version":1,' });
  assert.deepEqual([r1.statut, r1.corps.error], [400, 'MESSAGE_FORMAT']);
  const { signature, ...sans } = MSG;
  const r2 = await http('POST', '/api/v1/messages', sans);
  assert.deepEqual([r2.statut, r2.corps.error], [400, 'MESSAGE_FORMAT']);
  const r3 = await http('POST', '/api/v1/blocks', undefined, { corpsBrut: 'pas du json' });
  assert.deepEqual([r3.statut, r3.corps.error], [400, 'BLOCK_FORMAT']);
});

test('GET /status : la forme de 6.3', async () => {
  const { http } = await demarrer({ chaine: 'genese+bloc1' });
  const r = await http('GET', '/api/v1/status');
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps, {
    version: 1,
    node: 'noeud-c',
    height: 1,
    tip_hash: BLOC1.hash,
    genesis_hash: '9af1db54d0c85ea360676841bb029ce5371987373ad199f80ba7d3f5ba652b08',
    queue_size: 0,
    time: HEURE,
    syncing: false,
  });
});

test('GET /blocks : pages, liste vide au-delà, 400 BAD_QUERY (répond même en SYNCING)', async () => {
  const { http, noeud } = await demarrer({ chaine: 'chaine-12' });
  const c12 = CHAINES['chaine-12'];
  assert.deepEqual((await http('GET', '/api/v1/blocks?from=1&limit=20')).corps.blocks, c12.slice(1));
  assert.deepEqual((await http('GET', '/api/v1/blocks?from=0&limit=3')).corps.blocks, c12.slice(0, 3));
  assert.deepEqual((await http('GET', '/api/v1/blocks?from=11')).corps.blocks, c12.slice(11), 'limit par défaut 20');
  assert.deepEqual((await http('GET', '/api/v1/blocks?from=13')).corps.blocks, []);
  noeud.forcerSyncing(true);
  for (const q of ['?from=1&limit=21', '?from=1&limit=0', '?from=-1', '?from=1.5', '?limit=5', '?from=a']) {
    const r = await http('GET', `/api/v1/blocks${q}`);
    assert.deepEqual([r.statut, r.corps.error], [400, 'BAD_QUERY'], q);
  }
  assert.equal((await http('GET', '/api/v1/status')).corps.syncing, true);
  assert.equal((await http('GET', '/api/v1/messages/pending')).statut, 200);
});

test('ordre des refus (6.2) : 413 avant 503, 503 avant 400', async () => {
  const { http, noeud } = await demarrer();
  noeud.forcerSyncing(true);
  const gros = { ...MSG, content: 'x'.repeat(9000) };
  assert.equal((await http('POST', '/api/v1/messages', gros)).statut, 413);
  assert.equal((await http('POST', '/api/v1/messages', undefined, { corpsBrut: '{' })).corps.error, 'SYNCING');
  assert.equal((await http('POST', '/api/v1/blocks', { ...BLOC1, messages: Array(2000).fill(MSG) })).statut, 413, '> 512 Ko');
});

test('cas 17 : le 41e message d\'un même expéditeur dans la minute → 429 RATE_LIMIT avec Retry-After', async () => {
  const { http, horloge } = await demarrer();
  for (let i = 0; i < 40; i++) {
    const r = await http('POST', '/api/v1/messages', message('noeud-a', HEURE - 1000 + i, `Message numéro ${i + 1}`));
    assert.equal(r.statut, 201, `message ${i + 1}`);
  }
  const r = await http('POST', '/api/v1/messages', message('noeud-a', HEURE, 'Le quarante et unième'));
  assert.deepEqual([r.statut, r.corps.error], [429, 'RATE_LIMIT']);
  assert.ok(Number(r.entetes['retry-after']) >= 1, 'Retry-After en secondes (8.2)');
  horloge.avancer(60_001); // fenêtre glissante : une minute plus tard, ça repasse
  const r2 = await http('POST', '/api/v1/messages', message('noeud-a', HEURE + 60_001, 'Une minute après'));
  assert.equal(r2.statut, 201);
});

test('404 NOT_FOUND et 422 avec le code de 3.1', async () => {
  const { http } = await demarrer();
  assert.deepEqual([(await http('GET', '/api/v1/inconnu')).statut], [404]);
  const r = await http('POST', '/api/v1/messages', { ...MSG, node: 'noeud-z' });
  assert.deepEqual([r.statut, r.corps.error], [422, 'UNKNOWN_NODE']);
  const b = await http('POST', '/api/v1/blocks', { ...BLOC1, previous_hash: '1'.repeat(64) });
  assert.deepEqual([b.statut, b.corps.error], [409, 'BAD_LINK']);
});

test('bloc produit par un autre nœud, construit ici : accepté par HTTP, chaîne relue identique', async () => {
  const { http } = await demarrer({ chaine: 'genese+bloc1', heure: 1796889625000 });
  const m = message('noeud-b', 1796889620000, 'Le soleil revient sur le canal.');
  const corps = { version: 1, index: 2, timestamp: 1796889623000, previous_hash: BLOC1.hash, producer: 'noeud-b', messages: [m], messages_hash: messagesHash([m]) };
  const hash = hashBloc(corps);
  const b2 = { ...corps, hash, signature: signer(TEST['noeud-b'].graine_privee_hex, hash) };
  assert.equal((await http('POST', '/api/v1/blocks', b2)).statut, 201);
  assert.deepEqual((await http('GET', '/api/v1/blocks?from=0')).corps.blocks, [CHAINES.genese[0], BLOC1, b2]);
});
