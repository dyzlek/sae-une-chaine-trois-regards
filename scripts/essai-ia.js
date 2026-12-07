// Essai de l'appel OpenRouter réel (A2b), hors de la chaîne : utile avant la jonction et le jour de l'oral.
//
//   npm run essai-ia                         vérifie la clé (gratuit), puis UN lot : les trois exemples de la charte §3
//   npm run essai-ia -- --modele openrouter/free
//   npm run essai-ia -- --cle-seulement      vérifie la clé, sans aucune requête au modèle
//
// Lit OPENROUTER_API_KEY (et OPENROUTER_MODEL) dans .env. Chaque lot consomme UNE requête du quota du jour
// (50 en offre gratuite) et n'est PAS compté dans le compteur du worker (node_state) : à garder pour les
// vérifications. N'écrit rien dans la base.

import { lireReponse } from '../worker/reponse.js';
import { creerAppelOpenRouter, verifierCle } from '../worker/openrouter.js';
import { ErreurIA } from '../worker/erreur-ia.js';
import { DELAI_SECOURS_MS } from '../worker/worker.js';

const LOT = [
  { n: 1, texte: 'Il pleut sur Béziers ce matin.' },
  { n: 2, texte: "J'AI EU MON PERMIS !!! Je suis tellement heureux 🎉" },
  {
    n: 3,
    texte: "Fatigué. Les partiels arrivent et je n'arrive plus à me lever le matin.",
  },
];
// Valeurs attendues (charte §3), pour comparer à l'œil.
const ATTENDU = [
  {
    energie: 0.2,
    chaleur: 0.3,
    densite: 0.3,
    emotion: 'calme',
    masquer: false,
  },
  {
    energie: 0.95,
    chaleur: 0.92,
    densite: 0.75,
    emotion: 'joie',
    masquer: false,
  },
  {
    energie: 0.15,
    chaleur: 0.2,
    densite: 0.75,
    emotion: 'tristesse',
    masquer: false,
  },
];

const args = process.argv.slice(2);
const i = args.indexOf('--modele');
const modele = i >= 0 ? args[i + 1] : process.env.OPENROUTER_MODEL || 'baidu/ernie-5.5-flash-preview:free';
const cleApi = process.env.OPENROUTER_API_KEY || '';

// Pas de process.exit() après un fetch : sous Windows, Node peut planter en fermant la connexion encore
// ouverte (assertion UV_HANDLE_CLOSING). On rend un code de sortie et on laisse Node finir seul.
async function principal() {
  if (!cleApi) {
    console.error('OPENROUTER_API_KEY manque dans .env');
    return 2;
  }

  const v = await verifierCle({ cleApi });
  if (!v.ok) {
    console.error(`clé OpenRouter : ${v.raison}`);
    return 1;
  }
  console.log(`clé OpenRouter valide (${v.gratuit ? 'offre gratuite' : 'offre avec crédits'})`);
  if (args.includes('--cle-seulement')) return 0;

  console.log(`un lot de ${LOT.length} messages à ${modele} (une requête du quota du jour)…`);
  const debut = Date.now();
  try {
    const r = await creerAppelOpenRouter({ cleApi })(LOT, {
      modele,
      delai: DELAI_SECOURS_MS,
    });
    const duree = ((Date.now() - debut) / 1000).toFixed(1);
    console.log(`modèle qui a répondu : ${r.modele} (${duree} s)`);
    const lu = lireReponse(r.texte, LOT.length);
    if (!lu.ok) {
      console.log(`réponse HORS FORMAT (${lu.raison}) : le worker ferait un nouvel essai avec un rappel du format`);
      console.log(r.texte.slice(0, 500));
      return 1;
    }
    console.table(
      LOT.map((m, k) => ({
        message: m.texte.slice(0, 40),
        ...(lu.valeurs[k] ?? { erreur: 'résultat rejeté' }),
        attendu: ATTENDU[k].emotion,
      })),
    );
  } catch (e) {
    if (!(e instanceof ErreurIA)) throw e;
    console.error(`échec ${e.code} : ${e.message}${e.retryAfter ? ` (reprendre dans ${e.retryAfter} s)` : ''}`);
    return 1;
  }
  return 0;
}

process.exitCode = await principal();
