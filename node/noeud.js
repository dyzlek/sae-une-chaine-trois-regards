// Le cœur du nœud, sans HTTP : ce que font les routes (N5), la production par créneau et l'envoi aux
// pairs (N6), le sondage, le rattrapage, SYNCING et le choix de chaîne (N7). serveur.js ne fait que
// traduire HTTP ↔ ces fonctions ; index.js branche le tout.
//
// Tout passe par l'horloge injectée (N1) et le stockage (N4) ; la validité est celle de N3, la même
// pour ce qu'on reçoit et pour ce qu'on produit (spec 4.2, auto-vérification [B2]).

import { hashBloc, idMessage, messagesHash, signer, verifier } from './crypto.js';
import { appeler, DELAI_BLOCS_MS, DELAI_MS } from './reseau.js';
import { CLES_ETAT } from './stockage.js';
import {
  CRENEAU_MS,
  MESSAGES_PAR_BLOC_MAX,
  creneau,
  formatBloc,
  limitesContenu,
  producteurDu,
  validerBloc,
  validerChaine,
  validerMessage,
} from './validite.js';

// Spec 4.2, 6.4, 7, 8.2.
export const PRODUCTION_DEBUT_MS = 2000; // au plus tôt 2 s après le début du créneau
export const PRODUCTION_FIN_MS = 15_000; // signé avant la 15e seconde
export const ECART_HORLOGE_MAX_MS = 2000; // condition 8
export const SONDAGE_MS = 10_000;
export const ESSAIS_DEMARRAGE = 10; // 10 essais à 3 s d'intervalle (spec 7, étape 2)
export const ATTENTE_ESSAI_MS = 3000;
export const IGNORER_TETE_MS = 5 * 60_000;
export const LIENS_CASSES_MAX = 3;
export const PAGE_BLOCS = 20;
export const FILE_MAX = 1000;
export const PENDING_MAX = 50;
export const LIMITES_PAR_MINUTE = { messages: 40, blocks: 10 };
export const CONFIRMATION_BLOCS = 3; // spec 5.3, condition 1
export const CONFIRMATION_DELAI_MS = 60_000; // spec 5.3, condition 2

const reponse = (statut, corps) => ({ statut, corps });
const refus = (statut, error, detail = '') => ({ statut, corps: { error, detail } });

/** Une chaîne annoncée est-elle strictement meilleure que (hauteur, tête) ? (spec 5.1) */
export function estStrictementMeilleure(annonce, hauteur, tipHash) {
  return annonce.height > hauteur || (annonce.height === hauteur && annonce.tip_hash < tipHash);
}

/**
 * @param {object} o
 * @param {string} o.nodeId
 * @param {'essai' | 'reelle'} o.chaine
 * @param {Record<string, string>} o.cles clés publiques des trois nœuds
 * @param {string} o.graine notre graine privée (hex)
 * @param {object} o.stockage ouvrirStockage(...) (N4)
 * @param {{ maintenant(): number }} o.horloge
 * @param {{ id: string, hote: string, port: number }[]} o.pairs
 * @param {string} [o.adresseLocale] adresse source des requêtes (HOST_NODE)
 * @param {(adresse: string) => string} [o.identifier] adresse IP d'une requête → id du pair, ou `inconnu`
 * @param {Function} [o.client] appeler(...) de reseau.js (remplaçable en test)
 * @param {(ms: number) => Promise<void>} [o.attendre]
 * @param {{ info: Function, warn: Function }} [o.journal]
 */
