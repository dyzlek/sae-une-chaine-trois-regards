// A1 · Valeurs locales (charte §2) : calcul exact, lexique l2, négation simple, anti-monotonie, variation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEXIQUE, motsDuTexte, motsTrouves, valeursLocales, VERSION_LEXIQUE } from '../node/valeurs-locales.js';
import { lireListe } from '../node/filtre.js';

// Octets 1 à 3 à 0x80 : variation de +0,0002, invisible après l'arrondi. On lit donc le calcul de la charte.
const ID_NEUTRE = (octet4 = '00') => `808080${octet4}${'0'.repeat(56)}`;

test('lexique l2 : identique, mot pour mot, au tableau de la charte §2 (95 mots et emojis)', () => {
  const charte = readFileSync(new URL('../docs/04-charte-editoriale.md', import.meta.url), 'utf8');
  const debut = charte.indexOf('**Le lexique**');
  const lignes = charte
    .slice(debut)
    .split(/\r?\n/)
    .filter((l) => /^\| [^-|]/.test(l) && !l.startsWith('| Mots'))
    .slice(0, 10);
  const attendu = {};
  for (const l of lignes) {
    const [mots, chaleur, energie, emotion] = l
      .split('|')
      .slice(1, 5)
      .map((c) => c.trim());
    const nombre = (c) => Number(c.replace('−', '-').replace('+', '').replace(',', '.'));
    for (const mot of mots.split(',').map((m) => m.trim().replace(/\uFE0F/g, ''))) {
      attendu[mot] = { emotion: emotion.replace(/`/g, ''), chaleur: nombre(chaleur), energie: nombre(energie) };
    }
  }
  assert.equal(VERSION_LEXIQUE, 'l2');
  assert.equal(Object.keys(attendu).length, 95);
  assert.deepEqual({ ...LEXIQUE }, attendu);
});

test('mots : sans accents ni majuscules, apostrophe gardée, emoji seul sans U+FE0F', () => {
  assert.deepEqual(motsDuTexte("Fatigué. Je n'arrive plus 🌧\uFE0F🌧\uFE0F ❤\uFE0F"), [
    'fatigue',
    'je',
    "n'arrive",
    'plus',
    '🌧',
    '🌧',
    '❤',
  ]);
});

test('exemple de la charte : « Fatigué. Les partiels… » → tristesse, 0,00 / 0,20 / 0,34', () => {
  const v = valeursLocales("Fatigué. Les partiels arrivent et je n'arrive plus à me lever le matin.", ID_NEUTRE());
  assert.deepEqual(v, { energie: 0, chaleur: 0.2, densite: 0.34, emotion: 'tristesse', masquer: false });
});

test('cri de joie : !, majuscules et lexique font monter energie et chaleur', () => {
  const v = valeursLocales("J'AI EU MON PERMIS !!! Je suis tellement heureux 🎉", ID_NEUTRE());
  // energie > 1 → 1 ; chaleur 0,50 + 0,30 + 0,30 → 1 ; densite 0,15 + 0,75 × 49 / 280 ≈ 0,28
  assert.deepEqual(v, { energie: 1, chaleur: 1, densite: 0.28, emotion: 'joie', masquer: false });
});

test('négation simple : « je vais pas bien » → tristesse ; « plus » ne nie pas', () => {
  assert.equal(valeursLocales('je vais pas bien', ID_NEUTRE()).emotion, 'tristesse');
  assert.equal(valeursLocales('jamais vraiment calme', ID_NEUTRE()).emotion, 'tristesse', 'deux mots plus loin');
  assert.equal(
    valeursLocales('pas du tout calme', ID_NEUTRE()).emotion,
    'calme',
    'trois mots plus loin : pas de négation',
  );
  assert.equal(valeursLocales('plus heureux que jamais', ID_NEUTRE()).emotion, 'joie');
  assert.deepEqual(motsTrouves('pas bien'), [
    { mot: 'bien', nie: true, effet: { emotion: 'tristesse', chaleur: -0.15, energie: 0 } },
  ]);
  assert.equal(valeursLocales('pas triste', ID_NEUTRE()).emotion, 'tristesse', 'les mots tristes ne sont pas inversés');
});

test('un mot répété compte une fois ; ❤\uFE0F et ❤ sont le même mot', () => {
  const sans = ({ densite, ...reste }) => reste; // la densité dépend de la longueur, pas du lexique
  assert.deepEqual(sans(valeursLocales('super super super', ID_NEUTRE())), sans(valeursLocales('super', ID_NEUTRE())));
  assert.equal(motsTrouves('❤\uFE0F ❤').length, 1);
});

test("égalité : l'ordre colere, tristesse, joie, calme", () => {
  assert.equal(valeursLocales('triste mais super', ID_NEUTRE()).emotion, 'tristesse');
  assert.equal(valeursLocales('marre et triste', ID_NEUTRE()).emotion, 'colere');
  assert.equal(valeursLocales('calme et soleil', ID_NEUTRE()).emotion, 'joie');
});

test("anti-monotonie : sans mot du lexique, l'octet 4 de l'id choisit calme (pair) ou joie douce (impair, chaleur ≥ 0,55)", () => {
  assert.equal(valeursLocales('Le bus 12 est passé.', ID_NEUTRE('00')).emotion, 'calme');
  const douce = valeursLocales('Le bus 12 est passé.', ID_NEUTRE('01'));
  assert.equal(douce.emotion, 'joie');
  assert.ok(douce.chaleur >= 0.55);
  // Même avec la variation la plus froide (octet 2 = 0x00, −0,05), la joie douce garde 0,55.
  const froide = valeursLocales('Le bus 12 est passé.', `80008001${'0'.repeat(56)}`);
  assert.deepEqual([froide.emotion, froide.chaleur], ['joie', 0.55]);
});

test("variation légère : ± 0,05 tirée des octets 1 à 3 de l'id, déterministe, dans les bornes", () => {
  const texte = 'Il pleut sur Béziers ce matin.';
  const bas = valeursLocales(texte, `000000${'0'.repeat(58)}`);
  const haut = valeursLocales(texte, `ffffff${'0'.repeat(58)}`);
  const milieu = valeursLocales(texte, ID_NEUTRE());
  for (const cle of ['energie', 'chaleur', 'densite']) {
    assert.ok(Math.abs(haut[cle] - bas[cle] - 0.1) < 0.011, `${cle} : ${bas[cle]} → ${haut[cle]}`);
    assert.ok(bas[cle] <= milieu[cle] && milieu[cle] <= haut[cle]);
  }
  assert.deepEqual(valeursLocales(texte, ID_NEUTRE()), milieu, 'même message, mêmes valeurs');
  const id = 'ab'.repeat(32);
  for (const t of ['', '!!!!!!', 'A'.repeat(280), '😡🔥⚡ COLÈRE RAGE !!!']) {
    const v = valeursLocales(t, id);
    for (const cle of ['energie', 'chaleur', 'densite'])
      assert.ok(
        v[cle] >= 0 && v[cle] <= 1 && Math.abs(v[cle] * 100 - Math.round(v[cle] * 100)) < 1e-9,
        `${t} ${cle} ${v[cle]}`,
      );
  }
});

test('masquer : e-mail, téléphone, lien, ou mot de la liste (charte §4)', () => {
  const id = ID_NEUTRE();
  assert.equal(valeursLocales('Appelez-moi au 06 12 34 56 78 pour la soirée.', id).masquer, true);
  assert.equal(valeursLocales('écris à moi@exemple.fr', id).masquer, true);
  assert.equal(valeursLocales('va voir www.exemple.com', id).masquer, true);
  const interdits = lireListe('motinterdit\nmauvaise expression');
  assert.equal(valeursLocales('un MOTINTERDIT ici', id, { interdits }).masquer, true);
  assert.equal(valeursLocales('une mauvaise expression', id, { interdits }).masquer, true);
  assert.equal(valeursLocales('une expression mauvaise', id, { interdits }).masquer, false);
});

test("id invalide : refusé (l'id vient toujours de la chaîne)", () => {
  assert.throws(() => valeursLocales('texte', 'abc'), TypeError);
});
