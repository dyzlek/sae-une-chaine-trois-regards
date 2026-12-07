// Tests de N1 : configuration, horloge injectable, chargement depuis chaines.json, règle de relance.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { lireConfig } from '../node/config.js';
import { horlogeFixe, horlogeQuiDefile, horlogeDepuisConfig } from '../node/horloge.js';
import { chargerChaine, listerChaines, chaineDepuisConfig, GENESIS_HASH_ESSAI } from '../node/chaines-test.js';
import { delaiRelance, apresArret } from '../scripts/relance.js';
import { lireArguments } from '../scripts/lanceur.js';
import { CODE_CONFIG_INVALIDE } from '../scripts/codes-sortie.js';

const HEURE_SIMULEE = 1796889615000; // spec v1.1 §10.2

test('horloge fixe : rend l\'heure injectée, se règle et s\'avance', () => {
  const h = horlogeFixe(HEURE_SIMULEE);
  assert.equal(h.maintenant(), HEURE_SIMULEE);
  assert.equal(h.maintenant(), HEURE_SIMULEE);
  h.avancer(5000);
  assert.equal(h.maintenant(), HEURE_SIMULEE + 5000);
  h.regler(1796889672000);
  assert.equal(h.maintenant(), 1796889672000);
  assert.throws(() => horlogeFixe(-1), RangeError);
  assert.throws(() => horlogeFixe(1.5), RangeError);
});

test('horloge qui défile : part de l\'heure injectée et suit le repère monotone', () => {
  let repere = 1000;
  const h = horlogeQuiDefile(HEURE_SIMULEE, { repere: () => repere });
  assert.equal(h.maintenant(), HEURE_SIMULEE);
  repere += 2500.7;
  assert.equal(h.maintenant(), HEURE_SIMULEE + 2500);
});

test('horloge choisie d\'après la configuration', () => {
  assert.equal(horlogeDepuisConfig(lireConfig({})).type, 'systeme');
  const fixe = horlogeDepuisConfig(lireConfig({ TEST_HEURE: String(HEURE_SIMULEE) }));
  assert.equal(fixe.type, 'fixe');
  assert.equal(fixe.maintenant(), HEURE_SIMULEE);
  assert.equal(horlogeDepuisConfig(lireConfig({ TEST_HEURE: '1', TEST_HORLOGE: 'defile' })).type, 'defile');
});

test('chaines.json : les chaînes de départ se chargent et partent du bloc zéro d\'essai', () => {
  const noms = listerChaines();
  for (const nom of ['genese', 'genese+bloc1', 'chaine-12']) assert.ok(noms.includes(nom), nom);
  for (const nom of noms) assert.equal(chargerChaine(nom)[0].hash, GENESIS_HASH_ESSAI, nom);

  assert.equal(chargerChaine('genese').length, 1);
  const b1 = chargerChaine('genese+bloc1');
  assert.equal(b1.length, 2);
  assert.equal(b1[1].hash, '7c8f7209446cda42875929688c6e65510decac8e0119d7cdc7ddf2b5ed5bc6be');
  assert.equal(b1[1].messages[0].content, 'Il pleut sur Béziers ce matin.');
  assert.equal(chargerChaine('chaine-12').at(-1).hash, '037a69c5165b2274e6dc2f97fcf22a4b3570c15209b29cd3b470269fcbabbdaf');
});

test('chaines.json : copie indépendante, nom inconnu refusé', () => {
  const a = chargerChaine('genese+bloc1');
  a[1].hash = 'modifie';
  assert.notEqual(chargerChaine('genese+bloc1')[1].hash, 'modifie');
  assert.throws(() => chargerChaine('inexistante'), /inconnue/);
});

