// Tests des forêts vivantes, rivières, ruines, cerfs, champignons, lucioles (nature.js)
// et du paysage sonore procédural (son.js), sans navigateur ni carte graphique.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { etatInitial } from '../app/public/oeuvre/terrain.js';
import { genererBase } from '../app/public/oeuvre/bases-test.js';
import { sculpter, ordreDeChaine } from '../app/public/oeuvre/sculpture.js';
import { calculerDecors, NOEUDS_VISUEL } from '../app/public/oeuvre/decors.js';
import { calculerVillage } from '../app/public/oeuvre/village.js';
import { calculerCampagne, filtrerDecors, surUneRue, distanceChamp } from '../app/public/oeuvre/campagne.js';
import {
  calculerNature, creerSystemeNature, creuserLacs, creuserRivieres, dansLac, distanceRiviere,
  preparerNiveauxLacs, appliquerLacs, preparerNiveauxRivieres, appliquerRivieres, profilRiviere, rayonLac,
  construireGeometrieLacs,
  geometrieCerf, geometrieChampignon, geometrieRuine, geometrieLanterneRuine,
  geometrieRoseau, geometrieNenuphar, geometrieCanard, geometriePontonLac, geometrieRocherSource,
  etatCerf, PLAFONDS_NATURE,
} from '../app/public/oeuvre/nature.js';
import { echantillonner } from '../app/public/oeuvre/decors.js';
import { calculerMixageSonore, creerPaysageSonore } from '../app/public/oeuvre/son.js';

const base300 = ordreDeChaine(genererBase(300));

function mondePour(n) {
  const messages = base300.slice(0, n);
  const etat = etatInitial();
  sculpter(etat, messages);
  const decors = calculerDecors(etat, messages);
  const village = calculerVillage(etat, messages, decors);
  const campagne = calculerCampagne(etat, village, messages, decors);
  const libres = filtrerDecors(decors, village, campagne, etat);
  const nature = calculerNature(etat, village, campagne, { ...decors, arbres: libres.arbres, rochers: libres.rochers }, messages);
  return { etat, decors, village, campagne, libres, nature, messages };
}

test('Nature & Son · sans Math.random()', () => {
  for (const f of ['nature.js', 'son.js', 'bateaux.js', 'port.js', 'scene.js']) {
    const code = readFileSync(fileURLToPath(new URL(`../app/public/oeuvre/${f}`, import.meta.url)), 'utf8')
      .replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /Math\.random/, f);
  }
});

