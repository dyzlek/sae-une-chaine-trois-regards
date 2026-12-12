// O3 · 4 modèles de phares low-poly (planche v2) avec système LOD à 3 niveaux :
//   - LOD0 (< 40 u)   : modèle héros très détaillé (contreforts, marches, portes, fenêtres encadrées, corbeaux, double rambarde, montants de lanterne, maisonnette complète)
//   - LOD1 (40–84 u)  : modèle intermédiaire propre (tour, bande, galerie, toit, bloc maisonnette)
//   - LOD2 (> 84 u)   : silhouette ultra-légère (3 primitives, budget triangles minimal au loin)
// Chaque modèle fusionne ses pièces statiques en 1 seul InstancedMesh par niveau de LOD (zéro explosion de draw calls).

import * as THREE from 'three';
import { niveauxVisibles, niveauDominant, materiauFondu } from './fondu-lod.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from './alea.js';
import { PLAFONDS, NOEUDS_VISUEL } from './decors.js';

// Seuils avec hystérésis calibrés pour rendre les transitions quasi imperceptibles
// (les micro-détails disparaissent uniquement quand ils deviennent sous-pixellaires)
/** Bandes de fondu (distance caméra, u) : LOD0 ↔ LOD1 puis LOD1 ↔ LOD2 (fondu-lod.js). */
export const BANDES_PHARES = { bande1: [48, 64], bande2: [94, 116] };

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

function boite(w, h, d, x, y, z, hex, ry = 0, rz = 0, rx = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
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

function sphere(r, x, y, z, hex) {
  const g = new THREE.IcosahedronGeometry(r, 0);
  g.translate(x, y, z);
  return piece(g, hex);
}

/** Prisme triangulaire horizontal (vrai toit à 2 pentes pour la maisonnette de gardien). */
function toitDeuxPentes(longueurX, largeurZ, hauteur, x, yBase, z, hex) {
  const shape = new THREE.Shape();
  shape.moveTo(-largeurZ / 2, 0);
  shape.lineTo(largeurZ / 2, 0);
  shape.lineTo(0, hauteur);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: longueurX, bevelEnabled: false });
  g.rotateY(Math.PI / 2);
  g.translate(x - longueurX / 2, yBase, z);
  return piece(g, hex);
}

/** Simple anneau de rambarde pour LOD1 (garde la silhouette sans masquer la lanterne). */
function anneauSimple(r, y, seg, hex) {
  const g = new THREE.TorusGeometry(r, 0.030, 4, seg);
  g.rotateX(Math.PI / 2);
  g.translate(0, y, 0);
  return piece(g, hex);
}

/** Rambarde circulaire détaillée (double lisse + potelets). */
function rambardeCirculaireDetaillee(r, yBase, seg, hex) {
  const out = [];
  for (const dy of [0.11, 0.22]) {
    const anneau = new THREE.TorusGeometry(r, dy === 0.22 ? 0.026 : 0.016, 4, seg);
    anneau.rotateX(Math.PI / 2);
    anneau.translate(0, yBase + dy, 0);
    out.push(piece(anneau, hex));
  }
  const nbPotelets = Math.min(10, seg);
  for (let i = 0; i < nbPotelets; i++) {
    const a = (i / nbPotelets) * Math.PI * 2;
    out.push(cylindre(0.022, 0.022, 0.23, 4, yBase + 0.115, hex, 0, 0, Math.cos(a) * r, Math.sin(a) * r));
  }
  return out;
}

/** Rambarde carrée détaillée (double lisse + 8 poteaux). */
function rambardeCarreeDetaillee(demi, yBase, hex) {
  const out = [];
  const l = demi * 2;
  for (const dy of [0.11, 0.22]) {
    const ep = dy === 0.22 ? 0.042 : 0.026;
    out.push(boite(l, ep, ep, 0, yBase + dy, demi, hex));
    out.push(boite(l, ep, ep, 0, yBase + dy, -demi, hex));
    out.push(boite(ep, ep, l, demi, yBase + dy, 0, hex));
    out.push(boite(ep, ep, l, -demi, yBase + dy, 0, hex));
  }
  const coords = [
    [-demi, -demi], [0, -demi], [demi, -demi],
    [demi, 0], [demi, demi], [0, demi],
    [-demi, demi], [-demi, 0],
  ];
  for (const [px, pz] of coords) {
    out.push(boite(0.048, 0.23, 0.048, px, yBase + 0.115, pz, hex));
  }
  return out;
}

