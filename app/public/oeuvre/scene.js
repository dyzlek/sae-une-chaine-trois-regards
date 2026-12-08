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
import { smoothstep, mulberry32 } from './alea.js';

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
// ---------- Effet planète (essai) ----------
// En dézoomant, le monde plat se courbe sur une sphère de rayon R = 1 / uCourbure, centrée sous l'île :
// un point à la distance r du centre part d'un angle θ = r / R. Écrit sans soustraction de grands nombres
// ((R + y) cos θ − R = y cos θ − 2 sin²(θ/2) / k) pour rester précis quand la courbure est presque nulle.
const COURBURE_GLSL = `
uniform float uCourbure;
vec3 courber(vec3 p) {
  float r = length(p.xz);
  if (uCourbure < 1e-7 || r < 1e-4) return p;
  float th = min(r * uCourbure, 3.14159);
  vec2 d = p.xz / r;
  float s = sin(th);
  float h = sin(0.5 * th);
  float rayon = s / uCourbure + p.y * s;
  return vec3(d.x * rayon, p.y * cos(th) - 2.0 * h * h / uCourbure, d.y * rayon);
}
`;
/** Rayon de la planète entièrement dézoomée, et distances de caméra où la courbure commence puis est complète. */
const RAYON_PLANETE = 34;
const DEBUT_PLANETE = 48;
const FIN_PLANETE = 170;

/** Ajoute la courbure au shader d'un matériau (après `apres`, qui vaut la fin de begin_vertex par défaut). */
function courbable(materiau, uniformes, apres = '') {
  const precedent = materiau.onBeforeCompile;
  materiau.onBeforeCompile = (shader, renderer) => {
    precedent?.call(materiau, shader, renderer);
    shader.uniforms.uCourbure = uniformes.uCourbure;
    shader.vertexShader = `${COURBURE_GLSL}
${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>${apres}
      transformed = courber(transformed);`,
    );
  };
  return materiau;
}

