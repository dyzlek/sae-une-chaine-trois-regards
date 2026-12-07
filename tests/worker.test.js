// A2a à A5 · Worker IA : vérification des réponses (charte §2), IA simulée, lots, `ai_results` et `values_ready`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chargerChaine } from '../node/chaines-test.js';
import { ouvrirStockage } from '../node/stockage.js';
import { extraireObjet, lireReponse, lireResultat } from '../worker/reponse.js';
import { appelerIASimulee, creerIASimulee, valeursSimulees, MODELE_SIMULE } from '../worker/ia-simulee.js';
import { ErreurIA } from '../worker/erreur-ia.js';
import { exporterResultats } from '../worker/export.js';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

const HEURE = 1796889700000; // 10/12/2026, 08:01:40 UTC
const JOUR = 86_400_000;

function base(nom = 'chaine-12') {
  const chaine = chargerChaine(nom);
  const s = ouvrirStockage(':memory:', { blocZero: chaine[0] });
  for (const b of chaine.slice(1)) s.ajouterBloc(b, 1796889600000);
  return s;
}

function monter(s, { appeler = appelerIASimulee, reglages = {}, delais, exporter } = {}) {
  const temps = { t: 0, heure: HEURE };
  const attentes = [];
  const w = creerWorker({
    db: s.db,
    appeler,
    modeleDemande: MODELE_SIMULE,
    modeleSecours: 'secours',
    reglages: { tailleLot: 10, attenteLot: 45, intervalleMin: 30, maxParJour: 50, ...reglages },
    horloge: { maintenant: () => temps.heure },
    chrono: () => temps.t,
    attendre: async (ms) => void attentes.push(ms),
    delais,
    exporter,
    journal: muet,
  });
  return { w, temps, attentes };
}

const lignes = (s) => s.db.prepare('SELECT * FROM ai_results ORDER BY id').all();
const evenementsIA = (s) => s.lireEvenements(0, 1000).filter((e) => e.type === 'values_ready');

/** Un appel qui note ses options et répond selon `reponses` (une fonction par appel, la dernière se répète). */
function scenario(...reponses) {
  const appels = [];
  const f = async (lot, options) => {
    appels.push({ lot, options });
    return reponses[Math.min(appels.length, reponses.length) - 1](lot, options);
  };
  f.appels = appels;
  return f;
}
const repondre = (lot, options) => appelerIASimulee(lot, options);
const echouer = (code, extra) => () => {
  throw new ErreurIA(code, code, extra);
};

