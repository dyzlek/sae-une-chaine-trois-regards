// O3 · Maisons, chapelle et moulin du village (village.js) en low-poly « maquette peinte », LOD à 3 niveaux :
//   - LOD0 (proche) : soubassement de pierre, murs, pignons, toit à deux pans débordant, faîtage, cheminées,
//     porte et marche, fenêtres encadrées à volets ;
//   - LOD1 (moyen)  : mêmes volumes, fenêtres et porte sans cadre ni volets ;
//   - LOD2 (loin)   : murs et toit seulement (même silhouette).
// Passage d'un niveau à l'autre en fondu tramé (fondu-lod.js), comme les arbres.
//
// Une géométrie par modèle et par niveau → 1 InstancedMesh chacun. Les couleurs varient par maison sans
// multiplier les maillages : chaque face porte sa « part » (attribut aPart : 0 fixe, 1 mur, 2 toit, 3 volets
// et porte, 4 vitre) et chaque instance ses couleurs de mur, de toit et de volets (attributs d'instance).
// Les volets prennent la couleur du nœud du message qui a bâti la maison ; les vitres s'allument le soir
// (uniforme uNuit, réglé par la lumière du ciel). Fumée des cheminées et ailes du moulin animées.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOEUDS_VISUEL } from './decors.js';
import { PLAFONDS_VILLAGE } from './village.js';
import { niveauxVisibles, niveauDominant, materiauFondu } from './fondu-lod.js';
import { VENT } from './vent.js';
import { creerFumeeDouce } from './fumee.js';

/** Bandes de fondu (distance caméra, u) : LOD0 ↔ LOD1 puis LOD1 ↔ LOD2 (fondu-lod.js). */
export const BANDES_MAISONS = { bande1: [36, 50], bande2: [84, 106] };

/** Modèles : 0 pêcheur, 1 étage, 2 longère, 3 croupe (maisons) ; 4 chapelle ; 5 moulin. */
export const MODELES = ['pecheur', 'etage', 'longere', 'croupe', 'chapelle', 'moulin'];

// palettes par style (0 nord : chaux, granit, ardoise ; 1 entre-deux ; 2 sud : ocres et terre cuite)
const MURS = [
  [0xf3efe6, 0xe6e0d2, 0xd3cfc6, 0xc7c2b8, 0xefe6d0],
  [0xf1ead8, 0xe8d6b0, 0xdccaa6, 0xf3efe6, 0xe2d2bc],
  [0xf6f1e4, 0xefd6a2, 0xe9c4a2, 0xe6cd86, 0xf3e8d2],
];
const TOITS = [
  [0x3e4652, 0x48515e, 0x363d47, 0x4f5662],
  [0x8e4a32, 0x6f4a3a, 0x9c5a3c, 0x434b57],
  [0xb5532e, 0xc4683e, 0xa9472b, 0xcf7a4a],
];
const PIERRE = 0x8b877f;
const PIERRE_SOMBRE = 0x6e6a63;
const BOIS = 0x6a4529;
const BOIS_CLAIR = 0x8a6440;
const CADRE = 0xf4f1ea;
const VITRE = 0x2e3f52;
const TOILE = 0xeee6d2;

// ==================== géométrie ====================

function hachage(x, y, z, graine) {
  let h = 2166136261 ^ graine;
  for (const v of [x, y, z]) {
    h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619);
    h ^= h >>> 13;
  }
  return ((h >>> 0) % 100000) / 100000;
}

/**
 * Prépare une pièce : non indexée, sans UV, couleur par face (légère variation `varie`) et part `part`.
 * Pour les parts 1 à 3, la couleur est un simple facteur de clarté : la vraie teinte vient de l'instance.
 */
