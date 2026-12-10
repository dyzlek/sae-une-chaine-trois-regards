// O3 · 4 modèles de phares low-poly (planche v2) avec système LOD (LOD0 détaillé proche / LOD1 léger au loin)
// et faisceaux volumétriques Fresnel façon Dredge.
// Chaque modèle fusionne ses pièces statiques en 1 seul InstancedMesh par niveau de LOD (zéro explosion de draw calls).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from './alea.js';
import { PLAFONDS, NOEUDS_VISUEL } from './decors.js';

const SEUIL_LOD0 = 80; // en-dessous : passe en LOD0 détaillé
const SEUIL_LOD1 = 88; // au-dessus  : passe en LOD1 léger (hystérésis anti-clignotement)

/** Prépare une géométrie (non-indexée, sans UV, teintée par vertexColors) pour mergeGeometries. */
function piece(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.attributes.uv) g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const col = new THREE.Color(hex);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.computeVertexNormals();
  return g;
}

function cylindre(rt, rb, h, seg, y, hex, rx = 0, ry = 0, x = 0, z = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return piece(g, hex);
}

function boite(w, h, d, x, y, z, hex, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return piece(g, hex);
}

function cone(r, h, seg, y, hex, ry = 0, x = 0, z = 0) {
  const g = new THREE.ConeGeometry(r, h, seg);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return piece(g, hex);
}

/** Ajoute une rambarde circulaire (anneau haut + potelets) autour d'une galerie. */
function rambardeCirculaire(r, yBase, seg, hex) {
  const out = [];
  const anneau = new THREE.TorusGeometry(r, 0.032, 5, seg);
  anneau.rotateX(Math.PI / 2);
  anneau.translate(0, yBase + 0.22, 0);
  out.push(piece(anneau, hex));
  const nbPotelets = Math.min(8, seg);
  for (let i = 0; i < nbPotelets; i++) {
    const a = (i / nbPotelets) * Math.PI * 2;
    out.push(cylindre(0.025, 0.025, 0.22, 4, yBase + 0.11, hex, 0, 0, Math.cos(a) * r, Math.sin(a) * r));
  }
  return out;
}

/** Ajoute une rambarde carrée (4 barres + 4 poteaux d'angle) autour d'une galerie carrée. */
function rambardeCarree(demi, yBase, hex) {
  const out = [];
  const l = demi * 2;
  out.push(boite(l, 0.045, 0.045, 0, yBase + 0.22, demi, hex));
  out.push(boite(l, 0.045, 0.045, 0, yBase + 0.22, -demi, hex));
  out.push(boite(0.045, 0.045, l, demi, yBase + 0.22, 0, hex));
  out.push(boite(0.045, 0.045, l, -demi, yBase + 0.22, 0, hex));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      out.push(boite(0.055, 0.22, 0.055, sx * demi, yBase + 0.11, sz * demi, hex));
    }
  }
  return out;
}

// ==================== 1. GÉOMÉTRIES DES 4 PHARES (LOD0 DÉTAILLÉ & LOD1 LÉGER) ====================

function construireModele1() {
  // Modèle 1 · Breton rond classique (noeud-a, Cyan #38BDF8)
  const cyan = NOEUDS_VISUEL['noeud-a'].couleur;
  const blanc = 0xf4f1ea;
  const pierre = 0x5c646d;
  const ardoise = 0x2d3644;

  const lod0 = mergeGeometries([
    cylindre(0.56, 0.60, 0.22, 8, 0.11, pierre), // socle pierre
    cylindre(0.30, 0.50, 2.25, 8, 1.34, blanc), // tour blanche
    cylindre(0.39, 0.44, 0.52, 8, 1.48, cyan), // bande Cyan
    boite(0.09, 0.18, 0.08, 0.36, 1.98, 0.0, ardoise), // petite fenêtre haute
    boite(0.09, 0.18, 0.08, -0.40, 1.45, 0.1, ardoise), // petite fenêtre médiane
    cylindre(0.46, 0.36, 0.16, 8, 2.52, pierre), // galerie circulaire
    ...rambardeCirculaire(0.43, 2.60, 8, ardoise),
    cone(0.38, 0.44, 8, 3.24, ardoise), // toit conique
    cylindre(0.025, 0.04, 0.22, 5, 3.52, ardoise), // pointe
  ]);

  const lod1 = mergeGeometries([
    cylindre(0.30, 0.52, 2.45, 6, 1.22, blanc),
    cylindre(0.39, 0.45, 0.55, 6, 1.45, cyan),
    cone(0.38, 0.46, 6, 3.22, ardoise),
  ]);

  return { lod0, lod1, yLanterne: 2.82, rLanterne: 0.25, facesLanterne: 8 };
}

