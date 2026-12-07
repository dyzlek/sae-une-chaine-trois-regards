// Les clés d'une chaîne (spec 2.3.1 : un seul réglage choisit ensemble le bloc zéro et les clés).
//   - essai  : clés de TEST publiques de la spec (10.1), y compris notre graine de test : c'est avec
//              elle que le nœud signe sur la chaîne d'essai, comme les deux autres ;
//   - reelle : clés publiques réelles des trois nœuds (node/cles-reelles.json, publiques, dans Git)
//              et notre graine réelle (NODE_SEED_HEX, dans .env, jamais dans Git).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ORDRE_NOEUDS, clePubliqueDepuisGraine } from './crypto.js';

const lireJson = (relatif) => JSON.parse(readFileSync(fileURLToPath(new URL(relatif, import.meta.url)), 'utf8'));

/**
 * @param {{ chaine: 'essai' | 'reelle', nodeId: string, seedHex: string }} config
 * @returns {{ cles: Record<string, string>, graine: string }}
 * @throws si une clé manque ou si la graine ne correspond pas à la clé publique de notre nœud
 */
export function chargerCles({ chaine, nodeId, seedHex }) {
  let cles;
  let graine;
  if (chaine === 'essai') {
    const test = lireJson('../tests/vectors/cles-de-test.json').noeuds;
    cles = Object.fromEntries(ORDRE_NOEUDS.map((n) => [n, test[n].cle_publique_base64]));
    graine = test[nodeId].graine_privee_hex;
  } else {
    cles = lireJson('./cles-reelles.json').cles;
    const manquantes = ORDRE_NOEUDS.filter((n) => typeof cles[n] !== 'string' || cles[n].length !== 44);
    if (manquantes.length) {
      throw new Error(`CHAINE=reelle : clé publique réelle manquante pour ${manquantes.join(', ')} (node/cles-reelles.json, O3)`);
    }
    graine = seedHex;
    if (!graine) throw new Error('CHAINE=reelle : NODE_SEED_HEX manque dans .env');
  }
  if (clePubliqueDepuisGraine(graine) !== cles[nodeId]) {
    throw new Error(`la graine ne correspond pas à la clé publique de ${nodeId} (chaîne ${chaine})`);
  }
  return { cles, graine };
}
