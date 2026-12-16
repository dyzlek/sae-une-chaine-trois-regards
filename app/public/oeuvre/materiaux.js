// O3 · Matériau « vivant » commun aux champs, aux fleurs, aux bêtes et aux habitants (D-067).
// Un MeshStandardMaterial low-poly (couleurs par sommet, facettes) dont le shader de sommets est complété :
// - vent : la pointe des plantes se couche dans le vent commun (vent.js), le pied reste planté ;
// - ondes : en plus, de grandes vagues traversent le champ dans le sens du vent et éclaircissent les épis
//   qu'elles couchent (le blé qui « moutonne ») ;
// - teinte : seules les parties marquées (attribut aTeinte = 1 : pétales, habits, toiles) prennent la couleur
//   de l'instance, le reste garde sa couleur de sommet (tiges vertes, peau, bois) ;
// - corps (D-068) : chaque membre tourne autour de son articulation (attribut de sommet aPivot : hanche,
//   épaule, cou, base de la queue). Les bêtes baissent la tête pour brouter et la tournent pour regarder
//   autour d'elles ; elles marchent au pas (quatre temps : arrière gauche, avant gauche, arrière droit, avant
//   droit), le sabot se lève quand la patte revient vers l'avant ; la queue chasse les mouches. Les
//   habitants balancent les bras à l'inverse des jambes. La phase du pas suit la distance parcourue (calculée
//   dans faune.js) : les pieds ne glissent pas sur le sol.
// - genoux (D-070) : le bas de chaque membre (partie + 10) plie au genou quand la jambe revient vers l'avant,
//   le pied passe ainsi au-dessus du sol au lieu de raser l'herbe ; chez l'habitant, le buste tourne à
//   l'inverse des hanches (les épaules suivent les bras) et le corps se penche un peu en avant en marchant.
// Tout est calculé dans le shader : aucun sommet réécrit, seulement 4 nombres par bête et par image.

import * as THREE from 'three';
import { VENT } from './vent.js';

/**
 * Parties d'un corps (attribut aPartie) : 0 tronc, 1 tête (et encolure), 2 à 5 les pattes (avant gauche,
 * avant droite, arrière gauche, arrière droite ; jambes gauche et droite d'un habitant : 2 et 3), 6 queue,
 * 7 et 8 bras gauche et droit.
 */
export const PARTIES = { tronc: 0, tete: 1, avantG: 2, avantD: 3, arriereG: 4, arriereD: 5, queue: 6, brasG: 7, brasD: 8, jambeG: 2, jambeD: 3, bas: 10 };

/**
 * @param uTemps      uniforme partagé du temps (secondes)
 * @param vent        amplitude du vent (0 : rien)
 * @param ondes       vagues dorées (blé)
 * @param teinte      couleur d'instance seulement sur les sommets aTeinte = 1
 * @param corps       membres animés (aPartie, aPivot) par aAnim = (tête baissée, marche, phase du pas, tête
 *                    tournée), angles en radians sauf la marche (0 à 1) ; { foulee } : amplitude des pattes,
 *                    { genou } : hauteur du genou (part de celle de la hanche), { plie } : pli du genou (rad),
 *                    { buste } : buste qui tourne et corps penché (habitants)
 */
