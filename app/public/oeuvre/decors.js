// O3 · Placement déterministe des éléments 3D instanciés (bible §3.2, §6.1, §6.2, §6.3, §6.4).
// Module sans rendu ni Three.js : tourne dans le navigateur et dans Node (tests/decors.test.js).
//
// Plafonds stricts (bible §6.4) :
// - Balises de nœuds : 60 max (les 60 messages les plus récents, double encodage forme + couleur WCAG AAA)
// - Arbres low-poly  : 80 max (messages `joie`, sur herbe douce < 28°, hors volcan)
// - Phares côtiers   : 20 max (messages `calme`, sur rivages et caps dégagés, couleur du nœud)
// - Voiliers         : 12 max (messages `joie` si tirage ③ < 0,33, sur l'eau des bras de mer, fanion du nœud)
// - Rochers côtiers  : 44 max (enrichissement visuel sur côtes rocheuses hors plages, tirés après les règles de base)

import { mulberry32, graineMessage, smoothstep, clamp } from './alea.js';
import { TAILLE, COTE, fbm } from './terrain.js';
import { pointImpact, ordreDeChaine } from './sculpture.js';

export const PLAFONDS = {
  balises: 60,
  arbres: 80,
  phares: 20,
  voiliers: 12,
  rochers: 44, // côtes et crêtes
  rochersVolcan: 30, // flancs, arête et intérieur du cratère (enrichissement)
};

/** Modèles de rochers (rochers.js) : 0 bloc, 1 éboulis, 2 dalle, 3 aiguille, 4 orgue basaltique, 5 bombe volcanique. */
export const MODELES_ROCHERS = ['bloc', 'eboulis', 'dalle', 'aiguille', 'orgue', 'bombe'];

/** Double encodage des 3 nœuds (bible §3.2, WCAG AAA sur Encre). */
export const NOEUDS_VISUEL = {
  'noeud-a': { couleur: '#38BDF8', forme: 'pyramide' }, // Cyan · tétraèdre
  'noeud-b': { couleur: '#FBBF24', forme: 'cube' }, // Ambre · cube
  'noeud-c': { couleur: '#A78BFA', forme: 'losange' }, // Violet · octaèdre
};

/** Échantillonnage bilinéaire C1 de l'état logique `48 × 48` (aussi utilisé par vegetation.js). */
export function echantillonner(etat, lx, lz) {
  const maxIdx = COTE - 1;
  const fx = clamp(((lx + TAILLE / 2) / TAILLE) * maxIdx, 0, maxIdx - 1e-6);
  const fz = clamp(((lz + TAILLE / 2) / TAILLE) * maxIdx, 0, maxIdx - 1e-6);
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const rx = fx - ix;
  const rz = fz - iz;
  const tx = rx * rx * (3 - 2 * rx);
  const tz = rz * rz * (3 - 2 * rz);
  const i00 = iz * COTE + ix;
  const i10 = i00 + 1;
  const i01 = i00 + COTE;
  const i11 = i01 + 1;
  const bilerp = (arr) =>
    (arr[i00] * (1 - tx) + arr[i10] * tx) * (1 - tz) + (arr[i01] * (1 - tx) + arr[i11] * tx) * tz;
  return {
    h: bilerp(etat.h),
    warm: bilerp(etat.warm),
    volc: bilerp(etat.volc),
  };
}

export function pente(etat, lx, lz) {
  const e = 0.42;
  const hx = (echantillonner(etat, lx + e, lz).h - echantillonner(etat, lx - e, lz).h) / (2 * e);
  const hz = (echantillonner(etat, lx, lz + e).h - echantillonner(etat, lx, lz - e).h) / (2 * e);
  return Math.hypot(hx, hz);
}

export function facteurPlage(lx, lz, p) {
  const exposition = fbm(0.15 * lx + 5.3, 0.15 * lz - 2.9);
  const zoneSable = smoothstep(-0.06, 0.1, exposition);
  const nonFalaise = smoothstep(1.15, 0.65, p);
  return smoothstep(0.22, 0.65, zoneSable * nonFalaise);
}

function noeudValide(nom) {
  return Object.hasOwn(NOEUDS_VISUEL, nom) ? nom : 'noeud-c';
}

function loinDe(liste, x, z, distMin) {
  for (let i = 0; i < liste.length; i++) {
    if (Math.hypot(x - liste[i].x, z - liste[i].z) < distMin) return false;
  }
  return true;
}

