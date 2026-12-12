// Tests de l'ambiance O3 : herbe et fleurs (vegetation.js) et géométries de ambiance.js, sans navigateur ni carte graphique.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { etatInitial } from '../app/public/oeuvre/terrain.js';
import { genererBase } from '../app/public/oeuvre/bases-test.js';
import { sculpter, ordreDeChaine } from '../app/public/oeuvre/sculpture.js';
import { calculerDecors, echantillonner } from '../app/public/oeuvre/decors.js';
import { calculerVegetation, PLAFONDS_VEGETATION, COULEURS_FLEURS, ESPECES_FLEURS, especeFleur } from '../app/public/oeuvre/vegetation.js';
import { geometrieTouffe, geometriesBouquet, geometrieNuage, geometrieMouette } from '../app/public/oeuvre/ambiance.js';

function base(n) {
  const msgs = genererBase(n);
  const etat = etatInitial();
  sculpter(etat, ordreDeChaine(msgs));
  return { etat, msgs, decors: calculerDecors(etat, msgs) };
}

test('Ambiance · sans Math.random()', () => {
  for (const f of ['vegetation.js', 'ambiance.js']) {
    const code = readFileSync(fileURLToPath(new URL(`../app/public/oeuvre/${f}`, import.meta.url)), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /Math\.random/, f);
  }
});

test('Végétation · rien sur l’océan vierge ; herbe et fleurs sur la terre, déterministes, sous les plafonds', () => {
  assert.deepEqual(calculerVegetation(etatInitial()), { herbes: [], fleurs: [] });
  const { etat } = base(300);
  const v = calculerVegetation(etat);
  assert.deepEqual(v, calculerVegetation(etat));
  assert.ok(v.herbes.length > 500 && v.herbes.length <= PLAFONDS_VEGETATION.herbes);
  assert.ok(v.fleurs.length > 50 && v.fleurs.length <= PLAFONDS_VEGETATION.fleurs);
  for (const h of v.herbes) {
    const s = echantillonner(etat, h.x, h.z);
    assert.ok(s.h >= 0.3 && s.volc < 0.25);
  }
  const couleurs = new Set();
  for (const f of v.fleurs) {
    assert.ok(echantillonner(etat, f.x, f.z).warm >= 0.4, 'fleurs seulement sur la terre chaude');
    couleurs.add(f.couleur);
  }
  assert.equal(couleurs.size, COULEURS_FLEURS.length);
});

test('Ambiance · géométries légères (herbe, fleurs, nuage, mouette)', () => {
  const tri = (g) => g.attributes.position.count / 3;
  const touffe = geometrieTouffe();
  assert.ok(tri(touffe) <= 20);
  touffe.computeBoundingBox();
  assert.ok(Math.abs(touffe.boundingBox.min.y) < 1e-6, 'pied de la touffe au sol');
  const b = geometriesBouquet();
  assert.ok(tri(b.tiges) + tri(b.corolles) <= 60);
  assert.ok(tri(geometrieNuage()) <= 400);
  assert.ok(tri(geometrieMouette()) <= 24); // corps fuselé, bec, queue, ailes en « M » (D-066)
  for (const g of [touffe, b.tiges, b.corolles, geometrieNuage(), geometrieMouette()]) assert.ok(g.attributes.color);
});

test('Fleurs · six espèces par grandes taches (D-067), chacune avec 5 couleurs', () => {
  const { etat } = base(300);
  const v = calculerVegetation(etat);
  const especes = new Set(v.fleurs.map((f) => f.espece));
  for (const e of especes) assert.ok(e in ESPECES_FLEURS, e);
  assert.ok(especes.size >= 4, [...especes].join(', '));
  for (const l of Object.values(ESPECES_FLEURS)) assert.equal(l.length, 5);
  assert.equal(especeFleur(3.2, -1.4, 0.9), especeFleur(3.2, -1.4, 0.9));
  assert.ok(['lupin', 'campanule'].includes(especeFleur(0, 0, 1.4)), 'lupins et campanules en altitude');
});
