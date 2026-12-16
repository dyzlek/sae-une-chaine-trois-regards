// O3 · Maisons, chapelle, moulin et mairie du village (village.js) en low-poly « maquette peinte », LOD à 3 niveaux :
//   - LOD0 (proche) : soubassement de pierre profond, perron ancré au sol, murs, pignons, colombages/chaînes
//     d'angle/auvents/balcons, toit débordant, faîtage, cheminées, fenêtres encadrées à volets ;
//   - LOD1 (moyen)  : mêmes volumes et perron ancré, fenêtres et porte simplifiées ;
//   - LOD2 (loin)   : silhouette de base (murs, toit, tourelle/clocher).
// Passage d'un niveau à l'autre en fondu tramé (fondu-lod.js), comme les arbres.
//
// Une géométrie par modèle et par niveau → 1 InstancedMesh chacun. Chaque face porte sa « part » (attribut
// aPart : 0 fixe, 1 mur, 2 toit, 3 volets/porte/auvent, 4 vitre) et chaque instance ses couleurs de mur,
// de toit et de volets. Les vitres s'allument le soir (uniforme uNuit). Fumée des cheminées et ailes du moulin animées.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOEUDS_VISUEL } from './decors.js';
import { PLAFONDS_VILLAGE } from './village.js';
import { niveauxVisibles, niveauDominant, materiauFondu } from './fondu-lod.js';
import { VENT } from './vent.js';
import { creerFumeeDouce } from './fumee.js';

/** Bandes de fondu (distance caméra, u) : LOD0 ↔ LOD1 puis LOD1 ↔ LOD2 (fondu-lod.js). */
export const BANDES_MAISONS = { bande1: [36, 50], bande2: [84, 106] };

/** Nombre de modèles de maisons d'habitation (0..6) ; les édifices uniques commencent à 7. */
export const NB_MODELES_MAISONS = 7;

/** Modèles : 0..6 maisons (pêcheur, étage, longère, croupe, colombage, boutique, manoir) ; 7 chapelle, 8 moulin, 9 mairie. */
export const MODELES = ['pecheur', 'etage', 'longere', 'croupe', 'colombage', 'boutique', 'manoir', 'chapelle', 'moulin', 'mairie'];

/** Avancée devant le centre jusqu'au seuil de la porte (u du monde), pour caler l'altitude sur le sol devant la porte. */
const AVANCE_PORTE = [0.46, 0.50, 0.44, 0.58, 0.52, 0.54, 0.56, 1.05, 0.56, 0.62];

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
const PIERRE_CLAIRE = 0xa8a296;
const PIERRE_SOMBRE = 0x6e6a63;
const BOIS = 0x5c3b22;
const BOIS_CLAIR = 0x8a6440;
const CADRE = 0xf4f1ea;
const VITRE = 0x2e3f52;
const TOILE = 0xeee6d2;
const FER = 0x2e3034;
const FEUILLAGE = 0x4e7c3e;
const FLEUR = 0xd45a46;