test('lots : 12 messages → un lot plein de 10 tout de suite, les 2 restants après 45 s', async () => {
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
  assert.ok(ai.every((l) => l.prompt_version === VERSION_PROMPT && l.processed_at === HEURE && l.essai === 1 && l.retraitement === 0));
  assert.deepEqual(ai.map((l) => l.lot_taille), [...Array(10).fill(10), 2, 2]);
  assert.deepEqual(ai.map((l) => l.block_index), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

  const ev = evenementsIA(s);
  assert.equal(ev.length, 12);
  assert.deepEqual(Object.keys(ev[0].data), ['id', 'block_index', 'values', 'values_source', 'model_used']);
  assert.equal(ev[0].data.values_source, 'ia');
  assert.deepEqual(JSON.parse(ai[0].values), ev[0].data.values);
  assert.deepEqual(w.compteur(), { jour: '2026-12-10', n: 2 });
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

// ---------- A3 : pannes ----------

test('A3 · hors format : un seul nouvel essai, avec un rappel du format ; il réussit', async () => {
  const s = base();
  const ia = scenario(async () => ({ texte: 'Désolé, je ne peux pas.', modele: 'x/y:free' }), repondre);
  const { w } = monter(s, { appeler: ia });
  assert.equal(await w.tour(), 'lot_traite');
  assert.deepEqual(ia.appels.map((a) => [a.options.essai, a.options.rappel]), [[1, false], [2, true]]);
  const ai = lignes(s);
  assert.equal(ai.length, 20, 'une ligne par tentative');
  assert.ok(ai.slice(0, 10).every((l) => l.status === 'invalid_format' && l.values === null && l.model_used === 'x/y:free' && l.essai === 1));
  assert.equal(ai[0].raw_response, 'Désolé, je ne peux pas.');
  assert.ok(ai.slice(10).every((l) => l.status === 'ok' && l.essai === 2));
  assert.equal(evenementsIA(s).length, 10);
  assert.equal(w.compteur().n, 2, 'chaque tentative compte');
  s.fermer();
});

test('A3 · lot incomplet deux fois : invalid_format, pas de troisième essai (valeurs locales)', async () => {
  const s = base();
  const ia = scenario((lot, o) => appelerIASimulee(lot.slice(0, -1), o));
  const { w } = monter(s, { appeler: ia });
  assert.equal(await w.tour(), 'invalid_format');
  assert.equal(ia.appels.length, 2);
  assert.ok(lignes(s).every((l) => l.status === 'invalid_format'));
  assert.equal(evenementsIA(s).length, 0);
  s.fermer();
});

test('A3 · un seul résultat faux : valeurs locales pour lui seul, sans nouvel appel', async () => {
  const s = base('genese+bloc1');
  const ia = scenario(async () => ({ texte: JSON.stringify({ resultats: [{ n: 1, ...BON, emotion: 'peur' }] }), modele: 'm' }));
  const { w, temps } = monter(s, { appeler: ia });
  assert.equal(await w.tour(), 'attente_lot', 'un seul message : il attend 45 s');
  temps.t = 45_000;
  assert.equal(await w.tour(), 'lot_traite');
  assert.equal(ia.appels.length, 1);
  assert.equal(lignes(s)[0].status, 'invalid_format');
  s.fermer();
});

test('A3 · délai dépassé : 5 s d\'attente, nouvel essai par le modèle de secours avec 90 s', async () => {
  const s = base();
  const ia = scenario(() => new Promise(() => {}), repondre); // le premier ne répond jamais
  const { w, attentes } = monter(s, { appeler: ia, delais: { ia: 20, secours: 1000 } });
  assert.equal(await w.tour(), 'lot_traite');
  assert.deepEqual(attentes, [5000]);
  assert.deepEqual(ia.appels.map((a) => [a.options.modele, a.options.delai]), [['simulee', 20], ['secours', 1000]]);
  const ai = lignes(s);
  assert.ok(ai.slice(0, 10).every((l) => l.status === 'timeout' && l.model_requested === 'simulee'));
  assert.ok(ai.slice(10).every((l) => l.status === 'ok' && l.model_requested === 'secours' && l.model_used === 'secours'));
  s.fermer();
});

test('A3 · IA injoignable deux fois : timeout aux deux essais, le worker continue', async () => {
  const s = base('genese+bloc1');
  const ia = scenario(() => {
    throw new Error('ECONNREFUSED');
  });
  const { w, temps } = monter(s, { appeler: ia });
  await w.tour();
  temps.t = 45_000;
  assert.equal(await w.tour(), 'timeout');
  assert.deepEqual(lignes(s).map((l) => [l.status, l.essai]), [['timeout', 1], ['timeout', 2]]);
  assert.match(lignes(s)[0].raw_response, /RESEAU : ECONNREFUSED/);
  assert.equal(await w.tour(), 'rien', 'pas repris le même jour (A4)');
  s.fermer();
});

test('A3 · 429 : pause selon Retry-After, rien d\'écrit, puis reprise du même lot', async () => {
  const s = base();
  const ia = scenario(echouer('HTTP_429', { retryAfter: 10 }), repondre);
  const { w, temps } = monter(s, { appeler: ia, reglages: { intervalleMin: 0 } });
  assert.equal(await w.tour(), '429');
  assert.equal(lignes(s).length, 0);
  temps.t = 9_999;
  assert.equal(await w.tour(), 'pause_429');
  temps.t = 10_000;
  assert.equal(await w.tour(), 'lot_traite');
  assert.equal(lignes(s).length, 10);
  assert.equal(lignes(s)[0].block_index, 1, 'reprise dans l\'ordre des blocs');
  s.fermer();
});

test('A3 · refus d\'un lot : refused pour tous, pas de nouvel essai', async () => {
  const s = base();
  const ia = scenario(echouer('REFUSED'));
  const { w } = monter(s, { appeler: ia });
  assert.equal(await w.tour(), 'refused');
  assert.equal(ia.appels.length, 1);
  assert.ok(lignes(s).every((l) => l.status === 'refused' && l.lot_taille === 10));
  s.fermer();
});

test('A3 · quota : compteur en base qui survit au redémarrage, plus d\'appel jusqu\'au lendemain (UTC)', async () => {
  const s = base();
  const { w } = monter(s, { reglages: { maxParJour: 1, tailleLot: 5, attenteLot: 0, intervalleMin: 0 } });
  assert.equal(await w.tour(), 'lot_traite');
  assert.equal(await w.tour(), 'quota', 'plafond atteint : valeurs locales');
  const { w: w2, temps } = monter(s, { reglages: { maxParJour: 1, tailleLot: 5, attenteLot: 0, intervalleMin: 0 } });
  assert.equal(await w2.tour(), 'quota', 'un redémarrage ne remet pas le compteur à zéro');
  temps.heure = HEURE + JOUR;
  assert.equal(await w2.tour(), 'lot_traite', 'nouveau jour UTC');
  s.fermer();
});

test('A3 · quota épuisé chez le fournisseur : le compteur passe au plafond', async () => {
  const s = base();
  const ia = scenario(echouer('QUOTA'));
  const { w } = monter(s, { appeler: ia, reglages: { intervalleMin: 0 } });
  assert.equal(await w.tour(), 'quota');
  assert.equal(lignes(s).length, 0, 'messages non soumis : ils restent « nouveaux »');
  assert.equal(w.compteur().n, 50);
  assert.equal(await w.tour(), 'quota');
  assert.equal(ia.appels.length, 1);
  s.fermer();
});

test('A3 · IA simulée avec IA_PANNE=delai : le premier essai échoue, le secours répond', async () => {
  const s = base();
  const { w } = monter(s, { appeler: creerIASimulee({ panne: 'delai' }) });
  assert.equal(await w.tour(), 'lot_traite');
  assert.deepEqual([...new Set(lignes(s).map((l) => `${l.status}/${l.essai}/${l.model_used}`))], ['timeout/1/null', 'ok/2/secours']);
  s.fermer();
});

// ---------- A4 : retraitement ----------

test('A4 · un lot refusé est repris le lendemain coupé en deux, une seule fois', async () => {
  const s = base();
  const ia = scenario(echouer('REFUSED'), repondre);
  const { w, temps } = monter(s, { appeler: ia, reglages: { intervalleMin: 0, attenteLot: 0 } });
  assert.equal(await w.tour(), 'refused');
  assert.equal(await w.tour(), 'lot_traite', 'les 2 nouveaux messages passent avant tout retraitement');
  assert.equal(await w.tour(), 'rien', 'pas de retraitement le même jour');

  temps.heure = HEURE + JOUR;
  assert.equal(await w.tour(), 'lot_traite');
  assert.equal(await w.tour(), 'lot_traite');
  assert.equal(await w.tour(), 'rien', 'chaque moitié n\'est reprise qu\'une fois');
  const reprises = lignes(s).filter((l) => l.retraitement === 1);
  assert.equal(reprises.length, 10);
  assert.deepEqual([...new Set(reprises.map((l) => l.lot_taille))], [5]);
  // Du plus récent au plus ancien : la première moitié reprise est la fin du lot (blocs 6 à 10).
  assert.deepEqual(reprises.slice(0, 5).map((l) => l.block_index), [6, 7, 8, 9, 10]);
  assert.equal(evenementsIA(s).length, 12);
  s.fermer();
});

test('A4 · un message refusé seul n\'est jamais repris (il est masqué) ; un échec l\'est', async () => {
  const s = base('genese+bloc1');
  const ia = scenario(echouer('REFUSED'));
  const { w, temps } = monter(s, { appeler: ia, reglages: { attenteLot: 0, intervalleMin: 0 } });
  assert.equal(await w.tour(), 'refused');
  temps.heure = HEURE + JOUR;
  assert.equal(await w.tour(), 'rien');

  const s2 = base('genese+bloc1');
  const ia2 = scenario(echouer('TIMEOUT'), echouer('TIMEOUT'), repondre);
  const m2 = monter(s2, { appeler: ia2, reglages: { attenteLot: 0, intervalleMin: 0 } });
  assert.equal(await m2.w.tour(), 'timeout');
  m2.temps.heure = HEURE + JOUR;
  assert.equal(await m2.w.tour(), 'lot_traite');
  assert.equal(lignes(s2).at(-1).retraitement, 1);
  s.fermer();
  s2.fermer();
});

// ---------- A5 : export ----------

test('A5 · export toutes les N lignes (50 en vrai), fichier complet et copie du jour', async () => {
  const s = base();
  let exports = 0;
  const m = creerWorker({
    db: s.db,
    appeler: appelerIASimulee,
    modeleDemande: MODELE_SIMULE,
    reglages: { tailleLot: 5, attenteLot: 0, intervalleMin: 0, maxParJour: 50 },
    horloge: { maintenant: () => HEURE },
    chrono: () => 0,
    exporter: () => exports++,
    exportToutesLes: 10,
    journal: muet,
  });
  await m.tour(); // 5 lignes
  assert.equal(exports, 0);
  await m.tour(); // 10 lignes
  assert.equal(exports, 1);
  await m.tour(); // 12 lignes
  assert.equal(exports, 1);

  const dossier = mkdtempSync(join(tmpdir(), 'export-'));
  const e = exporterResultats(s.db, { dossier, chaine: 'essai', heure: HEURE });
  const contenu = JSON.parse(readFileSync(e.chemin, 'utf8'));
  assert.equal(contenu.lignes, lignes(s).length);
  assert.equal(contenu.chaine, 'essai');
  assert.equal(contenu.exporte_le, '2026-12-10T08:01:40.000Z');
  assert.match(e.copieDuJour, /ai_results-essai-2026-12-10\.json$/);
  assert.deepEqual(readFileSync(e.copieDuJour, 'utf8'), readFileSync(e.chemin, 'utf8'));
  rmSync(dossier, { recursive: true });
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
