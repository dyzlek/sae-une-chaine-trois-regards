// O3 · Navigation des bateaux (sans Three.js : testé dans Node) :
// - `trajetVoilier` choisit pour chaque bateau une boucle douce (ellipse orientée, légèrement ondulée, ou
//   piste à deux lignes droites pour les chenaux) en eau libre autour de son ancrage, avec un rayon de virage d'au moins RAYON_VIRAGE_MIN : pas de
//   demi-tour sur place. Sans place pour une boucle, le bateau reste à l'ancre et évite au vent.
// - `positionSurTrajet` donne position, cap, vitesse et force du virage à l'instant t : le bateau ralentit
//   dans les virages (vitesse selon la courbure, lissée), accélère en ligne droite.
// - `hauteurMer` reprend la houle du shader de la mer (scene.js) : les bateaux et leur sillage la suivent.
// Tout est déterministe (aucun tirage) : même chaîne, mêmes trajets, mêmes positions à un instant donné.

import { echantillonner } from './decors.js';
import { CAP_FACE_AU_VENT } from './vent.js';

/** Distance d'un point au segment [A ; B] (même calcul que village.js, sans l'importer : pas de cycle). */
function distanceSegment(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * vx + (pz - az) * vz) / l2)) : 0;
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

/** Vitesse de croisière en ligne droite, en unités logiques par seconde (~0,85 u/s dans le monde). */
export const VITESSE_BATEAU = 0.25;
/** Plus petit rayon de virage admis (unités logiques ; ~2 longueurs de bateau dans le monde). */
export const RAYON_VIRAGE_MIN = 0.6;

const N = 192; // points de la table d'un trajet
const dejaTrouves = new Map(); // trajets déjà calculés (clé : bateau + eau autour de lui)

/** Houle du shader de la mer (scene.js), en coordonnées du monde ; `amplitude` = uniforme uAmplitude. */
export function hauteurMer(x, z, t, amplitude) {
  const houle = Math.sin(0.22 * x + 0.15 * z + t)
    + 0.55 * Math.cos(0.13 * x - 0.24 * z + 0.7 * t)
    + 0.25 * Math.sin(0.45 * x + 0.36 * z + 1.75 * t);
  const loin = 1 - lisse(120, 420, Math.hypot(x, z));
  return amplitude * 1.1 * (houle / 1.8) * loin;
}

