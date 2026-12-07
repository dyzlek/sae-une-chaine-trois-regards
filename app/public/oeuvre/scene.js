// O1 · Scène Three.js low-poly de l'œuvre (bible §6, §6.4 ; esquisse 1 de la bible §7 pour la lumière d'aube).
//
// - Terrain : un seul maillage continu de 48 × 48 sommets (flatShading), hauteurs et couleurs lues dans l'état
//   calculé par terrain.js (la scène ne décide d'aucune forme : elle dessine des tableaux).
// - Océan : un plan translucide dont les vagues sont calculées sur la carte graphique (pas de boucle JS par sommet).
// - Éclairage léger : 1 HemisphereLight, 1 DirectionalLight, FogExp2 (bible §6.4).
// - OrbitControls : on tourne autour de l'île, sans passer sous l'eau ni s'éloigner au point de la perdre.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TAILLE, COTE, NB_SOMMETS, COULEURS, biome } from './terrain.js';
import { smoothstep } from './alea.js';

/** Échelle verticale : une unité de `h` vaut 1,48 unité de scène (comme les esquisses de la bible §7). */
export const ECHELLE_HAUTEUR = 1.48;
/** Densité du brouillard par défaut (bible §6.3) ; O6 l'épaissira avec la tristesse. */
export const BROUILLARD_DEFAUT = 0.012;

/** Amplitude des vagues : 0,08 + 0,45 × energie_moy_5 (bible §6.3). O1 part d'une mer calme (0) ; O6 la reliera. */
export function amplitudeVagues(energieMoyenne5 = 0) {
  return 0.08 + 0.45 * energieMoyenne5;
}

// Lumière d'aube de l'esquisse 1 (bible §7) : chaleur moyenne 0,5. O6 fera varier le ciel avec `chaleur`.
const AUBE = {
  cielHaut: '#12314F',
  cielMilieu: '#5E8CA0',
  horizon: '#F2CCA0',
  brouillard: '#C8B9A6',
  hemiCiel: 0xffe3c2,
  soleil: 0xffd2a0,
  eau: 0x1d6582,
};

function domeDeCiel() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 512;
  const g = c.getContext('2d');
  const d = g.createLinearGradient(0, 0, 0, 512);
  d.addColorStop(0, AUBE.cielHaut);
  d.addColorStop(0.38, AUBE.cielMilieu);
  d.addColorStop(0.5, AUBE.horizon);
  d.addColorStop(0.56, COULEURS.abysse);
  d.addColorStop(1, '#091E30');
  g.fillStyle = d;
  g.fillRect(0, 0, 4, 512);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.SphereGeometry(180, 32, 16),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
}

function terrain() {
  const geo = new THREE.PlaneGeometry(TAILLE, TAILLE, COTE - 1, COTE - 1);
  geo.rotateX(-Math.PI / 2); // sommet k = ligne iz, colonne ix : le même ordre que terrain.js (indice(ix, iz))
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NB_SOMMETS * 3), 3));
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.84, metalness: 0.04 }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Vagues sur la carte graphique : trois houles qui se croisent, de hauteur crête ≈ uAmplitude.
function ocean(uniformes) {
  const geo = new THREE.PlaneGeometry(240, 240, 160, 160);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: AUBE.eau, flatShading: true, transparent: true, opacity: 0.74, roughness: 0.18, metalness: 0.15,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTemps = uniformes.uTemps;
    shader.uniforms.uAmplitude = uniformes.uAmplitude;
    shader.vertexShader = `uniform float uTemps;\nuniform float uAmplitude;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float houle = sin(0.45 * position.x + 0.30 * position.z + 0.9 * uTemps)
                  + 0.50 * cos(0.25 * position.x - 0.50 * position.z + 0.6 * uTemps)
                  + 0.25 * sin(0.90 * position.x + 0.70 * position.z + 1.7 * uTemps);
      transformed.y += uAmplitude * houle / 1.75;`,
    );
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Crée la scène dans `canvas`. Renvoie de quoi la piloter :
 * afficher(etat) pour dessiner un état du terrain, reglerVagues(amplitude), et arreter().
 * @param {HTMLCanvasElement} canvas
 * @param {{ mouvementReduit?: boolean }} [options]  mouvement réduit : la mer reste figée (le reste viendra avec O9)
 */
