// Tests de P1 : serveur de l'application (app/serveur.js) sur une base en mémoire, sans le nœud.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { blocZero } from '../node/crypto.js';
import { horlogeFixe } from '../node/horloge.js';
import { ouvrirStockage } from '../node/stockage.js';
import { creerApp, formatEvenementSSE } from '../app/serveur.js';

const CHAINES = JSON.parse(readFileSync(fileURLToPath(new URL('./vectors/chaines.json', import.meta.url)), 'utf8')).chaines;
const HEURE = 1796889615000;
const CONFIG = { nodeId: 'noeud-c', chaine: 'essai', portInternal: 1 };

// Démarre l'application sur un port libre ; tout est arrêté à la fin du test.
async function demarrer(t, { blocs = 0, fetch } = {}) {
  const stockage = ouvrirStockage(':memory:', { blocZero: blocZero('essai') });
  for (const b of CHAINES['chaine-12'].slice(1, blocs + 1)) stockage.ajouterBloc(b, HEURE);
  const app = creerApp({ stockage, config: CONFIG, horloge: horlogeFixe(HEURE), intervalle: 20, fetch });
  const serveur = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  t.after(() => {
    app.locals.arreter();
    serveur.closeAllConnections();
    serveur.close();
    stockage.fermer();
  });
  return { stockage, app, base: `http://127.0.0.1:${serveur.address().port}` };
}

// Lit le flux SSE jusqu'à avoir `n` événements (hors commentaires et `retry`).
async function lireSSE(url, n, entetes = {}) {
  const ctrl = new AbortController();
  const r = await fetch(url, { headers: entetes, signal: ctrl.signal });
  assert.match(r.headers.get('content-type'), /^text\/event-stream/);
  const lecteur = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let tampon = '';
  const evenements = [];
  const delai = setTimeout(() => ctrl.abort(), 3000);
  try {
    while (evenements.length < n) {
      const { value, done } = await lecteur.read();
      if (done) break;
      tampon += value;
      let fin;
      while ((fin = tampon.indexOf('\n\n')) >= 0) {
        const bloc = tampon.slice(0, fin);
        tampon = tampon.slice(fin + 2);
        const champs = Object.fromEntries(bloc.split('\n').filter((l) => /^(id|event|data):/.test(l)).map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 2)]));
        if (champs.id) evenements.push({ id: Number(champs.id), type: champs.event, data: JSON.parse(champs.data) });
      }
    }
  } finally {
    clearTimeout(delai);
    ctrl.abort();
  }
  return evenements;
}