export function creerNoeud(o) {
  const { nodeId, chaine, cles, graine, stockage, horloge } = o;
  const client = o.client ?? appeler;
  const attendre = o.attendre ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const journal = o.journal ?? { info: () => {}, warn: () => {} };
  let pairs = o.pairs ?? [];
  let adresseLocale = o.adresseLocale;

  // Table « adresse → identifiant » (spec 6.1, I3).
  let tableAdresses = new Map();
  const normaliser = (a) => String(a ?? '').replace(/^::ffff:/, '');
  const identifier = o.identifier ?? ((adresse) => tableAdresses.get(normaliser(adresse)) ?? 'inconnu');
  function majTableAdresses(table) {
    tableAdresses = new Map([...table].map(([a, id]) => [normaliser(a), id]));
  }
  majTableAdresses(pairs.map((p) => [p.hote, p.id]));

  const zero = stockage.lireBloc(0);
  let syncing = false;
  let rattrapageEnCours = null;
  let productionEnCours = false;
  let derniereModif = horloge.maintenant();
  const derniersStatuts = new Map(); // id → { status, ecart, heure } (dernier sondage)
  const fenetres = new Map(); // `${route}|${expediteur}` → horodatages des requêtes (spec 8.2, M6)
  const envoisEnCours = new Set();
  const injoignables = new Set(); // pairs muets au dernier sondage (peers_log, une ligne par passage)
  const minuteries = [];

  // ---------- Petits outils ----------

  const tete = () => stockage.tete();
  const hauteur = () => stockage.hauteur();

  function suivre(promesse) {
    envoisEnCours.add(promesse);
    promesse.finally(() => envoisEnCours.delete(promesse));
    return promesse;
  }

  function appelerPair(p, methode, chemin, corps, delai = DELAI_MS) {
    return client({ hote: p.hote, port: p.port, methode, chemin: `/api/v1${chemin}`, corps, delai, adresseLocale });
  }

  /** `peers_log` (dossier §4) : une erreur échangée avec un pair, gardée pour le débogage de la jonction. */
  function noterPair(pair, sens, route, statut, error, detail = '') {
    try {
      stockage.noterPair({ pair, sens, route, statut, error, detail }, horloge.maintenant());
    } catch (e) {
      journal.warn(`peers_log : ${e.message}`); // le journal ne doit jamais bloquer le nœud
    }
  }

  /** Envoi sans attente ni nouvelle tentative (spec 6.2, 7 : « échouent sans bruit »). */
  function envoyerAuxPairs(chemin, corps, sauf = null) {
    for (const p of pairs) {
      if (p.id === sauf) continue;
      suivre(
        appelerPair(p, 'POST', chemin, corps)
          .then((r) => {
            if (r.statut >= 400) {
              journal.warn(`envoi ${chemin} à ${p.id} : ${r.statut} ${r.corps?.error ?? ''}`);
              noterPair(p.id, 'envoi', `POST ${chemin}`, r.statut, String(r.corps?.error ?? 'HTTP'), r.corps?.detail ?? '');
            }
          })
          .catch((e) => {
            journal.info(`envoi ${chemin} à ${p.id} impossible : ${e.message}`);
            noterPair(p.id, 'envoi', `POST ${chemin}`, null, 'INJOIGNABLE', e.message);
          }),
      );
    }
  }

  /**
   * Spec 8.3 : `b` et un bloc de notre chaîne ont le même producer et le même créneau, des hash différents
   * et des signatures valides → les deux sont gardés comme preuve (`double_signatures`) et la console le
   * dit fort. On n'exclut personne : les six en parlent ensemble. Ne touche pas à la validation.
   * @returns {boolean} true si une double signature est constatée
   */
  function verifierDoubleSignature(b, source) {
    if (!Number.isSafeInteger(b?.timestamp) || typeof b.producer !== 'string' || !cles[b.producer]) return false;
    const cr = creneau(b.timestamp);
    const autres = stockage
      .blocsDuProducteurEntre(b.producer, cr * CRENEAU_MS, (cr + 1) * CRENEAU_MS - 1)
      .filter((a) => a.hash !== b.hash);
    if (autres.length === 0) return false;
    // Le bloc reçu doit être authentique : son hash recalculé et sa signature (les nôtres le sont déjà).
    if (hashBloc(b) !== b.hash || !verifier(cles[b.producer], b.hash, b.signature)) return false;
    for (const a of autres) {
      if (stockage.noterDoubleSignature(a, b, { creneau: cr, source }, horloge.maintenant())) {
        journal.warn(
          `DOUBLE SIGNATURE (spec 8.3) : ${b.producer} a signé deux blocs au créneau ${cr} ` +
            `(${a.hash.slice(0, 8)}… bloc ${a.index}, ${b.hash.slice(0, 8)}… bloc ${b.index}, vu via ${source}). ` +
            'Preuve gardée dans la table double_signatures : à signaler aux six.',
        );
      }
    }
    return true;
  }

  function tetesIgnorees() {
    const maintenant = horloge.maintenant();
    const t = stockage.lireEtat(CLES_ETAT.TETES_IGNOREES, {});
    return Object.fromEntries(Object.entries(t).filter(([, fin]) => fin > maintenant));
  }
  function ignorerTete(tipHash) {
    stockage.ecrireEtat(CLES_ETAT.TETES_IGNOREES, { ...tetesIgnorees(), [tipHash]: horloge.maintenant() + IGNORER_TETE_MS });
    journal.warn(`tête ${tipHash.slice(0, 8)}… ignorée 5 minutes`);
  }

  function definirSyncing(v) {
    syncing = v;
    stockage.ecrireEtat(CLES_ETAT.SYNCING, v);
  }

  function marquerChangement() {
    derniereModif = horloge.maintenant();
    const h = hauteur();
    if (h - CONFIRMATION_BLOCS >= 1) stockage.confirmerJusqua(h - CONFIRMATION_BLOCS, horloge.maintenant());
  }

  /** Spec 5.3, condition 2 : 60 s sans changement et tous les pairs joignables ont la même tête. */
  function confirmerSiStable(joignables) {
    const h = hauteur();
    if (h < 1 || joignables.length === 0) return;
    if (horloge.maintenant() - derniereModif < CONFIRMATION_DELAI_MS) return;
    const tip = tete().hash;
    if (joignables.every((j) => j.status.tip_hash === tip)) stockage.confirmerJusqua(h, horloge.maintenant());
  }

  /** Condition 8 (4.2) : à plus de 2 s de TOUS les pairs qui ont répondu au dernier sondage. */
  function horlogeFausse() {
    const mesures = [...derniersStatuts.values()];
    return mesures.length > 0 && mesures.every((m) => Math.abs(m.ecart) > ECART_HORLOGE_MAX_MS);
  }

  // ---------- Interroger les pairs (4.2 condition 4, 6.4.3, 7) ----------

  /**
   * GET /status sur chaque pair, en parallèle (3 s). Mesure l'écart d'horloge :
   * écart = time − (t_envoi + t_réception) / 2. Un pair au bloc zéro différent est ignoré (6.2).
   * @returns {Promise<{ pair: object, status: object, ecart: number }[]>} les pairs joignables
   */
  async function interrogerPairs() {
    const resultats = await Promise.all(
      pairs.map(async (p) => {
        const envoi = horloge.maintenant();
        const echec = (statut, error, detail) => {
          // Une ligne par passage à l'état « injoignable », pas une toutes les 10 s.
          if (!injoignables.has(p.id)) noterPair(p.id, 'sondage', 'GET /status', statut, error, detail);
          injoignables.add(p.id);
          return null;
        };
        try {
          const r = await appelerPair(p, 'GET', '/status');
          const reception = horloge.maintenant();
          if (r.statut !== 200 || !r.corps) return echec(r.statut, String(r.corps?.error ?? 'HTTP'), r.corps?.detail ?? '');
          if (r.corps.genesis_hash !== zero.hash) {
            journal.warn(`${p.id} : bloc zéro ${String(r.corps.genesis_hash).slice(0, 8)}… différent du nôtre, ignoré`);
            return echec(200, 'AUTRE_BLOC_ZERO', String(r.corps.genesis_hash));
          }
          if (injoignables.delete(p.id)) journal.info(`${p.id} répond de nouveau`);
          return { pair: p, status: r.corps, ecart: r.corps.time - (envoi + reception) / 2 };
        } catch (e) {
          return echec(null, 'INJOIGNABLE', e.message);
        }
      }),
    );
    const joignables = resultats.filter(Boolean);
    derniersStatuts.clear();
    for (const j of joignables) derniersStatuts.set(j.pair.id, { status: j.status, ecart: j.ecart, heure: horloge.maintenant() });
    stockage.ecrireEtat(
      CLES_ETAT.PAIRS,
      Object.fromEntries(joignables.map((j) => [j.pair.id, { height: j.status.height, tip_hash: j.status.tip_hash, ecart: Math.round(j.ecart), heure: horloge.maintenant() }])),
    );
    if (joignables.length && joignables.every((j) => Math.abs(j.ecart) > ECART_HORLOGE_MAX_MS)) {
      journal.warn(`horloge : à plus de 2 s de tous les pairs (${joignables.map((j) => `${j.pair.id} ${Math.round(j.ecart)} ms`).join(', ')}) : ni bloc ni message signé`);
    }
    return joignables;
  }

  /** Les pairs qui annoncent une chaîne strictement meilleure, hors têtes ignorées, la meilleure d'abord. */
  function meilleursQueMoi(joignables) {
    const ignorees = tetesIgnorees();
    const h = hauteur();
    const tip = tete().hash;
    return joignables
      .filter((j) => !Object.hasOwn(ignorees, j.status.tip_hash) && estStrictementMeilleure(j.status, h, tip))
      .sort((a, b) => (estStrictementMeilleure(a.status, b.status.height, b.status.tip_hash) ? -1 : 1));
  }

  // ---------- Routes de la spec (N5) ----------

  function status() {
    const t = tete();
    return {
      version: 1,
      node: nodeId,
      height: t.index,
      tip_hash: t.hash,
      genesis_hash: zero.hash,
      queue_size: stockage.tailleFile(),
      time: horloge.maintenant(),
      syncing,
    };
  }

  /** Étapes 2 et 3 de l'ordre des refus (6.2) : 503, puis 429. Compte la requête, refusée ou non (M6). */
  function refusAvantLecture(route, expediteur) {
    const maintenant = horloge.maintenant();
    const cle = `${route}|${expediteur}`;
    const fenetre = (fenetres.get(cle) ?? []).filter((t) => t > maintenant - 60_000);
    fenetre.push(maintenant);
    fenetres.set(cle, fenetre);
    if (syncing) return refus(503, 'SYNCING', 'rattrapage en cours');
    if (fenetre.length > LIMITES_PAR_MINUTE[route]) {
      const r = refus(429, 'RATE_LIMIT', `plus de ${LIMITES_PAR_MINUTE[route]} par minute depuis ${expediteur}`);
      r.retryAfter = Math.max(1, Math.ceil((fenetre[fenetre.length - LIMITES_PAR_MINUTE[route] - 1] + 60_000 - maintenant) / 1000));
      return r;
    }
    if (route === 'messages' && stockage.tailleFile() >= FILE_MAX) {
      const r = refus(429, 'RATE_LIMIT', 'file d\'attente pleine');
      r.retryAfter = 20;
      return r;
    }
    return null;
  }

  /** POST /messages, après 413, 503, 429 et la lecture du JSON. Ne retransmet jamais (6.4.1). */
  function recevoirMessage(m, expediteur = 'inconnu') {
    // 3.1.1 à 3.1.5, puis 3.1.6 (déjà connu), puis 3.1.7 (fenêtre de 60 s)
    const e = validerMessage(m, { cles, origine: 'bloc' });
    if (e) {
      journal.info(`message refusé de ${expediteur} : ${e.statut} ${e.error}`);
      noterPair(expediteur, 'reception', 'POST /messages', e.statut, e.error, e.detail);
      return refus(e.statut, e.error, e.detail);
    }
    if (stockage.estConnu(m.id)) return reponse(200, { status: 'known' });
    const f = validerMessage(m, { cles, heure: horloge.maintenant(), origine: 'post' });
    if (f) {
      journal.info(`message refusé de ${expediteur} : ${f.statut} ${f.error}`);
      noterPair(expediteur, 'reception', 'POST /messages', f.statut, f.error, f.detail);
      return refus(f.statut, f.error, f.detail);
    }
    stockage.ajouterEnFile(m, horloge.maintenant());
    return reponse(201, { status: 'accepted' });
  }

  /** POST /blocks, après 413, 503, 429 et la lecture du JSON (5.2). */
  function recevoirBloc(b, expediteur = 'inconnu') {
    const e = formatBloc(b);
    if (e) {
      noterPair(expediteur, 'reception', 'POST /blocks', e.statut, e.error, e.detail);
      return refus(e.statut, e.error, e.detail);
    }
    if (stockage.lireBloc(b.index)?.hash === b.hash) return reponse(200, { status: 'known' });
    verifierDoubleSignature(b, `POST /blocks de ${expediteur}`);
    const r = validerBloc(b, tete(), {
      cles,
      heure: horloge.maintenant(),
      post: true,
      idsDejaDansLaChaine: stockage.idsDansLaChaine(),
    });
    if (r) {
      journal.info(`bloc ${b.index} refusé de ${expediteur} : ${r.statut} ${r.error} (${r.detail})`);
      noterPair(expediteur, 'reception', 'POST /blocks', r.statut, r.error, r.detail);
      // Fourche ou retard (5.2, 3.4) : interroger les pairs et synchroniser si une chaîne est strictement meilleure.
      if (r.error === 'BAD_LINK') verifierPairs();
      return refus(r.statut, r.error, r.detail);
    }
    stockage.ajouterBloc(b, horloge.maintenant());
    marquerChangement();
    journal.info(`bloc ${b.index} de ${b.producer} accepté (reçu de ${expediteur}, ${b.messages.length} message(s))`);
    envoyerAuxPairs('/blocks', b, expediteur); // relais, sauf à celui qui vient de le donner (6.4.2)
    return reponse(201, { status: 'accepted' });
  }

  // ---------- Écrire un message (4.1, 6.4.1 ; appelé par l'API interne, N8) ----------

  /**
   * Fixe `timestamp` (strictement croissant, 2.1 M7), signe, met en file et envoie aux deux autres.
   * Le filtre avant signature (charte, N8) passe AVANT cet appel.
   * @returns {{ ok: true, message: object } | { ok: false, error: string, detail: string }}
   */
  function creerMessage(contenuBrut) {
    if (horlogeFausse()) return { ok: false, error: 'CLOCK_SKEW', detail: 'horloge à plus de 2 s de tous les pairs (4.2, condition 8)' };
    if (typeof contenuBrut !== 'string') return { ok: false, error: 'MESSAGE_FORMAT', detail: 'content doit être un texte' };
    const content = contenuBrut.normalize('NFC'); // M1 : le nœud d'origine met content en NFC
    const lim = limitesContenu(content);
    if (lim) return { ok: false, error: lim.error, detail: lim.detail };

    const maintenant = horloge.maintenant();
    const dernier = stockage.lireEtat(CLES_ETAT.DERNIER_TIMESTAMP_MESSAGE, 0);
    if (maintenant < dernier - 1000) {
      return { ok: false, error: 'CLOCK_BACKWARD', detail: 'horloge reculée de plus d\'1 s : on attend (2.1, M7)' };
    }
    const timestamp = Math.max(maintenant, dernier + 1);
    stockage.ecrireEtat(CLES_ETAT.DERNIER_TIMESTAMP_MESSAGE, timestamp); // avant de signer
    const id = idMessage({ node: nodeId, timestamp, content });
    const message = { version: 1, id, node: nodeId, timestamp, content, signature: signer(graine, id) };

    const auto = validerMessage(message, { cles, heure: horloge.maintenant(), origine: 'post' });
    if (auto) return { ok: false, error: auto.error, detail: `auto-vérification : ${auto.detail}` };
    stockage.ajouterEnFile(message, maintenant);
    journal.info(`message ${id.slice(0, 8)}… signé et mis en file`);
    envoyerAuxPairs('/messages', message);
    return { ok: true, message };
  }

  // ---------- Production par créneau (N6, spec 4.2) ----------

  /**
   * Une tentative de production. Appelée chaque seconde ; ne fait rien hors de notre créneau.
   * @returns {Promise<string>} ce qui s'est passé (`produit` ou la condition qui manque), pour les journaux et les tests
   */
  async function produire() {
    if (productionEnCours) return 'deja_en_cours';
    productionEnCours = true;
    try {
      return await tenterProduction();
    } finally {
      productionEnCours = false;
    }
  }

  function conditionsLocales(maintenant) {
    const cr = creneau(maintenant);
    const decalage = maintenant - cr * CRENEAU_MS;
    if (producteurDu(maintenant) !== nodeId) return 'pas_mon_creneau'; // 1
    if (decalage < PRODUCTION_DEBUT_MS) return 'trop_tot';
    if (decalage >= PRODUCTION_FIN_MS) return 'trop_tard';
    if (syncing) return 'syncing'; // 4 (partie locale)
    if (stockage.tailleFile() === 0) return 'file_vide'; // 2
    if (stockage.lireEtat(CLES_ETAT.DERNIER_CRENEAU_SIGNE, -1) >= cr) return 'deja_signe'; // 3
    const t = tete();
    if (t.producer === nodeId) return 'meme_producteur'; // 5
    if (cr <= creneau(t.timestamp)) return 'creneau_pas_apres_la_tete'; // 7 [B2]
    return null;
  }

  async function tenterProduction() {
    const avant = conditionsLocales(horloge.maintenant());
    if (avant) return avant;

    // 4 et 8 : au moins un pair répond, aucun n'est strictement meilleur, horloge d'accord avec au moins un.
    const joignables = await interrogerPairs();
    if (joignables.length === 0) return 'isole';
    if (meilleursQueMoi(joignables).length) {
      verifierPairs();
      return 'chaine_pas_a_jour';
    }
    if (horlogeFausse()) return 'horloge';

    // 6 : tout revérifier à l'heure de la signature (le sondage a pris du temps, un bloc a pu arriver).
    const maintenant = horloge.maintenant();
    const apres = conditionsLocales(maintenant);
    if (apres) return apres;

    const cr = creneau(maintenant);
    const precedent = tete();
    const messages = stockage.fileDAttente(MESSAGES_PAR_BLOC_MAX); // les plus anciens d'abord, ordre de 2.2
    stockage.ecrireEtat(CLES_ETAT.DERNIER_CRENEAU_SIGNE, cr); // 3 : sur disque AVANT de signer
    const corps = {
      version: 1,
      index: precedent.index + 1,
      timestamp: maintenant,
      previous_hash: precedent.hash,
      producer: nodeId,
      messages,
      messages_hash: messagesHash(messages),
    };
    const hash = hashBloc(corps);
    const bloc = { ...corps, hash, signature: signer(graine, hash) };

    // Auto-vérification [B2] : les règles 1 à 10 de 3.2, 9a et 9b comprises, comme pour un bloc reçu.
    const e = validerBloc(bloc, precedent, {
      cles,
      heure: horloge.maintenant(),
      post: true,
      idsDejaDansLaChaine: stockage.idsDansLaChaine(),
    });
    if (e) {
      journal.warn(`bloc ${bloc.index} NON ajouté (auto-vérification) : ${e.error} (${e.detail}) ; messages gardés en file`);
      return `auto_verification_${e.error}`;
    }
    stockage.ajouterBloc(bloc, maintenant);
    marquerChangement();
    journal.info(`bloc ${bloc.index} produit (créneau ${cr}, ${messages.length} message(s), ${hash.slice(0, 8)}…)`);
    envoyerAuxPairs('/blocks', bloc);
    return 'produit';
  }

  // ---------- Sondage, rattrapage, SYNCING (N7, spec 6.4.3, 7) ----------

  /** Récupère les files d'attente des pairs : seule la borne future de 3.1.7 s'applique (B1). */
  async function recupererFiles(joignables) {
    let ajoutes = 0;
    await Promise.all(
      joignables.map(async ({ pair }) => {
        try {
          const r = await appelerPair(pair, 'GET', '/messages/pending');
          if (r.statut !== 200 || !Array.isArray(r.corps?.messages)) return;
          for (const m of r.corps.messages.slice(0, PENDING_MAX)) {
            if (validerMessage(m, { cles, heure: horloge.maintenant(), origine: 'pending' })) continue; // sauté sans erreur
            if (stockage.estConnu(m.id)) continue;
            if (stockage.tailleFile() >= FILE_MAX) return; // 8.2 : il saute les suivants
            if (stockage.ajouterEnFile(m, horloge.maintenant())) ajoutes++;
          }
        } catch {
          /* pair muet : le prochain sondage réessaiera */
        }
      }),
    );
    if (ajoutes) journal.info(`${ajoutes} message(s) récupéré(s) dans la file des pairs`);
    return ajoutes;
  }

  /**
   * Télécharge la chaîne d'un pair par pages de 20, à part (méthode simple : depuis 1), et la valide
   * (3.3 : règles 1 à 8, 9a et 10). Recommence 3 fois au plus si un lien casse entre deux pages.
   * @returns {Promise<object[] | null>} la chaîne complète, ou null
   */
  async function telechargerChaine({ pair, status }) {
    for (let essai = 1; essai <= LIENS_CASSES_MAX; essai++) {
      const blocs = [zero];
      let lienCasse = false;
      while (blocs.length - 1 < status.height) {
        let r;
        try {
          r = await appelerPair(pair, 'GET', `/blocks?from=${blocs.length}&limit=${PAGE_BLOCS}`, undefined, DELAI_BLOCS_MS);
        } catch (e) {
          journal.warn(`rattrapage auprès de ${pair.id} : ${e.message}`);
          return null;
        }
        const page = r.corps?.blocks;
        if (r.statut !== 200 || !Array.isArray(page)) return null;
        if (page.length === 0) break;
        for (const b of page) {
          if (b?.index !== blocs.length || b?.previous_hash !== blocs.at(-1).hash) {
            lienCasse = true;
            break;
          }
          blocs.push(b);
        }
        if (lienCasse) break;
      }
      if (lienCasse) {
        journal.warn(`rattrapage auprès de ${pair.id} : lien cassé entre deux pages (essai ${essai}/${LIENS_CASSES_MAX})`);
        continue;
      }
      const e = validerChaine(blocs, { cles, heure: horloge.maintenant(), chaine });
      if (e) {
        journal.warn(`chaîne de ${pair.id} refusée au bloc ${e.index} : ${e.error} (${e.detail})`);
        noterPair(pair.id, 'reception', `GET /blocks (bloc ${e.index})`, e.statut, e.error, e.detail);
        return null;
      }
      return blocs;
    }
    return null;
  }

  /** Remplace notre chaîne en une fois par `blocs` si elle est strictement meilleure (5.1, 5.2). */
  function adopter(blocs, source) {
    const t = tete();
    const nouvelle = blocs.at(-1);
    if (!estStrictementMeilleure({ height: nouvelle.index, tip_hash: nouvelle.hash }, t.index, t.hash)) return false;
    let commun = 0;
    while (commun + 1 < blocs.length && stockage.lireBloc(commun + 1)?.hash === blocs[commun + 1].hash) commun++;
    // Avant de retirer nos blocs : un bloc de l'autre chaîne et un des nôtres signés au même créneau (8.3).
    for (const b of blocs.slice(commun + 1)) verifierDoubleSignature(b, `chaîne de ${source}`);
    const remis = stockage.remplacerDepuis(commun + 1, blocs.slice(commun + 1), horloge.maintenant());
    marquerChangement();
    journal.info(
      `chaîne de ${source} adoptée : hauteur ${t.index} → ${nouvelle.index}, à partir du bloc ${commun + 1}` +
        (remis.length ? `, ${remis.length} message(s) remis en file` : ''),
    );
    return true;
  }

  /**
   * Le rattrapage (spec 7, étapes 1 et 3 à 6) à partir de pairs déjà interrogés. Un seul à la fois.
   * @returns {Promise<boolean>} true si une autre chaîne a été adoptée
   */
  function rattraper(candidats, joignables) {
    if (rattrapageEnCours) return rattrapageEnCours;
    rattrapageEnCours = (async () => {
      definirSyncing(true);
      try {
        for (const c of candidats) {
          const blocs = await telechargerChaine(c);
          if (!blocs) {
            ignorerTete(c.status.tip_hash);
            continue;
          }
          if (adopter(blocs, c.pair.id)) {
            await recupererFiles(joignables);
            return true;
          }
        }
        return false;
      } finally {
        definirSyncing(false);
        rattrapageEnCours = null;
      }
    })();
    return rattrapageEnCours;
  }

  /** Un sondage (6.4.3) : statuts, rattrapage si besoin, files des pairs, confirmations. */
  async function sonder() {
    if (rattrapageEnCours) return rattrapageEnCours;
    const joignables = await interrogerPairs();
    const candidats = meilleursQueMoi(joignables);
    if (candidats.length) await rattraper(candidats, joignables);
    else await recupererFiles(joignables);
    confirmerSiStable(joignables);
    return joignables;
  }

  // Après un 409 BAD_LINK : vérifier les pairs tout de suite, une fois à la fois.
  let verificationEnAttente = null;
  function verifierPairs() {
    verificationEnAttente ??= suivre(sonder().catch((e) => journal.warn(`sondage : ${e.message}`))).finally(() => {
      verificationEnAttente = null;
    });
    return verificationEnAttente;
  }

  /**
   * Démarrage (spec 7) : SYNCING, puis GET /status sur les pairs. Si au moins un répond et qu'aucun
   * n'est strictement meilleur, sortie immédiate ; si aucun ne répond, 10 essais à 3 s d'intervalle.
   */
  async function rejoindre() {
    definirSyncing(true);
    try {
      for (let essai = 1; essai <= ESSAIS_DEMARRAGE; essai++) {
        const joignables = await interrogerPairs();
        if (joignables.length) {
          const candidats = meilleursQueMoi(joignables);
          if (candidats.length) await rattraper(candidats, joignables);
          else await recupererFiles(joignables);
          return joignables.length;
        }
        journal.info(`démarrage : aucun pair ne répond (essai ${essai}/${ESSAIS_DEMARRAGE})`);
        if (essai < ESSAIS_DEMARRAGE) await attendre(ATTENTE_ESSAI_MS);
      }
      journal.warn('démarrage : aucun pair joignable, on garde notre chaîne (pas de production tant qu\'on est isolé)');
      return 0;
    } finally {
      definirSyncing(false);
    }
  }

  /** Démarre la procédure de 7 puis les minuteries : production chaque seconde, sondage toutes les 10 s. */
  async function demarrer({ production = true, sondage = true } = {}) {
    await rejoindre();
    if (production) {
      minuteries.push(setInterval(() => produire().catch((e) => journal.warn(`production : ${e.message}`)), 1000));
    }
    if (sondage) minuteries.push(setInterval(() => sonder().catch((e) => journal.warn(`sondage : ${e.message}`)), SONDAGE_MS));
  }

  function arreter() {
    for (const m of minuteries) clearInterval(m);
    minuteries.length = 0;
  }

  return {
    // routes (N5)
    status,
    lireBlocs: (from, limit) => stockage.lireBlocs(from, Math.min(from + limit - 1, hauteur())),
    pending: () => stockage.fileDAttente(PENDING_MAX),
    refusAvantLecture,
    recevoirMessage,
    recevoirBloc,
    identifier,
    // écriture (API interne, N8)
    creerMessage,
    horlogeFausse,
    // production (N6)
    produire,
    // réseau (N7)
    sonder,
    rejoindre,
    demarrer,
    arreter,
    get syncing() {
      return syncing;
    },
    /** Pour les tests : syncing forcé (cas 36). */
    forcerSyncing: definirSyncing,
    definirPairs(nouveaux, { adresse } = {}) {
      pairs = nouveaux;
      if (adresse !== undefined) adresseLocale = adresse;
      majTableAdresses(pairs.map((p) => [p.hote, p.id]));
    },
    majTableAdresses,
    /** Attend la fin des envois en cours (tests, arrêt propre). */
    async attendreEnvois() {
      while (envoisEnCours.size) await Promise.allSettled([...envoisEnCours]);
    },
    stockage,
  };
}
