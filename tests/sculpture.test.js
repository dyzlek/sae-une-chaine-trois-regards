// Tests de O2 : sculpture du terrain par les messages (bible §6.2), sans navigateur.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mulberry32 } from '../app/public/oeuvre/alea.js';
import { etatInitial, partDeTerre, COTE, NB_SOMMETS, coord, indice } from '../app/public/oeuvre/terrain.js';
import { genererBase } from '../app/public/oeuvre/bases-test.js';
import { pointImpact, masqueCotier, appliquerMessage, sculpter, ordreDeChaine } from '../app/public/oeuvre/sculpture.js';

const ID = 'a1b2c3d4'.padEnd(64, '0');
const message = (emotion, densite = 0.4, masquer = false) => ({ id: ID, values: { emotion, densite, masquer } });
const sculpte = (n) => {
  const e = etatInitial();
  sculpter(e, ordreDeChaine(genererBase(n)));
  return e;
};

/** Compte les îles distinctes (composantes connexes de sommets émergés h ≥ 0). */
function compterIles(etat) {
  const vu = new Uint8Array(NB_SOMMETS);
  const tailles = [];
  for (let z = 0; z < COTE; z++) {
    for (let x = 0; x < COTE; x++) {
      const i = indice(x, z);
      if (vu[i] || etat.h[i] < 0) continue;
      const pile = [[x, z]];
      vu[i] = 1;
      let t = 0;
      while (pile.length) {
        const [cx, cz] = pile.pop();
        t++;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx;
          const nz = cz + dz;
          if (nx < 0 || nx >= COTE || nz < 0 || nz >= COTE) continue;
          const ni = indice(nx, nz);
          if (!vu[ni] && etat.h[ni] >= 0) {
            vu[ni] = 1;
            pile.push([nx, nz]);
          }
        }
      }
      tailles.push(t);
    }
  }
  return tailles.sort((a, b) => b - a);
}

test('point d\'impact : spirale d\'angle d\'or ouverte pour l\'archipel, rayon dans [1,0 ; 14], exactement 2 tirages', () => {
  const r = (n) => {
    const { cx, cz } = pointImpact(n, mulberry32(7));
    return Math.hypot(cx, cz);
  };
  assert.ok(Math.abs(r(0) - 1.0) < 1e-9);
  assert.ok(r(1) > r(0));
  for (let n = 0; n < 80; n++) {
    let appels = 0;
    const rng = mulberry32(100 + n);
    const { cx, cz } = pointImpact(n, () => {
      appels++;
      return rng();
    });
    assert.equal(appels, 2, 'exactement 2 tirages consommés (bible §6.1)');
    assert.ok(Math.hypot(cx, cz) <= 14 + 1e-9);
    if (n >= 30) assert.ok(Math.hypot(cx, cz) >= 1.68 - 1e-9);
  }
});

test('masque côtier : 1 jusqu\'à 13,5 du centre, 0 au-delà de 17,5', () => {
  assert.equal(masqueCotier(0, 0), 1);
  assert.equal(masqueCotier(13.5, 0), 1);
  assert.equal(masqueCotier(0, 17.5), 0);
});

test('déterministe et sans Math.random() : la même base donne exactement le même terrain', () => {
  const code = readFileSync(fileURLToPath(new URL('../app/public/oeuvre/sculpture.js', import.meta.url)), 'utf8')
    .replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random/);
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

test('joie fait émerger un îlot ; colère pose un volcan (volc monte) ; tristesse en mer reste sous l\'eau', () => {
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

test('tenue de 10 à 300 messages (bible §6.2) : plusieurs îlots à 10, fusion progressive vers ~45 % à 300, anneau marin', () => {
  const e10 = sculpte(10);
  const e30 = sculpte(30);
  const e300 = sculpte(300);

  const p10 = partDeTerre(e10);
  const p30 = partDeTerre(e30);
  const p300 = partDeTerre(e300);
  assert.ok(p10 > 0.08 && p10 < 0.22, `10 messages : ${p10}`);
  assert.ok(p30 > 0.14 && p30 < 0.30, `30 messages : ${p30}`);
  assert.ok(p300 > 0.26 && p300 < 0.52, `300 messages : ${p300}`);
  assert.ok(p10 < p30 && p30 < p300, 'croissance monotone de 10 à 300 messages');
  assert.ok((p300 - p30) < (p10 * 1.2), 'évolution de plus en plus douce après les premières îles');

  const iles10 = compterIles(e10);
  const iles300 = compterIles(e300);
  assert.ok(iles10.length >= 3, `plusieurs îlots distincts à 10 messages (${iles10.length})`);
  assert.ok(iles300.length >= 6, `grand archipel multi-îles à 300 messages (${iles300.length})`);
  assert.ok(e300.foyerVolcan && e300.foyerVolcan.hFond < e300.foyerVolcan.hBord - 0.5, 'cratère inversé creusé au sommet');

  for (let iz = 0; iz < COTE; iz++) {
    for (let ix = 0; ix < COTE; ix++) {
      const i = indice(ix, iz);
      assert.ok(e300.h[i] >= -1.5 && e300.h[i] <= 3.6);
      assert.ok(e300.warm[i] >= 0 && e300.warm[i] <= 1 && e300.volc[i] >= 0 && e300.volc[i] <= 1);
      if (Math.hypot(coord(ix), coord(iz)) > 17.5) assert.ok(e300.h[i] < 0, 'l\'anneau périphérique reste marin');
    }
  }
  assert.equal(e300.h.length, NB_SOMMETS);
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
