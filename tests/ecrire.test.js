// P2 · Écran d'écriture : les fonctions pures de app/public/ecrire.js (le reste est vérifié dans le navigateur).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { longueur, niveau, preparer, indicationsQuiTiennent, INDICATIONS, LIMITE, PROCHE } from '../app/public/ecrire.js';
import { limitesContenu } from '../node/validite.js';

test('preparer : bords retirés selon la liste de la spec §2.1, sauts de ligne en espaces', () => {
  assert.equal(preparer('\u00A0\u3000 Bonjour la mer \u202F'), 'Bonjour la mer');
  assert.equal(preparer('ligne 1\nligne 2\r\nligne 3'), 'ligne 1 ligne 2 ligne 3');
  assert.equal(preparer('a\u2028b\tc'), 'a b c');
  assert.equal(preparer('   '), '');
  assert.equal(preparer('\u200Bmot'), '\u200Bmot', "U+200B n'est pas dans la liste de la spec : le nœud décidera");
});

test('preparer : tout texte préparé de 1 à 280 points de code passe la règle 3.1.2 du nœud', () => {
  for (const t of [' Il pleut\nsur Béziers ', '🎉'.repeat(280), "J'AI EU MON PERMIS !!! 🎉", '\t\u00A0ok\u3000']) {
    const p = preparer(t);
    assert.equal(limitesContenu(p), null, JSON.stringify(t));
  }
});

test('longueur : en points de code (un emoji simple compte 1, ❤\uFE0F en compte 2)', () => {
  assert.equal(longueur('🎉'.repeat(280)), 280);
  assert.equal(longueur('❤\uFE0F'), 2);
  assert.equal(longueur('👨\u200D👩\u200D👧'), 5);
});

test('niveau du compteur : vide, normal, proche dès 260, dépassé après 280', () => {
  assert.deepEqual([0, 1, PROCHE - 1, PROCHE, LIMITE, LIMITE + 1].map(niveau), ['vide', 'normal', 'normal', 'proche', 'proche', 'depasse']);
});

test('indications du champ vide : la forme la plus longue qui tient, dans l’ordre ; jamais aucune', () => {
  const mesurer = (t) => [...t].length * 8; // 8 px par caractère
  assert.deepEqual(indicationsQuiTiennent(INDICATIONS, 10_000, mesurer), INDICATIONS.map((f) => f[0]));
  // Téléphone (environ 230 px) : toutes les indications gardent leur forme courte, aucune n'est sautée.
  const telephone = indicationsQuiTiennent(INDICATIONS, 28 * 8, mesurer);
  assert.deepEqual(telephone, INDICATIONS.map((f) => f.at(-1)));
  assert.ok(telephone.every((t) => [...t].length <= 28));
  // Une forme qui ne tient pas est sautée, pas coupée.
  assert.deepEqual(indicationsQuiTiennent([['un texte bien trop long'], ['court']], 6 * 8, mesurer), ['court']);
  // Rien ne tient : la forme la plus courte de toutes, seule.
  assert.deepEqual(indicationsQuiTiennent([['abcdef', 'abc'], ['abcd']], 8, mesurer), ['abc']);
});
