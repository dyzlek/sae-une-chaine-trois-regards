// O3 · Rues pavées, chemins de terre, escaliers sur les pentes, place pavée, réverbères et bancs (D-070 / D-072).
// Chaque rue unique (dédupliquée dans campagne.js : zéro superposition / zéro z-fighting) est construite avec :
// - une chaussée horizontale en travers (dévers strictement borné : aucun ruban tordu sur les talus) ;
// - des murets de soutènement / talus ancrés profondément dans le sol (−0,14 u) : rien ne flotte jamais ;
// - des marches de pierre nettes sur les tronçons pavés en pente (> 24 %) ;
// - des carrefours plats arrondis, une place pavée concentrique, des réverbères allumés la nuit et des bancs.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, smoothstep } from './alea.js';
import { hacher } from './village.js';
import { LARGEUR_RUE } from './campagne.js';
import { creerFumeeDouce } from './fumee.js';

const PAVES = [0xd2cdc2, 0xc7c2b6, 0xdad5ca, 0xc0bbb0].map((h) => new THREE.Color(h));
const ANNEAU_FONTAINE = new THREE.Color(0x9a958b);
const BORDURE_PAVE = new THREE.Color(0x888278);
const MURET_PIERRE = new THREE.Color(0x767066);
const CONTREMARCHE = new THREE.Color(0x9a9183);
const TERRE = [0xba9e76, 0xae9169, 0xc1a67e].map((h) => new THREE.Color(h));
const TALUS = new THREE.Color(0x7c6d4f);
const DALLE = new THREE.Color(0xc2b8a5);
const FER = 0x2c2e33;
const BOIS = 0x7c5a38;
const BOIS_SOMBRE = 0x563c24;
const PIERRE = 0x8f887d;
const FEU_LANTERNE = 0xffd27a;