/** Corbeaux en pierre soutenant une galerie circulaire ou polygonale. */
function corbeauxCirculaires(r, yBase, nb, hex) {
  const out = [];
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2;
    out.push(boite(0.065, 0.14, 0.12, Math.cos(a) * r, yBase, Math.sin(a) * r, hex, -a + Math.PI / 2));
  }
  return out;
}

/** Montants métalliques verticaux autour de la vitre de la lanterne (mullions). */
function montantsLanterne(r, yCentre, h, nb, hex, rotOffset = 0) {
  const out = [];
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rotOffset;
    out.push(cylindre(0.018, 0.018, h, 4, yCentre, hex, 0, 0, Math.cos(a) * r, Math.sin(a) * r));
  }
  return out;
}

/** Fenêtre encadrée avec pierre d'appui et vitre. */
function fenetreCadree(rSurface, angle, y, w, h, hexCadre, hexVitre) {
  const out = [];
  const nx = Math.sin(angle);
  const nz = Math.cos(angle);
  // Encadrement en pierre
  out.push(boite(w + 0.06, h + 0.06, 0.06, nx * rSurface, y, nz * rSurface, hexCadre, angle));
  // Vitre légèrement en relief devant le cadre
  out.push(boite(w, h, 0.04, nx * (rSurface + 0.025), y, nz * (rSurface + 0.025), hexVitre, angle));
  // Appui de fenêtre (rebord bas)
  out.push(boite(w + 0.10, 0.04, 0.09, nx * (rSurface + 0.025), y - h / 2 - 0.03, nz * (rSurface + 0.025), hexCadre, angle));
  return out;
}

/** Porte d'entrée en bois encadrée de pierre avec perron 2 marches. */
function porteAvecPerron(rSurface, angle, ySol, hexBois, hexCadre, hexPierre) {
  const out = [];
  const nx = Math.sin(angle);
  const nz = Math.cos(angle);
  // Cadre pierre + linteau
  out.push(boite(0.30, 0.48, 0.10, nx * rSurface, ySol + 0.24, nz * rSurface, hexCadre, angle));
  out.push(boite(0.36, 0.07, 0.14, nx * (rSurface + 0.02), ySol + 0.49, nz * (rSurface + 0.02), hexCadre, angle));
  // Vantail bois
  out.push(boite(0.22, 0.42, 0.08, nx * (rSurface + 0.03), ySol + 0.22, nz * (rSurface + 0.03), hexBois, angle));
  // 2 marches de perron
  out.push(boite(0.38, 0.10, 0.18, nx * (rSurface + 0.12), ySol + 0.05, nz * (rSurface + 0.12), hexPierre, angle));
  out.push(boite(0.42, 0.06, 0.26, nx * (rSurface + 0.18), ySol + 0.03, nz * (rSurface + 0.18), hexPierre, angle));
  return out;
}

// ==================== 1. GÉOMÉTRIES DES 4 PHARES (LOD0 HÉROS · LOD1 MOYEN · LOD2 LOIN) ====================

