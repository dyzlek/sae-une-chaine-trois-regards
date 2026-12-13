// O3 · Placement déterministe des éléments 3D instanciés (bible §3.2, §6.1, §6.2, §6.3, §6.4).
// Module sans rendu ni Three.js : tourne dans le navigateur et dans Node (tests/decors.test.js).
//
// Plafonds stricts (bible §6.4) :
// - Balises de nœuds : 60 max (les 60 messages les plus récents, double encodage forme + couleur WCAG AAA)
// - Arbres low-poly  : 440 max (messages `joie` + massifs forestiers organiques sur collines et côtes, hors volcan)
// - Phares côtiers   : 8 max (messages `calme`, sur rivages et caps dégagés, couleur du nœud), à 6 u l'un de l'autre :
//   un phare par cap, pas une forêt de phares (D-066)
// - Voiliers         : 12 max (messages `joie` si tirage ③ < 0,33, sur l'eau des bras de mer, fanion du nœud)
// - Rochers côtiers  : 44 max (enrichissement visuel sur côtes rocheuses hors plages, tirés après les règles de base)

import { mulberry32, graineMessage, smoothstep, clamp } from './alea.js';
import { TAILLE, COTE, fbm } from './terrain.js';
import { pointImpact, ordreDeChaine } from './sculpture.js';

export const PLAFONDS = {
  balises: 60,
  arbres: 440, // D-073 : vrais massifs forestiers denses sur toutes les îles (4 essences × 3 LOD instanciés)
  phares: 8, // D-066 : 20 au départ, trop nombreux (2 phares côte à côte sur certains caps)
  voiliers: 12,
  rochers: 44, // côtes et crêtes (jamais sur le volcan)
};

/** Modèles de rochers (rochers.js) : 0 bloc, 1 éboulis, 2 dalle, 3 aiguille. */
export const MODELES_ROCHERS = ['bloc', 'eboulis', 'dalle', 'aiguille'];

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

    // 2. Arbres low-poly (`joie`, 1 à 3 germes de bosquets sur herbe douce, hors volcan)
    if (v.emotion === 'joie' && arbres.length < PLAFONDS.arbres) {
      let poses = 0;
      for (let k = 0; k < essaisArbres.length && poses < nbArbresVoulu && arbres.length < PLAFONDS.arbres; k++) {
        const e = essaisArbres[k];
        const x = cx + Math.cos(e.a) * e.d;
        const z = cz + Math.sin(e.a) * e.d;
        if (Math.hypot(x, z) > 16.4 || !loinVolcan(x, z, 2.5)) continue;
        const s = echantillonner(etat, x, z);
        if (s.h < 0.32 || s.h > 1.85 || s.volc >= 0.25) continue;
        const p = pente(etat, x, z);
        if (p >= 0.6) continue;
        if (s.h < 0.5 && facteurPlage(x, z, p) > 0.35) continue;
        if (!loinDe(arbres, x, z, 0.62)) continue;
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
        if (!loinDe(phares, x, z, 6.0)) continue;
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

  // Massifs forestiers organiques (D-073) : étend les germes `joie` en vrais bosquets denses puis peuple
  // les grandes taches boisées (bruit fBM) sur toutes les îles, en gardant des clairières ensoleillées.
  if (arbres.length < PLAFONDS.arbres && ordonnes.length > 0) {
    const cible = Math.min(PLAFONDS.arbres, Math.max(arbres.length, Math.round(ordonnes.length * 1.55)));
    const tirerComp = mulberry32(0x20260301);
    const ajouterSiBoisable = (x, z, distArbres, echelle, rot) => {
      if (Math.hypot(x, z) > 16.4 || !loinVolcan(x, z, 2.5)) return false;
      const s = echantillonner(etat, x, z);
      if (s.h < 0.30 || s.h > 1.88 || s.volc >= 0.25) return false;
      const p = pente(etat, x, z);
      if (p >= 0.62) return false;
      if (s.h < 0.52 && facteurPlage(x, z, p) > 0.35) return false;
      if (!loinDe(arbres, x, z, distArbres) || !loinDe(phares, x, z, 1.38)) return false;
      arbres.push({ x, z, h: s.h, echelle, rot });
      return true;
    };
    // Passe 1 : densifie en vrais massifs serrés autour des arbres issus des messages `joie`
    const cibleBosquets = Math.min(cible, Math.round(cible * 0.64));
    for (let essai = 0; essai < 3400 && arbres.length < cibleBosquets && arbres.length > 0; essai++) {
      const parent = arbres[Math.floor(tirerComp() * arbres.length)];
      const a = tirerComp() * Math.PI * 2;
      const d = 0.36 + tirerComp() * 1.45;
      const ech = 0.64 + tirerComp() * 0.74;
      const rot = tirerComp() * Math.PI * 2;
      ajouterSiBoisable(parent.x + Math.cos(a) * d, parent.z + Math.sin(a) * d, 0.35, ech, rot);
    }
    // Passe 2 : grandes forêts sur toutes les îles dans les zones boisées fBM (clairières préservées)
    for (let essai = 0; essai < 5500 && arbres.length < cible; essai++) {
      const x = (tirerComp() - 0.5) * 33;
      const z = (tirerComp() - 0.5) * 33;
      const uClair = tirerComp();
      const ech = 0.66 + tirerComp() * 0.74;
      const rot = tirerComp() * Math.PI * 2;
      const bois = fbm(0.24 * x - 3.7, 0.24 * z + 6.1);
      if (bois < -0.04 && uClair > 0.16) continue;
      ajouterSiBoisable(x, z, bois >= -0.04 ? 0.36 : 1.15, ech, rot);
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
    const creteRaide = s.h >= 1.85 && p > 0.52;
    if (!coteRocheuse && !creteRaide) continue;
    if (s.volc >= 0.45 || !loinVolcan(x, z, 3.4)) continue; // aucun rocher sur le volcan ni dans son cratère
    if (!loinDe(rochers, x, z, 1.15) || !loinDe(phares, x, z, 1.3)) continue;
    const echelle = 0.65 + tirerRoches() * 0.72;
    const rot = tirerRoches() * Math.PI * 2;
    const u = (rot / (Math.PI * 2) * 7.31) % 1; // modèle tiré de l'angle (aucun tirage de plus)
    const modele = creteRaide ? (u < 0.6 ? 3 : 0) : u < 0.45 ? 0 : u < 0.75 ? 1 : 2;
    rochers.push({ x, z, h: s.h, echelle, rot, modele, volc: s.volc, pente: p });
  }

  return { balises, arbres, phares, voiliers, rochers };
}
