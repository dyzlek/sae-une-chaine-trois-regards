// Tests de N6 et N7 : trois vrais nœuds sur un seul PC (spec 6.1 « en mode test, sur un seul PC »),
// chacun sur sa propre adresse 127.0.0.x, qui se parlent en HTTP. L'heure est injectée (une horloge
// commune, plus un décalage par nœud) : on avance de créneau en créneau sans attendre.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ORDRE_NOEUDS, blocZero } from './crypto.js';
import { chargerCles } from './cles.js';
import { horlogeFixe } from './horloge.js';
import { creerNoeud } from './noeud.js';
import { creerServeur } from './serveur.js';
import { ETATS, ouvrirStockage } from './stockage.js';
import { CRENEAU_MS, validerChaine } from './validite.js';

const lire = (chemin) => JSON.parse(readFileSync(fileURLToPath(new URL(chemin, import.meta.url)), 'utf8'));
const CHAINES = lire('../tests/vectors/chaines.json').chaines;
const ADRESSES = { 'noeud-a': '127.0.0.1', 'noeud-b': '127.0.0.2', 'noeud-c': '127.0.0.3' };
const CRENEAU_A = 89844483; // 89844483 mod 3 = 0 : créneau de noeud-a
const debutCreneau = (c) => c * CRENEAU_MS;

/**
 * Trois nœuds en mémoire, chacun derrière son serveur HTTP.
 * @param {object} [o]
 * @param {Record<string, string>} [o.chaines] chaîne de départ par nœud (chaines.json)
 * @param {Record<string, number>} [o.decalages] décalage d'horloge par nœud (ms)
 * @param {number} [o.heure]
 */
async function troisNoeuds(t, { chaines = {}, decalages = {}, heure = debutCreneau(CRENEAU_A) + 3000 } = {}) {
  const base = horlogeFixe(heure);
  const noeuds = {};
  const serveurs = {};
  for (const id of ORDRE_NOEUDS) {
    const { cles, graine } = chargerCles({ chaine: 'essai', nodeId: id });
    const stockage = ouvrirStockage(':memory:', { blocZero: blocZero('essai') });
    for (const b of CHAINES[chaines[id] ?? 'genese'].slice(1)) stockage.ajouterBloc(b, heure);
    const decalage = decalages[id] ?? 0;
    const horloge = { maintenant: () => base.maintenant() + decalage };
    noeuds[id] = creerNoeud({ nodeId: id, chaine: 'essai', cles, graine, stockage, horloge, attendre: async () => {} });
    serveurs[id] = creerServeur(noeuds[id]);
    await new Promise((r) => serveurs[id].listen(0, ADRESSES[id], r));
  }
  const pairsDe = (id, exclus = []) =>
    ORDRE_NOEUDS.filter((p) => p !== id && !exclus.includes(p)).map((p) => ({ id: p, hote: ADRESSES[p], port: serveurs[p].address().port }));
  for (const id of ORDRE_NOEUDS) noeuds[id].definirPairs(pairsDe(id), { adresse: ADRESSES[id] });
  t.after(async () => {
    for (const n of Object.values(noeuds)) n.arreter();
    await Promise.all(Object.values(serveurs).map((s) => new Promise((r) => s.close(r))));
  });
  const calme = async () => {
    for (let i = 0; i < 3; i++) await Promise.all(Object.values(noeuds).map((n) => n.attendreEnvois()));
  };
  const tetes = () => Object.fromEntries(ORDRE_NOEUDS.map((id) => [id, noeuds[id].stockage.tete().hash.slice(0, 8)]));
  const hauteurs = () => ORDRE_NOEUDS.map((id) => noeuds[id].stockage.hauteur());
  /** Aller à la seconde `s` du créneau `c`. */
  const aller = (c, s = 3) => base.regler(debutCreneau(c) + s * 1000);
  return { noeuds, base, aller, calme, tetes, hauteurs, pairsDe, a: noeuds['noeud-a'], b: noeuds['noeud-b'], c: noeuds['noeud-c'] };
}

const memeTete = (r) => assert.equal(new Set(Object.values(r.tetes())).size, 1, `têtes : ${JSON.stringify(r.tetes())}`);

test('démarrage à trois : chacun sort de SYNCING tout de suite (un pair répond, aucun n\'est meilleur)', async (t) => {
  const r = await troisNoeuds(t);
  const joignables = await Promise.all([r.a.rejoindre(), r.b.rejoindre(), r.c.rejoindre()]);
  assert.deepEqual(joignables, [2, 2, 2]);
  for (const n of [r.a, r.b, r.c]) assert.equal(n.syncing, false);
});