export function creerScene(canvas, { mouvementReduit = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoftShadowMap n'existe plus dans three 0.187

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(AUBE.brouillard, BROUILLARD_DEFAUT);
  scene.add(domeDeCiel());

  // Caméra de l'esquisse 1 : basse et cinématographique, l'île au centre.
  const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 400);
  camera.position.set(0, 13.5, 31);
  const controles = new OrbitControls(camera, canvas);
  controles.target.set(0, 0.4, 0);
  controles.enableDamping = true;
  controles.enablePan = false; // le bassin reste au centre
  controles.minDistance = 12;
  controles.maxDistance = 70;
  controles.maxPolarAngle = Math.PI * 0.46; // jamais sous la surface de l'eau
  controles.update();

  scene.add(new THREE.HemisphereLight(AUBE.hemiCiel, COULEURS.abysse, 0.95));
  const soleil = new THREE.DirectionalLight(AUBE.soleil, 1.85);
  soleil.position.set(-22, 28, 16);
  soleil.castShadow = true;
  soleil.shadow.mapSize.set(1024, 1024);
  Object.assign(soleil.shadow.camera, { near: 5, far: 90, left: -24, right: 24, top: 24, bottom: -24 });
  soleil.shadow.bias = -0.0005;
  scene.add(soleil);

  const sol = terrain();
  scene.add(sol);

  const uniformes = { uTemps: { value: 0 }, uAmplitude: { value: amplitudeVagues() } };
  scene.add(ocean(uniformes));

  // Fond marin autour du bassin, à la hauteur de son bord (h ≈ −0,9) et éclairé comme lui :
  // le bord carré du terrain ne se voit pas à travers l'eau.
  const fond = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({ color: COULEURS.abysse, roughness: 0.84, metalness: 0.04 }),
  );
  fond.rotation.x = -Math.PI / 2;
  fond.position.y = -0.95 * ECHELLE_HAUTEUR;
  fond.receiveShadow = true;
  scene.add(fond);

  // ---------- Dessiner un état du terrain ----------
  const couleurs = Object.fromEntries(Object.entries(COULEURS).map(([k, v]) => [k, new THREE.Color(v)]));
  const fondu = new THREE.Color();
  function afficher(etat) {
    const pos = sol.geometry.attributes.position;
    const col = sol.geometry.attributes.color;
    for (let i = 0; i < NB_SOMMETS; i++) {
      const h = etat.h[i];
      pos.setY(i, h * ECHELLE_HAUTEUR);
      const b = biome(h, etat.warm[i], etat.volc[i], etat.river[i] === 1);
      let c = couleurs[b];
      // Sous l'eau, Abysse et Lagon se fondent autour de h = −0,5 (comme les esquisses de la bible §7) :
      // la règle de la bible §6.2 garde le biome, seul le passage de couleur est adouci (D-050).
      if (b === 'abysse' || b === 'lagon') c = fondu.copy(couleurs.abysse).lerp(couleurs.lagon, smoothstep(-0.65, -0.35, h));
      col.setXYZ(i, c.r, c.g, c.b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    sol.geometry.computeVertexNormals();
    sol.geometry.computeBoundingSphere();
  }

  // ---------- Taille de l'écran ----------
  function redimensionner() {
    const l = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!l || !h) return;
    renderer.setSize(l, h, false);
    camera.aspect = l / h;
    // Écran en hauteur (téléphone) : on recule pour garder tout le bassin dans le champ, et l'image remonte
    // d'un quart d'écran pour que l'île reste au-dessus de la console, qui occupe le bas (bible §8.1).
    camera.zoom = Math.min(1, camera.aspect / 1.2);
    if (camera.aspect < 1) camera.setViewOffset(l, h, 0, h * 0.25, l, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  const observateur = new ResizeObserver(redimensionner);
  observateur.observe(canvas);
  redimensionner();

  // ---------- Boucle d'affichage ----------
  const horloge = new THREE.Timer();
  renderer.setAnimationLoop((temps) => {
    horloge.update(temps);
    if (!mouvementReduit) uniformes.uTemps.value = horloge.getElapsed();
    controles.update();
    renderer.render(scene, camera);
  });

  return {
    afficher,
    reglerVagues(amplitude) {
      uniformes.uAmplitude.value = amplitude;
    },
    arreter() {
      renderer.setAnimationLoop(null);
      observateur.disconnect();
      controles.dispose();
      renderer.dispose();
    },
    scene,
    camera,
  };
}