test('mode test : chaîne chargée d\'après la configuration, seulement avec CHAINE=essai', () => {
  assert.equal(chaineDepuisConfig(lireConfig({})), null);
  const c = chaineDepuisConfig(lireConfig({ TEST_CHAINE: 'genese+bloc1', TEST_HEURE: String(HEURE_SIMULEE) }));
  assert.equal(c.length, 2);
  assert.throws(() => lireConfig({ CHAINE: 'reelle', TEST_CHAINE: 'genese' }), /réservés à la chaîne d'essai/);
  assert.throws(() => lireConfig({ CHAINE: 'reelle', TEST_HEURE: '1' }), /réservés à la chaîne d'essai/);
});

test('configuration : valeurs par défaut et pairs', () => {
  const c = lireConfig({ PEERS: 'noeud-a=127.0.0.1:8080, noeud-b=127.0.0.2:8080' });
  assert.equal(c.nodeId, 'noeud-c');
  assert.equal(c.chaine, 'essai');
  assert.equal(c.portNode, 8080);
  assert.equal(c.dbPath, 'data/node-essai.db');
  assert.equal(c.ia.mode, 'simulee');
  assert.deepEqual(c.pairs, [
    { id: 'noeud-a', hote: '127.0.0.1', port: 8080 },
    { id: 'noeud-b', hote: '127.0.0.2', port: 8080 },
  ]);
});

test('configuration : erreurs regroupées', () => {
  assert.throws(() => lireConfig({ NODE_ID: 'noeud-z' }), /NODE_ID/);
  assert.throws(() => lireConfig({ CHAINE: 'test' }), /CHAINE/);
  assert.throws(() => lireConfig({ PEERS: 'noeud-c=x:8080' }), /le nœud lui-même/);
  assert.throws(() => lireConfig({ PEERS: 'noeud-a:8080' }), /id=adresse:port/);
  assert.throws(() => lireConfig({ NODE_SEED_HEX: 'abc' }), /64 caractères/);
  assert.throws(() => lireConfig({ PORT_NODE: '99999' }), /PORT_NODE/);
  // Chaîne réelle : jamais d'adresse de boucle locale (spec §6.1), jamais d'IA sur l'essai (spec §9).
  assert.throws(() => lireConfig({ CHAINE: 'reelle', PEERS: 'noeud-a=127.0.0.1:8080' }), /boucle locale/);
  assert.throws(() => lireConfig({ IA_MODE: 'reelle' }), /IA_MODE=reelle est interdit/);
  assert.doesNotThrow(() => lireConfig({ CHAINE: 'reelle', IA_MODE: 'reelle', PEERS: 'noeud-a=100.64.0.1:8080' }));
  try {
    lireConfig({ NODE_ID: 'x', CHAINE: 'y' });
    assert.fail('aurait dû échouer');
  } catch (e) {
    assert.equal(e.erreurs.length, 2);
  }
});

test('relance : délai doublé jusqu\'à 30 s, remis à 1 s après 60 s de marche', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(delaiRelance), [1000, 2000, 4000, 8000, 16000, 30000, 30000]);
  let n = 0;
  const delais = [];
  for (let i = 0; i < 4; i++) {
    const d = apresArret({ code: 1, dureeMs: 500, echecsRapides: n, arretDemande: false });
    assert.equal(d.relancer, true);
    delais.push(d.delai);
    n = d.echecsRapides;
  }
  assert.deepEqual(delais, [1000, 2000, 4000, 8000]);
  const stable = apresArret({ code: 1, dureeMs: 120_000, echecsRapides: n, arretDemande: false });
  assert.deepEqual(stable, { relancer: true, delai: 1000, echecsRapides: 0 });
});

test('relance : jamais pendant un arrêt demandé, ni sur une configuration invalide', () => {
  assert.equal(apresArret({ code: 0, dureeMs: 10, echecsRapides: 0, arretDemande: true }).relancer, false);
  assert.equal(apresArret({ code: CODE_CONFIG_INVALIDE, dureeMs: 10, echecsRapides: 0, arretDemande: false }).relancer, false);
});

test('lanceur : arguments', () => {
  assert.deepEqual(lireArguments([]), { env: '.env', seulement: ['noeud', 'worker', 'app'] });
  assert.deepEqual(lireArguments(['--env', '.env.noeud-a', '--seulement', 'noeud']), { env: '.env.noeud-a', seulement: ['noeud'] });
  assert.throws(() => lireArguments(['--seulement', 'tout']), /--seulement/);
  assert.throws(() => lireArguments(['--x']), /inconnu/);
});