test('N6 : message diffusé aux deux autres, bloc produit au bon créneau, chaîne identique sur les trois', async (t) => {
  const r = await troisNoeuds(t);
  // Message écrit chez noeud-a : signé, en file, envoyé aux deux autres (6.4.1).
  const m = r.a.creerMessage('Il pleut sur Béziers ce matin.');
  assert.equal(m.ok, true);
  await r.calme();
  for (const n of [r.a, r.b, r.c]) assert.equal(n.stockage.tailleFile(), 1);

  // Créneau de noeud-a, 3 s après le début : seul noeud-a produit.
  assert.equal(await r.b.produire(), 'pas_mon_creneau');
  assert.equal(await r.a.produire(), 'produit');
  await r.calme();
  assert.deepEqual(r.hauteurs(), [1, 1, 1]);
  memeTete(r);
  for (const n of [r.a, r.b, r.c]) {
    assert.equal(n.stockage.tailleFile(), 0, 'le message est sorti de toutes les files');
    assert.equal(n.stockage.lireMessage(m.message.id).state, ETATS.DANS_UN_BLOC);
  }
  r.b.creerMessage('Arrivé juste après le bloc 1.');
  await r.calme();
  assert.equal(await r.a.produire(), 'deja_signe', 'un seul bloc par créneau (condition 3)');

  // Créneau suivant : noeud-b. Il écrit puis produit le bloc 2.
  r.aller(CRENEAU_A + 1);
  assert.equal(r.b.creerMessage('Le vent se lève sur le port.').ok, true);
  await r.calme();
  assert.equal(await r.b.produire(), 'produit');
  await r.calme();
  assert.deepEqual(r.hauteurs(), [2, 2, 2]);
  memeTete(r);

  // Créneau de noeud-c, sans message : rien. Puis noeud-a, qui n'a pas produit la tête.
  r.aller(CRENEAU_A + 2);
  assert.equal(await r.c.produire(), 'file_vide');
  r.aller(CRENEAU_A + 3);
  r.c.creerMessage('Troisième message, depuis noeud-c.');
  await r.calme();
  assert.equal(await r.a.produire(), 'produit');
  await r.calme();
  assert.deepEqual(r.hauteurs(), [3, 3, 3]);
  memeTete(r);
  // Les trois chaînes passent la règle 3.3.
  const { cles } = chargerCles({ chaine: 'essai', nodeId: 'noeud-a' });
  for (const n of [r.a, r.b, r.c]) assert.equal(validerChaine(n.stockage.lireChaine(), { cles, heure: r.base.maintenant() }), null);
});

test('N6 : fenêtre de production (2 s à 15 s du créneau) et conditions 5 et 7', async (t) => {
  const r = await troisNoeuds(t);
  r.a.creerMessage('Un message en attente.');
  await r.calme();
  r.aller(CRENEAU_A, 1);
  assert.equal(await r.a.produire(), 'trop_tot');
  r.aller(CRENEAU_A, 15);
  assert.equal(await r.a.produire(), 'trop_tard');
  r.aller(CRENEAU_A, 2);
  assert.equal(await r.a.produire(), 'produit');
  await r.calme();
  // Trois créneaux plus tard, noeud-a a toujours la tête : condition 5 (3.2.10).
  r.aller(CRENEAU_A + 3);
  r.b.creerMessage('Encore un.');
  await r.calme();
  assert.equal(await r.a.produire(), 'meme_producteur');
});

test('N6 : condition 8, une horloge à 3 s de tous les pairs ne signe plus ni message ni bloc', async (t) => {
  const r = await troisNoeuds(t, { decalages: { 'noeud-c': 3000 } });
  await Promise.all([r.a.sonder(), r.b.sonder(), r.c.sonder()]);
  assert.equal(r.c.horlogeFausse(), true);
  assert.deepEqual(r.c.creerMessage('Mon horloge avance.'), {
    ok: false,
    error: 'CLOCK_SKEW',
    detail: 'horloge à plus de 2 s de tous les pairs (4.2, condition 8)',
  });
  assert.equal(r.a.horlogeFausse(), false, 'noeud-a est à 0 s de noeud-b : c\'est noeud-c le fautif');
  // Créneau de noeud-c (selon sa propre horloge) avec un message en file : il ne produit pas.
  r.b.creerMessage('Message pour noeud-c.');
  await r.calme();
  r.aller(CRENEAU_A + 2, 3);
  assert.equal(await r.c.produire(), 'horloge');
});

