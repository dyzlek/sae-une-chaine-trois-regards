// A2a · Worker IA : vérification des réponses (charte §2), IA simulée, lots, `ai_results` et `values_ready`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chargerChaine } from '../node/chaines-test.js';
import { ouvrirStockage } from '../node/stockage.js';
import { extraireObjet, lireReponse, lireResultat } from '../worker/reponse.js';
import { appelerIASimulee, valeursSimulees, MODELE_SIMULE } from '../worker/ia-simulee.js';
import { creerWorker, VERSION_PROMPT } from '../worker/worker.js';

const muet = { info: () => {}, warn: () => {} };
const BON = { energie: 0.2, chaleur: 0.3, densite: 0.3, emotion: 'calme', masquer: false };

// ---------- reponse.js ----------

test('extraireObjet : retire les balises de code et le texte autour, ignore les accolades des chaînes', () => {
  const t = 'Voici :\n```json\n{"resultats":[{"n":1,"texte":"a } b"}]}\n```\nBonne journée {';
  assert.equal(extraireObjet(t), '{"resultats":[{"n":1,"texte":"a } b"}]}');
  assert.equal(extraireObjet('rien ici'), null);
  assert.equal(extraireObjet('{"pas fini":'), null);
});

test('lireResultat : cinq clés exactement, bornes, arrondi à 2 décimales', () => {
  assert.deepEqual(lireResultat({ n: 1, ...BON, energie: 0.456 }), { ...BON, energie: 0.46 });
  assert.equal(lireResultat({ n: 1, ...BON, energie: 1.2 }), null, 'hors plage');
  assert.equal(lireResultat({ n: 1, ...BON, emotion: 'peur' }), null, 'émotion inconnue');
  assert.equal(lireResultat({ n: 1, ...BON, masquer: 'false' }), null, 'booléen attendu');
  assert.equal(lireResultat({ n: 1, ...BON, extra: 1 }), null, 'clé en trop');
  const { chaleur, ...sansChaleur } = BON;
  assert.equal(lireResultat({ n: 1, ...sansChaleur }), null, 'clé absente');
});

test('lireReponse : lot complet, lot incomplet, un seul résultat faux', () => {
  const deux = JSON.stringify({ resultats: [{ n: 2, ...BON }, { n: 1, ...BON }] });
  assert.deepEqual(lireReponse(deux, 2), { ok: true, valeurs: [BON, BON] });
  assert.equal(lireReponse(deux, 3).ok, false, 'lot incomplet → invalid_format pour tout le lot');
  assert.equal(lireReponse('pas du JSON', 1).ok, false);
  assert.equal(lireReponse('{"autre":[]}', 1).ok, false);
  const unFaux = JSON.stringify({ resultats: [{ n: 1, ...BON }, { n: 2, ...BON, densite: -1 }] });
  assert.deepEqual(lireReponse(unFaux, 2), { ok: true, valeurs: [BON, null] });
});

// ---------- ia-simulee.js ----------

test('IA simulée : déterministe, toujours valide, émotion tirée de quelques mots', async () => {
  const textes = ["J'AI EU MON PERMIS !!! Je suis tellement heureux 🎉", 'Fatigué. Les partiels arrivent.', "J'en ai marre, il a menti.", 'ok'];
  const lot = textes.map((texte, i) => ({ n: i + 1, texte }));
  const r1 = await appelerIASimulee(lot);
  const r2 = await appelerIASimulee(lot);
  assert.equal(r1.texte, r2.texte, 'même lot, même réponse');
  assert.equal(r1.modele, MODELE_SIMULE);
  const lu = lireReponse(r1.texte, lot.length);
  assert.ok(lu.ok);
  assert.ok(lu.valeurs.every(Boolean), 'aucun résultat rejeté par notre propre vérification');
  assert.deepEqual(lu.valeurs.map((v) => v.emotion), ['joie', 'tristesse', 'colere', 'calme']);
  assert.ok(valeursSimulees(textes[0]).energie > valeursSimulees(textes[1]).energie, 'le cri agite plus que la fatigue');
});

// ---------- worker.js ----------

function base(nom = 'chaine-12') {
  const chaine = chargerChaine(nom);
  const s = ouvrirStockage(':memory:', { blocZero: chaine[0] });
  for (const b of chaine.slice(1)) s.ajouterBloc(b, 1796889600000);
  return s;
}

function monter(s, { appeler = appelerIASimulee, reglages = {} } = {}) {
  const temps = { t: 0 };
  const w = creerWorker({
    db: s.db,
    appeler,
    modeleDemande: MODELE_SIMULE,
    reglages: { tailleLot: 10, attenteLot: 45, intervalleMin: 30, ...reglages },
    horloge: { maintenant: () => 1796889700000 },
    chrono: () => temps.t,
    journal: muet,
  });
  return { w, temps };
}

