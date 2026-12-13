// Tests du village (app/public/oeuvre/village.js, maisons.js, port.js) : seuils, emplacements, stabilité
// quand la chaîne grandit, géométries des modèles, sans navigateur ni carte graphique.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { etatInitial } from '../app/public/oeuvre/terrain.js';
import { genererBase } from '../app/public/oeuvre/bases-test.js';
import { sculpter, ordreDeChaine } from '../app/public/oeuvre/sculpture.js';
import { calculerDecors, echantillonner, NOEUDS_VISUEL } from '../app/public/oeuvre/decors.js';
import {
  calculerVillage, obstaclesPort, distanceSegment, PLAFONDS_VILLAGE, SEUILS_VILLAGE,
} from '../app/public/oeuvre/village.js';
import { construireMaison, couleursMaison, MODELES, NB_MODELES_MAISONS } from '../app/public/oeuvre/maisons.js';
import { trajetVoilier, positionSurTrajet } from '../app/public/oeuvre/navigation.js';

const base300 = ordreDeChaine(genererBase(300));

function villagePour(n, messages = base300.slice(0, n)) {
  const etat = etatInitial();
  sculpter(etat, messages);
  const decors = calculerDecors(etat, messages);
  return { etat, decors, village: calculerVillage(etat, messages, decors) };
}

test('Village · sans Math.random()', () => {
  for (const f of ['village.js', 'maisons.js', 'port.js', 'ponts.js', 'rues.js', 'vent.js']) {
    const code = readFileSync(fileURLToPath(new URL(`../app/public/oeuvre/${f}`, import.meta.url)), 'utf8')
      .replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /Math\.random/, f);
  }
});

test('Village · déterministe, rien avant le 12e message', () => {
  assert.deepEqual(villagePour(300).village, villagePour(300).village);
  const v = villagePour(SEUILS_VILLAGE.port - 1).village;
  assert.equal(v.ports.length, 0);
  assert.equal(v.maisons.length, 0);
  assert.equal(calculerVillage(etatInitial(), []).maisons.length, 0);
});

test('Village · une maison tous les 8 messages (36 au plus), moulin au 60e, chapelle au 90e, digue au 40e', () => {
  let avant = 0;
  for (const n of [20, 39, 40, 59, 60, 89, 90, 150, 300]) {
    const { village: v } = villagePour(n);
    const attendu = Math.min(PLAFONDS_VILLAGE.maisons, 1 + Math.floor((n - SEUILS_VILLAGE.port) / SEUILS_VILLAGE.parMaison));
    assert.ok(v.maisons.length <= attendu, `${n} messages : ${v.maisons.length} maisons`);
    assert.ok(v.maisons.length >= Math.min(avant, attendu), `${n} messages : le village ne rétrécit pas`);
    avant = v.maisons.length;
    if (!v.ports.length) continue;
    assert.equal(Boolean(v.ports[0].digue), n >= SEUILS_VILLAGE.digue, `${n} messages : digue`);
    if (n < SEUILS_VILLAGE.moulin) assert.equal(v.moulin, null);
    if (n < SEUILS_VILLAGE.mairie) assert.equal(v.mairie, null);
    if (n < SEUILS_VILLAGE.chapelle) assert.equal(v.chapelle, null);
  }
  const v300 = villagePour(300).village;
  assert.ok(v300.maisons.length >= 28, `${v300.maisons.length} maisons à 300 messages`);
  assert.ok(v300.chapelle && v300.moulin && v300.mairie, 'chapelle, mairie et moulin à 300 messages');
  assert.ok(v300.maisons.some((m) => m.hameau >= 0), 'au moins un hameau à 300 messages');
  const modelesPresents = new Set(v300.maisons.map((m) => m.modele));
  assert.ok(modelesPresents.size >= 5, `diversité des maisons : ${[...modelesPresents].join(', ')}`);
});

