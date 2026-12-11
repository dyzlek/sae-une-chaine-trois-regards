// Tests de O3 · rochers (app/public/oeuvre/rochers.js) : 6 modèles légers, pied au sol, teinte selon le sol.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { construireRocher, teinteRocher } from '../app/public/oeuvre/rochers.js';
import { MODELES_ROCHERS } from '../app/public/oeuvre/decors.js';

test('Rochers · sans Math.random()', () => {
  const code = readFileSync(fileURLToPath(new URL('../app/public/oeuvre/rochers.js', import.meta.url)), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random/);
});

test('Rochers · 6 modèles, ≤ 260 triangles, pied au sol, couleurs par sommet', () => {
  assert.equal(MODELES_ROCHERS.length, 6);
  for (let m = 0; m < MODELES_ROCHERS.length; m++) {
    const g = construireRocher(m);
    const tri = g.attributes.position.count / 3;
    assert.ok(tri > 20 && tri <= 260, `${MODELES_ROCHERS[m]} : ${tri} triangles`);
    g.computeBoundingBox();
    assert.ok(g.boundingBox.min.y > -0.35 && g.boundingBox.min.y < 0.05, `${MODELES_ROCHERS[m]} : pied à ${g.boundingBox.min.y}`);
    assert.deepEqual(Object.keys(g.attributes).sort(), ['color', 'normal', 'position']);
  }
});

test('Rochers · gris sur la côte, anthracite sur le volcan', () => {
  const cote = teinteRocher({ volc: 0, rot: 0 });
  const volcan = teinteRocher({ volc: 0.9, rot: 0 });
  assert.ok(cote.every((c, i) => c > volcan[i]));
});
