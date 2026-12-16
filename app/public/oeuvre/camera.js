// O3 · Navigation caméra fluide et cinématique (D-074) :
// - Orbite + déplacement horizontal sur le plan du sol (clic droit / Shift+glisser / 2 doigts),
//   zoom vers le curseur (`zoomToCursor`), gros plan jusqu'à 4,5 u (rues, fontaine, habitants) ;
// - Anti-collision sol/mer (la caméra ne traverse jamais le relief et ne passe jamais sous l'eau)
//   et suivi doux de l'altitude du terrain sous la cible ;
// - Clavier AZERTY + QWERTY (`ZQSD` / `WASD` / Flèches, `A`/`E` rotation, `+`/`-` zoom, `Maj` rapide, `R` vue globale) ;
// - Vol cinématique fluide (`allerVers`) au double-clic sur le terrain, au clic sur un nom de lieu
//   ou via les raccourcis de la barre de navigation (vue globale, cycle lieux & volcan, orbite douce).
// Aucun Math.random() : 100 % déterministe.

import * as THREE from 'three';
import { clamp } from './alea.js';

export const LIMITES_CAMERA = {
  distanceMin: 4.5,
  distanceMaxBase: 250,
  polaireMin: 0.14, // ~8° du zénith (vue carte presque verticale sans blocage de cardan)
  polaireMax: Math.PI * 0.475, // ~4,5° au-dessus de l'horizon
  gardeSol: 0.95, // hauteur minimale au-dessus du relief ou de la mer
  gardeMer: 0.9,
  dureeVol: 0.95,
};

