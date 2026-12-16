// O3 · 4 modèles de bateaux low-poly (même grammaire que phares.js) avec système LOD à 3 niveaux :
//   - LOD0 (proche) : modèle héros (filières, haubans, étais, hublots, ancres, pare-battages, feux, grue…)
//   - LOD1 (moyen)  : coque, superstructures, mâts, bômes, voiles et fanions ; plus aucun cordage ni accastillage
//   - LOD2 (loin)   : silhouette (coque à 5 sections, un bloc, un mât, les voiles)
// Chaque bateau fusionne ses pièces en 1 géométrie par niveau → 1 InstancedMesh par modèle et par niveau.
// Règle de construction : chaque pièce est posée sur la coque (pont, bord, largeur réelle à cet
// endroit, donnés par `mesurer`) ou tenue par un cordage ; rien ne flotte dans le vide.
// Modèles : 0 sloop breton (noeud-a, Cyan) · 1 chalutier (noeud-b, Ambre) · 2 goélette (noeud-c, Violet)
//           · 3 baliseur, navire des phares (~25 %, pavillon à la couleur du nœud par instance).

import * as THREE from 'three';
import { niveauxVisibles, niveauDominant, materiauFondu } from './fondu-lod.js';
import { positionSurTrajet, hauteurMer, VITESSE_BATEAU } from './navigation.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLAFONDS, NOEUDS_VISUEL } from './decors.js';

/** Échelle des modèles dans le monde (coques de 1,9 à 2,4 u, à côté des phares de ~3,8 u). */
export const ECHELLE_BATEAU = 0.72;

/** Seuils de distance caméra (u) avec hystérésis, plus courts que ceux des phares (bateaux plus petits). */
/** Bandes de fondu (distance caméra, u) : LOD0 ↔ LOD1 puis LOD1 ↔ LOD2 (fondu-lod.js). */
export const BANDES_BATEAUX = { bande1: [38, 52], bande2: [80, 100] };

export const MODELES_BATEAUX = ['sloop', 'chalutier', 'goelette', 'baliseur'];

/**
 * Modèle d'un bateau, déterministe : le nœud donne le modèle (double encodage §3.2 : forme et couleur),
 * sauf ~25 % de baliseurs tirés de la phase du voilier (déjà issue de Mulberry32 dans decors.js).
 */
export function choisirModeleBateau(v, i) {
  const graine = Math.abs(Math.floor((v.phase ?? 0) * 10000)) + i * 31;
  if (graine % 4 === 3) return 3;
  return v.noeud === 'noeud-a' ? 0 : v.noeud === 'noeud-b' ? 1 : 2;
}


// ==================== primitives (comme phares.js) ====================

function piece(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.attributes.uv) g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const c = new THREE.Color(hex);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.computeVertexNormals();
  return g;
}
function boite(w, h, d, x, y, z, hex) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return piece(g, hex);
}
function cylindre(rt, rb, h, seg, x, y, z, hex, rx = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return piece(g, hex);
}
function cone(r, h, seg, x, y, z, hex) {
  const g = new THREE.ConeGeometry(r, h, seg);
  g.translate(x, y, z);
  return piece(g, hex);
}
function sphere(r, x, y, z, hex) {
  const g = new THREE.IcosahedronGeometry(r, 0);
  g.translate(x, y, z);
  return piece(g, hex);
}
/** Anneau vertical ; ry = 0 : plaqué contre une paroi de normale z, ry = PI/2 : normale x. */
function tore(r, t, x, y, z, hex, ry = 0) {
  const g = new THREE.TorusGeometry(r, t, 4, 10);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return piece(g, hex);
}
/** Barre ou cordage tendu entre deux points (mâts, haubans, étais, bômes, câbles). */
function cordage(a, b, r, hex, seg = 4) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  const m = A.add(B).multiplyScalar(0.5);
  g.translate(m.x, m.y, m.z);
  return piece(g, hex);
}
const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
/** Voile plane : polygone dans le plan XY (x = axe du bateau), mince épaisseur, à la cote z. */
function voile(points, z, hex) {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) s.lineTo(x, y);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false });
  g.translate(0, 0, z - 0.01);
  return piece(g, hex);
}
/** Pièces gardées seulement si `ok` (filtrage par niveau de LOD). */
const si = (ok, ...pieces) => (ok ? pieces : []);

// ==================== coque lofée ====================

/** Forme mesurable d'une coque : demi-largeur au bord w(x), plat-bord bord(x), pont(x), demi-largeur du pont demi(x). */
export function mesurer({ L, W, H, tableau = 0.7, tonture = 0.25 }) {
  const forme = (x) => {
    const u = Math.max(-1, Math.min(1, (2 * x) / L));
    const w = (W / 2) * (u < 0 ? 1 - (1 - tableau) * u * u : Math.max(0, 1 - Math.pow(u, 2.4)));
    const yd = H + tonture * H * u * u * (u > 0 ? 1.4 : 0.6);
    return { u, w, yd };
  };
  return {
    forme,
    w: (x) => forme(x).w,
    bord: (x) => forme(x).yd,
    pont: (x) => forme(x).yd - 0.06,
    demi: (x) => forme(x).w * 0.93,
  };
}

/** Coque proue vers +x : bordé haut, liseré, carène, pont, pavois intérieur (sauf LOD2), tableau arrière. */
function coque(opts, couleurs, niveau) {
  const { L, H, D } = opts;
  const sections = [14, 8, 5][niveau];
  const m = mesurer(opts);
  const pos = [];
  const col = [];
  const tri = (a, b, c, hex) => {
    const k = new THREE.Color(hex);
    for (const p of [a, b, c]) {
      pos.push(...p);
      col.push(k.r, k.g, k.b);
    }
  };
  const quad = (a, b, c, d, hex) => {
    tri(a, b, c, hex);
    tri(a, c, d, hex);
  };
  const S = [];
  for (let i = 0; i <= sections; i++) {
    const x = -L / 2 + (i / sections) * L;
    const { u, w, yd } = m.forme(x);
    const yb = H * 0.42;
    const yq = -D * (1 - 0.35 * Math.abs(u)) + (u > 0.8 ? (u - 0.8) * D * 2.6 : 0);
    S.push({
      dG: [x, yd, -w], lG: [x, yb, -w * 0.97], bG: [x, 0, -w * 0.82], q: [x, yq, 0],
      bD: [x, 0, w * 0.82], lD: [x, yb, w * 0.97], dD: [x, yd, w],
      pG: [x, yd - 0.06, -w * 0.93], pD: [x, yd - 0.06, w * 0.93],
    });
  }
  for (let i = 0; i < sections; i++) {
    const a = S[i];
    const b = S[i + 1];
    quad(a.lG, b.lG, b.dG, a.dG, couleurs.haut);
    quad(a.dD, b.dD, b.lD, a.lD, couleurs.haut);
    quad(a.bG, b.bG, b.lG, a.lG, couleurs.bande);
    quad(a.lD, b.lD, b.bD, a.bD, couleurs.bande);
    quad(a.q, b.q, b.bG, a.bG, couleurs.carene);
    quad(a.bD, b.bD, b.q, a.q, couleurs.carene);
    quad(a.pG, b.pG, b.pD, a.pD, couleurs.pont);
    if (niveau < 2) {
      quad(a.dG, b.dG, b.pG, a.pG, couleurs.pavois ?? couleurs.haut);
      quad(a.pD, b.pD, b.dD, a.dD, couleurs.pavois ?? couleurs.haut);
    }
  }
  const s0 = S[0];
  quad(s0.dD, s0.lD, s0.lG, s0.dG, couleurs.haut);
  quad(s0.lD, s0.bD, s0.bG, s0.lG, couleurs.bande);
  tri(s0.bD, s0.q, s0.bG, couleurs.carene);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return { ...m, geo: g };
}