test('la page est servie sur /', async (t) => {
  const { base } = await demarrer(t);
  const r = await fetch(`${base}/`);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Terre commune/);
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('O1 : Three.js servi en local pour l\'importmap (build et addons), rien d\'autre du paquet', async (t) => {
  const { base } = await demarrer(t);
  const page = await (await fetch(`${base}/`)).text();
  assert.match(page, /"three": "\/vendor\/three\/build\/three\.module\.js"/);
  for (const chemin of ['/vendor/three/build/three.module.js', '/vendor/three/build/three.core.js',
    '/vendor/three/addons/controls/OrbitControls.js', '/vendor/three/addons/math/ImprovedNoise.js',
    '/oeuvre/index.js', '/oeuvre/scene.js']) {
    const r = await fetch(base + chemin);
    assert.equal(r.status, 200, chemin);
    assert.match(r.headers.get('content-type'), /javascript/, chemin);
  }
  assert.equal((await fetch(`${base}/vendor/three/package.json`)).status, 404);
  assert.equal((await fetch(`${base}/vendor/three/build/inexistant.js`)).status, 404);
});

test('/api/etat : nœud, chaîne, hauteur, tête, file, horloge injectée', async (t) => {
  const { base } = await demarrer(t, { blocs: 3 });
  const e = await (await fetch(`${base}/api/etat`)).json();
  assert.equal(e.node, 'noeud-c');
  assert.equal(e.chaine, 'essai');
  assert.equal(e.height, 3);
  assert.equal(e.tip_hash, CHAINES['chaine-12'][3].hash);
  assert.equal(e.queue_size, 0);
  assert.equal(e.syncing, false);
  assert.equal(e.time, HEURE);
  assert.ok(e.dernier_evenement > 0, 'les blocs ajoutés ont produit des événements');
});

test('/api/chaine : messages dans l\'ordre de la chaîne, rang absolu n, ?depuis=', async (t) => {
  const { base } = await demarrer(t, { blocs: 12 });
  const attendus = CHAINES['chaine-12'].flatMap((b) => b.messages.map((m) => m.id));
  const c = await (await fetch(`${base}/api/chaine`)).json();
  assert.equal(c.total, attendus.length);
  assert.deepEqual(c.messages.map((m) => m.id), attendus);
  assert.deepEqual(c.messages.map((m) => m.n), attendus.map((_, i) => i));
  assert.ok(c.messages.every((m) => typeof m.content === 'string' && m.block_index >= 1));
  assert.deepEqual(c.file, []);

  const suite = await (await fetch(`${base}/api/chaine?depuis=2`)).json();
  assert.deepEqual(suite.messages.map((m) => m.id), attendus.slice(2));
  assert.equal(suite.messages[0].n, 2);
  assert.equal((await fetch(`${base}/api/chaine?depuis=-1`)).status, 400);
});

test('/api/messages/:id : un message connu, 404 sinon', async (t) => {
  const { base } = await demarrer(t, { blocs: 1 });
  const m = CHAINES['chaine-12'][1].messages[0];
  const r = await (await fetch(`${base}/api/messages/${m.id}`)).json();
  assert.equal(r.content, m.content);
  assert.equal(r.block_index, 1);
  const absent = await fetch(`${base}/api/messages/${'0'.repeat(64)}`);
  assert.equal(absent.status, 404);
  assert.equal((await absent.json()).error, 'NOT_FOUND');
});

test('SSE : rattrapage complet, puis reprise après Last-Event-ID sans rien perdre ni doubler', async (t) => {
  const { base, stockage } = await demarrer(t, { blocs: 2 });
  const tous = stockage.lireEvenements(0, 1000);
  assert.ok(tous.length >= 2);

  const debut = await lireSSE(`${base}/api/evenements`, tous.length);
  assert.deepEqual(debut.map((e) => e.id), tous.map((e) => e.id));
  // Les champs écrits par le nœud arrivent intacts (A1 ajoute values et values_source aux message_state).
  for (const [i, e] of tous.entries()) for (const [cle, v] of Object.entries(e.data)) assert.deepEqual(debut[i].data[cle], v);

  // Reconnexion après le premier : le navigateur renvoie Last-Event-ID.
  const reprise = await lireSSE(`${base}/api/evenements`, tous.length - 1, { 'Last-Event-ID': String(tous[0].id) });
  assert.deepEqual(reprise.map((e) => e.id), tous.slice(1).map((e) => e.id));
});

test('SSE : un événement écrit par le nœud après la connexion arrive dans les 500 ms', async (t) => {
  const { base, stockage, app } = await demarrer(t, { blocs: 0 });
  const dernier = stockage.lireEvenements(0, 1000).at(-1)?.id ?? 0;
  const lecture = lireSSE(`${base}/api/evenements?depuis=${dernier}`, 1);
  await new Promise((ok) => setTimeout(ok, 50));
  assert.equal(app.locals.nombreClients(), 1);
  stockage.ajouterBloc(CHAINES['chaine-12'][1], HEURE); // comme le ferait le nœud
  const [e] = await lecture;
  assert.ok(e.id > dernier);
  assert.equal(e.type, 'message_state');
});

test('POST /api/messages : transmis à l\'API interne du nœud, réponse relayée telle quelle', async (t) => {
  const appels = [];
  const faux = async (url, init) => {
    appels.push({ url, corps: JSON.parse(init.body), visiteur: init.headers['X-Visiteur'] });
    return new Response(JSON.stringify({ id: 'abc', state: 'en_attente' }), { status: 201, headers: { 'Content-Type': 'application/json' } });
  };
  const { base } = await demarrer(t, { fetch: faux });
  const r = await fetch(`${base}/api/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: 'Bonjour la mer', node: 'pirate' }) });
  assert.equal(r.status, 201);
  assert.deepEqual(await r.json(), { id: 'abc', state: 'en_attente' });
  assert.equal(appels.length, 1);
  assert.equal(appels[0].url, 'http://127.0.0.1:1/internal/messages');
  assert.deepEqual(appels[0].corps, { content: 'Bonjour la mer', confirme: false }, 'seuls content et confirme sont transmis');
  assert.match(appels[0].visiteur, /127\.0\.0\.1/, 'adresse du navigateur transmise pour le débit par visiteur');
});

test('POST /api/messages : un 429 du nœud garde son Retry-After', async (t) => {
  const faux = async () => new Response(JSON.stringify({ error: 'RATE_LIMIT' }), { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '7' } });
  const { base } = await demarrer(t, { fetch: faux });
  const r = await fetch(`${base}/api/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"content":"x"}' });
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '7');
});