function construireModele2() {
  // Modèle 2 · Bastion carré en pierre v2 (noeud-b, Ambre #FBBF24)
  const ambre = NOEUDS_VISUEL['noeud-b'].couleur;
  const pierreClaire = 0xe5dcc9;
  const socle = 0x5c636c;
  const ardoise = 0x2c3442;
  const rot45 = Math.PI / 4;

  const lod0 = mergeGeometries([
    boite(1.18, 0.16, 1.18, 0, 0.08, 0, socle), // socle carré
    boite(0.42, 0.14, 0.28, 0, 0.07, 0.66, socle), // petit perron frontal
    boite(0.28, 0.44, 0.14, 0, 0.38, 0.48, ardoise), // porte sombre en creux
    cylindre(0.48, 0.68, 2.05, 4, 1.18, pierreClaire, 0, rot45), // tour carrée effilée
    cylindre(0.58, 0.63, 0.46, 4, 1.28, ambre, 0, rot45), // bande Ambre
    boite(0.10, 0.22, 0.08, 0.05, 1.50, 0.41, ardoise), // meurtrière
    boite(0.96, 0.18, 0.96, 0, 2.28, 0, pierreClaire), // large galerie carrée
    ...rambardeCarree(0.45, 2.37, ardoise),
    boite(0.66, 0.12, 0.66, 0, 2.92, 0, ardoise), // gradin de toit
    cone(0.44, 0.36, 4, 3.16, ardoise, rot45), // toit pyramidal
    cylindre(0.02, 0.035, 0.34, 4, 3.48, ardoise), // pointe fine
  ]);

  const lod1 = mergeGeometries([
    cylindre(0.48, 0.68, 2.20, 4, 1.10, pierreClaire, 0, rot45),
    cylindre(0.58, 0.63, 0.48, 4, 1.25, ambre, 0, rot45),
    cone(0.50, 0.44, 4, 3.08, ardoise, rot45),
  ]);

  return { lod0, lod1, yLanterne: 2.62, rLanterne: 0.30, facesLanterne: 4, rotLanterne: rot45 };
}

function construireModele3() {
  // Modèle 3 · Hexagonal élancé à flèche (noeud-c, Violet #A78BFA)
  const violet = NOEUDS_VISUEL['noeud-c'].couleur;
  const blanc = 0xefeff4;
  const basalte = 0x353b44;
  const ardoise = 0x2b323f;

  const lod0 = mergeGeometries([
    cylindre(0.54, 0.60, 0.26, 6, 0.13, basalte), // socle basalte
    cylindre(0.46, 0.52, 0.16, 6, 0.34, basalte), // second gradin
    cylindre(0.25, 0.43, 2.55, 6, 1.68, blanc), // tour hexagonale élancée
    cylindre(0.36, 0.39, 0.36, 6, 1.18, violet), // anneau Violet bas
    cylindre(0.30, 0.33, 0.36, 6, 2.02, violet), // anneau Violet haut
    cylindre(0.38, 0.32, 0.18, 6, 2.98, violet), // collerette haute Violette
    cone(0.34, 0.86, 6, 3.96, ardoise), // haute flèche effilée
  ]);

  const lod1 = mergeGeometries([
    cylindre(0.26, 0.46, 2.90, 6, 1.45, blanc),
    cylindre(0.32, 0.36, 0.52, 6, 1.85, violet),
    cone(0.34, 0.86, 6, 3.92, ardoise),
  ]);

  return { lod0, lod1, yLanterne: 3.32, rLanterne: 0.23, facesLanterne: 6 };
}

function construireModele4() {
  // Modèle 4 · Phare-maison de gardien (variante côtière avec maisonnette en pierre + fenêtre chaude)
  const blanc = 0xf2efe8;
  const pierre = 0xd6cfc0;
  const socle = 0x5c636c;
  const ardoise = 0x2c3542;
  const fenetreChaude = 0xffd26a;

  const lod0 = mergeGeometries([
    cylindre(0.50, 0.54, 0.18, 8, 0.09, socle), // socle tour
    cylindre(0.27, 0.45, 2.05, 8, 1.20, blanc), // tour blanche
    boite(0.08, 0.18, 0.08, -0.37, 1.15, 0.08, ardoise), // fenêtre tour
    cylindre(0.42, 0.33, 0.14, 8, 2.28, socle), // galerie
    ...rambardeCirculaire(0.39, 2.35, 8, ardoise),
    cone(0.35, 0.42, 8, 2.98, ardoise), // toit conique
    // Petite maison de gardien accolée
    boite(0.76, 0.52, 0.64, 0.56, 0.26, 0.12, pierre),
    boite(0.84, 0.12, 0.72, 0.56, 0.56, 0.12, ardoise), // toit maison
    cone(0.52, 0.34, 4, 0.78, ardoise, Math.PI / 4, 0.56, 0.12), // comble ardoise
    boite(0.14, 0.32, 0.14, 0.78, 0.78, -0.04, pierre), // petite cheminée
    boite(0.16, 0.20, 0.06, 0.56, 0.28, 0.44, fenetreChaude), // fenêtre illuminée
  ]);

  const lod1 = mergeGeometries([
    cylindre(0.28, 0.46, 2.22, 6, 1.11, blanc),
    cone(0.35, 0.44, 6, 2.96, ardoise),
    boite(0.74, 0.54, 0.60, 0.54, 0.27, 0.12, pierre),
    boite(0.78, 0.16, 0.64, 0.54, 0.60, 0.12, ardoise),
  ]);

  return { lod0, lod1, yLanterne: 2.58, rLanterne: 0.23, facesLanterne: 8 };
}

