// Tests de O3 · arbres (app/public/oeuvre/arbres.js) : choix de l'essence, teinte, LOD avec hystérésis,
// géométries des 4 essences × 3 niveaux, sans navigateur ni carte graphique.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { SEUILS_ARBRES, choisirEssence, teinteArbre, niveauLODArbre, construireArbre } from '../app/public/oeuvre/arbres.js';
import { etatInitial } from '../app/public/oeuvre/terrain.js';
import { genererBase } from '../app/public/oeuvre/bases-test.js';
import { sculpter, ordreDeChaine } from '../app/public/oeuvre/sculpture.js';
import { calculerDecors } from '../app/public/oeuvre/decors.js';

const triangles = (g) => g.attributes.position.count / 3;

function arbresPour(n) {
  const msgs = genererBase(n);
  const e = etatInitial();
  sculpter(e, ordreDeChaine(msgs));
  return calculerDecors(e, msgs).arbres;
}

test('Arbres · sans Math.random()', () => {
  const code = readFileSync(fileURLToPath(new URL('../app/public/oeuvre/arbres.js', import.meta.url)), 'utf8')
    .replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random/);
});

test('Arbres · essence et teinte déterministes, essences selon l’altitude, les 4 présentes à 300 messages', () => {
  const arbres = arbresPour(300);
  assert.ok(arbres.length > 20);
  const essences = arbres.map(choisirEssence);
  assert.deepEqual(essences, arbresPour(300).map(choisirEssence));
  assert.deepEqual(arbres.map(teinteArbre), arbresPour(300).map(teinteArbre));
  arbres.forEach((a, i) => {
    if (a.h > 1.2) assert.ok([0, 1].includes(essences[i]), 'en altitude : sapin ou feuillu');
    if (a.h <= 0.7) assert.ok(essences[i] !== 0, 'près des côtes : pas de sapin');
  });
  for (let e = 0; e < 4; e++) assert.ok(essences.includes(e), `essence ${e} absente`);
  for (const t of arbres.map(teinteArbre)) for (const c of t) assert.ok(c > 0.8 && c < 1.15);
});

test('Arbres · LOD par distance avec hystérésis', () => {
  const s = SEUILS_ARBRES;
  assert.ok(s.versLOD0 < s.versLOD1 && s.versLOD1 < s.versLOD1depuis2 && s.versLOD1depuis2 < s.versLOD2);
  assert.equal(niveauLODArbre(10, 2), 0);
  assert.equal(niveauLODArbre(60, 2), 1);
  assert.equal(niveauLODArbre(200, 0), 2);
  const entre01 = (s.versLOD0 + s.versLOD1) / 2;
  assert.equal(niveauLODArbre(entre01, 0), 0);
  assert.equal(niveauLODArbre(entre01, 1), 1);
  const entre12 = (s.versLOD1depuis2 + s.versLOD2) / 2;
  assert.equal(niveauLODArbre(entre12, 1), 1);
  assert.equal(niveauLODArbre(entre12, 2), 2);
});

test('Arbres · 4 essences × 3 niveaux : triangles décroissants, même silhouette, pied au sol', () => {
  for (let e = 0; e < 4; e++) {
    const g = [0, 1, 2].map((n) => construireArbre(e, n));
    assert.ok(triangles(g[0]) > triangles(g[1]) && triangles(g[1]) > triangles(g[2]), `essence ${e}`);
    assert.ok(triangles(g[0]) <= 600 && triangles(g[2]) <= 40, `essence ${e} : ${g.map(triangles)}`);
    const boites = g.map((x) => { x.computeBoundingBox(); return x.boundingBox; });
    const h0 = boites[0].getSize(new THREE.Vector3()).y;
    for (const b of boites) {
      assert.ok(Math.abs(b.getSize(new THREE.Vector3()).y - h0) < 0.35, `essence ${e} : hauteurs trop différentes`);
      assert.ok(b.min.y > -0.15 && b.min.y < 0.05, `essence ${e} : pied pas au sol (${b.min.y})`);
    }
    for (const x of g) assert.deepEqual(Object.keys(x.attributes).sort(), ['color', 'normal', 'position']);
  }
});
