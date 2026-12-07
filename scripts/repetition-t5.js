// T5 (#59) · Répétition sur un seul PC, avec trois VRAIS processus de nœud qui se parlent en HTTP
// (127.0.0.1 à 127.0.0.3, chaîne d'essai, spec 6.1), plus le worker de noeud-c (IA simulée) :
//
//   1. Fourche provoquée : noeud-a démarre avec `fourche-petite`, noeud-c avec `fourche-grande`, noeud-b
//      avec le seul bloc zéro. Le worker de noeud-c donne d'abord ses valeurs au message du bloc perdant.
//      Attendu : les trois gardent la tête au plus petit hash (cas 15), le message perdant revient en file
//      puis entre dans un nouveau bloc, et ses valeurs le suivent SANS nouvel appel à l'IA (spec §9).
//   2. Worker arrêté pendant plus d'un créneau : deux messages entrent dans des blocs sans lui ; relancé,
//      il les traite, sans doublon.
//   3. Redémarrage des trois nœuds : arrêt brutal juste après un envoi, relance sur les mêmes bases.
//      Attendu : même chaîne, production qui reprend, aucun bloc ni message perdu.
//
//   node scripts/repetition-t5.js            (environ 5 minutes ; journaux dans data/t5/journaux/)
//
// Les blocs des vecteurs sont datés du 10/12/2026 : chaque processus reçoit la MÊME horloge décalée
// (TEST_HEURE calculée au lancement à partir d'un écart fixe, TEST_HORLOGE=defile), donc les trois
// horloges restent à quelques millisecondes les unes des autres, même lancées à des moments différents.

import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = join(RACINE, 'data', 't5');
const JOURNAUX = join(DOSSIER, 'journaux');
const HEURE_FICTIVE = 1796889640000; // 10/12/2026 09:00:40 (heure de Paris), après les deux blocs de fourche
const ECART = Date.now() - HEURE_FICTIVE; // horloge de chaque processus = heure réelle - ECART

const chaines = JSON.parse(readFileSync(join(RACINE, 'tests', 'vectors', 'chaines.json'), 'utf8'));
const lesChaines = chaines.chaines ?? chaines;
const PETITE = lesChaines['fourche-petite'][1];
const GRANDE = lesChaines['fourche-grande'][1];
const MSG_PERDANT = GRANDE.messages[0];

const NOEUDS = {
  'noeud-a': { hote: '127.0.0.1', interne: 18181, chaine: 'fourche-petite' },
  'noeud-b': { hote: '127.0.0.2', interne: 18281, chaine: 'genese' },
  'noeud-c': { hote: '127.0.0.3', interne: 18381, chaine: 'fourche-grande' },
};
const dbDe = (id) => join(DOSSIER, `${id}.db`);

// ---------- Processus ----------

const enfants = new Map();

