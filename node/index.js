// Processus 2 : le nœud (dossier §2). Branche la configuration (N1), les clés et la validité (N2, N3),
// la base SQLite (N4), les routes de la spec (N5), la production (N6), le sondage et le rattrapage (N7),
// l'API interne 127.0.0.1:PORT_INTERNAL (N8, filtre avant signature) et l'écoute avec nouvelles
// tentatives si l'IP Tailscale manque (N9).

import { lookup } from 'node:dns/promises';
import { creerApiInterne } from './api-interne.js';
import { blocZero } from './crypto.js';
import { chargerCles } from './cles.js';
import { lireConfig, resumeConfig } from './config.js';
import { chargerListe } from './filtre.js';
import { horlogeDepuisConfig } from './horloge.js';
import { chaineDepuisConfig } from './chaines-test.js';
import { CONFIRMATION_BLOCS, creerNoeud, SONDAGE_MS } from './noeud.js';
import { creerServeur } from './serveur.js';
import { ecouterAvecReprises } from './ecoute.js';
import { ouvrirStockage } from './stockage.js';
import { CODE_CONFIG_INVALIDE } from '../scripts/codes-sortie.js';

function quitterConfigInvalide(message) {
  console.error(message);
  process.exit(CODE_CONFIG_INVALIDE);
}

let config;
try {
  config = lireConfig();
} catch (e) {
  quitterConfigInvalide(e.message);
}
if (!config.hostNode) {
  quitterConfigInvalide('HOST_NODE manque : IP Tailscale du poste (100.x.y.z), ou 127.0.0.3 en test sur un seul PC (dossier §11)');
}

const horloge = horlogeDepuisConfig(config);
const journal = {
  info: (m) => console.log(m),
  warn: (m) => console.warn(`ATTENTION ${m}`),
};

// Clés de la chaîne (essai : clés de test ; réelle : node/cles-reelles.json + NODE_SEED_HEX).
let cles;
let graine;
try {
  ({ cles, graine } = chargerCles(config));
} catch (e) {
  quitterConfigInvalide(e.message);
}

// Base : un fichier par chaîne (DB_PATH), partagé avec le worker et l'application.
// En mode test avec TEST_CHAINE, la chaîne de chaines.json est écrite DANS ce fichier (et non en mémoire),
// pour que l'application et le worker la voient aussi.
const zero = blocZero(config.chaine, cles);
let stockage;
try {
  stockage = ouvrirStockage(config.dbPath, { blocZero: zero });
  const chaineTest = chaineDepuisConfig(config);
  if (chaineTest) chargerChaineTest(stockage, chaineTest, config);
} catch (e) {
  stockage?.fermer();
  quitterConfigInvalide(e.message);
}

/**
 * Écrit la chaîne de test dans une base vide (bloc zéro seul). Une base qui commence déjà par
 * cette chaîne est gardée (relance par le lanceur). Toute autre base est refusée : on n'efface jamais
 * une base à la place de l'utilisateur.
 */
function chargerChaineTest(base, chaineTest, { dbPath, test }) {
  const h = base.hauteur();
  const fin = chaineTest.at(-1);
  // Déjà chargée (et peut-être prolongée depuis par la production) : on garde.
  if (h >= fin.index && base.lireBloc(fin.index).hash === fin.hash) return;
  if (h !== 0) {
    throw new Error(
      `TEST_CHAINE=${test.chaine} : ${dbPath} contient déjà une autre chaîne (hauteur ${h}). ` +
        'Supprimer ce fichier (et ses -wal, -shm) ou choisir un autre DB_PATH.',
    );
  }
  for (const b of chaineTest.slice(1)) base.ajouterBloc(b, horloge.maintenant());
  // Spec 5.3, condition 1 : les blocs qui ont déjà 3 blocs au-dessus sont confirmés (P4).
  if (fin.index > CONFIRMATION_BLOCS) base.confirmerJusqua(fin.index - CONFIRMATION_BLOCS, horloge.maintenant());
}

const noeud = creerNoeud({
  nodeId: config.nodeId,
  chaine: config.chaine,
  cles,
  graine,
  stockage,
  horloge,
  pairs: config.pairs,
  adresseLocale: config.hostNode,
  journal,
});

// Table « adresse → identifiant » (spec 6.1, I3) : noms Tailscale résolus au démarrage puis à chaque sondage.
async function resoudrePairs() {
  const table = [];
  for (const p of config.pairs) {
    try {
      const { address } = await lookup(p.hote, { family: 4 });
      table.push([address, p.id]);
    } catch {
      table.push([p.hote, p.id]);
    }
  }
  noeud.majTableAdresses(table);
}

console.log('démarrage', JSON.stringify(resumeConfig(config)));
console.log(`horloge ${horloge.type} : ${new Date(horloge.maintenant()).toISOString()}`);
const t = stockage.tete();
console.log(`chaîne ${config.chaine} : bloc zéro ${zero.hash.slice(0, 8)}…, hauteur ${t.index}, tête ${t.hash.slice(0, 8)}…, file ${stockage.tailleFile()}`);

const serveur = creerServeur(noeud, journal);
// N9 : si l'IP Tailscale n'est pas encore là (EADDRNOTAVAIL), nouvel essai toutes les 5 s (node/ecoute.js).
const ecoute = ecouterAvecReprises(serveur, { port: config.portNode, hote: config.hostNode, journal });
ecoute.then(
  async ({ tentatives }) => {
    const apres = tentatives > 1 ? ` (après ${tentatives} tentatives)` : '';
    console.log(`API de la spec sur http://${config.hostNode}:${config.portNode}/api/v1${apres}`);
    await resoudrePairs();
    minuteries.push(setInterval(() => resoudrePairs().catch(() => {}), SONDAGE_MS));
    try {
      await noeud.demarrer();
      console.log('rattrapage de démarrage terminé : production et sondage en route');
    } catch (e) {
      console.error(`démarrage : ${e.stack ?? e.message}`);
    }
  },
  (e) => {
    // Port déjà pris, droits… : attendre ne règle rien. Le lanceur relance avec un délai croissant.
    console.error(`écoute impossible sur ${config.hostNode}:${config.portNode} : ${e.code ?? e.message}`);
    process.exit(1);
  },
);

// API interne (N8) : seulement sur 127.0.0.1, appelée par le serveur de l'application.
const listes = {};
for (const [cle, nom] of [['interdits', 'mots-interdits'], ['detresse', 'mots-detresse']]) {
  const l = chargerListe(nom);
  listes[cle] = l.liste;
  if (l.exemple) journal.warn(`${nom} : liste d'exemple utilisée (${l.liste.length} entrées) ; la vraie liste va dans config/${nom}.txt`);
  else journal.info(`${nom} : ${l.liste.length} entrées`);
}
const apiInterne = creerApiInterne(noeud, { horloge, journal, ...listes });
apiInterne.on('error', (e) => {
  console.error(`API interne : écoute impossible sur 127.0.0.1:${config.portInternal} : ${e.code ?? e.message}`);
  process.exit(1);
});
apiInterne.listen(config.portInternal, '127.0.0.1', () => {
  console.log(`API interne sur http://127.0.0.1:${config.portInternal}/internal/messages`);
});

const minuteries = [];
function arreter(signal) {
  console.log(`arrêt (${signal})`);
  ecoute.arreter();
  noeud.arreter();
  for (const m of minuteries) clearInterval(m);
  serveur.close();
  apiInterne.close();
  stockage.fermer();
  process.exit(0);
}
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