/** Courbe d'accélération/freinage cubique douce pour les vols de caméra. */
export function courbeVol(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Plus court écart angulaire signé entre deux angles (dans ]−π ; +π]). */
export function deltaAngle(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Calcule la position de caméra panoramique de référence adaptée à l'échelle courante du monde.
 * À 0–10 messages (`E = 3,4`), retrouve le cadrage historique `(32, 62, 126)` ; quand l'archipel
 * grandit jusqu'à `E = 5,6`, s'adapte pour embrasser confortablement toutes les îles lors d'un reset.
 */
export function vueGlobalePour(echelle = 3.4) {
  const k = Math.pow(Math.max(3.4, echelle) / 3.4, 0.78);
  return {
    cible: [0.5, 2.0, -0.5],
    position: [32 * k, 62 * k, 126 * k],
  };
}

/** Borne un point cible dans le rayon navigable de l'archipel (en u monde). */
export function bornerCible(x, z, rayonMax) {
  const r = Math.hypot(x, z);
  if (r <= rayonMax || r < 1e-6) return { x, z, borne: false };
  const s = rayonMax / r;
  return { x: x * s, z: z * s, borne: true };
}

/** Vrai si le focus est dans un champ de saisie (les touches clavier ne doivent alors pas piloter la caméra). */
function champActif() {
  const el = typeof document !== 'undefined' ? document.activeElement : null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/**
 * Monte le système de navigation avancé autour de `camera`, `controles` (`OrbitControls`) et `canvas`.
 */
export function creerNavigationCamera({
  camera,
  controles,
  canvas,
  sol,
  mouvementReduit = false,
  obtenirHauteurSol = () => 0,
  obtenirEchelle = () => 3.4,
  tailleLogique = 36,
  onChangement = () => {},
}) {
  // Réglages fins d'OrbitControls : déplacement horizontal naturel, zoom vers le curseur, gros plan rue
  camera.near = 0.25;
  camera.far = 2000;
  camera.updateProjectionMatrix();

  controles.enableDamping = true;
  controles.dampingFactor = 0.075;
  controles.enablePan = true;
  controles.screenSpacePanning = false; // glisse sur le plan horizontal du terrain, jamais sous terre
  controles.zoomToCursor = true; // la molette zoome droit vers le point visé par la souris
  controles.rotateSpeed = 0.78;
  controles.panSpeed = 0.95;
  controles.zoomSpeed = 1.1;
  controles.minDistance = LIMITES_CAMERA.distanceMin;
  controles.maxDistance = LIMITES_CAMERA.distanceMaxBase;
  controles.minPolarAngle = LIMITES_CAMERA.polaireMin;
  controles.maxPolarAngle = LIMITES_CAMERA.polaireMax;
  controles.autoRotate = false;
  controles.autoRotateSpeed = 0.45;
  controles.update();

  const raycaster = new THREE.Raycaster();
  const planMer = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const souris = new THREE.Vector2();
  const vTmp = new THREE.Vector3();
  const vAv = new THREE.Vector3();
  const vDr = new THREE.Vector3();
  const sphTmp = new THREE.Spherical();

  let vol = null; // transition cinématique en cours
  let pointsInteret = []; // lieux habités + volcan pour l'exploration guidée
  let idxInteret = -1;
  let orbiteAuto = false;
  const abonnes = new Set([onChangement]);
  const notifier = (info = {}) => {
    const payload = { orbiteAuto, nbLieux: pointsInteret.length, lieux: pointsInteret.map((p) => p.nom), ...info };
    for (const fn of abonnes) fn(payload);
  };

  // Clavier : vitesse lissée (inertie douce type drone)
  const touches = new Set();
  const vel = { av: 0, dr: 0, rot: 0, zoom: 0 };

  function rayonNavigable() {
    return tailleLogique * obtenirEchelle() * 0.56;
  }

  function hauteurMonde(wx, wz) {
    const E = obtenirEchelle();
    const y = obtenirHauteurSol(wx / E, wz / E);
    return Number.isFinite(y) ? y : 0;
  }

  function annulerVol() {
    vol = null;
  }

  /**
   * Déclenche un vol cinématique fluide vers `cible` ([x, y, z] monde).
   * Conserve par défaut l'azimut courant pour ne jamais désorienter le visiteur.
   */
  function allerVers(cible, {
    distance = null,
    azimut = null,
    polaire = null,
    duree = LIMITES_CAMERA.dureeVol,
    nom = '',
  } = {}) {
    const rMax = rayonNavigable();
    const b = bornerCible(cible[0], cible[2], rMax);
    const ySol = Math.max(0.3, hauteurMonde(b.x, b.z));
    const yCible = Number.isFinite(cible[1]) ? Math.max(0.3, cible[1]) : ySol + 0.6;

    vTmp.copy(camera.position).sub(controles.target);
    sphTmp.setFromVector3(vTmp);
    const rDep = clamp(sphTmp.radius, controles.minDistance, controles.maxDistance);
    const phiDep = clamp(sphTmp.phi, controles.minPolarAngle, controles.maxPolarAngle);
    const thetaDep = sphTmp.theta;

    const rFin = clamp(distance ?? Math.min(rDep, 24), controles.minDistance, controles.maxDistance);
    const phiFin = clamp(polaire ?? Math.min(Math.max(phiDep, 0.72), 1.08), controles.minPolarAngle, controles.maxPolarAngle);
    const thetaFin = azimut !== null ? thetaDep + deltaAngle(thetaDep, azimut) : thetaDep;

    if (mouvementReduit || duree <= 0) {
      vol = null;
      controles.target.set(b.x, yCible, b.z);
      sphTmp.set(rFin, phiFin, thetaFin);
      camera.position.copy(controles.target).add(vTmp.setFromSpherical(sphTmp));
      controles.update();
      notifier({ nom });
      return;
    }

    vol = {
      t: 0,
      duree,
      nom,
      cibleDep: controles.target.clone(),
      cibleFin: new THREE.Vector3(b.x, yCible, b.z),
      rDep,
      rFin,
      phiDep,
      phiFin,
      thetaDep,
      thetaFin,
    };
    notifier({ nom });
  }

  /** Revient en douceur à la vue panoramique complète de l'archipel. */
  function reinitialiser({ instantane = false } = {}) {
    const { cible, position } = vueGlobalePour(obtenirEchelle());
    const off = vTmp.set(position[0] - cible[0], position[1] - cible[1], position[2] - cible[2]);
    sphTmp.setFromVector3(off);
    idxInteret = -1;
    allerVers(cible, {
      distance: sphTmp.radius,
      azimut: sphTmp.theta,
      polaire: sphTmp.phi,
      duree: instantane ? 0 : 1.05,
      nom: 'Vue d’ensemble',
    });
  }

  /** Met à jour la portée max et la liste des points d'intérêt (lieux + volcan) quand l'état change. */
  function mettreAJourMonde({ lieux = [], volcan = null } = {}) {
    const E = obtenirEchelle();
    controles.maxDistance = Math.round(LIMITES_CAMERA.distanceMaxBase * (E / 3.4));
    pointsInteret = [];
    for (const l of lieux ?? []) {
      const y = Math.max(0.4, hauteurMonde(l.x * E, l.z * E));
      pointsInteret.push({
        nom: l.nom,
        rang: l.rang,
        x: l.x * E,
        y: y + 0.6,
        z: l.z * E,
        distance: l.rang === 'ville' ? 18 : l.rang === 'village' ? 16 : 13.5,
        polaire: 0.96,
      });
    }
    if (volcan) {
      pointsInteret.push({
        nom: 'Volcan',
        rang: 'volcan',
        x: volcan.x,
        y: Math.max(2, volcan.y * 0.72),
        z: volcan.z,
        distance: 26,
        polaire: 0.92,
      });
    }
    if (idxInteret >= pointsInteret.length) idxInteret = -1;
    notifier({ nom: '' });
  }

  /** Vole vers un lieu par son nom (clic sur un toponyme ou commande console). */
  function allerVersLieu(nom) {
    const idx = pointsInteret.findIndex((p) => p.nom === nom);
    if (idx < 0) return false;
    idxInteret = idx;
    const p = pointsInteret[idx];
    allerVers([p.x, p.y, p.z], { distance: p.distance, polaire: p.polaire, nom: p.nom });
    return true;
  }

  /** Enchaîne les lieux remarquables (villes, hameaux, volcan, puis vue d'ensemble). */
  function lieuSuivant() {
    if (!pointsInteret.length) {
      reinitialiser();
      return 'Vue d’ensemble';
    }
    idxInteret = (idxInteret + 1) % (pointsInteret.length + 1);
    if (idxInteret === pointsInteret.length) {
      reinitialiser();
      return 'Vue d’ensemble';
    }
    const p = pointsInteret[idxInteret];
    allerVers([p.x, p.y, p.z], { distance: p.distance, polaire: p.polaire, nom: p.nom });
    return p.nom;
  }

  /** Zoom relatif fluide (pour les boutons + / − et les raccourcis clavier). */
  function zoomer(facteur) {
    annulerVol();
    vTmp.copy(camera.position).sub(controles.target);
    const dist = vTmp.length();
    const cibleDist = clamp(dist * facteur, controles.minDistance, controles.maxDistance);
    allerVers([controles.target.x, controles.target.y, controles.target.z], {
      distance: cibleDist,
      duree: mouvementReduit ? 0 : 0.28,
    });
  }

  function basculerOrbite(valeur = !orbiteAuto) {
    orbiteAuto = Boolean(valeur) && !mouvementReduit;
    controles.autoRotate = orbiteAuto;
    notifier();
    return orbiteAuto;
  }

  // ---------- Interactions souris (double-clic → vol vers le point) & clavier ----------
  const onDebutControle = () => {
    annulerVol();
    if (orbiteAuto) basculerOrbite(false);
  };
  controles.addEventListener('start', onDebutControle);

  let posDown = null;
  const onPointerDown = (ev) => { posDown = [ev.clientX, ev.clientY]; };
  const onDblClick = (ev) => {
    if (ev.button !== 0) return;
    if (posDown && Math.hypot(ev.clientX - posDown[0], ev.clientY - posDown[1]) > 8) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    souris.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    souris.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(souris, camera);

    let pt = null;
    if (sol) {
      const hits = raycaster.intersectObject(sol, false);
      if (hits.length) pt = hits[0].point;
    }
    if (!pt) {
      const hitMer = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(planMer, hitMer)) pt = hitMer;
    }
    if (!pt) return;
    const distCourante = camera.position.distanceTo(controles.target);
    const distCible = clamp(distCourante * 0.48, 9.5, 28);
    allerVers([pt.x, Math.max(0.4, pt.y + 0.5), pt.z], { distance: distCible, polaire: 0.95 });
  };
  canvas?.addEventListener?.('pointerdown', onPointerDown);
  canvas?.addEventListener?.('dblclick', onDblClick);

  const CODES_MOUVEMENT = new Set([
    'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract',
    'ShiftLeft', 'ShiftRight',
  ]);
  const onKeyDown = (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || champActif()) return;
    if (ev.code === 'KeyR' || ev.code === 'Home') {
      ev.preventDefault();
      reinitialiser();
      return;
    }
    if (ev.code === 'KeyV') {
      ev.preventDefault();
      lieuSuivant();
      return;
    }
    if (CODES_MOUVEMENT.has(ev.code)) {
      if (ev.code.startsWith('Arrow')) ev.preventDefault();
      touches.add(ev.code);
      annulerVol();
      if (orbiteAuto) basculerOrbite(false);
    }
  };
  const onKeyUp = (ev) => { touches.delete(ev.code); };
  const onBlur = () => { touches.clear(); };
  const ecouteClavier = typeof window !== 'undefined' ? window : null;
  ecouteClavier?.addEventListener('keydown', onKeyDown);
  ecouteClavier?.addEventListener('keyup', onKeyUp);
  ecouteClavier?.addEventListener('blur', onBlur);

  // ---------- Pas de mise à jour (à chaque image) ----------
  function mettreAJour(dtBrut) {
    const dt = clamp(Number.isFinite(dtBrut) ? dtBrut : 1 / 60, 0.001, 0.08);

    // 1. Vol cinématique en cours
    if (vol) {
      vol.t += dt;
      const u = courbeVol(vol.t / vol.duree);
      controles.target.lerpVectors(vol.cibleDep, vol.cibleFin, u);
      const r = vol.rDep + (vol.rFin - vol.rDep) * u;
      const phi = vol.phiDep + (vol.phiFin - vol.phiDep) * u;
      const theta = vol.thetaDep + (vol.thetaFin - vol.thetaDep) * u;
      sphTmp.set(r, phi, theta);
      camera.position.copy(controles.target).add(vTmp.setFromSpherical(sphTmp));
      camera.lookAt(controles.target);
      if (vol.t >= vol.duree) {
        vol = null;
        controles.update();
      }
      return;
    }

    // 2. Pilotage clavier fluide avec inertie exponentielle (vitesse proportionnelle à l'altitude)
    const rapide = touches.has('ShiftLeft') || touches.has('ShiftRight') ? 2.2 : 1;
    const cmdAv = (touches.has('KeyW') || touches.has('ArrowUp') ? 1 : 0) - (touches.has('KeyS') || touches.has('ArrowDown') ? 1 : 0);
    const cmdDr = (touches.has('KeyD') || touches.has('ArrowRight') ? 1 : 0) - (touches.has('KeyA') || touches.has('ArrowLeft') ? 1 : 0);
    const cmdRot = (touches.has('KeyE') ? 1 : 0) - (touches.has('KeyQ') ? 1 : 0);
    const cmdZoom = (touches.has('Equal') || touches.has('NumpadAdd') ? 1 : 0) - (touches.has('Minus') || touches.has('NumpadSubtract') ? 1 : 0);

    const kLiss = 1 - Math.exp(-dt * 11);
    vel.av += (cmdAv * rapide - vel.av) * kLiss;
    vel.dr += (cmdDr * rapide - vel.dr) * kLiss;
    vel.rot += (cmdRot * rapide - vel.rot) * kLiss;
    vel.zoom += (cmdZoom * rapide - vel.zoom) * kLiss;

    const dist = camera.position.distanceTo(controles.target);
    // Adapte aussi la sensibilité de déplacement souris à la distance (précis en rue, véloce de haut)
    controles.panSpeed = clamp(0.7 + dist * 0.004, 0.75, 1.45);

    if (Math.abs(vel.av) > 1e-3 || Math.abs(vel.dr) > 1e-3) {
      camera.getWorldDirection(vAv);
      vAv.y = 0;
      if (vAv.lengthSq() > 1e-6) vAv.normalize();
      else vAv.set(0, 0, -1);
      vDr.set(-vAv.z, 0, vAv.x);
      const pas = Math.max(4.5, dist * 0.68) * dt;
      vTmp.set(0, 0, 0).addScaledVector(vAv, vel.av * pas).addScaledVector(vDr, vel.dr * pas);
      controles.target.add(vTmp);
      camera.position.add(vTmp);
    }
    if (Math.abs(vel.rot) > 1e-3) {
      vTmp.copy(camera.position).sub(controles.target);
      sphTmp.setFromVector3(vTmp);
      sphTmp.theta -= vel.rot * 1.05 * dt;
      camera.position.copy(controles.target).add(vTmp.setFromSpherical(sphTmp));
    }
    if (Math.abs(vel.zoom) > 1e-3) {
      vTmp.copy(camera.position).sub(controles.target);
      const rNouv = clamp(vTmp.length() * Math.exp(-vel.zoom * 1.15 * dt), controles.minDistance, controles.maxDistance);
      vTmp.setLength(rNouv);
      camera.position.copy(controles.target).add(vTmp);
    }

    controles.update();

    // 3. Clôture douce de l'archipel (garde toujours les îles à portée sans rotation parasite)
    const b = bornerCible(controles.target.x, controles.target.z, rayonNavigable());
    if (b.borne) {
      const dx = b.x - controles.target.x;
      const dz = b.z - controles.target.z;
      controles.target.x = b.x;
      controles.target.z = b.z;
      camera.position.x += dx;
      camera.position.z += dz;
    }

    // 4. Suivi doux de l'altitude du sol sous la cible (glisse au-dessus des collines et des baies)
    const yCibleSol = Math.max(0.35, Math.min(18, hauteurMonde(controles.target.x, controles.target.z) + 0.55));
    const dyCible = (yCibleSol - controles.target.y) * (1 - Math.exp(-dt * 4.0));
    if (Math.abs(dyCible) > 1e-4) {
      controles.target.y += dyCible;
      camera.position.y += dyCible;
    }

    // 5. Anti-collision relief/mer : la caméra reste toujours au-dessus du sol et des vagues
    const yPlancher = Math.max(LIMITES_CAMERA.gardeMer, hauteurMonde(camera.position.x, camera.position.z) + LIMITES_CAMERA.gardeSol);
    if (camera.position.y < yPlancher) {
      camera.position.y += (yPlancher - camera.position.y) * (1 - Math.exp(-dt * 18));
      if (camera.position.y < yPlancher - 0.15) camera.position.y = yPlancher - 0.15;
    }
    camera.lookAt(controles.target);
  }

  function detruire() {
    controles.removeEventListener('start', onDebutControle);
    canvas?.removeEventListener?.('pointerdown', onPointerDown);
    canvas?.removeEventListener?.('dblclick', onDblClick);
    ecouteClavier?.removeEventListener('keydown', onKeyDown);
    ecouteClavier?.removeEventListener('keyup', onKeyUp);
    ecouteClavier?.removeEventListener('blur', onBlur);
    touches.clear();
  }

  return {
    mettreAJour,
    mettreAJourMonde,
    allerVers,
    allerVersLieu,
    lieuSuivant,
    reinitialiser,
    zoomer,
    basculerOrbite,
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    etat: () => ({ orbiteAuto, nbLieux: pointsInteret.length, lieux: pointsInteret.map((p) => p.nom) }),
    detruire,
  };
}
