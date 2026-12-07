// Lecture et contrôle du fichier .env (dossier §11), partagés par les trois processus.
// Un réglage faux arrête le démarrage avec la liste de toutes les erreurs,
// plutôt qu'un nœud qui tourne à moitié configuré.

export const IDS_NOEUDS = ['noeud-a', 'noeud-b', 'noeud-c'];

const HEX_64 = /^[0-9a-f]{64}$/i;

function estBoucleLocale(hote) {
  return hote === 'localhost' || hote.startsWith('127.') || hote === '::1';
}

function entier(env, nom, defaut, erreurs, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const brut = env[nom];
  if (brut === undefined || brut === '') return defaut;
  const n = Number(brut);
  if (!Number.isInteger(n) || n < min || n > max) {
    erreurs.push(`${nom} doit être un entier entre ${min} et ${max} (reçu « ${brut} »)`);
    return defaut;
  }
  return n;
}

function choix(env, nom, valeurs, defaut, erreurs) {
  const v = env[nom] || defaut;
  if (!valeurs.includes(v)) erreurs.push(`${nom} doit valoir ${valeurs.join(' ou ')} (reçu « ${v} »)`);
  return v;
}

// PEERS = "noeud-a=hote:port,noeud-b=hote:port"
export function lirePairs(texte, nodeId, erreurs = []) {
  const pairs = [];
  if (!texte) return pairs;
  for (const morceau of texte.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = /^([a-z0-9-]+)=([^:\s]+):(\d+)$/.exec(morceau);
    if (!m) {
      erreurs.push(`PEERS : « ${morceau} » n'a pas la forme id=adresse:port`);
      continue;
    }
    const [, id, hote, portTexte] = m;
    const port = Number(portTexte);
    if (!IDS_NOEUDS.includes(id)) erreurs.push(`PEERS : identifiant inconnu « ${id} »`);
    else if (id === nodeId) erreurs.push(`PEERS : ${id} est le nœud lui-même`);
    else if (pairs.some((p) => p.id === id)) erreurs.push(`PEERS : ${id} est cité deux fois`);
    if (port < 1 || port > 65535) erreurs.push(`PEERS : port hors bornes pour ${id}`);
    pairs.push({ id, hote, port });
  }
  return pairs;
}

export function lireConfig(env = process.env) {
  const erreurs = [];

  const nodeId = env.NODE_ID || 'noeud-c';
  if (!IDS_NOEUDS.includes(nodeId)) erreurs.push(`NODE_ID doit être l'un de ${IDS_NOEUDS.join(', ')}`);

  const chaine = choix(env, 'CHAINE', ['essai', 'reelle'], 'essai', erreurs);

  const seed = env.NODE_SEED_HEX || '';
  if (seed && !HEX_64.test(seed)) erreurs.push('NODE_SEED_HEX doit contenir 64 caractères hexadécimaux');

  const pairs = lirePairs(env.PEERS, nodeId, erreurs);
  const hostNode = env.HOST_NODE || '';

  // Mode test (spec v1.1 §10.2) : horloge injectée et chaîne chargée depuis chaines.json.
  const testHeure = entier(env, 'TEST_HEURE', null, erreurs);
  const testHorloge = choix(env, 'TEST_HORLOGE', ['fixe', 'defile'], 'fixe', erreurs);
  const testChaine = env.TEST_CHAINE || null;
  const test =
    testHeure !== null || testChaine !== null
      ? {
          heure: testHeure,
          horloge: testHorloge,
          chaine: testChaine,
          fichier: env.TEST_CHAINES_FICHIER || 'tests/vectors/chaines.json',
        }
      : null;

  const iaMode = choix(env, 'IA_MODE', ['simulee', 'reelle'], 'simulee', erreurs);
  // A3 : panne imitée par l'IA simulée (délai, hors format, lot incomplet, refus, 429, quota).
  const iaPanne = choix(env, 'IA_PANNE', ['aucune', 'delai', 'hors_format', 'lot_incomplet', 'refus', '429', 'quota'], 'aucune', erreurs);
  if (iaPanne !== 'aucune' && iaMode === 'reelle') erreurs.push("IA_PANNE ne sert qu'avec IA_MODE=simulee");

  // La chaîne réelle ne parle jamais à une adresse de boucle locale (spec §6.1)
  // et n'a pas de mode test ; la chaîne d'essai ne passe jamais par l'IA (spec §2.3.1, §9).
  if (chaine === 'reelle') {
    for (const p of pairs) {
      if (estBoucleLocale(p.hote)) erreurs.push(`CHAINE=reelle : le pair ${p.id} a une adresse de boucle locale (${p.hote})`);
    }
    if (hostNode && estBoucleLocale(hostNode)) erreurs.push('CHAINE=reelle : HOST_NODE ne peut pas être une adresse de boucle locale');
    if (test) erreurs.push('CHAINE=reelle : TEST_HEURE et TEST_CHAINE sont réservés à la chaîne d\'essai');
  }
  if (chaine === 'essai' && iaMode === 'reelle') {
    erreurs.push('IA_MODE=reelle est interdit avec CHAINE=essai (la chaîne d\'essai ne passe jamais par l\'IA, spec §9)');
  }

  const config = {
    nodeId,
    chaine,
    seedHex: seed,
    pairs,
    hostNode,
    portNode: entier(env, 'PORT_NODE', 8080, erreurs, { min: 1, max: 65535 }),
    portInternal: entier(env, 'PORT_INTERNAL', 8081, erreurs, { min: 1, max: 65535 }),
    dbPath: env.DB_PATH || `data/node-${chaine}.db`,
    test,
    ia: {
      mode: iaMode,
      cleApi: env.OPENROUTER_API_KEY || '',
      modele: env.OPENROUTER_MODEL || 'recursive/flint-v1.1:free', // D-047 (remplace D-029)
      secours: env.OPENROUTER_FALLBACK || 'google/gemma-4-31b-it:free',
      tailleLot: entier(env, 'IA_BATCH_SIZE', 3, erreurs, { min: 1, max: 50 }), // D-047 : flint met plus de 300 s pour 10
      attenteLot: entier(env, 'IA_BATCH_WAIT', 45, erreurs),
      intervalleMin: entier(env, 'IA_MIN_INTERVAL', 30, erreurs),
      maxParJour: entier(env, 'IA_MAX_PER_DAY', 50, erreurs),
      panne: iaPanne,
      exports: env.EXPORTS_DIR || 'data/exports',
    },
    app: {
      hote: env.APP_HOST || '127.0.0.1',
      port: entier(env, 'PORT_APP', 3000, erreurs, { min: 1, max: 65535 }),
    },
  };

  if (erreurs.length) {
    const e = new Error(`Configuration invalide :\n  - ${erreurs.join('\n  - ')}`);
    e.erreurs = erreurs;
    throw e;
  }
  return config;
}

// Résumé sans secret, pour les journaux de démarrage.
export function resumeConfig(c) {
  return {
    nodeId: c.nodeId,
    chaine: c.chaine,
    pairs: c.pairs.map((p) => `${p.id}=${p.hote}:${p.port}`).join(', ') || '(aucun)',
    hostNode: c.hostNode || '(non réglé)',
    dbPath: c.dbPath,
    graine: c.seedHex ? 'présente' : 'absente',
    test: c.test,
    ia: { mode: c.ia.mode, modele: c.ia.modele, cleApi: c.ia.cleApi ? 'présente' : 'absente' },
  };
}
