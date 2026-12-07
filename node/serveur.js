// N5 · Les 5 routes de la spec §6.3, sur HTTP. Toute la logique est dans noeud.js : ici, on lit la
// requête, on applique l'ordre des refus de 6.2 et on écrit la réponse.
//
// Ordre des refus pour POST /blocks et POST /messages (6.2, M6) :
//   1. 413 TOO_LARGE (vérifié avant de lire le corps en entier) ;
//   2. 503 SYNCING ;   3. 429 RATE_LIMIT ;   (noeud.refusAvantLecture)
//   4. 400 (JSON illisible, MESSAGE_FORMAT, BLOCK_FORMAT) ;
//   5. les codes de validité de 3.1 ou 3.2.

import http from 'node:http';

export const TAILLE_MAX = { messages: 8 * 1024, blocks: 512 * 1024 }; // spec 8.2
const CODE_FORMAT = { messages: 'MESSAGE_FORMAT', blocks: 'BLOCK_FORMAT' };
const ENTIER = /^\d+$/;

function ecrire(res, statut, corps, entetes = {}) {
  const texte = JSON.stringify(corps);
  res.writeHead(statut, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(texte),
    ...entetes,
  });
  res.end(texte);
}
const erreur = (res, statut, error, detail = '', entetes) => ecrire(res, statut, { error, detail }, entetes);

/**
 * Lit le corps sans en garder plus de `max` octets. Au-delà (annoncé par Content-Length ou constaté),
 * le reste est lu et JETÉ au fil de l'eau, puis on répond 413 : répondre et fermer pendant que
 * l'expéditeur écrit encore lui donnerait une coupure (ECONNRESET sous Windows) au lieu du 413.
 * @returns {Promise<string | null>} null si trop gros
 */
export function lireCorps(req, max) {
  const annonce = Number(req.headers['content-length']);
  return new Promise((resoudre, rejeter) => {
    const morceaux = [];
    let taille = 0;
    let trop = Number.isFinite(annonce) && annonce > max;
    const garde = setTimeout(() => req.destroy(), 10_000); // un corps qui n'en finit pas
    req.on('data', (c) => {
      if (trop) return; // jeté
      taille += c.length;
      if (taille > max) {
        trop = true;
        morceaux.length = 0;
      } else morceaux.push(c);
    });
    req.on('end', () => {
      clearTimeout(garde);
      resoudre(trop ? null : Buffer.concat(morceaux).toString('utf8'));
    });
    req.on('error', (e) => {
      clearTimeout(garde);
      rejeter(e);
    });
  });
}

/**
 * @param {ReturnType<import('./noeud.js').creerNoeud>} noeud
 * @param {{ info: Function, warn: Function }} [journal]
 */
export function creerServeur(noeud, journal = { info: () => {}, warn: () => {} }) {
  async function traiter(req, res) {
    const url = new URL(req.url, 'http://noeud');
    const route = url.pathname;
    const expediteur = noeud.identifier(req.socket.remoteAddress);

    if (req.method === 'GET' && route === '/api/v1/status') return ecrire(res, 200, noeud.status());

    if (req.method === 'GET' && route === '/api/v1/blocks') {
      const from = url.searchParams.get('from');
      const limit = url.searchParams.get('limit') ?? '20';
      if (from === null || !ENTIER.test(from)) return erreur(res, 400, 'BAD_QUERY', 'from : entier ≥ 0 attendu');
      if (!ENTIER.test(limit) || Number(limit) < 1 || Number(limit) > 20) return erreur(res, 400, 'BAD_QUERY', 'limit hors bornes');
      return ecrire(res, 200, { blocks: noeud.lireBlocs(Number(from), Number(limit)) });
    }

    if (req.method === 'GET' && route === '/api/v1/messages/pending') return ecrire(res, 200, { messages: noeud.pending() });

    const type = req.method === 'POST' && { '/api/v1/messages': 'messages', '/api/v1/blocks': 'blocks' }[route];
    if (type) {
      const texte = await lireCorps(req, TAILLE_MAX[type]);
      if (texte === null) return erreur(res, 413, 'TOO_LARGE', `plus de ${TAILLE_MAX[type]} octets`);
      const avant = noeud.refusAvantLecture(type, expediteur);
      if (avant) {
        const entetes = avant.retryAfter ? { 'retry-after': String(avant.retryAfter) } : {};
        return ecrire(res, avant.statut, avant.corps, entetes);
      }
      let objet;
      try {
        objet = JSON.parse(texte);
      } catch {
        return erreur(res, 400, CODE_FORMAT[type], 'JSON illisible');
      }
      const r = type === 'messages' ? noeud.recevoirMessage(objet, expediteur) : noeud.recevoirBloc(objet, expediteur);
      return ecrire(res, r.statut, r.corps);
    }

    return erreur(res, 404, 'NOT_FOUND', `${req.method} ${route}`);
  }

  return http.createServer((req, res) => {
    traiter(req, res).catch((e) => {
      journal.warn(`erreur interne sur ${req.method} ${req.url} : ${e.stack ?? e.message}`);
      if (!res.headersSent) erreur(res, 500, 'INTERNAL');
      else res.destroy();
    });
  });
}
