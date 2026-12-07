// A2b · L'appel réel à OpenRouter (dossier §5, charte §3 et §4.3). Même contrat que l'IA simulée :
// un lot `[{ n, texte }]` → `{ texte, modele }`, où `modele` est celui qui a RÉELLEMENT répondu
// (`model_used`, spec §9 ; utile surtout avec `openrouter/free`, qui choisit un modèle à chaque appel).
// Tout échec devient une ErreurIA, que le worker range (A3) :
//
//   pas de réponse dans le délai, 408          → TIMEOUT  (nouvel essai par le modèle de secours)
//   réseau coupé, 400, 401, 404, 5xx, corps illisible → RESEAU (même chose : c'est notre essai qui a échoué)
//   429 « par jour » (free-models-per-day), 402 → QUOTA    (valeurs locales jusqu'à demain)
//   autre 429                                  → HTTP_429 (pause selon Retry-After, rien d'écrit)
//   403 (modération), finish_reason content_filter, `refusal` → REFUSED (pas de nouvel essai)
//
// Requête : prompt p2, température 0,2, data_collection deny, raisonnement court (D-047).
//
// Une réponse 200 dont le texte n'est pas au format n'est PAS une erreur ici : le worker la lit
// (reponse.js) et la range en `invalid_format`, avec la réponse brute.
//
// La clé d'API ne sort jamais de ce module : ni dans les erreurs, ni dans les journaux.

import { ErreurIA } from './erreur-ia.js';
import { messagesDuLot, TEMPERATURE } from './prompt.js';

export const URL_OPENROUTER = 'https://openrouter.ai/api/v1';
export const RAISONNEMENT = Object.freeze({ effort: 'low', exclude: true });

/**
 * Le corps de la requête (charte §3 : modèle, température 0,2 ; charte §4.3 : `data_collection: deny`,
 * la requête ne va qu'à des fournisseurs qui ne gardent pas les données).
 * @param {{ n: number, texte: string }[]} lot
 * @param {{ modele: string, rappel?: boolean }} options
 */
export function corpsDeRequete(lot, { modele, rappel = false }) {
  return {
    model: modele,
    messages: messagesDuLot(lot, { rappel }),
    temperature: TEMPERATURE,
    provider: { data_collection: 'deny' },
    // D-047 : flint-v1.1 raisonne avant de répondre ; un effort court divise le temps d'attente, et
    // `exclude` ne renvoie pas ce raisonnement (seule la réponse JSON nous sert). Ignoré par les modèles
    // qui ne raisonnent pas.
    reasoning: RAISONNEMENT,
  };
}

/** Secondes à attendre après un 429 : `Retry-After` (secondes), sinon `X-RateLimit-Reset` (heure en ms). */
export function secondesAvantReprise(entetes, maintenant) {
  const apres = Number(entetes.get('retry-after'));
  if (Number.isFinite(apres) && apres > 0) return Math.ceil(apres);
  const reset = Number(entetes.get('x-ratelimit-reset'));
  if (Number.isFinite(reset) && reset > maintenant) return Math.ceil((reset - maintenant) / 1000);
  return undefined; // le worker attend alors 60 s
}

const QUOTA_DU_JOUR = /per[- ]day|free-models-per-day/i;

/**
 * Une réponse HTTP en erreur (ou un objet `error` dans une réponse 200) → ErreurIA.
 * @param {number} statut
 * @param {any} json corps lu, ou null
 * @param {Headers} entetes
 * @param {number} maintenant
 */
export function erreurDeReponse(statut, json, entetes, maintenant) {
  const detail = typeof json?.error?.message === 'string' ? json.error.message.slice(0, 200) : '';
  const dire = `OpenRouter ${statut}${detail ? ` : ${detail}` : ''}`;
  if (statut === 429) {
    if (QUOTA_DU_JOUR.test(detail)) return new ErreurIA('QUOTA', dire);
    return new ErreurIA('HTTP_429', dire, {
      retryAfter: secondesAvantReprise(entetes, maintenant),
    });
  }
  if (statut === 402) return new ErreurIA('QUOTA', dire);
  if (statut === 403) return new ErreurIA('REFUSED', dire);
  if (statut === 408) return new ErreurIA('TIMEOUT', dire);
  if (statut === 401) return new ErreurIA('RESEAU', `${dire} (clé OPENROUTER_API_KEY refusée)`);
  return new ErreurIA('RESEAU', dire);
}

