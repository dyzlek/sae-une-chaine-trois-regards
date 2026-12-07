// N4 · Stockage SQLite en mode WAL (dossier §4, spec §7 : « un nœud doit garder sa chaîne et sa file
// d'attente sur disque »).
//
// Un fichier par chaîne (DB_PATH, D-036), partagé par les trois processus : le nœud écrit `blocks`,
// `messages`, `node_state` et `events` ; le worker IA écrit `ai_results` (et des `events`) ; l'application lit.
// Ce module ne valide rien : la validité (N3) se vérifie AVANT d'appeler `ajouterBloc` ou `ajouterEnFile`.
// Il refuse seulement ce qui casserait la base (un bloc qui ne suit pas la tête, un mauvais bloc zéro).
// L'heure arrive toujours en paramètre (horloge injectable, N1) : jamais de Date.now() ici.

import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/** États d'un message (dossier §3). */
export const ETATS = Object.freeze({
  EN_ATTENTE: 'en_attente',
  DANS_UN_BLOC: 'dans_un_bloc',
  CONFIRME: 'confirme',
  REMIS_EN_ATTENTE: 'remis_en_attente',
});

/** Clés de `node_state` (dossier §4). Valeurs stockées en JSON. */
export const CLES_ETAT = Object.freeze({
  DERNIER_CRENEAU_SIGNE: 'dernier_creneau_signe', // écrit AVANT de signer (spec 4.2)
  DERNIER_TIMESTAMP_MESSAGE: 'dernier_timestamp_message', // strictement croissant (spec 2.1, M7)
  SYNCING: 'syncing', // true pendant un rattrapage (spec 7)
  TETES_IGNOREES: 'tetes_ignorees', // { tip_hash: fin de l'ignorance en ms } (spec 7)
  PAIRS: 'pairs', // { id: { dernier_status, ecart_horloge, ip } } (spec 4.2, 6.1, 6.4)
});

/** Délai d'attente d'un verrou (dossier §4 : trois processus, transactions courtes). */
export const BUSY_TIMEOUT_MS = 5000;

// Version du schéma (PRAGMA user_version). Une migration = un numéro de plus, jamais de modification d'une ancienne.
const MIGRATIONS = [
  // 1 · tables du nœud (N4)
  `
  CREATE TABLE blocks (
    idx           INTEGER PRIMARY KEY CHECK (idx >= 0),
    version       INTEGER NOT NULL,
    timestamp     INTEGER NOT NULL,
    previous_hash TEXT    NOT NULL,
    producer      TEXT    NOT NULL,
    messages_hash TEXT    NOT NULL,
    hash          TEXT    NOT NULL UNIQUE,
    signature     TEXT    NOT NULL
  );

  CREATE TABLE messages (
    id          TEXT    PRIMARY KEY,
    version     INTEGER NOT NULL,
    node        TEXT    NOT NULL,
    timestamp   INTEGER NOT NULL,
    content     TEXT    NOT NULL,
    signature   TEXT    NOT NULL,
    block_index INTEGER REFERENCES blocks(idx),
    position    INTEGER,
    state       TEXT    NOT NULL CHECK (state IN ('en_attente', 'dans_un_bloc', 'confirme', 'remis_en_attente')),
    received_at INTEGER NOT NULL,
    CHECK ((block_index IS NULL) = (position IS NULL)),
    UNIQUE (block_index, position)
  );
  -- La file d'attente, dans l'ordre de la spec 2.2 (timestamp, puis id).
  CREATE INDEX messages_file ON messages (timestamp, id) WHERE block_index IS NULL;

  CREATE TABLE node_state (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- Lu toutes les 500 ms par le serveur de l'application (id > dernier lu), poussé en SSE (dossier §4).
  CREATE TABLE events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    type       TEXT    NOT NULL,
    data       TEXT    NOT NULL,
    created_at INTEGER NOT NULL
  );
  `,
  // 2 · trace de l'IA (A2a, dossier §4, spec §9) : une ligne par tentative, rattachée à l'id du message.
  // `values` est vide (NULL) si la tentative a échoué ; `block_index` suit le message après une fourche (I1).
  `
  CREATE TABLE ai_results (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id      TEXT    NOT NULL,
    block_index     INTEGER,
    model_requested TEXT    NOT NULL,
    model_used      TEXT,
    "values"        TEXT,
    status          TEXT    NOT NULL CHECK (status IN ('ok', 'timeout', 'invalid_format', 'refused')),
    processed_at    INTEGER NOT NULL,
    prompt_version  TEXT    NOT NULL,
    raw_response    TEXT,
    CHECK ((status = 'ok') = ("values" IS NOT NULL))
  );
  CREATE INDEX ai_results_message ON ai_results (message_id);
  -- Un message ne passe qu'une fois AVEC SUCCÈS par l'IA (dossier §5).
  CREATE UNIQUE INDEX ai_results_ok ON ai_results (message_id) WHERE status = 'ok';
  `,
  // 3 · journal des pairs et preuves de double signature (dossier §4, spec 8.3)
  `
  -- Erreurs échangées avec les pairs, pour comprendre une jonction qui échoue (dossier §4).
  --   sens = 'envoi'    : un pair a refusé ce que nous lui envoyions, ou ne répondait pas ;
  --          'reception': nous avons refusé ce qu'un pair nous envoyait ;
  --          'sondage'  : un pair est devenu injoignable au sondage (une ligne par passage, pas toutes les 10 s).
  CREATE TABLE peers_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    pair       TEXT    NOT NULL,
    sens       TEXT    NOT NULL CHECK (sens IN ('envoi', 'reception', 'sondage')),
    route      TEXT    NOT NULL,
    statut     INTEGER,
    error      TEXT    NOT NULL,
    detail     TEXT    NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  -- Spec 8.3 : même producer, même créneau, hash différents, signatures valides. Les deux blocs complets
  -- sont gardés comme preuve (hash_a < hash_b, pour ne garder qu'une fois chaque paire).
  CREATE TABLE double_signatures (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    producer TEXT    NOT NULL,
    creneau  INTEGER NOT NULL,
    hash_a   TEXT    NOT NULL,
    hash_b   TEXT    NOT NULL,
    bloc_a   TEXT    NOT NULL,
    bloc_b   TEXT    NOT NULL,
    source   TEXT    NOT NULL,
    vu_le    INTEGER NOT NULL,
    UNIQUE (hash_a, hash_b)
  );
  `,
  // 4 · tentatives de l'IA (A3, A4) : de quel lot, quel essai (1 ou 2, un seul nouvel essai), retraitement ou non
  `
  ALTER TABLE ai_results ADD COLUMN lot TEXT;
  ALTER TABLE ai_results ADD COLUMN lot_taille INTEGER;
  ALTER TABLE ai_results ADD COLUMN essai INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE ai_results ADD COLUMN retraitement INTEGER NOT NULL DEFAULT 0;
  `,
];

