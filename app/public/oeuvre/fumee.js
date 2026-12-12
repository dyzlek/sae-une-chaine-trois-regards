// O3 · Fumée douce (D-066), commune aux cheminées du village et au panache du volcan : des particules
// toujours face à la caméra, au bord en dégradé et au contour bosselé (trois lobes), qui se fondent en un
// panache continu au lieu de se lire comme des boules ou des blocs. Opacité par particule (aOpacite),
// lumière réglée par la nuit (uLumiere). Pas d'ombre, pas d'écriture de profondeur.

import * as THREE from 'three';

/**
 * Crée un InstancedMesh de `capacite` particules de fumée de couleur `couleur`. La taille d'une particule est
 * l'échelle de sa matrice (diamètre), son opacité `opacites.setX(i, a)` (0 à 1).
 */
export function creerFumeeDouce(capacite, couleur) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const opacites = new THREE.InstancedBufferAttribute(new Float32Array(capacite), 1);
  geo.setAttribute('aOpacite', opacites);
  const uLumiere = { value: 1 };
  const mat = new THREE.ShaderMaterial({
    uniforms: { uLumiere, uCouleur: { value: new THREE.Color(couleur) } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aOpacite;
      varying float vOpacite;
      varying vec2 vUv;
      varying float vHaut;
      void main() {
        vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float taille = length(instanceMatrix[0].xyz);
        // chaque particule tourne un peu sur elle-même (angle tiré de sa position) : pas deux pareilles
        float a = dot(instanceMatrix[3].xyz, vec3(1.7, 0.0, 2.3));
        vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
        gl_Position = projectionMatrix * (centre + vec4(p * taille, 0.0, 0.0));
        vUv = uv;
        vHaut = position.y + 0.5;
        vOpacite = aOpacite;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uLumiere;
      uniform vec3 uCouleur;
      varying float vOpacite;
      varying vec2 vUv;
      varying float vHaut;
      void main() {
        vec2 c = (vUv - 0.5) * 2.0;
        // trois lobes qui se chevauchent : un contour de nuage, pas un disque
        float d = min(length(c), min(length(c - vec2(0.32, 0.18)) * 1.25, length(c + vec2(0.3, -0.12)) * 1.3));
        float a = smoothstep(1.0, 0.15, d);
        a *= a * vOpacite;
        if (a < 0.004) discard;
        vec3 col = uCouleur * (0.82 + 0.22 * vHaut) * uLumiere;
        gl_FragColor = vec4(col, a);
      }`,
  });
  mat.customProgramCacheKey = () => 'fumee-douce';
  const mesh = new THREE.InstancedMesh(geo, mat, capacite);
  mesh.count = 0;
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  return { mesh, opacites, uLumiere };
}
