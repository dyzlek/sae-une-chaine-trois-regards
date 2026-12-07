// Processus 1 : le serveur de l'application (dossier §2). Lancé par npm start (scripts/lanceur.js)
// ou seul par npm run app. La logique est dans app/serveur.js.

import { lireConfig } from '../node/config.js';
import { horlogeDepuisConfig } from '../node/horloge.js';
import { ouvrirStockage } from '../node/stockage.js';
import { chargerListe } from '../node/filtre.js';
import { CODE_CONFIG_INVALIDE } from '../scripts/codes-sortie.js';
import { creerApp } from './serveur.js';

let config;
try {
  config = lireConfig();
} catch (e) {
  console.error(e.message);
  process.exit(CODE_CONFIG_INVALIDE);
}

// La base appartient au nœud : l'application l'ouvre sans bloc zéro (elle n'écrit jamais la chaîne).
const stockage = ouvrirStockage(config.dbPath);
const horloge = horlogeDepuisConfig(config);
// Liste de mots de la charte §4, pour `masquer` des valeurs locales (A1) : la vraie si elle existe, sinon l'exemple.
const interdits = chargerListe('mots-interdits').liste;
const app = creerApp({ stockage, config, horloge, interdits });

const serveur = app.listen(config.app.port, config.app.hote, () => {
  console.log(`page sur http://${config.app.hote}:${config.app.port} (base ${config.dbPath}, chaîne ${config.chaine})`);
});
serveur.on('error', (e) => {
  console.error(`écoute impossible sur ${config.app.hote}:${config.app.port} : ${e.message}`);
  process.exit(1);
});

function arreter(signal) {
  console.log(`arrêt (${signal})`);
  app.locals.arreter();
  serveur.close(() => {
    stockage.fermer();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2_000).unref();
}
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
