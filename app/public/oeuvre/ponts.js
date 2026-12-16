// O3 · Ponts entre les îles (D-066) : rendu des ponts calculés par village.js.
// - Pierre (1er et 3e pont, et ceux près du village) : tablier en dos d'âne sur des arches surbaissées, piles à
//   avant-becs, rouleau des arches en pierre claire, parapets, une lanterne à chaque tête (allumée la nuit).
// - Bois (ailleurs) : tablier de planches sur longerons, chevalets à croix de Saint-André,
//   garde-corps ; mêmes bois que les pontons du port, mêmes pierres que la digue (une seule palette).
// Chaque pont est construit dans un repère local (x le long du pont, y vers le haut, z en travers), puis
// tourné et posé ; tous sont fusionnés en une géométrie (2 appels de dessin, ombres comprises).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLAFONDS_VILLAGE, hacher } from './village.js';
import { PIERRES, DALLE, BOIS, BOIS_SOMBRE, piece } from './port.js';

const BASE = -1.9; // pied des piles et des chevalets, sous le fond de la mer
const NAISSANCE = 0.12; // naissance des arches, juste au-dessus de l'eau
const PROLONGE = 0.55; // le tablier se prolonge sur la terre ferme à chaque bout (u monde)
const PIERRE_CLAIRE = 0xb9b2a5;
const LANTERNE = 0xffc874;

/** Hauteur du tablier à l'abscisse u (0 à L), en dos d'âne entre deux têtes à yA et yB. */
function profil(L, yA, yB, yMilieu) {
  const bosse = Math.max(0, yMilieu - (yA + yB) / 2);
  return (u) => {
    const t = Math.min(1, Math.max(0, u / L));
    return yA + (yB - yA) * t + bosse * Math.sin(Math.PI * t);
  };
}

