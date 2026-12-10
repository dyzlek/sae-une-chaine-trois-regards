// Client HTTP vers les pairs (spec §6). Sans dépendance : node:http, pour pouvoir choisir l'adresse
// SOURCE des requêtes (spec 6.1 : en test sur un seul PC, chaque nœud envoie depuis sa propre adresse
// 127.0.0.x, sinon les autres le comptent comme « inconnu »). fetch ne sait pas le faire.

import http from 'node:http';

/** Délais de la spec 6.2. */
export const DELAI_MS = 3000;
export const DELAI_BLOCS_MS = 10_000;
const REPONSE_MAX = 16 * 1024 * 1024; // 20 blocs de 512 Ko au pire, avec de la marge

/**
 * Une requête vers un pair. Rejette sur erreur réseau, délai dépassé ou réponse illisible.
 * @returns {Promise<{ statut: number, corps: any, entetes: object }>}
 */
export function appeler({ hote, port, methode = 'GET', chemin, corps, corpsBrut, delai = DELAI_MS, adresseLocale }) {
  return new Promise((resoudre, rejeter) => {
    // corpsBrut : texte envoyé tel quel (tests : JSON illisible, cas 27 et 36)
    const texte = corpsBrut !== undefined ? String(corpsBrut) : corps === undefined ? null : JSON.stringify(corps);
    const req = http.request(
      {
        host: hote,
        port,
        method: methode,
        path: chemin,
        localAddress: adresseLocale || undefined,
        headers: texte === null ? {} : { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(texte) },
        agent: false, // une connexion par requête : pas de socket gardée vers un pair qui a disparu
      },
      (res) => {
        const morceaux = [];
        let taille = 0;
        res.on('data', (c) => {
          taille += c.length;
          if (taille > REPONSE_MAX) req.destroy(new Error('réponse trop grosse'));
          else morceaux.push(c);
        });
        res.on('end', () => {
          const brut = Buffer.concat(morceaux).toString('utf8');
          try {
            resoudre({ statut: res.statusCode, corps: brut ? JSON.parse(brut) : null, entetes: res.headers });
          } catch {
            rejeter(new Error(`réponse illisible (${res.statusCode})`));
          }
        });
        res.on('error', rejeter);
      },
    );
    // Délai total, connexion comprise : req.setTimeout ne compte pas l'attente de connexion,
    // et un pair absent sur Tailscale ne répondait qu'après ~21 s (ETIMEDOUT du système), ce qui
    // faisait rater la fenêtre de production (2 à 15 s du créneau) à chaque créneau.
    const minuterie = setTimeout(() => req.destroy(new Error(`délai de ${delai} ms dépassé`)), delai);
    req.on('close', () => clearTimeout(minuterie));
    req.on('error', rejeter);
    if (texte !== null) req.write(texte);
    req.end();
  });
}