// ==================== accastillage (LOD0) ====================

/** Filières : chandeliers plantés sur le pont, au ras du bord réel, deux lisses qui suivent la courbe. */
function rambarde(c, x0, x1, n, hex, h = 0.17) {
  const out = [];
  for (const s of [-1, 1]) {
    let haut = null;
    let mi = null;
    for (let i = 0; i <= n; i++) {
      const x = x0 + (i / n) * (x1 - x0);
      const z = s * Math.max(0.02, c.demi(x) - 0.03);
      const y = c.pont(x);
      out.push(cordage([x, y, z], [x, y + h, z], 0.011, hex));
      const nh = [x, y + h, z];
      const nm = [x, y + h * 0.5, z];
      if (haut) out.push(cordage(haut, nh, 0.013, hex), cordage(mi, nm, 0.009, hex));
      haut = nh;
      mi = nm;
    }
  }
  return out;
}
function hublots(x0, x1, n, y, z, hex) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? x0 : x0 + (i / (n - 1)) * (x1 - x0);
    for (const s of [-1, 1]) {
      out.push(cylindre(0.045, 0.045, 0.03, 6, x, y, s * z, hex, Math.PI / 2));
      out.push(tore(0.047, 0.01, x, y, s * (z + 0.012), 0xb8bec6));
    }
  }
  return out;
}
function bouee(x, y, z) {
  return [tore(0.085, 0.028, x, y, z, 0xf4f1ea), tore(0.086, 0.029, x, y, z + Math.sign(z) * 0.002, 0xe0533d)];
}
function pareBattages(c, xs, hex) {
  const out = [];
  for (const x of xs) {
    for (const s of [-1, 1]) out.push(tore(0.055, 0.024, x, c.bord(x) * 0.62, s * (c.w(x) * 0.985 + 0.02), hex));
  }
  return out;
}
/** Ancre (verge, jas, bras en V, pattes, organeau) plaquée sur chaque flanc avant. */
function ancres(c, x, hex) {
  const out = [];
  for (const s of [-1, 1]) {
    const z = s * (c.w(x) + 0.015);
    const y = c.bord(x) - 0.12;
    out.push(
      cordage([x, y - 0.08, z], [x, y + 0.07, z], 0.012, hex),
      cordage([x - 0.05, y + 0.055, z], [x + 0.05, y + 0.055, z], 0.01, hex),
      cordage([x, y - 0.08, z], [x - 0.06, y - 0.03, z], 0.012, hex),
      cordage([x, y - 0.08, z], [x + 0.06, y - 0.03, z], 0.012, hex),
      cone(0.02, 0.04, 3, x - 0.065, y - 0.015, z, hex),
      cone(0.02, 0.04, 3, x + 0.065, y - 0.015, z, hex),
      tore(0.018, 0.006, x, y + 0.09, z, hex),
    );
  }
  return out;
}
function bittes(c, x, z, hex) {
  const y = c.pont(x);
  return [cylindre(0.025, 0.028, 0.08, 6, x - 0.04, y + 0.04, z, hex), cylindre(0.025, 0.028, 0.08, 6, x + 0.04, y + 0.04, z, hex)];
}
/** Haubans : du capelage au plat-bord, au droit du mât, des deux côtés (via les barres de flèche si données). */
function haubans(c, xm, yHaut, hex, barre = null) {
  const out = [];
  for (const s of [-1, 1]) {
    const pied = [xm - 0.05, c.bord(xm - 0.05), s * (c.w(xm - 0.05) - 0.01)];
    if (barre) {
      const b = [xm, barre.y, s * barre.demi];
      out.push(cordage([xm, yHaut, 0], b, 0.006, hex), cordage(b, pied, 0.006, hex));
    } else {
      out.push(cordage([xm, yHaut, 0], pied, 0.006, hex));
    }
  }
  return out;
}

// ==================== palette commune (celle des phares) ====================

const CYAN = NOEUDS_VISUEL['noeud-a'].couleur;
const AMBRE = NOEUDS_VISUEL['noeud-b'].couleur;
const VIOLET = NOEUDS_VISUEL['noeud-c'].couleur;
const BLANC = 0xf4f1ea;
const ARDOISE = 0x2a3342;
const BOIS = 0x6b462b;
const BOIS_CLAIR = 0xa87a4f;
const PONT = 0xc49a6c;
const CARENE = 0x8a2f2a;
const VOILE = 0xf7f2e6;
const VOILE_TAN = 0xc9764a;
const OR = 0xe8b948;
const VITRE = 0x1f2a38;
const ROUGE = 0xd9463b;
const GRIS = 0x8b939c;
const NOIR = 0x1d2128;
const ORANGE = 0xf08a24;
const FEU_BABORD = 0xe0453a;
const FEU_TRIBORD = 0x3cc46a;
const FILET = 0x3f6e5a;

// ==================== 1 · Sloop breton (noeud-a, Cyan) ====================

const COQUE_SLOOP = { L: 2.6, W: 0.9, H: 0.42, D: 0.32, tableau: 0.65 };

