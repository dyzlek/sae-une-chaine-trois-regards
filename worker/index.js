// Processus 3 : le worker IA (dossier §2 et §5). Point d'entrée seulement, pour l'instant.
// À venir : IA simulée (A2a), appel OpenRouter réel (A2b), pannes (A3), export (A5).
// Il ne parle jamais au nœud : il lit et écrit SQLite. Son plantage ne touche pas la chaîne.

import { lireConfig } from '../node/config.js';
import { CODE_CONFIG_INVALIDE } from '../scripts/codes-sortie.js';

let config;
try {
  config = lireConfig();
} catch (e) {
  console.error(e.message);
  process.exit(CODE_CONFIG_INVALIDE);
}

console.log(`démarrage : IA_MODE=${config.ia.mode}, chaîne ${config.chaine}, base ${config.dbPath}`);
if (config.chaine === 'essai') console.log('chaîne d\'essai : aucun appel à l\'IA (spec §9)');

const veille = setInterval(() => {}, 60_000);

function arreter(signal) {
  console.log(`arrêt (${signal})`);
  clearInterval(veille);
  process.exit(0);
}
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