const lignes = (s) => s.db.prepare('SELECT * FROM ai_results ORDER BY id').all();
const evenementsIA = (s) => s.lireEvenements(0, 1000).filter((e) => e.type === 'values_ready');

test('lots : 12 messages → un lot plein de 10 tout de suite, les 2 restants après 30 s', async () => {
  const s = base();
  const { w, temps } = monter(s);
  assert.equal(await w.tour(), 'lot_traite', 'lot plein : part sans attendre');
  assert.equal(lignes(s).length, 10);
  temps.t = 10_000;
  assert.equal(await w.tour(), 'attente_lot', '2 messages, le plus ancien vu depuis 10 s');
  temps.t = 46_000;
  assert.equal(await w.tour(), 'lot_traite', '45 s passées et 30 s depuis le dernier envoi');
  assert.equal(await w.tour(), 'rien');

  const ai = lignes(s);
  assert.equal(ai.length, 12);
  assert.ok(ai.every((l) => l.status === 'ok' && l.model_requested === 'simulee' && l.model_used === 'simulee'));
  assert.ok(ai.every((l) => l.prompt_version === VERSION_PROMPT && l.processed_at === 1796889700000));
  // Ordre de la chaîne, et block_index lu dans la chaîne actuelle.
  assert.deepEqual(ai.map((l) => l.block_index), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

  const ev = evenementsIA(s);
  assert.equal(ev.length, 12);
  assert.deepEqual(Object.keys(ev[0].data), ['id', 'block_index', 'values', 'values_source', 'model_used']);
  assert.equal(ev[0].data.values_source, 'ia');
  assert.deepEqual(JSON.parse(ai[0].values), ev[0].data.values);
  s.fermer();
});

test('jamais plus d\'une requête toutes les 30 s', async () => {
  const s = base();
  const { w, temps } = monter(s, { reglages: { tailleLot: 5, attenteLot: 0 } });
  assert.equal(await w.tour(), 'lot_traite');
  temps.t = 29_999;
  assert.equal(await w.tour(), 'intervalle');
  temps.t = 30_000;
  assert.equal(await w.tour(), 'lot_traite');
  assert.equal(lignes(s).length, 10);
  s.fermer();
});

test('réponse hors format : invalid_format pour tout le lot, sans valeurs ni événement ; un seul faux : lui seul', async () => {
  const s = base();
  const { w } = monter(s, { appeler: async () => ({ texte: 'Désolé, je ne peux pas.', modele: 'x/y:free' }) });
  assert.equal(await w.tour(), 'invalid_format');
  const ai = lignes(s);
  assert.equal(ai.length, 10);
  assert.ok(ai.every((l) => l.status === 'invalid_format' && l.values === null && l.model_used === 'x/y:free'));
  assert.equal(ai[0].raw_response, 'Désolé, je ne peux pas.');
  assert.equal(evenementsIA(s).length, 0);
  s.fermer();

  const s2 = base('genese+bloc1');
  const { w: w2, temps } = monter(s2, {
    appeler: async () => ({ texte: JSON.stringify({ resultats: [{ n: 1, ...BON, emotion: 'peur' }] }), modele: 'm' }),
  });
  assert.equal(await w2.tour(), 'attente_lot', 'un seul message : il attend 45 s');
  temps.t = 45_000;
  assert.equal(await w2.tour(), 'lot_traite');
  assert.equal(lignes(s2)[0].status, 'invalid_format', 'valeurs locales pour lui, sans nouvel appel');
  s2.fermer();
});

test('IA injoignable : status timeout, le worker continue', async () => {
  const s = base('genese+bloc1');
  const { w, temps } = monter(s, { appeler: async () => { throw new Error('ECONNREFUSED'); } });
  await w.tour();
  temps.t = 45_000;
  assert.equal(await w.tour(), 'echec');
  assert.equal(lignes(s)[0].status, 'timeout');
  assert.equal(await w.tour(), 'rien', 'A2a ne reprend pas les échecs (A4)');
  s.fermer();
});

test('fourche : les valeurs restent rattachées à l\'id, block_index suit le message (spec §9, I1)', async () => {
  const s = base();
  const { w } = monter(s);
  await w.tour();
  const avant = lignes(s);
  const remis = s.remplacerDepuis(1, chargerChaine('fourche-petite').slice(1), 1796889800000);
  assert.ok(remis.length > 0);
  const apres = lignes(s);
  assert.equal(apres.length, avant.length, 'rien d\'effacé');
  for (const id of remis) {
    assert.equal(apres.find((l) => l.message_id === id)?.block_index ?? null, null, 'plus dans un bloc');
  }
  s.fermer();
});