function sloop(n) {
  const c = coque(COQUE_SLOOP, { haut: BOIS_CLAIR, bande: CYAN, carene: CARENE, pont: PONT, pavois: BOIS }, n);
  const xm = 0.25;
  const ym = c.pont(xm);
  const hm = 2.5;
  const tete = [xm, ym + hm - 0.06, 0];
  const bout = [1.85, c.bord(1.28) + 0.09, 0];
  const yC = c.pont(-0.2);
  const yA = c.bord(-1.3);
  const yK = c.pont(-0.86);
  return mergeGeometries([
    c.geo,
    // rouf
    boite(0.8, 0.24, 0.5, -0.2, yC + 0.1, 0, BLANC),
    ...si(n < 2, boite(0.86, 0.04, 0.56, -0.2, yC + 0.24, 0, BOIS)),
    ...si(n === 0,
      boite(0.2, 0.06, 0.22, -0.48, yC + 0.29, 0, BOIS_CLAIR),
      cordage([-0.5, yC + 0.29, 0.2], [0.1, yC + 0.29, 0.2], 0.012, BOIS),
      cordage([-0.5, yC + 0.29, -0.2], [0.1, yC + 0.29, -0.2], 0.012, BOIS),
      ...hublots(-0.45, 0.05, 3, yC + 0.11, 0.25, VITRE),
      // cockpit, winchs, safran et barre franche
      boite(0.5, 0.02, 0.4, -0.86, yK + 0.01, 0, BOIS),
      boite(0.5, 0.08, 0.08, -0.86, yK + 0.04, 0.2, BOIS_CLAIR),
      boite(0.5, 0.08, 0.08, -0.86, yK + 0.04, -0.2, BOIS_CLAIR),
      cylindre(0.035, 0.045, 0.08, 8, -0.66, c.pont(-0.66) + 0.04, 0.3, GRIS),
      cylindre(0.035, 0.045, 0.08, 8, -0.66, c.pont(-0.66) + 0.04, -0.3, GRIS),
      boite(0.2, 0.62, 0.04, -1.39, yA - 0.26, 0, BOIS),
      cordage([-1.37, yA + 0.04, 0], [-0.96, c.pont(-0.96) + 0.2, 0], 0.02, BOIS),
      // emplanture, barres de flèche, haubans, étai, sous-barbe, pataras, écoutes
      cylindre(0.07, 0.08, 0.05, 6, xm, ym + 0.025, 0, BOIS),
      boite(0.03, 0.03, 0.56, xm, ym + 1.5, 0, BOIS),
      ...haubans(c, xm, ym + 2.35, ARDOISE, { y: ym + 1.5, demi: 0.27 }),
      cordage(tete, bout, 0.006, ARDOISE),
      cordage(bout, [1.27, 0.05, 0], 0.006, ARDOISE),
      cordage([xm, ym + hm - 0.02, 0], [-1.28, yA + 0.02, 0], 0.006, ARDOISE),
      cordage([-0.8, ym + 0.5, 0], [-0.86, yK + 0.08, 0], 0.006, ARDOISE),
      cordage([0.62, ym + 0.4, 0], [0.45, c.pont(0.45) + 0.02, c.demi(0.45) - 0.05], 0.005, ARDOISE),
      // filières, bouée, ancres, taquets
      ...rambarde(c, -1.22, 1.05, 10, GRIS),
      ...bouee(-1.14, c.pont(-1.14) + 0.1, c.demi(-1.14) + 0.01),
      ...ancres(c, 1.0, NOIR),
      ...bittes(c, 1.05, 0, ARDOISE),
    ),
    // mât, beaupré et bôme
    cylindre(0.03, 0.045, hm, [6, 5, 4][n], xm, ym + hm / 2, 0, BOIS),
    ...si(n < 2,
      cordage([1.1, c.bord(1.1) + 0.02, 0], bout, 0.028, BOIS),
      cordage([xm - 0.03, ym + 0.46, 0], [-0.86, ym + 0.5, 0], 0.025, BOIS),
    ),
    // grand-voile et foc (envergué sur l'étai)
    voile([[xm - 0.04, ym + 0.49], [-0.84, ym + 0.53], [xm - 0.04, ym + 2.4]], 0, VOILE),
    voile([lerp3(bout, tete, 0.04), lerp3(tete, bout, 0.1), [0.62, ym + 0.4]].map((q) => [q[0], q[1]]), 0, VOILE),
    // bande cyan des deux côtés de la grand-voile + fanion
    ...si(n < 2,
      voile([[xm - 0.05, ym + 1.0], [-0.56, ym + 1.0], [-0.5, ym + 1.12], [xm - 0.05, ym + 1.12]], 0.018, CYAN),
      voile([[xm - 0.05, ym + 1.0], [-0.56, ym + 1.0], [-0.5, ym + 1.12], [xm - 0.05, ym + 1.12]], -0.018, CYAN),
      voile([[xm, ym + hm + 0.02], [xm, ym + hm - 0.1], [xm + 0.32, ym + hm - 0.04]], 0, CYAN),
    ),
  ]);
}

// ==================== 2 · Chalutier (noeud-b, Ambre) ====================

const COQUE_CHALUTIER = { L: 2.8, W: 1.05, H: 0.55, D: 0.36, tableau: 0.8, tonture: 0.35 };

