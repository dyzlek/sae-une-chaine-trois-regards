// T4 (#58) · Bout en bout : un message écrit par la page suit tout le chemin jusqu'aux valeurs que lit l'œuvre.
//
//   npm run bout-en-bout                 lance trois nœuds sur 127.0.0.1 à .3 (chaîne d'essai), le worker de
//                                        noeud-c (IA simulée) et la page de noeud-c sur http://127.0.0.1:13000,
//                                        puis arrête tout (environ 1 minute ; journaux dans data/t4/journaux/)
//   npm run bout-en-bout -- --garder     même chose, mais laisse tout tourner pour ouvrir la page et regarder
//                                        l'œuvre (window.oeuvre dans la console du navigateur) ; Ctrl+C pour arrêter
//   npm run bout-en-bout -- --app http://127.0.0.1:3000
//                                        ne lance rien : suit un message sur une page déjà lancée (npm start),
//                                        par exemple sur la chaîne réelle avec l'IA réelle (le 11/01)
//
// Ce que le script vérifie, dans l'ordre où la page le voit (SSE /api/evenements, puis l'API de la page) :
//   1. POST /api/messages (la page) → API interne du nœud (N8) : 201 et un id ;
//   2. message_state en_attente, puis dans_un_bloc avec des valeurs (prévision : locales, ou déjà celles de l'IA) ;
//   3. values_ready : les valeurs de l'IA (observation) ;
//   4. message_state confirme (même tête chez les pairs pendant 60 s, spec 5.3) ;
//   5. /api/chaine, que lit l'œuvre au chargement, rend le message avec ses valeurs de l'IA, comme /api/messages/:id.
// Les ports 127.0.0.1-3:8080, 18181 à 18381 et 13000 doivent être libres (sauf avec --app).

import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = join(RACINE, 'data', 't4');
const JOURNAUX = join(DOSSIER, 'journaux');
const PORT_APP = 13000;
const CHAMPS_VALEURS = ['energie', 'chaleur', 'densite', 'emotion', 'masquer'];

const NOEUDS = {
  'noeud-a': { hote: '127.0.0.1', interne: 18181 },
  'noeud-b': { hote: '127.0.0.2', interne: 18281 },
  'noeud-c': { hote: '127.0.0.3', interne: 18381 },
};

const args = process.argv.slice(2);
const GARDER = args.includes('--garder');
const APP_EXTERNE = args.includes('--app') ? args[args.indexOf('--app') + 1] : null;
const APP = APP_EXTERNE ?? `http://127.0.0.1:${PORT_APP}`;

// ---------- Processus ----------

const enfants = new Map();