test('Nature · déterministe, rivières, ruines, cerfs, champignons et lucioles propres à 300 messages', () => {
  const a = mondePour(300);
  const b = mondePour(300);
  assert.deepEqual(a.nature, b.nature);
  const { nature, etat, village, campagne, decors, libres } = a;

  assert.ok(nature.lacs.length >= 1 && nature.lacs.length <= PLAFONDS_NATURE.lacs, `lacs : ${nature.lacs.length}`);
  assert.ok(nature.rivieres.length >= 1 && nature.rivieres.length <= PLAFONDS_NATURE.rivieres, `rivières : ${nature.rivieres.length}`);
  assert.ok(nature.ruines.length >= 1 && nature.ruines.length <= PLAFONDS_NATURE.ruines, `ruines : ${nature.ruines.length}`);
  assert.ok(nature.cerfs.length >= 4 && nature.cerfs.length <= PLAFONDS_NATURE.cerfs, `cerfs : ${nature.cerfs.length}`);
  assert.ok(nature.champignons.length >= 12 && nature.champignons.length <= PLAFONDS_NATURE.champignons, `champignons : ${nature.champignons.length}`);
  assert.ok(nature.lucioles.length >= 16 && nature.lucioles.length <= PLAFONDS_NATURE.lucioles, `lucioles : ${nature.lucioles.length}`);

  const foyer = etat.foyerVolcan;
  for (const lac of nature.lacs) {
    assert.ok(dansLac(lac.x, lac.z, nature.lacs), 'centre dans le lac');
    assert.ok(creuserLacs(lac.x, lac.z, nature.lacs).creux > 0.3, 'cuvette de lac creusée');
    assert.ok(village.maisons.every((m) => Math.hypot(m.x - lac.x, m.z - lac.z) > lac.r + 0.4), 'lac hors maisons');
    assert.ok(campagne.champs.every((c) => distanceChamp(c, lac.x, lac.z) > lac.r + 0.15), 'lac hors champs');
  }
  for (const r of nature.rivieres) {
    assert.ok(r.points.length >= 6);
    assert.equal(r.points.length, r.largeurs.length);
    for (const [rx, rz] of r.points) {
      if (foyer) assert.ok(Math.hypot(rx - foyer.x, rz - foyer.z) >= 2.6, 'rivière hors volcan');
      assert.ok(!surUneRue(campagne, rx, rz, 0.08), 'rivière hors rue');
      assert.ok(campagne.champs.every((c) => distanceChamp(c, rx, rz) >= 0.08), 'rivière hors champs cultivés');
    }
    const [p0x, p0z] = r.points[2];
    assert.ok(distanceRiviere(p0x, p0z, nature.rivieres, nature.lacs) < 1e-6);
    assert.ok(creuserRivieres(p0x, p0z, nature.rivieres) > 0.05);
  }

  for (const ru of nature.ruines) {
    assert.ok(ru.noeud in NOEUDS_VISUEL, `nœud de ruine valide : ${ru.noeud}`);
    assert.ok(village.maisons.every((m) => Math.hypot(m.x - ru.x, m.z - ru.z) >= 0.8), 'ruine loin des maisons');
    assert.ok(decors.phares.every((p) => Math.hypot(p.x - ru.x, p.z - ru.z) >= 1.2), 'ruine loin des phares');
    assert.ok(libres.arbres.every((ar) => Math.hypot(ar.x - ru.x, ar.z - ru.z) >= 0.44), 'ruine hors tronc');
  }

  // Cerfs : harde avec au moins un cerf boisé et une biche, mouvement fluide sans saut
  assert.ok(nature.cerfs.some((c) => c.bois) && nature.cerfs.some((c) => !c.bois), 'cerfs et biches présents');
  for (const c of nature.cerfs.slice(0, 4)) {
    let prec = etatCerf(c, 0, 1);
    for (let k = 1; k <= 600; k++) {
      const s = etatCerf(c, k * 0.25, 1);
      assert.ok(Math.hypot(s.x - prec.x, s.z - prec.z) < 0.06, 'saut de position du cerf');
      assert.ok(Math.hypot(s.lx - c.x, s.lz - c.z) <= c.errance + 1e-5, 'cerf reste dans sa clairière');
      prec = s;
    }
  }
});

test('Nature · géométries légères, genoux du cerf, socle profond de la ruine et système animé', () => {
  const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  const gCerf = geometrieCerf(true);
  const gBiche = geometrieCerf(false);
  const gChamp = geometrieChampignon();
  const gRuine = geometrieRuine();
  const gLant = geometrieLanterneRuine();

  assert.ok(tri(gCerf) <= 300, `Cerf : ${tri(gCerf)} triangles`);
  assert.ok(tri(gBiche) < tri(gCerf), 'biche plus légère que cerf boisé');
  assert.ok(tri(gChamp) <= 150, `Champignon : ${tri(gChamp)} triangles`);
  assert.ok(tri(gRuine) <= 160, `Ruine : ${tri(gRuine)} triangles`);
  assert.ok(tri(gLant) <= 20, `Lanterne ruine : ${tri(gLant)} triangles`);
  assert.ok(tri(geometrieRoseau()) <= 60, 'Roseau léger');
  assert.ok(tri(geometrieNenuphar()) <= 30, 'Nénuphar léger');
  assert.ok(tri(geometrieCanard()) <= 90, 'Canard léger');
  assert.ok(tri(geometriePontonLac()) <= 260, 'Ponton de lac léger');
  assert.ok(tri(geometrieRocherSource()) <= 160, 'Rocher de source léger');

  for (const g of [gCerf, gBiche]) {
    const parties = new Set(g.attributes.aPartie.array);
    for (const p of [0, 1, 2, 3, 4, 5, 6, 12, 13, 14, 15]) assert.ok(parties.has(p), `partie cerf ${p}`);
  }
  gRuine.computeBoundingBox();
  assert.ok(gRuine.boundingBox.min.y <= -0.4, `socle ruine ancré : ${gRuine.boundingBox.min.y}`);

  const { nature } = mondePour(300);
  const sys = creerSystemeNature();
  sys.poser(nature, 5.6, () => 0.8);
  sys.reglerNuit(0.85);
  sys.animer(14.2);
  const st = sys.stats();
  assert.equal(st.lacs, nature.lacs.length);
  assert.ok(st.canards >= 2, `canards sur les lacs : ${st.canards}`);
  assert.equal(st.rivieres, nature.rivieres.length);
  assert.equal(st.ruines, nature.ruines.length);
  assert.equal(st.cerfs, nature.cerfs.length);
  assert.equal(st.champignons, nature.champignons.length);
  assert.equal(st.lucioles, nature.lucioles.length);
});

