// A1 · Valeurs locales (charte §2, « Le calcul exact » ; dossier §5) : les valeurs d'un message sans IA,
// calculées à la volée par le serveur de l'application dès l'entrée dans un bloc (prévision filaire),
// jusqu'à l'observation de l'IA. Fonction pure du texte et de l'`id` : même message, mêmes valeurs, à
// chaque reconstruction de l'œuvre, sans écriture en base ni bibliothèque. Avec une IA lente (D-047),
// beaucoup de messages n'auront QUE ces valeurs.
//
// Trois points que la charte laisse ouverts, réglés ici (D-048) :
//   - « part des lettres en majuscules » : lettres majuscules (\p{Lu}) / lettres (\p{L}) du texte d'origine ;
//   - un mot répété compte une fois, mais un mot nié et le même mot non nié comptent chacun une fois ;
//   - la `joie` douce de la règle anti-monotonie garde `chaleur` ≥ 0,55 APRÈS la variation légère.

import { donneePersonnelle, trouverDansListe } from './filtre.js';

export const VERSION_LEXIQUE = 'l2';

// Le lexique l2 (charte §2) : 95 mots et emojis, déjà normalisés (sans accents, sans U+FE0F).
const FAMILLES = [
  ['joie', 0.3, 0.2, 'heureux heureuse content contente joie fier fiere 🎉 😊'],
  ['joie', 0.25, 0.15, 'super genial cool top bravo bien merci ❤'],
  ['joie', 0.3, 0.1, 'soleil rire rires sourire amour tendresse beau belle ☀'],
  ['calme', 0.1, -0.2, 'calme paix repos silence dormir tranquille serein sereine'],
  ['calme', 0.05, -0.15, 'doux douce lent poser pose respirer reve leger'],
  ['tristesse', -0.3, -0.1, 'triste seul seule vide decu decue nul nulle 😢'],
  ['tristesse', -0.25, -0.05, 'peur angoisse angoissee pleure pleurer larmes cafard nostalgie'],
  [
    'tristesse',
    -0.15,
    -0.2,
    'fatigue fatiguee lourd epuise epuisee partiels examen dur dure pluie pleut pleuvoir gris 🌧',
  ],
  ['colere', -0.25, 0.35, 'colere rage enerve enervee marre saoule agace furieux haine menti 😡'],
  ['colere', -0.15, 0.3, 'stress stresse stressee pression tension cri crier feu brule ⚡ 🔥'],
];

/** mot → { emotion, chaleur, energie } */
export const LEXIQUE = Object.freeze(
  Object.fromEntries(
    FAMILLES.flatMap(([emotion, chaleur, energie, liste]) =>
      liste.split(' ').map((mot) => [mot, Object.freeze({ emotion, chaleur, energie })]),
    ),
  ),
);

// Négation simple : un mot `joie` ou `calme` à un ou deux mots après l'un de ceux-ci compte comme `tristesse`.
const NEGATIONS = new Set(['pas', 'jamais', 'rien', 'not', 'no', 'never']);
const NIE = Object.freeze({ emotion: 'tristesse', chaleur: -0.15, energie: 0 });

// À égalité de nombre de mots, l'ordre de la charte.
const ORDRE = ['colere', 'tristesse', 'joie', 'calme'];

/** Normalisation de la charte §2 : NFD sans accents, minuscules, sans sélecteur de variation emoji. */
export const normaliserTexte = (texte) => texte.normalize('NFD').replace(/[\u0300-\u036F]/g, '').toLowerCase().replace(/\uFE0F/g, '');

/** Mots entiers (lettres, chiffres, apostrophe), plus chaque emoji pris seul. */
export const motsDuTexte = (texte) => normaliserTexte(texte).match(/[\p{L}\p{N}']+|\p{Extended_Pictographic}/gu) ?? [];

const borner = (x) => Math.min(1, Math.max(0, x));
const arrondi2 = (x) => Math.round(x * 100) / 100;
const octet = (id, i) => parseInt(id.slice(2 * i, 2 * i + 2), 16); // i = 0 pour l'octet 1
const variation = (o) => (o / 255 - 0.5) * 0.1;

/**
 * Les mots du lexique trouvés, chacun une fois (avec la négation simple).
 * @returns {{ mot: string, nie: boolean, effet: { emotion: string, chaleur: number, energie: number } }[]}
 */
export function motsTrouves(texte) {
  const mots = motsDuTexte(texte);
  const vus = new Map();
  mots.forEach((mot, i) => {
    const effet = LEXIQUE[mot];
    if (!effet) return;
    const nie =
      (effet.emotion === 'joie' || effet.emotion === 'calme') &&
      mots.slice(Math.max(0, i - 2), i).some((m) => NEGATIONS.has(m));
    const cle = `${nie ? '¬' : ''}${mot}`;
    if (!vus.has(cle)) vus.set(cle, { mot, nie, effet: nie ? NIE : effet });
  });
  return [...vus.values()];
}

/**
 * Les valeurs locales d'un message (charte §2), dans le même format que celles de l'IA.
 * @param {string} texte `content` du message
 * @param {string} id `id` du message (64 caractères hexadécimaux)
 * @param {{ interdits?: string[][] }} [o] liste de mots de la charte §4 (config/mots-interdits.txt)
 * @returns {{ energie: number, chaleur: number, densite: number, emotion: 'joie'|'calme'|'tristesse'|'colere', masquer: boolean }}
 */
export function valeursLocales(texte, id, { interdits = [] } = {}) {
  if (typeof texte !== 'string' || !/^[0-9a-f]{64}$/.test(id ?? ''))
    throw new TypeError('texte et id (64 hex) attendus');
  const trouves = motsTrouves(texte);

  const lettres = texte.match(/\p{L}/gu)?.length ?? 0;
  const majuscules = texte.match(/\p{Lu}/gu)?.length ?? 0;
  const exclamations = Math.min(3, (texte.match(/!/g) ?? []).length);
  const questions = Math.min(2, (texte.match(/\?/g) ?? []).length);
  const somme = (cle) => trouves.reduce((s, t) => s + t.effet[cle], 0);

  let energie =
    0.25 + 0.1 * exclamations + 0.05 * questions + 0.3 * (lettres ? majuscules / lettres : 0) + somme('energie');
  let chaleur = 0.5 + somme('chaleur');
  let densite = 0.15 + 0.75 * ([...texte].length / 280);

  let emotion;
  let joieDouce = false;
  if (trouves.length === 0) {
    // Règle anti-monotonie : l'octet 4 de l'id choisit entre `calme` (pair) et une `joie` douce (impair).
    joieDouce = octet(id, 3) % 2 === 1;
    emotion = joieDouce ? 'joie' : 'calme';
  } else {
    const compte = Object.fromEntries(ORDRE.map((e) => [e, 0]));
    for (const t of trouves) compte[t.effet.emotion]++;
    emotion = ORDRE.reduce((meilleure, e) => (compte[e] > compte[meilleure] ? e : meilleure), ORDRE[0]);
  }

  // Bornes, variation légère tirée des octets 1, 2 et 3 de l'id, bornes à nouveau, arrondi.
  energie = arrondi2(borner(borner(energie) + variation(octet(id, 0))));
  chaleur = borner(borner(chaleur) + variation(octet(id, 1)));
  if (joieDouce) chaleur = Math.max(chaleur, 0.55);
  chaleur = arrondi2(chaleur);
  densite = arrondi2(borner(borner(densite) + variation(octet(id, 2))));

  const masquer = donneePersonnelle(texte) !== null || trouverDansListe(texte, interdits) !== null;
  return { energie, chaleur, densite, emotion, masquer };
}
