// Tests de O3 · navigation caméra (app/public/oeuvre/camera.js), sans navigateur ni WebGL.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import {
  LIMITES_CAMERA,
  courbeVol,
  deltaAngle,
  vueGlobalePour,
  bornerCible,
  creerNavigationCamera,
} from '../app/public/oeuvre/camera.js';

function fauxControles() {
  const ecouteurs = new Map();
  return {
    target: new THREE.Vector3(0.5, 2.0, -0.5),
    enableDamping: false,
    dampingFactor: 0,
    enablePan: false,
    screenSpacePanning: true,
    zoomToCursor: false,
    rotateSpeed: 1,
    panSpeed: 1,
    zoomSpeed: 1,
    minDistance: 0,
    maxDistance: 1000,
    minPolarAngle: 0,
    maxPolarAngle: Math.PI,
    autoRotate: false,
    autoRotateSpeed: 0,
    update() {},
    addEventListener(nom, fn) { ecouteurs.set(nom, fn); },
    removeEventListener(nom) { ecouteurs.delete(nom); },
    declencher(nom) { ecouteurs.get(nom)?.(); },
  };
}

test('Caméra · sans Math.random() et fonctions mathématiques pures', () => {
  const code = readFileSync(fileURLToPath(new URL('../app/public/oeuvre/camera.js', import.meta.url)), 'utf8')
    .replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random/);

  assert.equal(courbeVol(0), 0);
  assert.equal(courbeVol(0.5), 0.5);
  assert.equal(courbeVol(1), 1);
  assert.ok(courbeVol(0.25) < 0.25 && courbeVol(0.75) > 0.75, 'accélération puis freinage cubiques');

  assert.ok(Math.abs(deltaAngle(Math.PI - 0.1, -Math.PI + 0.1) - 0.2) < 1e-9, 'plus court chemin à travers ±π');
  assert.ok(Math.abs(deltaAngle(-Math.PI + 0.1, Math.PI - 0.1) + 0.2) < 1e-9);

  const vBase = vueGlobalePour(3.4);
  assert.deepEqual(vBase.position, [32, 62, 126]);
  const vGrand = vueGlobalePour(5.6);
  assert.ok(vGrand.position[2] > vBase.position[2] * 1.3, 'le recul de vue globale suit la taille du monde');

  assert.equal(bornerCible(10, 0, 50).borne, false);
  const b = bornerCible(100, 0, 50);
  assert.equal(b.borne, true);
  assert.ok(Math.abs(b.x - 50) < 1e-9 && Math.abs(b.z) < 1e-9);
});

test('Caméra · réglages OrbitControls, vol cinématique, lieux, anti-collision sol et clôture douce', () => {
  const camera = new THREE.PerspectiveCamera(36, 1.6, 0.8, 1500);
  camera.position.set(32, 62, 126);
  const controles = fauxControles();
  let echelle = 5.6;
  const nav = creerNavigationCamera({
    camera,
    controles,
    canvas: null,
    sol: null,
    obtenirHauteurSol: (lx, lz) => (Math.hypot(lx, lz) < 3 ? 6.0 : 0.0),
    obtenirEchelle: () => echelle,
  });

  // Pan horizontal + zoom au curseur + gros plan rue activés
  assert.equal(controles.enablePan, true);
  assert.equal(controles.screenSpacePanning, false);
  assert.equal(controles.zoomToCursor, true);
  assert.equal(controles.minDistance, LIMITES_CAMERA.distanceMin);
  assert.ok(camera.near <= 0.3);

  // Mise à jour des lieux + volcan et cycle d'exploration
  nav.mettreAJourMonde({
    lieux: [{ nom: 'Port-Braise', rang: 'ville', x: -3.5, z: -10.5 }, { nom: 'Clairval', rang: 'hameau', x: 5, z: 4 }],
    volcan: { x: 10, y: 12, z: -8 },
  });
  assert.deepEqual(nav.etat().lieux, ['Port-Braise', 'Clairval', 'Volcan']);
  assert.equal(nav.lieuSuivant(), 'Port-Braise');
  for (let i = 0; i < 80; i++) nav.mettreAJour(1 / 60);
  assert.ok(Math.hypot(controles.target.x - (-3.5 * echelle), controles.target.z - (-10.5 * echelle)) < 0.25);
  assert.ok(Math.abs(camera.position.distanceTo(controles.target) - 18) < 0.5);

  assert.equal(nav.lieuSuivant(), 'Clairval');
  assert.equal(nav.lieuSuivant(), 'Volcan');
  assert.equal(nav.lieuSuivant(), 'Vue d’ensemble');

  // Orbite douce coupée dès que le visiteur prend la main
  assert.equal(nav.basculerOrbite(true), true);
  assert.equal(controles.autoRotate, true);
  controles.declencher('start');
  assert.equal(nav.etat().orbiteAuto, false);
  assert.equal(controles.autoRotate, false);

  // Anti-collision sol : une caméra descendue sous un relief de 6 u est remontée au-dessus
  controles.target.set(0, 6.5, 0);
  camera.position.set(1, 1.0, 1);
  for (let i = 0; i < 40; i++) nav.mettreAJour(1 / 60);
  assert.ok(camera.position.y >= 6.0 + LIMITES_CAMERA.gardeSol - 0.1, `caméra dans le relief : y=${camera.position.y}`);

  // Clôture douce de l'archipel : la cible reste dans le rayon navigable et entraîne la caméra
  controles.target.set(999, 2, 0);
  camera.position.set(1010, 20, 0);
  nav.mettreAJour(1 / 60);
  assert.ok(Math.hypot(controles.target.x, controles.target.z) <= 36 * echelle * 0.56 + 1e-6);
  assert.ok(Math.abs(camera.position.x - controles.target.x - 11) < 1e-6);

  nav.detruire();
});
