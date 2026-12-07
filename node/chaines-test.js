// Chargement d'une chaîne de départ depuis tests/vectors/chaines.json (spec v1.1 §10.2, mode test).
// Ce module ne valide PAS les blocs (règles 3.2 : tâche N3) : il contrôle seulement que le fichier
// a la forme attendue et que la chaîne part bien du bloc zéro d'essai, pour qu'un mauvais nom
// ou un fichier périmé se voie tout de suite.

import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RACINE_DEPOT = fileURLToPath(new URL('../', import.meta.url));
export const FICHIER_CHAINES = resolve(RACINE_DEPOT, 'tests/vectors/chaines.json');

// Bloc zéro de la chaîne d'essai (spec §2.3, §10.3 étape 1).
export const GENESIS_HASH_ESSAI = '9af1db54d0c85ea360676841bb029ce5371987373ad199f80ba7d3f5ba652b08';

function cheminAbsolu(fichier) {
  return isAbsolute(fichier) ? fichier : resolve(RACINE_DEPOT, fichier);
}

export function lireFichierChaines(fichier = FICHIER_CHAINES) {
  const chemin = cheminAbsolu(fichier);
  let donnees;
  try {
    donnees = JSON.parse(readFileSync(chemin, 'utf8'));
  } catch (e) {
    throw new Error(`Impossible de lire ${chemin} : ${e.message}`);
  }
  if (!donnees || typeof donnees.chaines !== 'object') {
    throw new Error(`${chemin} : champ « chaines » absent`);
  }
  return donnees.chaines;
}

export function listerChaines(fichier = FICHIER_CHAINES) {
  return Object.keys(lireFichierChaines(fichier));
}

// Renvoie une copie profonde des blocs (le test peut la modifier sans toucher au fichier).
export function chargerChaine(nom, fichier = FICHIER_CHAINES) {
  const chaines = lireFichierChaines(fichier);
  if (!Object.hasOwn(chaines, nom)) {
    throw new Error(`Chaîne « ${nom} » inconnue. Disponibles : ${Object.keys(chaines).join(', ')}`);
  }
  const blocs = structuredClone(chaines[nom]);
  verifierForme(nom, blocs);
  return blocs;
}

function verifierForme(nom, blocs) {
  if (!Array.isArray(blocs) || blocs.length === 0) {
    throw new Error(`Chaîne « ${nom} » : liste de blocs vide ou absente`);
  }
  if (blocs[0].hash !== GENESIS_HASH_ESSAI) {
    throw new Error(`Chaîne « ${nom} » : ne part pas du bloc zéro d'essai (${GENESIS_HASH_ESSAI.slice(0, 8)}…)`);
  }
  blocs.forEach((b, i) => {
    if (b.index !== i) throw new Error(`Chaîne « ${nom} » : bloc ${i} a l'index ${b.index}`);
    if (i > 0 && b.previous_hash !== blocs[i - 1].hash) {
      throw new Error(`Chaîne « ${nom} » : le bloc ${i} ne suit pas le bloc ${i - 1}`);
    }
  });
}

// État de départ d'un nœud en mode test : la chaîne et son horloge, lus depuis la config.
// Renvoie null hors mode test (le nœud lira alors sa base SQLite, tâche N4).
export function chaineDepuisConfig(config) {
  if (!config.test?.chaine) return null;
  if (config.chaine !== 'essai') throw new Error('Une chaîne de test ne se charge qu\'avec CHAINE=essai');
  return chargerChaine(config.test.chaine, config.test.fichier);
}