// Transaction IMMEDIATE : le nœud et le worker peuvent ouvrir la base au même moment ; le second attend
// le verrou (busy_timeout) puis relit la version au lieu de rejouer une migration déjà faite.
function migrer(db) {
  db.transaction(() => {
    const version = db.pragma('user_version', { simple: true });
    if (version > MIGRATIONS.length) {
      throw new Error(`base en version ${version}, ce code ne connaît que ${MIGRATIONS.length} : code trop ancien ?`);
    }
    for (let v = version; v < MIGRATIONS.length; v++) db.exec(MIGRATIONS[v]);
    if (version < MIGRATIONS.length) db.pragma(`user_version = ${MIGRATIONS.length}`);
  }).immediate();
}

// Les objets de la spec, champs dans l'ordre de 2.1 et 2.2 : GET /blocks renvoie exactement ce qui a été reçu.
const versMessage = (r) => ({
  version: r.version,
  id: r.id,
  node: r.node,
  timestamp: r.timestamp,
  content: r.content,
  signature: r.signature,
});

/**
 * Ouvre (ou crée) la base d'un nœud.
 * @param {string} chemin fichier SQLite (`DB_PATH`), ou `:memory:` pour les tests
 * @param {object} [options]
 * @param {object} [options.blocZero] bloc zéro attendu (`blocZero(chaine, cles)` de crypto.js) : écrit si la base
 *   est vide, comparé sinon. Une base d'une autre chaîne (essai ↔ réelle) est refusée.
 */
