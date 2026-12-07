// Processus 3 : le worker IA (dossier §2 et §5). IA simulée (A2a), pannes et nouvel essai (A3),
// retraitement (A4), export JSON (A5) ; à venir : appel OpenRouter réel (A2b).
// Il ne parle jamais au nœud : il lit et écrit SQLite. Son plantage ne touche pas la chaîne.

import { lireConfig } from '../node/config.js';
import { horlogeDepuisConfig } from '../node/horloge.js';
import { ouvrirStockage } from '../node/stockage.js';
import { CODE_CONFIG_INVALIDE } from '../scripts/codes-sortie.js';
import { exporterResultats } from './export.js';
import { creerIASimulee, MODELE_SIMULE } from './ia-simulee.js';
import { creerWorker } from './worker.js';

let config;
try {
  config = lireConfig();
} catch (e) {
  console.error(e.message);
  process.exit(CODE_CONFIG_INVALIDE);
}

console.log(`démarrage : IA_MODE=${config.ia.mode}, chaîne ${config.chaine}, base ${config.dbPath}`);

const journal = { info: (m) => console.log(m), warn: (m) => console.warn(`ATTENTION ${m}`) };
// Ouvre la base du nœud (et la crée ou la met à jour si le worker démarre avant lui). Sans bloc zéro :
// c'est le nœud qui l'écrit et le vérifie.
const stockage = ouvrirStockage(config.dbPath);

const horloge = horlogeDepuisConfig(config);

// A5 : export JSON de ai_results dans data/exports/ (toutes les 50 lignes et à l'arrêt).
function exporter() {
  const e = exporterResultats(stockage.db, { dossier: config.ia.exports, chaine: config.chaine, heure: horloge.maintenant() });
  console.log(`export : ${e.lignes} ligne(s) de ai_results dans ${e.chemin}`);
}

let worker = null;
if (config.ia.mode === 'simulee') {
  const panne = config.ia.panne === 'aucune' ? '' : `, panne imitée : ${config.ia.panne}`;
  console.log(`IA simulée : aucun appel réseau, aucun quota OpenRouter consommé${panne}`);
  worker = creerWorker({
    db: stockage.db,
    appeler: creerIASimulee({ panne: config.ia.panne }),
    modeleDemande: MODELE_SIMULE,
    modeleSecours: `${MODELE_SIMULE}-secours`,
    reglages: config.ia,
    horloge,
    exporter,
    journal,
  });
  worker.demarrer();
} else {
  // IA_MODE=reelle n'est possible que sur la chaîne réelle (config.js). L'appel OpenRouter arrive en A2b :
  // d'ici là, on n'écrit RIEN (jamais de valeurs simulées sur la chaîne réelle) et l'œuvre garde ses
  // valeurs locales.
  console.warn('ATTENTION IA_MODE=reelle : appel OpenRouter pas encore fait (A2b), le worker attend sans rien écrire');
}

const veille = setInterval(() => {}, 60_000);

function arreter(signal) {
  console.log(`arrêt (${signal})`);
  worker?.arreter();
  clearInterval(veille);
  try {
    exporter();
  } catch (e) {
    console.warn(`ATTENTION export à l'arrêt : ${e.message}`);
  }
  stockage.fermer();
  process.exit(0);
}
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
