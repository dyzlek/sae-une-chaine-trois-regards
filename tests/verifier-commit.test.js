// Convention des messages de commit (D-081) : scripts/verifier-commit.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifierMessage, lignesUtiles } from '../scripts/verifier-commit.js';

const BON = `fix(o3): échelle des barques au port (D-080)

- Remise à 1 de l'échelle avant chaque coque dans animer().
- npm test : 319 réussis / 0 échec.

refs #60
`;

test('un message conforme passe sans avertissement', () => {
  assert.deepEqual(verifierMessage(BON), { erreurs: [], avertissements: [] });
});

test('portée composée et changement cassant acceptés', () => {
  assert.equal(verifierMessage('feat(o3/o8)!: lacs en cuvette\n\ncorps\n\nrefs #1').erreurs.length, 0);
  assert.equal(verifierMessage('docs: journal du 16/12\n\ncorps\n\nrefs #1').erreurs.length, 0);
});

test('titre hors convention refusé', () => {
  for (const titre of ['O3 : village et port', 'Journal : séance', 'feat(O3): majuscules', 'feat(o3):sans espace', 'ajout: type inconnu']) {
    assert.ok(verifierMessage(titre).erreurs.some((e) => e.startsWith('titre attendu')), titre);
  }
});

test('titre de plus de 72 caractères refusé, accents comptés comme un caractère', () => {
  const long = `feat(o3): ${'é'.repeat(63)}`; // 73 caractères
  assert.ok(verifierMessage(long).erreurs.some((e) => e.includes('73 caractères')));
  assert.equal(verifierMessage(long.slice(0, -1)).erreurs.length, 0);
});

test('ligne vide obligatoire entre titre et corps', () => {
  assert.ok(verifierMessage('fix(o3): x\ncorps collé').erreurs.includes('ligne vide attendue entre le titre et le corps'));
});

test('co-auteur Claude refusé', () => {
  const msg = `${BON}\nCo-Authored-By: Claude <noreply@anthropic.com>`;
  assert.ok(verifierMessage(msg).erreurs.includes('pas de co-auteur Claude dans les commits'));
});

test('sans corps, en cours ou sans issue : avertissement seulement', () => {
  const { erreurs, avertissements } = verifierMessage('feat(o3): foule sans contact (D-070, en cours)');
  assert.equal(erreurs.length, 0);
  assert.equal(avertissements.length, 3);
});

test('fusions, retours arrière et fixup exemptés', () => {
  for (const titre of ['Merge pull request #83 from dyzlek/feat/console-une-barre', 'Revert "feat(o3): x"', 'fixup! fix(o3): x']) {
    assert.deepEqual(verifierMessage(titre), { erreurs: [], avertissements: [] }, titre);
  }
});

test('commentaires, ciseaux de --verbose et CRLF ignorés', () => {
  const msg = `# commentaire\r\n${BON.replace(/\n/g, '\r\n')}# ------------------------ >8 ------------------------\r\ndiff --git a/x b/x\r\n`;
  assert.deepEqual(verifierMessage(msg), { erreurs: [], avertissements: [] });
  assert.equal(lignesUtiles(msg).at(-1), 'refs #60');
});

test('message vide refusé, et le modèle .gitmessage seul est vide', () => {
  assert.deepEqual(verifierMessage('').erreurs, ['message vide']);
  const modele = readFileSync(new URL('../.gitmessage', import.meta.url), 'utf8');
  assert.deepEqual(verifierMessage(modele).erreurs, ['message vide']);
});