/** Colore une géométrie : faces du dessus (pavage) d'une couleur, les autres de pierres variées. */
function colorierPierre(geo, graine, dessus = DALLE) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  const p = g.attributes.position;
  const nrm = g.attributes.normal;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let f = 0; f + 2 < p.count; f += 3) {
    const cx = (p.getX(f) + p.getX(f + 1) + p.getX(f + 2)) / 3;
    const cy = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3;
    const cz = (p.getZ(f) + p.getZ(f + 1) + p.getZ(f + 2)) / 3;
    const haut = nrm.getY(f) > 0.75;
    const u = hacher(Math.round(cx * 2.2), Math.round(cy * 3.1) + Math.round(cz * 2.7) * 7, graine);
    c.setHex(haut ? dessus : PIERRES[Math.floor(u * PIERRES.length)]);
    const k = 0.94 + 0.12 * hacher(cx, cy + cz, graine + 1);
    for (let v = 0; v < 3; v++) col.set([c.r * k, c.g * k, c.b * k], (f + v) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Extrude un contour 2D (x le long du pont, y vers le haut) sur `epaisseur` en travers, centré en z0. */
function extruder(points, epaisseur, z0) {
  const forme = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(forme, { depth: epaisseur, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, z0 - epaisseur / 2);
  return g;
}

/** Boîte orientée dans le repère local : centre (x, y, z), longueur le long du pont, pente `incl` (rad). */
function poutre(long, haut, larg, x, y, z, incl, hex, varie = 0.04, graine = 0) {
  const g = new THREE.BoxGeometry(long, haut, larg);
  g.rotateZ(incl);
  g.translate(x, y, z);
  return piece(g, hex, varie, graine);
}

// ==================== pont de pierre ====================

function pontPierre(L, yA, yB, pieces, feux, graine) {
  const W = 0.86;
  const nbArches = Math.max(2, Math.round(L / 3.2));
  const pile = 0.42;
  const portee = (L - (nbArches - 1) * pile) / nbArches;
  const yMilieu = Math.max(1.35, (yA + yB) / 2 + 0.35, NAISSANCE + Math.min(portee * 0.42, 1.25) + 0.42);
  const pont = profil(L, yA, yB, yMilieu);
  const tablier = (u) => (u < 0 ? yA : u > L ? yB : pont(u));

  // corps : contour qui suit le dessous (piles, arches) puis revient par le dessus du tablier
  const contour = [[-PROLONGE, BASE]];
  const anneaux = [];
  for (let i = 0; i < nbArches; i++) {
    const u0 = i * (portee + pile);
    const u1 = u0 + portee;
    const r = portee / 2;
    const fleche = Math.min(r * 0.84, Math.max(0.3, tablier(u0 + r) - NAISSANCE - 0.34));
    contour.push([u0, BASE], [u0, NAISSANCE]);
    const arc = [];
    for (let k = 0; k <= 10; k++) {
      const a = Math.PI * (1 - k / 10);
      arc.push([u0 + r + Math.cos(a) * r, NAISSANCE + Math.sin(a) * fleche]);
    }
    contour.push(...arc.slice(1, -1), [u1, NAISSANCE], [u1, BASE]);
    anneaux.push({ u0, r, fleche });
  }
  contour.push([L + PROLONGE, BASE]);
  const pas = 16;
  for (let k = pas; k >= 0; k--) {
    const u = -PROLONGE + ((L + 2 * PROLONGE) * k) / pas;
    contour.push([u, tablier(u)]);
  }
  pieces.push(colorierPierre(extruder(contour, W, 0), graine));

  // rouleaux des arches : bandeau de pierre claire, un peu en saillie sur les deux faces
  for (const { u0, r, fleche } of anneaux) {
    const ext = [];
    const int = [];
    for (let k = 0; k <= 10; k++) {
      const a = Math.PI * (k / 10);
      // un peu en retrait dans l'ouverture : pas de scintillement avec le dessous de l'arche
      int.push([u0 + r + Math.cos(a) * (r - 0.02), NAISSANCE + Math.sin(a) * (fleche - 0.02)]);
      ext.push([u0 + r + Math.cos(a) * (r + 0.13), NAISSANCE + Math.sin(a) * (fleche + 0.13)]);
    }
    pieces.push(colorierPierre(extruder([...int, ...ext.reverse()], W + 0.05, 0), graine + 3, PIERRE_CLAIRE));
  }

  // avant-becs : un prisme en pointe de chaque côté des piles, coiffé d'un chaperon
  for (let i = 1; i < nbArches; i++) {
    const u = i * (portee + pile) - pile / 2;
    for (const s of [-1, 1]) {
      const g = new THREE.CylinderGeometry(pile * 0.62, pile * 0.66, NAISSANCE + 0.5 - BASE, 4); // losange
      g.scale(0.78, 1, 1);
      g.translate(u, (NAISSANCE + 0.5 + BASE) / 2, s * W * 0.5);
      pieces.push(colorierPierre(g, graine + 5));
      const cap = new THREE.ConeGeometry(pile * 0.66, 0.32, 4);
      cap.scale(0.78, 1, 1);
      cap.translate(u, NAISSANCE + 0.66, s * W * 0.5);
      pieces.push(colorierPierre(cap, graine + 6, PIERRE_CLAIRE));
    }
  }

  // parapets et leur couronnement, qui suivent le dos d'âne
  for (const s of [-1, 1]) {
    const bas = [];
    const haut = [];
    for (let k = 0; k <= pas; k++) {
      const u = -PROLONGE + ((L + 2 * PROLONGE) * k) / pas;
      bas.push([u, tablier(u)]);
      haut.push([u, tablier(u) + 0.3]);
    }
    pieces.push(colorierPierre(extruder([...bas, ...[...haut].reverse()], 0.12, s * (W / 2 - 0.06)), graine + 7));
    const dessus = haut.map(([u, y]) => [u, y + 0.05]).reverse();
    pieces.push(colorierPierre(extruder([...haut, ...dessus], 0.17, s * (W / 2 - 0.06)), graine + 8, PIERRE_CLAIRE));
  }

  // lanternes aux deux têtes, sur le parapet
  for (const [u, s] of [[-PROLONGE + 0.15, 1], [L + PROLONGE - 0.15, -1]]) {
    const y = tablier(u) + 0.35;
    pieces.push(poutre(0.07, 0.36, 0.07, u, y + 0.18, s * (W / 2 - 0.06), 0, 0x2b2d30));
    pieces.push(poutre(0.15, 0.03, 0.15, u, y + 0.38, s * (W / 2 - 0.06), 0, 0x2b2d30));
    feux.push(piece(new THREE.BoxGeometry(0.11, 0.13, 0.11).translate(u, y + 0.46, s * (W / 2 - 0.06)), LANTERNE));
    pieces.push(piece(new THREE.ConeGeometry(0.11, 0.1, 4).rotateY(Math.PI / 4).translate(u, y + 0.57, s * (W / 2 - 0.06)), 0x2b2d30));
  }
}

// ==================== pont de bois ====================

function pontBois(L, yA, yB, pieces, feux, graine) {
  const W = 0.66;
  const yMilieu = Math.max(1.0, (yA + yB) / 2 + 0.22);
  const pont = profil(L, yA, yB, yMilieu);
  const tablier = (u) => (u < 0 ? yA : u > L ? yB : pont(u));
  const pente = (u) => Math.atan2(tablier(u + 0.05) - tablier(u - 0.05), 0.1);
  const debut = -PROLONGE;
  const fin = L + PROLONGE;

  // planches en travers, un peu irrégulières
  let k = 0;
  for (let u = debut + 0.11; u < fin; u += 0.21, k++) {
    const dz = (hacher(u, graine, 3) - 0.5) * 0.05;
    pieces.push(poutre(0.19, 0.045, W + (hacher(u, graine, 4) - 0.5) * 0.06, u, tablier(u), dz, pente(u), BOIS[k % BOIS.length], 0.05, k));
  }
  // longerons, par tronçons qui suivent la courbe
  const pas = 12;
  for (let i = 0; i < pas; i++) {
    const u0 = debut + ((fin - debut) * i) / pas;
    const u1 = debut + ((fin - debut) * (i + 1)) / pas;
    const um = (u0 + u1) / 2;
    const long = Math.hypot(u1 - u0, tablier(u1) - tablier(u0)) + 0.02;
    for (const s of [-1, 1]) pieces.push(poutre(long, 0.1, 0.08, um, tablier(um) - 0.075, s * 0.22, pente(um), BOIS_SOMBRE, 0.03));
  }
  // chevalets : deux poteaux, un chapeau, une croix de Saint-André entre l'eau et le tablier
  const nb = Math.max(2, Math.round(L / 1.7));
  for (let i = 0; i <= nb; i++) {
    const u = (L * i) / nb;
    const y = tablier(u) - 0.13;
    for (const s of [-1, 1]) pieces.push(piece(new THREE.CylinderGeometry(0.05, 0.06, y - BASE, 6).translate(u, (y + BASE) / 2, s * 0.27), BOIS_SOMBRE, 0.04, i));
    pieces.push(poutre(0.12, 0.08, W - 0.02, u, y + 0.02, 0, 0, BOIS_SOMBRE));
    if (i === 0 || i === nb) continue; // les deux bouts reposent sur la terre
    const yb = -0.05;
    const h = y - 0.08 - yb;
    const diag = Math.hypot(h, 0.54);
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.05, diag, 0.05);
      g.rotateX(s * Math.atan2(0.54, h));
      g.translate(u, yb + h / 2, 0);
      pieces.push(piece(g, BOIS_SOMBRE, 0.04, i + s));
    }
  }
  // garde-corps : poteaux tous les ~0,8 u, main courante et lisse basse qui suivent le tablier
  const nbPoteaux = Math.max(3, Math.round((fin - debut) / 0.8));
  for (const s of [-1, 1]) {
    for (let i = 0; i <= nbPoteaux; i++) {
      const u = debut + 0.05 + ((fin - debut - 0.1) * i) / nbPoteaux;
      pieces.push(poutre(0.06, 0.38, 0.06, u, tablier(u) + 0.2, s * (W / 2 - 0.02), 0, BOIS[(i + 1) % BOIS.length], 0.04, i));
    }
    for (let i = 0; i < pas; i++) {
      const u0 = debut + ((fin - debut) * i) / pas;
      const u1 = debut + ((fin - debut) * (i + 1)) / pas;
      const um = (u0 + u1) / 2;
      const long = Math.hypot(u1 - u0, tablier(u1) - tablier(u0)) + 0.03;
      pieces.push(poutre(long, 0.05, 0.07, um, tablier(um) + 0.38, s * (W / 2 - 0.02), pente(um), BOIS[i % BOIS.length], 0.03, i));
      pieces.push(poutre(long, 0.035, 0.04, um, tablier(um) + 0.19, s * (W / 2 - 0.02), pente(um), BOIS_SOMBRE, 0.03, i));
    }
  }
  // une lanterne au milieu, sur un poteau plus haut
  const um = L / 2;
  const y = tablier(um);
  pieces.push(poutre(0.07, 0.62, 0.07, um, y + 0.31, W / 2 - 0.02, 0, BOIS_SOMBRE));
  pieces.push(poutre(0.04, 0.04, 0.2, um, y + 0.6, W / 2 - 0.1, 0, BOIS_SOMBRE));
  feux.push(piece(new THREE.BoxGeometry(0.09, 0.11, 0.09).translate(um, y + 0.5, W / 2 - 0.18), LANTERNE));
}

// ==================== système ====================

export function creerSystemePonts() {
  const groupe = new THREE.Group();
  const matPonts = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, side: THREE.DoubleSide });
  const matFeux = new THREE.MeshBasicMaterial({ vertexColors: true });
  let corps = null;
  let lumieres = null;
  let nb = 0;

  function vider() {
    for (const m of [corps, lumieres]) {
      if (!m) continue;
      groupe.remove(m);
      m.geometry.dispose();
    }
    corps = null;
    lumieres = null;
  }

  /** Construit les ponts de `village.ponts` (coordonnées logiques), têtes posées sur le terrain. */
  function poser(village, E, yTerrain) {
    vider();
    const ponts = (village.ponts ?? []).slice(0, PLAFONDS_VILLAGE.ponts);
    nb = ponts.length;
    if (!nb) return;
    const pieces = [];
    const feux = [];
    const m = new THREE.Matrix4();
    for (const [i, p] of ponts.entries()) {
      const ax = p.a[0] * E;
      const az = p.a[1] * E;
      const dx = p.b[0] * E - ax;
      const dz = p.b[1] * E - az;
      const L = Math.hypot(dx, dz);
      const ux = dx / L;
      const uz = dz / L;
      // têtes : le sol un peu en retrait de la rive, pour que le tablier y repose
      const sol = (u) => Math.max(0.2, yTerrain(p.a[0] + (ux * u) / E, p.a[1] + (uz * u) / E));
      const yA = Math.max(sol(-PROLONGE), sol(0)) + 0.06;
      const yB = Math.max(sol(L + PROLONGE), sol(L)) + 0.06;
      const locaux = [];
      const feuxLocaux = [];
      if (p.type === 'pierre') pontPierre(L, yA, yB, locaux, feuxLocaux, 20 + i * 11);
      else pontBois(L, yA, yB, locaux, feuxLocaux, 20 + i * 11);
      // repère local → monde : x le long du pont, z en travers
      m.makeBasis(new THREE.Vector3(ux, 0, uz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-uz, 0, ux));
      m.setPosition(ax, 0, az);
      for (const g of locaux) pieces.push(g.applyMatrix4(m));
      for (const g of feuxLocaux) feux.push(g.applyMatrix4(m));
    }
    corps = new THREE.Mesh(mergeGeometries(pieces), matPonts);
    corps.castShadow = true;
    corps.receiveShadow = true;
    corps.userData.detail = 'ponts';
    groupe.add(corps);
    if (feux.length) {
      lumieres = new THREE.Mesh(mergeGeometries(feux), matFeux);
      lumieres.userData.detail = 'ponts';
      groupe.add(lumieres);
    }
  }

  /** Lanternes : pâles le jour, vives la nuit (comme les feux du port). */
  function reglerNuit(v) {
    matFeux.color.setScalar(0.55 + 1.9 * v);
  }

  reglerNuit(0.2);
  return {
    groupe,
    poser,
    reglerNuit,
    stats: () => ({ ponts: nb, trianglesPonts: corps ? corps.geometry.attributes.position.count / 3 : 0 }),
  };
}