function construireModele1() {
  // Modèle 1 · Phare breton rond classique (noeud-a, Cyan #38BDF8)
  const cyan = NOEUDS_VISUEL['noeud-a'].couleur;
  const blanc = 0xf4f1ea;
  const pierre = 0x626b75;
  const pierreClaire = 0x8b939c;
  const ardoise = 0x2a3342;
  const bois = 0x6b462b;
  const or = 0xe8b948;

  const lod0 = mergeGeometries([
    // Jupe de fondation ancrée dans le sol (impossible de flotter même en bord de pente)
    cylindre(0.68, 0.74, 0.55, 12, -0.27, pierre),
    // Double socle pierre + 4 contreforts bas
    cylindre(0.62, 0.68, 0.16, 12, 0.08, pierre),
    cylindre(0.54, 0.60, 0.16, 12, 0.24, pierreClaire),
    ...porteAvecPerron(0.49, 0, 0.18, bois, pierre, pierreClaire),
    // Fût 12 côtés + bande Cyan encadrée + moulures
    cylindre(0.31, 0.51, 2.20, 12, 1.40, blanc),
    cylindre(0.43, 0.45, 0.06, 12, 1.18, ardoise),
    cylindre(0.39, 0.44, 0.48, 12, 1.46, cyan),
    cylindre(0.38, 0.40, 0.06, 12, 1.72, ardoise),
    cylindre(0.36, 0.34, 0.07, 12, 2.34, pierreClaire),
    // 3 fenêtres encadrées en spirale
    ...fenetreCadree(0.43, 1.1, 1.10, 0.10, 0.18, pierreClaire, ardoise),
    ...fenetreCadree(0.38, 3.2, 1.68, 0.10, 0.18, pierreClaire, ardoise),
    ...fenetreCadree(0.34, 5.1, 2.12, 0.09, 0.16, pierreClaire, ardoise),
    // Corbeaux + galerie circulaire + double rambarde
    ...corbeauxCirculaires(0.39, 2.42, 8, pierre),
    cylindre(0.48, 0.42, 0.12, 12, 2.52, pierreClaire),
    cylindre(0.49, 0.49, 0.04, 12, 2.59, pierre),
    ...rambardeCirculaireDetaillee(0.45, 2.61, 12, ardoise),
    // Montants de lanterne + coupole ardoise 2 étages + boule dorée + paratonnerre
    ...montantsLanterne(0.265, 2.83, 0.46, 6, ardoise),
    cylindre(0.36, 0.39, 0.07, 12, 3.08, ardoise),
    cone(0.37, 0.38, 12, 3.30, ardoise),
    sphere(0.065, 0, 3.50, 0, or),
    cylindre(0.016, 0.028, 0.24, 5, 3.64, ardoise),
  ]);

  const lod1 = mergeGeometries([
    cylindre(0.60, 0.66, 0.24, 8, 0.12, pierre),
    cylindre(0.31, 0.51, 2.24, 8, 1.38, blanc),
    cylindre(0.39, 0.44, 0.50, 8, 1.46, cyan),
    cylindre(0.48, 0.40, 0.15, 8, 2.52, pierreClaire),
    anneauSimple(0.45, 2.79, 8, ardoise), // rambarde simplifiée (laisse voir la lanterne)
    cone(0.38, 0.44, 8, 3.28, ardoise),
    cylindre(0.02, 0.03, 0.24, 4, 3.60, ardoise),
  ]);

  const lod2 = mergeGeometries([
    cylindre(0.58, 0.64, 0.24, 6, 0.12, pierre),
    cylindre(0.31, 0.51, 2.34, 6, 1.40, blanc),
    cylindre(0.39, 0.44, 0.52, 6, 1.46, cyan),
    cylindre(0.46, 0.40, 0.18, 6, 2.56, ardoise),
    cone(0.38, 0.46, 6, 3.28, ardoise),
  ]);

  return { lod0, lod1, lod2, yLanterne: 2.83, rLanterne: 0.25, facesLanterne: 10 };
}