test('Village · maisons sur terre douce, sans se toucher ni toucher phares, chapelle et moulin', () => {
  for (const n of [100, 300]) {
    const { etat, decors, village: v } = villagePour(n);
    const batis = [...v.maisons, ...(v.chapelle ? [v.chapelle] : []), ...(v.mairie ? [v.mairie] : []), ...(v.moulin ? [v.moulin] : [])];
    for (const m of v.maisons) {
      const s = echantillonner(etat, m.x, m.z);
      assert.ok(s.h >= 0.2 && s.h <= 1.45 && s.volc < 0.2, `maison en (${m.x}, ${m.z}) : h ${s.h}`);
      // porte et seuil jamais au-dessus de l'eau ou d'un à-pic
      const hs = echantillonner(etat, m.x + Math.sin(m.rot) * 0.24, m.z + Math.cos(m.rot) * 0.24).h;
      assert.ok(hs >= 0.14 && Math.abs(hs - s.h) <= 0.2, `porte dans le vide : hMaison ${s.h.toFixed(2)}, hSeuil ${hs.toFixed(2)}`);
      assert.ok(decors.phares.every((p) => Math.hypot(p.x - m.x, p.z - m.z) >= 0.7), 'maison sur un phare');
      assert.ok(MODELES[m.modele] && m.modele < NB_MODELES_MAISONS);
      assert.ok(m.noeud in NOEUDS_VISUEL);
    }
    for (let i = 0; i < batis.length; i++) {
      for (let j = i + 1; j < batis.length; j++) {
        const d = Math.hypot(batis[i].x - batis[j].x, batis[i].z - batis[j].z);
        assert.ok(d >= 0.38, `bâtiments ${i} et ${j} à ${d.toFixed(2)} u`);
      }
    }
  }
});

test('Village · volets de la couleur du nœud du message qui a bâti la maison', () => {
  const v = villagePour(300).village;
  const ordonnes = base300;
  v.maisons.forEach((m, k) => {
    const message = ordonnes[SEUILS_VILLAGE.port - 1 + k * SEUILS_VILLAGE.parMaison];
    assert.equal(m.noeud, message.node);
  });
  const a = couleursMaison({ noeud: 'noeud-a', style: 0, teinte: 0.3 }).volet;
  const b = couleursMaison({ noeud: 'noeud-b', style: 0, teinte: 0.3 }).volet;
  assert.notEqual(a, b);
  const bleu = new THREE.Color(a);
  assert.ok(bleu.b > bleu.r, 'volets de noeud-a bleutés (cyan rabattu)');
});

test('Village · port au rivage, digue et barques dans l’eau', () => {
  const { etat, village: v } = villagePour(300);
  const p = v.ports[0];
  const h = echantillonner(etat, p.x, p.z).h;
  assert.ok(h >= 0.02 && h <= 0.22, `rivage du port : h ${h}`);
  assert.ok(echantillonner(etat, ...p.digue.b).h < -0.25, 'bout de la digue dans l’eau');
  for (const b of v.barques) assert.ok(echantillonner(etat, b.x, b.z).h < -0.12, `barque échouée en (${b.x}, ${b.z})`);
  // le ponton part du bord de l'eau et finit en eau assez profonde pour les barques
  for (const q of v.ports) {
    assert.ok(echantillonner(etat, ...q.ponton.a).h < 0.2, 'pied du ponton au bord de l’eau');
    assert.ok(echantillonner(etat, ...q.ponton.b).h < -0.15, 'bout du ponton dans l’eau');
  }
  assert.ok(v.barques.length >= 2 && v.barques.length <= PLAFONDS_VILLAGE.barques + PLAFONDS_VILLAGE.hameaux);
});

test('Village · stable quand la chaîne grandit : le port ne saute pas, les maisons restent', () => {
  let avant = villagePour(200).village;
  for (let n = 201; n <= 224; n++) {
    const v = villagePour(n).village;
    const p0 = avant.ports[0];
    const p1 = v.ports[0];
    assert.ok(Math.hypot(p0.x - p1.x, p0.z - p1.z) <= 1.6, `${n} messages : le port a sauté`);
    const cles = new Set(v.maisons.map((m) => `${m.x.toFixed(2)},${m.z.toFixed(2)}`));
    const perdues = avant.maisons.filter((m) => !cles.has(`${m.x.toFixed(2)},${m.z.toFixed(2)}`));
    assert.ok(perdues.length <= 4, `${n} messages : ${perdues.length} maisons ont bougé`);
    avant = v;
  }
});