function lisse(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Point de la boucle au paramètre θ (0 à 2π) :
 * - ellipse de demi-axes a, b tournée de φ, bord légèrement ondulé ;
 * - piste (`piste` = demi-longueur des lignes droites) : deux droites reliées par deux demi-cercles de
 *   rayon b, pour longer un chenal étroit sans virage serré.
 */
function pointBoucle(f, th) {
  if (f.piste) {
    const L = f.piste;
    const r = f.b;
    const P = 4 * L + 2 * Math.PI * r;
    let s = (((th / (Math.PI * 2)) * P) % P + P) % P;
    let u;
    let v;
    if (s < 2 * L) {
      u = -L + s;
      v = -r;
    } else if ((s -= 2 * L) < Math.PI * r) {
      const a = -Math.PI / 2 + s / r;
      u = L + Math.cos(a) * r;
      v = Math.sin(a) * r;
    } else if ((s -= Math.PI * r) < 2 * L) {
      u = L - s;
      v = r;
    } else {
      const a = Math.PI / 2 + (s - 2 * L) / r;
      u = -L + Math.cos(a) * r;
      v = Math.sin(a) * r;
    }
    return [f.cx + u * Math.cos(f.phi) - v * Math.sin(f.phi), f.cz + u * Math.sin(f.phi) + v * Math.cos(f.phi)];
  }
  const k = 1 + f.ondule * Math.sin(3 * th + f.phaseOndule);
  const u = Math.cos(th) * f.a * k;
  const v = Math.sin(th) * f.b * k;
  return [f.cx + u * Math.cos(f.phi) - v * Math.sin(f.phi), f.cz + u * Math.sin(f.phi) + v * Math.cos(f.phi)];
}

/**
 * Trajet d'un voilier, autour de son point d'ancrage :
 * - `boucle` : la plus longue boucle douce (centre à l'ancrage ou décalé de 0,5 ou 1, 12 orientations ;
 *   ellipses de la plus ronde à la plus allongée, ou pistes à virages de rayon 0,6 à 0,85) dont chaque point et ses deux bords (± 0,25) sont en eau libre
 *   (h < −0,3), dans le monde, et à moins de `rLim` de l'ancrage (mi-distance au voisin le plus proche,
 *   moins 0,4 : deux trajets ne se croisent jamais) ;
 * - sinon `ancre` : le bateau reste à l'ancre.
 * Sens et départ viennent de la phase et du cap déjà tirés dans decors.js.
 * `obstacles` : segments à contourner ({a, b, r}, digues et pontons des ports : obstaclesPort de village.js).
 */
export function trajetVoilier(etat, voiliers, i, obstacles = []) {
  const v = voiliers[i];
  let rLim = 2.6;
  for (let k = 0; k < voiliers.length; k++) {
    if (k !== i) rLim = Math.min(rLim, Math.hypot(v.x - voiliers[k].x, v.z - voiliers[k].z) / 2 - 0.4);
  }
  const sens = v.phase > Math.PI ? 1 : -1;
  // grille d'eau autour de l'ancrage (pas 0,06), calculée une fois : des milliers de candidats la lisent
  const PAS = 0.06;
  const R = Math.max(0, rLim) + 0.05;
  const n = Math.ceil((2 * R) / PAS) + 1;
  const eau = new Uint8Array(n * n);
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const x = v.x - R + ix * PAS;
      const z = v.z - R + iz * PAS;
      eau[iz * n + ix] = Math.abs(x) <= 17.5 && Math.abs(z) <= 17.5 && echantillonner(etat, x, z).h < -0.3
        && !obstacles.some((o) => distanceSegment(x, z, o.a[0], o.a[1], o.b[0], o.b[1]) < o.r) ? 1 : 0;
    }
  }
  // même bateau, même eau autour de lui → même trajet : la recherche n'est refaite que si l'eau a changé
  let empreinte = 2166136261;
  for (let i = 0; i < eau.length; i++) empreinte = Math.imul(empreinte ^ (eau[i] + i * 3), 16777619);
  const cle = `${v.x},${v.z},${v.cap},${v.phase},${rLim},${empreinte >>> 0}`;
  if (dejaTrouves.has(cle)) return dejaTrouves.get(cle);
  const libre = (x, z) => {
    if (Math.hypot(x - v.x, z - v.z) > rLim) return false;
    const ix = Math.round((x - v.x + R) / PAS);
    const iz = Math.round((z - v.z + R) / PAS);
    return ix >= 0 && iz >= 0 && ix < n && iz < n && eau[iz * n + ix] === 1;
  };
  const ondule = 0.06;
  const phaseOndule = v.cap * 2;

  let meilleur = null;
  const centres = [[0, 0]];
  for (const r of [0.5, 1]) for (let d = 0; d < 8; d++) centres.push([Math.cos((d * Math.PI) / 4) * r, Math.sin((d * Math.PI) / 4) * r]);
  for (const [ox, oz] of centres) {
    for (let o = 0; o < 12; o++) {
      const phi = v.cap + (o * Math.PI) / 12;
      for (const rapport of [1, 0.78, 0.6, 0.46]) {
        for (let a = Math.min(2.4, rLim); a >= 0.75; a -= 0.1) {
          const b = a * rapport;
          // rayon de courbure minimal d'une ellipse : b²/a (bout du grand axe), un peu moins avec l'ondulation
          if ((b * b) / a < RAYON_VIRAGE_MIN * 1.15) continue;
          const perimetre = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
          if (meilleur && perimetre <= meilleur.perimetre) break;
          const f = { cx: v.x + ox, cz: v.z + oz, a, b, phi, ondule, phaseOndule };
          const fExt = { ...f, a: a + 0.25, b: b + 0.25 };
          const fInt = { ...f, a: Math.max(0.1, a - 0.25), b: Math.max(0.1, b - 0.25) };
          let ok = true;
          for (let k = 0; k < 48 && ok; k++) {
            const th = (((k * 29) % 48) / 48) * Math.PI * 2; // ordre mélangé : un point à terre est trouvé plus vite
            const [x2, z2] = pointBoucle(fExt, th);
            if (!libre(x2, z2)) { ok = false; break; }
            const [x, z] = pointBoucle(f, th);
            const [x3, z3] = pointBoucle(fInt, th);
            ok = libre(x, z) && libre(x3, z3);
          }
          if (ok) {
            meilleur = { perimetre, f };
            break;
          }
        }
      }
      // pistes : pour les chenaux trop étroits pour une ellipse aux virages assez larges
      for (const r of [0.85, 0.72, RAYON_VIRAGE_MIN]) {
        for (let L = Math.min(2.2, rLim - r); L >= 0.3; L -= 0.1) {
          const perimetre = 4 * L + 2 * Math.PI * r;
          if (meilleur && perimetre <= meilleur.perimetre) break;
          const f = { cx: v.x + ox, cz: v.z + oz, a: L + r, b: r, piste: L, phi, ondule: 0, phaseOndule: 0 };
          const fExt = { ...f, b: r + 0.22 };
          const fInt = { ...f, b: r - 0.22 };
          let ok = true;
          for (let k = 0; k < 64 && ok; k++) {
            const th = (((k * 37) % 64) / 64) * Math.PI * 2;
            const [x2, z2] = pointBoucle(fExt, th);
            if (!libre(x2, z2)) { ok = false; break; }
            const [x, z] = pointBoucle(f, th);
            const [x3, z3] = pointBoucle(fInt, th);
            ok = libre(x, z) && libre(x3, z3);
          }
          if (ok) {
            meilleur = { perimetre, f };
            break;
          }
        }
      }
    }
  }
  const r2 = (x) => Math.round(x * 1000) / 1000;
  const f = meilleur?.f;
  // à l'ancre : jamais sous un pont ni contre une digue ; on mouille au point d'eau libre le plus proche
  let ancre = [v.x, v.z];
  if (!f && obstacles.some((o) => distanceSegment(v.x, v.z, o.a[0], o.a[1], o.b[0], o.b[1]) < o.r + 0.15)) {
    let dMin = Infinity;
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        const x = v.x - R + ix * PAS;
        const z = v.z - R + iz * PAS;
        const d = Math.hypot(x - v.x, z - v.z);
        if (eau[iz * n + ix] !== 1 || d >= dMin) continue;
        if (obstacles.some((o) => distanceSegment(x, z, o.a[0], o.a[1], o.b[0], o.b[1]) < o.r + 0.15)) continue;
        dMin = d;
        ancre = [r2(x), r2(z)];
      }
    }
  }
  const trajet = !f ? { forme: 'ancre', cx: ancre[0], cz: ancre[1], sens, depart: v.cap } : { forme: 'boucle', cx: r2(f.cx), cz: r2(f.cz), a: r2(f.a), b: r2(f.b), piste: f.piste ? r2(f.piste) : 0, phi: f.phi, ondule: f.ondule, phaseOndule: f.phaseOndule, sens, depart: v.cap };
  if (dejaTrouves.size > 200) dejaTrouves.clear();
  dejaTrouves.set(cle, trajet);
  return trajet;
}