function construireModele2() {
  // Modèle 2 · Bastion carré en pierre claire v2 (noeud-b, Ambre #FBBF24)
  const ambre = NOEUDS_VISUEL['noeud-b'].couleur;
  const pierreClaire = 0xe7decb;
  const pierreChaude = 0xd2c6ae;
  const socle = 0x5c646e;
  const ardoise = 0x2a3240;
  const bois = 0x624028;
  const or = 0xe8b948;
  const rot45 = Math.PI / 4;

  // Chaînages d'angle + contreforts aux 4 coins
  const coins = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      // Contrefort d'angle en bas
      coins.push(boite(0.22, 0.52, 0.22, sx * 0.46, 0.34, sz * 0.46, socle));
      // Pierres d'angle en relief le long du fût
      for (const yq of [0.78, 1.12, 1.56, 1.92]) {
        const d = 0.45 - (yq - 0.5) * 0.065;
        coins.push(boite(0.11, 0.15, 0.11, sx * d, yq, sz * d, pierreChaude));
      }
    }
  }
  // Corbeaux sous la galerie carrée
  const corbeaux = [];
  for (const offset of [-0.26, 0, 0.26]) {
    corbeaux.push(boite(0.10, 0.14, 0.14, offset, 2.15, 0.40, socle));
    corbeaux.push(boite(0.10, 0.14, 0.14, offset, 2.15, -0.40, socle));
    corbeaux.push(boite(0.14, 0.14, 0.10, 0.40, 2.15, offset, socle));
    corbeaux.push(boite(0.14, 0.14, 0.10, -0.40, 2.15, offset, socle));
  }

  const lod0 = mergeGeometries([
    // Jupe de fondation carrée ancrée dans le sol
    boite(1.30, 0.55, 1.30, 0, -0.27, 0, socle),
    // Socle carré à 2 gradins + escalier 3 marches + porte encastrée
    boite(1.26, 0.14, 1.26, 0, 0.07, 0, socle),
    boite(1.10, 0.14, 1.10, 0, 0.21, 0, pierreChaude),
    ...porteAvecPerron(0.46, 0, 0.16, bois, socle, pierreChaude),
    ...coins,
    // Tour carrée effilée + bande Ambre + corniche
    cylindre(0.47, 0.67, 2.02, 4, 1.22, pierreClaire, 0, rot45),
    cylindre(0.57, 0.62, 0.44, 4, 1.30, ambre, 0, rot45),
    boite(0.76, 0.07, 0.76, 0, 2.06, 0, pierreChaude),
    // 2 fenêtres encadrées sur deux façades
    ...fenetreCadree(0.41, 0, 1.62, 0.11, 0.22, socle, ardoise),
    ...fenetreCadree(0.41, Math.PI / 2, 1.28, 0.11, 0.22, socle, ardoise),
    // Galerie carrée en surplomb + corbeaux + double rambarde
    ...corbeaux,
    boite(1.00, 0.14, 1.00, 0, 2.28, 0, pierreClaire),
    boite(1.04, 0.05, 1.04, 0, 2.36, 0, socle),
    ...rambardeCarreeDetaillee(0.47, 2.38, ardoise),
    // Montants de lanterne + toit pyramidal à 3 gradins + boule dorée + pointe
    ...montantsLanterne(0.31, 2.63, 0.46, 4, ardoise, rot45),
    boite(0.76, 0.09, 0.76, 0, 2.90, 0, ardoise),
    boite(0.62, 0.09, 0.62, 0, 2.99, 0, ardoise),
    cone(0.42, 0.34, 4, 3.20, ardoise, rot45),
    sphere(0.06, 0, 3.39, 0, or),
    cylindre(0.016, 0.028, 0.30, 4, 3.56, ardoise),
  ]);

  const lod1 = mergeGeometries([
    boite(1.24, 0.22, 1.24, 0, 0.11, 0, socle),
    cylindre(0.47, 0.67, 2.04, 4, 1.22, pierreClaire, 0, rot45),
    cylindre(0.57, 0.62, 0.44, 4, 1.30, ambre, 0, rot45),
    boite(1.00, 0.16, 1.00, 0, 2.28, 0, pierreClaire),
    boite(0.98, 0.05, 0.98, 0, 2.38, 0, ardoise), // bordure galerie (laisse voir la lanterne)
    boite(0.72, 0.12, 0.72, 0, 2.94, 0, ardoise),
    cone(0.44, 0.36, 4, 3.18, ardoise, rot45),
    cylindre(0.018, 0.028, 0.30, 4, 3.52, ardoise),
  ]);

  const lod2 = mergeGeometries([
    boite(1.20, 0.22, 1.20, 0, 0.11, 0, socle),
    cylindre(0.47, 0.67, 2.12, 4, 1.24, pierreClaire, 0, rot45),
    cylindre(0.57, 0.62, 0.46, 4, 1.30, ambre, 0, rot45),
    boite(0.98, 0.22, 0.98, 0, 2.34, 0, pierreClaire),
    cone(0.48, 0.46, 4, 3.16, ardoise, rot45),
  ]);

  return { lod0, lod1, lod2, yLanterne: 2.63, rLanterne: 0.30, facesLanterne: 4, rotLanterne: rot45 };
}