function piece(geo, hex, part = 0, varie = 0, graine = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.normal) g.deleteAttribute('normal');
  const p = g.attributes.position;
  const n = p.count;
  const col = new Float32Array(n * 3);
  const c = new THREE.Color(hex);
  for (let f = 0; f + 2 < n; f += 3) {
    const k = varie ? 1 + (hachage(p.getX(f) + p.getX(f + 1), p.getY(f) + p.getY(f + 2), p.getZ(f) + p.getZ(f + 1), graine) - 0.5) * 2 * varie : 1;
    for (let v = 0; v < 3; v++) {
      col[(f + v) * 3] = c.r * k;
      col[(f + v) * 3 + 1] = c.g * k;
      col[(f + v) * 3 + 2] = c.b * k;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  g.computeVertexNormals();
  return g;
}

function boite(w, h, d, x, y, z, hex, part = 0, { rotY = 0, varie = 0, graine = 0 } = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return piece(g, hex, part, varie, graine);
}

/** Prisme de pignon : base W × D à y0, faîtage le long de x à y0 + R. */
function pignon(W, D, R, y0, hex, part) {
  const xa = -W / 2;
  const xb = W / 2;
  const za = -D / 2;
  const zb = D / 2;
  const yt = y0 + R;
  const v = [
    xa, y0, zb, xa, yt, 0, xa, y0, za,
    xb, y0, za, xb, yt, 0, xb, y0, zb,
    xa, y0, zb, xb, y0, zb, xb, yt, 0, xa, y0, zb, xb, yt, 0, xa, yt, 0,
    xb, y0, za, xa, y0, za, xa, yt, 0, xb, y0, za, xa, yt, 0, xb, yt, 0,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return piece(g, hex, part);
}

/** Toit à deux pans (faîtage le long de x) : deux plaques épaisses qui débordent, et un faîtage. */
function toitDeuxPans(W, D, R, y0, { debord = 0.07, epaisseur = 0.045, hex = 0xffffff, part = 2, faitage = true, varie = 0.05 } = {}) {
  const a = Math.atan2(R, D / 2);
  const L = Math.hypot(R, D / 2);
  const res = [];
  for (const s of [1, -1]) {
    const g = new THREE.BoxGeometry(W + 2 * debord, epaisseur, L + debord);
    g.rotateX(s * a);
    // milieu du pan, décalé vers l'égout (débord) et vers l'extérieur (épaisseur)
    const cy = y0 + R / 2 - Math.sin(a) * debord / 2 + Math.cos(a) * epaisseur / 2;
    const cz = s * (D / 4 + Math.cos(a) * debord / 2 + Math.sin(a) * epaisseur / 2);
    g.translate(0, cy, cz);
    res.push(piece(g, hex, part, varie, s > 0 ? 3 : 4));
  }
  if (faitage) {
    const f = new THREE.BoxGeometry(W + 2 * debord + 0.02, 0.06, 0.06);
    f.rotateX(Math.PI / 4);
    f.translate(0, y0 + R + epaisseur * 0.7, 0);
    res.push(piece(f, hex, part, 0));
  }
  return res;
}

/** Toit en croupe (4 pans), base W × D débordante à y0, faîtage court le long de x. */
function toitCroupe(W, D, R, y0, { debord = 0.08, hex = 0xffffff, part = 2 } = {}) {
  const w = W / 2 + debord;
  const d = D / 2 + debord;
  const yb = y0 - debord * (R / (D / 2)) * 0.6;
  const r = Math.max(0, w - d);
  const yt = y0 + R;
  const v = [
    // avant (z+)
    -w, yb, d, w, yb, d, r, yt, 0, -w, yb, d, r, yt, 0, -r, yt, 0,
    // arrière (z-)
    w, yb, -d, -w, yb, -d, -r, yt, 0, w, yb, -d, -r, yt, 0, r, yt, 0,
    // croupe droite (x+)
    w, yb, d, w, yb, -d, r, yt, 0,
    // croupe gauche (x-)
    -w, yb, -d, -w, yb, d, -r, yt, 0,
    // dessous (fermé)
    -w, yb, -d, w, yb, -d, w, yb, d, -w, yb, -d, w, yb, d, -w, yb, d,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return [piece(g, hex, part, 0.05, 9)];
}

/** Cheminée de pierre avec chaperon ; renvoie aussi le point de sortie de la fumée. */
function cheminee(x, y0, h, z, niveau) {
  const pieces = [boite(0.15, h, 0.15, x, y0 + h / 2, z, PIERRE, 0, { varie: niveau === 0 ? 0.06 : 0, graine: 21 })];
  if (niveau === 0) pieces.push(boite(0.19, 0.035, 0.19, x, y0 + h + 0.015, z, PIERRE_SOMBRE));
  return { pieces, sortie: [x, y0 + h + 0.04, z] };
}

/**
 * Fenêtre sur la face avant (z = zf), centrée en (x, y), tournée ensuite de `rotY` autour de l'axe vertical
 * (0 avant, π arrière, ±π/2 pignons). LOD0 : cadre, vitre, volets ; LOD1 : vitre seule.
 */
function fenetre(x, y, w, h, zf, rotY, niveau, { volets = true } = {}) {
  const res = [];
  const g = (p) => {
    if (rotY) {
      p.rotateY(rotY);
      p.computeVertexNormals();
    }
    res.push(p);
  };
  if (niveau === 0) {
    g(boite(w + 0.045, h + 0.045, 0.02, x, y, zf + 0.006, CADRE));
    g(boite(w, h, 0.02, x, y, zf + 0.014, VITRE, 4));
    g(boite(w + 0.07, 0.025, 0.05, x, y - h / 2 - 0.03, zf + 0.02, CADRE)); // appui
    if (volets) {
      for (const s of [-1, 1]) g(boite(w * 0.5, h + 0.02, 0.018, x + s * (w * 0.75 + 0.03), y, zf + 0.016, 0xffffff, 3));
    }
  } else {
    g(boite(w, h, 0.02, x, y, zf + 0.008, VITRE, 4));
  }
  return res;
}

/** Porte (et sa marche de pierre au LOD0) sur la face avant. */
function porte(x, w, h, zf, niveau, rotY = 0) {
  const res = [boite(w, h, 0.025, x, 0.08 + h / 2, zf + 0.008, 0xffffff, 3)];
  if (niveau === 0) {
    res.push(boite(w + 0.05, 0.03, 0.03, x, 0.08 + h + 0.02, zf + 0.012, CADRE));
    res.push(boite(w + 0.12, 0.06, 0.14, x, 0.05, zf + 0.06, PIERRE, 0, { varie: 0.05, graine: 5 }));
  }
  if (rotY) for (const p of res) {
    p.rotateY(rotY);
    p.computeVertexNormals();
  }
  return res;
}

/** Corps commun : soubassement de pierre, murs, pignons. */
function corps(W, D, Hw, R, niveau) {
  const res = [
    boite(W + 0.04, 0.42, D + 0.04, 0, -0.13, 0, PIERRE, 0, { varie: niveau === 0 ? 0.05 : 0, graine: 2 }),
    boite(W, Hw - 0.08, D, 0, 0.08 + (Hw - 0.08) / 2, 0, 0xffffff, 1),
  ];
  if (R > 0) res.push(pignon(W, D, R, Hw, 0xffffff, 1));
  return res;
}

// ---------- 0 · maison de pêcheur ----------
function pecheur(n) {
  const W = 1.05;
  const D = 0.72;
  const Hw = 0.54;
  const R = 0.42;
  const pieces = [...corps(W, D, Hw, R, n), ...toitDeuxPans(W, D, R, Hw, { varie: n === 0 ? 0.06 : 0, faitage: n < 2 })];
  const sorties = [];
  if (n < 2) {
    const ch = cheminee(0.36, Hw + 0.18, 0.42, -0.05, n);
    pieces.push(...ch.pieces);
    sorties.push(ch.sortie);
    pieces.push(...porte(-0.08, 0.17, 0.32, D / 2, n));
    pieces.push(...fenetre(0.27, 0.32, 0.15, 0.17, D / 2, 0, n));
    pieces.push(...fenetre(-0.36, 0.32, 0.13, 0.15, D / 2, 0, n, { volets: false }));
    pieces.push(...fenetre(0.1, 0.32, 0.15, 0.17, D / 2, Math.PI, n));
    if (n === 0) pieces.push(...fenetre(0, Hw + 0.1, 0.1, 0.12, W / 2, Math.PI / 2, n, { volets: false }));
  } else {
    sorties.push([0.36, Hw + 0.64, -0.05]);
  }
  return { geo: mergeGeometries(pieces), sorties };
}

// ---------- 1 · maison à étage ----------
function etage(n) {
  const W = 1.0;
  const D = 0.8;
  const Hw = 0.98;
  const R = 0.4;
  const pieces = [...corps(W, D, Hw, R, n), ...toitDeuxPans(W, D, R, Hw, { varie: n === 0 ? 0.06 : 0, faitage: n < 2 })];
  const sorties = [];
  if (n < 2) {
    for (const s of [-1, 1]) {
      const ch = cheminee(s * 0.42, Hw + 0.05, 0.48, 0, n);
      pieces.push(...ch.pieces);
      if (s > 0) sorties.push(ch.sortie);
    }
    pieces.push(...porte(0.0, 0.18, 0.34, D / 2, n));
    pieces.push(...fenetre(-0.3, 0.33, 0.14, 0.17, D / 2, 0, n));
    pieces.push(...fenetre(0.3, 0.33, 0.14, 0.17, D / 2, 0, n));
    for (const x of [-0.3, 0, 0.3]) pieces.push(...fenetre(x, 0.74, 0.13, 0.17, D / 2, 0, n));
    for (const x of [-0.25, 0.25]) pieces.push(...fenetre(x, 0.74, 0.13, 0.17, D / 2, Math.PI, n));
    pieces.push(...fenetre(0.2, 0.33, 0.13, 0.15, D / 2, Math.PI, n, { volets: false }));
    if (n === 0) {
      // bandeau de pierre entre les étages
      pieces.push(boite(W + 0.02, 0.035, D + 0.02, 0, 0.55, 0, PIERRE));
    }
  } else {
    sorties.push([0.42, Hw + 0.57, 0]);
  }
  return { geo: mergeGeometries(pieces), sorties };
}

// ---------- 2 · longère (avec appentis) ----------
function longere(n) {
  const W = 1.7;
  const D = 0.68;
  const Hw = 0.52;
  const R = 0.5;
  const pieces = [...corps(W, D, Hw, R, n), ...toitDeuxPans(W, D, R, Hw, { varie: n === 0 ? 0.07 : 0, faitage: n < 2 })];
  const sorties = [];
  // appentis sur le pignon droit
  pieces.push(boite(0.42, 0.38, 0.5, W / 2 + 0.21, 0.19, -0.04, 0xffffff, 1));
  const appentis = new THREE.BoxGeometry(0.5, 0.04, 0.6);
  appentis.rotateZ(-0.38);
  appentis.translate(W / 2 + 0.23, 0.47, -0.04);
  pieces.push(piece(appentis, 0xffffff, 2, 0, 7));
  if (n < 2) {
    for (const s of [-1, 1]) {
      const ch = cheminee(s * 0.78, Hw + 0.08, 0.5, 0, n);
      pieces.push(...ch.pieces);
      sorties.push(ch.sortie);
    }
    pieces.push(...porte(-0.25, 0.17, 0.32, D / 2, n));
    pieces.push(...porte(0.45, 0.24, 0.3, D / 2, n)); // porte de grange
    pieces.push(...fenetre(-0.58, 0.32, 0.14, 0.16, D / 2, 0, n));
    pieces.push(...fenetre(0.08, 0.32, 0.14, 0.16, D / 2, 0, n));
    pieces.push(...fenetre(-0.3, 0.32, 0.14, 0.16, D / 2, Math.PI, n, { volets: false }));
    if (n === 0) {
      // lucarne dans le toit
      pieces.push(boite(0.2, 0.2, 0.2, -0.25, Hw + 0.12, D / 2 - 0.12, 0xffffff, 1));
      pieces.push(...toitDeuxPans(0.2, 0.22, 0.1, Hw + 0.22, { debord: 0.03, epaisseur: 0.03, faitage: false, varie: 0 }).map((p) => {
        p.rotateY(Math.PI / 2);
        p.translate(-0.25, 0, D / 2 - 0.12);
        p.computeVertexNormals();
        return p;
      }));
      pieces.push(...fenetre(-0.25, Hw + 0.12, 0.1, 0.11, D / 2 - 0.02, 0, n, { volets: false }));
    }
  } else {
    sorties.push([-0.78, Hw + 0.62, 0]);
  }
  return { geo: mergeGeometries(pieces), sorties };
}

// ---------- 3 · maison à toit en croupe (avec auvent) ----------
function croupe(n) {
  const W = 1.04;
  const D = 0.9;
  const Hw = 0.76;
  const R = 0.32;
  const pieces = [...corps(W, D, Hw, 0, n), ...toitCroupe(W, D, R, Hw)];
  const sorties = [];
  if (n < 2) {
    const ch = cheminee(-0.28, Hw + 0.05, 0.42, -0.16, n);
    pieces.push(...ch.pieces);
    sorties.push(ch.sortie);
    pieces.push(...porte(0.12, 0.19, 0.36, D / 2, n));
    pieces.push(...fenetre(-0.24, 0.4, 0.15, 0.22, D / 2, 0, n));
    pieces.push(...fenetre(0.0, 0.42, 0.15, 0.2, D / 2, Math.PI, n));
    pieces.push(...fenetre(0.12, 0.42, 0.15, 0.2, W / 2, Math.PI / 2, n));
    pieces.push(...fenetre(-0.05, 0.42, 0.15, 0.2, W / 2, -Math.PI / 2, n));
    if (n === 0) {
      // auvent sur poteaux de bois au-dessus de la porte
      const auvent = new THREE.BoxGeometry(0.5, 0.03, 0.3);
      auvent.rotateX(0.25);
      auvent.translate(0.12, 0.56, D / 2 + 0.14);
      pieces.push(piece(auvent, 0xffffff, 2));
      for (const s of [-1, 1]) pieces.push(boite(0.035, 0.5, 0.035, 0.12 + s * 0.22, 0.29, D / 2 + 0.26, BOIS));
    }
  } else {
    sorties.push([-0.28, Hw + 0.5, -0.16]);
  }
  return { geo: mergeGeometries(pieces), sorties };
}

// ---------- 4 · chapelle (clocher en façade, flèche) ----------
function chapelle(n) {
  const W = 0.86;
  const D = 1.55;
  const Hw = 0.82;
  const R = 0.55;
  // nef : faîtage le long de z (façade en z+), donc on construit le long de x puis on tourne
  const nef = [...corps(D, W, Hw, R, n), ...toitDeuxPans(D, W, R, Hw, { varie: n === 0 ? 0.05 : 0, faitage: n < 2 })];
  for (const p of nef) {
    p.rotateY(Math.PI / 2);
    p.computeVertexNormals();
  }
  const pieces = [...nef];
  // clocher carré en façade, flèche à 4 pans
  const T = 0.44;
  const zt = D / 2 - 0.05;
  pieces.push(boite(T + 0.05, 0.42, T + 0.05, 0, -0.13, zt, PIERRE));
  pieces.push(boite(T, 1.75, T, 0, 0.08 + 1.75 / 2, zt, 0xffffff, 1));
  const fleche = new THREE.ConeGeometry(T * 0.76, 0.8, 4, 1);
  fleche.rotateY(Math.PI / 4);
  fleche.translate(0, 1.83 + 0.4, zt);
  pieces.push(piece(fleche, 0xffffff, 2, 0.04, 3));
  if (n < 2) {
    // abat-sons du clocher (4 faces), porte, rosace, baies de la nef
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const b = boite(0.16, 0.26, 0.02, 0, 1.52, T / 2 + 0.005, 0x2a2420);
      b.rotateY(r); // autour de l'axe du clocher, puis à sa place
      b.translate(0, 0, zt);
      b.computeVertexNormals();
      pieces.push(b);
    }
    pieces.push(...porte(0, 0.2, 0.42, zt + T / 2, n));
    const rosace = new THREE.CylinderGeometry(0.075, 0.075, 0.02, n === 0 ? 10 : 6);
    rosace.rotateX(Math.PI / 2);
    rosace.translate(0, 1.05, zt + T / 2 + 0.012);
    pieces.push(piece(rosace, VITRE, 4));
    for (const s of [-1, 1]) {
      for (const z of [-0.35, 0.15]) {
        pieces.push(...fenetre(z, 0.48, 0.1, 0.28, W / 2, s > 0 ? Math.PI / 2 : -Math.PI / 2, n, { volets: false }));
      }
    }
    if (n === 0) {
      // croix au sommet de la flèche
      pieces.push(boite(0.025, 0.2, 0.025, 0, 2.72, zt, 0x3a3a3a));
      pieces.push(boite(0.11, 0.025, 0.025, 0, 2.76, zt, 0x3a3a3a));
      // contreforts
      for (const s of [-1, 1]) for (const z of [-0.6, -0.05]) pieces.push(boite(0.09, 0.5, 0.14, s * (W / 2 + 0.04), 0.25, z, PIERRE));
    }
  }
  return { geo: mergeGeometries(pieces), sorties: [] };
}

// ---------- 5 · moulin à vent (tour de pierre blanchie, chapeau conique) ----------
const MOYEU_MOULIN = [0, 1.48, 0.47];
function moulin(n) {
  const pieces = [];
  const seg = [10, 8, 6][n];
  pieces.push(piece(new THREE.CylinderGeometry(0.5, 0.52, 0.3, seg).translate(0, -0.05, 0), PIERRE, 0, n === 0 ? 0.05 : 0, 4));
  pieces.push(piece(new THREE.CylinderGeometry(0.36, 0.47, 1.45, seg).translate(0, 0.1 + 0.725, 0), 0xffffff, 1, 0, 0));
  pieces.push(piece(new THREE.ConeGeometry(0.44, 0.55, seg).translate(0, 1.55 + 0.27, 0), 0xffffff, 2, n === 0 ? 0.05 : 0, 6));
  // arbre moteur qui sort du chapeau
  pieces.push(piece(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 6).rotateX(Math.PI / 2).translate(0, MOYEU_MOULIN[1], 0.33), BOIS));
  if (n < 2) {
    pieces.push(...porte(0, 0.2, 0.38, 0.465, n));
    pieces.push(...fenetre(0, 0.85, 0.1, 0.13, 0.425, 0, n, { volets: false }));
    pieces.push(...fenetre(0, 1.2, 0.09, 0.12, 0.395, Math.PI / 2, n, { volets: false }));
    if (n === 0) {
      // galerie de bois à mi-hauteur
      pieces.push(piece(new THREE.CylinderGeometry(0.58, 0.58, 0.04, seg).translate(0, 0.62, 0), BOIS_CLAIR, 0, 0.06, 8));
    }
  }
  return { geo: mergeGeometries(pieces), sorties: [] };
}

/** Ailes du moulin (4 bras à toile), centrées sur le moyeu, dans le plan xy. */
function ailesMoulin() {
  const pieces = [piece(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 8).rotateX(Math.PI / 2), BOIS)];
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const bras = [
      boite(0.04, 1.15, 0.035, 0, 0.6, 0.03, BOIS),
      boite(0.24, 0.82, 0.012, 0.13, 0.7, 0.045, TOILE, 0, { varie: 0.04, graine: k }),
    ];
    for (let r = 0; r < 4; r++) bras.push(boite(0.26, 0.02, 0.02, 0.12, 0.34 + r * 0.24, 0.055, BOIS_CLAIR));
    for (const b of bras) {
      b.rotateZ(a);
      pieces.push(b);
    }
  }
  const g = mergeGeometries(pieces);
  g.computeVertexNormals();
  return g;
}

