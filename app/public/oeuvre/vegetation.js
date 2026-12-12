// O3 · Herbe et fleurs (enrichissement d'ambiance, bible §6.5 : « en plus », l'œuvre est complète sans).
// Module sans rendu ni Three.js : tourne dans le navigateur et dans Node (tests/vegetation.test.js).
//
// - Herbe : touffes sur toute terre verte (hors sable, roche raide, volcan), plus denses là où la terre
//   est chaude (`warm`, réchauffée par les messages `joie`).
// - Fleurs : en prairies (taches de bruit), seulement sur la terre chaude (`warm ≥ 0,4`) : les fleurs
//   montrent où sont tombés les messages joyeux. Une couleur par prairie, comme un champ de coquelicots.
// - Six espèces (D-067), chacune par grandes taches, comme dans une vraie prairie : coquelicots et
//   marguerites près des côtes, tulipes, marguerites, lavande sauvage et coquelicots au milieu des îles,
//   lupins et campanules en altitude.
// Les tirages viennent d'une graine fixe, après tous les tirages de base (§6.1) : la carte de base ne change pas.

import { mulberry32, smoothstep } from './alea.js';
import { TAILLE, fbm } from './terrain.js';
import { echantillonner, pente, facteurPlage } from './decors.js';

export const PLAFONDS_VEGETATION = { herbes: 4200, fleurs: 900 };

/** Couleurs des fleurs (coquelicot, bouton d'or, lavande, marguerite, rose bruyère), lisibles sur l'herbe. */
export const COULEURS_FLEURS = ['#E8483B', '#F5C93A', '#A98BE6', '#F4F1EA', '#E77FB3'];

/** Espèces de fleurs (ambiance.js) et leurs 5 couleurs ; la marguerite garde les couleurs d'origine. */
export const ESPECES_FLEURS = {
  marguerite: COULEURS_FLEURS,
  tulipe: ['#E2412F', '#F4C430', '#F08CB0', '#F5873A', '#F6F1E7'],
  coquelicot: ['#E33B2E', '#E8452F', '#D9342A', '#F06A3A', '#E33B2E'],
  lavande: ['#9C7FD8', '#8A6CC8', '#B094E6', '#7E64B8', '#A487DC'],
  lupin: ['#8E6AD8', '#E58AC0', '#6C86E0', '#F2EEE6', '#B57AD8'],
  campanule: ['#6F8DE8', '#7C78DA', '#8FA8F0', '#6A6FD0', '#9A86E4'],
};

/** Espèce d'une fleur en (x, z) à l'altitude h : de grandes taches de bruit lent, selon l'étage. */
export function especeFleur(x, z, h) {
  const tache = fbm(0.3 * x + 40.2, 0.3 * z - 17.7);
  if (h > 1.15) return tache > -0.01 ? 'lupin' : 'campanule';
  if (h < 0.62) return tache > 0.03 ? 'coquelicot' : 'marguerite';
  return tache < -0.13 ? 'tulipe' : tache < -0.01 ? 'marguerite' : tache < 0.11 ? 'lavande' : 'coquelicot';
}

const PAS_GRILLE = 0.24; // ≈ 0,8 u dans le monde

/**
 * Calcule l'herbe et les fleurs d'un état du terrain, de façon déterministe.
 * @returns {{ herbes: {x:number,z:number,echelle:number,rot:number,chaleur:number}[], fleurs: {x:number,z:number,echelle:number,rot:number,couleur:number,espece:string}[] }}
 */
export function calculerVegetation(etat) {
  const herbes = [];
  const fleurs = [];
  const tirer = mulberry32(0x20261211);
  const foyer = etat.foyerVolcan ?? null;
  const cote = Math.floor(TAILLE / PAS_GRILLE);
  for (let iz = 0; iz < cote; iz++) {
    for (let ix = 0; ix < cote; ix++) {
      // 6 tirages par case, toujours consommés (la suite ne dépend pas du terrain)
      const jx = tirer();
      const jz = tirer();
      const uHerbe = tirer();
      const uFleur = tirer();
      const uTaille = tirer();
      const uRot = tirer();
      const x = -TAILLE / 2 + (ix + jx) * PAS_GRILLE;
      const z = -TAILLE / 2 + (iz + jz) * PAS_GRILLE;
      const s = echantillonner(etat, x, z);
      if (s.h < 0.3 || s.h > 1.95 || s.volc >= 0.25) continue;
      if (foyer && Math.hypot(x - foyer.x, z - foyer.z) < 2.6) continue;
      const p = pente(etat, x, z);
      if (p >= 0.7) continue;
      if (s.h < 0.6 && facteurPlage(x, z, p) > 0.3) continue; // pas d'herbe sur le sable des plages

      const chaleur = smoothstep(0.3, 0.8, s.warm);
      if (herbes.length < PLAFONDS_VEGETATION.herbes && uHerbe < 0.45 + 0.45 * chaleur) {
        herbes.push({ x, z, echelle: 0.7 + uTaille * 0.6, rot: uRot * Math.PI * 2, chaleur });
      }

      // prairies fleuries : taches de bruit, seulement sur la terre chaude et peu pentue
      const prairie = fbm(0.55 * x + 11.7, 0.55 * z - 4.1);
      if (s.warm < 0.4 || p >= 0.5 || s.h > 1.5 || prairie < -0.04) continue;
      const densite = smoothstep(0.4, 0.8, s.warm) * smoothstep(-0.04, 0.14, prairie);
      if (fleurs.length < PLAFONDS_VEGETATION.fleurs && uFleur < 0.9 * densite) {
        // une couleur par prairie (bruit lent), répartie sur les 5 couleurs
        const tache = fbm(0.22 * x - 7.3, 0.22 * z + 2.9);
        const f = (tache + 1) * 3.7;
        const couleur = Math.floor((f - Math.floor(f)) * COULEURS_FLEURS.length);
        fleurs.push({ x, z, echelle: 0.8 + uTaille * 0.5, rot: uRot * Math.PI * 2, couleur, espece: especeFleur(x, z, s.h) });
      }
    }
  }
  return { herbes, fleurs };
}
