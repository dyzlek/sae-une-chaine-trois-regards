// Processus 2 : le nœud (dossier §2). Point d'entrée seulement, pour l'instant.
// À venir : empreintes et signatures (N2), validité (N3), SQLite (N4), routes de la spec (N5),
// production (N6), sondage et rattrapage (N7), API interne (N8), nouvelles tentatives d'écoute (N9).

import { lireConfig, resumeConfig } from './config.js';
import { horlogeDepuisConfig } from './horloge.js';
import { chaineDepuisConfig } from './chaines-test.js';
import { CODE_CONFIG_INVALIDE } from '../scripts/codes-sortie.js';

let config;
try {
  config = lireConfig();
} catch (e) {
  console.error(e.message);
  process.exit(CODE_CONFIG_INVALIDE);
}

const horloge = horlogeDepuisConfig(config);
let chaine;
try {
  chaine = chaineDepuisConfig(config);
} catch (e) {
  console.error(e.message);
  process.exit(CODE_CONFIG_INVALIDE);
}

console.log('démarrage', JSON.stringify(resumeConfig(config)));
console.log(`horloge ${horloge.type} : ${new Date(horloge.maintenant()).toISOString()}`);
if (chaine) {
  const tete = chaine.at(-1);
  console.log(`mode test : chaîne « ${config.test.chaine} » chargée, hauteur ${tete.index}, tête ${tete.hash.slice(0, 8)}…`);
} else {
  console.log('chaîne : base SQLite à venir (N4)');
}

// Garde le processus en vie en attendant les routes (N5) et la minuterie de créneau (N6).
const veille = setInterval(() => {}, 60_000);

function arreter(signal) {
  console.log(`arrêt (${signal})`);
  clearInterval(veille);
  process.exit(0);
}
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