test('Nature D-079 · lacs en vraie cuvette 360° (zéro eau flottante) et rivières encaissées sous les deux berges', () => {
  const { etat, nature, campagne } = mondePour(300);
  const echH = 3.0 * Math.pow(5.6 / 3.4, 0.55);
  const yAvant = (lx, lz) => {
    const s = echantillonner(etat, lx, lz);
    return s.h >= 0 ? Math.pow(s.h, 1.05) * echH : s.h * echH * 1.4;
  };
  preparerNiveauxLacs(nature.lacs, yAvant);
  preparerNiveauxRivieres(nature.rivieres, (lx, lz) => appliquerLacs(lx, lz, yAvant(lx, lz), nature.lacs).y, nature.lacs);
  const yFinal = (lx, lz) => {
    const l = appliquerLacs(lx, lz, yAvant(lx, lz), nature.lacs);
    return appliquerRivieres(lx, lz, l.y, nature.rivieres, l.bassin).y;
  };

  // Chaque lac possède une cuvette profonde (zéro langue de terre dans le bassin) et une berge fermée sur 360°
  for (const lac of nature.lacs) {
    assert.ok(lac.yEau - yFinal(lac.x, lac.z) >= 0.7, `profondeur centrale du lac : ${(lac.yEau - yFinal(lac.x, lac.z)).toFixed(2)}`);
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * Math.PI * 2;
      const rlInt = rayonLac(lac, a) * 0.88;
      assert.ok(yFinal(lac.x + Math.cos(a) * rlInt, lac.z + Math.sin(a) * rlInt) < lac.yEau - 0.05, 'zéro langue de terre dans le bassin du lac');
      const rl = rayonLac(lac, a) * 1.14;
      const rx = lac.x + Math.cos(a) * rl;
      const rz = lac.z + Math.sin(a) * rl;
      if (profilRiviere(rx, rz, nature.rivieres).creux > 0.05) continue;
      assert.ok(yFinal(rx, rz) > lac.yEau + 0.08, `berge lac >= yEau + 0.08 à l'angle ${a.toFixed(2)}`);
    }
    for (const b of campagne.bergers) {
      assert.ok(Math.hypot(b.cx - lac.x, b.cz - lac.z) > lac.r + 0.4, 'lac hors troupeau de berger');
    }
  }

  // Jonction lac → rivière sans couture : seuil plat à lac.yEau et fondu aFondu -> 0 au bord du lac dans l'exutoire
  const { geo: geoLacs } = construireGeometrieLacs(nature.lacs, 5.6, yFinal, nature.rivieres);
  const exutoire = nature.rivieres.find((r) => r.origine === 'lac');
  if (exutoire) {
    const lac = nature.lacs[exutoire.lacIndex];
    assert.equal(exutoire.yEau[0], lac.yEau, 'seuil de l’exutoire au niveau exact du lac');
    assert.equal(exutoire.yEau[1], lac.yEau, 'sortie de lac plate sans marche');
    const fondus = geoLacs.attributes.aFondu.array;
    assert.ok(Math.min(...fondus) < 0.05, 'arête extérieure du lac fondue à 0 dans l’exutoire');
  }

  // Chaque rivière descend de façon monotone jusqu'à la mer, encaissée dans son lit sous les deux berges
  for (const r of nature.rivieres) {
    assert.ok(r.niveauCalcule && r.yEau.length === r.points.length);
    for (let i = 1; i < r.points.length; i++) {
      assert.ok(r.yEau[i] <= r.yEau[i - 1] + 1e-6, 'ligne d’eau rivière strictement décroissante');
    }
    if (!r.versLac) {
      const yFin = r.yEau[r.yEau.length - 1];
      assert.ok(yFin <= 0 && yFin >= -0.06, `estuaire fondu au niveau marin : ${yFin}`);
    }
    for (let i = 1; i < r.points.length - 1; i++) {
      const prog = i / (r.points.length - 1);
      if (prog < 0.16 || r.yEau[i] < 0.24) continue;
      const [px, pz] = r.points[i];
      if (dansLac(px, pz, nature.lacs, 0.28)) continue;
      const [ax, az] = r.points[i - 1];
      const [bx, bz] = r.points[i + 1];
      const tl = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / tl;
      const nz = (bx - ax) / tl;
      const w = r.largeurs[i];
      const yEau = r.yEau[i];
      assert.ok(yEau - yFinal(px, pz) >= 0.2, 'lit de rivière creusé sous l’eau');
      assert.ok(yFinal(px - nx * w * 1.65, pz - nz * w * 1.65) > yEau + 0.08, 'berge gauche rivière au-dessus de l’eau');
      assert.ok(yFinal(px + nx * w * 1.65, pz + nz * w * 1.65) > yEau + 0.08, 'berge droite rivière au-dessus de l’eau');
    }
  }
});