// ==================== 2. FAISCEAU VOLUMÉTRIQUE FRESNEL (1 INSTANCEDMESH ADDITIF) ====================

function creerGeoFaisceau() {
  const longueur = 8.2;
  const rayon = 1.65;
  const geo = new THREE.ConeGeometry(rayon, longueur, 20, 1, true);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, longueur / 2);
  const pos = geo.attributes.position;
  const tAttr = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    tAttr[i] = clamp(pos.getZ(i) / longueur, 0, 1);
  }
  geo.setAttribute('aDist', new THREE.BufferAttribute(tAttr, 1));
  geo.computeVertexNormals();
  return geo;
}

function creerMatFaisceau() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aDist;
      varying float vDist;
      varying vec3 vNormV;
      varying vec3 vViewV;
      void main() {
        vDist = aDist;
        vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vNormV = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
        vViewV = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vDist;
      varying vec3 vNormV;
      varying vec3 vViewV;
      void main() {
        float bord = pow(abs(dot(normalize(vNormV), normalize(vViewV))), 1.65);
        float longFade = smoothstep(0.0, 0.06, vDist) * pow(1.0 - vDist, 1.75);
        float intensite = bord * longFade * 0.46;
        vec3 col = mix(vec3(1.0, 0.95, 0.78), vec3(1.0, 0.82, 0.48), vDist);
        gl_FragColor = vec4(col, intensite);
      }
    `,
  });
}

// ==================== 3. GESTIONNAIRE DE PHARES AVEC LOD PAR DISTANCE ====================

export function creerSystemePhares() {
  const groupe = new THREE.Group();
  const matCorps = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.8,
    metalness: 0.04,
  });
  const matLanterneAllumee = new THREE.MeshStandardMaterial({
    color: 0xfff4c2,
    emissive: 0xffd268,
    emissiveIntensity: 1.9,
    flatShading: true,
    roughness: 0.2,
  });
  const matLanterneEteinte = new THREE.MeshStandardMaterial({
    color: 0x485666,
    flatShading: true,
    roughness: 0.35,
    metalness: 0.2,
  });

  const defs = [construireModele1(), construireModele2(), construireModele3(), construireModele4()];
  const modeles = defs.map((def) => {
    const lod0 = new THREE.InstancedMesh(def.lod0, matCorps, PLAFONDS.phares);
    const lod1 = new THREE.InstancedMesh(def.lod1, matCorps, PLAFONDS.phares);
    lod0.castShadow = true;
    lod0.receiveShadow = true;
    lod1.castShadow = true;

    const geoLan = new THREE.CylinderGeometry(def.rLanterne, def.rLanterne, 0.46, def.facesLanterne);
    if (def.rotLanterne) geoLan.rotateY(def.rotLanterne);
    geoLan.translate(0, def.yLanterne, 0);
    const lanternesAllumees = new THREE.InstancedMesh(geoLan, matLanterneAllumee, PLAFONDS.phares);
    const lanternesEteintes = new THREE.InstancedMesh(geoLan, matLanterneEteinte, PLAFONDS.phares);

    for (const m of [lod0, lod1, lanternesAllumees, lanternesEteintes]) {
      m.count = 0;
      m.frustumCulled = false;
      groupe.add(m);
    }
    return { lod0, lod1, lanternesAllumees, lanternesEteintes, yLanterne: def.yLanterne };
  });

  const faisceaux = new THREE.InstancedMesh(creerGeoFaisceau(), creerMatFaisceau(), PLAFONDS.phares);
  faisceaux.renderOrder = 4;
  faisceaux.count = 0;
  faisceaux.frustumCulled = false;
  groupe.add(faisceaux);

  const dummy = new THREE.Object3D();
  const derniereCam = new THREE.Vector3(Infinity, Infinity, Infinity);
  let instances = [];
  let faisceauxActifs = [];
  let stats = { lod0: 0, lod1: 0, total: 0, allumes: 0 };

  function reconstruireMatricesLOD() {
    let nb0 = 0;
    let nb1 = 0;
    for (let mIdx = 0; mIdx < modeles.length; mIdx++) {
      const m = modeles[mIdx];
      let c0 = 0;
      let c1 = 0;
      for (let i = 0; i < instances.length; i++) {
        const p = instances[i];
        if (p.modele !== mIdx) continue;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.setScalar(1.05);
        dummy.updateMatrix();
        if (p.niveau === 0) {
          m.lod0.setMatrixAt(c0++, dummy.matrix);
          nb0++;
        } else {
          m.lod1.setMatrixAt(c1++, dummy.matrix);
          nb1++;
        }
      }
      m.lod0.count = c0;
      m.lod1.count = c1;
      m.lod0.instanceMatrix.needsUpdate = true;
      m.lod1.instanceMatrix.needsUpdate = true;
    }
    stats = { lod0: nb0, lod1: nb1, total: instances.length, allumes: faisceauxActifs.length };
  }

  /** Pose la liste des phares (4 modèles distincts, ~40 % allumés) et initialise leurs lanternes + LOD. */
  function poser(phares, echelleMonde, yTerrain, cameraPos) {
    instances = [];
    faisceauxActifs = [];

    for (let i = 0; i < phares.length; i++) {
      const p = phares[i];
      const wx = p.x * echelleMonde;
      const wy = yTerrain(p.x, p.z) - 0.14;
      const wz = p.z * echelleMonde;
      // Modèles 0/1/2 suivent noeud-a/b/c ; ~1 phare sur 4 adopte le modèle 3 (maison de gardien)
      let modeleIdx = p.noeud === 'noeud-a' ? 0 : (p.noeud === 'noeud-b' ? 1 : 2);
      if (i > 0 && i % 4 === 3) modeleIdx = 3;
      const allume = i === 0 || (i * 5 + Math.round(p.rot * 10)) % 5 < 2;
      const dist = cameraPos ? Math.hypot(cameraPos.x - wx, cameraPos.y - wy, cameraPos.z - wz) : 100;
      const niveau = dist < SEUIL_LOD0 ? 0 : 1;

      instances.push({ x: wx, y: wy, z: wz, rot: p.rot, modele: modeleIdx, allume, niveau });
      if (allume) {
        faisceauxActifs.push({
          x: wx,
          y: wy + modeles[modeleIdx].yLanterne * 1.05,
          z: wz,
          phase: p.rot + i * 1.15,
          vitesse: 0.45 + (i % 3) * 0.15,
        });
      }
    }

    // Lanternes (fixes par phare, indépendantes du LOD)
    for (let mIdx = 0; mIdx < modeles.length; mIdx++) {
      const m = modeles[mIdx];
      let cAll = 0;
      let cEt = 0;
      for (let i = 0; i < instances.length; i++) {
        const p = instances[i];
        if (p.modele !== mIdx) continue;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.setScalar(1.05);
        dummy.updateMatrix();
        if (p.allume) m.lanternesAllumees.setMatrixAt(cAll++, dummy.matrix);
        else m.lanternesEteintes.setMatrixAt(cEt++, dummy.matrix);
      }
      m.lanternesAllumees.count = cAll;
      m.lanternesEteintes.count = cEt;
      m.lanternesAllumees.instanceMatrix.needsUpdate = true;
      m.lanternesEteintes.instanceMatrix.needsUpdate = true;
    }

    faisceaux.count = faisceauxActifs.length;
    if (cameraPos) derniereCam.copy(cameraPos);
    reconstruireMatricesLOD();
  }

  /** Met à jour le LOD0/LOD1 de chaque phare selon sa distance à la caméra (avec hystérésis). */
  function mettreAJourLOD(cameraPos) {
    if (!instances.length) return;
    if (derniereCam.distanceToSquared(cameraPos) < 0.25) return;
    derniereCam.copy(cameraPos);

    let change = false;
    for (let i = 0; i < instances.length; i++) {
      const p = instances[i];
      const d = Math.hypot(cameraPos.x - p.x, cameraPos.y - p.y, cameraPos.z - p.z);
      if (p.niveau === 1 && d < SEUIL_LOD0) {
        p.niveau = 0;
        change = true;
      } else if (p.niveau === 0 && d > SEUIL_LOD1) {
        p.niveau = 1;
        change = true;
      }
    }
    if (change) reconstruireMatricesLOD();
  }

  function animerFaisceaux(temps) {
    if (!faisceauxActifs.length) return;
    for (let i = 0; i < faisceauxActifs.length; i++) {
      const f = faisceauxActifs[i];
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0.06, temps * f.vitesse + f.phase, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      faisceaux.setMatrixAt(i, dummy.matrix);
    }
    faisceaux.instanceMatrix.needsUpdate = true;
  }

  return {
    groupe,
    poser,
    mettreAJourLOD,
    animerFaisceaux,
    statsLOD: () => ({ ...stats }),
  };
}
