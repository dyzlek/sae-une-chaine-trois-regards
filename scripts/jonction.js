// T3 (#57) · Contrôles du jour J (spec v1.1 §10.3), lancés depuis n'importe lequel des trois postes.
// Le script ne fait qu'OBSERVER : il lit `GET /api/v1/status` des trois nœuds et l'en-tête `Date` d'une
// réponse HTTPS ; il n'envoie ni message ni bloc, et ne touche à aucune base.
//
//   npm run jonction -- etat        étape 1 : les trois répondent, même bloc zéro, pas en SYNCING
//   npm run jonction -- horloges    étape 2 : écart de ce poste avec la référence (port 443), puis de chaque nœud
//   npm run jonction -- tete        étapes 4 et 6 : attend la même tête chez les trois (2 min au plus)
//   npm run jonction -- suivre      étape 5 : une ligne toutes les 5 s (hauteurs, têtes, SYNCING) jusqu'à Ctrl+C
//   npm run jonction -- zero        étape 7 : bloc zéro réel attendu (clés de node/cles-reelles.json) et celui des nœuds
//   npm run jonction -- tout        etat, horloges puis tete
//
// Options : --noeuds noeud-a=100.x.y.z:8080,noeud-b=…,noeud-c=…   (sinon NODE_ID, HOST_NODE, PORT_NODE et PEERS du .env)
//           --chaine essai|reelle (sinon CHAINE) · --duree 120 (s, pour tete) · --reference https://… (horloges)
// Chaque contrôle est aussi ajouté à data/jonction/AAAA-MM-JJ.md (hors de Git : il contient les adresses Tailscale).

import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ORDRE_NOEUDS, blocZero, empreinteCles } from '../node/crypto.js';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REFERENCE_DEFAUT = 'https://www.cloudflare.com/';
const ECART_MAX_REFERENCE_MS = 1000; // spec §10.3 étape 2
const ECART_MAX_PAIRS_MS = 2000; // spec 4.2, condition 8

// ---------- Options ----------

function lireOptions(argv) {
  const o = { etape: argv[0] && !argv[0].startsWith('--') ? argv[0] : 'etat' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[i + 1];
  }
  return o;
}

/** `noeud-a=hote:port,…` → [{ id, hote, port }] ; `hote:port` d'IPv4 ou de nom (MagicDNS). */
export function lireNoeuds(texte) {
  return String(texte ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^([\w-]+)=(.+):(\d+)$/.exec(s);
      if (!m) throw new Error(`nœud illisible : « ${s} » (attendu id=adresse:port)`);
      return { id: m[1], hote: m[2], port: Number(m[3]) };
    });
}

function noeudsDepuisEnv(env) {
  const pairs = lireNoeuds(env.PEERS);
  const moi = env.NODE_ID || 'noeud-c';
  if (env.HOST_NODE) pairs.push({ id: moi, hote: env.HOST_NODE, port: Number(env.PORT_NODE || 8080) });
  return pairs.sort((a, b) => ORDRE_NOEUDS.indexOf(a.id) - ORDRE_NOEUDS.indexOf(b.id));
}

// ---------- Mesures ----------

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const court = (h) => (h ? `${h.slice(0, 8)}…${h.slice(-6)}` : '—');
const signe = (ms) => `${ms >= 0 ? '+' : '−'}${Math.abs(Math.round(ms))} ms`;

/** Statut d'un nœud, avec l'heure locale au milieu de l'aller-retour (pour l'écart d'horloge, 6.4.3). */
async function statut(n) {
  const envoi = Date.now();
  try {
    const r = await fetch(`http://${n.hote}:${n.port}/api/v1/status`, { signal: AbortSignal.timeout(3000) });
    const reception = Date.now();
    if (!r.ok) return { n, erreur: `HTTP ${r.status}` };
    const s = await r.json();
    return { n, s, rtt: reception - envoi, ecartLocal: s.time - (envoi + reception) / 2 };
  } catch (e) {
    return { n, erreur: e.name === 'TimeoutError' ? 'injoignable (3 s)' : e.cause?.code ?? e.message };
  }
}
const statuts = (noeuds) => Promise.all(noeuds.map(statut));

/**
 * Écart de ce poste avec l'heure d'un serveur HTTPS (en-tête `Date`, à la seconde) : on interroge jusqu'à voir
 * la seconde changer ; à ce moment l'heure du serveur vaut la nouvelle seconde, à la durée d'un pas près.
 * @returns {Promise<{ ecart: number, precision: number }>} ecart = heure de référence − heure locale
 */
