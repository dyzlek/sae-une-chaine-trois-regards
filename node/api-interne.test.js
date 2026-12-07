// Tests de N8 : filtre avant signature (charte §4.1) et API interne du nœud sur 127.0.0.1.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blocZero } from './crypto.js';
import { chargerCles } from './cles.js';
import { horlogeFixe } from './horloge.js';
import { creerNoeud } from './noeud.js';
import { creerApiInterne } from './api-interne.js';
import { ouvrirStockage } from './stockage.js';
import { validerMessage } from './validite.js';
import {
  TEXTES, chargerListe, creerLimiteur, donneePersonnelle, filtrerContenu, lireListe, mots, trouverDansListe,
} from './filtre.js';

const HEURE = 1796889615000;
const { cles: CLES, graine: GRAINE } = chargerCles({ chaine: 'essai', nodeId: 'noeud-c' });
const INTERDITS = lireListe('connard\nnique ta mere\ncon');
const DETRESSE = lireListe('# commentaire\nme tuer\nsuicide');

// ---------- Le filtre, en fonctions pures ----------

test('mots : sans accents ni majuscules, emoji sans U+FE0F, l\'apostrophe coupe', () => {
  assert.deepEqual(mots('Élan, ÇA va ? L\'été ☀️'), ['elan', 'ca', 'va', 'l', 'ete']);
});

test('données personnelles : e-mail, téléphone, lien trouvés', () => {
  for (const [texte, type] of [
    ['écris-moi à jean.dupont@exemple.fr', 'email'],
    ['appelle le 06 12 34 56 78', 'telephone'],
    ['06.12.34.56.78', 'telephone'],
    ['0612345678', 'telephone'],
    ['+33 6 12 34 56 78', 'telephone'],
    ['mon numéro 0033612345678', 'telephone'],
    ['va voir https://exemple.org', 'lien'],
    ['www.monsite.net', 'lien'],
    ['mon insta monpseudo.fr', 'lien'],
  ]) assert.equal(donneePersonnelle(texte), type, texte);
});

test('données personnelles : pas de faux positif sur des nombres, heures et ponctuation ordinaires', () => {
  for (const texte of [
    'J\'ai 20 ans aujourd\'hui !',
    'Rendez-vous à 18h30, salle 204.',
    'Fin des partiels le 15/01/2027',
    'Il fait 3.5 degrés. Brr.',
    'Je suis fatigué...etc. Bonne nuit',
    'Score final 3-2 !!!',
  ]) assert.equal(donneePersonnelle(texte), null, texte);
});

test('liste de mots : mots entiers, sans accents ni majuscules, expressions contiguës', () => {
  assert.equal(trouverDansListe('Quel CONNARD celui-là', INTERDITS), 'connard');
  assert.equal(trouverDansListe('NIQUE ta mère', INTERDITS), 'nique ta mere');
  assert.equal(trouverDansListe('quel con', INTERDITS), 'con');
  assert.equal(trouverDansListe('Je suis contente, second rang, deconnecte', INTERDITS), null, 'jamais dans un autre mot');
  assert.equal(trouverDansListe('nique pas ta mere', INTERDITS), null, 'expression : mots contigus seulement');
});

test('filtrerContenu : refus avec le texte de la charte ; détresse demande confirmation, jamais refusée', () => {
  const o = { interdits: INTERDITS, detresse: DETRESSE };
  assert.equal(filtrerContenu('Belle journée au soleil', o), null);
  assert.deepEqual(filtrerContenu('appelle 0612345678', o), { statut: 422, error: 'PERSONAL_DATA', detail: 'donnée personnelle (telephone)', message: TEXTES.PERSONAL_DATA });
  const mot = filtrerContenu('espèce de connard', o);
  assert.equal(mot.error, 'FORBIDDEN_WORD');
  assert.doesNotMatch(mot.detail, /connard/, 'le mot trouvé n\'est pas renvoyé');
  assert.equal(filtrerContenu('J\'ai envie de me tuer', o).statut, 409);
  assert.equal(filtrerContenu('J\'ai envie de me tuer', { ...o, confirme: true }), null);
});

test('limiteur : 5 envois par 10 s et par visiteur, fenêtre glissante sur l\'horloge du nœud', () => {
  const horloge = horlogeFixe(HEURE);
  const l = creerLimiteur({ horloge });
  for (let i = 0; i < 5; i++) {
    assert.equal(l.essayer('a'), 0);
    horloge.avancer(1000);
  }
  assert.equal(l.essayer('a'), 5, 'le 6e attend que le 1er sorte de la fenêtre (à 10 s)');
  assert.equal(l.essayer('b'), 0, 'un autre visiteur n\'est pas touché');
  horloge.avancer(5000);
  assert.equal(l.essayer('a'), 0);
});

test('listes de config/ : l\'exemple versionné est chargé quand la vraie liste manque', () => {
  for (const nom of ['mots-interdits', 'mots-detresse']) {
    const l = chargerListe(nom);
    assert.ok(l.liste.length > 0, nom);
    assert.ok(l.liste.every((e) => Array.isArray(e) && e.length > 0));
  }
});

// ---------- L'API interne par HTTP ----------

const serveurs = [];
after(() => Promise.all(serveurs.map((s) => new Promise((r) => s.close(r)))));

