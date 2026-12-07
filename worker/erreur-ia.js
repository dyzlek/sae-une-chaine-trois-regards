// Les échecs d'un appel à l'IA, rangés par le worker (A3, dossier §5). L'IA simulée les imite ; l'appel
// réel (A2b) traduira les réponses d'OpenRouter dans ces mêmes codes. Le worker ne connaît que ceux-ci.
//   TIMEOUT  : pas de réponse dans le délai (180 s, puis 90 s pour le nouvel essai) → status timeout
//   RESEAU   : IA injoignable                                                    → status timeout
//   HTTP_429 : trop de requêtes ; `retryAfter` en secondes                       → pause, rien d'écrit
//   QUOTA    : quota du jour épuisé chez le fournisseur                          → valeurs locales jusqu'à demain
//   REFUSED  : le modèle refuse de répondre                                      → status refused, pas de nouvel essai

export const CODES_IA = Object.freeze(['TIMEOUT', 'RESEAU', 'HTTP_429', 'QUOTA', 'REFUSED']);

export class ErreurIA extends Error {
  /**
   * @param {'TIMEOUT' | 'RESEAU' | 'HTTP_429' | 'QUOTA' | 'REFUSED'} code
   * @param {string} [message]
   * @param {{ retryAfter?: number }} [extra]
   */
  constructor(code, message = code, { retryAfter } = {}) {
    super(message);
    this.name = 'ErreurIA';
    this.code = code;
    if (retryAfter !== undefined) this.retryAfter = retryAfter;
  }
}

/** Toute autre exception (bogue, coupure) compte comme une IA injoignable. */
export const versErreurIA = (e) => (e instanceof ErreurIA ? e : new ErreurIA('RESEAU', String(e?.message ?? e)));
