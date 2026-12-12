// O3 · Matériau « vivant » commun aux champs, aux fleurs, aux bêtes et aux habitants (D-067).
// Un MeshStandardMaterial low-poly (couleurs par sommet, facettes) dont le shader de sommets est complété :
// - vent : la pointe des plantes se couche dans le vent commun (vent.js), le pied reste planté ;
// - ondes : en plus, de grandes vagues traversent le champ dans le sens du vent et éclaircissent les épis
//   qu'elles couchent (le blé qui « moutonne ») ;
// - teinte : seules les parties marquées (attribut aTeinte = 1 : pétales, habits, toiles) prennent la couleur
//   de l'instance, le reste garde sa couleur de sommet (tiges vertes, peau, bois) ;
// - corps : les bêtes baissent la tête pour brouter et bougent les pattes en marchant, les habitants les
//   jambes et les bras (attribut de sommet aPartie, attribut d'instance aAnim = broute, marche, phase).
// Tout est calculé dans le shader : aucun sommet réécrit, seulement 3 nombres par bête et par image.

import * as THREE from 'three';
import { VENT } from './vent.js';

/** Parties d'un corps (attribut aPartie) : 0 tronc, 1 tête, 2 et 3 les deux paires de pattes (ou jambes), 4 et 5 les bras. */
export const PARTIES = { tronc: 0, tete: 1, pattesA: 2, pattesB: 3, brasA: 4, brasB: 5 };

/**
 * @param uTemps      uniforme partagé du temps (secondes)
 * @param vent        amplitude du vent (0 : rien)
 * @param ondes       vagues dorées (blé)
 * @param teinte      couleur d'instance seulement sur les sommets aTeinte = 1
 * @param corps       { cou: [y, z], hanche: y, epaule: y } : tête et pattes animées par aAnim
 */
export function materiauVivant({ uTemps, vent = 0, ondes = false, teinte = false, corps = null, ...options } = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, ...options });
  const cle = `vivant-${vent}-${ondes}-${teinte}-${corps ? corps.cou.join('/') + '/' + corps.hanche + '/' + (corps.epaule ?? 0) : 0}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTemps = uTemps;
    let entete = 'uniform float uTemps;\n';
    if (teinte) entete += 'attribute float aTeinte;\n';
    if (corps) entete += 'attribute float aPartie;\nattribute vec3 aAnim;\n';
    if (ondes) entete += 'varying float vOnde;\n';
    let sommet = '#include <begin_vertex>\n';
    if (corps) {
      const [yc, zc] = corps.cou;
      sommet += /* glsl */ `
        {
          // tête : tourne autour du cou (vers le bas pour brouter)
          if (aPartie > 0.5 && aPartie < 1.5) {
            float a = aAnim.x * 1.1;
            vec2 p = transformed.yz - vec2(${yc.toFixed(3)}, ${zc.toFixed(3)});
            transformed.yz = vec2(${yc.toFixed(3)}, ${zc.toFixed(3)}) + vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a));
          }
          // pattes et bras : balancier sous la hanche ou l'épaule (le pied avance, le haut reste en place),
          // deux paires en opposition ; les bras vont à l'inverse des jambes
          if (aPartie > 1.5) {
            float s = (aPartie < 2.5 || (aPartie > 3.5 && aPartie < 4.5)) ? 1.0 : -1.0;
            if (aPartie > 3.5) s = -s;
            float pivot = aPartie > 3.5 ? ${(corps.epaule ?? corps.hanche).toFixed(3)} : ${corps.hanche.toFixed(3)};
            float a = s * sin(uTemps * 9.0 + aAnim.z) * 0.55 * aAnim.y;
            transformed.z += max(pivot - transformed.y, 0.0) * sin(a);
          }
        }`;
    }
    if (vent || ondes) {
      sommet += /* glsl */ `
        #ifdef USE_INSTANCING
        {
          vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float hv = max(position.y, 0.0);
          vec2 vent = vec2(${VENT.x.toFixed(4)}, ${VENT.z.toFixed(4)});
          float rafale = 0.6 * sin(uTemps * 1.6 + base.x * 0.32 + base.z * 0.21)
                       + 0.4 * sin(uTemps * 2.7 + base.x * 0.85 - base.z * 0.64) + 0.35;
          ${ondes ? /* glsl */ `
          // grandes vagues qui roulent sur le champ dans le sens du vent
          float onde = sin(dot(base.xz, vent) * 1.25 - uTemps * 2.1 + 1.3 * sin(dot(base.xz, vec2(-vent.y, vent.x)) * 0.33));
          vOnde = onde;
          rafale = 0.25 + 0.3 * rafale + 0.75 * max(onde, 0.0);` : ''}
          vec3 poussee = vec3(vent.x, 0.0, vent.y) * rafale * ${(vent || 1.2).toFixed(3)} * hv * hv;
          poussee.y = -0.3 * length(poussee.xz);
          mat3 mv = mat3(instanceMatrix);
          transformed += transpose(mv) * poussee / dot(mv[0], mv[0]);
        }
        #endif`;
    }
    shader.vertexShader = entete + shader.vertexShader.replace('#include <begin_vertex>', sommet);
    if (teinte) {
      // reprend color_vertex de Three.js (vColor est un vec4), la teinte d'instance seulement là où aTeinte = 1
      shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', /* glsl */ `
        vColor = vec4(1.0);
        #ifdef USE_COLOR
          vColor.rgb *= color.rgb;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb = mix(vColor.rgb, vColor.rgb * instanceColor.rgb, aTeinte);
        #endif`);
    }
    if (ondes) {
      shader.fragmentShader = 'varying float vOnde;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n  diffuseColor.rgb *= 0.9 + 0.2 * vOnde; // la vague éclaire les épis couchés',
      );
    }
  };
  mat.customProgramCacheKey = () => cle;
  return mat;
}

