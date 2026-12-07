// Processus 1 : le serveur de l'application (dossier §2). Point d'entrée seulement, pour l'instant.
// À venir : page, lecture SQLite, table events et SSE (P1), écran d'écriture (P2), masquage (P3).

import { lireConfig } from '../node/config.js';
import { CODE_CONFIG_INVALIDE } from '../scripts/codes-sortie.js';

let config;
try {
  config = lireConfig();
} catch (e) {
  console.error(e.message);
  process.exit(CODE_CONFIG_INVALIDE);
}

console.log(`démarrage : écoute prévue sur http://${config.app.hote}:${config.app.port} (P1)`);

const veille = setInterval(() => {}, 60_000);

function arreter(signal) {
  console.log(`arrêt (${signal})`);
  clearInterval(veille);
  process.exit(0);
}
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