test('N7 : nœud coupé puis revenu → rattrapage par le sondage, même tête, messages manqués récupérés', async (t) => {
  const r = await troisNoeuds(t);
  // noeud-c est coupé : personne ne lui parle, il ne parle à personne.
  r.a.definirPairs(r.pairsDe('noeud-a', ['noeud-c']));
  r.b.definirPairs(r.pairsDe('noeud-b', ['noeud-c']));
  r.c.definirPairs([]);
  r.a.creerMessage('Pendant la coupure, 1.');
  await r.calme();
  assert.equal(await r.a.produire(), 'produit');
  r.aller(CRENEAU_A + 1);
  r.b.creerMessage('Pendant la coupure, 2.');
  await r.calme();
  assert.equal(await r.b.produire(), 'produit');
  await r.calme();
  const reste = r.b.creerMessage('Resté en file chez noeud-b.').message;
  await r.calme();
  assert.deepEqual(r.hauteurs(), [2, 2, 0]);
  // Le réseau revient.
  for (const id of ORDRE_NOEUDS) r.noeuds[id].definirPairs(r.pairsDe(id));
  await r.c.sonder();
  assert.deepEqual(r.hauteurs(), [2, 2, 2]);
  memeTete(r);
  assert.equal(r.c.syncing, false);
  assert.deepEqual(r.c.stockage.fileDAttente(), [reste], 'message manqué récupéré par GET /messages/pending');
});

test('N7 : nœud qui reçoit un bloc trop haut → 409 BAD_LINK, puis il interroge ses pairs et rattrape', async (t) => {
  const r = await troisNoeuds(t);
  r.c.definirPairs([]); // noeud-c ne sonde personne
  r.a.definirPairs(r.pairsDe('noeud-a', ['noeud-c']));
  r.b.definirPairs(r.pairsDe('noeud-b', ['noeud-c']));
  r.a.creerMessage('Un.');
  await r.calme();
  await r.a.produire();
  r.aller(CRENEAU_A + 1);
  r.b.creerMessage('Deux.');
  await r.calme();
  await r.b.produire();
  await r.calme();
  // noeud-c revient ; le bloc 2 lui arrive avant le bloc 1.
  r.c.definirPairs(r.pairsDe('noeud-c'), { adresse: ADRESSES['noeud-c'] });
  const bloc2 = r.b.stockage.lireBloc(2);
  const rep = r.c.recevoirBloc(bloc2, 'noeud-b');
  assert.deepEqual([rep.statut, rep.corps.error], [409, 'BAD_LINK']);
  await r.c.attendreEnvois(); // la vérification des pairs lancée par le 409
  assert.deepEqual(r.hauteurs(), [2, 2, 2]);
  memeTete(r);
});

test('N7 : fourche de même hauteur → les trois gardent la tête au plus petit hash (5.1), message remis en file (cas 15, 26)', async (t) => {
  // noeud-a et noeud-b ont le bloc 1 de noeud-a (7c8f…), noeud-c un bloc 1 concurrent de noeud-b (1db1…).
  const r = await troisNoeuds(t, {
    chaines: { 'noeud-a': 'fourche-grande', 'noeud-b': 'fourche-grande', 'noeud-c': 'fourche-petite' },
    heure: 1796889700000,
  });
  const perdu = CHAINES['fourche-grande'][1].messages[0];
  await r.c.sonder();
  assert.equal(r.c.stockage.tete().hash, CHAINES['fourche-petite'][1].hash, 'cas 26 : noeud-c garde sa chaîne');
  await r.a.sonder();
  await r.b.sonder();
  memeTete(r);
  assert.equal(r.a.stockage.tete().hash.slice(0, 4), '1db1');
  assert.equal(r.a.stockage.lireMessage(perdu.id).state, ETATS.REMIS_EN_ATTENTE, 'le message du bloc abandonné repart en file');
  assert.deepEqual(r.a.stockage.fileDAttente(), [perdu]);
});

test('N7 : nœud seul au démarrage → 10 essais, sortie de SYNCING, pas de production (cas 21)', async (t) => {
  const r = await troisNoeuds(t);
  r.a.definirPairs([
    { id: 'noeud-b', hote: '127.0.0.2', port: 1 },
    { id: 'noeud-c', hote: '127.0.0.3', port: 1 },
  ]);
  assert.equal(await r.a.rejoindre(), 0);
  assert.equal(r.a.syncing, false);
  r.a.creerMessage('Personne ne m\'entend.');
  assert.equal(await r.a.produire(), 'isole');
  assert.equal(r.a.stockage.hauteur(), 0);
});

test('N7 : confirmation (5.3) après 3 blocs au-dessus, et après 60 s de stabilité', async (t) => {
  const r = await troisNoeuds(t);
  const ids = [];
  for (let i = 0; i < 4; i++) {
    const producteur = [r.a, r.b, r.c][i % 3];
    r.aller(CRENEAU_A + i);
    ids.push(producteur.creerMessage(`Message ${i + 1}.`).message.id);
    await r.calme();
    assert.equal(await producteur.produire(), 'produit');
    await r.calme();
  }
  assert.equal(r.b.stockage.lireMessage(ids[0]).state, ETATS.CONFIRME, 'bloc 1 : 3 blocs au-dessus');
  assert.equal(r.b.stockage.lireMessage(ids[3]).state, ETATS.DANS_UN_BLOC);
  r.base.avancer(61_000);
  await r.b.sonder();
  assert.equal(r.b.stockage.lireMessage(ids[3]).state, ETATS.CONFIRME, '60 s sans changement, même tête chez les pairs');
});
