// O3 · Rues de terre battue (D-070) : un ruban posé sur le sol le long de chaque rue de campagne.js (de chaque
// porte jusqu'à la place, au port ou à une tête de pont). Le maillage du terrain (une case de ~0,45 u) est
// trop grossier pour peindre une rue nette : le ruban suit le sol point par point (bords gauche et droit à
// leur propre hauteur), un peu au-dessus de lui, avec des bords plus sombres et une bande centrale tassée.

import * as THREE from 'three';
import { hacher } from './village.js';
import { LARGEUR_RUE } from './campagne.js';

const TERRE = new THREE.Color('#b39670');
const BORD = new THREE.Color('#8f7653');

export function creerRues() {
  const materiau = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), materiau);
  mesh.receiveShadow = true;
  mesh.userData.detail = 'rues';

  /** @param rues polylignes [[x, z], …] en u logiques ; yTerrain(x, z) hauteur du sol (u du monde). */
  function poser(rues, E, yTerrain) {
    const pos = [];
    const col = [];
    const c = new THREE.Color();
    const demi = LARGEUR_RUE / 2;
    for (const r of rues ?? []) {
      // rééchantillonne tous les 0,03 u
      const pts = [];
      for (let k = 1; k < r.length; k++) {
        const [ax, az] = r[k - 1];
        const [bx, bz] = r[k];
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.03));
        for (let i = k === 1 ? 0 : 1; i <= n; i++) pts.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
      }
      if (pts.length < 2) continue;
      // trois bandes : bord, centre, bord (chaque point du ruban à la hauteur du sol sous lui)
      const rangs = [-1, -0.45, 0.45, 1];
      const teintes = [BORD, TERRE, TERRE, BORD];
      const anneau = pts.map(([x, z], i) => {
        const [px, pz] = pts[Math.max(0, i - 1)];
        const [nx, nz] = pts[Math.min(pts.length - 1, i + 1)];
        let tx = nx - px;
        let tz = nz - pz;
        const l = Math.hypot(tx, tz) || 1;
        tx /= l;
        tz /= l;
        return rangs.map((f) => {
          const lx = x - tz * demi * f;
          const lz = z + tx * demi * f;
          return [lx * E, yTerrain(lx, lz) + 0.018, lz * E];
        });
      });
      for (let i = 1; i < anneau.length; i++) {
        const v = 0.94 + 0.1 * hacher(pts[i][0], pts[i][1], 120);
        for (let b = 0; b < rangs.length - 1; b++) {
          const a0 = anneau[i - 1][b];
          const a1 = anneau[i - 1][b + 1];
          const b0 = anneau[i][b];
          const b1 = anneau[i][b + 1];
          pos.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1);
          for (const t of [teintes[b], teintes[b], teintes[b + 1], teintes[b], teintes[b + 1], teintes[b + 1]]) {
            c.copy(t).multiplyScalar(v);
            col.push(c.r, c.g, c.b);
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    mesh.geometry.dispose();
    mesh.geometry = g;
  }

  return { mesh, poser, stats: () => ({ trianglesRues: mesh.geometry.attributes.position ? mesh.geometry.attributes.position.count / 3 : 0 }) };
}
