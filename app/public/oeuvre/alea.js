// O1 · Tirages déterministes de l'œuvre (bible §6.1).
// Aucun Math.random() dans le code de l'œuvre : chaque nombre « au hasard » vient de Mulberry32,
// initialisé par l'id du message. Module sans dépendance : il tourne dans le navigateur et dans Node (tests, T6).

/** PRNG Mulberry32 : renvoie une fonction qui donne un nombre dans [0 ; 1[ à chaque appel. */
export function mulberry32(graine) {
  let a = graine >>> 0;
  return function tirer() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Graine d'un message : seed = parseInt(id.slice(0, 8), 16) (bible §6.1). */
export function graineMessage(id) {
  const g = parseInt(String(id).slice(0, 8), 16);
  if (!Number.isFinite(g)) throw new Error(`id de message sans préfixe hexadécimal : ${id}`);
  return g >>> 0;
}

/** smoothstep(a ; b ; x) de la bible §6.1 : 0 pour x ≤ a, 1 pour x ≥ b, t² × (3 − 2t) entre les deux. */
export function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}