function chalutier(n) {
  const c = coque(COQUE_CHALUTIER, { haut: AMBRE, bande: BLANC, carene: CARENE, pont: 0x7d7f84, pavois: 0xd99a14 }, n);
  const xT = 0.35;
  const p = c.pont(xT);
  const xF = -0.08;
  const pF = c.pont(xF);
  const xM = 1.0;
  const pM = c.pont(xM);
  const xD = -0.88;
  const pD = c.pont(xD);
  const xG = -1.25;
  const pG = c.pont(xG);
  const zG = c.demi(xG) - 0.04;
  const xC = -0.42;
  const pC = c.pont(xC);
  return mergeGeometries([
    c.geo,
    // timonerie (LOD2 : un seul bloc)
    ...si(n < 2,
      boite(0.66, 0.4, 0.66, xT, p + 0.18, 0, BLANC),
      boite(0.6, 0.24, 0.62, xT + 0.02, p + 0.5, 0, BLANC),
      boite(0.02, 0.13, 0.52, xT + 0.33, p + 0.52, 0, VITRE),
      boite(0.46, 0.13, 0.02, xT + 0.02, p + 0.52, 0.315, VITRE),
      boite(0.46, 0.13, 0.02, xT + 0.02, p + 0.52, -0.315, VITRE),
      boite(0.72, 0.05, 0.74, xT + 0.04, p + 0.645, 0, ARDOISE),
    ),
    ...si(n === 2, boite(0.66, 0.64, 0.66, xT, p + 0.3, 0, BLANC), boite(0.72, 0.05, 0.72, xT, p + 0.645, 0, ARDOISE)),
    // cheminée, mât avant, portique (silhouette gardée jusqu'au LOD2)
    cylindre(0.08, 0.1, 0.8, 6, xF, pF + 0.38, 0.18, ARDOISE),
    cylindre(0.025, 0.035, 1.1, [5, 5, 4][n], xM, pM + 0.55, 0, GRIS),
    ...si(n < 2,
      cylindre(0.088, 0.088, 0.08, 6, xF, pF + 0.62, 0.18, AMBRE),
      cylindre(0.02, 0.025, 0.42, 5, xT, p + 0.88, 0, GRIS),
      boite(0.34, 0.025, 0.06, xT, p + 1.1, 0, ARDOISE),
      // enrouleur de filet, filet, portique et panneaux de chalut
      boite(0.22, 0.4, 0.04, xD, pD + 0.18, 0.33, GRIS),
      boite(0.22, 0.4, 0.04, xD, pD + 0.18, -0.33, GRIS),
      cylindre(0.15, 0.15, 0.6, 8, xD, pD + 0.25, 0, FILET, Math.PI / 2),
      cordage([xD - 0.1, pD + 0.38, 0], [-1.42, c.bord(-1.4) + 0.03, 0], 0.05, FILET),
      cordage([-1.42, c.bord(-1.4) + 0.03, 0], [-1.62, -0.02, 0], 0.045, FILET),
      boite(0.05, 0.3, 0.22, -1.5, pG + 0.35, 0.28, ARDOISE),
      boite(0.05, 0.3, 0.22, -1.5, pG + 0.35, -0.28, ARDOISE),
    ),
    cordage([xG, pG, zG], [xG, pG + 0.95, zG], 0.03, GRIS, n < 2 ? 6 : 4),
    cordage([xG, pG, -zG], [xG, pG + 0.95, -zG], 0.03, GRIS, n < 2 ? 6 : 4),
    cordage([xG, pG + 0.95, -zG - 0.02], [xG, pG + 0.95, zG + 0.02], 0.035, GRIS, n < 2 ? 6 : 4),
    ...si(n === 0,
      boite(0.02, 0.13, 0.4, xT - 0.29, p + 0.52, 0, VITRE),
      boite(0.16, 0.3, 0.02, xT - 0.15, p + 0.15, 0.335, BOIS),
      boite(0.16, 0.3, 0.02, xT - 0.15, p + 0.15, -0.335, BOIS),
      ...hublots(xT + 0.06, xT + 0.22, 2, p + 0.24, 0.335, VITRE),
      // vergue des feux de route, radar, gyrophare
      boite(0.03, 0.03, 0.32, xT, p + 0.92, 0, GRIS),
      sphere(0.03, xT, p + 0.92, 0.16, FEU_TRIBORD),
      sphere(0.03, xT, p + 0.92, -0.16, FEU_BABORD),
      cylindre(0.03, 0.03, 0.03, 6, xT, p + 1.08, 0, GRIS),
      sphere(0.04, xT + 0.25, p + 0.7, 0.25, OR),
      // étais du mât avant, feu de tête de mât, guindeau, ancres
      cordage([xM, pM + 1.05, 0], [1.38, c.bord(1.38), 0], 0.006, ARDOISE),
      cordage([xM, pM + 1.0, 0], [xT + 0.3, p + 0.67, 0], 0.006, ARDOISE),
      sphere(0.03, xM, pM + 1.12, 0, OR),
      boite(0.16, 0.1, 0.22, 1.18, c.pont(1.18) + 0.05, 0, ARDOISE),
      cylindre(0.04, 0.04, 0.3, 6, 1.18, c.pont(1.18) + 0.08, 0, GRIS, Math.PI / 2),
      ...ancres(c, 1.08, NOIR),
      // pont de travail : panneau de cale, caisses, flotteurs, bittes, axe de l'enrouleur
      boite(0.36, 0.06, 0.36, xC, pC + 0.02, 0, ARDOISE),
      boite(0.38, 0.02, 0.38, xC, pC + 0.055, 0, GRIS),
      boite(0.18, 0.1, 0.14, xC - 0.05, pC + 0.04, -0.33, 0x3b82c4),
      boite(0.18, 0.1, 0.14, xC - 0.05, pC + 0.14, -0.33, 0x3b82c4),
      boite(0.18, 0.1, 0.14, xC + 0.16, pC + 0.04, -0.33, 0x3b82c4),
      sphere(0.06, xC + 0.02, pC + 0.05, 0.33, ROUGE),
      sphere(0.06, xC + 0.15, pC + 0.05, 0.36, OR),
      sphere(0.06, xC + 0.1, pC + 0.15, 0.34, ROUGE),
      ...bittes(c, -1.0, 0.36, ARDOISE),
      ...bittes(c, -1.0, -0.36, ARDOISE),
      cylindre(0.04, 0.04, 0.7, 6, xD, pD + 0.25, 0, GRIS, Math.PI / 2),
      // poulies et câbles des panneaux
      sphere(0.045, xG - 0.03, pG + 0.89, 0.28, ARDOISE),
      sphere(0.045, xG - 0.03, pG + 0.89, -0.28, ARDOISE),
      cordage([xG - 0.04, pG + 0.87, 0.28], [-1.5, pG + 0.5, 0.28], 0.006, ARDOISE),
      cordage([xG - 0.04, pG + 0.87, -0.28], [-1.5, pG + 0.5, -0.28], 0.006, ARDOISE),
      // pare-battages, bouée, filières
      ...pareBattages(c, [-0.8, -0.2, 0.45], NOIR),
      ...bouee(xT - 0.02, p + 0.25, 0.345),
      ...rambarde(c, -1.12, -0.02, 8, GRIS),
      ...rambarde(c, 0.74, 1.28, 4, GRIS),
    ),
  ]);
}

// ==================== 3 · Goélette (noeud-c, Violet) ====================

const COQUE_GOELETTE = { L: 3.3, W: 0.95, H: 0.48, D: 0.4, tableau: 0.6, tonture: 0.3 };