test('Village · les voiliers contournent la digue et le ponton', () => {
  const { etat, decors, village: v } = villagePour(300);
  const obstacles = obstaclesPort(v);
  assert.ok(obstacles.length >= 2);
  decors.voiliers.forEach((_, i) => {
    const t = trajetVoilier(etat, decors.voiliers, i, obstacles);
    if (t.forme !== 'boucle') return;
    for (let k = 0; k < 200; k++) {
      const q = positionSurTrajet(t, k * 0.5);
      for (const o of obstacles) assert.ok(distanceSegment(q.x, q.z, ...o.a, ...o.b) >= o.r - 0.07, `voilier ${i} sur le port`);
    }
  });
});

test('Village · 10 modèles × 3 niveaux : parts de couleur, ancrage profond, moins de triangles au loin, sorties de fumée', () => {
  assert.equal(MODELES.length, 10);
  for (let m = 0; m < MODELES.length; m++) {
    const t = [0, 1, 2].map((n) => {
      const { geo, sorties } = construireMaison(m, n);
      assert.ok(geo.attributes.aPart && geo.attributes.color, `${MODELES[m]} LOD${n}`);
      if (n === 0) {
        geo.computeBoundingBox();
        assert.ok(geo.boundingBox.min.y <= -0.35, `${MODELES[m]} soubassement ancré : ${geo.boundingBox.min.y}`);
      }
      if (m < NB_MODELES_MAISONS && n === 0) assert.ok(sorties.length >= 1, `${MODELES[m]} : cheminée`);
      return geo.attributes.position.count / 3;
    });
    assert.ok(t[0] > t[1] && t[1] > t[2], `${MODELES[m]} : ${t.join(' > ')}`);
    assert.ok(t[0] <= 900, `${MODELES[m]} LOD0 : ${t[0]} triangles`);
    assert.ok(t[2] <= 120, `${MODELES[m]} LOD2 : ${t[2]} triangles`);
  }
});

test('Village · une partie seulement des cheminées fument (entre 15 et 60 %)', () => {
  const { village: v } = villagePour(300);
  const part = v.maisons.filter((m) => m.fume).length / v.maisons.length;
  assert.ok(part >= 0.15 && part <= 0.6, `part des cheminées qui fument : ${part}`);
});

