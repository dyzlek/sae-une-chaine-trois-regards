// P1 · Serveur de l'application (dossier §2 et §4), sous forme de fonction pour être testé.
//
// - Sert la page (app/public/) sur 127.0.0.1:3000 : le navigateur ne lit jamais la base.
// - Lit la base SQLite du nœud (N4) en lecture seule de fait : il n'écrit dans aucune table du nœud.
// - Relit la table `events` toutes les 500 ms (id > dernier lu) et pousse chaque événement en SSE,
//   avec son `id` : après une coupure, le navigateur renvoie `Last-Event-ID` et reprend sans rien perdre.
// - Transmet l'écriture d'un message à l'API interne du nœud (N8, 127.0.0.1:8081), sans la contourner.
//
// - Ajoute à chaque message entré dans un bloc ses valeurs pour l'œuvre (A1, D-048) : celles de l'IA
//   (`values_source: ia`) si `ai_results` a une ligne `ok`, sinon les valeurs locales (`local`, charte §2),
//   calculées à la volée, jamais écrites en base. Les événements `message_state` d'un message dans un bloc
//   les portent aussi : l'œuvre sculpte dès l'entrée dans le bloc (prévision), puis `values_ready` (observation).
//
// À venir : écran d'écriture (P2), masquage côté serveur (P3 : `content` retiré des messages masqués), légende (P5).

import express from 'express';
import { fileURLToPath } from 'node:url';
import { valeursLocales } from '../node/valeurs-locales.js';

export const INTERVALLE_EVENEMENTS_MS = 500; // dossier §4
export const BATTEMENT_SSE_MS = 15_000; // commentaire SSE pour garder la connexion ouverte
export const DELAI_API_INTERNE_MS = 3_000;
const LIMITE_EVENEMENTS = 200; // par lecture et par client
const LIMITE_MESSAGES = 500;

const DOSSIER_PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
const DOSSIER_POLICES = fileURLToPath(new URL('./fonts/', import.meta.url));
// Three.js servi depuis node_modules (O1, D-024, D-050) : ni CDN ni build. Seuls build/ et examples/jsm/ sont exposés.
const DOSSIER_THREE = fileURLToPath(new URL('.', import.meta.resolve('three'))); // …/three/build/
const DOSSIER_THREE_ADDONS = fileURLToPath(new URL('../examples/jsm/', import.meta.resolve('three')));

// Une ligne `messages` de la chaîne, telle que l'application la montre (rang absolu n : bible §6.1).
function versMessageApp(ligne, rang, valeurs) {
  return {
    n: rang,
    id: ligne.message.id,
    node: ligne.message.node,
    timestamp: ligne.message.timestamp,
    content: ligne.message.content,
    state: ligne.state,
    block_index: ligne.block_index,
    position: ligne.position,
    ...valeurs(ligne),
  };
}