const CONSTRUCTEURS = [pecheur, etage, longere, croupe, chapelle, moulin];

/** Géométrie d'un modèle (0..5) à un niveau (0..2), pied en (0, 0, 0), façade vers +z ; et sorties de fumée. */
export function construireMaison(modele, niveau) {
  const r = CONSTRUCTEURS[modele](niveau);
  r.geo.computeBoundingSphere();
  return r;
}

// ==================== couleurs d'une maison ====================

/** Couleurs (sRGB, nombres hexadécimaux) d'une maison : murs et toit selon son style, volets selon son nœud. */
export function couleursMaison(m) {
  const t = m.teinte ?? 0.5;
  const murs = MURS[m.style ?? 1];
  const toits = TOITS[m.style ?? 1];
  const mur = murs[Math.floor(t * murs.length) % murs.length];
  const toit = toits[Math.floor(((t * 7.31) % 1) * toits.length) % toits.length];
  // volets : couleur du nœud, un peu rabattue (peinture de volet, pas néon)
  const noeud = new THREE.Color(NOEUDS_VISUEL[m.noeud]?.couleur ?? NOEUDS_VISUEL['noeud-c'].couleur);
  const volet = noeud.lerp(new THREE.Color(0x6d7378), 0.28).multiplyScalar(0.82).getHex();
  return { mur, toit, volet };
}