// ==================== table d'un trajet : vitesse selon la courbure ====================

const tables = new WeakMap();

/**
 * Table d'une boucle : N points dans le sens de la marche, avec abscisse curviligne, vitesse (plus lente
 * dans les virages serrés, lissée sur ±6 points pour accélérer et freiner en douceur) et temps cumulé.
 */
function table(trajet) {
  let t = tables.get(trajet);
  if (t) return t;
  const pts = [];
  for (let k = 0; k < N; k++) pts.push(pointBoucle(trajet, (trajet.sens * k * Math.PI * 2) / N));
  const courbure = new Float64Array(N); // signée : > 0 virage à gauche (sens trigonométrique vu du dessus)
  for (let k = 0; k < N; k++) {
    const [x0, z0] = pts[(k - 1 + N) % N];
    const [x1, z1] = pts[k];
    const [x2, z2] = pts[(k + 1) % N];
    const ax = x1 - x0;
    const az = z1 - z0;
    const bx = x2 - x1;
    const bz = z2 - z1;
    const cx = x2 - x0;
    const cz = z2 - z0;
    const aire2 = ax * bz - az * bx;
    courbure[k] = (2 * aire2) / (Math.hypot(ax, az) * Math.hypot(bx, bz) * Math.hypot(cx, cz));
  }
  const brute = Array.from(courbure, (c) => VITESSE_BATEAU * (0.45 + 0.55 * Math.min(1, 1 / (Math.abs(c) * 1.6 + 1e-9))));
  const vitesse = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    let s = 0;
    for (let j = -6; j <= 6; j++) s += brute[(k + j + N) % N];
    vitesse[k] = s / 13;
  }
  const temps = new Float64Array(N + 1);
  for (let k = 0; k < N; k++) {
    const [x1, z1] = pts[k];
    const [x2, z2] = pts[(k + 1) % N];
    temps[k + 1] = temps[k] + Math.hypot(x2 - x1, z2 - z1) / ((vitesse[k] + vitesse[(k + 1) % N]) / 2);
  }
  t = { pts, courbure, vitesse, temps, periode: temps[N] };
  tables.set(trajet, t);
  return t;
}

