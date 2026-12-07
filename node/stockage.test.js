// Tests de N4 : stockage SQLite en mode WAL (dossier §4).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ORDRE_NOEUDS, blocZero } from './crypto.js';
import { validerBloc, validerChaine } from './validite.js';
import { CLES_ETAT, ETATS, ouvrirStockage } from './stockage.js';

const lire = (chemin) => JSON.parse(readFileSync(fileURLToPath(new URL(chemin, import.meta.url)), 'utf8'));
const CHAINES = lire('../tests/vectors/chaines.json').chaines;
const CLES_TEST = lire('../tests/vectors/cles-de-test.json').noeuds;
const CLES = Object.fromEntries(ORDRE_NOEUDS.map((n) => [n, CLES_TEST[n].cle_publique_base64]));
const ZERO = blocZero('essai');
const HEURE = 1796889615000;

const neuf = () => ouvrirStockage(':memory:', { blocZero: ZERO });
function charger(s, nom) {
  for (const b of CHAINES[nom].slice(1)) s.ajouterBloc(b, HEURE);
  return s;
}
function dossierTemporaire(t) {
  const d = mkdtempSync(join(tmpdir(), 'sae-n4-'));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  return d;
}

test('base neuve : le bloc zéro d\'essai est écrit, hauteur 0', () => {
  const s = neuf();
  assert.equal(s.hauteur(), 0);
  assert.deepEqual(s.tete(), ZERO);
  assert.equal(s.tailleFile(), 0);
});

test('chaine-12 relue à l\'identique (mêmes champs, même ordre, même JSON) et toujours valide', () => {
  const s = charger(neuf(), 'chaine-12');
  assert.equal(s.hauteur(), 12);
  assert.equal(JSON.stringify(s.lireChaine()), JSON.stringify(CHAINES['chaine-12']));
  assert.equal(s.tete().hash, '037a69c5165b2274e6dc2f97fcf22a4b3570c15209b29cd3b470269fcbabbdaf');
  assert.equal(JSON.stringify(s.lireBlocs(3, 5)), JSON.stringify(CHAINES['chaine-12'].slice(3, 6)));
  assert.equal(s.lireBloc(99), null);
  assert.equal(validerChaine(s.lireChaine(), { cles: CLES, heure: HEURE + 10 ** 9 }), null);
});

test('un bloc qui ne suit pas la tête est refusé, et rien n\'est écrit', () => {
  const s = neuf();
  const b2 = CHAINES['chaine-12'][2];
  assert.throws(() => s.ajouterBloc(b2, HEURE), /ne suit pas la tête/);
  assert.equal(s.hauteur(), 0);
  assert.equal(s.estConnu(b2.messages[0].id), false, 'transaction annulée : aucun message écrit');
  s.ajouterBloc(CHAINES['genese+bloc1'][1], HEURE);
  assert.throws(() => s.ajouterBloc(CHAINES['genese+bloc1'][1], HEURE), /ne suit pas la tête/, 'même bloc deux fois');
});

test('file d\'attente : nouveau puis connu (200 known), ordre timestamp puis id, sortie quand le message entre dans un bloc', () => {
  const s = neuf();
  const bloc1 = CHAINES['genese+bloc1'][1];
  const [m1] = bloc1.messages;
  const m2 = CHAINES['chaine-12'][2].messages[0];
  const m3 = CHAINES['fourche-petite'][1].messages[0];
  assert.equal(s.ajouterEnFile(m2, HEURE), true);
  assert.equal(s.ajouterEnFile(m1, HEURE), true);
  assert.equal(s.ajouterEnFile(m1, HEURE), false, 'déjà en file');
  assert.equal(s.ajouterEnFile(m3, HEURE), true);
  const attendu = [m1, m2, m3].sort((a, b) => a.timestamp - b.timestamp || (a.id < b.id ? -1 : 1));
  assert.deepEqual(s.fileDAttente(), attendu);
  assert.equal(s.lireMessage(m1.id).state, ETATS.EN_ATTENTE);

  s.ajouterBloc(bloc1, HEURE);
  assert.equal(s.tailleFile(), 2, 'm1 est sorti de la file');
  assert.deepEqual(s.lireMessage(m1.id), { message: m1, state: ETATS.DANS_UN_BLOC, block_index: 1, position: 0 });
  assert.equal(s.ajouterEnFile(m1, HEURE), false, 'déjà dans la chaîne : connu');
  assert.equal(s.estConnu(m1.id), true);
  assert.equal(s.retirerDeLaFile(m1.id), false, 'un message d\'un bloc ne se retire pas');
  assert.equal(s.retirerDeLaFile(m2.id), true);
});

test('idsDansLaChaine branché sur validerBloc (règle 3.2.8)', () => {
  const s = charger(neuf(), 'genese+bloc1');
  const [m] = CHAINES['genese+bloc1'][1].messages;
  assert.equal(s.idsDansLaChaine().has(m.id), true);
  assert.equal(s.idsDansLaChaine(1).has(m.id), false, 'pas dans les blocs d\'index < 1');
  // Le bloc 2 de chaine-12 est valide après le bloc 1 ; avec le message du bloc 1 en plus, il serait DUPLICATE.
  const b2 = CHAINES['chaine-12'][2];
  assert.equal(validerBloc(b2, s.tete(), { cles: CLES, heure: b2.timestamp, idsDejaDansLaChaine: s.idsDansLaChaine() }), null);
});