async function demarrer() {
  const stockage = ouvrirStockage(':memory:', { blocZero: blocZero('essai') });
  const horloge = horlogeFixe(HEURE);
  const noeud = creerNoeud({ nodeId: 'noeud-c', chaine: 'essai', cles: CLES, graine: GRAINE, stockage, horloge, pairs: [] });
  const api = creerApiInterne(noeud, { horloge, interdits: INTERDITS, detresse: DETRESSE });
  await new Promise((r) => api.listen(0, '127.0.0.1', r));
  serveurs.push(api);
  const url = `http://127.0.0.1:${api.address().port}/internal/messages`;
  const poster = (corps, entetes = {}) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...entetes },
    body: typeof corps === 'string' ? corps : JSON.stringify(corps),
  });
  return { stockage, horloge, noeud, poster, url };
}

test('201 : le message est signé, valide, en file, et seul content vient du visiteur', async () => {
  const n = await demarrer();
  const r = await n.poster({ content: 'Soleil sur la terrasse', node: 'noeud-a', timestamp: 1 });
  assert.equal(r.status, 201);
  const corps = await r.json();
  assert.equal(corps.node, 'noeud-c');
  assert.equal(corps.state, 'en_attente');
  assert.equal(corps.timestamp, HEURE);
  const enFile = n.stockage.fileDAttente(10);
  assert.equal(enFile.length, 1);
  assert.equal(enFile[0].id, corps.id);
  assert.equal(validerMessage(enFile[0], { cles: CLES, heure: HEURE, origine: 'post' }), null);
});

test('un message refusé par le filtre n\'est ni signé ni conservé', async () => {
  const n = await demarrer();
  for (const [content, statut, error] of [
    ['écris à moi@exemple.fr', 422, 'PERSONAL_DATA'],
    ['quel connard', 422, 'FORBIDDEN_WORD'],
    ['je veux me tuer', 409, 'CONFIRMATION_REQUIRED'],
  ]) {
    const r = await n.poster({ content }, { 'X-Visiteur': content });
    assert.equal(r.status, statut, content);
    const corps = await r.json();
    assert.equal(corps.error, error);
    assert.equal(corps.message, TEXTES[error], 'texte de la charte pour le visiteur');
  }
  assert.equal(n.stockage.tailleFile(), 0);
});

test('détresse : avec confirme: true, le message est accepté', async () => {
  const n = await demarrer();
  const r = await n.poster({ content: 'parfois je pense au suicide', confirme: true });
  assert.equal(r.status, 201);
  assert.equal(n.stockage.tailleFile(), 1);
});

test('429 au 6e envoi en 10 s d\'un même visiteur, avec Retry-After ; un autre visiteur passe', async () => {
  const n = await demarrer();
  for (let i = 0; i < 5; i++) {
    n.horloge.avancer(10);
    assert.equal((await n.poster({ content: `message ${i}` }, { 'X-Visiteur': '100.64.0.7' })).status, 201);
  }
  const r = await n.poster({ content: 'encore un' }, { 'X-Visiteur': '100.64.0.7' });
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '10');
  assert.equal((await r.json()).message, TEXTES.RATE_LIMIT);
  assert.equal((await n.poster({ content: 'moi aussi' }, { 'X-Visiteur': '100.64.0.8' })).status, 201);
  n.horloge.avancer(10_000);
  assert.equal((await n.poster({ content: 'plus tard' }, { 'X-Visiteur': '100.64.0.7' })).status, 201);
});

test('400 MESSAGE_FORMAT, 413 TOO_LARGE, 422 MESSAGE_LIMITS (spec §2.1), 404 ailleurs', async () => {
  const n = await demarrer();
  assert.equal((await n.poster('{pas du json', { 'X-Visiteur': '1' })).status, 400);
  assert.equal((await (await n.poster({ texte: 'x' }, { 'X-Visiteur': '2' })).json()).error, 'MESSAGE_FORMAT');
  assert.equal((await n.poster({ content: 'x'.repeat(9000) }, { 'X-Visiteur': '3' })).status, 413);
  const vide = await n.poster({ content: '' }, { 'X-Visiteur': '4' });
  assert.equal(vide.status, 422);
  assert.equal((await vide.json()).message, TEXTES.MESSAGE_LIMITS);
  assert.equal((await n.poster({ content: 'x'.repeat(281) }, { 'X-Visiteur': '5' })).status, 422);
  assert.equal((await n.poster({ content: ' bonjour' }, { 'X-Visiteur': '6' })).status, 422, 'espace au début : le nœud est strict');
  assert.equal((await fetch(n.url.replace('/internal/messages', '/api/v1/status'))).status, 404);
  assert.equal(n.stockage.tailleFile(), 0);
});

test('503 CLOCK_BACKWARD si l\'horloge a reculé de plus d\'1 s depuis le dernier message', async () => {
  const n = await demarrer();
  assert.equal((await n.poster({ content: 'premier' })).status, 201);
  n.horloge.regler(HEURE - 5000);
  const r = await n.poster({ content: 'second' });
  assert.equal(r.status, 503);
  const corps = await r.json();
  assert.equal(corps.error, 'CLOCK_BACKWARD');
  assert.equal(corps.message, TEXTES.CLOCK_BACKWARD);
});