const FOND_SOUB = -0.40; // profondeur d'ancrage des soubassements, perrons et poteaux (jamais dans le vide)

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
function pignon(W, D, R, y0, hex, part, ox = 0) {
  const xa = ox - W / 2;
  const xb = ox + W / 2;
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
function toitDeuxPans(W, D, R, y0, { debord = 0.07, epaisseur = 0.045, hex = 0xffffff, part = 2, faitage = true, varie = 0.05, ox = 0 } = {}) {
  const a = Math.atan2(R, D / 2);
  const L = Math.hypot(R, D / 2);
  const res = [];
  for (const s of [1, -1]) {
    const g = new THREE.BoxGeometry(W + 2 * debord, epaisseur, L + debord);
    g.rotateX(s * a);
    const cy = y0 + R / 2 - Math.sin(a) * debord / 2 + Math.cos(a) * epaisseur / 2;
    const cz = s * (D / 4 + Math.cos(a) * debord / 2 + Math.sin(a) * epaisseur / 2);
    g.translate(ox, cy, cz);
    res.push(piece(g, hex, part, varie, s > 0 ? 3 : 4));
  }
  if (faitage) {
    const f = new THREE.BoxGeometry(W + 2 * debord + 0.02, 0.06, 0.06);
    f.rotateX(Math.PI / 4);
    f.translate(ox, y0 + R + epaisseur * 0.7, 0);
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
    -w, yb, d, w, yb, d, r, yt, 0, -w, yb, d, r, yt, 0, -r, yt, 0,
    w, yb, -d, -w, yb, -d, -r, yt, 0, w, yb, -d, -r, yt, 0, r, yt, 0,
    w, yb, d, w, yb, -d, r, yt, 0,
    -w, yb, -d, -w, yb, d, -r, yt, 0,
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
 * Fenêtre sur la face avant (z = zf), centrée en (x, y), tournée ensuite de `rotY` autour de l'axe vertical.
 * LOD0 : cadre, vitre, appui, volets (optionnel : jardinière fleurie) ; LOD1 : vitre seule.
 */
function fenetre(x, y, w, h, zf, rotY, niveau, { volets = true, fleurs = false } = {}) {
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
    g(boite(w + 0.07, 0.025, 0.05, x, y - h / 2 - 0.03, zf + 0.02, CADRE));
    if (volets) {
      for (const s of [-1, 1]) g(boite(w * 0.5, h + 0.02, 0.018, x + s * (w * 0.75 + 0.03), y, zf + 0.016, 0xffffff, 3));
    }
    if (fleurs) {
      g(boite(w + 0.03, 0.036, 0.048, x, y - h / 2 - 0.004, zf + 0.035, BOIS_CLAIR));
      g(boite(w + 0.01, 0.026, 0.038, x, y - h / 2 + 0.024, zf + 0.036, FEUILLAGE));
      g(boite(0.032, 0.024, 0.032, x - w * 0.25, y - h / 2 + 0.036, zf + 0.04, FLEUR));
      g(boite(0.03, 0.024, 0.032, x + w * 0.22, y - h / 2 + 0.034, zf + 0.04, 0xe8b83a));
    }
  } else {
    g(boite(w, h, 0.02, x, y, zf + 0.008, VITRE, 4));
  }
  return res;
}

/**
 * Porte avec vrai perron de pierre ancré jusqu'au fond du soubassement (`FOND_SOUB`) :
 * même sur une légère pente, aucune porte ni marche ne flotte jamais dans le vide.
 */
function porte(x, w, h, zf, niveau, rotY = 0, { doubleMarche = true } = {}) {
  const res = [boite(w, h, 0.025, x, 0.08 + h / 2, zf + 0.008, 0xffffff, 3)];
  // palier haut du perron, descend jusqu'à FOND_SOUB (ancré dans le sol en LOD0 et LOD1)
  const h1 = 0.08 - FOND_SOUB;
  res.push(boite(w + 0.14, h1, 0.13, x, FOND_SOUB + h1 / 2, zf + 0.06, PIERRE, 0, { varie: niveau === 0 ? 0.05 : 0, graine: 5 }));
  if (niveau === 0) {
    res.push(boite(w + 0.06, 0.032, 0.034, x, 0.08 + h + 0.022, zf + 0.014, CADRE));
    // petite dalle claire sur le palier + marche basse ancrée
    res.push(boite(w + 0.16, 0.022, 0.14, x, 0.075, zf + 0.062, PIERRE_CLAIRE));
    if (doubleMarche) {
      const h2 = 0.028 - FOND_SOUB;
      res.push(boite(w + 0.2, h2, 0.09, x, FOND_SOUB + h2 / 2, zf + 0.165, PIERRE_SOMBRE, 0, { varie: 0.05, graine: 6 }));
    }
  }
  if (rotY) for (const p of res) {
    p.rotateY(rotY);
    p.computeVertexNormals();
  }
  return res;
}

/** Chaînes d'angle en pierre (LOD0) sur les 4 coins verticaux d'un corps W × D. */
function chainesAngle(W, D, Hw, ox = 0) {
  const res = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      res.push(boite(0.055, Hw - 0.08, 0.055, ox + sx * (W / 2 - 0.01), 0.08 + (Hw - 0.08) / 2, sz * (D / 2 - 0.01), PIERRE_CLAIRE, 0, { varie: 0.04, graine: sx * 3 + sz }));
    }
  }
  return res;
}

/** Corps commun : soubassement de pierre profond (jusqu'à FOND_SOUB), murs, pignons. */
function corps(W, D, Hw, R, niveau, ox = 0) {
  const hSoub = 0.08 - FOND_SOUB;
  const res = [
    boite(W + 0.04, hSoub, D + 0.04, ox, FOND_SOUB + hSoub / 2, 0, PIERRE, 0, { varie: niveau === 0 ? 0.05 : 0, graine: 2 }),
    boite(W, Hw - 0.08, D, ox, 0.08 + (Hw - 0.08) / 2, 0, 0xffffff, 1),
  ];
  if (R > 0) res.push(pignon(W, D, R, Hw, 0xffffff, 1, ox));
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
    pieces.push(...fenetre(0.27, 0.32, 0.15, 0.17, D / 2, 0, n, { fleurs: true }));
    pieces.push(...fenetre(-0.36, 0.32, 0.13, 0.15, D / 2, 0, n, { volets: false }));
    pieces.push(...fenetre(0.1, 0.32, 0.15, 0.17, D / 2, Math.PI, n));
    if (n === 0) {
      pieces.push(...fenetre(0, Hw + 0.1, 0.1, 0.12, W / 2, Math.PI / 2, n, { volets: false }));
      pieces.push(...chainesAngle(W, D, Hw));
    }
  } else {
    sorties.push([0.36, Hw + 0.64, -0.05]);
  }
  return { geo: mergeGeometries(pieces), sorties };
}