test('fourche : remplacer le bloc 1, les messages perdus repartent en file (remis_en_attente)', () => {
  const s = charger(neuf(), 'fourche-grande');
  const perdu = CHAINES['fourche-grande'][1].messages[0];
  const avant = s.lireEvenements().at(-1).id;
  const remis = s.remplacerDepuis(1, CHAINES['fourche-petite'].slice(1), HEURE);
  assert.deepEqual(remis, [perdu.id]);
  assert.equal(JSON.stringify(s.lireChaine()), JSON.stringify(CHAINES['fourche-petite']));
  assert.equal(s.lireMessage(perdu.id).state, ETATS.REMIS_EN_ATTENTE);
  assert.deepEqual(s.fileDAttente(), [perdu]);
  const evts = s.lireEvenements(avant).map((e) => [e.type, e.data]);
  assert.deepEqual(evts.at(-1), ['chain_reorganized', { depuis: 1 }]);
  assert.ok(evts.some(([t, d]) => t === 'message_state' && d.id === perdu.id && d.state === ETATS.REMIS_EN_ATTENTE));
  // Retour à l'autre branche : le message revient dans un bloc et sort de la file.
  s.remplacerDepuis(1, CHAINES['fourche-grande'].slice(1), HEURE);
  assert.equal(s.lireMessage(perdu.id).state, ETATS.DANS_UN_BLOC);
  assert.equal(s.tailleFile(), 1, 'le message de la branche abandonnée est en file');
  assert.throws(() => s.remplacerDepuis(0, [], HEURE), /bloc zéro/);
});

test('fourche : raccourcir la chaîne de 12 à 4, puis repartir', () => {
  const s = charger(neuf(), 'chaine-12');
  const remis = s.remplacerDepuis(5, [], HEURE);
  assert.equal(remis.length, 8);
  assert.equal(s.hauteur(), 4);
  assert.equal(s.tailleFile(), 8);
  for (const b of CHAINES['chaine-12'].slice(5)) s.ajouterBloc(b, HEURE);
  assert.equal(s.tailleFile(), 0);
  assert.equal(JSON.stringify(s.lireChaine()), JSON.stringify(CHAINES['chaine-12']));
});

test('confirmation (spec 5.3) : les messages des blocs jusqu\'à un index passent à confirme', () => {
  const s = charger(neuf(), 'chaine-12');
  assert.equal(s.confirmerJusqua(9, HEURE).length, 9);
  assert.equal(s.lireMessage(CHAINES['chaine-12'][9].messages[0].id).state, ETATS.CONFIRME);
  assert.equal(s.lireMessage(CHAINES['chaine-12'][10].messages[0].id).state, ETATS.DANS_UN_BLOC);
  assert.equal(s.confirmerJusqua(9, HEURE).length, 0, 'déjà confirmés');
});

test('événements : un message_state par changement d\'état, id croissant', () => {
  const s = charger(neuf(), 'genese+bloc1');
  const evts = s.lireEvenements();
  assert.deepEqual(evts.map((e) => e.type), ['message_state']);
  assert.deepEqual(evts[0].data, { id: CHAINES['genese+bloc1'][1].messages[0].id, state: 'dans_un_bloc', block_index: 1 });
  assert.equal(evts[0].created_at, HEURE);
  assert.deepEqual(s.lireEvenements(evts[0].id), []);
});

test('fichier : mode WAL, busy_timeout, et tout est relu après réouverture (chaîne, file, node_state)', (t) => {
  const chemin = join(dossierTemporaire(t), 'sous-dossier', 'node-essai.db');
  const s = charger(ouvrirStockage(chemin, { blocZero: ZERO }), 'genese+bloc1');
  assert.equal(s.db.pragma('journal_mode', { simple: true }), 'wal');
  assert.equal(s.db.pragma('busy_timeout', { simple: true }), 5000);
  const m = CHAINES['chaine-12'][2].messages[0];
  s.ajouterEnFile(m, HEURE);
  s.ecrireEtat(CLES_ETAT.DERNIER_CRENEAU_SIGNE, 89844480);
  s.ecrireEtat(CLES_ETAT.TETES_IGNOREES, { abc: HEURE + 300000 });
  s.fermer();

  const s2 = ouvrirStockage(chemin, { blocZero: ZERO });
  assert.equal(s2.hauteur(), 1);
  assert.deepEqual(s2.fileDAttente(), [m]);
  assert.equal(s2.lireEtat(CLES_ETAT.DERNIER_CRENEAU_SIGNE), 89844480);
  assert.deepEqual(s2.lireEtat(CLES_ETAT.TETES_IGNOREES), { abc: HEURE + 300000 });
  assert.equal(s2.lireEtat(CLES_ETAT.SYNCING, false), false, 'valeur par défaut');
  s2.fermer();
});

test('deux connexions sur le même fichier (deux processus) : une lit pendant que l\'autre écrit', (t) => {
  const chemin = join(dossierTemporaire(t), 'node-essai.db');
  const noeud = ouvrirStockage(chemin, { blocZero: ZERO });
  const app = ouvrirStockage(chemin);
  noeud.ajouterBloc(CHAINES['genese+bloc1'][1], HEURE);
  assert.equal(app.hauteur(), 1);
  assert.equal(app.lireEvenements().length, 1);
  app.fermer();
  noeud.fermer();
});

test('une base d\'une autre chaîne est refusée (essai ↔ réelle, D-036 : un fichier par chaîne)', (t) => {
  const chemin = join(dossierTemporaire(t), 'node.db');
  ouvrirStockage(chemin, { blocZero: ZERO }).fermer();
  const zeroReel = blocZero('reelle', CLES);
  assert.throws(() => ouvrirStockage(chemin, { blocZero: zeroReel }), /autre chaîne/);
});