const estDelaiDepasse = (e) => e?.name === 'TimeoutError' || e?.name === 'AbortError';

/**
 * @param {object} o
 * @param {string} o.cleApi OPENROUTER_API_KEY
 * @param {typeof fetch} [o.fetcher] remplaçable dans les tests
 * @param {string} [o.url]
 * @param {() => number} [o.maintenant] pour `X-RateLimit-Reset`
 * @returns {(lot: { n: number, texte: string }[], options: { modele: string, delai?: number, rappel?: boolean })
 *   => Promise<{ texte: string, modele: string }>}
 */
export function creerAppelOpenRouter({ cleApi, fetcher = fetch, url = URL_OPENROUTER, maintenant = Date.now }) {
  if (!cleApi) throw new Error('OPENROUTER_API_KEY manque (IA_MODE=reelle)');

  return async function appeler(lot, options) {
    let r;
    let brut;
    try {
      r = await fetcher(`${url}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cleApi}`,
          'Content-Type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify(corpsDeRequete(lot, options)),
        // Le worker a aussi son propre délai ; celui-ci coupe vraiment la requête.
        signal: options.delai ? AbortSignal.timeout(options.delai) : undefined,
      });
      brut = await r.text();
    } catch (e) {
      if (estDelaiDepasse(e)) throw new ErreurIA('TIMEOUT', `OpenRouter : pas de réponse en ${options.delai / 1000} s`);
      throw new ErreurIA('RESEAU', `OpenRouter injoignable : ${e?.cause?.code ?? e?.message ?? e}`);
    }

    let json = null;
    try {
      json = JSON.parse(brut);
    } catch {
      // traité plus bas
    }
    if (!r.ok) throw erreurDeReponse(r.status, json, r.headers, maintenant());
    if (json === null) throw new ErreurIA('RESEAU', `OpenRouter ${r.status} : corps illisible`);
    // OpenRouter peut répondre 200 avec un objet `error` (fournisseur tombé en cours de route).
    if (json.error) throw erreurDeReponse(Number(json.error.code) || 502, json, r.headers, maintenant());

    const choix = json.choices?.[0];
    if (!choix) throw new ErreurIA('RESEAU', 'OpenRouter : réponse sans « choices »');
    if (choix.error)
      throw erreurDeReponse(Number(choix.error.code) || 502, { error: choix.error }, r.headers, maintenant());
    const message = choix.message ?? {};
    if (choix.finish_reason === 'content_filter' || (typeof message.refusal === 'string' && message.refusal)) {
      throw new ErreurIA(
        'REFUSED',
        `le modèle refuse de répondre${message.refusal ? ` : ${String(message.refusal).slice(0, 200)}` : ''}`,
      );
    }
    const modele = typeof json.model === 'string' && json.model ? json.model : options.modele;
    return {
      texte: typeof message.content === 'string' ? message.content : '',
      modele,
    };
  };
}

/**
 * Vérifie la clé SANS consommer de requête (`GET /key`) : utile au démarrage et le jour J.
 * Ne renvoie jamais le libellé de la clé (il en contient une partie).
 * @returns {Promise<{ ok: true, gratuit: boolean, limite: number | null, utilise: number | null } | { ok: false, raison: string }>}
 */
export async function verifierCle({ cleApi, fetcher = fetch, url = URL_OPENROUTER, delai = 10_000 }) {
  try {
    const r = await fetcher(`${url}/key`, {
      headers: { Authorization: `Bearer ${cleApi}` },
      signal: AbortSignal.timeout(delai),
    });
    if (!r.ok)
      return {
        ok: false,
        raison: r.status === 401 ? 'clé refusée (401)' : `HTTP ${r.status}`,
      };
    const d = (await r.json())?.data ?? {};
    return {
      ok: true,
      gratuit: d.is_free_tier === true,
      limite: d.limit ?? null,
      utilise: d.usage ?? null,
    };
  } catch (e) {
    return {
      ok: false,
      raison: estDelaiDepasse(e) ? 'pas de réponse' : `injoignable (${e?.cause?.code ?? e?.message})`,
    };
  }
}
