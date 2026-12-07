// T1 · Lanceur des vecteurs de la spec v1.1 (§10.2, format commun).
//
// Lit tous les fichiers `cas-NN.json` de tests/vectors/ et de ses sous-dossiers (nos cas, et ceux des
// binômes 1 et 2 dès qu'ils sont déposés, par exemple dans tests/vectors/binome-1/), puis rejoue chaque
// cas contre un nœud de test :
//   - `requete` : chaque étape est envoyée au nœud ; on compare `statut` et `error` (seuls contractuels,
//     spec 6.2) et, si la réponse les contient, les autres champs de `attendu` (par exemple `syncing`) ;
//   - `recuperation_de_file` (cas 22) : le message du pair simulé passe par la récupération de file ;
//   - `scenario` : marqué « skip », il se joue en direct sur le réseau (paliers 2 et 3).
// Un cas qui attend `429` est marqué « todo » : les limites de débit attendent la S2 (socle §10.0).
//
// Le nœud vient de tests/pilote-fonctions.js (appel de fonction). Mardi, un pilote HTTP pourra le remplacer.
// Ce module ne déclare aucun test : tests/vecteurs.test.js les déclare (un par cas), et
// tests/lanceur-vecteurs.test.js vérifie que le lanceur sait aussi échouer.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { RACINE_DEPOT } from '../node/chaines-test.js';
import { creerNoeud } from './pilote-fonctions.js';

const DOSSIER = resolve(RACINE_DEPOT, 'tests/vectors');
const VERSIONS_ACCEPTEES = ['1.0', '1.1'];

export function trouverVecteurs(dossier = DOSSIER) {
  return readdirSync(dossier, { recursive: true })
    .map(String)
    .filter((f) => /(^|[\\/])cas-\d+\.json$/.test(f))
    .map((f) => {
      const chemin = join(dossier, f);
      return { chemin, fichier: relative(RACINE_DEPOT, chemin).replaceAll('\\', '/'), cas: JSON.parse(readFileSync(chemin, 'utf8')) };
    })
    .sort((a, b) => a.cas.numero - b.cas.numero || a.fichier.localeCompare(b.fichier));
}

// Changement d'état décrit entre deux étapes (champ libre `apres`, cas 36).
function appliquerApres(noeud, etape) {
  if (etape.apres === undefined) return;
  if (/sortie de SYNCING/i.test(etape.apres)) noeud.syncing = false;
  else throw new Error(`champ « apres » non pris en charge par le lanceur : « ${etape.apres} »`);
}

function verifierReponse(rep, attendu, ou) {
  const detail = rep.corps?.detail ? ` (${rep.corps.detail})` : '';
  assert.equal(rep.statut, attendu.statut, `${ou} : statut ${rep.statut} ${rep.corps?.error ?? ''}${detail}, attendu ${attendu.statut}`);
  if (attendu.error !== undefined) {
    assert.equal(rep.corps?.error, attendu.error, `${ou} : error ${rep.corps?.error}${detail}, attendu ${attendu.error}`);
  }
  for (const [cle, valeur] of Object.entries(attendu)) {
    if (cle === 'statut' || cle === 'error' || !rep.corps || !Object.hasOwn(rep.corps, cle)) continue;
    assert.deepEqual(rep.corps[cle], valeur, `${ou} : ${cle}`);
  }
}

export function jouerRequetes(cas) {
  const noeud = creerNoeud(cas.etat_initial);
  cas.etapes.forEach((etape, i) => {
    appliquerApres(noeud, etape);
    if (etape.heure_du_noeud !== undefined) noeud.horloge.regler(etape.heure_du_noeud);
    const ou = `étape ${i + 1} (${etape.requete.methode} ${etape.requete.chemin})`;
    verifierReponse(noeud.requete(etape.requete), etape.attendu, ou);
  });
}

export function jouerRecuperationDeFile(cas) {
  const noeud = creerNoeud(cas.etat_initial);
  for (const m of cas.pair_simule.reponse_GET_messages_pending.messages) {
    const e = noeud.recupererDepuisPair(m);
    assert.equal(e, null, `message ${m.id.slice(0, 8)}… refusé à la récupération : ${e?.statut} ${e?.error} (${e?.detail})`);
  }
  const statut = noeud.requete({ methode: 'GET', chemin: '/api/v1/status' });
  if (cas.attendu.queue_size !== undefined) assert.equal(statut.corps.queue_size, cas.attendu.queue_size, 'queue_size');
  if (cas.attendu.message_en_file) {
    assert.ok(noeud.file.some((m) => m.id === cas.attendu.message_en_file), 'message attendu absent de la file');
  }
  if (cas.contre_exemple) {
    const neuf = creerNoeud(cas.etat_initial);
    verifierReponse(neuf.requete(cas.contre_exemple.requete), cas.contre_exemple.attendu, 'contre-exemple');
  }
}

const JOUEURS = { requete: jouerRequetes, recuperation_de_file: jouerRecuperationDeFile };

// Options node:test d'un cas : skip pour un scénario réseau, todo s'il attend 429.
export function optionsDuCas(cas) {
  if (cas.type === 'scenario') return { skip: 'scénario réseau : se joue en direct (paliers 2 et 3)' };
  if (cas.etapes?.some?.((e) => e.attendu?.statut === 429)) return { todo: '429 RATE_LIMIT : limites de débit en S2 (socle §10.0)' };
  return {};
}

// Rejoue un cas ; lève une AssertionError au premier écart.
export function jouerCas(cas) {
  assert.ok(VERSIONS_ACCEPTEES.includes(cas.version_spec), `version_spec ${cas.version_spec} inconnue`);
  const jouer = JOUEURS[cas.type];
  if (!jouer) throw new Error(`type de cas inconnu : ${cas.type}`);
  jouer(cas);
}

