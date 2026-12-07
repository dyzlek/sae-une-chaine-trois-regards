// N8 · API interne du nœud, sur 127.0.0.1:PORT_INTERNAL (dossier §2 et §3). Seul le serveur de
// l'application l'appelle : elle n'est jamais joignable depuis le tailnet.
//
// POST /internal/messages  { content, confirme? }   en-tête facultatif X-Visiteur
//   Ordre des refus :
//     1. 413 TOO_LARGE (plus de 8 Ko, comme la spec §8.2) ;
//     2. 429 RATE_LIMIT : 5 envois par 10 s et par visiteur (charte §4.1), avec Retry-After ;
//     3. 400 MESSAGE_FORMAT : JSON illisible, content absent ou pas un texte ;
//     4. filtre avant signature (node/filtre.js) : 422 PERSONAL_DATA, 422 FORBIDDEN_WORD,
//        409 CONFIRMATION_REQUIRED (détresse : renvoyer avec confirme: true) ;
//     5. le nœud (noeud.creerMessage) : 422 MESSAGE_LIMITS (spec §2.1), 503 CLOCK_SKEW, 503 CLOCK_BACKWARD.
//   Réussite : 201 { id, node, timestamp, state: 'en_attente' } ; le message est signé, en file et
//   envoyé aux deux autres nœuds.
//   Chaque refus porte `message`, le texte à montrer au visiteur (charte §4.1).

import http from 'node:http';
import { DEBIT_VISITEUR, TEXTES, creerLimiteur, filtrerContenu } from './filtre.js';
import { TAILLE_MAX, lireCorps } from './serveur.js';

const STATUT_NOEUD = { MESSAGE_FORMAT: 400, MESSAGE_LIMITS: 422, CLOCK_SKEW: 503, CLOCK_BACKWARD: 503 };

function ecrire(res, statut, corps, entetes = {}) {
  const texte = JSON.stringify(corps);
  res.writeHead(statut, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(texte), ...entetes });
  res.end(texte);
}
const refus = (res, statut, error, detail, entetes) => ecrire(res, statut, { error, detail, ...(TEXTES[error] && { message: TEXTES[error] }) }, entetes);

/**
 * @param {ReturnType<import('./noeud.js').creerNoeud>} noeud
 * @param {object} o
 * @param {{ maintenant(): number }} o.horloge
 * @param {string[][]} o.interdits   liste des mots interdits (filtre.chargerListe)
 * @param {string[][]} o.detresse    liste des mots de détresse
 * @param {{ info: Function, warn: Function }} [o.journal]
 * @param {{ max: number, fenetreMs: number }} [o.debit]
 */
export function creerApiInterne(noeud, { horloge, interdits, detresse, journal = { info: () => {}, warn: () => {} }, debit = DEBIT_VISITEUR }) {
  const limiteur = creerLimiteur({ horloge, ...debit });

  async function traiter(req, res) {
    const route = new URL(req.url, 'http://interne').pathname;
    if (!(req.method === 'POST' && route === '/internal/messages')) return refus(res, 404, 'NOT_FOUND', `${req.method} ${route}`);

    const texte = await lireCorps(req, TAILLE_MAX.messages);
    if (texte === null) return refus(res, 413, 'TOO_LARGE', `plus de ${TAILLE_MAX.messages} octets`);

    // Le serveur de l'application transmet l'adresse du navigateur ; l'API n'écoute que 127.0.0.1,
    // donc l'en-tête ne vient que de notre propre machine.
    const visiteur = String(req.headers['x-visiteur'] ?? req.socket.remoteAddress).slice(0, 100);
    const attente = limiteur.essayer(visiteur);
    if (attente) return refus(res, 429, 'RATE_LIMIT', `${debit.max} envois par ${debit.fenetreMs / 1000} s`, { 'retry-after': String(attente) });

    let corps;
    try {
      corps = JSON.parse(texte);
    } catch {
      return refus(res, 400, 'MESSAGE_FORMAT', 'JSON illisible');
    }
    if (typeof corps?.content !== 'string') return refus(res, 400, 'MESSAGE_FORMAT', 'champ content (texte) attendu');

    const filtre = filtrerContenu(corps.content, { interdits, detresse, confirme: corps.confirme === true });
    if (filtre) {
      journal.info(`message refusé avant signature : ${filtre.error}`); // jamais le texte dans les journaux
      return refus(res, filtre.statut, filtre.error, filtre.detail);
    }

    const r = noeud.creerMessage(corps.content);
    if (!r.ok) return refus(res, STATUT_NOEUD[r.error] ?? 500, r.error, r.detail);
    const { id, node, timestamp } = r.message;
    return ecrire(res, 201, { id, node, timestamp, state: 'en_attente' });
  }

  return http.createServer((req, res) => {
    traiter(req, res).catch((e) => {
      journal.warn(`API interne, erreur sur ${req.method} ${req.url} : ${e.stack ?? e.message}`);
      if (!res.headersSent) refus(res, 500, 'INTERNAL', 'erreur du nœud');
      else res.destroy();
    });
  });
}