// ---------- 1 · maison à étage (avec balconnet) ----------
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
    for (const x of [-0.3, 0, 0.3]) pieces.push(...fenetre(x, 0.74, 0.13, 0.17, D / 2, 0, n, { fleurs: x === 0 }));
    for (const x of [-0.25, 0.25]) pieces.push(...fenetre(x, 0.74, 0.13, 0.17, D / 2, Math.PI, n));
    pieces.push(...fenetre(0.2, 0.33, 0.13, 0.15, D / 2, Math.PI, n, { volets: false }));
    if (n === 0) {
      pieces.push(boite(W + 0.03, 0.035, D + 0.03, 0, 0.54, 0, PIERRE_CLAIRE));
      pieces.push(...chainesAngle(W, D, Hw));
      // petit balcon en fer forgé sous la fenêtre centrale de l'étage
      pieces.push(boite(0.26, 0.025, 0.09, 0, 0.61, D / 2 + 0.045, PIERRE_CLAIRE));
      pieces.push(boite(0.26, 0.015, 0.015, 0, 0.7, D / 2 + 0.085, FER));
      for (const bx of [-0.12, 0, 0.12]) pieces.push(boite(0.014, 0.09, 0.014, bx, 0.655, D / 2 + 0.085, FER));
    }
  } else {
    sorties.push([0.42, Hw + 0.57, 0]);
  }
  return { geo: mergeGeometries(pieces), sorties };
}

// ---------- 2 · longère centrée avec appentis ancré ----------
function longere(n) {
  const W = 1.48;
  const D = 0.68;
  const Hw = 0.52;
  const R = 0.48;
  const ox = -0.18; // centré avec l'appentis (total ≈ 1,88 u symétrique)
  const pieces = [...corps(W, D, Hw, R, n, ox), ...toitDeuxPans(W, D, R, Hw, { varie: n === 0 ? 0.07 : 0, faitage: n < 2, ox })];
  const sorties = [];
  // appentis sur le pignon droit, avec son propre soubassement profond jusqu'à FOND_SOUB
  const ax = ox + W / 2 + 0.2;
  const hSoub = 0.08 - FOND_SOUB;
  pieces.push(boite(0.42, hSoub, 0.54, ax, FOND_SOUB + hSoub / 2, -0.04, PIERRE, 0, { varie: n === 0 ? 0.05 : 0, graine: 8 }));
  pieces.push(boite(0.4, 0.34, 0.5, ax, 0.08 + 0.17, -0.04, 0xffffff, 1));
  const appentis = new THREE.BoxGeometry(0.48, 0.04, 0.6);
  appentis.rotateZ(-0.38);
  appentis.translate(ax + 0.02, 0.47, -0.04);
  pieces.push(piece(appentis, 0xffffff, 2, 0, 7));
  if (n < 2) {
    for (const s of [-1, 1]) {
      const ch = cheminee(ox + s * 0.66, Hw + 0.08, 0.5, 0, n);
      pieces.push(...ch.pieces);
      sorties.push(ch.sortie);
    }
    pieces.push(...porte(ox - 0.22, 0.17, 0.32, D / 2, n));
    pieces.push(...porte(ox + 0.38, 0.24, 0.31, D / 2, n, 0, { doubleMarche: false })); // porte de grange
    pieces.push(...fenetre(ox - 0.5, 0.32, 0.14, 0.16, D / 2, 0, n, { fleurs: true }));
    pieces.push(...fenetre(ox + 0.06, 0.32, 0.14, 0.16, D / 2, 0, n));
    pieces.push(...fenetre(-ox + 0.2, 0.32, 0.14, 0.16, D / 2, Math.PI, n, { volets: false }));
    if (n === 0) {
      // lucarne dans le toit
      pieces.push(boite(0.2, 0.2, 0.2, ox - 0.22, Hw + 0.12, D / 2 - 0.12, 0xffffff, 1));
      pieces.push(...toitDeuxPans(0.2, 0.22, 0.1, Hw + 0.22, { debord: 0.03, epaisseur: 0.03, faitage: false, varie: 0 }).map((p) => {
        p.rotateY(Math.PI / 2);
        p.translate(ox - 0.22, 0, D / 2 - 0.12);
        p.computeVertexNormals();
        return p;
      }));
      pieces.push(...fenetre(ox - 0.22, Hw + 0.12, 0.1, 0.11, D / 2 - 0.02, 0, n, { volets: false }));
    }
  } else {
    sorties.push([ox - 0.66, Hw + 0.62, 0]);
  }
  return { geo: mergeGeometries(pieces), sorties };
}

