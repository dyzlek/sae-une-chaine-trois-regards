// Tests du fondu entre niveaux de LOD (app/public/oeuvre/fondu-lod.js), sans carte graphique.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { niveauxVisibles, niveauDominant, partNiveau, materiauFondu } from '../app/public/oeuvre/fondu-lod.js';

const B = { bande1: [40, 50], bande2: [90, 110] };

test('Fondu LOD · les parts des trois niveaux font toujours 100 % et varient sans saut', () => {
  let avant = null;
  for (let d = 0; d <= 200; d += 0.25) {
    const p = [0, 1, 2].map((n) => partNiveau(n, d, B));
    assert.ok(Math.abs(p[0] + p[1] + p[2] - 1) < 1e-9);
    for (const x of p) assert.ok(x >= -1e-12 && x <= 1 + 1e-12);
    if (avant) for (let n = 0; n < 3; n++) assert.ok(Math.abs(p[n] - avant[n]) < 0.04, `saut à d = ${d}`);
    avant = p;
  }
  assert.deepEqual([0, 1, 2].map((n) => partNiveau(n, 10, B)), [1, 0, 0]);
  assert.deepEqual([0, 1, 2].map((n) => partNiveau(n, 70, B)), [0, 1, 0]);
  assert.deepEqual([0, 1, 2].map((n) => partNiveau(n, 150, B)), [0, 0, 1]);
});

test('Fondu LOD · le CPU pose l’objet à tout niveau qui a des pixels à dessiner', () => {
  for (let d = 0; d <= 200; d += 0.25) {
    const poses = niveauxVisibles(d, B);
    assert.ok(poses.length >= 1 && poses.length <= 2);
    for (let n = 0; n < 3; n++) if (partNiveau(n, d, B) > 0) assert.ok(poses.includes(n), `niveau ${n} manquant à d = ${d}`);
    assert.ok(poses.includes(niveauDominant(d, B)));
  }
});

test('Fondu LOD · un matériau par niveau, programmes distincts, base inchangée', () => {
  const base = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true });
  const m = [0, 1, 2].map((n) => materiauFondu(base, n, B));
  assert.equal(new Set(m.map((x) => x.customProgramCacheKey())).size, 3);
  for (const x of m) assert.ok(x.vertexColors && x.flatShading && x !== base);
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: 'void main() {\n}' };
  m[1].onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /discard/);
  assert.deepEqual(shader.uniforms.uBande2.value.toArray(), [90, 110]);
});
