// Tests de la navigation des bateaux (app/public/oeuvre/navigation.js), sans navigateur ni carte graphique.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { etatInitial } from '../app/public/oeuvre/terrain.js';
import { genererBase } from '../app/public/oeuvre/bases-test.js';
import { sculpter, ordreDeChaine } from '../app/public/oeuvre/sculpture.js';
import { calculerDecors, echantillonner } from '../app/public/oeuvre/decors.js';
import { trajetVoilier, positionSurTrajet, hauteurMer, VITESSE_BATEAU, RAYON_VIRAGE_MIN } from '../app/public/oeuvre/navigation.js';

function trajetsPour(n) {
  const msgs = genererBase(n);
  const etat = etatInitial();
  sculpter(etat, ordreDeChaine(msgs));
  const d = calculerDecors(etat, msgs);
  return { etat, voiliers: d.voiliers, trajets: d.voiliers.map((_, i) => trajetVoilier(etat, d.voiliers, i)) };
}

test('Navigation · à 300 messages, la plupart des bateaux en route, trajets déterministes', () => {
  const a = trajetsPour(300);
  const b = trajetsPour(300);
  assert.deepEqual(a.trajets, b.trajets);
  assert.ok(a.trajets.filter((t) => t.forme === 'boucle').length >= a.trajets.length * 0.6);
});

test('Navigation · en eau libre, sans collision, sur deux tours complets', () => {
  const { etat, trajets } = trajetsPour(300);
  const pas = 0.25;
  const chemins = trajets.map((t) => Array.from({ length: 800 }, (_, k) => positionSurTrajet(t, k * pas)));
  chemins.forEach((c, i) => {
    for (const p of c) assert.ok(echantillonner(etat, p.x, p.z).h < -0.25, `bateau ${i} échoué en (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
  });
  for (let k = 0; k < 800; k++) {
    for (let i = 0; i < chemins.length; i++) {
      for (let j = i + 1; j < chemins.length; j++) {
        assert.ok(Math.hypot(chemins[i][k].x - chemins[j][k].x, chemins[i][k].z - chemins[j][k].z) > 0.6, `bateaux ${i} et ${j} trop proches`);
      }
    }
  }
});

test('Navigation · mouvement continu, cap dans le sens de la marche, plus lent dans les virages', () => {
  const { trajets } = trajetsPour(300);
  const dt = 0.02;
  for (const t of trajets.filter((x) => x.forme === 'boucle')) {
    let vMin = Infinity;
    let vMax = 0;
    let capAvant = null;
    for (let k = 0; k < 3000; k++) {
      const p = positionSurTrajet(t, k * dt);
      const q = positionSurTrajet(t, (k + 1) * dt);
      const pasFait = Math.hypot(q.x - p.x, q.z - p.z);
      assert.ok(pasFait <= VITESSE_BATEAU * dt * 1.05 && pasFait > 0, `saut de ${pasFait}`);
      assert.ok(((q.x - p.x) * p.dx + (q.z - p.z) * p.dz) / pasFait > 0.97, 'cap à l’envers');
      const cap = Math.atan2(p.dx, p.dz);
      if (capAvant !== null) {
        const d = Math.abs(Math.atan2(Math.sin(cap - capAvant), Math.cos(cap - capAvant)));
        // rayon de virage ≥ RAYON_VIRAGE_MIN : le cap ne tourne jamais plus vite que v / R
        assert.ok(d <= (VITESSE_BATEAU * dt) / (RAYON_VIRAGE_MIN * 0.8), `cap qui tourne trop vite (${d})`);
      }
      capAvant = cap;
      vMin = Math.min(vMin, p.vitesse);
      vMax = Math.max(vMax, p.vitesse);
      assert.ok(Math.abs(p.virage) <= 1);
    }
    assert.ok(vMax <= VITESSE_BATEAU + 1e-9 && vMin >= VITESSE_BATEAU * 0.45 - 1e-9);
  }
});

test('Navigation · à l’ancre, le bateau évite au vent sans quitter son ancre', () => {
  const t = { forme: 'ancre', cx: 2, cz: 3, sens: 1, depart: 0.5 };
  for (let k = 0; k < 200; k++) {
    const p = positionSurTrajet(t, k * 0.7);
    assert.ok(Math.hypot(p.x - 2, p.z - 3) < 0.06 && p.vitesse === 0);
  }
});

test('Navigation · houle identique à celle du shader de la mer, nulle sans amplitude', () => {
  assert.ok(Math.abs(hauteurMer(3, 4, 10, 0)) < 1e-12);
  const h = hauteurMer(3, 4, 10, 0.3);
  const houle = Math.sin(0.22 * 3 + 0.15 * 4 + 10) + 0.55 * Math.cos(0.13 * 3 - 0.24 * 4 + 7) + 0.25 * Math.sin(0.45 * 3 + 0.36 * 4 + 17.5);
  assert.ok(Math.abs(h - 0.3 * 1.1 * (houle / 1.8)) < 1e-12);
});
