// Outil de test (D-068) : liste les chevauchements « pas logiques » de la scène O3 à N messages, en
// coordonnées logiques, sans navigateur : arbres dans les phares, champs sur les chemins, bêtes qui se
// rentrent dedans, habitants qui traversent les maisons ou la fontaine, etc.
import { etatInitial } from '../app/public/oeuvre/terrain.js';
import { sculpter } from '../app/public/oeuvre/sculpture.js';
import { calculerDecors } from '../app/public/oeuvre/decors.js';
import { calculerVillage, distanceSegment } from '../app/public/oeuvre/village.js';
import { calculerCampagne, distanceChamp, RAYONS, rayonMaison, filtrerDecors, traverseMaison } from '../app/public/oeuvre/campagne.js';

export function monde(messages) {
  const etat = etatInitial();
  sculpter(etat, messages);
  const decors = calculerDecors(etat, messages);
  const village = calculerVillage(etat, messages, decors);
  const campagne = calculerCampagne(etat, village, messages, decors);
  return { etat, decors, village, campagne, libres: filtrerDecors(decors, village, campagne) };
}

/** Liste des chevauchements : [{ quoi, x, z }] */
export function chevauchements({ village, campagne, libres }) {
  const res = [];
  const note = (quoi, x, z) => res.push({ quoi, x: +x.toFixed(2), z: +z.toFixed(2) });
  const maisons = village.maisons.map((m) => ({ x: m.x, z: m.z, r: rayonMaison(m) }));
  const bati = [
    ...maisons,
    ...(village.chapelle ? [{ x: village.chapelle.x, z: village.chapelle.z, r: RAYONS.chapelle }] : []),
    ...(village.mairie ? [{ x: village.mairie.x, z: village.mairie.z, r: RAYONS.mairie }] : []),
    ...(village.moulin ? [{ x: village.moulin.x, z: village.moulin.z, r: RAYONS.moulin }] : []),
  ];
  const phares = libres.phares.map((p) => ({ x: p.x, z: p.z, r: RAYONS.phare }));
  const surChemin = (x, z, r) => village.chemins.some((s) => distanceSegment(x, z, ...s.a, ...s.b) < s.largeur * 0.5 + r);
  const surPont = (x, z, r) => village.ponts.some((p) => distanceSegment(x, z, ...p.a, ...p.b) < 0.2 + r);
  const dans = (liste, x, z, r) => liste.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r);
  const place = village.places.map((p) => ({ x: p.x, z: p.z, r: p.r }));
  const mobilier = [
    ...(campagne.marche.fontaine ? [{ ...campagne.marche.fontaine, r: RAYONS.fontaine }] : []),
    ...(campagne.marche.puits ? [{ ...campagne.marche.puits, r: RAYONS.puits }] : []),
    ...campagne.marche.etals.map((e) => ({ x: e.x, z: e.z, r: RAYONS.etal })),
  ];
  const champs = campagne.champs;
  const dansChamp = (x, z, r) => champs.some((c) => distanceChamp(c, x, z) < r);
  // arbres et rochers
  for (const a of libres.arbres) {
    const r = RAYONS.tronc;
    if (dans(phares, a.x, a.z, RAYONS.houppier * a.echelle)) note('arbre dans un phare', a.x, a.z);
    if (dans(bati, a.x, a.z, RAYONS.houppier * a.echelle * 0.6)) note('arbre dans une maison', a.x, a.z);
    if (dansChamp(a.x, a.z, r)) note('arbre dans un champ', a.x, a.z);
    if (surChemin(a.x, a.z, r) || surPont(a.x, a.z, r)) note('arbre sur un chemin', a.x, a.z);
    if (dans(mobilier, a.x, a.z, r)) note('arbre sur la place', a.x, a.z);
  }
  for (const k of libres.rochers) {
    if (dans(phares, k.x, k.z, 0.05)) note('rocher dans un phare', k.x, k.z);
    if (dans(mobilier, k.x, k.z, 0.05) || surChemin(k.x, k.z, 0)) note('rocher sur un chemin ou la place', k.x, k.z);
    if (dans(bati, k.x, k.z, 0.05)) note('rocher dans une maison', k.x, k.z);
    if (dansChamp(k.x, k.z, 0.05)) note('rocher dans un champ', k.x, k.z);
  }
  // balises (D-075) : jamais plantées dans un phare, une maison, un édifice, un arbre, un rocher ou un pont
  for (const b of libres.balises ?? []) {
    if (dans(phares, b.x, b.z, 0.12)) note('balise dans un phare', b.x, b.z);
    if (village.maisons.some((m) => traverseMaison(m, [b.x, b.z], [b.x, b.z], 0.08)) || dans(bati.slice(maisons.length), b.x, b.z, 0.08)) note('balise dans un bâtiment', b.x, b.z);
    if (surPont(b.x, b.z, 0.05)) note('balise sur un pont', b.x, b.z);
    if (libres.arbres.some((a) => Math.hypot(a.x - b.x, a.z - b.z) < 0.16)) note('balise dans un arbre', b.x, b.z);
  }
  // champs
  for (const c of champs) {
    if (village.chemins.some((s) => [0, 0.25, 0.5, 0.75, 1].some((t) => distanceChamp(c, s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t) < s.largeur * 0.5 + 0.02))) note('chemin à travers un champ', c.x, c.z);
    if (phares.some((p) => distanceChamp(c, p.x, p.z) < p.r + 0.05)) note('phare dans un champ', c.x, c.z);
    if (libres.balises.some((b) => distanceChamp(c, b.x, b.z) < 0.03)) note('balise dans un champ', c.x, c.z);
  }
  // mobilier de la place
  for (const o of mobilier) if (dans(bati, o.x, o.z, o.r)) note('mobilier dans une maison', o.x, o.z);
  for (const f of campagne.marche.badauds) if (dans([...bati, ...mobilier], f.x, f.z, RAYONS.habitant)) note('client dans un étal ou une maison', f.x, f.z);
  // bêtes : chacune dans son enclos de pâture, sans en sortir ni marcher sur une autre
  const betes = campagne.animaux;
  for (let i = 0; i < betes.length; i++) {
    const b = betes[i];
    const r = b.errance + RAYONS[b.espece];
    for (let j = i + 1; j < betes.length; j++) {
      const o = betes[j];
      if (Math.hypot(o.x - b.x, o.z - b.z) < r + o.errance + RAYONS[o.espece]) note('deux bêtes qui se marchent dessus', b.x, b.z);
    }
    if (b.champ >= 0) {
      const c = champs[b.champ];
      const [a, bb] = [Math.abs((b.x - c.x) * c.ux + (b.z - c.z) * c.uz), Math.abs(-(b.x - c.x) * c.uz + (b.z - c.z) * c.ux)];
      if (a + r > c.long / 2 - 0.02 || bb + r > c.large / 2 - 0.02) note('bête qui passe la clôture', b.x, b.z);
    } else {
      if (dans(libres.arbres.map((t) => ({ x: t.x, z: t.z, r: RAYONS.tronc })), b.x, b.z, r)) note('mouton dans un arbre', b.x, b.z);
      if (dans(bati, b.x, b.z, r) || surChemin(b.x, b.z, r) || dansChamp(b.x, b.z, r)) note('mouton sur un chemin, un champ ou une maison', b.x, b.z);
      if (libres.rochers.some((k) => Math.hypot(k.x - b.x, k.z - b.z) < 0.12 * (k.echelle ?? 1) + r)) note('mouton dans un rocher', b.x, b.z);
    }
  }
  for (const g of campagne.bergers) {
    if (dans(libres.arbres.map((t) => ({ x: t.x, z: t.z, r: RAYONS.tronc })), g.x, g.z, RAYONS.habitant)) note('berger dans un arbre', g.x, g.z);
    if (betes.some((b) => Math.hypot(b.x - g.x, b.z - g.z) < b.errance + RAYONS[b.espece] + RAYONS.habitant)) note('berger sur un mouton', g.x, g.z);
  }
  // habitants : jamais à travers une maison (son rectangle au sol), la fontaine, un étal, le puits, un tronc
  const autres = [...bati.slice(maisons.length), ...mobilier, ...libres.arbres.map((t) => ({ x: t.x, z: t.z, r: RAYONS.tronc }))];
  for (const p of campagne.passants) {
    for (let i = 1; i < p.points.length; i++) {
      const a = p.points[i - 1];
      const b = p.points[i];
      if (village.maisons.some((m) => traverseMaison(m, a, b, RAYONS.habitant * 0.5))
        || autres.some((o) => distanceSegment(o.x, o.z, ...a, ...b) < o.r + RAYONS.habitant * 0.5)) {
        note('habitant qui traverse une maison ou un étal', ...a);
        break;
      }
    }
  }
  // rues (D-070) : jamais à travers une maison, un champ ou un obstacle ; les habitants ne marchent que dessus
  for (const r of campagne.rues ?? []) {
    for (let i = 1; i < r.length; i++) {
      const [a, b] = [r[i - 1], r[i]];
      if (village.maisons.some((m) => traverseMaison(m, a, b, 0.01))) { note('rue à travers une maison', ...a); break; }
      if (champs.some((c) => [0, 0.5, 1].some((t) => distanceChamp(c, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) < 0.01))) { note('rue à travers un champ', ...a); break; }
      if (autres.some((o) => distanceSegment(o.x, o.z, ...a, ...b) < o.r)) { note('rue à travers un obstacle', ...a); break; }
    }
  }
  const surRue = (x, z) => (campagne.rues ?? []).some((r) => r.some((p, i) => i > 0 && distanceSegment(x, z, ...r[i - 1], ...p) < 0.05));
  for (const p of campagne.passants) {
    if (!p.points.every(([x, z]) => surRue(x, z))) note('habitant hors des rues', ...p.points[0]);
  }
  // vie des villes : marchands, groupes de bavards, rondes d'enfants, linge et charrettes
  const vie = campagne.vie ?? {};
  for (const ma of vie.marchands ?? []) {
    if (village.maisons.some((m) => traverseMaison(m, [ma.x, ma.z], [ma.x, ma.z], RAYONS.habitant * 0.5))
      || dans(bati.slice(maisons.length), ma.x, ma.z, RAYONS.habitant)) {
      note('marchand dans une maison ou un édifice', ma.x, ma.z);
    }
  }
  for (const g of vie.groupes ?? []) {
    if (village.maisons.some((m) => traverseMaison(m, [g.x, g.z], [g.x, g.z], 0.03)) || surRue(g.x, g.z)) {
      note('groupe de voisins sur une rue ou une maison', g.x, g.z);
    }
  }
  for (const rd of vie.rondes ?? []) {
    if (village.maisons.some((m) => traverseMaison(m, [rd.x, rd.z], [rd.x, rd.z], rd.r)) || dansChamp(rd.x, rd.z, rd.r)) {
      note('ronde d’enfants dans une maison ou un champ', rd.x, rd.z);
    }
  }
  for (const lg of vie.linges ?? []) {
    if (village.maisons.some((m) => traverseMaison(m, [lg.x, lg.z], [lg.x, lg.z], 0.02)) || surRue(lg.x, lg.z)) {
      note('linge dans une maison ou sur une rue', lg.x, lg.z);
    }
  }
  for (const ch of vie.charrettes ?? []) {
    if (!ch.points.every(([x, z]) => surRue(x, z))) note('charrette hors des rues', ...ch.points[0]);
    for (let i = 1; i < ch.points.length; i++) {
      if (village.maisons.some((m) => traverseMaison(m, ch.points[i - 1], ch.points[i], RAYONS.habitant * 0.5))) {
        note('charrette à travers une maison', ...ch.points[i - 1]);
        break;
      }
    }
  }
  // jardins
  for (const j of campagne.jardins) if (dansChamp(j.x, j.z, 0.02) || surChemin(j.x, j.z, 0)) note('fleurs de jardin dans un champ ou sur un chemin', j.x, j.z);
  return res;
}
