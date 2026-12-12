// Tests de la campagne et de la vie de l'archipel (D-067) : noms des lieux (toponymes.js), champs, bêtes,
// habitants et vie marine (campagne.js), géométries et systèmes de cultures.js, faune.js et materiaux.js,
// sans navigateur ni carte graphique.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { etatInitial } from '../app/public/oeuvre/terrain.js';
import { genererBase } from '../app/public/oeuvre/bases-test.js';
import { sculpter, ordreDeChaine } from '../app/public/oeuvre/sculpture.js';
import { calculerDecors, echantillonner } from '../app/public/oeuvre/decors.js';
import { calculerVillage, distanceSegment } from '../app/public/oeuvre/village.js';
import {
  calculerCampagne, distanceChamp, pointDuChamp, pointSurTrajet, CULTURES, PLAFONDS_CAMPAGNE, SEUILS_CAMPAGNE,
} from '../app/public/oeuvre/campagne.js';
import { humeurDuSite, nommer, rangDuLieu } from '../app/public/oeuvre/toponymes.js';
import { materiauVivant } from '../app/public/oeuvre/materiaux.js';

const base300 = ordreDeChaine(genererBase(300));
const caches = new Map();
function monde(n) {
  if (caches.has(n)) return caches.get(n);
  const messages = base300.slice(0, n);
  const etat = etatInitial();
  sculpter(etat, messages);
  const village = calculerVillage(etat, messages, calculerDecors(etat, messages));
  const res = { etat, village, campagne: calculerCampagne(etat, village, messages) };
  caches.set(n, res);
  return res;
}

test('Campagne · sans Math.random()', () => {
  for (const f of ['campagne.js', 'cultures.js', 'faune.js', 'materiaux.js', 'toponymes.js', 'etiquettes.js']) {
    const code = readFileSync(fileURLToPath(new URL(`../app/public/oeuvre/${f}`, import.meta.url)), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /Math\.random/, f);
  }
});

test('Noms · humeur du site, noms uniques, rangs', () => {
  assert.equal(humeurDuSite({ warm: 0.5, volcan: 4 }), 'colere');
  assert.equal(humeurDuSite({ warm: 0.7 }), 'joie');
  assert.equal(humeurDuSite({ warm: 0.3 }), 'tristesse');
  assert.equal(humeurDuSite({ warm: 0.5, plage: 0.8 }), 'calme');
  assert.equal(humeurDuSite({ warm: 0.5 }), 'neutre');
  const pris = new Set();
  const noms = Array.from({ length: 12 }, (_, k) => nommer(0.37, 'joie', 'village', pris));
  assert.equal(new Set(noms).size, 12, 'deux lieux n’ont jamais le même nom');
  assert.match(nommer(0.1, 'calme', 'port'), /^Port-/);
  assert.equal(rangDuLieu(14, true), 'ville');
  assert.equal(rangDuLieu(13, true), 'village');
  assert.equal(rangDuLieu(20, false), 'village', 'un hameau ne devient jamais une ville');
  assert.equal(rangDuLieu(2, false), 'hameau');
});

test('Lieux · nommés, la ville est le port, noms stables quand la chaîne grandit', () => {
  const { village: v } = monde(300);
  assert.ok(v.lieux.length >= 2);
  assert.match(v.lieux[0].nom, /^Port-/);
  assert.equal(v.lieux[0].rang, 'ville');
  assert.equal(new Set(v.lieux.map((l) => l.nom)).size, v.lieux.length);
  // chaque maison compte dans un lieu et un seul
  assert.equal(v.lieux.reduce((t, l) => t + l.maisons, 0), v.maisons.length);
  assert.equal(v.lieux[0].maisons, v.maisons.filter((m) => m.hameau < 0).length);
  for (const l of v.lieux) assert.ok(['ville', 'village', 'hameau'].includes(l.rang) && l.maisons >= 1);
  // de 200 à 300 messages, la ville garde son nom
  const noms = new Set([200, 240, 270, 300].map((n) => monde(n).village.lieux[0].nom));
  assert.equal(noms.size, 1, [...noms].join(', '));
});

