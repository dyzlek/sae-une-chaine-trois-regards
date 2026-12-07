// Processus 3 : le worker IA (dossier §2 et §5). IA simulée (A2a) ; à venir : appel OpenRouter réel
// (A2b), pannes (A3), retraitement (A4), export (A5).
// Il ne parle jamais au nœud : il lit et écrit SQLite. Son plantage ne touche pas la chaîne.

import { lireConfig } from '../node/config.js';
import { horlogeDepuisConfig } from '../node/horloge.js';
import { ouvrirStockage } from '../node/stockage.js';
import { CODE_CONFIG_INVALIDE } from '../scripts/codes-sortie.js';
import { appelerIASimulee, MODELE_SIMULE } from './ia-simulee.js';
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

let worker = null;
if (config.ia.mode === 'simulee') {
  console.log('IA simulée : aucun appel réseau, aucun quota consommé');
  worker = creerWorker({
    db: stockage.db,
    appeler: appelerIASimulee,
    modeleDemande: MODELE_SIMULE,
    reglages: config.ia,
    horloge: horlogeDepuisConfig(config),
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
  stockage.fermer();
  process.exit(0);
}
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