/** Colorie une géométrie non indexée sommet par sommet avec `f(x, y, z) → [r, g, b]`. */
export function colorier(g, f) {
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.set(f(p.getX(i), p.getY(i), p.getZ(i)), i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/**
 * Petit constructeur de géométrie low-poly : des triangles avec leur couleur, et pour chacun ses attributs
 * aTeinte (0 ou 1) et aPartie. `fin()` rend une BufferGeometry non indexée avec normales de facettes.
 */
export function atelier() {
  const pos = [];
  const col = [];
  const tei = [];
  const par = [];
  const api = {
    tri(a, b, c, couleur, { teinte = 0, partie = 0 } = {}) {
      pos.push(...a, ...b, ...c);
      for (let k = 0; k < 3; k++) {
        col.push(...couleur);
        tei.push(teinte);
        par.push(partie);
      }
      return api;
    },
    quad(a, b, c, d, couleur, opts) {
      return api.tri(a, b, c, couleur, opts).tri(a, c, d, couleur, opts);
    },
    /** Prisme vertical à `n` côtés entre (x, y0, z) et (x, y1, z) (rayons r0 en bas, r1 en haut), couvert. */
    prisme(x, y0, z, y1, r0, r1, n, couleur, opts = {}) {
      const { rot = 0, fond = false } = opts;
      const pt = (a, y, r) => [x + Math.cos(a + rot) * r, y, z + Math.sin(a + rot) * r];
      for (let k = 0; k < n; k++) {
        const a0 = (k / n) * Math.PI * 2;
        const a1 = ((k + 1) / n) * Math.PI * 2;
        if (r0 > 0 || r1 > 0) api.quad(pt(a0, y0, r0), pt(a0, y1, r1), pt(a1, y1, r1), pt(a1, y0, r0), couleur, opts);
        if (r1 > 0) api.tri(pt(a1, y1, r1), pt(a0, y1, r1), [x, y1, z], couleur, opts);
        if (fond && r0 > 0) api.tri(pt(a0, y0, r0), pt(a1, y0, r0), [x, y0, z], couleur, opts);
      }
      return api;
    },
    /**
     * Fuseau couché le long de z (corps de bête, de dauphin, de baleine) : anneaux { z, y, r, ry } (rayon
     * horizontal r, vertical ry) reliés par `n` côtés ; `couleurDe(dessus)` donne la couleur d'une face selon
     * qu'elle est sur le dos (dessus = 1) ou sous le ventre (0).
     */
    fuseau(anneaux, n, couleurDe, opts = {}) {
      const pt = (an, k) => {
        const a = (k / n) * Math.PI * 2 + Math.PI / n;
        return [Math.cos(a) * an.r, an.y + Math.sin(a) * (an.ry ?? an.r), an.z];
      };
      for (let i = 1; i < anneaux.length; i++) {
        const A = anneaux[i - 1];
        const B = anneaux[i];
        for (let k = 0; k < n; k++) {
          const dessus = Math.sin(((k + 0.5) / n) * Math.PI * 2 + Math.PI / n) > -0.05 ? 1 : 0;
          const c = couleurDe(dessus, i);
          const a0 = pt(A, k);
          const a1 = pt(A, k + 1);
          const b0 = pt(B, k);
          const b1 = pt(B, k + 1);
          if (A.r > 0) api.tri(a0, a1, b1, c, opts);
          if (B.r > 0 || A.r > 0) api.tri(a0, b1, b0, c, opts);
        }
      }
      return api;
    },
    /** Tube à `n` côtés de A à B (rayons r0 en A, r1 en B), sans couvercles : pattes, cou, canne, bâton. */
    tube(A, B, r0, r1, n, couleur, opts = {}) {
      const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const l = Math.hypot(...d) || 1;
      const w = d.map((v) => v / l);
      // deux vecteurs perpendiculaires à l'axe
      const ref = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let u = [w[1] * ref[2] - w[2] * ref[1], w[2] * ref[0] - w[0] * ref[2], w[0] * ref[1] - w[1] * ref[0]];
      const lu = Math.hypot(...u);
      u = u.map((v) => v / lu);
      const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
      const pt = (P, r, k) => {
        const a = (k / n) * Math.PI * 2;
        return [0, 1, 2].map((i) => P[i] + (u[i] * Math.cos(a) + v[i] * Math.sin(a)) * r);
      };
      for (let k = 0; k < n; k++) api.quad(pt(A, r0, k), pt(A, r0, k + 1), pt(B, r1, k + 1), pt(B, r1, k), couleur, opts);
      return api;
    },
    /** Boîte (centre, demi-tailles), sans la face du dessous. */
    boite(cx, cy, cz, hx, hy, hz, couleur, opts = {}) {
      const p = (sx, sy, sz) => [cx + sx * hx, cy + sy * hy, cz + sz * hz];
      api.quad(p(-1, 1, -1), p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), couleur, opts); // dessus
      api.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), couleur, opts); // avant
      api.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), couleur, opts); // arrière
      api.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), couleur, opts); // droite
      api.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), couleur, opts); // gauche
      if (opts.fond) api.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), couleur, opts);
      return api;
    },
    fin() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('aTeinte', new THREE.Float32BufferAttribute(tei, 1));
      g.setAttribute('aPartie', new THREE.Float32BufferAttribute(par, 1));
      g.computeVertexNormals();
      return g;
    },
  };
  return api;
}

/** Ajoute l'attribut d'instance aAnim (broute, marche, phase) à une géométrie qui sera instanciée `cap` fois. */
export function ajouterAnim(geo, cap) {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aAnim', a);
  return a;
}

/** Couleur hexadécimale (0xRRGGBB, sRGB) en [r, g, b] de l'espace de travail de Three.js (linéaire). */
export function rgb(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