export async function ecartReference(url, { essais = 40 } = {}) {
  let precedent = null;
  for (let i = 0; i < essais; i++) {
    const envoi = Date.now();
    const r = await fetch(url, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(5000) });
    const reception = Date.now();
    const date = Date.parse(r.headers.get('date'));
    if (Number.isNaN(date)) throw new Error(`${url} ne renvoie pas d'en-tête Date`);
    const milieu = (envoi + reception) / 2;
    if (precedent && date > precedent.date) {
      // La seconde a changé entre les deux requêtes : le changement est entre leurs deux milieux.
      const instant = (precedent.milieu + milieu) / 2;
      return { ecart: date - instant, precision: Math.round((milieu - precedent.milieu) / 2 + (reception - envoi) / 2) };
    }
    precedent = { date, milieu };
    await attendre(100); // un pas de 100 ms : la seconde change en 10 à 15 essais
  }
  throw new Error(`la seconde de ${url} n'a pas changé en ${essais} essais`);
}

// ---------- Rapport ----------

const lignesRapport = [];
function dire(texte = '') {
  console.log(texte);
  lignesRapport.push(texte);
}
function ecrireRapport(etape) {
  const jour = new Date().toISOString().slice(0, 10);
  const dossier = join(RACINE, 'data', 'jonction');
  mkdirSync(dossier, { recursive: true });
  const fichier = join(dossier, `${jour}.md`);
  appendFileSync(fichier, `\n## ${new Date().toLocaleString('fr-FR')} · ${etape}\n\n\`\`\`text\n${lignesRapport.join('\n')}\n\`\`\`\n`);
  console.log(`\n(ajouté à ${fichier})`);
}

// ---------- Étapes ----------

function genesisAttendu(chaine) {
  if (chaine === 'essai') return blocZero('essai').hash;
  const cles = JSON.parse(readFileSync(join(RACINE, 'node', 'cles-reelles.json'), 'utf8')).cles;
  return blocZero('reelle', cles).hash;
}

/** Étape 1. */
async function etat(noeuds, chaine) {
  const attendu = genesisAttendu(chaine);
  dire(`Étape 1 · chaîne ${chaine}, bloc zéro attendu ${court(attendu)}`);
  const res = await statuts(noeuds);
  let ok = true;
  for (const r of res) {
    if (r.erreur) {
      ok = false;
      dire(`  ÉCHEC ${r.n.id.padEnd(8)} ${r.n.hote}:${r.n.port}  ${r.erreur}`);
      continue;
    }
    const pb = [];
    if (r.s.node !== r.n.id) pb.push(`se présente comme ${r.s.node}`);
    if (r.s.genesis_hash !== attendu) pb.push(`bloc zéro ${court(r.s.genesis_hash)} (pas le bon)`);
    if (r.s.syncing) pb.push('en SYNCING');
    if (pb.length) ok = false;
    dire(
      `  ${pb.length ? 'ÉCHEC' : 'OK   '} ${r.n.id.padEnd(8)} hauteur ${String(r.s.height).padStart(4)}  tête ${court(r.s.tip_hash)}  file ${r.s.queue_size}  ${r.rtt} ms aller-retour${pb.length ? `  · ${pb.join(', ')}` : ''}`,
    );
  }
  return ok;
}

/** Étape 2. */
async function horloges(noeuds, reference) {
  dire(`Étape 2 · horloges (référence : en-tête Date de ${reference})`);
  let ok = true;
  let ref = null;
  try {
    ref = await ecartReference(reference);
    const bon = Math.abs(ref.ecart) <= ECART_MAX_REFERENCE_MS;
    ok &&= bon;
    dire(
      `  ${bon ? 'OK   ' : 'ÉCHEC'} ce poste : ${signe(-ref.ecart)} par rapport à la référence (± ${ref.precision} ms)${bon ? '' : ' → régler l\'heure à la main avant de lancer le nœud'}`,
    );
  } catch (e) {
    ok = false;
    dire(`  ÉCHEC référence injoignable : ${e.message}`);
  }
  const res = (await statuts(noeuds)).filter((r) => !r.erreur);
  for (const r of res) {
    const parRapportRef = ref ? r.ecartLocal - ref.ecart : null;
    const bon = parRapportRef === null || Math.abs(parRapportRef) <= ECART_MAX_REFERENCE_MS;
    ok &&= bon;
    dire(
      `  ${bon ? 'OK   ' : 'ÉCHEC'} ${r.n.id.padEnd(8)} ${signe(r.ecartLocal)} par rapport à ce poste${parRapportRef === null ? '' : `, ${signe(parRapportRef)} par rapport à la référence`} (aller-retour ${r.rtt} ms)`,
    );
  }
  // Écarts deux à deux, tels que les nœuds les mesurent entre eux (4.2, condition 8 : au plus 2 s).
  for (let i = 0; i < res.length; i++) {
    for (let j = i + 1; j < res.length; j++) {
      const d = res[j].ecartLocal - res[i].ecartLocal;
      const bon = Math.abs(d) <= ECART_MAX_PAIRS_MS;
      ok &&= bon;
      dire(`  ${bon ? 'OK   ' : 'ÉCHEC'} ${res[i].n.id} → ${res[j].n.id} : ${signe(d)}`);
    }
  }
  return ok;
}

