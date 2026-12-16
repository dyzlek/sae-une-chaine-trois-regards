// O3 · Ports du village (village.js) : digue de pierre à blocs avec parapet, enrochements, musoir et feu
// vert, lampadaires et bittes d'amarrage ; ponton de bois sur pieux ; barques peintes amarrées qui dansent
// sur la houle ; caisses, tonneaux, casiers et filets qui sèchent près du quai.
// Les ouvrages sont fusionnés en un seul maillage (reconstruit quand le village change), les feux en un
// second, sans éclairage, qui s'illumine le soir ; les barques sont instanciées (coque peinte + intérieur).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLAFONDS_VILLAGE, hacher } from './village.js';
import { hauteurMer } from './navigation.js';

export const PIERRES = [0x9a958c, 0x8f8a82, 0xa39d92, 0x878279, 0x948e84];
export const DALLE = 0xb1a999;
export const BOIS = [0x9a7552, 0x8c6a49, 0xa47c57, 0x93714f];
export const BOIS_SOMBRE = 0x4a3423;
const FER = 0x2b2d30;
const COQUES = [0xf2efe8, 0x2f6fa8, 0xc0432f, 0x2f7d5a, 0xe2b53c, 0x3b4a5e];

/** Pièce de couleur unie (légère variation par face), prête à fusionner. */
export function piece(geo, hex, varie = 0, graine = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.normal) g.deleteAttribute('normal');
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color(hex);
  for (let f = 0; f + 2 < p.count; f += 3) {
    const k = varie ? 1 + (hacher(p.getX(f) + p.getY(f + 1), p.getZ(f) + p.getY(f + 2), graine) - 0.5) * 2 * varie : 1;
    for (let v = 0; v < 3; v++) {
      col[(f + v) * 3] = c.r * k;
      col[(f + v) * 3 + 1] = c.g * k;
      col[(f + v) * 3 + 2] = c.b * k;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// ==================== barque ====================

/** Coque de barque (proue vers +z) : bordé extérieur (`exterieur`) ou intérieur, bancs et avirons. */
export function geometrieBarque(exterieur) {
  const L = 0.74;
  const W = 0.28;
  const H = 0.15;
  const n = 10;
  const pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  const quad = (a, b, c, d) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  const S = [];
  for (let i = 0; i <= n; i++) {
    const z = -L / 2 + (i / n) * L;
    const u = (2 * z) / L;
    const w = (W / 2) * (u < 0 ? 1 - 0.42 * u * u : Math.max(0.02, 1 - Math.pow(u, 2.2)));
    const yb = H * (1 + 0.28 * u * u * (u > 0 ? 1.3 : 0.7));
    const yq = -0.05 * (1 - 0.5 * Math.abs(u)) + (u > 0.75 ? (u - 0.75) * 0.25 : 0);
    S.push({ bG: [-w, yb, z], cG: [-w * 0.8, 0.02, z], q: [0, yq, z], cD: [w * 0.8, 0.02, z], bD: [w, yb, z], w, yb });
  }
  for (let i = 0; i < n; i++) {
    const a = S[i];
    const b = S[i + 1];
    if (exterieur) {
      quad(a.cG, a.bG, b.bG, b.cG);
      quad(a.bD, a.cD, b.cD, b.bD);
      quad(a.q, a.cG, b.cG, b.q);
      quad(a.cD, a.q, b.q, b.cD);
    } else {
      // intérieur : mêmes faces, retournées, un peu en retrait ; plancher
      const r = (p) => [p[0] * 0.9, p[1] + 0.012, p[2]];
      quad(r(a.cG), r(b.cG), r(b.bG), r(a.bG));
      quad(r(a.bD), r(b.bD), r(b.cD), r(a.cD));
      quad(r(a.cG), r(a.cD), r(b.cD), r(b.cG));
    }
  }
  const s0 = S[0];
  if (exterieur) quad(s0.cG, s0.cD, s0.bD, s0.bG); // tableau arrière
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const pieces = [piece(g, exterieur ? 0xffffff : 0x9a7552, exterieur ? 0 : 0.05, 3)];
  if (exterieur) {
    // liston de bois sur le plat-bord
    for (let i = 0; i < n; i++) {
      for (const s of [-1, 1]) {
        const a = S[i];
        const b = S[i + 1];
        const A = new THREE.Vector3(s * a.w, a.yb, a.bG[2]);
        const B = new THREE.Vector3(s * b.w, b.yb, b.bG[2]);
        const d = B.clone().sub(A);
        const lis = new THREE.BoxGeometry(0.025, 0.025, d.length() + 0.01);
        lis.lookAt(d);
        const m = A.add(B).multiplyScalar(0.5);
        lis.translate(m.x, m.y, m.z);
        pieces.push(piece(lis, 0xd9d2c4));
      }
    }
  } else {
    for (const z of [-0.18, 0.08]) pieces.push(piece(new THREE.BoxGeometry(W * 0.86, 0.025, 0.07).translate(0, H * 0.72, z), 0x7a5a3a));
    // deux avirons rangés dans la barque
    for (const s of [-1, 1]) {
      const av = new THREE.BoxGeometry(0.025, 0.018, 0.62);
      av.rotateY(s * 0.08);
      av.translate(s * 0.05, H * 0.8, 0.0);
      pieces.push(piece(av, 0xb08a5c));
    }
  }
  const res = mergeGeometries(pieces);
  res.computeBoundingSphere();
  return res;
}

// ==================== ouvrages ====================

/** Repère d'un port dans le monde : origine au rivage, axe `u` vers le large, latéral `n`. */
function repere(p, E) {
  return {
    ox: p.x * E,
    oz: p.z * E,
    ux: p.dx,
    uz: p.dz,
    nx: -p.dz,
    nz: p.dx,
    angle: Math.atan2(p.dx, p.dz),
    at(d, c) {
      return [this.ox + this.ux * d + this.nx * c, this.oz + this.uz * d + this.nz * c];
    },
  };
}

/** Boîte alignée sur l'axe du port : `long` le long de l'axe, `larg` en travers, centrée en (d, c, y). */
function boiteAxe(R, long, larg, haut, d, c, y, hex, varie = 0, graine = 0) {
  const g = new THREE.BoxGeometry(larg, haut, long);
  g.rotateY(R.angle);
  const [x, z] = R.at(d, c);
  g.translate(x, y, z);
  return piece(g, hex, varie, graine);
}

function cylindreEn(r0, r1, h, seg, x, y, z, hex, varie = 0) {
  return piece(new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z), hex, varie, 4);
}

const Y_QUAI = 0.46;
export const Y_PONTON = 0.3;

/** Digue : blocs de pierre, marches d'accès côté terre (dégagées de la place), parapet côté large, musoir rond, feu vert, bittes, lampadaire et enrochements ancrés jusqu'au fond. */
function digue(p, R, E, yTerrain, pieces, feux, places = []) {
  const L = p.digue.longueur * E;
  const larg = 0.95;
  let d0 = -0.24 * E;
  for (const pl of places ?? []) {
    const dxPl = pl.x * E - R.ox;
    const dzPl = pl.z * E - R.oz;
    const dPl = dxPl * R.ux + dzPl * R.uz;
    const cPl = dxPl * R.nx + dzPl * R.nz;
    if (Math.abs(cPl) < pl.r * E * 1.28 + larg * 0.65) {
      // Laisse la place pavée et ses étals entièrement dégagés : la digue et ses marches démarrent devant la bordure
      d0 = Math.max(d0, dPl + pl.r * E * 1.24 + 0.5);
    }
  }
  d0 = Math.min(d0, L - 1.2);
  const fond = -1.7;
  const H = Y_QUAI - fond;
  const pas = 0.56;
  let k = 0;
  for (let d = d0; d < L - 0.01; d += pas, k++) {
    const l = Math.min(pas, L - d);
    const jit = (hacher(d, R.ox, 1) - 0.5) * 0.03;
    // Corps de maçonnerie jointif (zéro fente transparente entre blocs), joints visibles sur le dallage supérieur
    pieces.push(boiteAxe(R, l + 0.004, larg, H + jit, d + l / 2, 0, fond + (H + jit) / 2, PIERRES[k % PIERRES.length], 0.04, k));
    // dallage du dessus, un peu plus clair
    pieces.push(boiteAxe(R, l - 0.03, larg - 0.04, 0.03, d + l / 2, 0, Y_QUAI + jit + 0.005, DALLE, 0.05, k + 50));
  }
  // marches d'accès en pierre côté terre (d < d0), côté dégagé du parapet, ancrées jusqu'au fond
  const cEsc = p.cote * 0.08;
  const largEsc = larg - 0.18;
  const profMarche = 0.115;
  const hautMarche = 0.095;
  for (let s = 0; s < 4; s++) {
    const dM = d0 - (s + 0.5) * profMarche;
    const yHaut = Y_QUAI - (s + 1) * hautMarche;
    const [sx, sz] = R.at(dM, cEsc);
    const ySolM = yTerrain ? yTerrain(sx / E, sz / E) : 0;
    if (s > 0 && yHaut < ySolM - 0.035) break;
    const hBloc = Math.max(0.12, yHaut - (fond + 0.4));
    pieces.push(boiteAxe(R, profMarche + 0.015, largEsc, hBloc, dM, cEsc, (fond + 0.4) + hBloc / 2, PIERRES[(s + 1) % PIERRES.length], 0.04, 80 + s));
    pieces.push(boiteAxe(R, profMarche + 0.01, largEsc + 0.02, 0.024, dM, cEsc, yHaut + 0.004, DALLE, 0.04, 90 + s));
    // limon bas en gradins dans le prolongement du parapet sur les deux premières marches
    if (s < 2) {
      const yLimonHaut = yHaut + (s === 0 ? 0.23 : 0.19);
      const hLimon = Math.max(0.14, yLimonHaut - (fond + 0.4));
      pieces.push(boiteAxe(R, profMarche + 0.015, 0.16, hLimon, dM, -p.cote * (larg / 2 - 0.08), (fond + 0.4) + hLimon / 2, PIERRES[2], 0.04, 95 + s));
    }
  }
  // musoir rond et feu de port (tour blanche à bande verte, lanterne verte)
  const [mx, mz] = R.at(L, 0);
  pieces.push(cylindreEn(0.62, 0.66, H, 12, mx, fond + H / 2, mz, PIERRES[1], 0.04));
  pieces.push(cylindreEn(0.6, 0.6, 0.03, 12, mx, Y_QUAI + 0.005, mz, DALLE));
  pieces.push(cylindreEn(0.11, 0.14, 0.8, 8, mx, Y_QUAI + 0.4, mz, 0xf1eee6));
  pieces.push(cylindreEn(0.125, 0.13, 0.2, 8, mx, Y_QUAI + 0.45, mz, 0x2f8f4e));
  pieces.push(cylindreEn(0.14, 0.14, 0.03, 8, mx, Y_QUAI + 0.82, mz, FER));
  pieces.push(piece(new THREE.ConeGeometry(0.1, 0.12, 8).translate(mx, Y_QUAI + 1.0, mz), FER));
  feux.push(piece(new THREE.CylinderGeometry(0.075, 0.075, 0.13, 8).translate(mx, Y_QUAI + 0.9, mz), 0x6dffa0));
  // parapet côté large (opposé au ponton)
  const cp = -p.cote * (larg / 2 - 0.08);
  const lp = Math.max(0, L - d0 - 0.7);
  pieces.push(boiteAxe(R, lp, 0.16, 0.28, d0 + lp / 2, cp, Y_QUAI + 0.14, PIERRES[2], 0.05, 9));
  // bittes d'amarrage côté ponton
  const cb = p.cote * (larg / 2 - 0.1);
  for (let d = 0.9; d < L - 0.5; d += 1.1) {
    const [x, z] = R.at(d, cb);
    pieces.push(cylindreEn(0.045, 0.055, 0.14, 7, x, Y_QUAI + 0.07, z, FER));
    pieces.push(cylindreEn(0.065, 0.065, 0.03, 7, x, Y_QUAI + 0.15, z, FER));
  }
  // lampadaire à mi-digue, contre le parapet
  {
    const [x, z] = R.at(L * 0.45, cp * 0.55);
    pieces.push(cylindreEn(0.022, 0.03, 0.85, 6, x, Y_QUAI + 0.43, z, FER));
    pieces.push(cylindreEn(0.07, 0.05, 0.03, 6, x, Y_QUAI + 0.9, z, FER));
    pieces.push(piece(new THREE.ConeGeometry(0.075, 0.06, 6).translate(x, Y_QUAI + 1.02, z), FER));
    feux.push(piece(new THREE.CylinderGeometry(0.05, 0.04, 0.08, 6).translate(x, Y_QUAI + 0.95, z), 0xffd27a));
  }
  // enrochements côté large et autour du musoir : talus sur deux rangs, chaque bloc ancré jusqu'au fond marin (−1,7 u)
  const ce = -p.cote * (larg / 2 + 0.22);
  const ceBas = -p.cote * (larg / 2 + 0.46);
  let r = 0;
  for (let d = 0.2; d < L + 0.2; d += 0.3, r++) {
    const taille = 0.17 + 0.13 * hacher(d, R.ox, 3);
    const [x, z] = R.at(d, ce + (hacher(d, 2, r) - 0.5) * 0.14);
    pieces.push(rocher(x, z, r, taille, -0.06 + taille * 0.32, fond));
    if (r % 2 === 0) {
      const [xb, zb] = R.at(d + 0.12, ceBas + (hacher(d, 5, r) - 0.5) * 0.16);
      pieces.push(rocher(xb, zb, r + 40, taille * 1.08, -0.32 + taille * 0.18, fond));
    }
  }
  for (let a = -0.6; a <= 1.6; a += 0.4, r++) {
    const ang = a * p.cote * -1;
    const cx = Math.sin(ang) * 0.78;
    const [x, z] = R.at(L + Math.cos(ang) * 0.75, -p.cote * Math.abs(cx));
    const taille = 0.2 + 0.1 * hacher(x, z, 4);
    pieces.push(rocher(x, z, r, taille, -0.06 + taille * 0.32, fond));
    const [xb, zb] = R.at(L + Math.cos(ang) * 0.98, -p.cote * Math.abs(Math.sin(ang) * 1.02));
    pieces.push(rocher(xb, zb, r + 60, taille * 1.05, -0.34 + taille * 0.15, fond));
  }
}

/** Bloc d'enrochement : chapeau facetté à la ligne d'eau + socle rocheux évasé ancré dans le fond marin (jamais flottant). */
function rocher(x, z, k, taille, yCouronne = -0.06 + taille * 0.32, fond = -1.7) {
  const rotY = hacher(x, z, k) * 6.28;
  const hSocle = Math.max(0.35, yCouronne - fond);
  const socle = new THREE.CylinderGeometry(taille * 0.92, taille * 1.55, hSocle, 6);
  socle.rotateY(rotY + 0.4);
  socle.translate(x, fond + hSocle / 2, z);

  const chapeau = new THREE.IcosahedronGeometry(taille, 0);
  chapeau.scale(1.22, 0.78, 1);
  chapeau.rotateY(rotY);
  chapeau.rotateX((hacher(z, x, k) - 0.5) * 0.45);
  chapeau.translate(x, yCouronne, z);

  return mergeGeometries([
    piece(socle, PIERRES[(k + 1) % PIERRES.length], 0.07, k + 17),
    piece(chapeau, PIERRES[k % PIERRES.length], 0.08, k),
  ]);
}

/** Ponton : platelage de planches exactes de d0 à d1, marches d'accès côté rivage, longerons et pieux. */
function ponton(p, R, E, yTerrain, pieces) {
  const d0 = p.ponton.debut * E;
  const d1 = p.ponton.fin * E;
  const c = p.ponton.decalage * E;
  const larg = 0.52;
  const nbPlanches = Math.max(2, Math.round((d1 - d0) / 0.125));
  const pasPlanche = (d1 - d0) / nbPlanches;
  for (let k = 0; k < nbPlanches; k++) {
    const dc = d0 + (k + 0.5) * pasPlanche;
    pieces.push(boiteAxe(R, Math.max(0.06, pasPlanche - 0.015), larg, 0.03, dc, c, Y_PONTON, BOIS[k % BOIS.length], 0.03, k));
  }
  // marches d'accès en bois côté rivage (d < d0) jusqu'au sol, jamais dans le vide
  const profM = 0.115;
  const hautM = 0.09;
  for (let s = 0; s < 3; s++) {
    const dM = d0 - (s + 0.5) * profM;
    const yHaut = Y_PONTON - (s + 1) * hautM;
    const [sx, sz] = R.at(dM, c);
    const ySolM = yTerrain ? yTerrain(sx / E, sz / E) : 0;
    if (s > 0 && yHaut < ySolM - 0.035) break;
    pieces.push(boiteAxe(R, profM - 0.008, larg, 0.03, dM, c, yHaut, BOIS[(s + 2) % BOIS.length], 0.03, 120 + s));
    const hSupport = Math.max(0.12, yHaut - 0.015 - (-1.2));
    pieces.push(boiteAxe(R, profM * 0.88, larg - 0.04, hSupport, dM, c, -1.2 + hSupport / 2, BOIS_SOMBRE, 0.02, 130 + s));
  }
  for (const s of [-1, 1]) pieces.push(boiteAxe(R, d1 - d0, 0.06, 0.07, (d0 + d1) / 2, c + s * (larg / 2 - 0.06), Y_PONTON - 0.05, BOIS_SOMBRE));
  // pieux du fond jusqu'au-dessus du tablier (ils le tiennent), le long des deux bords
  const bas = -2.0;
  const haut = Y_PONTON + 0.14;
  for (let d = d0 + 0.15; d <= d1 + 0.01; d += 0.7) {
    for (const s of [-1, 1]) {
      const [x, z] = R.at(Math.min(d, d1 - 0.05), c + s * (larg / 2 + 0.02));
      pieces.push(cylindreEn(0.045, 0.05, haut - bas, 6, x, (haut + bas) / 2, z, BOIS_SOMBRE));
    }
  }
  // traverses sous le tablier, d'un pieu à l'autre
  for (let d = d0 + 0.15; d <= d1 + 0.01; d += 0.7) pieces.push(boiteAxe(R, 0.07, larg + 0.08, 0.06, Math.min(d, d1 - 0.05), c, Y_PONTON - 0.07, BOIS_SOMBRE));
}

/** Abords du port : caisses, tonneaux, casiers et filets près de la racine de la digue. */
function abords(village, p, R, E, yTerrain, pieces) {
  // (le puits ou la fontaine de la place sont posés par cultures.js, D-068 : l'ancien puits faisait doublon)
  // près de la racine de la digue, côté ponton
  const L = (lx, lz) => yTerrain(lx / E, lz / E);
  const place = village?.places?.[0] ?? null;
  const objets = [
    ['caisse', -0.35, p.cote * 0.95], ['caisse', -0.48, p.cote * 1.02], ['caisse', -0.4, p.cote * 0.98, 0.17],
    ['tonneau', -0.62, p.cote * 0.85], ['tonneau', -0.7, p.cote * 1.0],
    ['casier', -0.22, -p.cote * 0.95], ['casier', -0.38, -p.cote * 1.05],
    ['filet', -0.28, -p.cote * 1.25],
  ];
  for (const [type, d, c, dy = 0] of objets) {
    const [x, z] = R.at(d * E * 0.5, c * E * 0.25);
    // Ne déborde jamais sur la place du marché ni sous un étal (D-078)
    if (place && Math.hypot(x / E - place.x, z / E - place.z) < place.r + 0.16) continue;
    const y = Math.max(L(x, z), 0.02) + dy;
    const rot = R.angle + (hacher(x, z, 7) - 0.5) * 0.8;
    if (type === 'caisse') pieces.push(piece(new THREE.BoxGeometry(0.2, 0.15, 0.2).rotateY(rot).translate(x, y + 0.075, z), BOIS[2], 0.05));
    if (type === 'tonneau') {
      pieces.push(cylindreEn(0.09, 0.08, 0.24, 8, x, y + 0.12, z, 0x7a5232, 0.04));
      pieces.push(cylindreEn(0.093, 0.093, 0.025, 8, x, y + 0.17, z, FER));
    }
    if (type === 'casier') {
      const g = new THREE.CylinderGeometry(0.1, 0.1, 0.28, 8, 1, false, 0, Math.PI);
      g.rotateZ(Math.PI / 2);
      g.rotateY(rot);
      g.translate(x, y + 0.02, z);
      pieces.push(piece(g, 0x6f8a5a, 0.06));
      pieces.push(piece(new THREE.BoxGeometry(0.2, 0.02, 0.28).rotateY(rot + Math.PI / 2).translate(x, y + 0.01, z), 0x8a6a48));
    }
    if (type === 'filet') {
      // tas de filets avec ses flotteurs
      const g = new THREE.IcosahedronGeometry(0.2, 1);
      g.scale(1.3, 0.38, 1);
      g.rotateY(rot);
      g.translate(x, y + 0.04, z);
      pieces.push(piece(g, 0x2f5a52, 0.1, 3));
      for (let f = 0; f < 4; f++) {
        const a = rot + f * 1.6;
        pieces.push(piece(new THREE.IcosahedronGeometry(0.035, 0).translate(x + Math.cos(a) * 0.17, y + 0.1, z + Math.sin(a) * 0.12), 0xe8792f));
      }
    }
  }
}

// ==================== système ====================

export function creerSystemePort() {
  const groupe = new THREE.Group();
  const matOuvrages = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, side: THREE.DoubleSide });
  const matFeux = new THREE.MeshBasicMaterial({ vertexColors: true });
  let ouvrages = null;
  let feux = null;

  const cap = PLAFONDS_VILLAGE.barques + PLAFONDS_VILLAGE.hameaux;
  const matBarque = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.7, side: THREE.DoubleSide });
  const coques = new THREE.InstancedMesh(geometrieBarque(true), matBarque, cap);
  coques.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
  const interieurs = new THREE.InstancedMesh(geometrieBarque(false), matBarque, cap);
  // Clapotis doux autour de chaque barque amarrée (anneaux d'écume à fleur d'eau, D-077 / D-080)
  const geoClapot = new THREE.RingGeometry(0.18, 0.22, 16).rotateX(-Math.PI / 2);
  const matClapot = new THREE.MeshBasicMaterial({ color: 0xf4fcff, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
  const clapots = new THREE.InstancedMesh(geoClapot, matClapot, cap);
  clapots.renderOrder = 3;
  clapots.userData.detail = 'clapot-barques';
  for (const m of [coques, interieurs]) {
    m.count = 0;
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    groupe.add(m);
  }
  clapots.count = 0;
  clapots.frustumCulled = false;
  groupe.add(clapots);
  let barques = [];
  let derniereAmplitude = 0.1;
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();

  function vider() {
    for (const m of [ouvrages, feux]) {
      if (!m) continue;
      groupe.remove(m);
      m.geometry.dispose();
    }
    ouvrages = null;
    feux = null;
  }

  /** Construit les ouvrages des ports de `village` (coordonnées logiques) et pose les barques. */
  function poser(village, E, yTerrain) {
    vider();
    const pieces = [];
    const lumieres = [];
    for (const [i, p] of village.ports.entries()) {
      const R = repere(p, E);
      if (p.digue) digue(p, R, E, yTerrain, pieces, lumieres, village.places);
      ponton(p, R, E, yTerrain, pieces);
      if (i === 0) abords(village, p, R, E, yTerrain, pieces);
    }
    if (pieces.length) {
      ouvrages = new THREE.Mesh(mergeGeometries(pieces), matOuvrages);
      ouvrages.castShadow = true;
      ouvrages.receiveShadow = true;
      ouvrages.userData.detail = 'ouvrages-port';
      groupe.add(ouvrages);
    }
    if (lumieres.length) {
      feux = new THREE.Mesh(mergeGeometries(lumieres), matFeux);
      groupe.add(feux);
    }
    barques = village.barques.slice(0, cap).map((b) => ({
      x: b.x * E, z: b.z * E, cap: b.cap, phase: b.phase,
      couleur: COQUES[Math.floor(hacher(b.x, b.z, 12) * COQUES.length)],
    }));
    coques.count = barques.length;
    interieurs.count = barques.length;
    clapots.count = barques.length;
    barques.forEach((b, i) => coques.setColorAt(i, c.setHex(b.couleur)));
    coques.instanceColor.needsUpdate = true;
    animer(0, derniereAmplitude);
  }

  /** Barques qui dansent sur la houle et tirent un peu sur leur amarre. */
  function animer(temps, amplitude = derniereAmplitude) {
    derniereAmplitude = amplitude;
    for (let i = 0; i < barques.length; i++) {
      const b = barques[i];
      const y = hauteurMer(b.x, b.z, temps, amplitude);
      const e = 0.4;
      const pente = (hauteurMer(b.x + Math.sin(b.cap) * e, b.z + Math.cos(b.cap) * e, temps, amplitude) - y) / e;
      const travers = (hauteurMer(b.x + Math.cos(b.cap) * e, b.z - Math.sin(b.cap) * e, temps, amplitude) - y) / e;
      dummy.position.set(b.x, y - 0.03, b.z);
      dummy.rotation.set(-pente * 0.8, b.cap + Math.sin(temps * 0.3 + b.phase) * 0.09, travers * 0.8 + Math.sin(temps * 1.3 + b.phase) * 0.025, 'YXZ');
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      coques.setMatrixAt(i, dummy.matrix);
      interieurs.setMatrixAt(i, dummy.matrix);
      // Clapotis doux qui s'élargit à fleur d'eau autour de la coque au rythme de la houle
      const onde = ((temps * 0.45 + b.phase) % 1 + 1) % 1;
      const sc = 0.92 + onde * 0.38;
      dummy.position.set(b.x, y + 0.008, b.z);
      dummy.rotation.set(0, b.cap, 0);
      dummy.scale.set(sc * 0.88, 1, sc * 2.05);
      dummy.updateMatrix();
      clapots.setMatrixAt(i, dummy.matrix);
    }
    if (barques.length) {
      coques.instanceMatrix.needsUpdate = true;
      interieurs.instanceMatrix.needsUpdate = true;
      clapots.instanceMatrix.needsUpdate = true;
    }
  }

  /** Feux du port : pâles le jour, vifs la nuit. */
  function reglerNuit(v) {
    matFeux.color.setScalar(0.55 + 1.9 * v);
  }

  reglerNuit(0.2);
  return { groupe, poser, animer, reglerNuit, stats: () => ({ ports: barques.length ? 1 : 0, barques: barques.length }) };
}