function construireModele3() {
  // Modèle 3 · Flèche hexagonale élancée (noeud-c, Violet #A78BFA)
  const violet = NOEUDS_VISUEL['noeud-c'].couleur;
  const blanc = 0xf0f0f6;
  const basalte = 0x353c46;
  const pierre = 0x5d6572;
  const ardoise = 0x282f3c;
  const bois = 0x4c372a;
  const or = 0xe8b948;

  // 6 contreforts verticaux à la base hexagonale
  const contreforts = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    contreforts.push(boite(0.08, 0.56, 0.14, Math.cos(a) * 0.46, 0.46, Math.sin(a) * 0.46, basalte, -a + Math.PI / 2));
  }

  const lod0 = mergeGeometries([
    // Jupe de fondation hexagonale ancrée dans le sol
    cylindre(0.64, 0.70, 0.55, 6, -0.27, basalte),
    // Double socle basalte + 6 arêtes de renfort + porte
    cylindre(0.58, 0.64, 0.22, 6, 0.11, basalte),
    cylindre(0.49, 0.55, 0.16, 6, 0.30, pierre),
    ...contreforts,
    ...porteAvecPerron(0.44, 0, 0.18, bois, basalte, pierre),
    // Fût hexagonal élancé + double anneau Violet + moulures
    cylindre(0.25, 0.43, 2.58, 6, 1.66, blanc),
    cylindre(0.365, 0.395, 0.34, 6, 1.18, violet),
    cylindre(0.33, 0.35, 0.06, 6, 1.62, pierre),
    cylindre(0.305, 0.335, 0.34, 6, 2.02, violet),
    // 3 meurtrières verticales encadrées
    ...fenetreCadree(0.34, 1.05, 1.58, 0.08, 0.22, pierre, ardoise),
    ...fenetreCadree(0.29, 3.15, 2.42, 0.08, 0.20, pierre, ardoise),
    ...fenetreCadree(0.37, 5.20, 0.92, 0.08, 0.22, pierre, ardoise),
    // Consoles + galerie hexagonale + double rambarde
    ...corbeauxCirculaires(0.32, 2.88, 6, basalte),
    cylindre(0.42, 0.34, 0.14, 6, 2.98, violet),
    cylindre(0.43, 0.43, 0.04, 6, 3.06, basalte),
    ...rambardeCirculaireDetaillee(0.39, 3.08, 6, ardoise),
    // Montants de lanterne + flèche hexagonale effilée à 2 niveaux + boule dorée + aiguille
    ...montantsLanterne(0.245, 3.33, 0.46, 6, ardoise),
    cylindre(0.32, 0.35, 0.08, 6, 3.58, ardoise),
    cone(0.34, 0.52, 6, 3.86, ardoise),
    cylindre(0.14, 0.18, 0.08, 6, 4.02, violet),
    cone(0.15, 0.44, 6, 4.28, ardoise),
    sphere(0.055, 0, 4.52, 0, or),
    cylindre(0.012, 0.022, 0.24, 5, 4.66, ardoise),
  ]);

  const lod1 = mergeGeometries([
    cylindre(0.56, 0.62, 0.30, 6, 0.15, basalte),
    cylindre(0.25, 0.43, 2.60, 6, 1.66, blanc),
    cylindre(0.365, 0.395, 0.34, 6, 1.18, violet),
    cylindre(0.305, 0.335, 0.34, 6, 2.02, violet),
    cylindre(0.42, 0.34, 0.16, 6, 2.98, violet),
    anneauSimple(0.39, 3.26, 6, ardoise), // rambarde simplifiée (laisse voir la lanterne)
    cone(0.34, 0.56, 6, 3.88, ardoise),
    cylindre(0.14, 0.18, 0.08, 6, 4.02, violet),
    cone(0.15, 0.46, 6, 4.28, ardoise),
  ]);

  const lod2 = mergeGeometries([
    cylindre(0.54, 0.60, 0.30, 6, 0.15, basalte), // garde le même socle sombre !
    cylindre(0.25, 0.43, 2.66, 6, 1.66, blanc),
    cylindre(0.365, 0.395, 0.34, 6, 1.18, violet), // garde les 2 bandes violettes !
    cylindre(0.305, 0.335, 0.34, 6, 2.02, violet),
    cylindre(0.40, 0.34, 0.16, 6, 2.98, violet),
    cone(0.34, 0.96, 6, 4.06, ardoise),
  ]);

  return { lod0, lod1, lod2, yLanterne: 3.33, rLanterne: 0.23, facesLanterne: 6 };
}