function ligneSuivi(res, debut) {
  const t = `${String(Math.round((Date.now() - debut) / 1000)).padStart(4)} s`;
  const parts = res.map((r) =>
    r.erreur ? `${r.n.id} —` : `${r.n.id} ${r.s.height}${r.s.syncing ? ' (SYNC)' : ''} ${r.s.tip_hash.slice(0, 8)}`,
  );
  return `  ${t}  ${parts.join('  |  ')}`;
}
const memeTete = (res) => res.every((r) => !r.erreur && !r.s.syncing && r.s.tip_hash === res[0].s?.tip_hash);

/** Étapes 4 et 6 : la même tête chez les trois, puis on vérifie qu'elle tient au sondage suivant (10 s). */
async function tete(noeuds, duree) {
  dire(`Étapes 4 et 6 · même hash de tête chez les trois (${duree} s au plus)`);
  const debut = Date.now();
  while (Date.now() - debut < duree * 1000) {
    const res = await statuts(noeuds);
    dire(ligneSuivi(res, debut));
    if (memeTete(res)) {
      dire(`  OK    même tête ${court(res[0].s.tip_hash)} à la hauteur ${res[0].s.height}, après ${Math.round((Date.now() - debut) / 1000)} s`);
      return true;
    }
    await attendre(5000);
  }
  dire(`  ÉCHEC pas de tête commune en ${duree} s`);
  return false;
}

/** Étape 5 (et 6) : on regarde, l'humain coupe et rallume. */
async function suivre(noeuds) {
  dire('Étape 5 · suivi toutes les 5 s (Ctrl+C pour arrêter) : couper un nœud 2 minutes, le rallumer, le voir rattraper');
  const debut = Date.now();
  let arret = false;
  process.once('SIGINT', () => (arret = true));
  while (!arret) {
    dire(ligneSuivi(await statuts(noeuds), debut));
    for (let i = 0; i < 10 && !arret; i++) await attendre(500);
  }
  return true;
}

/** Étape 7 : bloc zéro réel calculé ici, comparé avec ce qu'annoncent les nœuds déjà passés en `reelle`. */
async function zero(noeuds) {
  const cles = JSON.parse(readFileSync(join(RACINE, 'node', 'cles-reelles.json'), 'utf8')).cles;
  dire('Étape 7 · clés publiques réelles (node/cles-reelles.json), à comparer caractère par caractère :');
  for (const id of ORDRE_NOEUDS) dire(`  ${id.padEnd(8)} ${cles[id]}`);
  const attendu = blocZero('reelle', cles).hash;
  dire(`  empreinte des clés ${empreinteCles(cles)}`);
  dire(`  bloc zéro réel     ${attendu}`);
  let ok = true;
  for (const r of await statuts(noeuds)) {
    if (r.erreur) {
      dire(`  —     ${r.n.id.padEnd(8)} ${r.erreur}`);
      continue;
    }
    const bon = r.s.genesis_hash === attendu;
    ok &&= bon;
    dire(`  ${bon ? 'OK   ' : 'ÉCHEC'} ${r.n.id.padEnd(8)} annonce ${court(r.s.genesis_hash)}${bon ? '' : ' (encore en essai, ou une clé mal copiée)'}`);
  }
  return ok;
}

// ---------- Programme ----------

async function principal() {
  const o = lireOptions(process.argv.slice(2));
  const noeuds = o.noeuds ? lireNoeuds(o.noeuds) : noeudsDepuisEnv(process.env);
  const chaine = o.chaine || process.env.CHAINE || 'essai';
  if (noeuds.length !== 3) {
    console.error(`Trois nœuds attendus, ${noeuds.length} trouvés : --noeuds noeud-a=…:8080,noeud-b=…:8080,noeud-c=…:8080 (ou PEERS et HOST_NODE dans .env)`);
    return 2;
  }
  dire(`Nœuds : ${noeuds.map((n) => `${n.id}=${n.hote}:${n.port}`).join(', ')}`);
  const reference = o.reference || REFERENCE_DEFAUT;
  const duree = Number(o.duree || 120);
  let ok;
  switch (o.etape) {
    case 'etat':
      ok = await etat(noeuds, chaine);
      break;
    case 'horloges':
      ok = await horloges(noeuds, reference);
      break;
    case 'tete':
      ok = await tete(noeuds, duree);
      break;
    case 'suivre':
      ok = await suivre(noeuds);
      break;
    case 'zero':
      ok = await zero(noeuds);
      break;
    case 'tout':
      ok = (await etat(noeuds, chaine)) & (await horloges(noeuds, reference)) & (await tete(noeuds, duree));
      break;
    default:
      console.error(`Étape inconnue : ${o.etape} (etat, horloges, tete, suivre, zero ou tout)`);
      return 2;
  }
  dire(ok ? '\nRésultat : OK' : '\nRésultat : ÉCHEC (voir les lignes ci-dessus)');
  ecrireRapport(o.etape);
  return ok ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await principal();
}
