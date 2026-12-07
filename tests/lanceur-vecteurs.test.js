// Tests du lanceur T1 lui-même : il rejoue des cas écrits au format commun (spec 10.2),
// il échoue quand l'attendu est faux, et il trouve les cas rangés dans des sous-dossiers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chargerChaine } from '../node/chaines-test.js';
import { jouerCas, optionsDuCas, trouverVecteurs } from './vecteurs.js';

const BLOC1 = chargerChaine('genese+bloc1')[1];
const MSG = BLOC1.messages[0]; // le message de 2.1
const HEURE = 1796889615000;

const requete = (numero, etapes, etat = {}) => ({
  version_spec: '1.1',
  numero,
  type: 'requete',
  etat_initial: { chaine: 'genese', file_d_attente: [], heure_du_noeud: HEURE, ...etat },
  etapes,
});
const post = (chemin, corps) => ({ methode: 'POST', chemin: `/api/v1/${chemin}`, corps });

test('cas 1 et 2 de la spec au format commun : 201 puis 200 known', () => {
  jouerCas(requete(2, [
    { requete: post('messages', MSG), attendu: { statut: 201 } },
    { requete: post('messages', MSG), attendu: { statut: 200 } },
  ]));
});

test('cas 9 : bloc 1 accepté, rejoué → 200 known, la file se vide', () => {
  jouerCas(requete(9, [
    { requete: post('messages', MSG), attendu: { statut: 201 } },
    { requete: { methode: 'GET', chemin: '/api/v1/status' }, attendu: { statut: 200, height: 0, queue_size: 1 } },
    { requete: post('blocks', BLOC1), attendu: { statut: 201 } },
    { requete: post('blocks', BLOC1), attendu: { statut: 200 } },
    { requete: { methode: 'GET', chemin: '/api/v1/status' }, attendu: { statut: 200, height: 1, queue_size: 0, tip_hash: BLOC1.hash } },
  ]));
});

test('cas 27 : JSON illisible puis message sans signature → 400 MESSAGE_FORMAT', () => {
  const { signature, ...sansSignature } = MSG;
  jouerCas(requete(27, [
    { requete: { methode: 'POST', chemin: '/api/v1/messages', corps_brut: '{' }, attendu: { statut: 400, error: 'MESSAGE_FORMAT' } },
    { requete: post('messages', sansSignature), attendu: { statut: 400, error: 'MESSAGE_FORMAT' } },
  ]));
});

test('GET /blocks : limit=21 → 400 BAD_QUERY, from au-delà de la hauteur → liste vide', () => {
  jouerCas(requete(0, [
    { requete: { methode: 'GET', chemin: '/api/v1/blocks?from=1&limit=21' }, attendu: { statut: 400, error: 'BAD_QUERY' } },
    { requete: { methode: 'GET', chemin: '/api/v1/blocks?from=5' }, attendu: { statut: 200, blocks: [] } },
  ]));
});

test('message déjà connu : 200 avant la fenêtre de 60 s (3.1.6 avant 3.1.7)', () => {
  jouerCas(requete(0, [{ requete: post('messages', MSG), attendu: { statut: 200 } }], {
    chaine: 'genese+bloc1',
    heure_du_noeud: HEURE + 3_600_000,
  }));
});

test('le lanceur échoue si l\'attendu est faux (statut, error ou autre champ)', () => {
  assert.throws(() => jouerCas(requete(1, [{ requete: post('messages', MSG), attendu: { statut: 422 } }])), /statut 201/);
  assert.throws(
    () => jouerCas(requete(23, [{ requete: post('blocks', BLOC1), attendu: { statut: 201, error: 'X' } }])),
    /error/,
  );
  assert.throws(
    () => jouerCas(requete(0, [{ requete: { methode: 'GET', chemin: '/api/v1/status' }, attendu: { statut: 200, syncing: true } }])),
    /syncing/,
  );
});

test('le lanceur refuse ce qu\'il ne sait pas jouer', () => {
  assert.throws(() => jouerCas({ ...requete(0, []), type: 'inconnu' }), /type de cas inconnu/);
  assert.throws(() => jouerCas({ ...requete(0, []), version_spec: '2.0' }), /version_spec/);
  assert.throws(
    () => jouerCas(requete(0, [{ apres: 'redémarrage du nœud', requete: post('messages', MSG), attendu: { statut: 201 } }])),
    /non pris en charge/,
  );
});

test('options : scénario → skip, attente de 429 → todo', () => {
  assert.ok(optionsDuCas({ type: 'scenario' }).skip);
  assert.ok(optionsDuCas(requete(17, [{ requete: post('messages', MSG), attendu: { statut: 429, error: 'RATE_LIMIT' } }])).todo);
  assert.deepEqual(optionsDuCas(requete(1, [])), {});
});

test('les cas sont trouvés dans les sous-dossiers et triés par numéro', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'vecteurs-'));
  try {
    mkdirSync(join(dossier, 'binome-1'));
    writeFileSync(join(dossier, 'binome-1', 'cas-05.json'), JSON.stringify(requete(5, [])));
    writeFileSync(join(dossier, 'cas-23.json'), JSON.stringify(requete(23, [])));
    writeFileSync(join(dossier, 'chaines.json'), '{}');
    writeFileSync(join(dossier, 'cas-x.json'), '{}');
    assert.deepEqual(trouverVecteurs(dossier).map((v) => v.cas.numero), [5, 23]);
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
});