// ---------- 3 · maison à toit en croupe (avec auvent ancré) ----------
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
    pieces.push(...fenetre(-0.24, 0.4, 0.15, 0.22, D / 2, 0, n, { fleurs: true }));
    pieces.push(...fenetre(0.0, 0.42, 0.15, 0.2, D / 2, Math.PI, n));
    pieces.push(...fenetre(0.12, 0.42, 0.15, 0.2, W / 2, Math.PI / 2, n));
    pieces.push(...fenetre(-0.05, 0.42, 0.15, 0.2, W / 2, -Math.PI / 2, n));
    if (n === 0) {
      // auvent sur poteaux de bois posés sur socles de pierre ancrés jusqu'à FOND_SOUB
      const auvent = new THREE.BoxGeometry(0.52, 0.032, 0.3);
      auvent.rotateX(0.25);
      auvent.translate(0.12, 0.56, D / 2 + 0.14);
      pieces.push(piece(auvent, 0xffffff, 2));
      const hSoc = 0.08 - FOND_SOUB;
      for (const s of [-1, 1]) {
        const px = 0.12 + s * 0.22;
        const pz = D / 2 + 0.26;
        pieces.push(boite(0.036, 0.48, 0.036, px, 0.31, pz, BOIS));
        pieces.push(boite(0.07, hSoc, 0.07, px, FOND_SOUB + hSoc / 2, pz, PIERRE));
      }
      pieces.push(...chainesAngle(W, D, Hw));
    }
  } else {
    sorties.push([-0.28, Hw + 0.5, -0.16]);
  }
  return { geo: mergeGeometries(pieces), sorties };
}

// ---------- 4 · maison à colombages et encorbellement ----------
function colombage(n) {
  const W0 = 0.9;
  const D0 = 0.76;
  const H0 = 0.52;
  const W1 = 1.02;
  const D1 = 0.86;
  const Hw = 1.0;
  const R = 0.48;
  const hSoub = 0.08 - FOND_SOUB;
  const pieces = [
    boite(W0 + 0.04, hSoub, D0 + 0.04, 0, FOND_SOUB + hSoub / 2, 0, PIERRE, 0, { varie: n === 0 ? 0.05 : 0, graine: 12 }),
    boite(W0, H0 - 0.08, D0, 0, 0.08 + (H0 - 0.08) / 2, 0, PIERRE_CLAIRE, 0, { varie: n === 0 ? 0.04 : 0, graine: 13 }),
    boite(W1, Hw - H0, D1, 0, H0 + (Hw - H0) / 2, 0, 0xffffff, 1),
    pignon(W1, D1, R, Hw, 0xffffff, 1),
    ...toitDeuxPans(W1, D1, R, Hw, { debord: 0.09, varie: n === 0 ? 0.06 : 0, faitage: n < 2 }),
  ];
  const sorties = [];
  if (n < 2) {
    const ch = cheminee(-0.34, Hw + 0.14, 0.46, -0.06, n);
    pieces.push(...ch.pieces);
    sorties.push(ch.sortie);
    pieces.push(...porte(-0.14, 0.17, 0.34, D0 / 2, n));
    pieces.push(...fenetre(0.22, 0.32, 0.14, 0.16, D0 / 2, 0, n));
    pieces.push(...fenetre(-0.24, 0.75, 0.14, 0.17, D1 / 2, 0, n, { fleurs: true }));
    pieces.push(...fenetre(0.24, 0.75, 0.14, 0.17, D1 / 2, 0, n));
    pieces.push(...fenetre(0, 0.75, 0.15, 0.17, D1 / 2, Math.PI, n));
    if (n === 0) {
      // poutres d'encorbellement (sablières, poteaux d'angle, corbeaux)
      pieces.push(boite(W1 + 0.03, 0.04, D1 + 0.03, 0, H0 + 0.01, 0, BOIS));
      pieces.push(boite(W1 + 0.02, 0.032, D1 + 0.02, 0, Hw - 0.015, 0, BOIS));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          pieces.push(boite(0.038, Hw - H0, 0.038, sx * (W1 / 2 - 0.008), (H0 + Hw) / 2, sz * (D1 / 2 - 0.008), BOIS));
        }
        // corbeaux en bois soutenant l'encorbellement
        pieces.push(boite(0.04, 0.06, 0.09, sx * 0.34, H0 - 0.03, D0 / 2 + 0.02, BOIS));
      }
      // meneau central et diagonales de colombage sur la façade avant
      pieces.push(boite(0.032, Hw - H0, 0.022, 0, (H0 + Hw) / 2, D1 / 2 + 0.004, BOIS));
      for (const s of [-1, 1]) {
        const diag = new THREE.BoxGeometry(0.026, 0.34, 0.018);
        diag.rotateZ(s * 0.62);
        diag.translate(s * 0.42, H0 + 0.24, D1 / 2 + 0.005);
        pieces.push(piece(diag, BOIS));
      }
      // fenêtre de pignon
      pieces.push(...fenetre(0, Hw + 0.14, 0.1, 0.13, W1 / 2, Math.PI / 2, n, { volets: false }));
    }
  } else {
    sorties.push([-0.34, Hw + 0.64, -0.06]);
  }
  return { geo: mergeGeometries(pieces), sorties };
}