function lancer(nom, script, env) {
  const sortie = createWriteStream(join(JOURNAUX, `${nom}.log`), { flags: 'a' });
  const enfant = spawn(process.execPath, [join(RACINE, script)], {
    cwd: RACINE,
    env: { ...process.env, CHAINE: 'essai', IA_MODE: 'simulee', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  enfant.stdout.pipe(sortie);
  enfant.stderr.pipe(sortie);
  enfants.set(nom, enfant);
}

function lancerTout() {
  const db = (id) => join(DOSSIER, `${id}.db`);
  for (const [id, n] of Object.entries(NOEUDS)) {
    const pairs = Object.entries(NOEUDS)
      .filter(([autre]) => autre !== id)
      .map(([autre, p]) => `${autre}=${p.hote}:8080`)
      .join(',');
    lancer(id, 'node/index.js', {
      NODE_ID: id,
      HOST_NODE: n.hote,
      PORT_NODE: '8080',
      PORT_INTERNAL: String(n.interne),
      PEERS: pairs,
      DB_PATH: db(id),
    });
  }
  const c = { NODE_ID: 'noeud-c', DB_PATH: db('noeud-c'), PORT_INTERNAL: String(NOEUDS['noeud-c'].interne) };
  lancer('worker-c', 'worker/index.js', { ...c, IA_BATCH_WAIT: '0', IA_MIN_INTERVAL: '0', EXPORTS_DIR: join(DOSSIER, 'exports') });
  lancer('app-c', 'app/server.js', { ...c, APP_HOST: '127.0.0.1', PORT_APP: String(PORT_APP) });
}

async function arreterTout() {
  await Promise.all(
    [...enfants.values()].map((e) => {
      if (e.exitCode !== null) return null;
      const fin = new Promise((r) => e.once('exit', r));
      e.kill();
      return fin;
    }),
  );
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

async function lireJSON(chemin) {
  const r = await fetch(`${APP}${chemin}`, { signal: AbortSignal.timeout(3000) });
  return { statut: r.status, corps: await r.json() };
}

/** Attend qu'une condition (async) soit vraie ; renvoie sa valeur ou null après `delai`. */
async function attendreQue(condition, delai, pas = 1000) {
  const limite = Date.now() + delai;
  for (;;) {
    const v = await Promise.resolve()
      .then(condition)
      .catch(() => null);
    if (v) return v;
    if (Date.now() > limite) return null;
    await attendre(pas);
  }
}

/**
 * Client SSE minimal (comme EventSource dans la page) : garde chaque événement reçu dans `recus`.
 * @returns {{ recus: { id: number, type: string, data: any, t: number }[], fermer(): void }}
 */
function ecouter(depuis) {
  const recus = [];
  const controle = new AbortController();
  (async () => {
    const r = await fetch(`${APP}/api/evenements?depuis=${depuis}`, {
      headers: { Accept: 'text/event-stream', 'Last-Event-ID': String(depuis) },
      signal: controle.signal,
    });
    const lecteur = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let tampon = '';
    for (;;) {
      const { value, done } = await lecteur.read();
      if (done) return;
      tampon += value;
      let fin;
      while ((fin = tampon.indexOf('\n\n')) >= 0) {
        const bloc = tampon.slice(0, fin);
        tampon = tampon.slice(fin + 2);
        const champs = Object.fromEntries(
          bloc
            .split('\n')
            .filter((l) => l && !l.startsWith(':'))
            .map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trimStart()]),
        );
        if (champs.event && champs.data) recus.push({ id: Number(champs.id), type: champs.event, data: JSON.parse(champs.data), t: Date.now() });
      }
    }
  })().catch((e) => {
    if (e.name !== 'AbortError') console.error(`SSE : ${e.message}`);
  });
  return { recus, fermer: () => controle.abort() };
}

const valeursCompletes = (v) => v && CHAMPS_VALEURS.every((k) => k in v);
const apres = (ev) => `${((ev.t - debut) / 1000).toFixed(0)} s`;

// ---------- Scénario ----------

async function scenario() {
  // 0. La page répond et le nœud a ses pairs (sinon il ne produit pas, spec 4.2, condition 4).
  const etat = await attendreQue(async () => {
    const e = await lireJSON('/api/etat');
    return e.statut === 200 && !e.corps.syncing ? e.corps : null;
  }, 60_000);
  noter(!!etat, `la page répond (${APP}) : ${etat ? `${etat.node}, chaîne ${etat.chaine}, hauteur ${etat.height}` : 'pas de réponse en 60 s'}`);
  if (!etat) return;

  const flux = ecouter(etat.dernier_evenement);
  await attendre(500);
  try {
    // 1. Écrire depuis la page.
    const texte = `Bout en bout ${new Date().toLocaleTimeString('fr-FR')} : une île naît d'un seul message 🌋`;
    const r = await fetch(`${APP}/api/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ content: texte }),
    });
    const corps = await r.json();
    noter(r.status === 201 && /^[0-9a-f]{64}$/.test(corps.id ?? ''), `POST /api/messages : ${r.status}, id ${String(corps.id).slice(0, 8)}… (« ${texte} »)`);
    if (r.status !== 201) return;
    const id = corps.id;
    const deLui = (type, condition = () => true) => flux.recus.find((e) => e.type === type && e.data.id === id && condition(e.data));

    // 2. Les états du message, vus par la page.
    const attente = await attendreQue(() => deLui('message_state', (d) => d.state === 'en_attente'), 10_000, 200);
    noter(!!attente, `SSE message_state en_attente${attente ? ` (${apres(attente)})` : ''}`);
    const bloc = await attendreQue(() => deLui('message_state', (d) => d.state === 'dans_un_bloc'), 90_000, 500);
    noter(!!bloc, `SSE message_state dans_un_bloc${bloc ? ` : bloc ${bloc.data.block_index} (${apres(bloc)})` : ' : pas en 90 s'}`);
    if (!bloc) return;
    noter(
      valeursCompletes(bloc.data.values) && ['local', 'ia'].includes(bloc.data.values_source),
      `il porte déjà des valeurs pour sculpter (prévision) : source ${bloc.data.values_source}, ${JSON.stringify(bloc.data.values)}`,
    );

    // 3. Les valeurs de l'IA.
    const ia = await attendreQue(() => deLui('values_ready'), 120_000, 500);
    noter(!!ia && valeursCompletes(ia.data.values), `SSE values_ready${ia ? ` (${apres(ia)}) : ${JSON.stringify(ia.data.values)}` : ' : pas en 120 s'}`);

    // 4. Confirmé.
    const conf = await attendreQue(() => deLui('message_state', (d) => d.state === 'confirme'), 120_000, 1000);
    noter(!!conf, `SSE message_state confirme${conf ? ` (${apres(conf)})` : ' : pas en 120 s'}`);

    // 5. Ce que lit l'œuvre.
    const chaine = await lireJSON('/api/chaine');
    const dansChaine = chaine.corps.messages.find((m) => m.id === id);
    noter(
      !!dansChaine && dansChaine.values_source === 'ia' && valeursCompletes(dansChaine.values),
      `/api/chaine (lu par l'œuvre) le rend au rang ${dansChaine?.n ?? '?'}, valeurs ${dansChaine?.values_source ?? 'absentes'}`,
    );
    if (ia && dansChaine) {
      noter(
        CHAMPS_VALEURS.every((k) => dansChaine.values[k] === ia.data.values[k]),
        "mêmes valeurs dans /api/chaine que dans values_ready (l'œuvre rechargée redonne la même île)",
      );
    }
    const seul = await lireJSON(`/api/messages/${id}`);
    noter(seul.statut === 200 && seul.corps.content === texte && seul.corps.state === 'confirme', `/api/messages/:id : état ${seul.corps.state}, texte intact (accents et emoji)`);
    const doublons = flux.recus.filter((e) => e.type === 'values_ready' && e.data.id === id).length;
    noter(doublons === 1, `un seul values_ready pour ce message (${doublons})`);
    return id;
  } finally {
    flux.fermer();
  }
}

async function principal() {
  if (!APP_EXTERNE) {
    rmSync(DOSSIER, { recursive: true, force: true });
    mkdirSync(JOURNAUX, { recursive: true });
    dire('trois nœuds (chaîne d\'essai), worker de noeud-c (IA simulée) et page de noeud-c');
    lancerTout();
  }
  let id;
  try {
    id = await scenario();
  } catch (e) {
    noter(false, `arrêt du scénario : ${e.message}`);
  }
  const echecs = resultats.filter((r) => !r.ok).length;
  console.log(`\n${resultats.length - echecs} vérifications réussies, ${echecs} en échec${APP_EXTERNE ? '' : ` · journaux : ${JOURNAUX}`}`);
  if (GARDER && !APP_EXTERNE) {
    console.log(`\nTout tourne encore : ouvrir ${APP} ; dans la console du navigateur,`);
    console.log(`  window.oeuvre.messages.find((m) => m.id === '${id}')`);
    console.log('doit rendre le message et ses valeurs. Ctrl+C pour tout arrêter.');
    await new Promise((r) => process.once('SIGINT', r));
  }
  if (!APP_EXTERNE) await arreterTout();
  return echecs ? 1 : 0;
}

process.exitCode = await principal();