function goelette(n) {
  const c = coque(COQUE_GOELETTE, { haut: 0x2c2f3a, bande: VIOLET, carene: CARENE, pont: PONT, pavois: BOIS }, n);
  const xF = 0.6;
  const pF = c.pont(xF);
  const hF = 2.35;
  const xG = -0.4;
  const pG = c.pont(xG);
  const hG = 2.85;
  const teteF = [xF, pF + hF - 0.05, 0];
  const teteG = [xG, pG + hG - 0.05, 0];
  const etrave = [1.6, c.bord(1.6), 0];
  const bout = [2.35, c.bord(1.65) + 0.16, 0];
  const yR1 = c.pont(0.05);
  const yR2 = c.pont(-1.05);
  const yW = c.pont(-1.45);
  const segMat = [6, 5, 4][n];
  return mergeGeometries([
    c.geo,
    // roufs
    boite(0.5, 0.18, 0.44, 0.05, yR1 + 0.07, 0, BOIS),
    boite(0.42, 0.16, 0.34, -1.05, yR2 + 0.06, 0, BOIS),
    ...si(n < 2,
      boite(0.54, 0.04, 0.48, 0.05, yR1 + 0.18, 0, BOIS_CLAIR),
      boite(0.46, 0.04, 0.38, -1.05, yR2 + 0.15, 0, BOIS_CLAIR),
      boite(0.44, 0.08, 0.18, 0.05, yR1 + 0.28, 0, BLANC),
    ),
    // mâts
    cylindre(0.03, 0.045, hF, segMat, xF, pF + hF / 2, 0, BOIS),
    cylindre(0.035, 0.05, hG, segMat, xG, pG + hG / 2, 0, BOIS),
    ...si(n < 2,
      cordage([1.35, c.bord(1.35) + 0.02, 0], bout, 0.03, BOIS),
      // bômes et cornes
      cordage([xF - 0.03, pF + 0.44, 0], [xG + 0.08, pF + 0.46, 0], 0.022, BOIS),
      cordage([xF - 0.03, pF + 1.85, 0], [xG + 0.12, pF + 2.12, 0], 0.02, BOIS),
      cordage([xG - 0.03, pG + 0.5, 0], [-1.78, pG + 0.56, 0], 0.025, BOIS),
      cordage([xG - 0.03, pG + 2.15, 0], [-1.65, pG + 2.53, 0], 0.022, BOIS),
    ),
    // misaine et grand-voile auriques tannées, foc et trinquette
    voile([[xF - 0.04, pF + 0.46], [xG + 0.1, pF + 0.48], [xG + 0.14, pF + 2.1], [xF - 0.04, pF + 1.86]], 0, VOILE_TAN),
    voile([[xG - 0.04, pG + 0.52], [-1.75, pG + 0.58], [-1.62, pG + 2.5], [xG - 0.04, pG + 2.17]], 0, VOILE_TAN),
    voile([lerp3(bout, teteF, 0.03), lerp3(teteF, bout, 0.12), [1.02, pF + 0.42]].map((q) => [q[0], q[1]]), 0.03, VOILE),
    ...si(n < 2,
      voile([lerp3(etrave, teteF, 0.05), lerp3(teteF, etrave, 0.22), [0.74, pF + 0.36]].map((q) => [q[0], q[1]]), -0.03, VOILE),
      voile([[xG - 0.04, pG + 2.22], [-1.5, pG + 2.56], [xG - 0.04, pG + 2.78]], 0, VOILE),
      // flammes violettes
      voile([[xG, pG + hG + 0.02], [xG, pG + hG - 0.1], [xG + 0.4, pG + hG - 0.04]], 0, VIOLET),
      voile([[xF, pF + hF + 0.02], [xF, pF + hF - 0.08], [xF + 0.3, pF + hF - 0.03]], 0, VIOLET),
    ),
    ...si(n === 0,
      ...hublots(-0.1, 0.2, 2, yR1 + 0.08, 0.22, OR),
      boite(0.06, 0.04, 0.3, -0.08, yR1 + 0.22, 0, BOIS),
      boite(0.06, 0.04, 0.3, 0.18, yR1 + 0.22, 0, BOIS),
      boite(0.2, 0.06, 0.2, -1.05, yR2 + 0.2, 0, VITRE),
      // barre à roue
      cordage([-1.45, yW, 0], [-1.45, yW + 0.22, 0], 0.025, BOIS),
      tore(0.09, 0.012, -1.42, yW + 0.24, 0, BOIS, Math.PI / 2),
      cordage([-1.42, yW + 0.15, 0], [-1.42, yW + 0.33, 0], 0.006, BOIS),
      cordage([-1.42, yW + 0.24, -0.09], [-1.42, yW + 0.24, 0.09], 0.006, BOIS),
      // hunes, haubans, étais, sous-barbe, écoute
      boite(0.1, 0.03, 0.4, xF, pF + 1.95, 0, BOIS),
      boite(0.1, 0.03, 0.4, xG, pG + 2.3, 0, BOIS),
      ...haubans(c, xF, pF + 1.93, ARDOISE),
      ...haubans(c, xG, pG + 2.28, ARDOISE),
      cordage(teteG, teteF, 0.006, ARDOISE),
      cordage(teteF, bout, 0.006, ARDOISE),
      cordage(teteF, etrave, 0.006, ARDOISE),
      cordage(bout, [1.62, 0.05, 0], 0.006, ARDOISE),
      cordage([-1.7, pG + 0.56, 0], [-1.6, c.bord(-1.6), 0], 0.006, ARDOISE),
      // fanal de poupe, figure de proue, ancres, lisse de pavois
      cordage([-1.6, c.pont(-1.6), 0], [-1.6, c.pont(-1.6) + 0.3, 0], 0.012, BOIS),
      cylindre(0.035, 0.045, 0.09, 6, -1.6, c.pont(-1.6) + 0.34, 0, OR),
      sphere(0.055, 1.62, c.bord(1.62) - 0.05, 0, OR),
      ...ancres(c, 1.3, NOIR),
      ...rambarde(c, -1.6, 1.5, 14, BOIS, 0.12),
    ),
  ]);
}

// ==================== 4 · Baliseur, navire de service des phares et balises ====================

const COQUE_BALISEUR = { L: 3.0, W: 1.1, H: 0.6, D: 0.38, tableau: 0.85, tonture: 0.3 };
const X_PAVILLON = -1.42;

