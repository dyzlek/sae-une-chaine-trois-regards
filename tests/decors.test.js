// Tests de O3 : placement déterministe des éléments 3D instanciés (bible §3.2, §6.1, §6.3, §6.4), sans navigateur.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { etatInitial } from '../app/public/oeuvre/terrain.js';
import { genererBase } from '../app/public/oeuvre/bases-test.js';
import { sculpter, ordreDeChaine } from '../app/public/oeuvre/sculpture.js';
import { PLAFONDS, NOEUDS_VISUEL, MODELES_ROCHERS, calculerDecors } from '../app/public/oeuvre/decors.js';

function decorsPour(n) {
  const msgs = genererBase(n);
  const e = etatInitial();
  sculpter(e, ordreDeChaine(msgs));
  return calculerDecors(e, msgs);
}

test('O3 · déterministe et sans Math.random()', () => {
  const code = readFileSync(fileURLToPath(new URL('../app/public/oeuvre/decors.js', import.meta.url)), 'utf8')
    .replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random/);
  assert.deepEqual(decorsPour(300), decorsPour(300));
});

test('O3 · double encodage des trois nœuds (bible §3.2)', () => {
  assert.deepEqual(NOEUDS_VISUEL['noeud-a'], { couleur: '#38BDF8', forme: 'pyramide' });
  assert.deepEqual(NOEUDS_VISUEL['noeud-b'], { couleur: '#FBBF24', forme: 'cube' });
  assert.deepEqual(NOEUDS_VISUEL['noeud-c'], { couleur: '#A78BFA', forme: 'losange' });
});

test('O3 · océan vierge à 0 message : aucun élément posé', () => {
  const d = decorsPour(0);
  assert.equal(d.balises.length, 0);
  assert.equal(d.arbres.length, 0);
  assert.equal(d.phares.length, 0);
  assert.equal(d.voiliers.length, 0);
  assert.equal(d.rochers.length, 0);
});

test('O3 · plafonds stricts de la bible §6.4 à 10 et 300 messages', () => {
  const d10 = decorsPour(10);
  assert.equal(d10.balises.length, 10);
  assert.ok(d10.arbres.length >= 1 && d10.arbres.length <= PLAFONDS.arbres);
  assert.ok(d10.phares.length >= 1 && d10.phares.length <= PLAFONDS.phares);
  assert.ok(d10.voiliers.length >= 1 && d10.voiliers.length <= PLAFONDS.voiliers);

  const d300 = decorsPour(300);
  assert.equal(d300.balises.length, PLAFONDS.balises, '60 balises les plus récentes (bible §6.3)');
  assert.ok(d300.arbres.length > 30 && d300.arbres.length <= PLAFONDS.arbres);
  assert.ok(d300.phares.length >= 5 && d300.phares.length <= PLAFONDS.phares);
  assert.ok(d300.voiliers.length >= 5 && d300.voiliers.length <= PLAFONDS.voiliers);
  const cotiers = d300.rochers.filter((r) => !r.volcan);
  const volcan = d300.rochers.filter((r) => r.volcan);
  assert.ok(cotiers.length <= PLAFONDS.rochers);
  assert.ok(volcan.length >= 10 && volcan.length <= PLAFONDS.rochersVolcan, 'rochers sur le volcan et dans son cratère');
  assert.ok(volcan.some((r) => r.cratere) && volcan.some((r) => !r.cratere));
  for (const r of d300.rochers) assert.ok(r.modele >= 0 && r.modele < MODELES_ROCHERS.length);
});