/**
 * Position du bateau sur son trajet au temps t (coordonnées logiques) :
 * { x, z, dx, dz (cap, unitaire), vitesse (u/s), virage (−1 à 1 : force latérale, > 0 vers la gauche) }.
 * À l'ancre : le bateau évite lentement au vent autour de son ancre (cap qui oscille, petite dérive).
 */
export function positionSurTrajet(trajet, t) {
  if (!trajet || trajet.forme !== 'boucle') {
    // tous les bateaux au mouillage pointent vers le vent commun (vent.js), chacun avec son petit balancement
    const d0 = trajet?.depart ?? 0;
    const cap = CAP_FACE_AU_VENT + 0.25 * Math.sin(t * 0.09 + d0) + 0.1 * Math.sin(t * 0.23 + d0 * 2);
    const dx = Math.sin(cap);
    const dz = Math.cos(cap);
    // l'étrave face au vent, l'ancre devant : le bateau recule un peu quand il évite
    return { x: (trajet?.cx ?? 0) - dx * 0.05, z: (trajet?.cz ?? 0) - dz * 0.05, dx, dz, vitesse: 0, virage: 0 };
  }
  const tb = table(trajet);
  const P = tb.periode;
  let tt = ((((trajet.depart / (Math.PI * 2)) * P + t) % P) + P) % P;
  // recherche dichotomique dans le temps cumulé
  let lo = 0;
  let hi = N;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (tb.temps[m] <= tt) lo = m;
    else hi = m;
  }
  const u = (tt - tb.temps[lo]) / (tb.temps[lo + 1] - tb.temps[lo]);
  const [x1, z1] = tb.pts[lo];
  const [x2, z2] = tb.pts[(lo + 1) % N];
  // cap interpolé entre les tangentes des deux points voisins : il tourne en continu, sans à-coup
  const tangente = (k) => {
    const [ax, az] = tb.pts[(k - 1 + N) % N];
    const [bx, bz] = tb.pts[(k + 1) % N];
    const l = Math.hypot(bx - ax, bz - az);
    return [(bx - ax) / l, (bz - az) / l];
  };
  const [t1x, t1z] = tangente(lo);
  const [t2x, t2z] = tangente((lo + 1) % N);
  let dx = t1x + (t2x - t1x) * u;
  let dz = t1z + (t2z - t1z) * u;
  const l = Math.hypot(dx, dz);
  dx /= l;
  dz /= l;
  const vitesse = tb.vitesse[lo] + (tb.vitesse[(lo + 1) % N] - tb.vitesse[lo]) * u;
  const c = tb.courbure[lo] + (tb.courbure[(lo + 1) % N] - tb.courbure[lo]) * u;
  const virage = Math.max(-1, Math.min(1, (vitesse * vitesse * c) / (VITESSE_BATEAU * VITESSE_BATEAU / RAYON_VIRAGE_MIN)));
  return { x: x1 + (x2 - x1) * u, z: z1 + (z2 - z1) * u, dx, dz, vitesse, virage };
}
