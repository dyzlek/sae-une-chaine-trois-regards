// Vérification d'une réponse de l'IA (charte §2, « Règles de validation ») : faite par notre worker,
// jamais confiée à l'IA. Sert à l'IA simulée (A2a) comme à l'appel réel (A2b) : le même chemin de code.

export const EMOTIONS = Object.freeze(['joie', 'calme', 'tristesse', 'colere']);
const NOMBRES = ['energie', 'chaleur', 'densite'];
const CLES = ['n', ...NOMBRES, 'emotion', 'masquer'];

/**
 * Le premier objet JSON du texte, sans les balises de code (` ```json `) ni le texte autour, que les
 * modèles gratuits ajoutent souvent. Compte les accolades hors des chaînes.
 * @returns {string | null}
 */
export function extraireObjet(texte) {
  if (typeof texte !== 'string') return null;
  const sans = texte.replace(/```(?:json)?/gi, '');
  const debut = sans.indexOf('{');
  if (debut < 0) return null;
  let profondeur = 0;
  let dansChaine = false;
  for (let i = debut; i < sans.length; i++) {
    const c = sans[i];
    if (dansChaine) {
      if (c === '\\') i++;
      else if (c === '"') dansChaine = false;
    } else if (c === '"') dansChaine = true;
    else if (c === '{') profondeur++;
    else if (c === '}' && --profondeur === 0) return sans.slice(debut, i + 1);
  }
  return null;
}

const arrondi2 = (x) => Math.round(x * 100) / 100;

/**
 * Les valeurs d'un résultat, ou `null` si une clé manque, est en trop ou hors plage
 * (le message reçoit alors des valeurs locales, sans nouvel appel).
 */
export function lireResultat(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const cles = Object.keys(r);
  if (cles.length !== CLES.length || !CLES.every((k) => cles.includes(k))) return null;
  for (const k of NOMBRES) {
    if (typeof r[k] !== 'number' || !Number.isFinite(r[k]) || r[k] < 0 || r[k] > 1) return null;
  }
  if (!EMOTIONS.includes(r.emotion) || typeof r.masquer !== 'boolean') return null;
  return {
    energie: arrondi2(r.energie),
    chaleur: arrondi2(r.chaleur),
    densite: arrondi2(r.densite),
    emotion: r.emotion,
    masquer: r.masquer,
  };
}

/**
 * @param {string} texte la réponse brute de l'IA
 * @param {number} taille nombre de messages du lot (numérotés 1 à taille)
 * @returns {{ ok: false, raison: string } | { ok: true, valeurs: (object | null)[] }}
 *   `ok: false` : réponse illisible ou lot incomplet → `status = invalid_format` pour tout le lot.
 *   `valeurs[i]` : celles du message n = i + 1, ou `null` si ce seul résultat est faux.
 */
export function lireReponse(texte, taille) {
  const brut = extraireObjet(texte);
  if (!brut) return { ok: false, raison: 'aucun objet JSON' };
  let objet;
  try {
    objet = JSON.parse(brut);
  } catch {
    return { ok: false, raison: 'JSON illisible' };
  }
  if (!Array.isArray(objet.resultats)) return { ok: false, raison: 'pas de tableau "resultats"' };
  const parN = new Map();
  for (const r of objet.resultats) {
    if (r && Number.isInteger(r.n) && r.n >= 1 && r.n <= taille && !parN.has(r.n)) parN.set(r.n, r);
  }
  if (parN.size !== taille) return { ok: false, raison: `lot incomplet : ${parN.size} résultats sur ${taille}` };
  return { ok: true, valeurs: Array.from({ length: taille }, (_, i) => lireResultat(parN.get(i + 1))) };
}