function lancer(nom, script, env) {
  const sortie = createWriteStream(join(JOURNAUX, `${nom}.log`), { flags: 'a' });
  const heure = String(Date.now() - ECART);
  const enfant = spawn(process.execPath, [join(RACINE, script)], {
    cwd: RACINE,
    env: { ...process.env, CHAINE: 'essai', IA_MODE: 'simulee', TEST_HEURE: heure, TEST_HORLOGE: 'defile', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  enfant.stdout.pipe(sortie);
  enfant.stderr.pipe(sortie);
  enfants.set(nom, enfant);
  return enfant;
}

function lancerNoeud(id, { avecChaine }) {
  const n = NOEUDS[id];
  const pairs = Object.entries(NOEUDS)
    .filter(([autre]) => autre !== id)
    .map(([autre, p]) => `${autre}=${p.hote}:8080`)
    .join(',');
  return lancer(id, 'node/index.js', {
    NODE_ID: id,
    HOST_NODE: n.hote,
    PORT_NODE: '8080',
    PORT_INTERNAL: String(n.interne),
    PEERS: pairs,
    DB_PATH: dbDe(id),
    ...(avecChaine ? { TEST_CHAINE: n.chaine } : {}),
  });
}

const lancerWorker = () =>
  lancer('worker-c', 'worker/index.js', {
    NODE_ID: 'noeud-c',
    DB_PATH: dbDe('noeud-c'),
    IA_BATCH_WAIT: '0',
    IA_MIN_INTERVAL: '0',
    EXPORTS_DIR: join(DOSSIER, 'exports'),
  });

/** Arrêt brutal (sous Windows, kill = TerminateProcess) : le pire cas, comme une coupure de courant. */
async function tuer(nom) {
  const e = enfants.get(nom);
  if (!e || e.exitCode !== null) return;
  const fin = new Promise((r) => e.once('exit', r));
  e.kill();
  await fin;
  enfants.delete(nom);
}

// ---------- Observation ----------

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const debut = Date.now();
const t = () => `${((Date.now() - debut) / 1000).toFixed(0).padStart(4)} s`;
const resultats = [];

function noter(ok, texte) {
  resultats.push({ ok, texte });
  console.log(`${t()}  ${ok ? 'OK   ' : 'ÉCHEC'}  ${texte}`);
}
const dire = (texte) => console.log(`${t()}  …      ${texte}`);

async function statut(id) {
  try {
    const r = await fetch(`http://${NOEUDS[id].hote}:8080/api/v1/status`, { signal: AbortSignal.timeout(2000) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}
const statuts = async () =>
  Object.fromEntries(await Promise.all(Object.keys(NOEUDS).map(async (id) => [id, await statut(id)])));

/** Attend qu'une condition (async) soit vraie ; renvoie sa valeur ou null après `delai`. */
async function attendreQue(condition, delai, pas = 1000) {
  const limite = Date.now() + delai;
  for (;;) {
    // Une base pas encore créée ou un nœud qui démarre : on réessaie au pas suivant.
    const v = await Promise.resolve()
      .then(condition)
      .catch(() => null);
    if (v) return v;
    if (Date.now() > limite) return null;
    await attendre(pas);
  }
}

function lire(id, sql, ...params) {
  const db = new Database(dbDe(id), { readonly: true, fileMustExist: true });
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}
const message = (id, mid) => lire(id, 'SELECT id, state, block_index FROM messages WHERE id = ?', mid)[0];
const resultatsIA = (mid) =>
  lire('noeud-c', 'SELECT status, block_index, model_used FROM ai_results WHERE message_id = ?', mid);
const compteurIA = () => {
  const l = lire('noeud-c', "SELECT value FROM node_state WHERE key = 'ia_requetes'")[0];
  return l ? JSON.parse(l.value).n : 0;
};

async function envoyer(id, content) {
  const r = await fetch(`http://127.0.0.1:${NOEUDS[id].interne}/internal/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Visiteur': 'repetition-t5' },
    body: JSON.stringify({ content }),
  });
  const corps = await r.json();
  if (r.status !== 201) throw new Error(`envoi à ${id} : ${r.status} ${JSON.stringify(corps)}`);
  return corps.id;
}

/** Les trois répondent avec la même tête : renvoie le statut de noeud-c. */
const memeTete = async () => {
  const s = await statuts();
  const vals = Object.values(s);
  return vals.every((x) => x && x.tip_hash === vals[0].tip_hash) ? s['noeud-c'] : null;
};

// ---------- Scénario ----------

async function phaseFourche() {
  console.log('\n=== 1. Fourche provoquée ===');
  dire(`noeud-c et son worker démarrent seuls, avec fourche-grande (bloc 1 ${GRANDE.hash.slice(0, 8)}…)`);
  lancerNoeud('noeud-c', { avecChaine: true });
  lancerWorker();
  const avant = await attendreQue(() => resultatsIA(MSG_PERDANT.id).find((l) => l.status === 'ok'), 30_000);
  noter(!!avant, `le worker a traité le message du bloc perdant (« ${MSG_PERDANT.content} ») avant la fourche`);
  const appelsAvant = compteurIA();

  dire(`noeud-a (fourche-petite, bloc 1 ${PETITE.hash.slice(0, 8)}…) et noeud-b (bloc zéro seul) démarrent`);
  lancerNoeud('noeud-a', { avecChaine: true });
  lancerNoeud('noeud-b', { avecChaine: true });

  const commun = await attendreQue(async () => {
    const s = await memeTete();
    return s && s.height >= 1 ? s : null;
  }, 90_000);
  noter(!!commun, `les trois nœuds ont la même tête${commun ? ` (hauteur ${commun.height})` : ''}`);
  const bloc1 = lire('noeud-c', 'SELECT hash FROM blocks WHERE idx = 1')[0]?.hash;
  noter(bloc1 === PETITE.hash, `noeud-c a adopté le bloc 1 au plus petit hash (${String(bloc1).slice(0, 8)}…, cas 15)`);
  const reorg = lire('noeud-c', "SELECT COUNT(*) n FROM events WHERE type = 'chain_reorganized'")[0].n;
  noter(reorg >= 1, `événement chain_reorganized écrit chez noeud-c (${reorg})`);
  const remis = lire(
    'noeud-c',
    "SELECT COUNT(*) n FROM events WHERE type = 'message_state' AND data LIKE ? AND data LIKE '%remis_en_attente%'",
    `%${MSG_PERDANT.id}%`,
  )[0].n;
  noter(remis >= 1, 'le message du bloc perdant est passé par « remis en attente »');

  const replace = await attendreQue(() => {
    const m = message('noeud-c', MSG_PERDANT.id);
    return m && m.block_index !== null && m.block_index >= 2 ? m : null;
  }, 120_000);
  noter(!!replace, `il est entré dans un nouveau bloc${replace ? ` (bloc ${replace.block_index})` : ''}`);
  const lignes = resultatsIA(MSG_PERDANT.id);
  const ok = lignes.filter((l) => l.status === 'ok');
  noter(
    ok.length === 1 && replace && ok[0].block_index === replace.block_index,
    `ses valeurs l'ont suivi : une seule ligne ok dans ai_results, block_index ${ok[0]?.block_index}`,
  );
  // Les autres messages de la chaîne gagnante peuvent être envoyés à l'IA ; celui-ci, jamais deux fois.
  const lots = lire('noeud-c', 'SELECT COUNT(*) n FROM ai_results WHERE message_id = ?', MSG_PERDANT.id)[0].n;
  noter(
    lots === 1,
    `aucun nouvel appel à l'IA pour lui (${lots} ligne en tout ; compteur du jour ${appelsAvant} → ${compteurIA()}, pour les autres messages)`,
  );
}

async function phaseWorker() {
  console.log("\n=== 2. Worker arrêté pendant plus d'un créneau ===");
  await tuer('worker-c');
  dire('worker de noeud-c arrêté (brutalement)');
  const m1 = await envoyer('noeud-c', 'Pendant que le worker dort, la mer monte.');
  const m2 = await envoyer('noeud-a', 'Un message de noeud-a, reçu par noeud-c sans son worker.');
  const dansUnBloc = await attendreQue(() => {
    const a = message('noeud-c', m1);
    const b = message('noeud-c', m2);
    return a?.block_index && b?.block_index ? [a, b] : null;
  }, 90_000);
  noter(
    !!dansUnBloc,
    `les deux messages sont entrés dans des blocs sans le worker${dansUnBloc ? ` (blocs ${dansUnBloc[0].block_index} et ${dansUnBloc[1].block_index})` : ''}`,
  );
  await attendre(21_000); // plus d'un créneau (20 s) entier sans worker
  noter(
    resultatsIA(m1).length + resultatsIA(m2).length === 0,
    'aucune valeur écrite tant que le worker est arrêté (les valeurs locales prennent le relais)',
  );

  dire('worker relancé');
  lancerWorker();
  const rattrape = await attendreQue(
    () => resultatsIA(m1).some((l) => l.status === 'ok') && resultatsIA(m2).some((l) => l.status === 'ok'),
    30_000,
  );
  noter(!!rattrape, 'relancé, il a traité les deux messages manqués');
  const doublons = lire(
    'noeud-c',
    "SELECT message_id, COUNT(*) n FROM ai_results WHERE status = 'ok' GROUP BY message_id HAVING n > 1",
  );
  noter(doublons.length === 0, 'aucun message avec deux lignes ok dans ai_results');
}

async function phaseRedemarrage() {
  console.log('\n=== 3. Redémarrage des trois nœuds ===');
  const avant = await attendreQue(memeTete, 60_000);
  const hauteurAvant = avant?.height ?? -1;
  const enAttente = await envoyer('noeud-b', 'Envoyé juste avant la coupure des trois nœuds.');
  await Promise.all(Object.keys(NOEUDS).map(tuer));
  dire(`les trois nœuds arrêtés brutalement à la hauteur ${hauteurAvant}, un message tout juste signé par noeud-b`);
  await attendre(5000);
  for (const id of Object.keys(NOEUDS)) lancerNoeud(id, { avecChaine: false });
  dire('les trois relancés sur les mêmes bases (sans TEST_CHAINE)');

  const repris = await attendreQue(async () => {
    const s = await memeTete();
    return s && s.height >= hauteurAvant ? s : null;
  }, 90_000);
  noter(
    !!repris && repris.height >= hauteurAvant,
    `même tête chez les trois après la relance, aucune hauteur perdue (${hauteurAvant} → ${repris?.height})`,
  );
  const inclus = await attendreQue(() => {
    const m = message('noeud-b', enAttente);
    return m?.block_index ? m : null;
  }, 120_000);
  noter(
    !!inclus,
    `le message signé juste avant la coupure n'est pas perdu${inclus ? ` (bloc ${inclus.block_index})` : ''}`,
  );
  const plus = await attendreQue(async () => {
    const s = await memeTete();
    return s && s.height > (repris?.height ?? hauteurAvant) ? s : null;
  }, 90_000);
  noter(!!plus, `la production reprend${plus ? ` (hauteur ${plus.height})` : ''}`);
  const fourches = lire('noeud-c', 'SELECT COUNT(*) n FROM double_signatures')[0].n;
  noter(fourches === 0, "aucune double signature (aucun nœud n'a signé deux blocs au même créneau en redémarrant)");
}

async function principal() {
  rmSync(DOSSIER, { recursive: true, force: true });
  mkdirSync(JOURNAUX, { recursive: true });
  console.log(
    `T5 · répétition à trois nœuds sur ce PC (horloge fictive : ${new Date(HEURE_FICTIVE).toISOString()} au départ)`,
  );
  try {
    await phaseFourche();
    await phaseWorker();
    await phaseRedemarrage();
  } catch (e) {
    noter(false, `arrêt du scénario : ${e.message}`);
  } finally {
    await Promise.all([...enfants.keys()].map(tuer));
  }
  const echecs = resultats.filter((r) => !r.ok).length;
  console.log(`\n${resultats.length - echecs} vérifications réussies, ${echecs} en échec · journaux : ${JOURNAUX}`);
  return echecs ? 1 : 0;
}

process.exitCode = await principal();
