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
import { smoothstep, clamp } from './alea.js';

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
  horizon: '#EAC9A4',
  brouillard: '#EAC9A4', // = horizon : la mer se fond dans le ciel, on ne voit jamais son bord
  hemiCiel: 0xffe3c2,
  soleil: 0xffd2a0,
  eau: 0x1d6582,
};

/** Rayons de la mer et du ciel : la mer s'arrête bien après que la brume l'a effacée (≈ 150). */
const RAYON_MER = 340;
const RAYON_CIEL = 380;

/**
 * Disque de mer en anneaux de plus en plus larges : fin près de l'île, grossier au loin où la brume cache tout.
 * 72 anneaux × 96 secteurs ≈ 7 000 sommets, contre 26 000 pour l'ancien carré de 240 sans horizon.
 */
function disqueDeMer(rayon, anneaux = 72, secteurs = 96) {
  const pos = [];
  const index = [];
  pos.push(0, 0, 0);
  for (let i = 1; i <= anneaux; i++) {
    const r = rayon * Math.pow(i / anneaux, 2.2);
    for (let j = 0; j < secteurs; j++) {
      const a = (j / secteurs) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0, -Math.sin(a) * r);
    }
  }
  const s = (i, j) => 1 + (i - 1) * secteurs + (j % secteurs);
  for (let j = 0; j < secteurs; j++) index.push(0, s(1, j), s(1, j + 1));
  for (let i = 1; i < anneaux; i++) {
    for (let j = 0; j < secteurs; j++) {
      index.push(s(i, j), s(i + 1, j), s(i + 1, j + 1), s(i, j), s(i + 1, j + 1), s(i, j + 1));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

function domeDeCiel() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 512;
  const g = c.getContext('2d');
  const d = g.createLinearGradient(0, 0, 0, 512);
  d.addColorStop(0, AUBE.cielHaut);
  d.addColorStop(0.38, AUBE.cielMilieu);
  d.addColorStop(0.5, AUBE.horizon);
  d.addColorStop(1, AUBE.brouillard); // sous l'horizon : la brume, comme la mer au loin
  g.fillStyle = d;
  g.fillRect(0, 0, 4, 512);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.SphereGeometry(RAYON_CIEL, 32, 16),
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
  const geo = disqueDeMer(RAYON_MER);
  const mat = new THREE.MeshStandardMaterial({
    color: AUBE.eau, flatShading: true, transparent: true, opacity: 0.74, roughness: 0.12, metalness: 0.15,
    envMapIntensity: 4, // la mer reflète le ciel : plus claire en rasant, comme une vraie mer
    fog: false, // brume propre à la mer, plus bas : nette près de l'île, fondue dans l'horizon au loin
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTemps = uniformes.uTemps;
    shader.uniforms.uAmplitude = uniformes.uAmplitude;
    shader.uniforms.uHorizon = { value: new THREE.Color(AUBE.horizon) };
    shader.fragmentShader = `uniform vec3 uHorizon;\nvarying float vDistance;\n${shader.fragmentShader}`.replace(
      '#include <tonemapping_fragment>',
      `float brume = smoothstep(45.0, ${RAYON_MER - 30}.0, vDistance);
      gl_FragColor = vec4(mix(gl_FragColor.rgb, uHorizon, brume * brume), mix(gl_FragColor.a, 1.0, brume));
      #include <tonemapping_fragment>`,
    );
    shader.vertexShader = `uniform float uTemps;\nuniform float uAmplitude;\nvarying float vDistance;\n${shader.vertexShader}`
      .replace('#include <project_vertex>', '#include <project_vertex>\n      vDistance = length(mvPosition.xyz);')
      .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float houle = sin(0.45 * position.x + 0.30 * position.z + 0.9 * uTemps)
                  + 0.50 * cos(0.25 * position.x - 0.50 * position.z + 0.6 * uTemps)
                  + 0.25 * sin(0.90 * position.x + 0.70 * position.z + 1.7 * uTemps);
      // Les vagues s'aplatissent au loin : pas de scintillement à l'horizon.
      float loin = 1.0 - smoothstep(50.0, 160.0, length(position.xz));
      transformed.y += uAmplitude * houle / 1.75 * loin;`,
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
  const ciel = domeDeCiel();
  scene.add(ciel);
  // Reflets : le ciel sert d'environnement à la mer (calculé une seule fois au démarrage).
  const pmrem = new THREE.PMREMGenerator(renderer);
  const sceneCiel = new THREE.Scene();
  sceneCiel.add(domeDeCiel());
  scene.environment = pmrem.fromScene(sceneCiel, 0.02).texture;
  scene.environmentIntensity = 0.35;
  pmrem.dispose();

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
    new THREE.CircleGeometry(RAYON_MER, 64),
    new THREE.MeshStandardMaterial({ color: COULEURS.abysse, roughness: 0.84, metalness: 0.04 }),
  );
  fond.rotation.x = -Math.PI / 2;
  fond.position.y = -0.95 * ECHELLE_HAUTEUR;
  fond.receiveShadow = true;
  scene.add(fond);

  // ---------- Dessiner un état du terrain ----------
  const couleurs = Object.fromEntries(Object.entries(COULEURS).map(([k, v]) => [k, new THREE.Color(v)]));
  const fondu = new THREE.Color();
  // Carte affichée (depuis) et carte visée (vers) : une nouvelle carte arrive en 1,5 s (bible §6.3), sans saut.
  const depuisY = new Float32Array(NB_SOMMETS);
  const depuisC = new Float32Array(NB_SOMMETS * 3);
  const versY = new Float32Array(NB_SOMMETS);
  const versC = new Float32Array(NB_SOMMETS * 3);
  const DUREE_TRANSITION = 1.5;
  let transitionDebut = null; // en secondes de l'horloge de la scène ; null = rien en cours

  function poser(t) {
    const pos = sol.geometry.attributes.position;
    const col = sol.geometry.attributes.color;
    const k = smoothstep(0, 1, t);
    for (let i = 0; i < NB_SOMMETS; i++) {
      pos.setY(i, depuisY[i] + (versY[i] - depuisY[i]) * k);
      const j = 3 * i;
      col.setXYZ(i, ...[0, 1, 2].map((c) => depuisC[j + c] + (versC[j + c] - depuisC[j + c]) * k));
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    sol.geometry.computeVertexNormals();
    sol.geometry.computeBoundingSphere();
  }

  function afficher(etat, { transition = false } = {}) {
    const pos = sol.geometry.attributes.position;
    const col = sol.geometry.attributes.color;
    for (let i = 0; i < NB_SOMMETS; i++) {
      depuisY[i] = pos.getY(i);
      depuisC[3 * i] = col.getX(i);
      depuisC[3 * i + 1] = col.getY(i);
      depuisC[3 * i + 2] = col.getZ(i);
      const h = etat.h[i];
      versY[i] = h * ECHELLE_HAUTEUR;
      const b = biome(h, etat.warm[i], etat.volc[i], etat.river[i] === 1);
      let c = couleurs[b];
      // Sous l'eau, Abysse et Lagon se fondent autour de h = −0,5 (comme les esquisses de la bible §7) :
      // la règle de la bible §6.2 garde le biome, seul le passage de couleur est adouci (D-050).
      if (b === 'abysse' || b === 'lagon') c = fondu.copy(couleurs.abysse).lerp(couleurs.lagon, smoothstep(-0.65, -0.35, h));
      versC[3 * i] = c.r;
      versC[3 * i + 1] = c.g;
      versC[3 * i + 2] = c.b;
    }
    if (transition && !mouvementReduit) {
      transitionDebut = horloge.getElapsed();
    } else {
      transitionDebut = null;
      poser(1);
    }
  }

  // ---------- O4 · Marques : prévision en filaire et brume des messages masqués (bible §6.3) ----------
  // Filaire : un anneau qui épouse le relief 0,10 au-dessus (jamais sous l'eau), opacité 0,72, couleur du nœud
  // à venir avec les balises (O3) ; il s'efface en 1,5 s quand l'IA répond. Brume : nappe grise sur l'eau, sans relief.
  const marques = new Map(); // id → { mesh, type, disparition }
  const matFilaire = new THREE.MeshBasicMaterial({ color: 0xf1f5f9, wireframe: true, transparent: true, opacity: 0.72, fog: false });
  const matBrume = new THREE.MeshBasicMaterial({ color: 0x7b8798, transparent: true, opacity: 0.55, depthWrite: false });

  function hauteurEn(etat, x, z) {
    const fx = clamp((x + TAILLE / 2) / (TAILLE / (COTE - 1)), 0, COTE - 1);
    const fz = clamp((z + TAILLE / 2) / (TAILLE / (COTE - 1)), 0, COTE - 1);
    const x0 = Math.floor(fx), z0 = Math.floor(fz);
    const x1 = Math.min(COTE - 1, x0 + 1), z1 = Math.min(COTE - 1, z0 + 1);
    const tx = fx - x0, tz = fz - z0;
    const h = (ix, iz) => etat.h[iz * COTE + ix];
    const haut = (h(x0, z0) * (1 - tx) + h(x1, z0) * tx) * (1 - tz) + (h(x0, z1) * (1 - tx) + h(x1, z1) * tx) * tz;
    return haut * ECHELLE_HAUTEUR;
  }

  function creerMarque(m, etat) {
    if (m.type === 'brume') {
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(m.R, 32), matBrume.clone());
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(m.cx, 0.35, m.cz);
      mesh.renderOrder = 2;
      return mesh;
    }
    const geo = new THREE.RingGeometry(0.15, m.R, 20, 4);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + m.cx, z = p.getZ(i) + m.cz;
      p.setXYZ(i, x, Math.max(hauteurEn(etat, x, z), 0) + 0.1, z);
    }
    const mesh = new THREE.Mesh(geo, matFilaire.clone());
    mesh.renderOrder = 3;
    return mesh;
  }

  function afficherMarques(liste, etat) {
    const voulues = new Set();
    for (const m of liste) {
      const cle = `${m.type}:${m.id}`;
      voulues.add(cle);
      const ancienne = marques.get(cle);
      if (ancienne) {
        scene.remove(ancienne.mesh); // le relief a pu changer : on la refait collée à la nouvelle carte
        ancienne.mesh.geometry.dispose();
      }
      const mesh = creerMarque(m, etat);
      scene.add(mesh);
      marques.set(cle, { mesh, base: mesh.material.opacity, disparition: null });
    }
    for (const [cle, marque] of marques) {
      if (!voulues.has(cle) && marque.disparition === null) marque.disparition = horloge.getElapsed();
    }
  }

  function animerMarques(maintenant) {
    for (const [cle, marque] of marques) {
      if (marque.disparition === null) continue;
      const t = mouvementReduit ? 1 : (maintenant - marque.disparition) / DUREE_TRANSITION;
      marque.mesh.material.opacity = marque.base * Math.max(0, 1 - t);
      if (t >= 1) {
        scene.remove(marque.mesh);
        marque.mesh.geometry.dispose();
        marque.mesh.material.dispose();
        marques.delete(cle);
      }
    }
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
    const maintenant = horloge.getElapsed();
    if (!mouvementReduit) uniformes.uTemps.value = maintenant;
    if (transitionDebut !== null) {
      const t = (maintenant - transitionDebut) / DUREE_TRANSITION;
      poser(Math.min(1, t));
      if (t >= 1) transitionDebut = null;
    }
    animerMarques(maintenant);
    controles.update();
    ciel.position.copy(camera.position); // le ciel suit l'œil : l'horizon reste à l'infini
    renderer.render(scene, camera);
  });

  return {
    afficher,
    afficherMarques,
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