// ---------- 5 · boutique / échoppe de ville (auvent rayé, vitrine, enseigne) ----------
function boutique(n) {
  const W = 1.08;
  const D = 0.82;
  const Hw = 0.94;
  const R = 0.36;
  const pieces = [...corps(W, D, Hw, R, n), ...toitDeuxPans(W, D, R, Hw, { varie: n === 0 ? 0.06 : 0, faitage: n < 2 })];
  const sorties = [];
  if (n < 2) {
    const ch = cheminee(0.36, Hw + 0.06, 0.45, -0.08, n);
    pieces.push(...ch.pieces);
    sorties.push(ch.sortie);
    // devanture de boutique en bois teinté (part 3), grande vitrine allumée le soir, porte à droite
    pieces.push(boite(W * 0.92, 0.38, 0.03, 0, 0.27, D / 2 + 0.006, 0xffffff, 3));
    pieces.push(boite(0.46, 0.24, 0.025, -0.18, 0.28, D / 2 + 0.016, VITRE, 4));
    pieces.push(...porte(0.28, 0.18, 0.34, D / 2, n));
    // auvent rayé au-dessus de la devanture (visible LOD0 & LOD1)
    const nbBandes = n === 0 ? 6 : 2;
    for (let k = 0; k < nbBandes; k++) {
      const bw = (W * 0.94) / nbBandes;
      const bx = -W * 0.47 + (k + 0.5) * bw;
      const band = new THREE.BoxGeometry(bw + 0.002, 0.022, 0.26);
      band.rotateX(0.34);
      band.translate(bx, 0.5, D / 2 + 0.12);
      pieces.push(piece(band, k % 2 === 0 ? 0xffffff : TOILE, k % 2 === 0 ? 3 : 0));
    }
    // fenêtres de l'étage
    for (const x of [-0.28, 0.28]) pieces.push(...fenetre(x, 0.72, 0.14, 0.17, D / 2, 0, n, { fleurs: x < 0 }));
    pieces.push(...fenetre(0, 0.72, 0.15, 0.17, D / 2, Math.PI, n));
    if (n === 0) {
      // bandeau et enseigne suspendue en fer forgé
      pieces.push(boite(W + 0.02, 0.032, D + 0.02, 0, 0.52, 0, PIERRE_CLAIRE));
      pieces.push(boite(0.016, 0.016, 0.22, -W / 2 + 0.02, 0.56, D / 2 + 0.11, FER));
      pieces.push(boite(0.018, 0.11, 0.13, -W / 2 + 0.02, 0.48, D / 2 + 0.16, BOIS_CLAIR));
      pieces.push(...chainesAngle(W, D, Hw));
    }
  } else {
    sorties.push([0.36, Hw + 0.55, -0.08]);
  }
  return { geo: mergeGeometries(pieces), sorties };
}

// ---------- 6 · manoir côtier / maison bourgeoise à tourelle ----------
function manoir(n) {
  const W = 1.18;
  const D = 0.88;
  const Hw = 0.98;
  const R = 0.36;
  const pieces = [...corps(W, D, Hw, 0, n), ...toitCroupe(W, D, R, Hw)];
  // tourelle d'angle octogonale à l'avant-gauche, ancrée jusqu'à FOND_SOUB
  const tx = -W / 2 + 0.04;
  const tz = D / 2 - 0.06;
  const seg = [8, 6, 5][n];
  const hTourelle = Hw + 0.26 - FOND_SOUB;
  pieces.push(piece(new THREE.CylinderGeometry(0.24, 0.26, 0.08 - FOND_SOUB, seg).translate(tx, FOND_SOUB + (0.08 - FOND_SOUB) / 2, tz), PIERRE, 0, n === 0 ? 0.05 : 0, 15));
  pieces.push(piece(new THREE.CylinderGeometry(0.22, 0.23, Hw + 0.2 - 0.08, seg).translate(tx, 0.08 + (Hw + 0.2 - 0.08) / 2, tz), 0xffffff, 1));
  pieces.push(piece(new THREE.ConeGeometry(0.29, 0.52, seg).translate(tx, Hw + 0.2 + 0.25, tz), 0xffffff, 2, n === 0 ? 0.05 : 0, 16));
  const sorties = [];
  if (n < 2) {
    const ch = cheminee(0.36, Hw + 0.06, 0.48, -0.14, n);
    pieces.push(...ch.pieces);
    sorties.push(ch.sortie);
    pieces.push(...porte(0.14, 0.2, 0.36, D / 2, n));
    pieces.push(...fenetre(0.42, 0.34, 0.13, 0.18, D / 2, 0, n));
    for (const x of [0.1, 0.42]) pieces.push(...fenetre(x, 0.74, 0.13, 0.18, D / 2, 0, n));
    pieces.push(...fenetre(tx, 0.82, 0.09, 0.15, tz + 0.22, 0, n, { volets: false }));
    for (const x of [-0.24, 0.24]) pieces.push(...fenetre(x, 0.74, 0.14, 0.18, D / 2, Math.PI, n));
    pieces.push(...fenetre(0.05, 0.74, 0.14, 0.18, W / 2, Math.PI / 2, n));
    if (n === 0) {
      pieces.push(boite(W + 0.03, 0.036, D + 0.03, 0, 0.54, 0, PIERRE_CLAIRE));
      pieces.push(boite(0.018, 0.14, 0.018, tx, Hw + 0.74, tz, FER)); // épi de faîtage
      pieces.push(...chainesAngle(W, D, Hw));
    }
  } else {
    sorties.push([0.36, Hw + 0.58, -0.14]);
  }
  void hTourelle;
  return { geo: mergeGeometries(pieces), sorties };
}

