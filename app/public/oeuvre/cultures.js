// O3 · Champs et place du village en low-poly (D-067), d'après campagne.js :
// - blé : touffes d'épis qui se couchent au vent, et de grandes vagues dorées qui roulent sur le champ ;
// - lavande : rangs de touffes violettes ; tournesols : tous tournés vers le soleil levant de la scène ;
// - prés : clôture de piquets et de lisses (une barrière ouverte du côté du village) ;
// - foin : andains et balles rondes ; labours : sillons ; un épouvantail dans certains champs de blé ;
// - place : étals du marché à toiles rayées et fontaine en ville, puits au village.
// Une géométrie par sorte → un InstancedMesh chacun ; rien ne projette d'ombre (la carte d'ombre n'est pas
// recalculée pour le vent, D-058), tout la reçoit.

import * as THREE from 'three';
import { hacher } from './village.js';
import { pointDuChamp, dansChamp } from './campagne.js';
import { materiauVivant, atelier, colorier, rgb } from './materiaux.js';

export const PLAFONDS_CULTURES = {
  epis: 3000, lavandes: 900, tournesols: 1400, piquets: 900, lisses: 900, sillons: 900, balles: 80,
  epouvantails: 8, etals: 4, fontaines: 1, puits: 1,
};
/** Direction du soleil de la scène (scene.js), vue de dessus : les tournesols la regardent. */
const SOLEIL = [-0.6, 0.62];

// ==================== géométries ====================

/** Touffe de 5 tiges de blé et leurs épis (~0,45 u de haut), pied en (0, 0, 0). */
export function geometrieBle() {
  const at = atelier();
  const TIGE_BAS = rgb(0x8f8a44);
  const TIGE_HAUT = rgb(0xd6b75a);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + hacher(k, 1, 90) * 0.8;
    const h = 0.38 + 0.1 * hacher(k, 2, 90);
    const ox = Math.cos(a) * 0.05;
    const oz = Math.sin(a) * 0.05;
    const tx = ox + Math.cos(a) * 0.03;
    const tz = oz + Math.sin(a) * 0.03;
    const px = -Math.sin(a) * 0.009;
    const pz = Math.cos(a) * 0.009;
    at.tri([ox - px, 0, oz - pz], [ox + px, 0, oz + pz], [tx, h * 0.76, tz], TIGE_BAS);
    // épi : un losange allongé dans deux plans croisés
    const y0 = h * 0.7;
    const ym = h * 0.86;
    for (const [qx, qz] of [[0.026, 0], [0, 0.026]]) {
      at.tri([tx, y0, tz], [tx + qx, ym, tz + qz], [tx, h, tz], TIGE_HAUT);
      at.tri([tx, y0, tz], [tx, h, tz], [tx - qx, ym, tz - qz], TIGE_HAUT);
    }
  }
  const g = at.fin();
  // dégradé : le pied dans l'ombre des autres tiges, les épis clairs
  return colorier(g, (x, y) => {
    const k = Math.min(1, y / 0.42);
    return [0.42 + 0.55 * k, 0.36 + 0.42 * k, 0.12 + 0.16 * k];
  });
}

/**
 * Pied de lavande (~0,3 u de large) : un dôme de feuillage vert sauge coiffé de violet, hérissé d'épis. Les
 * pieds se touchent le long du rang : de loin, des rangs violets bien nets (D-068 : l'ancien coussin gris
 * se lisait comme un tas de cailloux).
 */
