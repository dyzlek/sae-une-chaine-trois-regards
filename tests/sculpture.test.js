// Tests de O2 : sculpture du terrain par les messages (bible §6.2), sans navigateur.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../app/public/oeuvre/alea.js';
import { etatInitial, partDeTerre, NB_SOMMETS, coord, indice } from '../app/public/oeuvre/terrain.js';
import { genererBase } from '../app/public/oeuvre/bases-test.js';
import { pointImpact, masqueCotier, appliquerMessage, sculpter, ordreDeChaine } from '../app/public/oeuvre/sculpture.js';

const ID = 'a1b2c3d4'.padEnd(64, '0');
const message = (emotion, densite = 0.4, masquer = false) => ({ id: ID, values: { emotion, densite, masquer } });
const sculpte = (n) => {
  const e = etatInitial();
  sculpter(e, ordreDeChaine(genererBase(n)));
  return e;
};

test('point d\'impact : spirale du centre vers l\'extérieur (n < 30), puis rayon tiré entre 3,25 et 13', () => {
  const r = (n) => {
    const { cx, cz } = pointImpact(n, mulberry32(7));
    return Math.hypot(cx, cz);
  };
  assert.ok(Math.abs(r(0) - 1.8) < 1e-9);
  assert.ok(r(10) > r(1));
  assert.ok(Math.abs(r(29) - 1.8 * Math.sqrt(30)) < 1e-9);
  for (let n = 30; n < 80; n++) assert.ok(r(n) >= 3.25 - 1e-9 && r(n) <= 13 + 1e-9);
});

test('masque côtier : 1 jusqu\'à 13,5 du centre, 0 au-delà de 17,5', () => {
  assert.equal(masqueCotier(0, 0), 1);
  assert.equal(masqueCotier(13.5, 0), 1);
  assert.equal(masqueCotier(0, 17.5), 0);
});

test('déterministe : la même base donne exactement le même terrain', () => {
  assert.deepEqual(sculpte(300).h, sculpte(300).h);
});

test('un message masqué ne touche ni h, ni warm, ni volc (bible §6.3)', () => {
  const e = etatInitial();
  const avant = structuredClone(e);
  const r = appliquerMessage(e, message('colere', 0.9, true), 0);
  assert.equal(r.masque, true);
  assert.deepEqual(e.h, avant.h);
  assert.deepEqual(e.warm, avant.warm);
  assert.deepEqual(e.volc, avant.volc);
});

test('joie au centre fait émerger une île ; colère pose un volcan (volc monte) ; tristesse en mer reste sous l\'eau', () => {
  const joie = etatInitial();
  appliquerMessage(joie, message('joie', 0.4), 0);
  assert.ok(partDeTerre(joie) > 0);

  const colere = etatInitial();
  const { cx, cz } = appliquerMessage(colere, message('colere', 0.6), 0);
  const i = indice(Math.round((cx - coord(0)) / (coord(1) - coord(0))), Math.round((cz - coord(0)) / (coord(1) - coord(0))));
  assert.ok(colere.volc[i] > 0.5);

  const triste = etatInitial();
  appliquerMessage(triste, message('tristesse', 1), 0);
  assert.ok(triste.h.every((h) => h <= -0.08 + 1e-12));
});

test('tenue de 10 à 300 messages : part de terre proche de la simulation de la bible, anneau marin, bornes respectées', () => {
  const p10 = partDeTerre(sculpte(10));
  const e = sculpte(300);
  const p300 = partDeTerre(e);
  assert.ok(p10 > 0.04 && p10 < 0.14, `10 messages : ${p10}`);
  assert.ok(p300 > 0.38 && p300 < 0.52, `300 messages : ${p300}`);
  for (let iz = 0; iz < 48; iz++) {
    for (let ix = 0; ix < 48; ix++) {
      const i = indice(ix, iz);
      assert.ok(e.h[i] >= -1.5 && e.h[i] <= 3.6);
      assert.ok(e.warm[i] >= 0 && e.warm[i] <= 1 && e.volc[i] >= 0 && e.volc[i] <= 1);
      if (Math.hypot(coord(ix), coord(iz)) > 17.5) assert.ok(e.h[i] < 0, 'l\'anneau périphérique reste marin');
    }
  }
  assert.equal(e.h.length, NB_SOMMETS);
});

test('ordre de la chaîne : bloc puis position, jamais timestamp ; un message en file est ignoré', () => {
  const m = [
    { id: 'c', block_index: 2, position: 0, timestamp: 1 },
    { id: 'b', block_index: 1, position: 1, timestamp: 9 },
    { id: 'a', block_index: 1, position: 0, timestamp: 5 },
    { id: 'f', block_index: null, position: null, timestamp: 0 },
  ];
  assert.deepEqual(ordreDeChaine(m).map((x) => x.id), ['a', 'b', 'c']);
});
