// Tests de O3 · bateaux (app/public/oeuvre/bateaux.js) : choix du modèle, LOD avec hystérésis,
// géométries des 4 modèles × 3 niveaux, sans navigateur ni carte graphique.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import {
  ECHELLE_BATEAU, SEUILS_BATEAUX, choisirModeleBateau, niveauLODBateau,
  construireBateau, construireGeometriesBateaux, mesurer,
} from '../app/public/oeuvre/bateaux.js';
import { etatInitial } from '../app/public/oeuvre/terrain.js';
import { genererBase } from '../app/public/oeuvre/bases-test.js';
import { sculpter, ordreDeChaine } from '../app/public/oeuvre/sculpture.js';
import { calculerDecors } from '../app/public/oeuvre/decors.js';
import { mulberry32 } from '../app/public/oeuvre/alea.js';

const triangles = (g) => g.attributes.position.count / 3;

test('Bateaux · sans Math.random()', () => {
  const code = readFileSync(fileURLToPath(new URL('../app/public/oeuvre/bateaux.js', import.meta.url)), 'utf8')
    .replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random/);
});

test('Bateaux · le nœud donne le modèle, ~25 % de baliseurs, choix déterministe', () => {
  const msgs = genererBase(300);
  const e = etatInitial();
  sculpter(e, ordreDeChaine(msgs));
  const { voiliers } = calculerDecors(e, msgs);
  assert.ok(voiliers.length > 0);
  const modeles = voiliers.map((v, i) => choisirModeleBateau(v, i));
  assert.deepEqual(modeles, voiliers.map((v, i) => choisirModeleBateau(v, i)));
  voiliers.forEach((v, i) => {
    const m = modeles[i];
    if (m !== 3) assert.equal(m, { 'noeud-a': 0, 'noeud-b': 1, 'noeud-c': 2 }[v.noeud]);
  });
  // phases tirées comme dans decors.js (Mulberry32 × 2π)
  const tirer = mulberry32(0x5ea);
  let baliseurs = 0;
  for (let i = 0; i < 400; i++) if (choisirModeleBateau({ noeud: 'noeud-a', phase: tirer() * Math.PI * 2 }, i) === 3) baliseurs++;
  assert.ok(baliseurs > 60 && baliseurs < 140, `baliseurs : ${baliseurs} / 400`);
});

test('Bateaux · LOD par distance avec hystérésis (pas de clignotement aux seuils)', () => {
  const s = SEUILS_BATEAUX;
  assert.ok(s.versLOD0 < s.versLOD1 && s.versLOD1depuis2 < s.versLOD2 && s.versLOD1 < s.versLOD1depuis2);
  assert.equal(niveauLODBateau(10, 2), 0);
  assert.equal(niveauLODBateau(60, 2), 1);
  assert.equal(niveauLODBateau(200, 0), 2);
  // dans la bande d'hystérésis, le niveau en cours est gardé
  const entre01 = (s.versLOD0 + s.versLOD1) / 2;
  assert.equal(niveauLODBateau(entre01, 0), 0);
  assert.equal(niveauLODBateau(entre01, 1), 1);
  const entre12 = (s.versLOD1depuis2 + s.versLOD2) / 2;
  assert.equal(niveauLODBateau(entre12, 1), 1);
  assert.equal(niveauLODBateau(entre12, 2), 2);
});

test('Bateaux · 4 modèles × 3 niveaux : triangles décroissants, attributs fusionnables', () => {
  for (let m = 0; m < 4; m++) {
    const [g0, g1, g2] = [0, 1, 2].map((n) => construireBateau(m, n));
    assert.ok(triangles(g0) > triangles(g1) * 4, `modèle ${m} : LOD0 ${triangles(g0)} / LOD1 ${triangles(g1)}`);
    assert.ok(triangles(g1) > triangles(g2), `modèle ${m} : LOD1 ${triangles(g1)} / LOD2 ${triangles(g2)}`);
    assert.ok(triangles(g0) < 5000, `modèle ${m} : LOD0 ${triangles(g0)} triangles`);
    assert.ok(triangles(g2) < 250, `modèle ${m} : LOD2 ${triangles(g2)} triangles`);
    for (const g of [g0, g1, g2]) {
      assert.deepEqual(Object.keys(g.attributes).sort(), ['color', 'normal', 'position']);
    }
  }
});

test('Bateaux · même silhouette à tous les niveaux (boîtes englobantes proches) et à l’échelle du monde', () => {
  const { modeles, pavillon } = construireGeometriesBateaux();
  assert.ok(pavillon.attributes.position.count > 0);
  for (const [m, def] of modeles.entries()) {
    const boites = [def.lod0, def.lod1, def.lod2].map((g) => {
      g.computeBoundingBox();
      return g.boundingBox;
    });
    const t0 = boites[0].getSize(new THREE.Vector3());
    for (const b of boites.slice(1)) {
      const t = b.getSize(new THREE.Vector3());
      assert.ok(Math.abs(t.y - t0.y) < 0.35 && Math.abs(t.z - t0.z) < 0.6, `modèle ${m} : silhouette trop différente`);
    }
    // proue vers +z, longueur de coque à l'échelle, quille sous l'eau, rien de démesuré
    assert.ok(t0.z > t0.x, `modèle ${m} : pas orienté selon z`);
    assert.ok(boites[0].min.y < 0 && boites[0].max.y < 3 * ECHELLE_BATEAU + 0.4);
  }
});

test('Bateaux · la coque mesurée : proue pointue, pont sous le plat-bord', () => {
  const c = mesurer({ L: 2.6, W: 0.9, H: 0.42, tableau: 0.65 });
  assert.equal(c.w(1.3), 0);
  assert.ok(c.w(0) > c.w(-1.3) && c.w(-1.3) > 0);
  for (const x of [-1.2, 0, 1.2]) assert.ok(c.pont(x) < c.bord(x) && c.demi(x) <= c.w(x));
});