test('POST /api/messages : 503 si le nœud ne répond pas, 400 sans content, 400 si JSON illisible, 413 si trop gros', async (t) => {
  const { base } = await demarrer(t, { fetch: async () => { throw new TypeError('fetch failed'); } });
  const poster = (body) => fetch(`${base}/api/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const r503 = await poster(JSON.stringify({ content: 'x' }));
  assert.equal(r503.status, 503);
  assert.equal((await r503.json()).error, 'NOEUD_INJOIGNABLE');
  assert.equal((await poster(JSON.stringify({ texte: 'x' }))).status, 400);
  const illisible = await poster('{pas du json');
  assert.equal(illisible.status, 400);
  assert.equal((await illisible.json()).error, 'MESSAGE_FORMAT');
  assert.equal((await poster(JSON.stringify({ content: 'x'.repeat(9000) }))).status, 413);
});

test('formatEvenementSSE : id, event et data sur une ligne chacun', () => {
  assert.equal(formatEvenementSSE({ id: 7, type: 'values_ready', data: { a: 'x\ny' } }), 'id: 7\nevent: values_ready\ndata: {"a":"x\\ny"}\n\n');
});

test('route inconnue : 404 en JSON', async (t) => {
  const { base } = await demarrer(t);
  const r = await fetch(`${base}/api/rien`);
  assert.equal(r.status, 404);
  assert.equal((await r.json()).error, 'NOT_FOUND');
});

test("A1 : valeurs pour l'œuvre, locales puis celles de l'IA dès que ai_results a une ligne ok", async (t) => {
  const { base, stockage } = await demarrer(t, { blocs: 2 });
  const [m1, m2] = [CHAINES['chaine-12'][1].messages[0], CHAINES['chaine-12'][2].messages[0]];
  const IA = { energie: 0.1, chaleur: 0.2, densite: 0.3, emotion: 'calme', masquer: false };
  stockage.db
    .prepare(`INSERT INTO ai_results (message_id, block_index, model_requested, model_used, "values", status, processed_at, prompt_version)
              VALUES (?, 2, 'm', 'm', ?, 'ok', ?, 'p2')`)
    .run(m2.id, JSON.stringify(IA), HEURE);

  const c = await (await fetch(`${base}/api/chaine`)).json();
  const [a, b] = c.messages;
  assert.equal(a.values_source, 'local');
  assert.deepEqual(Object.keys(a.values), ['energie', 'chaleur', 'densite', 'emotion', 'masquer']);
  assert.deepEqual(b, { ...b, values: IA, values_source: 'ia' });
  assert.deepEqual((await (await fetch(`${base}/api/messages/${m1.id}`)).json()).values, a.values, 'mêmes valeurs locales partout');

  // Un message_state d'un message dans un bloc porte ses valeurs ; un message en file n'en a pas.
  const evenements = await lireSSE(`${base}/api/evenements`, stockage.lireEvenements(0, 1000).length);
  const etat = evenements.find((e) => e.type === 'message_state' && e.data.id === m1.id && e.data.block_index === 1);
  assert.deepEqual([etat.data.values, etat.data.values_source], [a.values, 'local']);
});