function baliseur(n) {
  const c = coque(COQUE_BALISEUR, { haut: ROUGE, bande: BLANC, carene: ARDOISE, pont: 0x6f7278, pavois: 0xb83a31 }, n);
  const p = c.pont(0.3);
  const xC = -0.5;
  const pC = c.pont(xC);
  const xB = -1.15;
  const pB = c.pont(xB);
  const pointe = [xB, pC + 1.2, 0];
  const yP = c.pont(X_PAVILLON);
  return mergeGeometries([
    c.geo,
    // château et passerelle
    boite(0.8, 0.38, 0.8, 0.3, p + 0.17, 0, BLANC),
    boite(0.5, 0.28, 0.76, 0.42, p + 0.5, 0, BLANC),
    boite(0.56, 0.04, 0.82, 0.42, p + 0.66, 0, ARDOISE),
    cylindre(0.1, 0.12, 0.38, 6, 0.02, p + 0.53, 0, BLANC),
    // grue et balise (silhouette caractéristique, gardée jusqu'au LOD2)
    cylindre(0.08, 0.1, 0.5, n < 2 ? 8 : 5, xC, pC + 0.23, 0, OR),
    boite(0.18, 0.16, 0.16, xC, pC + 0.56, 0, OR),
    cordage([xC - 0.05, pC + 0.6, 0], pointe, 0.035, OR),
    cylindre(0.17, 0.2, 0.34, n < 2 ? 8 : 5, xB, pB + 0.15, 0, ROUGE),
    ...si(n === 2, cylindre(0.025, 0.025, 0.4, 4, 0.45, p + 0.88, 0, BLANC)),
    ...si(n < 2,
      boite(0.02, 0.11, 0.62, 0.675, p + 0.54, 0, VITRE),
      boite(0.38, 0.11, 0.02, 0.42, p + 0.54, 0.385, VITRE),
      boite(0.38, 0.11, 0.02, 0.42, p + 0.54, -0.385, VITRE),
      cylindre(0.108, 0.108, 0.08, 6, 0.02, p + 0.62, 0, ROUGE),
      cylindre(0.102, 0.102, 0.04, 6, 0.02, p + 0.72, 0, NOIR),
      cylindre(0.025, 0.035, 0.75, 5, 0.45, p + 1.055, 0, BLANC),
      cylindre(0.19, 0.19, 0.07, 8, xB, pB + 0.2, 0, BLANC),
      cylindre(0.025, 0.025, 0.28, 5, xB, pB + 0.46, 0, ARDOISE),
      cone(0.08, 0.14, 4, xB, pB + 0.67, 0, ROUGE),
      // canot de sauvetage
      boite(0.46, 0.12, 0.18, 0.3, p + 0.36, 0.6, ORANGE),
      boite(0.34, 0.06, 0.14, 0.3, p + 0.44, 0.6, ORANGE),
      // hampe du pavillon (le pavillon lui-même est instancié à la couleur du nœud)
      cordage([X_PAVILLON, yP, 0], [X_PAVILLON, yP + 0.45, 0], 0.012, GRIS),
    ),
    ...si(n === 0,
      boite(0.16, 0.04, 0.1, 0.55, p + 0.4, 0.43, BLANC),
      boite(0.16, 0.04, 0.1, 0.55, p + 0.4, -0.43, BLANC),
      boite(0.02, 0.26, 0.16, -0.105, p + 0.11, 0, BOIS),
      ...hublots(0.02, 0.58, 4, p + 0.2, 0.405, VITRE),
      // feux de route, radar, feu de tête
      boite(0.03, 0.03, 0.36, 0.45, p + 1.2, 0, BLANC),
      sphere(0.03, 0.45, p + 1.2, 0.18, FEU_TRIBORD),
      sphere(0.03, 0.45, p + 1.2, -0.18, FEU_BABORD),
      boite(0.3, 0.025, 0.05, 0.45, p + 0.98, 0, ARDOISE),
      sphere(0.04, 0.45, p + 1.45, 0, OR),
      // hauban de flèche, câble et croc qui soulèvent la balise
      cordage([xC + 0.04, pC + 0.66, 0], [xC - 0.05, pC + 0.9, 0], 0.02, OR),
      cordage([xC - 0.05, pC + 0.9, 0], pointe, 0.006, ARDOISE),
      cordage(pointe, [xB, pB + 0.84, 0], 0.006, ARDOISE),
      boite(0.04, 0.06, 0.04, xB, pB + 0.82, 0, ARDOISE),
      // balise jaune couchée sur cales, chaîne, bittes
      boite(0.04, 0.06, 0.24, -0.92, pB + 0.03, -0.3, BOIS),
      boite(0.04, 0.06, 0.24, -0.62, pB + 0.03, -0.3, BOIS),
      cylindre(0.08, 0.1, 0.38, 8, -0.77, pB + 0.14, -0.3, OR, 0, Math.PI / 2),
      cylindre(0.12, 0.16, 0.08, 8, -0.8, c.pont(-0.8) + 0.03, 0.28, NOIR),
      ...bittes(c, -1.3, 0.38, ARDOISE),
      ...bittes(c, -1.3, -0.38, ARDOISE),
      ...bittes(c, 1.05, 0, ARDOISE),
      // bossoirs du canot
      ...[0.14, 0.46].flatMap((x) => [
        cordage([x, c.pont(x), 0.45], [x, c.pont(x) + 0.52, 0.47], 0.018, GRIS),
        cordage([x, c.pont(x) + 0.52, 0.47], [x, c.pont(x) + 0.56, 0.6], 0.018, GRIS),
        cordage([x, c.pont(x) + 0.56, 0.6], [x, p + 0.43, 0.6], 0.005, ARDOISE),
      ]),
      ...ancres(c, 1.12, NOIR),
      ...pareBattages(c, [-0.7, 0.0, 0.7], NOIR),
      ...bouee(0.05, p + 0.2, -0.41),
      ...rambarde(c, -1.36, -0.14, 9, BLANC),
      ...rambarde(c, 0.74, 1.36, 5, BLANC),
    ),
  ]);
}

/** Pavillon du baliseur (blanc, teinté par instance à la couleur du nœud). */
function pavillonBaliseur() {
  const yP = mesurer(COQUE_BALISEUR).pont(X_PAVILLON);
  return voile([[X_PAVILLON, yP + 0.44], [X_PAVILLON, yP + 0.3], [X_PAVILLON - 0.24, yP + 0.37]], 0, 0xffffff);
}

// ==================== construction des géométries ====================

const CONSTRUCTEURS = [sloop, chalutier, goelette, baliseur];

/** Met une géométrie de modèle à l'échelle du monde, proue vers +z (comme les anciens voiliers). */
function versMonde(g) {
  g.rotateY(-Math.PI / 2);
  g.scale(ECHELLE_BATEAU, ECHELLE_BATEAU, ECHELLE_BATEAU);
  g.computeBoundingSphere();
  return g;
}

/** Géométrie brute d'un modèle (0..3) à un niveau (0..2), proue vers +x, sans échelle (aperçu). */
export function construireBateau(modele, niveau) {
  return CONSTRUCTEURS[modele](niveau);
}

/** Les 4 modèles × 3 niveaux, à l'échelle du monde, + le pavillon instancié du baliseur. */
export function construireGeometriesBateaux() {
  return {
    modeles: CONSTRUCTEURS.map((f) => ({ lod0: versMonde(f(0)), lod1: versMonde(f(1)), lod2: versMonde(f(2)) })),
    pavillon: versMonde(pavillonBaliseur()),
  };
}

// ==================== sillage ====================

const SILLAGE_DUREE = 9.5; // s : âge de la plus vieille trace d'écume
const SILLAGE_POINTS = 32; // points par traînée
const PROUE = 0.95; // distance (monde) du centre du bateau à l'étrave
const POUPE = 0.85; // et au tableau arrière
const BULLES_PAR_BATEAU = 12; // gerbes et crêtes d'écume qui pétillent dans le sillage (D-077)

/**
 * Sillage d'un bateau, refait à chaque image à partir de ses positions passées (le trajet est une fonction
 * du temps) : il suit la vraie trace, y compris dans les virages, au lieu d'un V rigide collé au bateau.
 * - traînée centrale d'eau brassée derrière la poupe, qui s'élargit et s'efface ;
 * - deux bras d'écume (vagues de Kelvin) partis de l'étrave, qui s'écartent du chemin à ~19,5°
 *   (écart = vitesse × âge × tan 19,5°) et s'effacent ;
 * - deux moustaches à l'étrave, qui grandissent avec la vitesse.
 * Rubans plats sur la mer (hauteur de la houle à chaque point), bords transparents.
 */
function creerSillages(maxBateaux) {
  const maxRubans = maxBateaux * 5;
  const maxPoints = maxRubans * SILLAGE_POINTS * 3;
  const pos = new Float32Array(maxPoints * 3);
  const col = new Float32Array(maxPoints * 4);
  const idx = new Uint32Array(maxRubans * (SILLAGE_POINTS - 1) * 12);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(new THREE.BufferAttribute(idx, 1).setUsage(THREE.DynamicDrawUsage));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3; // après la mer (transparente)
  mesh.userData.detail = 'sillages';

  let nv = 0;
  let ni = 0;
  /** Ruban : liste de [x, z, demiLargeur, alpha, nx, nz] (n : direction de la largeur) ; y = mer + 0,06. */
  function ruban(points, yMer) {
    if (points.length < 2) return;
    const debut = nv;
    for (const [x, z, demi, alpha, nx, nz] of points) {
      for (const [c, f] of [[-1, 0], [0, 1], [1, 0]]) {
        const px = x + nx * demi * c;
        const pz = z + nz * demi * c;
        pos.set([px, yMer(px, pz) + 0.06, pz], nv * 3);
        col.set([1, 1, 1, alpha * f], nv * 4);
        nv++;
      }
    }
    for (let j = 0; j + 1 < points.length; j++) {
      const a = debut + j * 3;
      const b = a + 3;
      idx.set([a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2], ni);
      ni += 12;
    }
  }
  return {
    mesh,
    commencer() {
      nv = 0;
      ni = 0;
    },
    ruban,
    finir() {
      g.setDrawRange(0, ni);
      g.attributes.position.needsUpdate = true;
      g.attributes.color.needsUpdate = true;
      g.index.needsUpdate = true;
      mesh.visible = ni > 0;
    },
  };
}