/** Pièce colorée non indexée pour le mobilier de rue. */
function piece(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.normal) g.deleteAttribute('normal');
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export function creerRues() {
  const groupe = new THREE.Group();
  const materiau = new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 0.94, metalness: 0.02,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), materiau);
  mesh.receiveShadow = true;
  mesh.userData.detail = 'rues';
  groupe.add(mesh);

  const matMobilier = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
  const matFeux = new THREE.MeshBasicMaterial({ vertexColors: true });
  let mobilier = null;
  let feux = null;

  const halo = creerFumeeDouce(12, 0xffc66e);
  halo.mesh.material.blending = THREE.AdditiveBlending;
  halo.mesh.count = 0;
  halo.mesh.frustumCulled = false;
  halo.mesh.userData.detail = 'halos-rues';
  groupe.add(halo.mesh);

  let nbLanternes = 0;
  let nbBancs = 0;
  let nuit = 0.2;
  let posLanternes = [];
  let segmentsSurface = []; // segments de chaussée pour requêter la hauteur exacte des rues
  let disquesSurface = []; // carrefours et places pour requêter leur hauteur exacte
  const dummy = new THREE.Object3D();

  function viderMobilier() {
    for (const m of [mobilier, feux]) {
      if (!m) continue;
      groupe.remove(m);
      m.geometry.dispose();
    }
    mobilier = null;
    feux = null;
  }

  /**
   * Construit les rues, carrefours, places pavées, réverbères et bancs.
   * @param rues      polylignes [[x, z], …] en u logiques
   * @param E         échelle monde (3,4)
   * @param yTerrain  (lx, lz) → hauteur exacte du maillage du sol (u monde)
   * @param options   { meta, jonctions, places, lanternes, bancs, ville }
   */
  function poser(rues, E, yTerrain, options = {}) {
    const meta = options.meta ?? [];
    const jonctions = options.jonctions ?? [];
    const places = options.places ?? [];
    const lanternes = options.lanternes ?? [];
    const bancs = options.bancs ?? [];
    const estVille = Boolean(options.ville);

    const pos = [];
    const col = [];
    const c = new THREE.Color();
    segmentsSurface = [];
    disquesSurface = [];
    const quad = (a0, a1, b0, b1, colHexOrObj, shade = 1) => {
      pos.push(...a0, ...a1, ...b1, ...a0, ...b1, ...b0);
      c.copy(colHexOrObj).multiplyScalar(shade);
      for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
    };
    const tri = (a, b, d, colObj, shade = 1) => {
      pos.push(...a, ...b, ...d);
      c.copy(colObj).multiplyScalar(shade);
      for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
    };

    // Pré-calcule l'altitude exacte de chaque place (strictement au-dessus de toute bosse du terrain sous la place)
    const SEG_P = 24;
    const infoPlaces = places.map((p) => {
      const yC = yTerrain(p.x, p.z);
      let yMaxSol = yC;
      for (const frac of [0.45, 0.85, 1.06]) {
        for (let k = 0; k < SEG_P; k++) {
          const a = (k / SEG_P) * Math.PI * 2;
          const ys = yTerrain(p.x + Math.cos(a) * p.r * frac, p.z + Math.sin(a) * p.r * frac);
          if (ys > yMaxSol) yMaxSol = ys;
        }
      }
      const y0 = Math.max(yC + 0.044, yMaxSol + 0.028);
      return { p, yC, y0 };
    });

    // ---- 1. Rubans de rues dédupliqués : chaussée plane en travers, murets ancrés et marches sur les pentes ----
    const kRue = Math.pow(3.4 / Math.max(3.4, E), 0.6); // garde une largeur humaine quand l'archipel s'agrandit
    const rangs = [-1.18, -0.82, 0, 0.82, 1.18];
    (rues ?? []).forEach((rOrig, ri) => {
      const info = meta[ri] ?? {};
      const pave = Boolean(info.pave);
      const demi = ((info.largeur ?? LARGEUR_RUE) / 2) * kRue;
      // Raccorde proprement toute rue arrivant en bordure d'une place jusque dans la couronne pavée (zéro encoche)
      const r = rOrig.slice();
      if (r.length >= 2 && infoPlaces.length) {
        const raccorderBout = (idxBout) => {
          const pt = r[idxBout];
          for (const ip of infoPlaces) {
            const dx = pt[0] - ip.p.x;
            const dz = pt[1] - ip.p.z;
            const d = Math.hypot(dx, dz);
            if (d > ip.p.r * 0.88 && d < ip.p.r * 1.48) {
              const ux = dx / d;
              const uz = dz / d;
              const entree = [ip.p.x + ux * ip.p.r * 0.86, ip.p.z + uz * ip.p.r * 0.86];
              if (idxBout === 0) r.unshift(entree);
              else r.push(entree);
              break;
            }
          }
        };
        raccorderBout(0);
        raccorderBout(r.length - 1);
      }
      const pasEchant = pave ? 0.032 : 0.028;
      const pts = [];
      for (let k = 1; k < r.length; k++) {
        const [ax, az] = r[k - 1];
        const [bx, bz] = r[k];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 1e-4) continue;
        const n = Math.max(1, Math.ceil(segLen / pasEchant));
        for (let i = pts.length === 0 ? 0 : 1; i <= n; i++) {
          pts.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
        }
      }
      if (pts.length < 2) return;

      // Tangentes propres, rayon interne anti-pliage dans les virages serrés et altitude longitudinale lissée
      const cadre = pts.map(([x, z], i) => {
        const [px, pz] = pts[Math.max(0, i - 1)];
        const [nx, nz] = pts[Math.min(pts.length - 1, i + 1)];
        let tx = nx - px;
        let tz = nz - pz;
        const l = Math.hypot(tx, tz) || 1;
        tx /= l;
        tz /= l;
        let dG = demi;
        let dD = demi;
        if (i > 0 && i < pts.length - 1) {
          const ax = x - px;
          const az = z - pz;
          const bx = nx - x;
          const bz = nz - z;
          const d1 = Math.hypot(ax, az) || 1;
          const d2 = Math.hypot(bx, bz) || 1;
          const ux = ax / d1;
          const uz = az / d1;
          const vx = bx / d2;
          const vz = bz / d2;
          const dot = clamp(ux * vx + uz * vz, -1, 1);
          const angle = Math.acos(dot);
          if (angle > 0.05) {
            // Limite la demi-largeur côté intérieur du virage au rayon de courbure local : zéro pli / zéro face retournée
            const rCourbe = (Math.min(d1, d2) / (2 * Math.tan(angle / 2) || 1e-6)) * 0.68 / 1.18;
            const cross = ux * vz - uz * vx; // > 0 : virage vers +R (f > 0) ; < 0 : virage vers −R (f < 0)
            if (cross > 0) dD = Math.min(dD, Math.max(demi * 0.22, rCourbe));
            else dG = Math.min(dG, Math.max(demi * 0.22, rCourbe));
          }
        }
        const lxL = x - tz * dG * -0.82;
        const lzL = z + tx * dG * -0.82;
        const lxR = x - tz * dD * 0.82;
        const lzR = z + tx * dD * 0.82;
        const yL = yTerrain(lxL, lzL);
        const yC = yTerrain(x, z);
        const yR = yTerrain(lxR, lzR);
        return { x, z, tx, tz, dG, dD, yL, yC, yR };
      });
      // Lisse les largeurs dG / dD pour une transition de virage progressive
      for (let passe = 0; passe < 2; passe++) {
        const gPrev = cadre.map((c0) => c0.dG);
        const dPrev = cadre.map((c0) => c0.dD);
        for (let i = 1; i < cadre.length - 1; i++) {
          cadre[i].dG = Math.min(gPrev[i], 0.25 * gPrev[i - 1] + 0.5 * gPrev[i] + 0.25 * gPrev[i + 1]);
          cadre[i].dD = Math.min(dPrev[i], 0.25 * dPrev[i - 1] + 0.5 * dPrev[i] + 0.25 * dPrev[i + 1]);
        }
      }

      const hOff = pave ? 0.036 : 0.03;
      const yAx = cadre.map((c0) => {
        // légère surélévation si un talus affleure le côté amont, mais plafonnée à +0,075 u pour rester posée
        const yAmont = Math.min(Math.max(c0.yL, c0.yR), c0.yC + 0.075);
        return Math.max(c0.yC, (c0.yC + yAmont) * 0.5) + hOff;
      });
      // Lissage longitudinal doux sur les points intérieurs (les extrémités restent collées aux carrefours et places)
      for (let passe = 0; passe < 2; passe++) {
        const prev = yAx.slice();
        for (let i = 1; i < yAx.length - 1; i++) {
          yAx[i] = Math.max(cadre[i].yC + hOff * 0.65, 0.25 * prev[i - 1] + 0.5 * prev[i] + 0.25 * prev[i + 1]);
        }
      }
      // Aligne doucement l'arrivée de toute rue sur la hauteur plane de la place pavée
      if (infoPlaces.length) {
        for (let i = 0; i < cadre.length; i++) {
          for (const ip of infoPlaces) {
            const d = Math.hypot(cadre[i].x - ip.p.x, cadre[i].z - ip.p.z);
            if (d < ip.p.r * 1.28) {
              const tPl = 1 - smoothstep(ip.p.r * 0.94, ip.p.r * 1.28, d);
              yAx[i] = yAx[i] * (1 - tPl) + (ip.y0 - 0.004) * tPl;
            }
          }
        }
      }

      const deversMax = pave ? 0.014 : 0.022;
      const anneau = cadre.map((c0, i) => {
        const yCentre = yAx[i];
        const yBordL = yCentre + clamp(c0.yL - c0.yC, -deversMax, deversMax) * 0.5 - (pave ? 0.008 : 0.009);
        const yBordR = yCentre + clamp(c0.yR - c0.yC, -deversMax, deversMax) * 0.5 - (pave ? 0.008 : 0.009);
        const dropL = yBordL - yTerrain(c0.x - c0.tz * c0.dG * -1.18, c0.z + c0.tx * c0.dG * -1.18);
        const dropR = yBordR - yTerrain(c0.x - c0.tz * c0.dD * 1.18, c0.z + c0.tx * c0.dD * 1.18);
        const ptsR = rangs.map((f, bi) => {
          const dCote = f < 0 ? c0.dG : c0.dD;
          const lx = c0.x - c0.tz * dCote * f;
          const lz = c0.z + c0.tx * dCote * f;
          let y;
          if (bi === 0) y = Math.min(yTerrain(lx, lz), yBordL) - (pave ? 0.14 : 0.12);
          else if (bi === 4) y = Math.min(yTerrain(lx, lz), yBordR) - (pave ? 0.14 : 0.12);
          else if (bi === 1) y = yBordL;
          else if (bi === 2) y = yCentre;
          else y = yBordR;
          return [lx * E, y, lz * E];
        });
        ptsR.dropL = dropL;
        ptsR.dropR = dropR;
        return ptsR;
      });

      for (let i = 1; i < anneau.length; i++) {
        const [ax, az] = pts[i - 1];
        const [bx, bz] = pts[i];
        const rSurf = Math.max(cadre[i - 1].dG, cadre[i - 1].dD, cadre[i].dG, cadre[i].dD) * 1.15;
        segmentsSurface.push({
          ax, az, ya: yAx[i - 1], bx, bz, yb: yAx[i], r: rSurf,
          x0: Math.min(ax, bx) - rSurf, x1: Math.max(ax, bx) + rSurf,
          z0: Math.min(az, bz) - rSurf, z1: Math.max(az, bz) + rSurf,
        });
        const h = hacher(pts[i][0], pts[i][1], 120 + ri);
        const v = 0.93 + 0.12 * h;
        const ds = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * E;
        const dy = yAx[i] - yAx[i - 1];
        const escalier = pave && ds > 0.02 && Math.abs(dy) / ds > 0.24 && Math.abs(dy) > 0.022;

        for (let b = 0; b < rangs.length - 1; b++) {
          const a0 = anneau[i - 1][b];
          const a1 = anneau[i - 1][b + 1];
          const b0 = anneau[i][b];
          const b1 = anneau[i][b + 1];
          const estBord = b === 0 || b === 3;
          if (escalier && !estBord) {
            // Marche de pierre nette : giron horizontal + contremarche verticale orientée vers l'aval
            const colGiron = PAVES[(i + b + Math.floor(h * 4)) % PAVES.length];
            if (dy > 0) {
              const m0 = [a0[0], b0[1], a0[2]];
              const m1 = [a1[0], b1[1], a1[2]];
              quad(a0, a1, m0, m1, CONTREMARCHE, v * 0.86); // contremarche vers l'arrière (−T)
              quad(m0, m1, b0, b1, colGiron, Math.min(1.06, v * 1.04)); // giron plat (+Y)
              if (b === 1) tri(a0, m0, b0, BORDURE_PAVE, 0.85);
              if (b === 2) tri(a1, b1, m1, BORDURE_PAVE, 0.85);
            } else {
              const m0 = [b0[0], a0[1], b0[2]];
              const m1 = [b1[0], a1[1], b1[2]];
              quad(a0, a1, m0, m1, colGiron, Math.min(1.06, v * 1.04)); // giron plat (+Y)
              quad(m0, m1, b0, b1, CONTREMARCHE, v * 0.86); // contremarche vers l'avant (+T)
              if (b === 1) tri(a0, m0, b0, BORDURE_PAVE, 0.85);
              if (b === 2) tri(a1, b1, m1, BORDURE_PAVE, 0.85);
            }
            continue;
          }
          let colQuad;
          let ombrage = v;
          if (pave) {
            const muret = estBord && ((b === 0 && (anneau[i].dropL > 0.08 || anneau[i - 1].dropL > 0.08))
              || (b === 3 && (anneau[i].dropR > 0.08 || anneau[i - 1].dropR > 0.08)));
            colQuad = estBord ? (muret ? MURET_PIERRE : BORDURE_PAVE) : PAVES[(i + b + Math.floor(h * 4)) % PAVES.length];
            if (muret) ombrage *= 0.9;
          } else {
            colQuad = estBord ? TALUS : TERRE[(i + b) % TERRE.length];
          }
          quad(a0, a1, b0, b1, colQuad, ombrage);
        }
        // quelques pierres plates (dalles) posées sur les chemins de terre battue, calées sur la chaussée plane
        if (!pave && i % 5 === 2 && h > 0.32) {
          const [cx, cz] = pts[i];
          const { tx, tz } = cadre[i];
          const lat = (h - 0.65) * demi * 0.78;
          const sx = cx - tz * lat;
          const sz = cz + tx * lat;
          const yd = yAx[i] + 0.006;
          const r = 0.052 + 0.018 * (h % 0.5);
          const wx = sx * E;
          const wz = sz * E;
          quad(
            [wx - r * 0.9, yd, wz + r],
            [wx + r, yd, wz + r * 0.8],
            [wx - r, yd, wz - r * 0.8],
            [wx + r * 0.9, yd, wz - r],
            DALLE,
            0.94 + 0.1 * h,
          );
        }
      }
    });

    // ---- 2. Carrefours arrondis et plats (omis sur le pourtour d'une place pour éviter toute excroissance) ----
    const SEG_J = 10;
    for (const j of jonctions) {
      if (places.some((p) => Math.hypot(j.x - p.x, j.z - p.z) < p.r * 1.38)) continue;
      const yC = yTerrain(j.x, j.z);
      const y0 = yC + (j.pave ? 0.038 : 0.031);
      const centre = [j.x * E, y0, j.z * E];
      const rInt = j.r * kRue * 0.9;
      const rExt = j.r * kRue * 1.24;
      disquesSurface.push({ x: j.x, z: j.z, r: rInt * 1.05, y: y0 });
      const deversJ = j.pave ? 0.016 : 0.022;
      const colInt = j.pave ? PAVES[0] : TERRE[0];
      const colExt = j.pave ? BORDURE_PAVE : TALUS;
      for (let k = 0; k < SEG_J; k++) {
        const a0 = (k / SEG_J) * Math.PI * 2;
        const a1 = ((k + 1) / SEG_J) * Math.PI * 2;
        const x0i = j.x + Math.cos(a0) * rInt;
        const z0i = j.z + Math.sin(a0) * rInt;
        const x1i = j.x + Math.cos(a1) * rInt;
        const z1i = j.z + Math.sin(a1) * rInt;
        const x0e = j.x + Math.cos(a0) * rExt;
        const z0e = j.z + Math.sin(a0) * rExt;
        const x1e = j.x + Math.cos(a1) * rExt;
        const z1e = j.z + Math.sin(a1) * rExt;
        const y0i = yC + clamp(yTerrain(x0i, z0i) - yC, -deversJ, deversJ) * 0.5 + (j.pave ? 0.03 : 0.024);
        const y1i = yC + clamp(yTerrain(x1i, z1i) - yC, -deversJ, deversJ) * 0.5 + (j.pave ? 0.03 : 0.024);
        const p0i = [x0i * E, y0i, z0i * E];
        const p1i = [x1i * E, y1i, z1i * E];
        const p0e = [x0e * E, Math.min(yTerrain(x0e, z0e), y0i) - 0.13, z0e * E];
        const p1e = [x1e * E, Math.min(yTerrain(x1e, z1e), y1i) - 0.13, z1e * E];
        const v = 0.94 + 0.1 * hacher(j.x + k, j.z, 125);
        tri(centre, p1i, p0i, j.pave ? PAVES[k % PAVES.length] : colInt, v);
        quad(p0i, p1i, p0e, p1e, colExt, v);
      }
    }

    // ---- 3. Place pavée (dalles concentriques en pierre calcaire parfaitement planes et bordure ancrée) ----
    for (const { p, y0 } of infoPlaces) {
      const centre = [p.x * E, y0, p.z * E];
      disquesSurface.push({ x: p.x, z: p.z, r: p.r * 1.08, y: y0 });
      const rayons = [p.r * 0.36, p.r * 0.72, p.r * 1.05, p.r * 1.2];
      const anneaux = rayons.map((ray, ri) => Array.from({ length: SEG_P }, (_, k) => {
        const a = (k / SEG_P) * Math.PI * 2;
        const lx = p.x + Math.cos(a) * ray;
        const lz = p.z + Math.sin(a) * ray;
        const ySol = yTerrain(lx, lz);
        let y;
        if (ri <= 1) y = y0;
        else if (ri === 2) y = y0 - 0.004;
        else y = Math.min(ySol, y0) - 0.16;
        return [lx * E, y, lz * E];
      }));
      for (let k = 0; k < SEG_P; k++) {
        const kn = (k + 1) % SEG_P;
        const h1 = hacher(p.x + k, p.z, 127);
        const h2 = hacher(p.x, p.z + k, 128);
        const v1 = 0.96 + 0.07 * h1;
        const v2 = 0.96 + 0.07 * h2;
        const cCoeur = estVille ? ANNEAU_FONTAINE : PAVES[k % 2];
        const cInt = PAVES[(k + Math.floor(h1 * 2)) % PAVES.length];
        const cExt = PAVES[(k + 2 + Math.floor(h2 * 2)) % PAVES.length];
        tri(centre, anneaux[0][kn], anneaux[0][k], cCoeur, 0.97 + 0.05 * h1);
        quad(anneaux[0][k], anneaux[0][kn], anneaux[1][k], anneaux[1][kn], cInt, v1);
        quad(anneaux[1][k], anneaux[1][kn], anneaux[2][k], anneaux[2][kn], cExt, v2);
        quad(anneaux[2][k], anneaux[2][kn], anneaux[3][k], anneaux[3][kn], BORDURE_PAVE, 0.94 + 0.06 * h1);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    mesh.geometry.dispose();
    mesh.geometry = g;

    // ---- 4. Mobilier de rue : réverbères en fer forgé + bancs de bois ancrés dans le sol ----
    viderMobilier();
    const piecesMob = [];
    const piecesFeux = [];
    posLanternes = [];

    for (const l of lanternes) {
      const wx = l.x * E;
      const wz = l.z * E;
      const y = yTerrain(l.x, l.z);
      // socle de pierre et fût de fer ancrés jusqu'à y − 0,24
      piecesMob.push(piece(new THREE.CylinderGeometry(0.042, 0.058, 0.36, 6).translate(wx, y - 0.06, wz), PIERRE));
      piecesMob.push(piece(new THREE.CylinderGeometry(0.016, 0.024, 0.62, 6).translate(wx, y + 0.38, wz), FER));
      piecesMob.push(piece(new THREE.CylinderGeometry(0.055, 0.036, 0.025, 6).translate(wx, y + 0.69, wz), FER));
      piecesMob.push(piece(new THREE.ConeGeometry(0.068, 0.058, 6).translate(wx, y + 0.81, wz), FER));
      piecesFeux.push(piece(new THREE.CylinderGeometry(0.044, 0.036, 0.085, 6).translate(wx, y + 0.74, wz), FEU_LANTERNE));
      posLanternes.push([wx, y + 0.74, wz]);
    }
    for (const b of bancs) {
      const wx = b.x * E;
      const wz = b.z * E;
      const yP = hauteur(b.x, b.z);
      const y = yP !== null ? Math.max(yTerrain(b.x, b.z), yP) : yTerrain(b.x, b.z);
      const m = new THREE.Matrix4().makeRotationY(b.rot).setPosition(wx, y, wz);
      const ajouter = (geo, hex) => piecesMob.push(piece(geo.applyMatrix4(m), hex));
      // pieds ancrés jusqu'à −0,16 pour ne jamais flotter
      for (const s of [-0.12, 0.12]) {
        ajouter(new THREE.BoxGeometry(0.028, 0.25, 0.08).translate(s, -0.025, 0), BOIS_SOMBRE);
        ajouter(new THREE.BoxGeometry(0.024, 0.14, 0.024).translate(s, 0.17, -0.038), BOIS_SOMBRE);
      }
      ajouter(new THREE.BoxGeometry(0.32, 0.022, 0.095).translate(0, 0.105, 0), BOIS); // assise
      ajouter(new THREE.BoxGeometry(0.32, 0.06, 0.02).translate(0, 0.21, -0.042), BOIS); // dossier
    }

    if (piecesMob.length) {
      mobilier = new THREE.Mesh(mergeGeometries(piecesMob), matMobilier);
      mobilier.castShadow = true;
      mobilier.receiveShadow = true;
      mobilier.userData.detail = 'mobilier-rues';
      groupe.add(mobilier);
    }
    if (piecesFeux.length) {
      feux = new THREE.Mesh(mergeGeometries(piecesFeux), matFeux);
      feux.userData.detail = 'feux-rues';
      groupe.add(feux);
    }
    nbLanternes = lanternes.length;
    nbBancs = bancs.length;
    majHalos();
  }

  function majHalos() {
    matFeux.color.setScalar(0.55 + 2.0 * nuit);
    const actif = nuit > 0.25 ? Math.min(posLanternes.length, halo.opacites.count) : 0;
    const op = 0.58 * Math.min(1, Math.max(0, (nuit - 0.25) * 2.6));
    for (let i = 0; i < actif; i++) {
      const [x, y, z] = posLanternes[i];
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.85);
      dummy.updateMatrix();
      halo.mesh.setMatrixAt(i, dummy.matrix);
      halo.opacites.setX(i, op);
    }
    halo.mesh.count = actif;
    if (actif) {
      halo.mesh.instanceMatrix.needsUpdate = true;
      halo.opacites.needsUpdate = true;
    }
  }

  function reglerNuit(v) {
    nuit = v;
    majHalos();
  }

  reglerNuit(0.2);

  /**
   * Hauteur exacte de la surface de chaussée / carrefour / place au point logique `(lx, lz)`,
   * ou `null` hors des rues et places (évite que les pieds et roues s'enfoncent dans le pavage).
   */
  function hauteur(lx, lz) {
    let best = null;
    for (let i = 0; i < disquesSurface.length; i++) {
      const d = disquesSurface[i];
      const dx = lx - d.x;
      const dz = lz - d.z;
      if (dx * dx + dz * dz <= d.r * d.r) {
        if (best === null || d.y > best) best = d.y;
      }
    }
    for (let i = 0; i < segmentsSurface.length; i++) {
      const s = segmentsSurface[i];
      if (lx < s.x0 || lx > s.x1 || lz < s.z0 || lz > s.z1) continue;
      const vx = s.bx - s.ax;
      const vz = s.bz - s.az;
      const l2 = vx * vx + vz * vz;
      const t = l2 > 1e-10 ? clamp(((lx - s.ax) * vx + (lz - s.az) * vz) / l2, 0, 1) : 0;
      const dx = lx - (s.ax + vx * t);
      const dz = lz - (s.az + vz * t);
      if (dx * dx + dz * dz <= s.r * s.r) {
        const y = s.ya + (s.yb - s.ya) * t;
        if (best === null || y > best) best = y;
      }
    }
    return best;
  }

  return {
    groupe,
    mesh,
    poser,
    hauteur,
    reglerNuit,
    stats: () => ({
      trianglesRues: (mesh.geometry.attributes.position ? mesh.geometry.attributes.position.count / 3 : 0)
        + (mobilier ? mobilier.geometry.attributes.position.count / 3 : 0),
      lanternesRue: nbLanternes,
      bancsPlace: nbBancs,
    }),
  };
}