export function geometrieLavande() {
  const at = atelier();
  const VERT = [rgb(0x5c7a52), rgb(0x6b8a5e)];
  const VIOLET = [rgb(0x8a6cc4), rgb(0x9b7fd2), rgb(0x7a5db5)];
  let f = 0;
  at.boule(0, 0.03, 0, 0.15, 0.13, 0.15, (ny) => (ny > 0.05 ? VIOLET[f++ % 3] : VERT[f++ % 2]));
  const OR = 2.39996;
  for (let k = 0; k < 14; k++) {
    const h = 0.25 + 0.75 * ((k + 0.5) / 14);
    const a = k * OR;
    const r = Math.sqrt(1 - h * h);
    const base = [Math.cos(a) * r * 0.13, 0.03 + h * 0.115, Math.sin(a) * r * 0.13];
    const d = [Math.cos(a) * r * 0.6, 1, Math.sin(a) * r * 0.6];
    const n = Math.hypot(...d);
    const L = 0.075 + 0.025 * ((k * 5) % 3) / 2;
    const bout = [base[0] + (d[0] / n) * L, base[1] + (d[1] / n) * L, base[2] + (d[2] / n) * L];
    const c = VIOLET[k % 3];
    at.tri([base[0] - 0.012, base[1], base[2]], [base[0] + 0.012, base[1], base[2]], bout, c);
    at.tri([base[0], base[1], base[2] - 0.012], [base[0], base[1], base[2] + 0.012], bout, c);
  }
  return at.fin();
}

/** Tournesol (~0,6 u) : tige, deux feuilles, cœur brun et couronne de pétales jaunes, tourné vers +z. */
export function geometrieTournesol() {
  const at = atelier();
  const VERT = rgb(0x4f7a2e);
  const VERT_CLAIR = rgb(0x6f9a3c);
  const JAUNE = rgb(0xf2c12e);
  const BRUN = rgb(0x5a3a1c);
  const H = 0.56;
  at.tri([-0.012, 0, 0], [0.012, 0, 0], [0, H, 0.02], VERT);
  at.tri([0, 0, -0.012], [0, 0, 0.012], [0, H, 0.02], VERT);
  at.tri([0, 0.24, 0], [0.12, 0.3, 0.02], [0.02, 0.32, 0], VERT_CLAIR);
  at.tri([0, 0.3, 0], [-0.11, 0.36, -0.02], [-0.02, 0.38, 0], VERT_CLAIR);
  // capitule légèrement penché : plan incliné de 0,3 rad vers le bas
  const c = [0, H + 0.03, 0.04];
  const incl = 0.3;
  const p = (r, a, dz = 0) => [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r * Math.cos(incl), c[2] - Math.sin(a) * r * Math.sin(incl) + dz];
  for (let k = 0; k < 10; k++) {
    const a0 = (k / 10) * Math.PI * 2;
    const a1 = ((k + 0.5) / 10) * Math.PI * 2;
    const a2 = ((k + 1) / 10) * Math.PI * 2;
    at.tri(p(0.045, a0), p(0.105, a1), p(0.045, a2), JAUNE);
  }
  for (let k = 0; k < 6; k++) {
    const a0 = (k / 6) * Math.PI * 2;
    const a1 = ((k + 1) / 6) * Math.PI * 2;
    at.tri([c[0], c[1], c[2] + 0.012], p(0.05, a0, 0.004), p(0.05, a1, 0.004), BRUN);
  }
  return at.fin();
}

/** Piquet de clôture (0,28 u). */
export function geometriePiquet() {
  return atelier().prisme(0, 0, 0, 0.28, 0.024, 0.02, 4, rgb(0x6e5a44), { rot: Math.PI / 4 }).fin();
}

/** Deux lisses de x = 0 à x = 1 (étirées à la longueur de la travée). */
export function geometrieLisses() {
  const at = atelier();
  for (const y of [0.12, 0.22]) at.boite(0.5, y, 0, 0.5, 0.012, 0.01, rgb(0x8a7458), { fond: true });
  return at.fin();
}

/** Sillon ou andain : prisme triangulaire de x = 0 à x = 1, couleur de l'instance (dessus plus clair). */
export function geometrieSillon() {
  const at = atelier();
  const w = 0.07;
  const h = 0.06;
  const BAS = [0.72, 0.72, 0.72];
  const HAUT = [1, 1, 1];
  at.quad([0, 0, -w], [1, 0, -w], [1, h, 0], [0, h, 0], BAS, { teinte: 1 });
  at.quad([1, 0, w], [0, 0, w], [0, h, 0], [1, h, 0], HAUT, { teinte: 1 });
  at.tri([0, 0, w], [0, 0, -w], [0, h, 0], BAS, { teinte: 1 });
  at.tri([1, 0, -w], [1, 0, w], [1, h, 0], BAS, { teinte: 1 });
  return at.fin();
}