// ==================== système instancié avec LOD et tangage ====================

export function creerSystemeBateaux() {
  const groupe = new THREE.Group();
  const matCorps = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.78,
    metalness: 0.05,
    side: THREE.DoubleSide, // voiles et pavois vus des deux côtés
  });
  const matPavillon = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.5, side: THREE.DoubleSide });

  const matsCorps = [0, 1, 2].map((n) => materiauFondu(matCorps, n, BANDES_BATEAUX));
  const geos = construireGeometriesBateaux();
  const meshs = geos.modeles.map((def) => {
    const niveaux = [def.lod0, def.lod1, def.lod2].map((g, n) => {
      const m = new THREE.InstancedMesh(g, matsCorps[n], PLAFONDS.voiliers);
      m.castShadow = n < 2;
      m.receiveShadow = n === 0;
      m.userData.niveau = n;
      m.count = 0;
      m.frustumCulled = false;
      groupe.add(m);
      return m;
    });
    return niveaux;
  });
  const sillages = creerSillages(PLAFONDS.voiliers);
  groupe.add(sillages.mesh);
  // Crêtes et bulles d'écume pétillantes derrière chaque voilier en marche (D-077)
  const geoEcume = new THREE.IcosahedronGeometry(0.11, 0);
  geoEcume.scale(1.3, 0.28, 1.3);
  const matEcume = new THREE.MeshBasicMaterial({ color: 0xf4fcff, transparent: true, opacity: 0.72, depthWrite: false, fog: true });
  const ecumes = new THREE.InstancedMesh(geoEcume, matEcume, PLAFONDS.voiliers * BULLES_PAR_BATEAU);
  ecumes.count = 0;
  ecumes.frustumCulled = false;
  ecumes.renderOrder = 3;
  ecumes.userData.detail = 'ecume-sillages';
  groupe.add(ecumes);
  const pavillons = new THREE.InstancedMesh(geos.pavillon, matPavillon, PLAFONDS.voiliers);
  pavillons.count = 0;
  pavillons.frustumCulled = false;
  pavillons.userData.detail = 'pavillons';
  groupe.add(pavillons);

  const dummy = new THREE.Object3D();
  const derniereCam = new THREE.Vector3(Infinity, Infinity, Infinity);
  let instances = [];
  let dernierTemps = 0;
  let stats = { lod0: 0, lod1: 0, lod2: 0, total: 0, parModele: [0, 0, 0, 0] };

  /** Range chaque bateau dans le mesh (modèle, niveau) et lui donne sa place. */
  function attribuerPlaces() {
    const compte = meshs.map(() => [0, 0, 0]);
    const parNiveau = [0, 0, 0];
    const parModele = [0, 0, 0, 0];
    for (const b of instances) {
      // dans une bande de fondu, le bateau a une place à chacun des deux niveaux
      b.places = b.niveaux.map((n) => [n, compte[b.modele][n]++]);
      parNiveau[b.niveau]++;
      parModele[b.modele]++;
    }
    for (let m = 0; m < meshs.length; m++) {
      for (let n = 0; n < 3; n++) meshs[m][n].count = compte[m][n];
    }
    stats = { lod0: parNiveau[0], lod1: parNiveau[1], lod2: parNiveau[2], total: instances.length, parModele };
  }

  /** Pose les bateaux (liste `voiliers` de calculerDecors) ; couleur du pavillon des baliseurs = nœud. */
  let echelle = 1;
  function poser(voiliers, echelleMonde, cameraPos, trajets = []) {
    echelle = echelleMonde;
    instances = voiliers.map((v, i) => {
      const x = v.x * echelleMonde;
      const z = v.z * echelleMonde;
      const dist = cameraPos ? Math.hypot(cameraPos.x - x, cameraPos.y, cameraPos.z - z) : 100;
      const trajet = trajets[i] ?? { forme: 'ancre', cx: v.x, cz: v.z, depart: v.cap };
      return { x, z, cap: v.cap, phase: v.phase, noeud: v.noeud, trajet, modele: choisirModeleBateau(v, i), niveau: niveauDominant(dist, BANDES_BATEAUX), niveaux: niveauxVisibles(dist, BANDES_BATEAUX), places: [] };
    });
    let k = 0;
    for (const b of instances) {
      if (b.modele !== 3) continue;
      pavillons.setColorAt(k++, new THREE.Color(NOEUDS_VISUEL[b.noeud]?.couleur ?? NOEUDS_VISUEL['noeud-c'].couleur));
    }
    pavillons.count = k;
    if (pavillons.instanceColor) pavillons.instanceColor.needsUpdate = true;
    attribuerPlaces();
    if (cameraPos) derniereCam.copy(cameraPos);
    animer(dernierTemps);
  }

  /**
   * Navigation et tenue à la mer : chaque bateau suit son trajet (navigation.js), cap dans le sens de la
   * marche ; il monte et descend avec la houle de la mer et prend sa pente (tangage, roulis) ; il gîte vers
   * l'extérieur dans les virages et lève un peu l'étrave en marche. Sillage refait à chaque image.
   * `amplitude` : amplitude de la houle de la mer (uniforme uAmplitude de scene.js).
   */
  let derniereAmplitude = 0.08;
  function animer(temps, amplitude = derniereAmplitude) {
    dernierTemps = temps;
    derniereAmplitude = amplitude;
    sillages.commencer();
    let nEcume = 0;
    if (!instances.length) {
      sillages.finir();
      ecumes.count = 0;
      return;
    }
    const mer = (x, z) => hauteurMer(x, z, temps, amplitude);
    let k = 0;
    for (const b of instances) {
      const p = positionSurTrajet(b.trajet, temps);
      const enRoute = b.trajet.forme === 'boucle';
      b.x = p.x * echelle;
      b.z = p.z * echelle;
      const cap = Math.atan2(p.dx, p.dz);
      // pente de la mer sous la coque : le long du bateau (tangage) et en travers (roulis)
      const gx = p.dz; // bâbord (côté +x local après le cap)
      const gz = -p.dx;
      const penteAvant = (mer(b.x + p.dx * PROUE, b.z + p.dz * PROUE) - mer(b.x - p.dx * POUPE, b.z - p.dz * POUPE)) / (PROUE + POUPE);
      const penteTravers = (mer(b.x + gx * 0.45, b.z + gz * 0.45) - mer(b.x - gx * 0.45, b.z - gz * 0.45)) / 0.9;
      const allure = p.vitesse / VITESSE_BATEAU;
      const clapot = Math.sin(temps * 1.9 + b.phase) * 0.012; // petit mouvement propre, en plus de la houle
      const tangage = -Math.atan(penteAvant) * 0.85 - 0.035 * allure + Math.cos(temps * 1.5 + b.phase) * 0.012;
      // gîte vers l'extérieur du virage (virage > 0 = à gauche → tribord plus bas)
      const roulis = Math.atan(penteTravers) * 0.8 + p.virage * 0.1 + Math.sin(temps * 1.3 + b.phase * 1.3) * 0.015;
      dummy.position.set(b.x, mer(b.x, b.z) + 0.02 + clapot, b.z);
      dummy.rotation.set(tangage, cap, roulis, 'YXZ');
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      for (const [n, place] of b.places) meshs[b.modele][n].setMatrixAt(place, dummy.matrix);
      if (b.modele === 3) pavillons.setMatrixAt(k++, dummy.matrix);
      if (enRoute) {
        tracerSillage(b, temps, mer);
        // Bulles et crêtes d'écume le long du sillage qui naissent à la poupe et s'évanouissent en s'élargissant
        for (let m = 0; m < BULLES_PAR_BATEAU && nEcume < ecumes.instanceMatrix.count; m++) {
          const cycle = 5.4;
          const age = (((temps + b.phase * 1.3 + (m / BULLES_PAR_BATEAU) * cycle) % cycle) + cycle) % cycle;
          const u = age / cycle;
          const q = positionSurTrajet(b.trajet, temps - age);
          const nx = q.dz;
          const nz = -q.dx;
          const cote = ((m % 3) - 1) * (0.24 + age * 0.24);
          const ex = q.x * echelle - q.dx * POUPE * 0.85 + nx * cote;
          const ez = q.z * echelle - q.dz * POUPE * 0.85 + nz * cote;
          const taille = (1 - u) * (0.55 + 1.15 * Math.sin(u * Math.PI)) * Math.min(1.2, allure + 0.25);
          dummy.position.set(ex, mer(ex, ez) + 0.065, ez);
          dummy.rotation.set(0, Math.atan2(q.dx, q.dz) + m * 0.9, 0);
          dummy.scale.set(taille, taille * 0.7, taille * 1.25);
          dummy.updateMatrix();
          ecumes.setMatrixAt(nEcume++, dummy.matrix);
        }
      }
    }
    sillages.finir();
    ecumes.count = nEcume;
    if (nEcume) ecumes.instanceMatrix.needsUpdate = true;
    for (const niveaux of meshs) for (const m of niveaux) if (m.count) m.instanceMatrix.needsUpdate = true;
    if (pavillons.count) pavillons.instanceMatrix.needsUpdate = true;
  }

  /** Les cinq rubans du sillage d'un bateau, tirés de ses positions des SILLAGE_DUREE dernières secondes. */
  function tracerSillage(b, temps, mer) {
    const centre = [];
    const bras = [[], []];
    const largeur = b.modele === 2 ? 1.25 : 1.1;
    for (let j = 0; j < SILLAGE_POINTS; j++) {
      const age = (j / (SILLAGE_POINTS - 1)) ** 1.25 * SILLAGE_DUREE; // points plus serrés près du bateau
      const q = positionSurTrajet(b.trajet, temps - age);
      const x = q.x * echelle;
      const z = q.z * echelle;
      const nx = q.dz; // normale au chemin (vers bâbord)
      const nz = -q.dx;
      const vie = 1 - age / SILLAGE_DUREE;
      const allure = q.vitesse / VITESSE_BATEAU;
      const onde = 1 + 0.14 * Math.sin(age * 4.5 - temps * 3.0 + b.phase);
      centre.push([x - q.dx * POUPE, z - q.dz * POUPE, (0.24 + 0.12 * age) * largeur * onde, 0.62 * vie ** 1.45 * allure, nx, nz]);
      // bras de Kelvin : écart = vitesse (monde) × âge × tan(19,5°), à partir de l'étrave
      const ecart = (0.28 + q.vitesse * echelle * age * 0.354) * largeur;
      for (const [s, liste] of [[1, bras[0]], [-1, bras[1]]]) {
        liste.push([x + q.dx * PROUE * 0.6 + nx * ecart * s, z + q.dz * PROUE * 0.6 + nz * ecart * s, (0.09 + 0.055 * age) * onde, 0.86 * vie ** 1.25 * allure, nx, nz]);
      }
    }
    sillages.ruban(centre, mer);
    sillages.ruban(bras[0], mer);
    sillages.ruban(bras[1], mer);
    // moustaches d'étrave : l'eau qui s'ouvre devant le bateau, plus marquées quand il va vite
    const p = positionSurTrajet(b.trajet, temps);
    const x = p.x * echelle;
    const z = p.z * echelle;
    const nx = p.dz;
    const nz = -p.dx;
    const allure = p.vitesse / VITESSE_BATEAU;
    for (const s of [1, -1]) {
      const pts = [];
      for (let j = 0; j < 4; j++) {
        const u = j / 3;
        const ox = x + p.dx * (PROUE - u * 1.15) + nx * s * (0.09 + u * 0.36) * largeur;
        const oz = z + p.dz * (PROUE - u * 1.15) + nz * s * (0.09 + u * 0.36) * largeur;
        pts.push([ox, oz, 0.065 + 0.055 * u, 0.82 * (1 - u) * allure, p.dx, p.dz]);
      }
      sillages.ruban(pts, mer);
    }
  }

  /** Change le niveau des bateaux seulement quand la caméra a bougé (comme les phares). */
  /**
   * Niveaux dessinés de chaque bateau, à chaque image : les bateaux avancent même quand la caméra est
   * immobile, et le shader de fondu doit toujours trouver le bateau aux niveaux qu'il dessine.
   */
  function mettreAJourLOD(cameraPos) {
    if (!instances.length || !cameraPos) return false;
    let modifie = false;
    const parNiveau = [0, 0, 0];
    for (const b of instances) {
      const d = Math.hypot(cameraPos.x - b.x, cameraPos.y, cameraPos.z - b.z);
      b.niveau = niveauDominant(d, BANDES_BATEAUX);
      parNiveau[b.niveau]++;
      const niveaux = niveauxVisibles(d, BANDES_BATEAUX);
      if (niveaux.join() !== b.niveaux.join()) {
        b.niveaux = niveaux;
        modifie = true;
      }
    }
    if (modifie) {
      attribuerPlaces();
      animer(dernierTemps);
    }
    stats = { ...stats, lod0: parNiveau[0], lod1: parNiveau[1], lod2: parNiveau[2] };
    return modifie; // la scène recalcule alors la carte d'ombre
  }

  /** Bateaux qui bougent en projetant une ombre (LOD0 et LOD1 ; le LOD2 n'en projette pas). */
  // bateaux dessinés en LOD0 ou LOD1 (même en fondu) : leur ombre bouge avec eux
  const ombresMobiles = () => instances.filter((b) => b.niveaux[0] < 2).length;

  return { groupe, poser, animer, mettreAJourLOD, ombresMobiles, statsLOD: () => ({ ...stats }) };
}
