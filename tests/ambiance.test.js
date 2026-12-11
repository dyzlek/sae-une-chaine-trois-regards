// Tests de l'ambiance O3 : herbe et fleurs (vegetation.js), trajets des bateaux (decors.js, bateaux.js)
// et géométries de ambiance.js, sans navigateur ni carte graphique.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { etatInitial } from '../app/public/oeuvre/terrain.js';
import { genererBase } from '../app/public/oeuvre/bases-test.js';
import { sculpter, ordreDeChaine } from '../app/public/oeuvre/sculpture.js';
import { calculerDecors, trajetVoilier, echantillonner } from '../app/public/oeuvre/decors.js';
import { calculerVegetation, PLAFONDS_VEGETATION, COULEURS_FLEURS } from '../app/public/oeuvre/vegetation.js';
import { positionSurTrajet, VITESSE_BATEAU } from '../app/public/oeuvre/bateaux.js';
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

test('Bateaux · trajets en eau libre, sans se croiser, la plupart en route à 300 messages', () => {
  const { etat, decors } = base(300);
  const trajets = decors.voiliers.map((_, i) => trajetVoilier(etat, decors.voiliers, i));
  assert.ok(trajets.filter((t) => t.forme !== 'ancre').length >= decors.voiliers.length * 0.6);
  const periode = 60;
  const chemins = trajets.map((t) => Array.from({ length: 240 }, (_, k) => positionSurTrajet(t, (k / 240) * periode * 4)));
  chemins.forEach((c, i) => {
    for (const p of c) {
      assert.ok(echantillonner(etat, p.x, p.z).h < -0.2, `bateau ${i} échoué en (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
      assert.ok(Math.abs(Math.hypot(p.dx, p.dz) - 1) < 1e-6);
    }
  });
  for (let k = 0; k < 240; k++) {
    for (let i = 0; i < chemins.length; i++) {
      for (let j = i + 1; j < chemins.length; j++) {
        const d = Math.hypot(chemins[i][k].x - chemins[j][k].x, chemins[i][k].z - chemins[j][k].z);
        assert.ok(d > 0.6, `bateaux ${i} et ${j} trop proches`);
      }
    }
  }
});

test('Bateaux · trajet continu, à vitesse constante, cap dans le sens de la marche', () => {
  const formes = [
    { forme: 'cercle', cx: 1, cz: -2, r: 1.5, sens: 1, depart: 0.4 },
    { forme: 'cercle', cx: 0, cz: 0, r: 1, sens: -1, depart: 2 },
    { forme: 'navette', cx: 3, cz: 1, a: 1.8, w: 0.32, angle: 0.7, sens: 1, depart: 1 },
    { forme: 'navette', cx: 3, cz: 1, a: 1.8, w: 0.32, angle: 2.1, sens: -1, depart: 5 },
  ];
  const dt = 0.02;
  for (const t of formes) {
    for (let k = 0; k < 2000; k++) {
      const p = positionSurTrajet(t, k * dt);
      const q = positionSurTrajet(t, (k + 1) * dt);
      const pas = Math.hypot(q.x - p.x, q.z - p.z);
      assert.ok(Math.abs(pas - VITESSE_BATEAU * dt) < 1e-3, `${t.forme} : saut de ${pas}`);
      const prod = ((q.x - p.x) * p.dx + (q.z - p.z) * p.dz) / pas;
      assert.ok(prod > 0.97, `${t.forme} : cap à l'envers (${prod})`);
    }
  }
  const ancre = positionSurTrajet({ forme: 'ancre', cx: 2, cz: 3, depart: 0 }, 50);
  assert.equal(ancre.x, 2);
  assert.equal(ancre.z, 3);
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
  assert.ok(tri(geometrieMouette()) <= 12);
  for (const g of [touffe, b.tiges, b.corolles, geometrieNuage(), geometrieMouette()]) assert.ok(g.attributes.color);
});
