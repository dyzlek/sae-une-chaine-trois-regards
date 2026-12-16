// O3 · Fondu entre niveaux de LOD (arbres, bateaux, phares) : au lieu d'un changement net à un seuil,
// chaque objet passe d'un niveau à l'autre sur une bande de distance [début ; fin]. Dans la bande, il est
// dessiné aux deux niveaux, et chaque pixel n'en garde qu'un (tramage par bruit de gradient entrelacé,
// complémentaire d'un niveau à l'autre) : la part du niveau suivant monte de 0 à 100 % le long de la bande.
// La distance est recalculée par le shader à chaque image : le fondu suit la caméra sans travail du CPU.

import * as THREE from 'three';

/**
 * Niveaux à dessiner pour un objet à la distance `d` (bande1 : 0 ↔ 1, bande2 : 1 ↔ 2), avec une marge pour
 * que le CPU, qui ne met à jour qu'après un déplacement de la caméra, couvre toujours ce que dessine le shader.
 * @returns {number[]} un ou deux niveaux, du plus détaillé au moins détaillé
 */
export function niveauxVisibles(d, { bande1, bande2 }, marge = 1.5) {
  const n = [];
  if (d < bande1[1] + marge) n.push(0);
  if (d > bande1[0] - marge && d < bande2[1] + marge) n.push(1);
  if (d > bande2[0] - marge) n.push(2);
  return n;
}

/** Niveau dominant à la distance `d` (pour les comptes de /admin) : celui qui couvre plus de la moitié des pixels. */
export function niveauDominant(d, { bande1, bande2 }) {
  if (d < (bande1[0] + bande1[1]) / 2) return 0;
  if (d < (bande2[0] + bande2[1]) / 2) return 1;
  return 2;
}

/** Part du niveau `n` à la distance `d` (0 à 1 ; la somme des trois parts vaut 1). Même calcul que le shader. */
export function partNiveau(n, d, { bande1, bande2 }) {
  const s = (a, b) => {
    const t = Math.min(1, Math.max(0, (d - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const s1 = s(...bande1);
  const s2 = s(...bande2);
  return n === 0 ? 1 - s1 : n === 1 ? s1 - s2 : s2;
}

/**
 * Copie du matériau `base` qui ne garde que sa part de pixels pour le niveau `niveau`.
 * Les autres modifications de shader (onBeforeCompile déjà posé) sont conservées.
 */
export function materiauFondu(base, niveau, { bande1, bande2 }) {
  const mat = base.clone();
  const avant = base.onBeforeCompile;
  const uniformes = {
    uBande1: { value: new THREE.Vector2(...bande1) },
    uBande2: { value: new THREE.Vector2(...bande2) },
  };
  mat.onBeforeCompile = (shader, renderer) => {
    if (avant && avant !== THREE.Material.prototype.onBeforeCompile) avant.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniformes);
    shader.vertexShader = 'varying float vDistFondu;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vDistFondu = distance((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, cameraPosition);
      #else
        vDistFondu = distance((modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, cameraPosition);
      #endif`,
    );
    shader.fragmentShader = 'varying float vDistFondu;\nuniform vec2 uBande1;\nuniform vec2 uBande2;\n' + shader.fragmentShader.replace(
      'void main() {',
      /* glsl */ `void main() {
        {
          float s1 = smoothstep(uBande1.x, uBande1.y, vDistFondu);
          float s2 = smoothstep(uBande2.x, uBande2.y, vDistFondu);
          float sEntree = ${niveau === 0 ? '1.0' : niveau === 1 ? 's1' : 's2'};
          float sSortie = ${niveau === 0 ? 's1' : niveau === 1 ? 's2' : '-1.0'};
          float trame = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (trame >= sEntree || trame < sSortie) discard;
        }`,
    );
  };
  const cleAvant = base.customProgramCacheKey?.() ?? '';
  mat.customProgramCacheKey = () => `${cleAvant}|fondu${niveau}`;
  return mat;
}
