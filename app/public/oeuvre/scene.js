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
// Le brouillard a la couleur exacte de l'horizon : la mer lointaine se fond dans le ciel au lieu de virer au kaki.
const AUBE = {
  cielHaut: '#0F2A47',
  cielMilieu: '#3F6E8E',
  cielBas: '#B9A9A0',
  horizon: '#F1C9A0',
  brouillard: '#E9C6A4',
  hemiCiel: 0xcfe0f0,
  hemiSol: 0x0e2a3c,
  soleil: 0xffc890,
  halo: 'rgba(255, 214, 160, ',
  eau: 0x1b6684,
};
/** Direction du soleil d'aube : bas, derrière l'île, pour un chemin de reflets sur l'eau vers la caméra. */
const DIRECTION_SOLEIL = new THREE.Vector3(-0.35, 0.16, -1).normalize();

// Ciel : dégradé vertical (équirectangulaire, v = 0,5 à l'horizon) et halo du soleil levant dans sa direction.
function domeDeCiel() {
  const L = 1024;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = L;
  c.height = H;
  const g = c.getContext('2d');
  const d = g.createLinearGradient(0, 0, 0, H);
  // La caméra ne voit que quelques degrés au-dessus de l'horizon : le dégradé est serré près de v = 0,5.
  d.addColorStop(0, AUBE.cielHaut);
  d.addColorStop(0.36, AUBE.cielHaut);
  d.addColorStop(0.455, AUBE.cielMilieu);
  d.addColorStop(0.488, AUBE.cielBas);
  d.addColorStop(0.5, AUBE.horizon);
  d.addColorStop(0.5, AUBE.brouillard);
  d.addColorStop(1, AUBE.brouillard);
  g.fillStyle = d;
  g.fillRect(0, 0, L, H);
  // Position du soleil dans la texture, dans le repère de SphereGeometry (x = −cos 2πu, z = sin 2πu).
  const u = (Math.atan2(DIRECTION_SOLEIL.z, -DIRECTION_SOLEIL.x) / (2 * Math.PI) + 1) % 1;
  const v = 0.5 - Math.asin(DIRECTION_SOLEIL.y) / Math.PI;
  for (const dx of [-L, 0, L]) {
    const x = u * L + dx;
    const y = v * H;
    const halo = g.createRadialGradient(x, y, 0, x, y, H * 0.16);
    halo.addColorStop(0, `${AUBE.halo}0.95)`);
    halo.addColorStop(0.06, `${AUBE.halo}0.85)`);
    halo.addColorStop(0.3, `${AUBE.halo}0.3)`);
    halo.addColorStop(1, `${AUBE.halo}0)`);
    g.fillStyle = halo;
    g.fillRect(0, 0, L, H);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.SphereGeometry(180, 64, 32),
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
  // Facettes d'environ 2,7 unités : assez grandes pour que chacune accroche ou non la lumière du soleil.
  const geo = new THREE.PlaneGeometry(240, 240, 88, 88);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: AUBE.eau, flatShading: true, transparent: true, opacity: 0.78, roughness: 0.22, metalness: 0,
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
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
  camera.position.set(0, 9.5, 33); // assez basse pour garder un tiers de ciel au-dessus de l'horizon
  const controles = new OrbitControls(camera, canvas);
  controles.target.set(0, 0.4, 0);
  controles.enableDamping = true;
  controles.enablePan = false; // le bassin reste au centre
  controles.minDistance = 12;
  controles.maxDistance = 70;
  controles.maxPolarAngle = Math.PI * 0.46; // jamais sous la surface de l'eau
  controles.update();

  scene.add(new THREE.HemisphereLight(AUBE.hemiCiel, AUBE.hemiSol, 1.35));
  const soleil = new THREE.DirectionalLight(AUBE.soleil, 2.4);
  soleil.position.copy(DIRECTION_SOLEIL).multiplyScalar(60);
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