// ---------- 7 · chapelle (clocher en façade, flèche, contreforts ancrés) ----------
function chapelle(n) {
  const W = 0.86;
  const D = 1.55;
  const Hw = 0.82;
  const R = 0.55;
  const nef = [...corps(D, W, Hw, R, n), ...toitDeuxPans(D, W, R, Hw, { varie: n === 0 ? 0.05 : 0, faitage: n < 2 })];
  for (const p of nef) {
    p.rotateY(Math.PI / 2);
    p.computeVertexNormals();
  }
  const pieces = [...nef];
  const T = 0.44;
  const zt = D / 2 - 0.05;
  const hSoub = 0.08 - FOND_SOUB;
  pieces.push(boite(T + 0.05, hSoub, T + 0.05, 0, FOND_SOUB + hSoub / 2, zt, PIERRE));
  pieces.push(boite(T, 1.75, T, 0, 0.08 + 1.75 / 2, zt, 0xffffff, 1));
  const fleche = new THREE.ConeGeometry(T * 0.76, 0.82, 4, 1);
  fleche.rotateY(Math.PI / 4);
  fleche.translate(0, 1.83 + 0.41, zt);
  pieces.push(piece(fleche, 0xffffff, 2, 0.04, 3));
  if (n < 2) {
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const b = boite(0.16, 0.26, 0.02, 0, 1.52, T / 2 + 0.005, 0x2a2420);
      b.rotateY(r);
      b.translate(0, 0, zt);
      b.computeVertexNormals();
      pieces.push(b);
    }
    pieces.push(...porte(0, 0.22, 0.42, zt + T / 2, n));
    const rosace = new THREE.CylinderGeometry(0.08, 0.08, 0.02, n === 0 ? 10 : 6);
    rosace.rotateX(Math.PI / 2);
    rosace.translate(0, 1.05, zt + T / 2 + 0.012);
    pieces.push(piece(rosace, VITRE, 4));
    for (const s of [-1, 1]) {
      for (const z of [-0.35, 0.15]) {
        pieces.push(...fenetre(z, 0.48, 0.1, 0.28, W / 2, s > 0 ? Math.PI / 2 : -Math.PI / 2, n, { volets: false }));
      }
    }
    if (n === 0) {
      pieces.push(boite(0.025, 0.22, 0.025, 0, 2.74, zt, FER));
      pieces.push(boite(0.12, 0.025, 0.025, 0, 2.78, zt, FER));
      // cloche dorée visible dans l'ouverture du clocher
      pieces.push(piece(new THREE.ConeGeometry(0.055, 0.08, 6).translate(0, 1.5, zt), 0xcfa44a));
      // contreforts ancrés jusqu'au fond
      const hContre = 0.56 - FOND_SOUB;
      for (const s of [-1, 1]) for (const z of [-0.6, -0.05]) pieces.push(boite(0.1, hContre, 0.14, s * (W / 2 + 0.04), FOND_SOUB + hContre / 2, z, PIERRE));
    }
  }
  return { geo: mergeGeometries(pieces), sorties: [] };
}