/** Étoiles de l'espace, visibles seulement en vue planète. */
function etoiles() {
  const alea = mulberry32(20261208);
  const n = 1600;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = alea() * 2 - 1;
    const a = alea() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    pos.set([300 * r * Math.cos(a), 300 * u, 300 * r * Math.sin(a)], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(
    geo,
    new THREE.PointsMaterial({ color: 0xdfe8f5, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }),
  );
}

/** Halo d'atmosphère autour de la planète : plus lumineux sur le bord (effet de Fresnel), côté soleil. */
function atmosphere() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uOpacite: { value: 0 }, uSoleil: { value: DIRECTION_SOLEIL.clone() } },
    vertexShader: `
      varying vec3 vNormale;
      varying vec3 vVue;
      void main() {
        vec4 monde = modelMatrix * vec4(position, 1.0);
        vNormale = normalize(mat3(modelMatrix) * normal);
        vVue = normalize(cameraPosition - monde.xyz);
        gl_Position = projectionMatrix * viewMatrix * monde;
      }`,
    fragmentShader: `
      uniform float uOpacite;
      uniform vec3 uSoleil;
      varying vec3 vNormale;
      varying vec3 vVue;
      void main() {
        // Faces arrière d'une sphère 1,12 fois plus grande que la planète : |n·v| vaut 0 au bord du halo
        // et environ 0,45 au ras de la planète ; la lueur va donc du bord de la planète vers l'espace.
        float lueur = pow(clamp(abs(dot(vNormale, vVue)) / 0.45, 0.0, 1.0), 3.0);
        float jour = 0.25 + 0.75 * max(dot(vNormale, uSoleil) * 0.5 + 0.5, 0.0);
        vec3 couleur = mix(vec3(0.35, 0.65, 1.0), vec3(1.0, 0.85, 0.65), max(dot(vNormale, uSoleil), 0.0));
        gl_FragColor = vec4(couleur * lueur * jour * uOpacite, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.12, 64, 32), mat);
  mesh.visible = false;
  return mesh;
}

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
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, fog: false, depthWrite: false, transparent: true }),
  );
}

function terrain(uniformes) {
  const geo = new THREE.PlaneGeometry(TAILLE, TAILLE, COTE - 1, COTE - 1);
  geo.rotateX(-Math.PI / 2); // sommet k = ligne iz, colonne ix : le même ordre que terrain.js (indice(ix, iz))
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NB_SOMMETS * 3), 3));
  const mesh = new THREE.Mesh(
    geo,
    courbable(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.84, metalness: 0.04 }), uniformes),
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
      transformed.y += uAmplitude * houle / 1.75;
      transformed = courber(transformed);`,
    );
    shader.uniforms.uCourbure = uniformes.uCourbure;
    shader.vertexShader = `${COURBURE_GLSL}
${shader.vertexShader}`;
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
  scene.background = new THREE.Color('#030812'); // l'espace, derrière le ciel d'aube qui s'efface en vue planète
  const ciel = domeDeCiel();
  scene.add(ciel);
  const cielEtoile = etoiles();
  scene.add(cielEtoile);
  const halo = atmosphere();
  scene.add(halo);

  // Caméra de l'esquisse 1 : basse et cinématographique, l'île au centre.
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 1200);
  camera.position.set(0, 9.5, 33); // assez basse pour garder un tiers de ciel au-dessus de l'horizon
  const controles = new OrbitControls(camera, canvas);
  controles.target.set(0, 0.4, 0);
  controles.enableDamping = true;
  controles.enablePan = false; // le bassin reste au centre
  controles.minDistance = 12;
  controles.maxDistance = 260; // au-delà de 48, le monde se courbe en planète (essai)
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

  const uniformes = { uTemps: { value: 0 }, uAmplitude: { value: amplitudeVagues() }, uCourbure: { value: 0 } };
  const sol = terrain(uniformes);
  scene.add(sol);
  const mer = ocean(uniformes);
  scene.add(mer);

  // Fond marin autour du bassin, à la hauteur de son bord (h ≈ −0,9) et éclairé comme lui :
  // le bord carré du terrain ne se voit pas à travers l'eau.
  // Subdivisé et placé dans la géométrie (pas par mesh.position) pour pouvoir se courber avec le reste.
  const geoFond = new THREE.PlaneGeometry(240, 240, 88, 88);
  geoFond.rotateX(-Math.PI / 2);
  geoFond.translate(0, -0.95 * ECHELLE_HAUTEUR, 0);
  const fond = new THREE.Mesh(
    geoFond,
    courbable(new THREE.MeshStandardMaterial({ color: COULEURS.abysse, roughness: 0.84, metalness: 0.04, flatShading: true }), uniformes),
  );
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
    cadrer();
  }
  // Décalage de l'image vers le haut : un quart d'écran sur téléphone, et la planète remonte au-dessus de la
  // console quand on dézoome.
  let decalageActuel = null;
  function cadrer(p = 0) {
    const l = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!l || !h) return;
    const decalage = Math.max(camera.aspect < 1 ? 0.25 : 0, 0.2 * p);
    if (decalage === decalageActuel) return;
    decalageActuel = decalage;
    if (decalage > 0) camera.setViewOffset(l, h, 0, h * decalage, l, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  const observateur = new ResizeObserver(redimensionner);
  observateur.observe(canvas);
  redimensionner();

  // ---------- Boucle d'affichage ----------
  const vueSoleil = new THREE.Vector3();
  const lumiere = new THREE.Vector3();
  const AXE_Y = new THREE.Vector3(0, 1, 0);
  const couleurBrouillard = new THREE.Color(AUBE.brouillard);
  const couleurEspace = new THREE.Color('#0B1A2E');
  const horloge = new THREE.Timer();
  renderer.setAnimationLoop((temps) => {
    horloge.update(temps);
    if (!mouvementReduit) uniformes.uTemps.value = horloge.getElapsed();
    controles.update();
    // Vue planète : la courbure, l'espace étoilé et la transparence du brouillard suivent la distance de la caméra.
    const p = smoothstep(DEBUT_PLANETE, FIN_PLANETE, camera.position.distanceTo(controles.target));
    uniformes.uCourbure.value = p / RAYON_PLANETE;
    ciel.position.copy(camera.position);
    cielEtoile.position.copy(camera.position);
    // Le ciel d'aube s'efface vite (pas de longue phase grise à moitié transparente) et le brouillard
    // vire au bleu nuit de l'espace.
    const nuit = smoothstep(0.02, 0.22, p);
    ciel.material.opacity = 1 - nuit;
    cielEtoile.material.opacity = nuit;
    scene.fog.color.copy(couleurBrouillard).lerp(couleurEspace, nuit);
    scene.fog.density = BROUILLARD_DEFAUT * (1 - 0.9 * p);
    soleil.castShadow = p < 0.01; // la carte d'ombre ne connaît pas la courbure
    // Le halo suit le rayon réel de la courbure (sinon il ne colle pas à la planète pendant le recul).
    const rayon = p > 0 ? 1 / uniformes.uCourbure.value : 0;
    halo.visible = p > 0.25;
    halo.scale.setScalar(rayon);
    halo.position.set(0, -rayon, 0);
    halo.material.uniforms.uOpacite.value = smoothstep(0.25, 1, p);
    // Mer opaque en vue planète : les coins du carré d'océan se replient sous la planète et ne doivent pas
    // se voir par transparence.
    mer.material.opacity = 0.78 + 0.22 * smoothstep(0, 0.4, p);
    mer.material.roughness = 0.22 + 0.4 * p; // reflet du soleil diffus vu de loin, pas un carré brillant
    // En vue planète, le soleil passe sur le côté de la caméra pour montrer une face éclairée, pas la nuit.
    vueSoleil.copy(camera.position).normalize().applyAxisAngle(AXE_Y, 0.9);
    vueSoleil.y = Math.abs(vueSoleil.y) + 0.35;
    lumiere.copy(DIRECTION_SOLEIL).lerp(vueSoleil.normalize(), smoothstep(0.2, 0.8, p)).normalize();
    soleil.position.copy(lumiere).multiplyScalar(60);
    halo.material.uniforms.uSoleil.value.copy(lumiere);
    cadrer(Math.round(p * 50) / 50);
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
    uniformes,
  };
}