test('Village · ponts : aucun avant le 50e message, puis entre deux îles, au-dessus de l’eau, stables', () => {
  assert.equal(villagePour(SEUILS_VILLAGE.pont - 1).village.ponts.length, 0);
  const { etat, village: v } = villagePour(300);
  assert.ok(v.ponts.length >= 2 && v.ponts.length <= PLAFONDS_VILLAGE.ponts, `${v.ponts.length} ponts`);
  for (const p of v.ponts) {
    assert.ok(['pierre', 'bois'].includes(p.type));
    assert.ok(echantillonner(etat, ...p.a).h > 0.05 && echantillonner(etat, ...p.b).h > 0.05, 'têtes du pont à terre');
    const milieu = echantillonner(etat, (p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2).h;
    assert.ok(milieu < -0.05, `milieu du pont au-dessus de l’eau : h ${milieu}`);
    // les voiliers ne le traversent pas
    assert.ok(obstaclesPort(v).some((o) => o.a === p.a && o.b === p.b));
  }
  // un pont posé reste en place quand la chaîne grandit (au plus deux changements de 150 à 300 messages)
  let avant = null;
  let changements = 0;
  for (let n = 150; n <= 300; n += 10) {
    const cle = JSON.stringify(villagePour(n).village.ponts.map((p) => [p.a, p.b]));
    if (avant !== null && !cle.startsWith(avant.slice(0, -1))) changements++;
    avant = cle;
  }
  assert.ok(changements <= 2, `${changements} changements de ponts`);
});

test('Ponts · géométries de pierre et de bois construites et légères', async () => {
  const { creerSystemePonts } = await import('../app/public/oeuvre/ponts.js');
  const sys = creerSystemePonts();
  const village = { ponts: [
    { a: [0, 0], b: [3, 0], longueur: 3, type: 'pierre' },
    { a: [0, 5], b: [0, 8], longueur: 3, type: 'bois' },
  ] };
  sys.poser(village, 3.4, () => 0.4);
  const st = sys.stats();
  assert.equal(st.ponts, 2);
  assert.ok(st.trianglesPonts > 200 && st.trianglesPonts < 6000, `${st.trianglesPonts} triangles`);
});

test('Port · digue avec marches d’accès côté terre, ponton ajusté et enrochements ancrés jusqu’au fond (D-076)', async () => {
  const { creerSystemePort } = await import('../app/public/oeuvre/port.js');
  const { village: v } = villagePour(300);
  const E = 5.6;
  const sysBas = creerSystemePort();
  sysBas.poser(v, E, () => 0.12);
  const sysHaut = creerSystemePort();
  sysHaut.poser(v, E, () => 0.45);
  const meshBas = sysBas.groupe.children.find((o) => o.userData.detail === 'ouvrages-port');
  const meshHaut = sysHaut.groupe.children.find((o) => o.userData.detail === 'ouvrages-port');
  assert.ok(meshBas && meshHaut);
  const triBas = meshBas.geometry.attributes.position.count / 3;
  const triHaut = meshHaut.geometry.attributes.position.count / 3;
  assert.ok(triBas > triHaut, `marches générées sur sol bas (${triBas} > ${triHaut})`);
  assert.ok(triBas < 12000, `budget ouvrages portuaires raisonnable : ${triBas} triangles`);
  meshBas.geometry.computeBoundingBox();
  assert.ok(meshBas.geometry.boundingBox.min.y <= -1.65, `enrochements et pieux ancrés jusqu’au fond : ${meshBas.geometry.boundingBox.min.y}`);
  // D-079 : la digue et ses marches ne doivent jamais empiéter sur la place pavée du marché
  const pl = v.places[0];
  const posP = meshBas.geometry.attributes.position;
  let dansPlace = 0;
  for (let i = 0; i < posP.count; i++) {
    if (posP.getY(i) > 0.05 && Math.hypot(posP.getX(i) - pl.x * E, posP.getZ(i) - pl.z * E) < pl.r * E * 1.15) dansPlace++;
  }
  assert.equal(dansPlace, 0, 'digue entièrement dégagée de la place du marché');
  // D-080 : chaque barque garde exactement l’échelle (1, 1, 1) (aucune fuite de dummy.scale depuis clapots)
  sysBas.animer(2.4, 0.25);
  const THREE = await import('three');
  const mat = new THREE.Matrix4();
  const posV = new THREE.Vector3();
  const quatV = new THREE.Quaternion();
  const sclV = new THREE.Vector3();
  const coques = sysBas.groupe.children.find((o) => o.isInstancedMesh && o.userData.detail !== 'clapot-barques');
  assert.ok(coques && coques.count >= 2, 'barques instanciées présentes');
  const centres = [];
  for (let i = 0; i < coques.count; i++) {
    coques.getMatrixAt(i, mat);
    mat.decompose(posV, quatV, sclV);
    assert.ok(Math.abs(sclV.x - 1) < 1e-4 && Math.abs(sclV.y - 1) < 1e-4 && Math.abs(sclV.z - 1) < 1e-4, `barque ${i} non déformée (${sclV.toArray().join(',')})`);
    centres.push(posV.clone());
  }
  for (let i = 0; i < centres.length; i++) {
    for (let j = i + 1; j < centres.length; j++) {
      assert.ok(centres[i].distanceTo(centres[j]) > 0.85, `barques ${i}/${j} espacées sans collision`);
    }
  }
});
