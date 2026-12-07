// T1 · Pilote « par appel de fonction » : un nœud de test en mémoire qui répond aux requêtes
// des vecteurs (spec v1.1 §10.2) avec les fonctions de N3, sans HTTP ni disque.
//
// Il ne remplace pas les routes de N5 : il sert à rejouer les vecteurs dès le lundi (palier 1,
// première moitié). Le même lanceur (tests/vecteurs.test.js) prendra un pilote HTTP quand les
// routes existeront ; un pilote n'a qu'à fournir creerNoeud(etatInitial) et noeud.requete(...).
//
// Ce qui est simulé (spec 6.2, 6.3) :
//   - ordre des refus de POST : 413, 503, (429 : S2), 400, puis les codes de 3.1 ou 3.2 ;
//   - 3.1.6 (message déjà connu → 200 known) après 3.1.1 à 3.1.5 et avant la fenêtre 3.1.7 ;
//   - bloc déjà connu → 200 known ; bloc accepté → ajouté à la chaîne, ses messages sortent de la file ;
//   - GET /status, /blocks, /messages/pending.
// Ce qui ne l'est pas : 429 (limites par pair, S2 selon le socle §10.0), le rattrapage, le réseau.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { RACINE_DEPOT, chargerChaine } from '../node/chaines-test.js';
import { horlogeFixe } from '../node/horloge.js';
import { formatBloc, validerBloc, validerMessage } from '../node/validite.js';

export const HEURE_SIMULEE = 1796889615000; // spec 10.2, heure par défaut
const TAILLE_MAX = { '/api/v1/messages': 8 * 1024, '/api/v1/blocks': 512 * 1024 }; // spec 8.2
const CODE_FORMAT = { '/api/v1/messages': 'MESSAGE_FORMAT', '/api/v1/blocks': 'BLOCK_FORMAT' };

const clesDeTest = JSON.parse(readFileSync(resolve(RACINE_DEPOT, 'tests/vectors/cles-de-test.json'), 'utf8')).noeuds;
export const CLES_TEST = Object.fromEntries(Object.entries(clesDeTest).map(([id, k]) => [id, k.cle_publique_base64]));

const reponse = (statut, corps) => ({ statut, corps });
const refus = (statut, error, detail = '') => reponse(statut, { error, detail });
const trierFile = (a, b) => a.timestamp - b.timestamp || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); // ordre de 2.2

/**
 * @param {object} etatInitial  `etat_initial` d'un vecteur : chaine, file_d_attente, heure_du_noeud, etat_du_noeud
 * @param {object} [options]
 * @param {string} [options.nodeId]  identifiant du nœud testé (noeud-c)
 */
export function creerNoeud(etatInitial = {}, { nodeId = 'noeud-c' } = {}) {
  const chaine = chargerChaine(etatInitial.chaine ?? 'genese');
  const file = new Map((etatInitial.file_d_attente ?? []).map((m) => [m.id, structuredClone(m)]));
  const horloge = horlogeFixe(etatInitial.heure_du_noeud ?? HEURE_SIMULEE);
  let syncing = etatInitial.etat_du_noeud === 'SYNCING';

  const idsDansLaChaine = () => new Set(chaine.flatMap((b) => b.messages.map((m) => m.id)));
  const tete = () => chaine.at(-1);

  function postMessage(m) {
    // 3.1.1 à 3.1.5 (sans fenêtre), puis 3.1.6, puis 3.1.7
    const e = validerMessage(m, { cles: CLES_TEST, origine: 'bloc' });
    if (e) return refus(e.statut, e.error, e.detail);
    if (file.has(m.id) || idsDansLaChaine().has(m.id)) return reponse(200, { status: 'known' });
    const f = validerMessage(m, { cles: CLES_TEST, heure: horloge.maintenant(), origine: 'post' });
    if (f) return refus(f.statut, f.error, f.detail);
    file.set(m.id, m);
    return reponse(201, { status: 'accepted' });
  }

  function postBloc(b) {
    const e = formatBloc(b);
    if (e) return refus(e.statut, e.error, e.detail);
    const meme = chaine[b.index];
    if (meme && meme.hash === b.hash) return reponse(200, { status: 'known' });
    const r = validerBloc(b, tete(), {
      cles: CLES_TEST,
      heure: horloge.maintenant(),
      post: true,
      idsDejaDansLaChaine: idsDansLaChaine(),
    });
    if (r) return refus(r.statut, r.error, r.detail);
    chaine.push(b);
    for (const m of b.messages) file.delete(m.id);
    return reponse(201, { status: 'accepted' });
  }

  function lireCorps(requete) {
    if (Object.hasOwn(requete, 'corps_brut')) return { texte: String(requete.corps_brut) };
    if (Object.hasOwn(requete, 'corps')) return { texte: JSON.stringify(requete.corps), objet: requete.corps };
    return { texte: '' };
  }

  return {
    horloge,
    get chaine() { return chaine; },
    get file() { return [...file.values()].sort(trierFile); },
    get syncing() { return syncing; },
    set syncing(v) { syncing = Boolean(v); },

    // Message reçu par GET /messages/pending chez un pair (6.4.3) : seule la borne future s'applique.
    recupererDepuisPair(m) {
      const e = validerMessage(m, { cles: CLES_TEST, heure: horloge.maintenant(), origine: 'pending' });
      if (e) return e;
      if (!file.has(m.id) && !idsDansLaChaine().has(m.id)) file.set(m.id, m);
      return null;
    },

    requete(req) {
      const { methode, chemin } = req;
      const [route, requeteTexte = ''] = chemin.split('?');
      const query = new URLSearchParams(requeteTexte);

      if (methode === 'GET' && route === '/api/v1/status') {
        return reponse(200, {
          version: 1,
          node: nodeId,
          height: tete().index,
          tip_hash: tete().hash,
          genesis_hash: chaine[0].hash,
          queue_size: file.size,
          time: horloge.maintenant(),
          syncing,
        });
      }
      if (methode === 'GET' && route === '/api/v1/blocks') {
        const from = Number(query.get('from'));
        const limit = query.has('limit') ? Number(query.get('limit')) : 20;
        if (!query.has('from') || !Number.isInteger(from) || from < 0) return refus(400, 'BAD_QUERY', 'from invalide');
        if (!Number.isInteger(limit) || limit < 1 || limit > 20) return refus(400, 'BAD_QUERY', 'limit hors bornes');
        return reponse(200, { blocks: chaine.slice(from, from + limit) });
      }
      if (methode === 'GET' && route === '/api/v1/messages/pending') {
        return reponse(200, { messages: this.file.slice(0, 50) });
      }
      if (methode === 'POST' && (route === '/api/v1/messages' || route === '/api/v1/blocks')) {
        const { texte, objet } = lireCorps(req);
        if (Buffer.byteLength(texte, 'utf8') > TAILLE_MAX[route]) return refus(413, 'TOO_LARGE');
        if (syncing) return refus(503, 'SYNCING');
        let lu = objet;
        if (lu === undefined) {
          try {
            lu = JSON.parse(texte);
          } catch {
            return refus(400, CODE_FORMAT[route], 'JSON illisible');
          }
        }
        return route === '/api/v1/messages' ? postMessage(lu) : postBloc(lu);
      }
      return refus(404, 'NOT_FOUND', `${methode} ${route}`);
    },
  };
}