function construireModele4() {
  // Modèle 4 · Phare & Maisonnette de gardien (variante côtière riche)
  const blanc = 0xf4f0e8;
  const brique = 0xc8553d; // bande côtière terracotta chaleureuse
  const pierre = 0xd9d1c2;
  const pierreSombre = 0x5c646d;
  const pierreClaire = 0x8d959e;
  const ardoise = 0x2b3442;
  const bois = 0x6b472c;
  const fenetreChaude = 0xffd56e;
  const or = 0xe8b948;

  const lod0 = mergeGeometries([
    // --- Fondations ancrées dans la roche (tour + maisonnette + muret) ---
    cylindre(0.62, 0.68, 0.55, 12, -0.27, pierreSombre),
    boite(0.90, 0.55, 0.74, 0.64, -0.27, 0.08, pierreSombre),
    boite(0.56, 0.45, 0.10, 0.84, -0.22, 0.62, pierreSombre),
    // --- Tour principale ---
    cylindre(0.56, 0.62, 0.16, 12, 0.08, pierreSombre),
    cylindre(0.48, 0.54, 0.14, 12, 0.23, pierreClaire),
    cylindre(0.28, 0.46, 2.02, 12, 1.28, blanc),
    cylindre(0.35, 0.39, 0.34, 12, 1.48, brique), // bande terracotta
    cylindre(0.33, 0.31, 0.06, 12, 2.15, pierreClaire),
    // 2 fenêtres encadrées sur la tour
    ...fenetreCadree(0.39, -1.5, 1.12, 0.10, 0.18, pierreClaire, ardoise),
    ...fenetreCadree(0.33, 0.4, 1.88, 0.09, 0.16, pierreClaire, ardoise),
    // Corbeaux + galerie + double rambarde
    ...corbeauxCirculaires(0.36, 2.22, 8, pierreSombre),
    cylindre(0.44, 0.38, 0.11, 12, 2.31, pierreClaire),
    cylindre(0.45, 0.45, 0.04, 12, 2.38, pierreSombre),
    ...rambardeCirculaireDetaillee(0.41, 2.40, 12, ardoise),
    // Montants de lanterne + toit conique à rebord + boule dorée + paratonnerre
    ...montantsLanterne(0.245, 2.61, 0.44, 6, ardoise),
    cylindre(0.33, 0.36, 0.07, 12, 2.85, ardoise),
    cone(0.35, 0.38, 12, 3.06, ardoise),
    sphere(0.06, 0, 3.26, 0, or),
    cylindre(0.015, 0.025, 0.22, 5, 3.39, ardoise),

    // --- Maisonnette de gardien accolée ---
    // Soubassement pierre sombre + corps pierre claire
    boite(0.88, 0.14, 0.72, 0.64, 0.07, 0.08, pierreSombre),
    boite(0.82, 0.50, 0.66, 0.64, 0.39, 0.08, pierre),
    // Pierres d'angle aux coins extérieurs
    boite(0.09, 0.50, 0.09, 1.04, 0.39, 0.40, pierreClaire),
    boite(0.09, 0.50, 0.09, 1.04, 0.39, -0.24, pierreClaire),
    // Vrai toit à 2 pentes débordantes en ardoise + faîtage
    toitDeuxPentes(0.96, 0.80, 0.36, 0.64, 0.63, 0.08, ardoise),
    boite(0.98, 0.045, 0.06, 0.64, 0.99, 0.08, pierreSombre),
    // Cheminée en pierre + chapeau ardoise
    boite(0.15, 0.36, 0.15, 0.86, 0.94, -0.10, pierreSombre),
    boite(0.20, 0.05, 0.20, 0.86, 1.13, -0.10, ardoise),
    // Porte bois + auvent + seuil sur façade avant
    boite(0.20, 0.34, 0.05, 0.48, 0.28, 0.42, bois),
    boite(0.26, 0.05, 0.12, 0.48, 0.48, 0.46, ardoise),
    boite(0.26, 0.06, 0.14, 0.48, 0.08, 0.48, pierreClaire),
    // 2 fenêtres chaudes lumineuses avec cadres bois & appuis
    boite(0.22, 0.22, 0.05, 0.82, 0.37, 0.415, bois),
    boite(0.16, 0.16, 0.06, 0.82, 0.37, 0.425, fenetreChaude),
    boite(0.25, 0.04, 0.08, 0.82, 0.25, 0.44, pierreClaire),
    boite(0.05, 0.22, 0.22, 1.055, 0.37, 0.08, bois),
    boite(0.06, 0.16, 0.16, 1.065, 0.37, 0.08, fenetreChaude),
    // Petit muret côtier en pierre à l'avant
    boite(0.54, 0.14, 0.08, 0.84, 0.07, 0.62, pierreSombre),
    boite(0.56, 0.04, 0.10, 0.84, 0.15, 0.62, pierreClaire),
  ]);

  const lod1 = mergeGeometries([
    cylindre(0.54, 0.60, 0.50, 8, -0.02, pierreSombre),
    cylindre(0.28, 0.46, 2.04, 8, 1.28, blanc),
    cylindre(0.35, 0.39, 0.34, 8, 1.48, brique),
    cylindre(0.44, 0.38, 0.14, 8, 2.32, pierreClaire),
    anneauSimple(0.41, 2.58, 8, ardoise),
    cone(0.35, 0.40, 8, 3.06, ardoise),
    boite(0.86, 0.35, 0.68, 0.64, -0.17, 0.08, pierreSombre),
    boite(0.84, 0.56, 0.66, 0.64, 0.32, 0.08, pierre),
    toitDeuxPentes(0.94, 0.78, 0.34, 0.64, 0.60, 0.08, ardoise),
  ]);

  const lod2 = mergeGeometries([
    cylindre(0.52, 0.58, 0.46, 6, -0.02, pierreSombre),
    cylindre(0.28, 0.46, 2.12, 6, 1.28, blanc),
    cylindre(0.35, 0.39, 0.36, 6, 1.48, brique),
    cone(0.35, 0.42, 6, 3.06, ardoise),
    boite(0.82, 0.32, 0.64, 0.64, -0.15, 0.08, pierreSombre),
    boite(0.82, 0.54, 0.64, 0.64, 0.30, 0.08, pierre),
    boite(0.88, 0.22, 0.70, 0.64, 0.68, 0.08, ardoise),
  ]);

  return { lod0, lod1, lod2, yLanterne: 2.61, rLanterne: 0.23, facesLanterne: 10 };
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

// ==================== 3. GESTIONNAIRE DE PHARES AVEC LOD 3 NIVEAUX PAR DISTANCE ====================


export function creerSystemePhares() {
  const groupe = new THREE.Group();
  const matCorps = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.78,
    metalness: 0.05,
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

  const matsCorps = [0, 1, 2].map((n) => materiauFondu(matCorps, n, BANDES_PHARES));
  const defs = [construireModele1(), construireModele2(), construireModele3(), construireModele4()];
  const modeles = defs.map((def) => {
    const lod0 = new THREE.InstancedMesh(def.lod0, matsCorps[0], PLAFONDS.phares);
    const lod1 = new THREE.InstancedMesh(def.lod1, matsCorps[1], PLAFONDS.phares);
    const lod2 = new THREE.InstancedMesh(def.lod2, matsCorps[2], PLAFONDS.phares);
    lod0.castShadow = true;
    lod0.receiveShadow = true;
    lod1.castShadow = true;
    lod1.receiveShadow = true;
    lod2.castShadow = true;
    lod0.userData.niveau = 0;
    lod1.userData.niveau = 1;
    lod2.userData.niveau = 2;

    const geoLan = new THREE.CylinderGeometry(def.rLanterne, def.rLanterne, 0.44, def.facesLanterne);
    if (def.rotLanterne) geoLan.rotateY(def.rotLanterne);
    geoLan.translate(0, def.yLanterne, 0);
    const lanternesAllumees = new THREE.InstancedMesh(geoLan, matLanterneAllumee, PLAFONDS.phares);
    const lanternesEteintes = new THREE.InstancedMesh(geoLan, matLanterneEteinte, PLAFONDS.phares);

    lanternesAllumees.userData.detail = 'lanternes';
    lanternesEteintes.userData.detail = 'lanternes';
    for (const m of [lod0, lod1, lod2, lanternesAllumees, lanternesEteintes]) {
      m.count = 0;
      m.frustumCulled = false;
      groupe.add(m);
    }
    return { lod0, lod1, lod2, lanternesAllumees, lanternesEteintes, yLanterne: def.yLanterne };
  });

  const faisceaux = new THREE.InstancedMesh(creerGeoFaisceau(), creerMatFaisceau(), PLAFONDS.phares);
  faisceaux.renderOrder = 4;
  faisceaux.count = 0;
  faisceaux.frustumCulled = false;
  faisceaux.userData.detail = 'faisceaux';
  groupe.add(faisceaux);

  const dummy = new THREE.Object3D();
  const derniereCam = new THREE.Vector3(Infinity, Infinity, Infinity);
  let instances = [];
  let faisceauxActifs = [];
  let stats = { lod0: 0, lod1: 0, lod2: 0, total: 0, allumes: 0 };

  function reconstruireMatricesLOD() {
    let nb0 = 0;
    let nb1 = 0;
    let nb2 = 0;
    for (let mIdx = 0; mIdx < modeles.length; mIdx++) {
      const m = modeles[mIdx];
      let c0 = 0;
      let c1 = 0;
      let c2 = 0;
      for (let i = 0; i < instances.length; i++) {
        const p = instances[i];
        if (p.modele !== mIdx) continue;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.setScalar(1.05);
        dummy.updateMatrix();
        // dans une bande de fondu, le phare est posé aux deux niveaux ; le shader partage les pixels
        if (p.niveaux.includes(0)) m.lod0.setMatrixAt(c0++, dummy.matrix);
        if (p.niveaux.includes(1)) m.lod1.setMatrixAt(c1++, dummy.matrix);
        if (p.niveaux.includes(2)) m.lod2.setMatrixAt(c2++, dummy.matrix);
        if (p.niveau === 0) nb0++;
        else if (p.niveau === 1) nb1++;
        else nb2++;
      }
      m.lod0.count = c0;
      m.lod1.count = c1;
      m.lod2.count = c2;
      m.lod0.instanceMatrix.needsUpdate = true;
      m.lod1.instanceMatrix.needsUpdate = true;
      m.lod2.instanceMatrix.needsUpdate = true;
    }
    stats = { lod0: nb0, lod1: nb1, lod2: nb2, total: instances.length, allumes: faisceauxActifs.length };
  }

  /** Pose la liste des phares (4 modèles distincts, ~40 % allumés) et initialise leurs lanternes + LOD. */
  function poser(phares, echelleMonde, yTerrain, cameraPos) {
    instances = [];
    faisceauxActifs = [];

    for (let i = 0; i < phares.length; i++) {
      const p = phares[i];
      const wx = p.x * echelleMonde;
      const wz = p.z * echelleMonde;
      const wy = yTerrain(p.x, p.z) - 0.02;
      const graine = Math.abs(Math.floor((p.rot ?? 0) * 10000)) + i * 31;
      const allume = (graine % 5) < 2; // ~40 % allumés
      const modele = (graine % 4 === 3)
        ? 3 // ~25 % : Modèle 4 maisonnette de gardien
        : (p.noeud === 'noeud-a' ? 0 : p.noeud === 'noeud-b' ? 1 : 2);
      const rot = p.rot ?? 0;

      const dist = cameraPos ? Math.hypot(cameraPos.x - wx, cameraPos.y - wy, cameraPos.z - wz) : 100;
      instances.push({ x: wx, y: wy, z: wz, rot, modele, allume, niveau: niveauDominant(dist, BANDES_PHARES), niveaux: niveauxVisibles(dist, BANDES_PHARES) });

      if (allume) {
        const yLan = wy + modeles[modele].yLanterne * 1.05;
        faisceauxActifs.push({
          x: wx,
          y: yLan,
          z: wz,
          phase: ((graine % 360) * Math.PI) / 180,
          vitesse: 0.42 + (graine % 7) * 0.04,
        });
      }
    }

    // Lanternes allumées / éteintes (statiques, indépendantes du LOD)
    for (let mIdx = 0; mIdx < modeles.length; mIdx++) {
      const m = modeles[mIdx];
      let cAll = 0;
      let cEt = 0;
      for (const p of instances) {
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
    reconstruireMatricesLOD();
    if (cameraPos) derniereCam.copy(cameraPos);
  }

  /** Met à jour le niveau LOD0 / LOD1 / LOD2 de chaque phare uniquement quand la caméra se déplace. */
  function mettreAJourLOD(cameraPos) {
    if (!instances.length || !cameraPos) return false;
    if (derniereCam.distanceToSquared(cameraPos) < 0.16) return false;
    derniereCam.copy(cameraPos);

    let modifie = false;
    for (let i = 0; i < instances.length; i++) {
      const p = instances[i];
      const d = Math.hypot(cameraPos.x - p.x, cameraPos.y - p.y, cameraPos.z - p.z);
      p.niveau = niveauDominant(d, BANDES_PHARES);
      const niveaux = niveauxVisibles(d, BANDES_PHARES);
      if (niveaux.join() !== p.niveaux.join()) {
        p.niveaux = niveaux;
        modifie = true;
      }
    }
    if (modifie) reconstruireMatricesLOD();
    return modifie; // la scène recalcule alors la carte d'ombre
  }

  /** Fait tourner doucement les faisceaux lumineux des phares allumés. */
  function animerFaisceaux(temps) {
    if (!faisceauxActifs.length) return;
    for (let i = 0; i < faisceauxActifs.length; i++) {
      const f = faisceauxActifs[i];
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0.06, f.phase + temps * f.vitesse, 0);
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
    statsLOD: () => {
      const n = [0, 0, 0];
      for (const p of instances) n[p.niveau]++;
      return { ...stats, lod0: n[0], lod1: n[1], lod2: n[2] };
    },
  };
}
