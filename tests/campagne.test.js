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
  calculerCampagne, distanceChamp, pointDuChamp, CULTURES, PLAFONDS_CAMPAGNE, SEUILS_CAMPAGNE, RAYONS, seuil,
} from '../app/public/oeuvre/campagne.js';
import { monde as mondeComplet, chevauchements } from './outils-chevauchements.js';
import { humeurDuSite, nommer, rangDuLieu } from '../app/public/oeuvre/toponymes.js';
import { materiauVivant } from '../app/public/oeuvre/materiaux.js';

const base300 = ordreDeChaine(genererBase(300));
const caches = new Map();
function monde(n) {
  if (caches.has(n)) return caches.get(n);
  const messages = base300.slice(0, n);
  const etat = etatInitial();
  sculpter(etat, messages);
  const decors = calculerDecors(etat, messages);
  const village = calculerVillage(etat, messages, decors);
  const res = { etat, decors, village, campagne: calculerCampagne(etat, village, messages, decors) };
  caches.set(n, res);
  return res;
}

test('Campagne · sans Math.random()', () => {
  for (const f of ['campagne.js', 'cultures.js', 'faune.js', 'materiaux.js', 'rues.js', 'toponymes.js', 'etiquettes.js']) {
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
  assert.deepEqual(monde(300).campagne, calculerCampagne(monde(300).etat, monde(300).village, base300, monde(300).decors));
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

test('Bêtes · chacune sa case dans son pré (ou sa place dans le troupeau), habitants qui sortent par leur porte', () => {
  const { etat, village: v, campagne: c } = monde(300);
  assert.ok(c.animaux.length >= 20);
  for (const b of c.animaux) {
    const r = b.errance + RAYONS[b.espece];
    if (b.champ >= 0) {
      const f = c.champs[b.champ];
      assert.equal(f.culture, 'pre');
      for (let k = 0; k < 8; k++) {
        const x = b.x + Math.cos(k * 0.785) * r;
        const z = b.z + Math.sin(k * 0.785) * r;
        assert.ok(distanceChamp(f, x, z) <= 1e-9, 'une bête passe la clôture');
      }
    } else assert.ok(echantillonner(etat, b.x, b.z).h > 0.35, 'mouton dans l’eau');
  }
  assert.ok(c.bergers.length >= 1 && c.bergers.length <= PLAFONDS_CAMPAGNE.troupeaux);
  assert.ok(c.chiens.length >= 1 && c.chiens.length <= c.bergers.length, 'un chien de berger');
  assert.ok(c.passants.length >= 15 && c.passants.length <= PLAFONDS_CAMPAGNE.passants, `${c.passants.length} habitants`);
  const seuils = v.maisons.map(seuil);
  for (const p of c.passants) {
    assert.ok(seuils.some(([x, z]) => Math.hypot(x - p.points[0][0], z - p.points[0][1]) < 1e-9), 'un habitant part de son seuil');
    for (let i = 1; i < p.points.length; i++) assert.ok(Math.hypot(p.points[i][0] - p.points[i - 1][0], p.points[i][1] - p.points[i - 1][1]) <= 1.6 + 1e-9);
  }
  assert.equal(c.pecheurs.length, v.ports.length, 'un pêcheur par ponton');
  assert.equal(c.marche.etals.length, 4, 'marché sur la place de la ville');
  assert.ok(c.marche.fontaine && c.marche.badauds.length >= 4);
  assert.ok(!c.marche.puits, 'une seule chose au milieu de la place : la fontaine de la ville, pas en plus le puits');
  assert.ok(monde(60).campagne.marche.puits, 'le port a son puits tant qu’il n’est pas une ville');
});

test('Herbe et fleurs sauvages · jamais dans un champ cultivé (les prés gardent leur herbe)', async () => {
  const { calculerVegetation } = await import('../app/public/oeuvre/vegetation.js');
  const { filtreVegetation } = await import('../app/public/oeuvre/campagne.js');
  const { etat, village, campagne } = monde(300);
  const filtre = filtreVegetation(village, campagne);
  const v = calculerVegetation(etat);
  const cultives = campagne.champs.filter((c) => c.culture !== 'pre');
  const restes = [...v.herbes, ...v.fleurs].filter((h) => !filtre(h.x, h.z) && cultives.some((c) => distanceChamp(c, h.x, h.z) === 0));
  assert.equal(restes.length, 0, `${restes.length} touffes ou fleurs dans un champ`);
  assert.ok(campagne.champs.some((c) => c.culture === 'pre'));
});

test('Rien ne se chevauche (D-068) : arbres, phares, champs, chemins, bêtes, habitants, étals, de 30 à 300 messages', () => {
  for (const n of [30, 60, 120, 200, 300]) {
    const liste = chevauchements(mondeComplet(base300.slice(0, n)));
    assert.deepEqual(liste, [], `${n} messages : ${JSON.stringify(liste.slice(0, 5))}`);
  }
});

test('Géométries · légères, avec leurs attributs de teinte et de corps', async () => {
  const faune = await import('../app/public/oeuvre/faune.js');
  const cultures = await import('../app/public/oeuvre/cultures.js');
  const { geometrieFleur } = await import('../app/public/oeuvre/ambiance.js');
  const tri = (g) => g.attributes.position.count / 3;
  for (const [nom, max] of [['Mouton', 240], ['Vache', 330], ['Cheval', 330], ['Chien', 240], ['Habitant', 290], ['Assis', 240], ['Charretier', 290], ['Marchand', 260], ['Charrette', 260], ['Roue', 160], ['Papillon', 24], ['Oiseau', 80], ['Pecheur', 140], ['Berger', 140], ['Dauphin', 90], ['Baleine', 160]]) {
    const g = faune[`geometrie${nom}`]();
    assert.ok(tri(g) <= max, `${nom} : ${tri(g)} triangles`);
    assert.ok(g.attributes.aTeinte && g.attributes.aPartie && g.attributes.color, nom);
  }
  const geoOiseau = faune.geometrieOiseau();
  geoOiseau.computeBoundingBox();
  assert.ok(geoOiseau.boundingBox.min.y >= -0.005 && geoOiseau.boundingBox.min.y <= 0.005, `oiseau posé sur ses pattes : min.y=${geoOiseau.boundingBox.min.y}`);
  // tête, quatre pattes et queue marquées, chacune avec son articulation
  for (const g of [faune.geometrieMouton(), faune.geometrieVache(true), faune.geometrieCheval(), faune.geometrieChien()]) {
    const parties = new Set(g.attributes.aPartie.array);
    for (const p of [0, 1, 2, 3, 4, 5, 6]) assert.ok(parties.has(p), `partie ${p}`);
    for (const p of [12, 13, 14, 15]) assert.ok(parties.has(p), `bas de la patte ${p - 10} (genou, D-070)`);
    assert.ok(g.attributes.aPivot.array.some((v) => v > 0.1), 'articulations');
  }
  const jambes = new Set(faune.geometrieHabitant(true).attributes.aPartie.array);
  assert.ok(jambes.has(12) && jambes.has(13), 'tibias de l’habitant (genoux)');
  const pie = faune.geometrieVache(true).attributes.aTeinte.array;
  assert.ok(pie.some((t) => t === 0) && pie.some((t) => t === 1), 'vache pie : taches de la couleur de l’instance sur fond blanc');
  for (const [nom, max] of [['Ble', 30], ['Lavande', 100], ['Tournesol', 24], ['Etal', 160], ['Fontaine', 200], ['Puits', 100], ['Linge', 120]]) {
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
  const mat = materiauVivant({ uTemps: { value: 0 }, vent: 1, ondes: true, teinte: true, corps: { foulee: 0.5, genou: 0.545, plie: 0.9, buste: true } });
  const shader = { uniforms: {}, vertexShader: vs, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  mat.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /vColor = vec4\(1\.0\)/);
  assert.match(shader.vertexShader, /attribute vec4 aAnim/);
  assert.match(shader.vertexShader, /attribute vec2 aPivot/);
  assert.match(shader.fragmentShader, /vOnde/);
  assert.match(shader.vertexShader, /aPartie > 9\.5/, 'genoux (D-070)');
  assert.match(shader.vertexShader, /le buste tourne/, 'buste (D-070)');
  assert.ok(!shader.vertexShader.includes('#include <color_vertex>'));
  const matLinge = materiauVivant({ uTemps: { value: 0 }, linge: true, teinte: true });
  const shLinge = { uniforms: {}, vertexShader: vs, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  matLinge.onBeforeCompile(shLinge);
  assert.match(shLinge.vertexShader, /linge suspendu/, 'shader vent du linge');
});

test('Systèmes · cultures et faune posées, animées de jour et de nuit', async () => {
  const { creerSystemeCultures } = await import('../app/public/oeuvre/cultures.js');
  const { creerSystemeFaune, etatBete, etatPassant, etatChien, ALLURES, creerFoule } = await import('../app/public/oeuvre/faune.js');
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
  assert.ok(jour.moutons + jour.vaches + jour.vachesPie + jour.chevaux >= 20 && jour.baleines === 1 && jour.chiens >= 1, JSON.stringify(jour));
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
  // le pas suit la distance : une foulée (cycle complet des quatre pattes) par `foulee` u parcourus
  for (const b of c.animaux.slice(0, 12)) {
    for (let t = 0; t < 40; t += 0.05) {
      const s0 = etatBete(b, t, 1);
      const s1 = etatBete(b, t + 0.05, 1);
      if (s0.marche < 0.5 || s1.marche < 0.5 || s1.phase < s0.phase) continue;
      const d = Math.hypot(s1.x - s0.x, s1.z - s0.z);
      if (d < 1e-4) continue;
      assert.ok(Math.abs((s1.phase - s0.phase) / (2 * Math.PI) - d / ALLURES[b.espece].foulee) < 1e-6, 'les sabots glissent');
    }
  }
  // un habitant part de son seuil, marche, fait des haltes et revient ; il tient sa droite, sans à-coups
  const p = c.passants[0];
  const etats = Array.from({ length: 1200 }, (_, k) => etatPassant(p, k * 0.1, 1));
  assert.ok(etats.some((e) => e.marche > 0.9) && etats.some((e) => e.marche === 0), 'marche et haltes');
  for (let k = 1; k < etats.length; k++) {
    assert.ok(Math.hypot(etats[k].x - etats[k - 1].x, etats[k].z - etats[k - 1].z) < p.vitesse * 0.1 + 0.006, 'saut de position');
  }
  // fluide (D-069) : pour tous les habitants, ni à-coup de vitesse (démarrage et arrêt en douceur), ni
  // virage brusque (coudes arrondis, demi-tour en piétinant), ni pas qui saute
  const dt = 0.05;
  for (const q of c.passants) {
    let prec = etatPassant(q, 0, 1);
    let vPrec = null;
    for (let k = 1; k < 2400; k++) {
      const e = etatPassant(q, k * dt, 1);
      const v = Math.hypot(e.x - prec.x, e.z - prec.z) / dt;
      if (vPrec !== null) assert.ok(Math.abs(v - vPrec) < q.vitesse * 0.12 + 0.012, `à-coup de vitesse : ${vPrec.toFixed(3)} → ${v.toFixed(3)}`);
      const dc = Math.abs(((e.cap - prec.cap + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      assert.ok(dc < 0.3, `virage brusque : ${dc.toFixed(2)} rad en ${dt} s`);
      assert.ok(Math.abs(e.marche - prec.marche) < 0.2, 'pas qui saute');
      prec = e;
      vPrec = v;
    }
  }
  // la foule (D-070) : deux habitants ne se traversent jamais (épaules à 0,045 ; corps à ~0,03), et les
  // écarts pour s'éviter restent des pas, pas des glissades
  for (const n of [120, 300]) {
    const { campagne } = mondeComplet(ordreDeChaine(genererBase(n)));
    const foule = creerFoule(campagne.passants);
    let min = Infinity;
    let prec = null;
    for (let k = 0; k < 2400; k++) {
      const e = foule.pas(k * 0.05, 1);
      for (let i = 0; i < e.length; i++) {
        for (let j = i + 1; j < e.length; j++) if (k > 20) min = Math.min(min, Math.hypot(e[i].x - e[j].x, e[i].z - e[j].z));
        if (prec) assert.ok(Math.hypot(e[i].x - prec[i][0], e[i].z - prec[i][1]) / 0.05 < 0.2, 'un habitant glisse');
      }
      prec = e.map((s) => [s.x, s.z]);
    }
    assert.ok(min > 0.035, `${n} messages : deux habitants se traversent (${min.toFixed(3)})`);
  }
  // le chien trotte sur son arc, autour du troupeau, sans jamais passer dessus
  const ch = c.chiens[0];
  for (let t = 0; t < 60; t += 0.7) {
    const e = etatChien(ch, t, 1);
    assert.ok(Math.abs(Math.hypot(e.x - ch.x, e.z - ch.z) - ch.r) < 1e-9);
  }
});

test('Vie des villes et rues · marchands, voisins, rondes d’enfants, linge, charrettes par lieu, fontaine animée, rues dédupliquées', async () => {
  const { creerSystemeCultures } = await import('../app/public/oeuvre/cultures.js');
  const { creerSystemeFaune, etatCharrette } = await import('../app/public/oeuvre/faune.js');
  const { creerRues } = await import('../app/public/oeuvre/rues.js');
  const { village: v, campagne: c } = monde(300);
  // tous les calculs de vie des villes sont peuplés (plus aucun à zéro)
  assert.equal(c.vie.marchands.length, 4, 'un marchand derrière chaque étal');
  assert.ok(c.vie.groupes.length >= 4, `${c.vie.groupes.length} groupes de voisins`);
  assert.ok(c.vie.rondes.length >= 3, `${c.vie.rondes.length} rondes d’enfants`);
  assert.ok(c.vie.linges.length >= 6, `${c.vie.linges.length} cordes à linge`);
  assert.ok(c.vie.charrettes.length >= 4, `${c.vie.charrettes.length} charrettes`);
  const lieuxAvecCharrette = new Set(c.vie.charrettes.map((ch) => ch.lieu));
  assert.equal(lieuxAvecCharrette.size, v.lieux.length, 'au moins une charrette traverse chaque lieu habité');
  assert.ok(c.vie.papillons.length >= 10 && c.vie.oiseaux.length >= 2 && c.vie.lanternes.length >= 4);
  // rues dédupliquées : aucune arête superposée deux fois
  const segs = new Set();
  let doublons = 0;
  for (const r of c.rues) {
    for (let i = 1; i < r.length; i++) {
      const k1 = `${r[i - 1][0].toFixed(3)},${r[i - 1][1].toFixed(3)}-${r[i][0].toFixed(3)},${r[i][1].toFixed(3)}`;
      const k2 = `${r[i][0].toFixed(3)},${r[i][1].toFixed(3)}-${r[i - 1][0].toFixed(3)},${r[i - 1][1].toFixed(3)}`;
      const cle = k1 < k2 ? k1 : k2;
      if (segs.has(cle)) doublons++;
      segs.add(cle);
    }
  }
  assert.equal(doublons, 0, `${doublons} segments de rues superposés`);
  assert.ok(c.ruesMeta.some((m) => m.pave) && c.ruesMeta.some((m) => !m.pave), 'rues pavées en ville et chemins de terre ailleurs');
  // affichage complet : linge, fontaine animée, rues, marchands, bavards, enfants, charrettes, papillons, oiseaux
  const cu = creerSystemeCultures();
  cu.poser(c, 3.4, () => 0.5);
  cu.animer(3.2);
  assert.equal(cu.stats().linges, c.vie.linges.length);
  const ru = creerRues();
  ru.poser(c.rues, 3.4, () => 0.5, {
    meta: c.ruesMeta, jonctions: c.jonctions, places: v.places, lanternes: c.vie.lanternes, bancs: c.vie.bancs, ville: true,
  });
  ru.reglerNuit(1);
  assert.ok(ru.stats().trianglesRues > 1000 && ru.stats().lanternesRue === c.vie.lanternes.length);
  const fa = creerSystemeFaune();
  fa.poser(c, 3.4, () => 0.5);
  fa.animer(5.5);
  const st = fa.stats();
  assert.equal(st.marchands, 4);
  assert.ok(st.figurants + st.figurantsChapeau >= c.marche.badauds.length + c.vie.groupes.length * 2, 'badauds + voisins qui bavardent affichés');
  assert.ok(st.enfants >= 9, `enfants affichés : ${st.enfants}`);
  assert.equal(st.charrettes, c.vie.charrettes.length);
  assert.equal(st.roues, c.vie.charrettes.length * 2);
  assert.equal(st.charretiers, c.vie.charrettes.length);
  assert.equal(st.papillons, c.vie.papillons.length);
  assert.equal(st.oiseaux, c.vie.oiseaux.length);
  // mouvement fluide des charrettes (sans saut de position)
  for (const ch of c.vie.charrettes) {
    let prec = etatCharrette(ch, 0, 1);
    for (let k = 1; k < 600; k++) {
      const e = etatCharrette(ch, k * 0.1, 1);
      assert.ok(Math.hypot(e.x - prec.x, e.z - prec.z) < ch.vitesse * 0.1 + 0.01, 'saut de charrette');
      prec = e;
    }
  }
});

test('Rues et terrain · contournement des phares, chaussées planes sans face retournée, marches sur pentes et résolution 512 × 512', async () => {
  const { creerRues } = await import('../app/public/oeuvre/rues.js');
  const { creerSystemeCultures } = await import('../app/public/oeuvre/cultures.js');
  const { etatEnfant } = await import('../app/public/oeuvre/faune.js');
  const { resolutionTerrain, echelleMonde } = await import('../app/public/oeuvre/scene.js');
  const { distanceSegment } = await import('../app/public/oeuvre/village.js');
  // 1. Finesse adaptative jusqu'à 512 × 512 (D-072) et agrandissement physique de l'archipel (D-073)
  const paliers = [0, 10, 25, 80, 160, 250, 300].map((n) => resolutionTerrain(n));
  assert.equal(paliers[0], 128);
  assert.equal(paliers.at(-1), 512);
  for (let i = 1; i < paliers.length; i++) assert.ok(paliers[i] >= paliers[i - 1], `non monotone : ${paliers}`);

  const echelles = [0, 10, 50, 120, 220, 300].map((n) => echelleMonde(n));
  assert.equal(echelles[0], 3.4);
  assert.ok(echelles.at(-1) >= 5.5, `échelle à 300 messages : ${echelles.at(-1)}`);
  for (let i = 1; i < echelles.length; i++) assert.ok(echelles[i] >= echelles[i - 1], `échelle non monotone : ${echelles}`);

  // 2. Massifs forestiers denses + aucune rue ne grimpe ni ne traverse la butte d'un phare
  const { decors, village: v, campagne: c, libres } = mondeComplet(ordreDeChaine(genererBase(300)));
  assert.ok(libres.arbres.length >= 250, `massifs forestiers attendus (≥ 250 arbres affichés) : ${libres.arbres.length}`);
  let distMinPhare = Infinity;
  for (const r of c.rues) {
    for (let i = 1; i < r.length; i++) {
      for (const p of decors.phares) {
        distMinPhare = Math.min(distMinPhare, distanceSegment(p.x, p.z, r[i - 1][0], r[i - 1][1], r[i][0], r[i][1]));
      }
    }
  }
  assert.ok(distMinPhare >= 0.44, `rue trop proche d’un phare : ${distMinPhare.toFixed(3)} u`);

  // 3. Course des enfants : fluide, bornée et sans dérive même au bout de 20 minutes (D-073)
  for (const rd of c.vie.rondes) {
    const en = { cx: rd.x, cz: rd.z, r: rd.r, phase: rd.phase, idx: 0, total: rd.n ?? 3, ronde: 0 };
    let prec = etatEnfant(en, 0, 1);
    let vPrec = null;
    let aCouru = false;
    let aPause = false;
    for (let k = 1; k <= 6000; k++) {
      const e = etatEnfant(en, k * 0.2, 1);
      const v = Math.hypot(e.x - prec.x, e.z - prec.z) / 0.2;
      assert.ok(v <= 0.08, `enfant trop rapide : ${v.toFixed(3)} à t=${(k * 0.2).toFixed(1)}`);
      if (vPrec !== null) assert.ok(Math.abs(v - vPrec) < 0.03, `à-coup d’enfant : ${vPrec.toFixed(3)} → ${v.toFixed(3)}`);
      if (e.marche > 0.8) aCouru = true;
      if (e.marche === 0) aPause = true;
      prec = e;
      vPrec = v;
    }
    assert.ok(aCouru && aPause, 'les enfants alternent course calme et pauses ensemble');
  }

  // 4. Géométrie propre à grande échelle (E = 5,6 : zéro NaN, zéro triangle retourné) + hauteur exacte des rues + marches
  const E300 = echelleMonde(300);
  const ru = creerRues();
  ru.poser(c.rues, E300, () => 1.0, { meta: c.ruesMeta, jonctions: c.jonctions, places: v.places, ville: true });
  const pos = ru.mesh.geometry.attributes.position.array;
  const norm = ru.mesh.geometry.attributes.normal.array;
  for (let i = 0; i < pos.length; i++) assert.ok(Number.isFinite(pos[i]), 'sommet NaN');
  let bas = 0;
  for (let i = 0; i < norm.length; i += 9) if (norm[i + 1] < -0.1) bas++;
  assert.equal(bas, 0, `${bas} triangles de rues retournés vers le bas`);
  // hauteur(lx, lz) renvoie bien le dessus de la chaussée et de la place (zéro pied enfoncé dans le sol)
  for (const p of c.passants) {
    const [x, z] = p.points[0];
    const yRue = ru.hauteur(x, z);
    assert.ok(yRue !== null && yRue >= 1.028, `surface de rue manquante sous un passant : ${yRue}`);
  }
  assert.ok(ru.hauteur(v.places[0].x, v.places[0].z) >= 1.03, 'surface de place pavée au-dessus du terrain');
  assert.equal(libres.balises.length, decors.balises.length, 'toutes les balises sont conservées après dégagement');

  const cu = creerSystemeCultures();
  cu.poser(c, E300, () => 1.0);
  assert.ok(cu.stats().epis > 100 && cu.stats().champs === c.champs.length);

  const ruPlat = creerRues();
  const ruPente = creerRues();
  const segment = [[0, 0], [0.5, 0]];
  ruPlat.poser([segment], 3.4, () => 1.0, { meta: [{ pave: true, largeur: 0.12 }] });
  ruPente.poser([segment], 3.4, (x) => 1.0 + x * 1.4, { meta: [{ pave: true, largeur: 0.12 }] });
  assert.ok(ruPente.stats().trianglesRues > ruPlat.stats().trianglesRues, 'une rue pavée en pente engendre des marches de pierre');

  // 5. Charretiers agrippés aux brancards quelle que soit l'échelle E, pêcheurs au bout des pontons, et place vivante (D-076 / D-078)
  const { etatCharrette, etatFlaneur } = await import('../app/public/oeuvre/faune.js');
  assert.ok(c.vie.charrettes.length >= 1);
  for (const E of [3.4, E300]) {
    for (const ch of c.vie.charrettes) {
      const s = etatCharrette(ch, 18.5, E);
      const sep = Math.hypot(s.hx - s.x, s.hz - s.z);
      assert.ok(Math.abs(sep - 0.335) < 0.005, `écart charretier/charrette à E=${E} : ${sep.toFixed(4)} u`);
    }
  }
  assert.equal(c.pecheurs.length, v.ports.length);
  c.pecheurs.forEach((pe, i) => {
    const [bx, bz] = v.ports[i].ponton.b;
    assert.ok(Array.isArray(pe.bout) && Math.hypot(pe.bout[0] - bx, pe.bout[1] - bz) < 1e-6, 'pêcheur au bout exact du ponton');
    assert.ok(Array.isArray(pe.dir) && Math.abs(Math.hypot(pe.dir[0], pe.dir[1]) - 1) < 1e-6, 'direction unitaire du ponton');
  });
  // Flâneurs circulent sur la place autour de la fontaine sans y entrer, bancs occupés, guirlandes tendues
  assert.ok(c.marche.badauds.length >= 6, `flâneurs sur la place : ${c.marche.badauds.length}`);
  assert.ok(c.vie.assis.length >= 1, `habitants assis sur les bancs : ${c.vie.assis.length}`);
  assert.ok(c.vie.guirlandes.length >= 2, `guirlandes sur la place : ${c.vie.guirlandes.length}`);
  const fl = c.marche.badauds[0];
  let aMarche = false;
  let aPause = false;
  for (let k = 0; k < 200; k++) {
    const s = etatFlaneur(fl, k * 0.25, 1);
    const dFont = Math.hypot(s.lx - fl.centre[0], s.lz - fl.centre[1]);
    assert.ok(dFont >= 0.14, `flâneur dans la fontaine : d=${dFont.toFixed(3)}`);
    if (s.marche > 0.5) aMarche = true;
    if (s.marche < 0.2) aPause = true;
  }
  assert.ok(aMarche && aPause, 'les flâneurs marchent d’étal en étal puis s’arrêtent');
});