/** Balle ronde de foin couchée (axe x), 0,26 u de diamètre. */
export function geometrieBalle() {
  const g = new THREE.CylinderGeometry(0.13, 0.13, 0.2, 9, 1).toNonIndexed();
  g.deleteAttribute('uv');
  g.rotateZ(Math.PI / 2);
  g.translate(0, 0.12, 0);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  const c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const bout = Math.abs(n.getX(i)) > 0.9;
    c.set(bout ? rgb(0xe4cf8c) : rgb(0xcfae5a), i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** Épouvantail : poteau, bras en croix, chemise (couleur de l'instance), tête en sac et chapeau de paille. */
export function geometrieEpouvantail() {
  const at = atelier();
  const BOIS = rgb(0x6a5236);
  at.prisme(0, 0, 0, 0.62, 0.016, 0.016, 4, BOIS);
  at.boite(0, 0.42, 0, 0.17, 0.012, 0.012, BOIS);
  at.boite(0, 0.4, 0, 0.07, 0.1, 0.045, [1, 1, 1], { teinte: 1 }); // chemise
  at.boite(-0.14, 0.42, 0, 0.035, 0.025, 0.03, [1, 1, 1], { teinte: 1 });
  at.boite(0.14, 0.42, 0, 0.035, 0.025, 0.03, [1, 1, 1], { teinte: 1 });
  at.prisme(0, 0.5, 0, 0.6, 0.05, 0.045, 5, rgb(0xd8c49a)); // tête en sac
  at.prisme(0, 0.6, 0, 0.615, 0.1, 0.1, 8, rgb(0xd9b75e), { fond: true }); // bord du chapeau
  at.prisme(0, 0.615, 0, 0.67, 0.05, 0.035, 6, rgb(0xd9b75e));
  return at.fin();
}

/** Étal du marché, tourné vers +z : table, pieds, mâts et toile rayée (couleur de l'instance), cageots. */
export function geometrieEtal() {
  const at = atelier();
  const BOIS = rgb(0x7a5a3a);
  at.boite(0, 0.25, 0, 0.22, 0.02, 0.12, BOIS);
  for (const [x, z] of [[-0.2, -0.1], [0.2, -0.1], [-0.2, 0.1], [0.2, 0.1]]) at.prisme(x, 0, z, 0.24, 0.012, 0.012, 4, BOIS);
  for (const x of [-0.22, 0.22]) at.prisme(x, 0, -0.13, 0.52, 0.012, 0.012, 4, BOIS);
  // toile : 6 bandes, une sur deux de la couleur de l'étal, de l'arrière (haut) vers l'avant (bas)
  for (let k = 0; k < 6; k++) {
    const x0 = -0.26 + (k / 6) * 0.52;
    const x1 = -0.26 + ((k + 1) / 6) * 0.52;
    at.quad([x0, 0.53, -0.15], [x0, 0.42, 0.2], [x1, 0.42, 0.2], [x1, 0.53, -0.15], k % 2 ? [0.96, 0.94, 0.9] : [1, 1, 1], { teinte: k % 2 ? 0 : 1 });
  }
  // lambrequin à l'avant
  at.quad([-0.26, 0.42, 0.2], [-0.26, 0.37, 0.2], [0.26, 0.37, 0.2], [0.26, 0.42, 0.2], [1, 1, 1], { teinte: 1 });
  // marchandises : pommes, oranges, choux
  for (const [x, hex] of [[-0.13, 0xc8402e], [0, 0xe8902a], [0.13, 0x6f9a3c]]) at.boite(x, 0.3, 0.02, 0.055, 0.03, 0.07, rgb(hex));
  return at.fin();
}

/** Fontaine de la place : bassin octogonal, eau, colonne et vasque. */
export function geometrieFontaine() {
  const at = atelier();
  const PIERRE = rgb(0xb9b2a5);
  const PIERRE_SOMBRE = rgb(0x8f887c);
  const EAU = rgb(0x5fb3d6);
  const JET = rgb(0xcfeaf5);
  at.prisme(0, 0, 0, 0.16, 0.36, 0.34, 8, PIERRE, { rot: Math.PI / 8 });
  at.prisme(0, 0.16, 0, 0.165, 0.295, 0.295, 8, EAU, { rot: Math.PI / 8 }); // eau du bassin (D-068 : visible, plus sous la margelle)
  at.prisme(0, 0.16, 0, 0.42, 0.055, 0.045, 6, PIERRE_SOMBRE);
  at.prisme(0, 0.38, 0, 0.44, 0.06, 0.15, 8, PIERRE, { rot: Math.PI / 8 });
  at.prisme(0, 0.44, 0, 0.445, 0.12, 0.12, 8, EAU, { rot: Math.PI / 8 });
  at.prisme(0, 0.44, 0, 0.53, 0.022, 0.01, 5, PIERRE_SOMBRE);
  // quatre filets d'eau qui retombent de la vasque dans le bassin
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const p = (r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
    at.tube(p(0.15, 0.43), p(0.2, 0.36), 0.012, 0.012, 3, JET);
    at.tube(p(0.2, 0.36), p(0.23, 0.17), 0.012, 0.009, 3, JET);
  }
  return at.fin();
}

/** Puits : margelle ronde, eau sombre, deux montants, toit à deux pans et seau. */
export function geometriePuits() {
  const at = atelier();
  const PIERRE = rgb(0xa9a294);
  const BOIS = rgb(0x6a4c30);
  at.prisme(0, 0, 0, 0.22, 0.2, 0.19, 8, PIERRE, { rot: Math.PI / 8 });
  at.prisme(0, 0.2, 0, 0.205, 0.15, 0.15, 8, rgb(0x203040), { rot: Math.PI / 8 });
  for (const x of [-0.17, 0.17]) at.boite(x, 0.36, 0, 0.015, 0.16, 0.015, BOIS);
  at.boite(0, 0.42, 0, 0.17, 0.01, 0.01, BOIS);
  const T = rgb(0x8e4a32);
  at.quad([-0.24, 0.5, -0.17], [-0.24, 0.6, 0], [0.24, 0.6, 0], [0.24, 0.5, -0.17], T);
  at.quad([-0.24, 0.6, 0], [-0.24, 0.5, 0.17], [0.24, 0.5, 0.17], [0.24, 0.6, 0], T);
  at.prisme(0.04, 0.3, 0, 0.37, 0.035, 0.04, 6, rgb(0x7a6048));
  return at.fin();
}

// ==================== système ====================

const COULEURS_ETALS = [0xc8553d, 0x3d6fa8, 0x5a9a5a, 0xe0b040, 0x8a6bbd];
const CHEMISES = [0x9a4a3a, 0x3f5f8a, 0x6a7a3a, 0x8a6a9a];
const SOL_SILLON = { labour: 0x7b5b3f, foin: 0xd8c47e };

export function creerSystemeCultures() {
  const groupe = new THREE.Group();
  const uTemps = { value: 0 };
  const sortes = {
    epis: new THREE.InstancedMesh(geometrieBle(), materiauVivant({ uTemps, ondes: true, vent: 1.4, side: THREE.DoubleSide, roughness: 0.85 }), PLAFONDS_CULTURES.epis),
    lavandes: new THREE.InstancedMesh(geometrieLavande(), materiauVivant({ uTemps, vent: 0.35, roughness: 0.95 }), PLAFONDS_CULTURES.lavandes),
    tournesols: new THREE.InstancedMesh(geometrieTournesol(), materiauVivant({ uTemps, vent: 0.45, side: THREE.DoubleSide, roughness: 0.8 }), PLAFONDS_CULTURES.tournesols),
    piquets: new THREE.InstancedMesh(geometriePiquet(), materiauVivant({ uTemps }), PLAFONDS_CULTURES.piquets),
    lisses: new THREE.InstancedMesh(geometrieLisses(), materiauVivant({ uTemps }), PLAFONDS_CULTURES.lisses),
    sillons: new THREE.InstancedMesh(geometrieSillon(), materiauVivant({ uTemps, teinte: true, roughness: 1 }), PLAFONDS_CULTURES.sillons),
    balles: new THREE.InstancedMesh(geometrieBalle(), materiauVivant({ uTemps, roughness: 1 }), PLAFONDS_CULTURES.balles),
    epouvantails: new THREE.InstancedMesh(geometrieEpouvantail(), materiauVivant({ uTemps, teinte: true }), PLAFONDS_CULTURES.epouvantails),
    etals: new THREE.InstancedMesh(geometrieEtal(), materiauVivant({ uTemps, teinte: true, side: THREE.DoubleSide }), PLAFONDS_CULTURES.etals),
    fontaines: new THREE.InstancedMesh(geometrieFontaine(), materiauVivant({ uTemps, roughness: 0.7 }), PLAFONDS_CULTURES.fontaines),
    puits: new THREE.InstancedMesh(geometriePuits(), materiauVivant({ uTemps }), PLAFONDS_CULTURES.puits),
  };
  for (const [nom, m] of Object.entries(sortes)) {
    m.count = 0;
    m.castShadow = ['balles', 'epouvantails', 'etals', 'fontaines', 'puits'].includes(nom);
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.detail = nom;
    groupe.add(m);
  }
  // couleurs par instance créées dès le départ (le shader est compilé avec elles)
  for (const nom of ['sillons', 'epouvantails', 'etals']) {
    const m = sortes[nom];
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3).fill(1), 3);
  }

  const dummy = new THREE.Object3D();
  const couleur = new THREE.Color();
  const compte = { champs: 0 };

  /**
   * Pose les cultures des champs et la place.
   * @param campagne  calculerCampagne (coordonnées logiques)
   * @param filtre    (x, z) → vrai pour ne rien planter là (chemins, maisons)
   */
  function poser(campagne, E, yTerrain, filtre = () => false) {
    const n = Object.fromEntries(Object.keys(sortes).map((k) => [k, 0]));
    const ajouter = (sorte, x, y, z, rot, echelle, couleurHex = null) => {
      const m = sortes[sorte];
      if (n[sorte] >= m.instanceMatrix.count) return;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rot, 0);
      if (Array.isArray(echelle)) dummy.scale.set(...echelle);
      else dummy.scale.setScalar(echelle);
      dummy.updateMatrix();
      m.setMatrixAt(n[sorte], dummy.matrix);
      if (couleurHex !== null && m.instanceColor) m.setColorAt(n[sorte], couleur.set(couleurHex));
      n[sorte]++;
    };
    /** Plants en quadrillage serré dans le champ (pas en u du monde), un peu décalés, hors chemins. */
    const planter = (c, pas, f) => {
      const L = c.long * E;
      const W = c.large * E;
      const na = Math.max(1, Math.floor(L / pas));
      const nb = Math.max(1, Math.floor(W / pas));
      for (let i = 0; i < na; i++) {
        for (let j = 0; j < nb; j++) {
          const ja = (hacher(c.x + i, c.z + j, 91) - 0.5) * pas * 0.5;
          const jb = (hacher(c.x - j, c.z + i, 92) - 0.5) * pas * 0.5;
          const a = (-L / 2 + (i + 0.5) * (L / na) + ja) / E;
          const b = (-W / 2 + (j + 0.5) * (W / nb) + jb) / E;
          const [x, z] = pointDuChamp(c, a, b);
          if (filtre(x, z)) continue;
          f(x, z, i, j, hacher(x, z, 93));
        }
      }
    };
    /** Rangs le long du champ, en tronçons qui suivent le sol (sillons, andains). */
    const rangs = (c, ecart, couleurHex) => {
      const W = c.large * E;
      const nb = Math.max(1, Math.floor(W / ecart));
      for (let j = 0; j < nb; j++) {
        const b = (-W / 2 + (j + 0.5) * (W / nb)) / E;
        const morceaux = Math.max(1, Math.ceil((c.long * E) / 0.9));
        for (let s = 0; s < morceaux; s++) {
          const a0 = -c.long / 2 + (s / morceaux) * c.long;
          const a1 = -c.long / 2 + ((s + 1) / morceaux) * c.long;
          const [x0, z0] = pointDuChamp(c, a0, b);
          const [x1, z1] = pointDuChamp(c, a1, b);
          if (filtre((x0 + x1) / 2, (z0 + z1) / 2)) continue;
          poserTravee('sillons', x0, z0, x1, z1, couleurHex);
        }
      }
    };
    /** Objet étiré de A à B (lisses, sillons) : longueur, cap et pente du sol entre les deux. */
    const poserTravee = (sorte, x0, z0, x1, z1, couleurHex = null) => {
      const m = sortes[sorte];
      if (n[sorte] >= m.instanceMatrix.count) return;
      const wx0 = x0 * E;
      const wz0 = z0 * E;
      const dx = (x1 - x0) * E;
      const dz = (z1 - z0) * E;
      const y0 = yTerrain(x0, z0);
      const y1 = yTerrain(x1, z1);
      const L = Math.hypot(dx, dz);
      dummy.position.set(wx0, y0 - 0.01, wz0);
      dummy.rotation.set(0, Math.atan2(-dz, dx), Math.atan2(y1 - y0, L), 'YZX');
      dummy.scale.set(Math.hypot(L, y1 - y0), 1, 1);
      dummy.updateMatrix();
      m.setMatrixAt(n[sorte], dummy.matrix);
      if (couleurHex !== null && m.instanceColor) m.setColorAt(n[sorte], couleur.set(couleurHex));
      n[sorte]++;
    };

    for (const c of campagne.champs) {
      if (c.culture === 'ble') {
        // D-070 : blé à hauteur de hanche (~1 m), pas à hauteur d'homme ; les touffes gardent leur largeur
        planter(c, 0.19, (x, z, i, j, u) => ajouter('epis', x * E, yTerrain(x, z) - 0.02, z * E, u * 6.283, [0.9 + 0.2 * u, 0.42 + 0.1 * u, 0.9 + 0.2 * u]));
        if (c.graine < 0.6) {
          const [x, z] = pointDuChamp(c, c.long * 0.12, -c.large * 0.08);
          ajouter('epouvantails', x * E, yTerrain(x, z) - 0.03, z * E, c.graine * 6.283, 1, CHEMISES[Math.floor(c.graine * 10) % CHEMISES.length]);
        }
      } else if (c.culture === 'lavande') {
        const W = c.large * E;
        const nbRangs = Math.max(1, Math.floor(W / 0.3));
        const L = c.long * E;
        const nbPieds = Math.max(1, Math.floor(L / 0.2));
        for (let j = 0; j < nbRangs; j++) {
          for (let i = 0; i < nbPieds; i++) {
            const a = (-L / 2 + (i + 0.5) * (L / nbPieds)) / E;
            const b = (-W / 2 + (j + 0.5) * (W / nbRangs)) / E;
            const [x, z] = pointDuChamp(c, a, b);
            if (filtre(x, z)) continue;
            const u = hacher(x, z, 94);
            ajouter('lavandes', x * E, yTerrain(x, z) - 0.03, z * E, u * 6.283, [0.72 + 0.15 * u, 0.55 + 0.15 * hacher(x, z, 95), 0.72 + 0.15 * u]);
          }
        }
      } else if (c.culture === 'tournesol') {
        const cap = Math.atan2(SOLEIL[0], SOLEIL[1]);
        planter(c, 0.22, (x, z, i, j, u) => ajouter('tournesols', x * E, yTerrain(x, z) - 0.02, z * E, cap + (u - 0.5) * 0.5, 0.62 + 0.18 * u)); // ~1,8 m
      } else if (c.culture === 'labour') {
        rangs(c, 0.2, SOL_SILLON.labour);
      } else if (c.culture === 'foin') {
        rangs(c, 0.5, SOL_SILLON.foin);
        const nb = 3 + Math.floor(c.graine * 4);
        for (let k = 0; k < nb; k++) {
          const a = (hacher(c.x + k, c.z, 96) - 0.5) * c.long * 0.8;
          const b = (hacher(c.x, c.z + k, 97) - 0.5) * c.large * 0.7;
          const [x, z] = pointDuChamp(c, a, b);
          if (filtre(x, z)) continue;
          ajouter('balles', x * E, yTerrain(x, z) - 0.02, z * E, hacher(x, z, 98) * 6.283, 1);
        }
      } else if (c.culture === 'pre') {
        // clôture : un piquet tous les ~0,45 u, des lisses entre eux ; une barrière ouverte face au lieu
        const coins = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sa, sb]) => [sa * c.long / 2, sb * c.large / 2]);
        const lieu = campagne.lieux?.[c.lieu];
        const [la, lb] = lieu ? dansChamp(c, lieu.x, lieu.z) : [0, 1];
        const coteOuvert = Math.abs(la) / c.long > Math.abs(lb) / c.large ? (la > 0 ? 1 : 3) : (lb > 0 ? 2 : 0);
        for (let s = 0; s < 4; s++) {
          const [a0, b0] = coins[s];
          const [a1, b1] = coins[(s + 1) % 4];
          const l = Math.hypot(a1 - a0, b1 - b0) * E;
          const nb = Math.max(1, Math.round(l / 0.45));
          for (let k = 0; k < nb; k++) {
            const p = pointDuChamp(c, a0 + ((a1 - a0) * k) / nb, b0 + ((b1 - b0) * k) / nb);
            const q = pointDuChamp(c, a0 + ((a1 - a0) * (k + 1)) / nb, b0 + ((b1 - b0) * (k + 1)) / nb);
            if (filtre(...p) && filtre(...q)) continue;
            ajouter('piquets', p[0] * E, yTerrain(...p) - 0.03, p[1] * E, hacher(...p, 99) * 1.5, 1);
            if (s === coteOuvert && k === Math.floor(nb / 2)) continue; // la barrière ouverte
            poserTravee('lisses', ...p, ...q);
          }
        }
      }
    }

    // place : marché et fontaine en ville, puits au village
    const m = campagne.marche ?? {};
    for (const e of m.etals ?? []) ajouter('etals', e.x * E, yTerrain(e.x, e.z) - 0.01, e.z * E, e.cap, 1, COULEURS_ETALS[e.couleur % COULEURS_ETALS.length]);
    if (m.fontaine) ajouter('fontaines', m.fontaine.x * E, yTerrain(m.fontaine.x, m.fontaine.z) - 0.02, m.fontaine.z * E, 0, 1);
    if (m.puits) ajouter('puits', m.puits.x * E, yTerrain(m.puits.x, m.puits.z) - 0.02, m.puits.z * E, hacher(m.puits.x, m.puits.z, 100) * 6.283, 1);

    for (const [k, mesh] of Object.entries(sortes)) {
      mesh.count = n[k];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    compte.champs = campagne.champs.length;
  }

  function animer(temps) {
    uTemps.value = temps;
  }

  return {
    groupe,
    poser,
    animer,
    stats: () => {
      const res = { champs: compte.champs };
      let triangles = 0;
      for (const [k, m] of Object.entries(sortes)) {
        res[k] = m.count;
        triangles += (m.geometry.attributes.position.count / 3) * m.count;
      }
      res.trianglesCultures = Math.round(triangles);
      return res;
    },
  };
}
