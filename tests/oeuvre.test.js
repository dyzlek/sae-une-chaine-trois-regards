// Tests de O1 : socle déterministe de l'œuvre (app/public/oeuvre/), sans navigateur ni carte graphique.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mulberry32, graineMessage, smoothstep } from '../app/public/oeuvre/alea.js';
import { TAILLE, COTE, PAS, coord, indice, fbm, etatInitial, biome, partDeTerre } from '../app/public/oeuvre/terrain.js';
import { genererBase, baseDemandee, BASES } from '../app/public/oeuvre/bases-test.js';

const DOSSIER_OEUVRE = fileURLToPath(new URL('../app/public/oeuvre/', import.meta.url));

test('Mulberry32 : même graine, même suite ; nombres dans [0 ; 1[ ; valeurs de référence figées', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  const suite = Array.from({ length: 1000 }, () => a());
  assert.deepEqual(suite, Array.from({ length: 1000 }, () => b()));
  assert.ok(suite.every((v) => v >= 0 && v < 1));
  // Référence : l'implémentation des esquisses de la bible §7 (docs/esquisses/index.html), recopiée ici.
  function esquisse(s) {
    return function () {
      s |= 0; s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  for (const g of [0, 1, 0x20261127, 0xffffffff]) {
    const x = mulberry32(g);
    const y = esquisse(g);
    for (let i = 0; i < 20; i++) assert.equal(x(), y());
  }
});

test('graine d\'un message : parseInt des 8 premiers caractères hexadécimaux de l\'id (bible §6.1)', () => {
  assert.equal(graineMessage('0000002a' + 'f'.repeat(56)), 42);
  assert.equal(graineMessage('ffffffff' + '0'.repeat(56)), 0xffffffff);
  assert.throws(() => graineMessage('zzzz'));
});

test('aucun Math.random() dans le code de l\'œuvre (bible §6.1)', () => {
  for (const f of ['alea.js', 'terrain.js', 'bases-test.js', 'scene.js', 'index.js']) {
    const code = readFileSync(DOSSIER_OEUVRE + f, 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /Math\.random/, f);
  }
});

test('smoothstep : 0 avant a, 1 après b, 0,5 au milieu', () => {
  assert.equal(smoothstep(0, 16, -1), 0);
  assert.equal(smoothstep(0, 16, 20), 1);
  assert.equal(smoothstep(0, 16, 8), 0.5);
});

test('grille : 48 × 48 sommets sur [-18 ; +18], un sommet tous les 0,77 unité (bible §6.4)', () => {
  assert.equal(COTE, 48);
  assert.equal(coord(0), -TAILLE / 2);
  assert.ok(Math.abs(coord(COTE - 1) - TAILLE / 2) < 1e-12);
  assert.ok(Math.abs(PAS - 0.766) < 0.001);
  assert.equal(indice(3, 2), 2 * 48 + 3);
});

test('fBM : 3 octaves dans [−1 ; +1], déterministe', () => {
  for (let i = 0; i < 500; i++) {
    const x = (i * 0.37) % 7 - 3;
    const z = (i * 0.91) % 5 - 2;
    const v = fbm(x, z);
    assert.ok(v >= -1 && v <= 1);
    assert.equal(v, fbm(x, z));
  }
});

test('état initial : tout sous l\'eau, plateau vers −0,4 au centre, −0,9 au bord ; warm 0,5, volc 0 (bible §6.1)', () => {
  const e = etatInitial();
  assert.equal(e.h.length, 48 * 48);
  assert.ok(e.h.every((h) => h < 0), 'aucun sommet émergé avant le premier message');
  assert.equal(partDeTerre(e), 0);
  const centre = e.h[indice(23, 23)];
  const coin = e.h[indice(0, 0)];
  assert.ok(centre > -0.6 && centre < -0.2, `centre : ${centre}`);
  assert.ok(coin > -1.1 && coin < -0.7, `coin : ${coin}`);
  assert.ok(e.warm.every((w) => w === 0.5));
  assert.ok(e.volc.every((v) => v === 0));
  assert.ok(e.touches.every((t) => t === 0));
  assert.ok(e.river.every((r) => r === 0));
  assert.deepEqual(etatInitial().h, e.h, 'même état à chaque calcul');
});

test('biomes : ordre de priorité de la bible §6.2', () => {
  assert.equal(biome(-0.8, 0.5, 0), 'abysse');
  assert.equal(biome(-0.2, 0.5, 0), 'lagon');
  assert.equal(biome(-0.05, 0.5, 0, true), 'coursDeau');
  assert.equal(biome(1.0, 0.5, 0.85), 'magma');
  assert.equal(biome(0.1, 0.5, 0.5), 'sableNoir');
  assert.equal(biome(0.1, 0.5, 0), 'sableDore');
  assert.equal(biome(1.0, 0.6, 0), 'prairie');
  assert.equal(biome(1.0, 0.3, 0), 'mousse');
  assert.equal(biome(1.0, 0.6, 0.5), 'basalte');
  assert.equal(biome(2.5, 0.6, 0), 'falaise');
  assert.equal(biome(3.0, 0.6, 0), 'neige');
});

test('bases de test : vide, 10 et 300 messages, de la forme de /api/chaine, identiques à chaque appel', () => {
  assert.deepEqual({ ...BASES }, { vide: 0, 10: 10, 300: 300 });
  assert.deepEqual(genererBase(0), []);
  const b300 = genererBase(300);
  assert.equal(b300.length, 300);
  assert.deepEqual(genererBase(300), b300);
  const ids = new Set();
  let blocPrecedent = 0;
  for (const [i, m] of b300.entries()) {
    assert.equal(m.n, i);
    assert.match(m.id, /^[0-9a-f]{64}$/);
    ids.add(m.id);
    assert.ok(['noeud-a', 'noeud-b', 'noeud-c'].includes(m.node));
    assert.ok(m.block_index >= blocPrecedent && m.block_index <= blocPrecedent + 1, 'blocs dans l\'ordre, sans trou');
    blocPrecedent = m.block_index;
    assert.ok(['joie', 'calme', 'tristesse', 'colere'].includes(m.values.emotion));
    for (const k of ['energie', 'chaleur', 'densite']) assert.ok(m.values[k] >= 0 && m.values[k] <= 1, k);
    assert.equal(typeof m.values.masquer, 'boolean');
    assert.ok(['ia', 'local'].includes(m.values_source));
    assert.ok(['confirme', 'dans_un_bloc'].includes(m.state));
  }
  assert.equal(ids.size, 300, 'ids uniques');
  assert.deepEqual(b300.slice(-3).map((m) => m.values_source), ['local', 'local', 'local']);
  // Une chaîne équilibrée : les quatre émotions sont présentes, et quelques messages masqués.
  const parEmotion = Object.groupBy(b300, (m) => m.values.emotion);
  assert.equal(Object.keys(parEmotion).length, 4);
  const masques = b300.filter((m) => m.values.masquer).length;
  assert.ok(masques >= 3 && masques <= 20, `masqués : ${masques}`);
});

test('bases de test : la base 10 est le début de la base 300 (mêmes id et valeurs), avec un message masqué', () => {
  const b10 = genererBase(10);
  const b300 = genererBase(300);
  assert.deepEqual(b10.map((m) => [m.id, m.values]), b300.slice(0, 10).map((m) => [m.id, m.values]));
  assert.ok(b10.some((m) => m.values.masquer));
  assert.ok(b10.some((m) => m.values_source === 'local'));
});

test('?base= : seulement vide, 10 ou 300', () => {
  assert.equal(baseDemandee('?base=vide'), 'vide');
  assert.equal(baseDemandee('?base=10'), '10');
  assert.equal(baseDemandee('?base=300'), '300');
  assert.equal(baseDemandee('?base=42'), null);
  assert.equal(baseDemandee(''), null);
  assert.throws(() => genererBase(-1));
});