/**
 * Calcule tous les objets 3D O3 de façon 100 % déterministe à partir de l'état sculpté et des messages de la chaîne.
 * Respecte l'ordre des tirages Mulberry32 de la bible §6.1 : ① angle, ② rayon, ③ voilier, ④ arbres, ⑤ positions.
 */
export function calculerDecors(etat, messages) {
  const ordonnes = ordreDeChaine(messages ?? []);
  const foyer = etat.foyerVolcan ?? null;
  const debutBalises = Math.max(0, ordonnes.length - PLAFONDS.balises);

  const balises = [];
  const arbres = [];
  const phares = [];
  const voiliers = [];
  const rochers = [];

  const loinVolcan = (x, z, marge = 2.5) => !foyer || Math.hypot(x - foyer.x, z - foyer.z) > marge;

  for (let n = 0; n < ordonnes.length; n++) {
    const m = ordonnes[n];
    if (!m?.id) continue;
    const v = m.values;
    const noeud = noeudValide(m.node);

    const tirer = mulberry32(graineMessage(m.id));
    const { cx, cz } = pointImpact(n, tirer); // ① et ②
    const uVoilier = tirer(); // ③ toujours consommé (bible §6.1)
    const uArbres = tirer(); // ④ toujours consommé (bible §6.1)

    // ⑤ Positions tirées dans l'ordre arbres → phare → voilier (toujours consommées même si plafond atteint)
    const nbArbresVoulu = 1 + Math.floor(uArbres * 3); // 1 à 3 arbres
    const essaisArbres = Array.from({ length: 3 }, () => ({
      a: tirer() * Math.PI * 2,
      d: 0.4 + tirer() * 2.4,
      echelle: 0.72 + tirer() * 0.56,
      rot: tirer() * Math.PI * 2,
    }));
    const essaiPhare = { a: tirer() * Math.PI * 2, d: 0.3 + tirer() * 1.6, rot: tirer() * Math.PI * 2 };
    const essaiVoilier = { a: tirer() * Math.PI * 2, cap: tirer() * Math.PI * 2, phase: tirer() * Math.PI * 2 };

    // 1. Balises des 60 messages les plus récents (y compris les messages masqués, bible §6.3)
    if (n >= debutBalises && balises.length < PLAFONDS.balises) {
      const s = echantillonner(etat, cx, cz);
      balises.push({
        x: cx,
        z: cz,
        h: s.h,
        noeud,
        masque: Boolean(v?.masquer),
        phase: (n * 0.73) % (Math.PI * 2),
      });
    }

    if (!v || v.masquer) continue;

    // 2. Arbres low-poly (`joie`, 1 à 3 sur herbe douce < 28°, hors volcan)
    if (v.emotion === 'joie' && arbres.length < PLAFONDS.arbres) {
      let poses = 0;
      for (let k = 0; k < essaisArbres.length && poses < nbArbresVoulu && arbres.length < PLAFONDS.arbres; k++) {
        const e = essaisArbres[k];
        const x = cx + Math.cos(e.a) * e.d;
        const z = cz + Math.sin(e.a) * e.d;
        if (Math.hypot(x, z) > 16.2 || !loinVolcan(x, z, 2.5)) continue;
        const s = echantillonner(etat, x, z);
        if (s.h < 0.36 || s.h > 1.65 || s.volc >= 0.25) continue;
        if (pente(etat, x, z) >= 0.52) continue;
        if (!loinDe(arbres, x, z, 1.05)) continue;
        arbres.push({ x, z, h: s.h, echelle: e.echelle, rot: e.rot });
        poses++;
      }
    }

    // 3. Phare côtier (`calme`, sur rivage/promontoire dégagé 0,22 ≤ h ≤ 1,45, couleur du nœud)
    if (v.emotion === 'calme' && phares.length < PLAFONDS.phares) {
      for (let k = 0; k < 6; k++) {
        const a = essaiPhare.a + (k * Math.PI) / 3;
        const d = k === 0 ? essaiPhare.d : 1.0 + k * 0.45;
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d;
        if (Math.hypot(x, z) > 15.8 || !loinVolcan(x, z, 3.0)) continue;
        const s = echantillonner(etat, x, z);
        if (s.h < 0.22 || s.h > 1.45 || s.volc >= 0.35) continue;
        if (pente(etat, x, z) >= 0.55) continue;
        if (!loinDe(phares, x, z, 3.6)) continue;
        phares.push({ x, z, h: s.h, noeud, rot: essaiPhare.rot });
        break;
      }
    }

    // 4. Voilier (`joie` et tirage ③ < 0,33, sur l'eau calme des bras de mer autour de l'île)
    if (v.emotion === 'joie' && uVoilier < 0.33 && voiliers.length < PLAFONDS.voiliers) {
      for (let k = 0; k < 12; k++) {
        const a = essaiVoilier.a + (k * Math.PI) / 6;
        const d = 2.4 + (k % 3) * 1.45;
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d;
        if (Math.hypot(x, z) > 16.5) continue;
        const s = echantillonner(etat, x, z);
        if (s.h > -0.22) continue; // strictement en eau libre (jamais échoué sur une plage)
        if (!loinDe(voiliers, x, z, 3.2)) continue;
        voiliers.push({ x, z, noeud, cap: essaiVoilier.cap, phase: essaiVoilier.phase });
        break;
      }
    }
  }

  // Complément d'arbres si les messages `joie` tombés en mer n'ont pas suffi, proportionnel à la surface verte
  if (arbres.length < PLAFONDS.arbres && ordonnes.length > 0) {
    const cible = Math.min(PLAFONDS.arbres, Math.max(arbres.length, Math.round(ordonnes.length * 0.45)));
    const tirerComp = mulberry32(0x20260301);
    for (let essai = 0; essai < 900 && arbres.length < cible; essai++) {
      const x = (tirerComp() - 0.5) * 33;
      const z = (tirerComp() - 0.5) * 33;
      if (!loinVolcan(x, z, 2.5)) continue;
      const s = echantillonner(etat, x, z);
      if (s.h < 0.38 || s.h > 1.55 || s.volc >= 0.25) continue;
      if (pente(etat, x, z) >= 0.5) continue;
      if (!loinDe(arbres, x, z, 1.15) || !loinDe(phares, x, z, 1.4)) continue;
      arbres.push({ x, z, h: s.h, echelle: 0.72 + tirerComp() * 0.55, rot: tirerComp() * Math.PI * 2 });
    }
  }

  // 5. Rochers côtiers (tirés après les règles de base §6.1, uniquement sur côtes rocheuses hors plages ou crêtes raides) :
  //    blocs, éboulis et dalles sur les côtes, aiguilles sur les crêtes ; mêmes positions qu'avant (même suite de tirages)
  const tirerRoches = mulberry32(0x20260302);
  for (let essai = 0; essai < 1200 && rochers.length < PLAFONDS.rochers; essai++) {
    const x = (tirerRoches() - 0.5) * 34;
    const z = (tirerRoches() - 0.5) * 34;
    const s = echantillonner(etat, x, z);
    if (s.h < 0.08) continue;
    const p = pente(etat, x, z);
    const pl = facteurPlage(x, z, p);
    const coteRocheuse = s.h >= 0.08 && s.h <= 0.42 && pl < 0.35 && p > 0.35;
    const creteRaide = s.h >= 1.85 && p > 0.52 && s.volc < 0.45; // le volcan a ses propres rochers (6.)
    if (!coteRocheuse && !creteRaide) continue;
    if (!loinDe(rochers, x, z, 1.15) || !loinDe(phares, x, z, 1.3)) continue;
    const echelle = 0.65 + tirerRoches() * 0.72;
    const rot = tirerRoches() * Math.PI * 2;
    const u = (rot / (Math.PI * 2) * 7.31) % 1; // modèle tiré de l'angle (aucun tirage de plus)
    const modele = creteRaide ? (u < 0.6 ? 3 : 0) : u < 0.45 ? 0 : u < 0.75 ? 1 : 2;
    rochers.push({ x, z, h: s.h, echelle, rot, modele, volc: s.volc, pente: p });
  }

  // 6. Rochers du volcan (enrichissement, tirés en dernier) : dès qu'il a éclaté, des bombes volcaniques
  //    et des orgues de basalte sur ses flancs, des blocs sur l'arête et dans le cratère (au-dessus de la lave)
  if (foyer && foyer.eruptions >= 1) {
    const tirerVolcan = mulberry32(0x20260303);
    const cible = Math.min(PLAFONDS.rochersVolcan, 8 + 2 * foyer.eruptions);
    const posesVolcan = [];
    for (let essai = 0; essai < 900 && posesVolcan.length < cible; essai++) {
      const a = tirerVolcan() * Math.PI * 2;
      const u = tirerVolcan();
      const v = tirerVolcan();
      const rot = tirerVolcan() * Math.PI * 2;
      // un quart dans le cratère et sur son arête (0,8 à 1,2), le reste sur les flancs (1,25 à 3,1)
      const dansCratere = u < 0.25;
      const r = dansCratere ? 0.82 + (u / 0.25) * 0.38 : 1.25 + ((u - 0.25) / 0.75) ** 0.8 * 1.85;
      const x = foyer.x + Math.cos(a) * r;
      const z = foyer.z + Math.sin(a) * r;
      const s = echantillonner(etat, x, z);
      if (s.h < 0.2) continue; // jamais dans la mer
      if (!loinDe(posesVolcan, x, z, dansCratere ? 0.42 : 0.62) || !loinDe(phares, x, z, 1.3) || !loinDe(arbres, x, z, 0.7)) continue;
      const modele = dansCratere ? (v < 0.55 ? 5 : 0) : v < 0.45 ? 5 : v < 0.75 ? 4 : 1;
      const echelle = (dansCratere ? 0.45 : 0.55) + v * 0.5;
      posesVolcan.push({ x, z, h: s.h, echelle, rot, modele, volc: Math.max(s.volc, 0.8), pente: pente(etat, x, z), volcan: true, cratere: dansCratere });
    }
    rochers.push(...posesVolcan);
  }

  return { balises, arbres, phares, voiliers, rochers };
}