export function ouvrirStockage(chemin, { blocZero } = {}) {
  if (chemin !== ':memory:') mkdirSync(dirname(chemin), { recursive: true });
  const db = new Database(chemin);
  db.pragma('journal_mode = WAL'); // lecteurs et écrivain en même temps, trois processus (dossier §4)
  db.pragma(`busy_timeout = ${BUSY_TIMEOUT_MS}`);
  db.pragma('synchronous = NORMAL'); // sûr en WAL : on peut perdre la dernière transaction sur coupure de courant, jamais corrompre
  db.pragma('foreign_keys = ON');
  migrer(db);

  const r = {
    hauteur: db.prepare('SELECT MAX(idx) AS h FROM blocks'),
    entete: db.prepare('SELECT * FROM blocks WHERE idx = ?'),
    entetes: db.prepare('SELECT * FROM blocks WHERE idx BETWEEN ? AND ? ORDER BY idx'),
    messagesDuBloc: db.prepare('SELECT * FROM messages WHERE block_index = ? ORDER BY position'),
    messagesDesBlocs: db.prepare('SELECT * FROM messages WHERE block_index BETWEEN ? AND ? ORDER BY block_index, position'),
    insererBloc: db.prepare(`INSERT INTO blocks (idx, version, timestamp, previous_hash, producer, messages_hash, hash, signature)
      VALUES (@index, @version, @timestamp, @previous_hash, @producer, @messages_hash, @hash, @signature)`),
    placerMessage: db.prepare(`INSERT INTO messages (id, version, node, timestamp, content, signature, block_index, position, state, received_at)
      VALUES (@id, @version, @node, @timestamp, @content, @signature, @block_index, @position, 'dans_un_bloc', @received_at)
      ON CONFLICT (id) DO UPDATE SET block_index = excluded.block_index, position = excluded.position,
        signature = excluded.signature, state = 'dans_un_bloc'`),
    mettreEnFile: db.prepare(`INSERT OR IGNORE INTO messages (id, version, node, timestamp, content, signature, block_index, position, state, received_at)
      VALUES (@id, @version, @node, @timestamp, @content, @signature, NULL, NULL, 'en_attente', @received_at)`),
    file: db.prepare('SELECT * FROM messages WHERE block_index IS NULL ORDER BY timestamp, id LIMIT ?'),
    tailleFile: db.prepare('SELECT COUNT(*) AS n FROM messages WHERE block_index IS NULL'),
    message: db.prepare('SELECT * FROM messages WHERE id = ?'),
    dansLaChaineAvant: db.prepare('SELECT 1 FROM messages WHERE id = ? AND block_index < ?'),
    sortirDesBlocs: db.prepare(`UPDATE messages SET block_index = NULL, position = NULL, state = 'remis_en_attente'
      WHERE block_index >= ? RETURNING id`),
    supprimerBlocs: db.prepare('DELETE FROM blocks WHERE idx >= ?'),
    suivreIA: db.prepare('UPDATE ai_results SET block_index = ? WHERE message_id = ?'),
    confirmer: db.prepare(`UPDATE messages SET state = 'confirme' WHERE block_index <= ? AND state = 'dans_un_bloc' RETURNING id`),
    retirer: db.prepare('DELETE FROM messages WHERE id = ? AND block_index IS NULL'),
    lireEtat: db.prepare('SELECT value FROM node_state WHERE key = ?'),
    ecrireEtat: db.prepare('INSERT INTO node_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'),
    evenement: db.prepare('INSERT INTO events (type, data, created_at) VALUES (?, ?, ?)'),
    evenements: db.prepare('SELECT * FROM events WHERE id > ? ORDER BY id LIMIT ?'),
    duProducteurEntre: db.prepare('SELECT idx FROM blocks WHERE producer = ? AND timestamp BETWEEN ? AND ? ORDER BY idx'),
    noterPair: db.prepare(`INSERT INTO peers_log (pair, sens, route, statut, error, detail, created_at)
      VALUES (@pair, @sens, @route, @statut, @error, @detail, @created_at)`),
    journalPairs: db.prepare('SELECT * FROM peers_log ORDER BY id DESC LIMIT ?'),
    doubleSignature: db.prepare(`INSERT OR IGNORE INTO double_signatures (producer, creneau, hash_a, hash_b, bloc_a, bloc_b, source, vu_le)
      VALUES (@producer, @creneau, @hash_a, @hash_b, @bloc_a, @bloc_b, @source, @vu_le)`),
    doublesSignatures: db.prepare('SELECT * FROM double_signatures ORDER BY id'),
  };

  const evenement = (type, data, heure) => r.evenement.run(type, JSON.stringify(data), heure);

  function hauteur() {
    return r.hauteur.get().h ?? -1;
  }

  function assembler(entete, messages) {
    return {
      version: entete.version,
      index: entete.idx,
      timestamp: entete.timestamp,
      previous_hash: entete.previous_hash,
      producer: entete.producer,
      messages: messages.map(versMessage),
      messages_hash: entete.messages_hash,
      hash: entete.hash,
      signature: entete.signature,
    };
  }

  /** Le bloc `index`, complet (comme reçu), ou `null`. */
  function lireBloc(index) {
    const e = r.entete.get(index);
    return e ? assembler(e, r.messagesDuBloc.all(index)) : null;
  }

  /** Les blocs de `depuis` à `jusqua` inclus (pour GET /blocks, N5), en deux requêtes. */
  function lireBlocs(depuis = 0, jusqua = hauteur()) {
    const entetes = r.entetes.all(depuis, jusqua);
    const parBloc = new Map(entetes.map((e) => [e.idx, []]));
    for (const m of r.messagesDesBlocs.all(depuis, jusqua)) parBloc.get(m.block_index).push(m);
    return entetes.map((e) => assembler(e, parBloc.get(e.idx)));
  }

  // Écrit un bloc qui suit la tête actuelle. Appelée dans une transaction.
  function ecrireBloc(bloc, heure) {
    const h = hauteur();
    const tete = h >= 0 ? r.entete.get(h) : null;
    const suit = tete ? bloc.index === h + 1 && bloc.previous_hash === tete.hash : bloc.index === 0;
    if (!suit) throw new Error(`bloc ${bloc.index} : ne suit pas la tête (hauteur ${h})`);
    r.insererBloc.run(bloc);
    bloc.messages.forEach((m, position) => {
      r.placerMessage.run({ ...m, block_index: bloc.index, position, received_at: heure });
      r.suivreIA.run(bloc.index, m.id); // les valeurs de l'IA suivent le message dans son nouveau bloc (spec §9, I1)
      evenement('message_state', { id: m.id, state: ETATS.DANS_UN_BLOC, block_index: bloc.index }, heure);
    });
  }

  const ajouterBlocTx = db.transaction(ecrireBloc);

  const remplacerTx = db.transaction((depuis, blocs, heure) => {
    if (depuis < 1) throw new Error('le bloc zéro ne se remplace jamais');
    if (depuis > hauteur() + 1) throw new Error(`remplacer depuis ${depuis} : la chaîne s'arrête à ${hauteur()}`);
    const sortis = r.sortirDesBlocs.all(depuis).map((x) => x.id);
    r.supprimerBlocs.run(depuis);
    for (const b of blocs) ecrireBloc(b, heure);
    // Ceux qui ne sont pas revenus dans un bloc restent dans la file (spec 5.2, dossier §3 étape 9).
    const remis = sortis.filter((id) => r.message.get(id).block_index === null);
    for (const id of remis) {
      r.suivreIA.run(null, id); // plus dans un bloc : la position dans l'œuvre se relira dans la chaîne
      evenement('message_state', { id, state: ETATS.REMIS_EN_ATTENTE }, heure);
    }
    evenement('chain_reorganized', { depuis }, heure);
    return remis;
  });

  const mettreEnFileTx = db.transaction((message, heure) => {
    const nouveau = r.mettreEnFile.run({ ...message, received_at: heure }).changes === 1;
    if (nouveau) evenement('message_state', { id: message.id, state: ETATS.EN_ATTENTE }, heure);
    return nouveau;
  });

  const confirmerTx = db.transaction((jusqua, heure) => {
    const ids = r.confirmer.all(jusqua).map((x) => x.id);
    for (const id of ids) evenement('message_state', { id, state: ETATS.CONFIRME }, heure);
    return ids;
  });

  // Bloc zéro : écrit dans une base vide, comparé sinon.
  if (blocZero) {
    const present = r.entete.get(0);
    if (!present) ajouterBlocTx(blocZero, blocZero.timestamp);
    else if (present.hash !== blocZero.hash) {
      db.close();
      throw new Error(
        `${chemin} : bloc zéro ${present.hash.slice(0, 8)}…, attendu ${blocZero.hash.slice(0, 8)}… (base d'une autre chaîne ?)`,
      );
    }
  }

  return {
    /** L'objet better-sqlite3, pour les autres tables (worker, application). */
    db,

    /** Index du dernier bloc, -1 si la base est vide. */
    hauteur,
    /** Le dernier bloc, complet. */
    tete: () => lireBloc(hauteur()),
    lireBloc,
    lireBlocs,
    /** Toute la chaîne, bloc zéro compris. */
    lireChaine: () => lireBlocs(0, hauteur()),

    /**
     * Ajoute un bloc DÉJÀ VALIDÉ (N3) au bout de la chaîne, en une transaction : le bloc, ses messages
     * (sortis de la file s'ils y étaient) et un événement `message_state` par message.
     * @throws si le bloc ne suit pas la tête (rien n'est écrit)
     */
    ajouterBloc: (bloc, heure) => ajouterBlocTx(bloc, heure),

    /**
     * Fourche (spec 5.2) : remplace les blocs à partir de `depuis` par `blocs` (déjà validés), en une transaction.
     * Les messages des blocs retirés qui ne sont pas dans les nouveaux repartent en file (`remis_en_attente`).
     * @returns {string[]} les ids remis en file
     */
    remplacerDepuis: (depuis, blocs, heure) => remplacerTx(depuis, blocs, heure),

    /**
     * Met un message DÉJÀ VALIDÉ en file d'attente.
     * @returns {boolean} true s'il est nouveau, false s'il était déjà connu (file ou chaîne : `200 known`, spec 3.1.6)
     */
    ajouterEnFile: (message, heure) => mettreEnFileTx(message, heure),

    /** La file d'attente, dans l'ordre de la spec 2.2 (timestamp, puis id). */
    fileDAttente: (limite = 1000) => r.file.all(limite).map(versMessage),
    tailleFile: () => r.tailleFile.get().n,
    /** Retire un message de la file (il ne touche jamais un message d'un bloc). */
    retirerDeLaFile: (id) => r.retirer.run(id).changes === 1,

    /** Le message et son état (`{ message, state, block_index, position }`), ou `null`. */
    lireMessage(id) {
      const m = r.message.get(id);
      return m ? { message: versMessage(m), state: m.state, block_index: m.block_index, position: m.position } : null;
    },
    /** Déjà connu (file ou chaîne) : `200 known` (spec 3.1.6). */
    estConnu: (id) => r.message.get(id) !== undefined,
    /**
     * Les ids des blocs d'index < `avant` (règle 3.2.8, `ctx.idsDejaDansLaChaine` de validerBloc).
     * Par défaut, toute la chaîne actuelle : pour valider un bloc qui s'ajoute au bout.
     */
    idsDansLaChaine: (avant = hauteur() + 1) => ({ has: (id) => r.dansLaChaineAvant.get(id, avant) !== undefined }),

    /** Passe à `confirme` les messages des blocs d'index ≤ `jusqua` (spec 5.3, décidé par N6/N7). */
    confirmerJusqua: (jusqua, heure) => confirmerTx(jusqua, heure),

    /** `node_state` : valeur JSON de `cle`, ou `defaut`. */
    lireEtat(cle, defaut = null) {
      const x = r.lireEtat.get(cle);
      return x ? JSON.parse(x.value) : defaut;
    },
    /** `node_state` : écrit tout de suite, en une transaction (créneau signé : AVANT de signer, spec 4.2). */
    ecrireEtat: (cle, valeur) => void r.ecrireEtat.run(cle, JSON.stringify(valeur)),

    /** Événements d'id > `apres` (pour le serveur de l'application). */
    lireEvenements: (apres = 0, limite = 100) => r.evenements.all(apres, limite).map((e) => ({ ...e, data: JSON.parse(e.data) })),

    /** Les blocs de notre chaîne signés par `producer` entre `debut` et `fin` inclus (un créneau : spec 8.3). */
    blocsDuProducteurEntre: (producer, debut, fin) => r.duProducteurEntre.all(producer, debut, fin).map((x) => lireBloc(x.idx)),

    /**
     * `peers_log` : une erreur échangée avec un pair (dossier §4).
     * @param {{ pair: string, sens: 'envoi' | 'reception' | 'sondage', route: string, statut?: number | null,
     *   error: string, detail?: string }} e
     */
    noterPair: (e, heure) =>
      void r.noterPair.run({ statut: null, detail: '', ...e, detail: String(e.detail ?? '').slice(0, 500), created_at: heure }),
    /** Les dernières lignes de `peers_log`, la plus récente d'abord. */
    lireJournalPairs: (limite = 100) => r.journalPairs.all(limite),

    /**
     * Garde la preuve d'une double signature (spec 8.3). Les deux blocs, complets.
     * @returns {boolean} true si cette paire est nouvelle
     */
    noterDoubleSignature(blocA, blocB, { creneau, source }, heure) {
      const [a, b] = blocA.hash < blocB.hash ? [blocA, blocB] : [blocB, blocA];
      return (
        r.doubleSignature.run({
          producer: a.producer,
          creneau,
          hash_a: a.hash,
          hash_b: b.hash,
          bloc_a: JSON.stringify(a),
          bloc_b: JSON.stringify(b),
          source,
          vu_le: heure,
        }).changes === 1
      );
    },
    lireDoublesSignatures: () => r.doublesSignatures.all().map((x) => ({ ...x, bloc_a: JSON.parse(x.bloc_a), bloc_b: JSON.parse(x.bloc_b) })),

    fermer: () => db.close(),
  };
}