test('Paysage sonore procédural · muet par défaut, dosage spatial cohérent jour/nuit', () => {
  const son = creerPaysageSonore();
  assert.equal(son.estActif(), false, 'muet par défaut au démarrage');
  son.detruire();

  const calmeMer = calculerMixageSonore({ altitude: 10, amplitude: 0.1, nuit: 0, nbMessages: 200 });
  const forteHoule = calculerMixageSonore({ altitude: 10, amplitude: 0.5, nuit: 0, nbMessages: 200 });
  const hautCiel = calculerMixageSonore({ altitude: 120, amplitude: 0.1, nuit: 0, nbMessages: 200 });
  assert.ok(forteHoule.mer > calmeMer.mer, 'la houle renforce le ressac');
  assert.ok(calmeMer.mer > hautCiel.mer, 'le ressac s’adoucit en altitude');

  const presRiv = calculerMixageSonore({ altitude: 10, distRiviere: 3, nbMessages: 200 });
  const loinRiv = calculerMixageSonore({ altitude: 10, distRiviere: 40, nbMessages: 200 });
  assert.ok(presRiv.riviere > 0.15 && loinRiv.riviere === 0, 'murmure de rivière localisé');

  const presVolc = calculerMixageSonore({ altitude: 14, distVolcan: 8, nbMessages: 200 });
  const loinVolc = calculerMixageSonore({ altitude: 14, distVolcan: 60, nbMessages: 200 });
  assert.ok(presVolc.volcan > 0.18 && loinVolc.volcan === 0, 'grondement volcanique localisé');

  const jour = calculerMixageSonore({ altitude: 14, nuit: 0.05, distPort: 10, densiteForet: 0.8, nbMessages: 200 });
  const nuit = calculerMixageSonore({ altitude: 14, nuit: 0.9, distPort: 10, densiteForet: 0.8, nbMessages: 200 });
  assert.ok(jour.mouette > 0.4 && jour.grillon === 0, 'mouettes le jour, pas de grillons');
  assert.ok(nuit.grillon > 0.08 && nuit.mouette === 0, 'grillons la nuit, pas de mouettes');
});
