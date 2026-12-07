// Processus 2 : le nœud (dossier §2). Branche la configuration (N1), les clés et la validité (N2, N3),
// la base SQLite (N4), les routes de la spec (N5), la production (N6), le sondage et le rattrapage (N7).
// À venir : API interne 127.0.0.1:8081 (N8, filtre avant signature), nouvelles tentatives d'écoute (N9).

import { lookup } from 'node:dns/promises';
import { blocZero } from './crypto.js';
import { chargerCles } from './cles.js';
import { lireConfig, resumeConfig } from './config.js';
import { horlogeDepuisConfig } from './horloge.js';
import { chaineDepuisConfig } from './chaines-test.js';
import { creerNoeud, SONDAGE_MS } from './noeud.js';
import { creerServeur } from './serveur.js';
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

// Base : un fichier par chaîne ; en mode test avec TEST_CHAINE, une base en mémoire chargée depuis chaines.json.
const zero = blocZero(config.chaine, cles);
let stockage;
try {
  const chaineTest = chaineDepuisConfig(config);
  if (chaineTest) {
    stockage = ouvrirStockage(':memory:', { blocZero: zero });
    for (const b of chaineTest.slice(1)) stockage.ajouterBloc(b, horloge.maintenant());
  } else {
    stockage = ouvrirStockage(config.dbPath, { blocZero: zero });
  }
} catch (e) {
  quitterConfigInvalide(e.message);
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
serveur.on('error', (e) => {
  // EADDRNOTAVAIL : l'IP Tailscale n'est pas (encore) là. Le lanceur relance avec un délai croissant (N9 à venir).
  console.error(`écoute impossible sur ${config.hostNode}:${config.portNode} : ${e.code ?? e.message}`);
  process.exit(1);
});
serveur.listen(config.portNode, config.hostNode, async () => {
  console.log(`API de la spec sur http://${config.hostNode}:${config.portNode}/api/v1`);
  await resoudrePairs();
  minuteries.push(setInterval(() => resoudrePairs().catch(() => {}), SONDAGE_MS));
  try {
    await noeud.demarrer();
    console.log('rattrapage de démarrage terminé : production et sondage en route');
  } catch (e) {
    console.error(`démarrage : ${e.stack ?? e.message}`);
  }
});

const minuteries = [];
function arreter(signal) {
  console.log(`arrêt (${signal})`);
  noeud.arreter();
  for (const m of minuteries) clearInterval(m);
  serveur.close();
  stockage.fermer();
  process.exit(0);
}
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