export function materiauVivant({ uTemps, vent = 0, ondes = false, linge = false, teinte = false, corps = null, ...options } = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, ...options });
  const cle = `vivant-${vent}-${ondes}-${linge}-${teinte}-${corps ? `${corps.foulee ?? 0.5}-${corps.genou ?? 0.5}-${corps.plie ?? 0.8}-${!!corps.buste}` : 0}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTemps = uTemps;
    let entete = 'uniform float uTemps;\n';
    if (teinte) entete += 'attribute float aTeinte;\n';
    if (corps || linge) entete += 'attribute float aPartie;\n';
    if (corps) entete += 'attribute vec2 aPivot;\nattribute vec4 aAnim;\n';
    if (ondes) entete += 'varying float vOnde;\n';
    let sommet = '#include <begin_vertex>\n';
    if (corps) {
      sommet += /* glsl */ `
        {
          vec2 piv = aPivot;
          // tête : baissée (aAnim.x) autour du cou, puis tournée (aAnim.w) autour de la verticale du cou
          if (aPartie > 0.5 && aPartie < 1.5) {
            float a = aAnim.x;
            vec2 p = transformed.yz - piv;
            transformed.yz = piv + vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a));
            float b = aAnim.w;
            vec2 q = vec2(transformed.x, transformed.z - piv.y);
            transformed.xz = vec2(q.x * cos(b) + q.y * sin(b), piv.y - q.x * sin(b) + q.y * cos(b));
          }
          // pattes, jambes et bras : rotation autour de la hanche ou de l'épaule ; décalage de chaque membre
          // dans le cycle du pas ; le pied se lève quand il revient vers l'avant
          float partie = aPartie > 9.5 ? aPartie - 10.0 : aPartie;
          if ((partie > 1.5 && partie < 5.5) || partie > 6.5) {
            float decalage = partie < 2.5 ? 0.25 : partie < 3.5 ? 0.75 : partie < 4.5 ? 0.0 : partie < 5.5 ? 0.5 : partie < 7.5 ? 0.75 : 0.25;
            float phi = aAnim.z - decalage * 6.2832;
            float a = sin(phi) * ${(corps.foulee ?? 0.5).toFixed(3)} * aAnim.y;
            // le genou plie quand la jambe revient vers l'avant (au plus fort un peu après le milieu)
            float leve = pow(max(0.0, -cos(phi - 0.35)), 1.4) * aAnim.y;
            if (aPartie > 9.5) {
              vec2 g = vec2(piv.x * ${(corps.genou ?? 0.5).toFixed(3)}, piv.y);
              float k = leve * ${(corps.plie ?? 0.8).toFixed(3)};
              vec2 p = transformed.yz - g;
              transformed.yz = g + vec2(p.x * cos(k) - p.y * sin(k), p.x * sin(k) + p.y * cos(k));
            }
            vec2 p = transformed.yz - piv;
            float bas = clamp(-p.x / max(piv.x, 0.001), 0.0, 1.0);
            transformed.yz = piv + vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a));
            if (partie < 6.5) transformed.y += max(0.0, -cos(phi)) * 0.05 * piv.x * aAnim.y * bas;
          }${corps.buste ? /* glsl */ `
          // le buste tourne à l'inverse des hanches (l'épaule droite avance avec la jambe gauche), et le corps
          // se penche un peu vers l'avant en marchant
          if (!(partie > 1.5 && partie < 5.5)) {
            float b = cos(aAnim.z) * 0.13 * aAnim.y * smoothstep(0.15, 0.3, transformed.y);
            vec2 q = transformed.xz;
            transformed.xz = vec2(q.x * cos(b) + q.y * sin(b), -q.x * sin(b) + q.y * cos(b));
          }
          {
            float a = 0.06 * aAnim.y;
            vec2 p = transformed.yz;
            transformed.yz = vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a));
          }` : ''}
          // queue : elle balance de temps en temps (chasse les mouches), autrement elle pend
          if (aPartie > 5.5 && aPartie < 6.5) {
            #ifdef USE_INSTANCING
            vec3 o = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            float h = fract(sin(dot(o.xz, vec2(12.9898, 78.233))) * 43758.5453);
            #else
            float h = 0.3;
            #endif
            float rafale = smoothstep(0.55, 1.0, sin(uTemps * 0.35 + h * 40.0));
            float a = (0.08 * sin(uTemps * 1.3 + h * 9.0) + 0.5 * rafale * sin(uTemps * 7.0 + h * 5.0)) + 0.25 * aAnim.y * sin(aAnim.z * 2.0);
            vec2 q = vec2(transformed.x, transformed.z - piv.y);
            transformed.xz = vec2(q.x * cos(a) + q.y * sin(a), piv.y - q.x * sin(a) + q.y * cos(a));
          }
        }`;
    }
    if (linge) {
      sommet += /* glsl */ `
        #ifdef USE_INSTANCING
        if (aPartie > 0.5) {
          // linge suspendu à la corde (y ≈ 0,30) : le haut reste pincé, le bas flotte et claque dans le vent commun
          vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float pend = clamp((0.30 - position.y) / 0.16, 0.0, 1.0);
          vec2 v = vec2(${VENT.x.toFixed(4)}, ${VENT.z.toFixed(4)});
          float raf = 0.55 + 0.35 * sin(uTemps * 2.4 + base.x * 0.7 + base.z * 0.5)
                    + 0.25 * sin(uTemps * 5.6 + position.x * 16.0 + base.z * 1.9);
          vec3 p = vec3(v.x, 0.0, v.y) * raf * 0.095 * pend * pend;
          p.y = 0.018 * pend * abs(raf);
          mat3 mv = mat3(instanceMatrix);
          transformed += transpose(mv) * p / dot(mv[0], mv[0]);
        }
        #endif`;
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
  const piv = [];
  const api = {
    tri(a, b, c, couleur, { teinte = 0, partie = 0, pivot = [0, 0] } = {}) {
      pos.push(...a, ...b, ...c);
      for (let k = 0; k < 3; k++) {
        col.push(...couleur);
        tei.push(teinte);
        par.push(partie);
        piv.push(pivot[0], pivot[1]);
      }
      return api;
    },
    /**
     * Boule à facettes (icosaèdre, 20 faces) de centre (x, y, z) et de demi-axes (rx, ry, rz) : toison, tête,
     * mamelle. `couleurDe(ny)` peut assombrir les faces du dessous (ny : hauteur de la face, -1 à 1).
     */
    boule(x, y, z, rx, ry, rz, couleur, opts = {}) {
      const t = (1 + Math.sqrt(5)) / 2;
      const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
        .map((v) => {
          const l = Math.hypot(...v);
          return [v[0] / l, v[1] / l, v[2] / l];
        });
      const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
      const P = (v) => [x + v[0] * rx, y + v[1] * ry, z + v[2] * rz];
      for (const [a, b, c] of F) {
        const ny = (V[a][1] + V[b][1] + V[c][1]) / 3;
        api.tri(P(V[a]), P(V[b]), P(V[c]), typeof couleur === 'function' ? couleur(ny) : couleur, opts);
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
      g.setAttribute('aPivot', new THREE.Float32BufferAttribute(piv, 2));
      g.computeVertexNormals();
      return g;
    },
  };
  return api;
}

/** Ajoute l'attribut d'instance aAnim (tête baissée, marche, phase du pas, tête tournée) pour `cap` instances. */
export function ajouterAnim(geo, cap) {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aAnim', a);
  return a;
}

/** Couleur hexadécimale (0xRRGGBB, sRGB) en [r, g, b] de l'espace de travail de Three.js (linéaire). */
export function rgb(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