// ==================== système instancié ====================

/**
 * Matériau des maisons : couleur de chaque face selon sa part (mur, toit, volets) et les couleurs de
 * l'instance ; vitres qui s'allument selon `uNuit` (0 jour, 1 nuit) et la lumière de la maison.
 */
export function materiauMaisons(uNuit = { value: 0.2 }) {
  const base = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.84, metalness: 0 });
  base.onBeforeCompile = (shader) => {
    shader.uniforms.uNuit = uNuit;
    shader.vertexShader = /* glsl */ `attribute float aPart;
  attribute vec3 aMur;
  attribute vec3 aToit;
  attribute vec3 aVolet;
  attribute float aLumiere;
  varying float vVitre;
  ` + shader.vertexShader.replace(
      '#include <color_vertex>',
      /* glsl */ `#include <color_vertex>
      #ifdef USE_COLOR
        vec3 teinteVillage = aPart < 0.5 ? vec3(1.0) : aPart < 1.5 ? aMur : aPart < 2.5 ? aToit : aPart < 3.5 ? aVolet : vec3(1.0);
        vColor.rgb *= teinteVillage;
      #endif
      vVitre = aPart > 3.5 ? aLumiere : 0.0;`,
    );
    shader.fragmentShader = 'uniform float uNuit;\nvarying float vVitre;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `#include <emissivemap_fragment>
      totalEmissiveRadiance += vVitre * uNuit * vec3(1.0, 0.62, 0.26) * 2.4;`,
    );
  };
  base.customProgramCacheKey = () => 'maisons-village';
  return base;
}

/** Attributs d'instance (couleurs de mur, de toit, de volets, lumière) d'une géométrie de maison. */
export function attributsMaison(geo, cap) {
  geo.setAttribute('aMur', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3));
  geo.setAttribute('aToit', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3));
  geo.setAttribute('aVolet', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3));
  geo.setAttribute('aLumiere', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1));
  return geo;
}

/** Écrit les couleurs ({mur, toit, volet} en hexadécimal) et la lumière de l'instance `k`. */
export function ecrireMaison(geo, k, couleurs, lumiere) {
  const c = new THREE.Color();
  const g = geo.attributes;
  g.aMur.setXYZ(k, ...c.setHex(couleurs.mur).toArray());
  g.aToit.setXYZ(k, ...c.setHex(couleurs.toit).toArray());
  g.aVolet.setXYZ(k, ...c.setHex(couleurs.volet).toArray());
  g.aLumiere.setX(k, lumiere);
  for (const nom of ['aMur', 'aToit', 'aVolet', 'aLumiere']) g[nom].needsUpdate = true;
}

export { ailesMoulin as construireAilesMoulin, MOYEU_MOULIN };

export function creerSystemeMaisons() {
  const groupe = new THREE.Group();
  const uNuit = { value: 0.2 };
  const base = materiauMaisons(uNuit);
  const materiaux = [0, 1, 2].map((n) => materiauFondu(base, n, BANDES_MAISONS));

  const plafond = (modele) => (modele >= 4 ? 1 : PLAFONDS_VILLAGE.maisons);
  const sortiesModele = [];
  const meshs = CONSTRUCTEURS.map((_, modele) => [0, 1, 2].map((n) => {
    const { geo, sorties } = construireMaison(modele, n);
    if (n === 0) sortiesModele[modele] = sorties;
    const cap = plafond(modele);
    attributsMaison(geo, cap);
    const m = new THREE.InstancedMesh(geo, materiaux[n], cap);
    m.castShadow = true;
    m.receiveShadow = n < 2;
    m.count = 0;
    m.visible = false;
    m.frustumCulled = false;
    m.userData.niveau = n;
    groupe.add(m);
    return m;
  }));

  // ailes du moulin (une seule instance au plus), toujours au même niveau de détail
  const ailes = new THREE.Mesh(ailesMoulin(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 }));
  ailes.castShadow = true;
  ailes.visible = false;
  groupe.add(ailes);

  // fumée des cheminées (une partie des maisons seulement, village.js) : 12 bouffées par cheminée, des
  // particules douces toujours face à la caméra (bord en dégradé, contour un peu bosselé) qui se fondent en un
  // panache continu couché par le vent ; opacité par bouffée (aOpacite), plus sombre la nuit (uLumiere)
  const PAR_CHEMINEE = 12;
  const capFumee = PLAFONDS_VILLAGE.maisons * PAR_CHEMINEE;
  const { mesh: fumee, opacites, uLumiere: uLumiereFumee } = creerFumeeDouce(capFumee, 0xdedbd5);
  fumee.count = 0;
  fumee.renderOrder = 3;
  fumee.frustumCulled = false;
  fumee.userData.detail = 'fumee-village';
  groupe.add(fumee);

  const dummy = new THREE.Object3D();
  const derniereCam = new THREE.Vector3(Infinity, Infinity, Infinity);
  let instances = [];
  let sources = []; // sorties de fumée dans le monde
  let moulinMonde = null;

  function reconstruire() {
    const compte = meshs.map(() => [0, 0, 0]);
    for (const a of instances) {
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0, a.rot, 0);
      dummy.scale.setScalar(a.echelle);
      dummy.updateMatrix();
      for (const n of a.niveaux) {
        const m = meshs[a.modele][n];
        const k = compte[a.modele][n]++;
        m.setMatrixAt(k, dummy.matrix);
        ecrireMaison(m.geometry, k, a.couleurs, a.lumiere);
      }
    }
    for (let e = 0; e < meshs.length; e++) {
      for (let n = 0; n < 3; n++) {
        const m = meshs[e][n];
        m.count = compte[e][n];
        m.visible = m.count > 0;
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }

  /**
   * Pose les maisons, la chapelle et le moulin de `village` (calculerVillage, coordonnées logiques).
   * @param yTerrain (lx, lz) → hauteur du sol dans le monde (terrasses comprises)
   */
  function poser(village, echelleMonde, yTerrain, cameraPos) {
    const liste = [];
    for (const m of village.maisons) liste.push({ ...m, couleurs: couleursMaison(m) });
    if (village.chapelle) liste.push({ ...village.chapelle, modele: 4, echelle: 1, lumiere: 0.8, couleurs: { mur: 0xeee8da, toit: TOITS[0][0], volet: BOIS } });
    if (village.moulin) liste.push({ ...village.moulin, modele: 5, echelle: 1, lumiere: 0, couleurs: { mur: 0xf2eee4, toit: 0x6b5038, volet: BOIS } });
    instances = liste.map((m) => {
      const x = m.x * echelleMonde;
      const z = m.z * echelleMonde;
      const y = yTerrain(m.x, m.z) - 0.02;
      const dist = cameraPos ? Math.hypot(cameraPos.x - x, cameraPos.y - y, cameraPos.z - z) : 100;
      return {
        x, y, z, rot: m.rot, modele: m.modele, echelle: m.echelle ?? 1, lumiere: m.lumiere ?? 0, couleurs: m.couleurs,
        fume: Boolean(m.fume), niveau: niveauDominant(dist, BANDES_MAISONS), niveaux: niveauxVisibles(dist, BANDES_MAISONS),
      };
    });
    // sorties de fumée (modèle LOD0, dans le monde)
    sources = [];
    const v = new THREE.Vector3();
    for (const a of instances) {
      if (!a.fume || a.modele >= 4) continue;
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0, a.rot, 0);
      dummy.scale.setScalar(a.echelle);
      dummy.updateMatrix();
      // un seul feu par maison : la première cheminée
      v.set(...sortiesModele[a.modele][0]).applyMatrix4(dummy.matrix);
      const graine = Math.abs(a.x * 0.37 + a.z * 0.61);
      sources.push({ x: v.x, y: v.y, z: v.z, phase: graine % 1, force: 0.7 + 0.3 * ((graine * 7.3) % 1) });
    }
    sources = sources.slice(0, capFumee / PAR_CHEMINEE);
    fumee.count = sources.length * PAR_CHEMINEE;
    const mo = instances.find((a) => a.modele === 5);
    moulinMonde = mo ?? null;
    ailes.visible = Boolean(mo);
    reconstruire();
    if (cameraPos) derniereCam.copy(cameraPos);
  }

  /**
   * Fumée : chaque bouffée sort étroite et assez dense, monte en ralentissant, se couche dans le vent commun
   * (plus fort en hauteur), gonfle et s'efface ; un peu de turbulence. Ailes du moulin qui tournent.
   */
  function animer(temps) {
    const DUREE = 8; // secondes de vie d'une bouffée
    for (let i = 0; i < sources.length; i++) {
      const s = sources[i];
      for (let k = 0; k < PAR_CHEMINEE; k++) {
        const p = (((temps / DUREE + k / PAR_CHEMINEE + s.phase) % 1) + 1) % 1;
        const monte = 1.35 * (1 - (1 - p) ** 2.2);
        const derive = 1.5 * p ** 1.6;
        const remous = 0.07 * p;
        dummy.position.set(
          s.x + VENT.x * derive + Math.sin(temps * 0.9 + k * 1.7 + i) * remous,
          s.y + monte,
          s.z + VENT.z * derive + Math.cos(temps * 0.7 + k * 2.3 + i) * remous,
        );
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.2 + 0.95 * p ** 0.75); // diamètre de la particule (son cœur est plus petit)
        dummy.updateMatrix();
        fumee.setMatrixAt(i * PAR_CHEMINEE + k, dummy.matrix);
        opacites.setX(i * PAR_CHEMINEE + k, 0.62 * s.force * smooth(0, 0.05, p) * (1 - p) ** 1.5);
      }
    }
    if (sources.length) {
      fumee.instanceMatrix.needsUpdate = true;
      opacites.needsUpdate = true;
    }
    if (moulinMonde) {
      const a = moulinMonde;
      const e = a.echelle;
      const cs = Math.cos(a.rot);
      const sn = Math.sin(a.rot);
      ailes.position.set(a.x + (MOYEU_MOULIN[2] + 0.05) * e * sn, a.y + MOYEU_MOULIN[1] * e, a.z + (MOYEU_MOULIN[2] + 0.05) * e * cs);
      ailes.rotation.set(0, a.rot, -temps * 0.55, 'YXZ');
      ailes.scale.setScalar(e);
    }
  }

  function mettreAJourLOD(cameraPos) {
    if (!instances.length || !cameraPos) return false;
    if (derniereCam.distanceToSquared(cameraPos) < 0.16) return false;
    derniereCam.copy(cameraPos);
    let modifie = false;
    for (const a of instances) {
      const d = Math.hypot(cameraPos.x - a.x, cameraPos.y - a.y, cameraPos.z - a.z);
      a.niveau = niveauDominant(d, BANDES_MAISONS);
      const niveaux = niveauxVisibles(d, BANDES_MAISONS);
      if (niveaux.join() !== a.niveaux.join()) {
        a.niveaux = niveaux;
        modifie = true;
      }
    }
    if (modifie) reconstruire();
    return modifie;
  }

  /** Part de fenêtres allumées : 0 en plein jour, 1 la nuit. */
  function reglerNuit(v) {
    uNuit.value = v;
    uLumiereFumee.value = 1 - 0.62 * v; // la nuit, la fumée est grise, pas blanche
  }

  function statsLOD() {
    const n = [0, 0, 0];
    for (const a of instances) n[a.niveau]++;
    return {
      total: instances.length,
      maisons: instances.filter((a) => a.modele < 4).length,
      chapelle: instances.some((a) => a.modele === 4),
      moulin: instances.some((a) => a.modele === 5),
      lod0: n[0], lod1: n[1], lod2: n[2],
    };
  }

  return { groupe, poser, animer, mettreAJourLOD, reglerNuit, statsLOD, ailes };
}

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