// ---------- 8 · moulin à vent (tour de pierre blanchie, chapeau conique, galerie) ----------
const MOYEU_MOULIN = [0, 1.48, 0.47];
function moulin(n) {
  const pieces = [];
  const seg = [10, 8, 6][n];
  const hSoub = 0.1 - FOND_SOUB;
  pieces.push(piece(new THREE.CylinderGeometry(0.5, 0.53, hSoub, seg).translate(0, FOND_SOUB + hSoub / 2, 0), PIERRE, 0, n === 0 ? 0.05 : 0, 4));
  pieces.push(piece(new THREE.CylinderGeometry(0.36, 0.47, 1.45, seg).translate(0, 0.1 + 0.725, 0), 0xffffff, 1, 0, 0));
  pieces.push(piece(new THREE.ConeGeometry(0.44, 0.55, seg).translate(0, 1.55 + 0.27, 0), 0xffffff, 2, n === 0 ? 0.05 : 0, 6));
  pieces.push(piece(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 6).rotateX(Math.PI / 2).translate(0, MOYEU_MOULIN[1], 0.33), BOIS));
  if (n < 2) {
    pieces.push(...porte(0, 0.2, 0.38, 0.465, n));
    pieces.push(...fenetre(0, 0.85, 0.1, 0.13, 0.425, 0, n, { volets: false }));
    pieces.push(...fenetre(0, 1.2, 0.09, 0.12, 0.395, Math.PI / 2, n, { volets: false }));
    if (n === 0) {
      // galerie de bois à mi-hauteur avec poteaux de garde-corps
      pieces.push(piece(new THREE.CylinderGeometry(0.58, 0.58, 0.04, seg).translate(0, 0.62, 0), BOIS_CLAIR, 0, 0.06, 8));
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        pieces.push(boite(0.024, 0.16, 0.024, Math.cos(a) * 0.55, 0.71, Math.sin(a) * 0.55, BOIS));
      }
    }
  }
  return { geo: mergeGeometries(pieces), sorties: [] };
}