/**
 * Trajet d'un voilier (O3, enrichissement sans tirage), autour de son point d'ancrage :
 * - `cercle` : la plus grande boucle (rayon 2,2 à 0,8) dont tous les points restent en eau libre ;
 * - sinon `navette` : un aller-retour (deux lignes et deux virages de rayon `w`) le long de l'étendue
 *   d'eau la plus longue autour du bateau (demi-longueur `a` de 2,4 à 0,7, 12 directions essayées) ;
 * - sinon `ancre` : le bateau reste à l'ancre et tangue sur place.
 * Tout le trajet reste à mi-distance au plus des autres voiliers (pas de collision), dans le monde
 * (|x|, |z| ≤ 17,5) et en eau libre (h < −0,3). Sens et départ viennent de la phase et du cap déjà tirés.
 */
export function trajetVoilier(etat, voiliers, i) {
  const v = voiliers[i];
  // chaque trajet reste dans un disque de rayon `rLim` autour de son ancrage : deux disques voisins ne se touchent pas
  let rLim = Infinity;
  for (let k = 0; k < voiliers.length; k++) {
    if (k !== i) rLim = Math.min(rLim, Math.hypot(v.x - voiliers[k].x, v.z - voiliers[k].z) / 2 - 0.4);
  }
  const rMax = Math.min(2.2, rLim);
  const sens = v.phase > Math.PI ? 1 : -1;
  const libre = (x, z) => Math.abs(x) <= 17.5 && Math.abs(z) <= 17.5 && echantillonner(etat, x, z).h < -0.3;

  for (let r = rMax; r >= 0.8; r -= 0.1) {
    let ok = true;
    for (let k = 0; k < 24 && ok; k++) {
      const t = (k / 24) * Math.PI * 2;
      ok = libre(v.x + Math.cos(t) * r, v.z + Math.sin(t) * r);
    }
    if (ok) return { forme: 'cercle', cx: v.x, cz: v.z, r: Math.round(r * 100) / 100, sens, depart: v.cap };
  }

  const w = 0.32;
  let meilleur = null;
  for (let d = 0; d < 12; d++) {
    const angle = (d / 12) * Math.PI + v.cap; // 12 directions (une ligne = deux sens)
    const ux = Math.cos(angle);
    const uz = Math.sin(angle);
    for (let a = Math.min(2.4, Math.sqrt(Math.max(0, rLim * rLim - w * w)) - w); a >= 0.7; a -= 0.1) {
      if (meilleur && a <= meilleur.a) break;
      let ok = true;
      for (let k = 0; k <= 16 && ok; k++) {
        const t = -a - w + ((2 * (a + w)) * k) / 16;
        for (const cote of [-w, 0, w]) {
          if (!libre(v.x + ux * t - uz * cote, v.z + uz * t + ux * cote)) { ok = false; break; }
        }
      }
      if (ok) {
        meilleur = { forme: 'navette', cx: v.x, cz: v.z, a: Math.round(a * 100) / 100, w, angle, sens, depart: v.cap };
        break;
      }
    }
  }
  return meilleur ?? { forme: 'ancre', cx: v.x, cz: v.z, sens, depart: v.cap };
}