test('Campagne · déterministe ; rien sur l’océan vierge ; dauphins au 25e message, baleine au 40e', () => {
  assert.deepEqual(monde(300).campagne, calculerCampagne(monde(300).etat, monde(300).village, base300));
  const vide = calculerCampagne(etatInitial(), calculerVillage(etatInitial(), []), []);
  assert.equal(vide.champs.length + vide.animaux.length + vide.passants.length, 0);
  assert.equal(vide.baleine, null);
  assert.equal(monde(SEUILS_CAMPAGNE.dauphins - 1).campagne.dauphins.length, 0);
  assert.equal(monde(SEUILS_CAMPAGNE.baleine - 1).campagne.baleine, null);
  assert.ok(monde(300).campagne.baleine);
  for (const b of monde(300).campagne.dauphins) assert.ok(echantillonner(monde(300).etat, b.x, b.z).h < -0.5, 'dauphins en eau profonde');
});

test('Champs · sur la terre, sans se chevaucher ni prendre la place d’une maison, un pour deux maisons', () => {
  for (const n of [100, 200, 300]) {
    const { etat, village: v, campagne: c } = monde(n);
    assert.ok(c.champs.length <= Math.min(PLAFONDS_CAMPAGNE.champs, Math.floor(v.maisons.length / 2)), `${n} : ${c.champs.length} champs`);
    for (const f of c.champs) {
      assert.ok(CULTURES.includes(f.culture));
      for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [0, 0]]) {
        const [x, z] = pointDuChamp(f, a * f.long, b * f.large);
        const s = echantillonner(etat, x, z);
        assert.ok(s.h >= 0.2 && s.volc < 0.15, `champ dans l’eau ou sur le volcan (h ${s.h.toFixed(2)})`);
      }
      for (const m of v.maisons) assert.ok(distanceChamp(f, m.x, m.z) >= 0.33, 'champ sur une maison');
      for (const g of c.champs) {
        if (g === f) continue;
        assert.ok(distanceChamp(g, f.x, f.z) > 0.05, 'deux champs l’un sur l’autre');
      }
    }
  }
  const c300 = monde(300).campagne;
  assert.ok(c300.champs.length >= 10, `${c300.champs.length} champs à 300 messages`);
  const cultures = new Set(c300.champs.map((f) => f.culture));
  assert.ok(cultures.has('ble') && cultures.has('pre') && cultures.size >= 3, [...cultures].join(', '));
});

test('Bêtes · dans leur pré (ou en troupeau sur la terre), habitants sur les chemins', () => {
  const { etat, village: v, campagne: c } = monde(300);
  assert.ok(c.animaux.length >= 20);
  for (const b of c.animaux) {
    if (b.champ >= 0) assert.ok(distanceChamp(c.champs[b.champ], b.x, b.z) <= 1e-9 && c.champs[b.champ].culture === 'pre', 'bête hors de son pré');
    else assert.ok(echantillonner(etat, b.x, b.z).h > 0.4, 'mouton dans l’eau');
  }
  assert.ok(c.bergers.length >= 1 && c.bergers.length <= PLAFONDS_CAMPAGNE.troupeaux);
  assert.ok(c.passants.length >= 10 && c.passants.length <= PLAFONDS_CAMPAGNE.passants);
  const surUnChemin = (x, z) => v.chemins.some((s) => distanceSegment(x, z, ...s.a, ...s.b) < 1e-6);
  for (const p of c.passants) {
    assert.ok(p.points.every(([x, z]) => surUnChemin(x, z)), 'trajet hors des chemins');
    for (let s = 0; s < p.longueur * 2; s += 0.37) {
      const q = pointSurTrajet(p.points, p.longueur, s);
      assert.ok(surUnChemin(q.x, q.z), 'habitant hors du chemin');
    }
  }
  assert.equal(c.pecheurs.length, v.ports.length, 'un pêcheur par ponton');
  assert.equal(c.marche.etals.length, 4, 'marché sur la place de la ville');
  assert.ok(c.marche.fontaine);
});