// ---------- 9 · mairie / maison commune à beffroi et horloge ----------
function mairie(n) {
  const W = 1.32;
  const D = 0.92;
  const Hw = 0.96;
  const R = 0.36;
  const pieces = [...corps(W, D, Hw, 0, n), ...toitCroupe(W, D, R, Hw)];
  // beffroi central au sommet du toit
  const B = 0.34;
  pieces.push(boite(B, 0.56, B, 0, Hw + R + 0.16, 0.06, 0xffffff, 1));
  const toitB = new THREE.ConeGeometry(B * 0.82, 0.36, 4, 1);
  toitB.rotateY(Math.PI / 4);
  toitB.translate(0, Hw + R + 0.44 + 0.18, 0.06);
  pieces.push(piece(toitB, 0xffffff, 2, 0.04, 19));
  if (n < 2) {
    // grand perron et porte double en façade
    pieces.push(...porte(0, 0.26, 0.38, D / 2, n));
    for (const x of [-0.42, 0.42]) {
      pieces.push(...fenetre(x, 0.34, 0.15, 0.2, D / 2, 0, n));
      pieces.push(...fenetre(x, 0.74, 0.15, 0.2, D / 2, 0, n));
    }
    pieces.push(...fenetre(0, 0.74, 0.17, 0.22, D / 2, 0, n, { fleurs: true }));
    for (const x of [-0.36, 0, 0.36]) pieces.push(...fenetre(x, 0.74, 0.14, 0.18, D / 2, Math.PI, n, { volets: false }));
    for (const s of [-1, 1]) pieces.push(...fenetre(0, 0.74, 0.14, 0.18, W / 2, s * Math.PI / 2, n, { volets: false }));
    // cadran d'horloge sur la façade du beffroi
    const cadran = new THREE.CylinderGeometry(0.11, 0.11, 0.025, n === 0 ? 10 : 6);
    cadran.rotateX(Math.PI / 2);
    cadran.translate(0, Hw + R + 0.26, 0.06 + B / 2 + 0.008);
    pieces.push(piece(cadran, CADRE));
    if (n === 0) {
      // aiguilles de l'horloge, fronton au-dessus de l'entrée, bandeau et drapeau/mât
      pieces.push(boite(0.014, 0.07, 0.015, 0, Hw + R + 0.29, 0.06 + B / 2 + 0.022, FER));
      pieces.push(boite(0.055, 0.014, 0.015, 0.022, Hw + R + 0.26, 0.06 + B / 2 + 0.022, FER));
      pieces.push(boite(W + 0.03, 0.04, D + 0.03, 0, 0.54, 0, PIERRE_CLAIRE));
      pieces.push(...chainesAngle(W, D, Hw));
      // petit fronton d'entrée et colonnes
      pieces.push(boite(0.42, 0.04, 0.12, 0, 0.5, D / 2 + 0.05, PIERRE_CLAIRE));
      // mât et girouette au sommet du beffroi
      pieces.push(boite(0.02, 0.26, 0.02, 0, Hw + R + 0.92, 0.06, FER));
      pieces.push(boite(0.13, 0.07, 0.014, 0.065, Hw + R + 0.99, 0.06, 0xffffff, 3));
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

const CONSTRUCTEURS = [pecheur, etage, longere, croupe, colombage, boutique, manoir, chapelle, moulin, mairie];

/** Géométrie d'un modèle (0..9) à un niveau (0..2), pied en (0, 0, 0), façade vers +z ; et sorties de fumée. */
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

  const plafond = (modele) => (modele >= NB_MODELES_MAISONS ? 1 : PLAFONDS_VILLAGE.maisons);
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

  const ailes = new THREE.Mesh(ailesMoulin(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 }));
  ailes.castShadow = true;
  ailes.visible = false;
  groupe.add(ailes);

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
  let sources = [];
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
   * Pose les maisons, la chapelle, le moulin et la mairie de `village` (coordonnées logiques).
   * Chaque bâtiment s'ancre sur le plus bas entre son centre et le sol devant sa porte (borné), pour que
   * le perron et la porte posent toujours sur la terre visible sans flotter.
   */
  function poser(village, echelleMonde, yTerrain, cameraPos) {
    const liste = [];
    for (const m of village.maisons) liste.push({ ...m, couleurs: couleursMaison(m) });
    if (village.chapelle) liste.push({ ...village.chapelle, modele: 7, echelle: 1, lumiere: 0.8, couleurs: { mur: 0xeee8da, toit: TOITS[0][0], volet: BOIS } });
    if (village.moulin) liste.push({ ...village.moulin, modele: 8, echelle: 1, lumiere: 0, couleurs: { mur: 0xf2eee4, toit: 0x6b5038, volet: BOIS } });
    if (village.mairie) {
      const fondateur = village.lieux?.[0]?.fondateur ?? 'noeud-c';
      const coulFond = couleursMaison({ noeud: fondateur, style: 1, teinte: 0.2 }).volet;
      liste.push({ ...village.mairie, modele: 9, echelle: 1, lumiere: 0.9, couleurs: { mur: 0xf0e7d4, toit: TOITS[0][1], volet: coulFond } });
    }
    instances = liste.map((m) => {
      const x = m.x * echelleMonde;
      const z = m.z * echelleMonde;
      const ech = m.echelle ?? 1;
      const yC = yTerrain(m.x, m.z);
      const dP = ((AVANCE_PORTE[m.modele] ?? 0.48) * ech) / echelleMonde;
      const yP = yTerrain(m.x + Math.sin(m.rot) * dP, m.z + Math.cos(m.rot) * dP);
      // cale le seuil sur le sol devant la porte sans enterrer la maison sur l'arrière
      const y = Math.max(yC - 0.14, Math.min(yC, yP + 0.02)) - 0.015;
      const dist = cameraPos ? Math.hypot(cameraPos.x - x, cameraPos.y - y, cameraPos.z - z) : 100;
      return {
        x, y, z, rot: m.rot, modele: m.modele, echelle: ech, lumiere: m.lumiere ?? 0, couleurs: m.couleurs,
        fume: Boolean(m.fume), niveau: niveauDominant(dist, BANDES_MAISONS), niveaux: niveauxVisibles(dist, BANDES_MAISONS),
      };
    });
    sources = [];
    const v = new THREE.Vector3();
    for (const a of instances) {
      if (!a.fume || a.modele >= NB_MODELES_MAISONS || !sortiesModele[a.modele]?.length) continue;
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0, a.rot, 0);
      dummy.scale.setScalar(a.echelle);
      dummy.updateMatrix();
      v.set(...sortiesModele[a.modele][0]).applyMatrix4(dummy.matrix);
      const graine = Math.abs(a.x * 0.37 + a.z * 0.61);
      sources.push({ x: v.x, y: v.y, z: v.z, phase: graine % 1, force: 0.7 + 0.3 * ((graine * 7.3) % 1) });
    }
    sources = sources.slice(0, capFumee / PAR_CHEMINEE);
    fumee.count = sources.length * PAR_CHEMINEE;
    const mo = instances.find((a) => a.modele === 8);
    moulinMonde = mo ?? null;
    ailes.visible = Boolean(mo);
    reconstruire();
    if (cameraPos) derniereCam.copy(cameraPos);
  }

  function animer(temps) {
    const DUREE = 8;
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
        dummy.scale.setScalar(0.2 + 0.95 * p ** 0.75);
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
    uLumiereFumee.value = 1 - 0.62 * v;
  }

  function statsLOD() {
    const n = [0, 0, 0];
    for (const a of instances) n[a.niveau]++;
    return {
      total: instances.length,
      maisons: instances.filter((a) => a.modele < NB_MODELES_MAISONS).length,
      chapelle: instances.some((a) => a.modele === 7),
      moulin: instances.some((a) => a.modele === 8),
      mairie: instances.some((a) => a.modele === 9),
      lod0: n[0], lod1: n[1], lod2: n[2],
    };
  }

  return { groupe, poser, animer, mettreAJourLOD, reglerNuit, statsLOD, ailes };
}

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
