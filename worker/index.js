// Processus 3 : le worker IA (dossier §2 et §5). IA simulée (A2a) ou appel OpenRouter réel (A2b),
// pannes et nouvel essai (A3), retraitement (A4), export JSON (A5).
// Il ne parle jamais au nœud : il lit et écrit SQLite. Son plantage ne touche pas la chaîne.

import { lireConfig } from '../node/config.js';
import { horlogeDepuisConfig } from '../node/horloge.js';
import { ouvrirStockage } from '../node/stockage.js';
import { CODE_CONFIG_INVALIDE } from '../scripts/codes-sortie.js';
import { exporterResultats } from './export.js';
import { creerIASimulee, MODELE_SIMULE } from './ia-simulee.js';
import { creerAppelOpenRouter, verifierCle } from './openrouter.js';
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
const commun = { db: stockage.db, reglages: config.ia, horloge, exporter, journal };
if (config.ia.mode === 'simulee') {
  const panne = config.ia.panne === 'aucune' ? '' : `, panne imitée : ${config.ia.panne}`;
  console.log(`IA simulée : aucun appel réseau, aucun quota OpenRouter consommé${panne}`);
  worker = creerWorker({
    ...commun,
    appeler: creerIASimulee({ panne: config.ia.panne }),
    modeleDemande: MODELE_SIMULE,
    modeleSecours: `${MODELE_SIMULE}-secours`,
  });
} else {
  // A2b · IA_MODE=reelle n'est possible que sur la chaîne réelle (config.js : la chaîne d'essai ne passe
  // jamais par l'IA). Sans clé, on s'arrête sans relance (D-036) : le nœud et l'application continuent,
  // l'œuvre garde ses valeurs locales.
  if (!config.ia.cleApi) {
    console.error('IA_MODE=reelle : OPENROUTER_API_KEY manque dans .env (le worker ne démarre pas)');
    stockage.fermer();
    process.exit(CODE_CONFIG_INVALIDE);
  }
  console.log(
    `IA réelle : ${config.ia.modele} (secours ${config.ia.secours}), lots de ${config.ia.tailleLot}, ` +
      `${config.ia.maxParJour} requêtes par jour au plus`,
  );
  // Vérifie la clé sans consommer de requête ; un échec ici n'arrête rien (le réseau peut revenir).
  verifierCle({ cleApi: config.ia.cleApi }).then((v) => {
    if (v.ok) console.log(`clé OpenRouter valide (${v.gratuit ? 'offre gratuite' : 'offre avec crédits'})`);
    else console.warn(`ATTENTION clé OpenRouter : ${v.raison}`);
  });
  worker = creerWorker({
    ...commun,
    appeler: creerAppelOpenRouter({ cleApi: config.ia.cleApi }),
    modeleDemande: config.ia.modele,
    modeleSecours: config.ia.secours,
  });
}
worker.demarrer();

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