test('Géométries · légères, avec leurs attributs de teinte et de corps', async () => {
  const faune = await import('../app/public/oeuvre/faune.js');
  const cultures = await import('../app/public/oeuvre/cultures.js');
  const { geometrieFleur } = await import('../app/public/oeuvre/ambiance.js');
  const tri = (g) => g.attributes.position.count / 3;
  for (const [nom, max] of [['Mouton', 130], ['Vache', 130], ['Cheval', 130], ['Habitant', 130], ['Pecheur', 140], ['Berger', 140], ['Dauphin', 90], ['Baleine', 160]]) {
    const g = faune[`geometrie${nom}`]();
    assert.ok(tri(g) <= max, `${nom} : ${tri(g)} triangles`);
    assert.ok(g.attributes.aTeinte && g.attributes.aPartie && g.attributes.color, nom);
  }
  assert.ok(faune.geometrieMouton().attributes.aPartie.array.some((p) => p === 1), 'tête du mouton marquée');
  for (const [nom, max] of [['Ble', 30], ['Lavande', 100], ['Tournesol', 24], ['Etal', 160], ['Fontaine', 120], ['Puits', 100]]) {
    assert.ok(tri(cultures[`geometrie${nom}`]()) <= max, `${nom} : ${tri(cultures[`geometrie${nom}`]())} triangles`);
  }
  for (const e of ['marguerite', 'tulipe', 'coquelicot', 'lavande', 'lupin', 'campanule']) {
    const g = geometrieFleur(e);
    assert.ok(tri(g) <= 60, `${e} : ${tri(g)} triangles`);
    assert.ok(g.attributes.aTeinte.array.some((t) => t === 1), `${e} : pétales teintés`);
  }
});

test('Matériau vivant · shader complété aux bons endroits (vColor est un vec4 dans Three.js)', () => {
  const vs = THREE.ShaderLib.standard.vertexShader;
  assert.ok(vs.includes('#include <begin_vertex>') && vs.includes('#include <color_vertex>'));
  const mat = materiauVivant({ uTemps: { value: 0 }, vent: 1, ondes: true, teinte: true, corps: { cou: [0.2, 0.1], hanche: 0.1, epaule: 0.2 } });
  const shader = { uniforms: {}, vertexShader: vs, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  mat.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /vColor = vec4\(1\.0\)/);
  assert.match(shader.vertexShader, /attribute vec3 aAnim/);
  assert.match(shader.fragmentShader, /vOnde/);
  assert.ok(!shader.vertexShader.includes('#include <color_vertex>'));
});

test('Systèmes · cultures et faune posées, animées de jour et de nuit', async () => {
  const { creerSystemeCultures } = await import('../app/public/oeuvre/cultures.js');
  const { creerSystemeFaune, etatBete, etatPassant } = await import('../app/public/oeuvre/faune.js');
  const { campagne: c } = monde(300);
  const cu = creerSystemeCultures();
  cu.poser(c, 3.4, () => 0.5);
  const sc = cu.stats();
  assert.equal(sc.champs, c.champs.length);
  assert.ok(sc.epis > 100 && sc.trianglesCultures < 80000, JSON.stringify(sc));
  const fa = creerSystemeFaune();
  fa.poser(c, 3.4, () => 0.5);
  fa.animer(12);
  const jour = fa.stats();
  assert.ok(jour.moutons + jour.vaches + jour.chevaux >= 20 && jour.baleines === 1);
  assert.equal(jour.lanternes, 0, 'pas de lanterne le jour');
  fa.reglerNuit(1);
  fa.animer(12.5);
  assert.ok(fa.stats().lanternes >= 1, 'quelques habitants sortent la nuit avec une lanterne');
  // la baleine souffle peu après être remontée (cycle de 40 s, décalé de 6 s) ; les dauphins font des gerbes
  fa.reglerNuit(0);
  fa.animer(40 - 6 + 4.6);
  assert.ok(fa.stats().ecume >= 10, `souffle de la baleine : ${fa.stats().ecume} particules`);
  fa.animer(40 - 6 + 30);
  assert.ok(fa.stats().ecume < 10, 'pas de souffle quand elle a sondé');
  // une bête reste près de sa place ; un habitant avance puis s'arrête
  const b = c.animaux[0];
  for (let t = 0; t < 60; t += 1.7) {
    const s = etatBete(b, t, 3.4);
    assert.ok(Math.hypot(s.x / 3.4 - b.x, s.z / 3.4 - b.z) <= b.errance + 1e-6);
  }
  const p = c.passants[0];
  const marches = Array.from({ length: 40 }, (_, k) => etatPassant(p, k * 0.5, 3.4).marche);
  assert.ok(marches.some((m) => m > 0.9) && marches.some((m) => m === 0), 'marche et haltes');
});