// Dernier id d'événement demandé par le navigateur : en-tête Last-Event-ID (reconnexion automatique)
// ou ?depuis= (premier chargement d'une page qui a déjà lu la chaîne).
export function lireDernierId(req) {
  const brut = req.get('Last-Event-ID') ?? req.query.depuis ?? '0';
  const n = Number(brut);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

export function formatEvenementSSE(e) {
  return `id: ${e.id}\nevent: ${e.type}\ndata: ${JSON.stringify(e.data)}\n\n`;
}

/**
 * @param {object} options
 * @param {object} options.stockage   retour de ouvrirStockage (node/stockage.js)
 * @param {object} options.config     retour de lireConfig (node/config.js)
 * @param {{ maintenant(): number }} options.horloge  horloge injectable (N1)
 * @param {number} [options.intervalle]  relecture de `events` en ms
 * @param {typeof fetch} [options.fetch]  pour joindre l'API interne (remplaçable en test)
 * @param {string[][]} [options.interdits]  liste de mots (charte §4), pour `masquer` des valeurs locales
 */
export function creerApp({ stockage, config, horloge, intervalle = INTERVALLE_EVENEMENTS_MS, fetch: fetcher = fetch, interdits = [] }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8kb' }));

  const clients = new Set();

  // ---------- Valeurs pour l'œuvre (A1) ----------
  const resultatIA = stockage.db.prepare(
    "SELECT \"values\" FROM ai_results WHERE message_id = ? AND status = 'ok' ORDER BY id DESC LIMIT 1",
  );
  /** `{ values, values_source }` d'un message entré dans un bloc ; `null` tant qu'il attend dans la file. */
  function valeurs(ligne) {
    if (ligne?.block_index === null || ligne?.block_index === undefined) return { values: null, values_source: null };
    const ia = resultatIA.get(ligne.message.id);
    if (ia) return { values: JSON.parse(ia.values), values_source: 'ia' };
    return { values: valeursLocales(ligne.message.content, ligne.message.id, { interdits }), values_source: 'local' };
  }
  /** Un `message_state` d'un message dans un bloc reçoit ses valeurs ; les autres événements passent tels quels. */
  function enrichir(e) {
    if (e.type !== 'message_state' || e.data?.block_index === null || e.data?.block_index === undefined) return e;
    const ligne = stockage.lireMessage(e.data.id);
    return ligne ? { ...e, data: { ...e.data, ...valeurs(ligne) } } : e;
  }

  // ---------- Page ----------
  app.use(express.static(DOSSIER_PUBLIC, { index: 'index.html' }));
  app.get('/admin', (req, res) => res.sendFile('index.html', { root: DOSSIER_PUBLIC }));
  app.use('/fonts', express.static(DOSSIER_POLICES, { fallthrough: false })); // polices locales (D-028)
  app.use('/vendor/three/build', express.static(DOSSIER_THREE, { fallthrough: false })); // importmap « three » (O1)
  app.use('/vendor/three/addons', express.static(DOSSIER_THREE_ADDONS, { fallthrough: false })); // « three/addons/ »

  // ---------- État du nœud ----------
  app.get('/api/etat', (req, res) => {
    const h = stockage.hauteur();
    const tete = h >= 0 ? stockage.lireBloc(h) : null;
    res.json({
      node: config.nodeId,
      chaine: config.chaine,
      height: h,
      tip_hash: tete?.hash ?? null,
      queue_size: stockage.tailleFile(),
      syncing: stockage.lireEtat('syncing', false),
      dernier_evenement: dernierIdEvenement(),
      time: horloge.maintenant(),
    });
  });

  // ---------- Messages de la chaîne, dans l'ordre (rang absolu n) ----------
  app.get('/api/chaine', (req, res) => {
    const depuis = Number(req.query.depuis ?? 0);
    if (!Number.isSafeInteger(depuis) || depuis < 0) return res.status(400).json({ error: 'BAD_QUERY', detail: 'depuis invalide' });
    const messages = [];
    let rang = 0;
    for (const bloc of stockage.lireChaine()) {
      for (const m of bloc.messages) {
        if (rang >= depuis && messages.length < LIMITE_MESSAGES) messages.push(versMessageApp(stockage.lireMessage(m.id), rang, valeurs));
        rang++;
      }
    }
    res.json({ total: rang, messages, file: stockage.fileDAttente(LIMITE_MESSAGES).map((m) => ({ ...m, state: stockage.lireMessage(m.id)?.state })) });
  });

  app.get('/api/messages/:id', (req, res) => {
    const m = stockage.lireMessage(req.params.id);
    if (!m) return res.status(404).json({ error: 'NOT_FOUND', detail: 'message inconnu' });
    res.json({ id: m.message.id, node: m.message.node, timestamp: m.message.timestamp, content: m.message.content, state: m.state, block_index: m.block_index, position: m.position, ...valeurs(m) });
  });

  // ---------- Écrire un message : transmis à l'API interne du nœud (N8) ----------
  app.post('/api/messages', async (req, res) => {
    const content = typeof req.body?.content === 'string' ? req.body.content : null;
    if (content === null) return res.status(400).json({ error: 'MESSAGE_FORMAT', detail: 'champ content attendu' });
    const url = `http://127.0.0.1:${config.portInternal}/internal/messages`;
    try {
      const r = await fetcher(url, {
        method: 'POST',
        // X-Visiteur : l'adresse du navigateur, pour le débit par visiteur du nœud (N8, charte §4.1).
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Visiteur': req.socket.remoteAddress ?? 'inconnu' },
        // confirme : seconde confirmation après l'avertissement de détresse (409 CONFIRMATION_REQUIRED).
        body: JSON.stringify({ content, confirme: req.body.confirme === true }),
        signal: AbortSignal.timeout(DELAI_API_INTERNE_MS),
      });
      const corps = await r.json().catch(() => ({ error: 'INTERNAL', detail: 'réponse illisible du nœud' }));
      const attente = r.headers.get('retry-after'); // 429 du débit par visiteur (N8)
      if (attente) res.set('Retry-After', attente);
      res.status(r.status).json(corps);
    } catch {
      res.status(503).json({ error: 'NOEUD_INJOIGNABLE', detail: 'l\'API interne du nœud ne répond pas' });
    }
  });

  // ---------- Flux d'événements (SSE) ----------
  app.get('/api/evenements', (req, res) => {
    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.flushHeaders();
    res.write(`retry: 2000\n\n`);
    const client = { res, dernier: lireDernierId(req) };
    clients.add(client);
    envoyer(client); // rattrape tout de suite ce qui a été manqué
    req.on('close', () => clients.delete(client));
  });

  function dernierIdEvenement() {
    const r = stockage.db.prepare('SELECT MAX(id) AS id FROM events').get();
    return r.id ?? 0;
  }

  function envoyer(client) {
    let lus;
    do {
      lus = stockage.lireEvenements(client.dernier, LIMITE_EVENEMENTS);
      for (const e of lus) {
        client.res.write(formatEvenementSSE(enrichir(e)));
        client.dernier = e.id;
      }
    } while (lus.length === LIMITE_EVENEMENTS);
  }

  const minuterie = setInterval(() => {
    for (const c of clients) {
      try {
        envoyer(c);
      } catch (e) {
        c.res.end();
        clients.delete(c);
        console.error(`SSE : ${e.message}`);
      }
    }
  }, intervalle);
  const battement = setInterval(() => {
    for (const c of clients) c.res.write(': battement\n\n');
  }, BATTEMENT_SSE_MS);
  minuterie.unref();
  battement.unref();

  app.locals.arreter = () => {
    clearInterval(minuterie);
    clearInterval(battement);
    for (const c of clients) c.res.end();
    clients.clear();
  };
  app.locals.nombreClients = () => clients.size;

  // ---------- Erreurs ----------
  app.use((req, res) => res.status(404).json({ error: 'NOT_FOUND', detail: `${req.method} ${req.path}` }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'MESSAGE_FORMAT', detail: 'JSON illisible' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'TOO_LARGE', detail: '8 Ko au plus' });
    // Fichier absent d'un dossier statique en fallthrough: false (polices, three) : 404, pas une erreur du serveur.
    if (err.status === 404 || err.statusCode === 404) return res.status(404).json({ error: 'NOT_FOUND', detail: `${req.method} ${req.path}` });
    console.error(err);
    res.status(500).json({ error: 'INTERNAL', detail: 'erreur du serveur' });
  });

  return app;
}
