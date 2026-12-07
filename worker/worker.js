// A2a · Le worker IA (dossier §2, §5) : repère les messages entrés dans un bloc de NOTRE chaîne, les
// envoie par lots à l'IA, vérifie la réponse et écrit `ai_results` et l'événement `values_ready`.
// Il ne parle jamais au nœud : il lit et écrit SQLite. Son plantage ne touche pas la chaîne.
//
// Règles des lots (dossier §5) : jusqu'à `tailleLot` messages par requête, dans l'ordre de la chaîne
// (index de bloc, puis position) ; un lot part quand il est plein OU quand le plus ancien attend depuis
// `attenteLot` s ; jamais plus d'une requête toutes les `intervalleMin` s.
// Pas encore ici : nouvel essai et pannes (A3), retraitement des échecs (A4), compteur journalier et
// appel réel (A2b), export (A5). Un message qui a déjà une ligne `ai_results` n'est donc pas repris.

import { lireReponse } from './reponse.js';

export const VERSION_PROMPT = 'p2'; // charte §3
export const PERIODE_MS = 1000;

/**
 * @param {object} o
 * @param {import('better-sqlite3').Database} o.db base du nœud (DB_PATH), schéma en version 2 au moins
 * @param {(lot: { n: number, texte: string }[]) => Promise<{ texte: string, modele: string }>} o.appeler
 * @param {string} o.modeleDemande enregistré dans `model_requested`
 * @param {{ tailleLot: number, attenteLot: number, intervalleMin: number }} o.reglages en secondes
 * @param {{ maintenant(): number }} o.horloge heure enregistrée (`processed_at`, `events`) : horloge du nœud (N1)
 * @param {() => number} [o.chrono] temps qui passe, pour les délais des lots (réel même si l'horloge est figée)
 * @param {{ info: Function, warn: Function }} [o.journal]
 */
export function creerWorker({ db, appeler, modeleDemande, reglages, horloge, chrono = () => Date.now(), journal = console }) {
  const r = {
    aTraiter: db.prepare(`
      SELECT m.id, m.content, m.block_index, m.position FROM messages m
      WHERE m.block_index IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM ai_results a WHERE a.message_id = m.id)
      ORDER BY m.block_index, m.position
      LIMIT 1000`),
    resultat: db.prepare(`
      INSERT OR IGNORE INTO ai_results
        (message_id, block_index, model_requested, model_used, "values", status, processed_at, prompt_version, raw_response)
      VALUES (@message_id, (SELECT block_index FROM messages WHERE id = @message_id), @model_requested, @model_used,
        @values, @status, @processed_at, @prompt_version, @raw_response)
      RETURNING block_index`),
    evenement: db.prepare('INSERT INTO events (type, data, created_at) VALUES (?, ?, ?)'),
  };

  const vus = new Map(); // id → moment où le worker l'a vu entrer dans un bloc (chrono)
  let dernierEnvoi = -Infinity;
  let enCours = false;
  let minuterie = null;

  // Une transaction pour tout le lot (dossier §4 : une écriture = une transaction courte).
  const ecrireLot = db.transaction((lot, { modele, brut, valeurs, statut }) => {
    const heure = horloge.maintenant();
    let ok = 0;
    lot.forEach((m, i) => {
      const v = valeurs?.[i] ?? null;
      const ligne = r.resultat.get({
        message_id: m.id,
        model_requested: modeleDemande,
        model_used: modele ?? null,
        values: v ? JSON.stringify(v) : null,
        status: v ? 'ok' : statut,
        processed_at: heure,
        prompt_version: VERSION_PROMPT,
        raw_response: brut ?? null,
      });
      if (v && ligne) {
        ok++;
        const data = { id: m.id, block_index: ligne.block_index, values: v, values_source: 'ia', model_used: modele };
        r.evenement.run('values_ready', JSON.stringify(data), heure);
      }
    });
    return ok;
  });

  /**
   * Un passage : envoie au plus un lot.
   * @returns {Promise<string>} ce qui s'est passé : `rien`, `en_cours`, `attente_lot`, `intervalle`,
   *   `lot_traite`, `invalid_format` ou `echec`
   */
  async function tour() {
    if (enCours) return 'en_cours';
    const attente = r.aTraiter.all();
    const t = chrono();
    const presents = new Set(attente.map((m) => m.id));
    for (const id of vus.keys()) if (!presents.has(id)) vus.delete(id);
    for (const m of attente) if (!vus.has(m.id)) vus.set(m.id, t);
    if (attente.length === 0) return 'rien';

    const plusAncien = Math.min(...attente.map((m) => vus.get(m.id)));
    if (attente.length < reglages.tailleLot && t - plusAncien < reglages.attenteLot * 1000) return 'attente_lot';
    if (t - dernierEnvoi < reglages.intervalleMin * 1000) return 'intervalle';

    const lot = attente.slice(0, reglages.tailleLot);
    dernierEnvoi = t;
    enCours = true;
    try {
      let reponse;
      try {
        reponse = await appeler(lot.map((m, i) => ({ n: i + 1, texte: m.content })));
      } catch (e) {
        // A3 distinguera délai, 429, refus et fera le nouvel essai ; ici, un échec simple.
        ecrireLot(lot, { statut: 'timeout', brut: String(e?.message ?? e) });
        journal.warn(`IA : lot de ${lot.length} en échec (${e?.message ?? e}) : valeurs locales`);
        return 'echec';
      }
      const lu = lireReponse(reponse.texte, lot.length);
      if (!lu.ok) {
        ecrireLot(lot, { statut: 'invalid_format', modele: reponse.modele, brut: reponse.texte });
        journal.warn(`IA : réponse hors format (${lu.raison}) pour ${lot.length} messages : valeurs locales`);
        return 'invalid_format';
      }
      const ok = ecrireLot(lot, { statut: 'invalid_format', modele: reponse.modele, brut: reponse.texte, valeurs: lu.valeurs });
      journal.info(`IA (${reponse.modele}) : ${ok} valeurs sur ${lot.length} messages (blocs ${lot[0].block_index} à ${lot.at(-1).block_index})`);
      return 'lot_traite';
    } finally {
      enCours = false;
    }
  }

  return {
    tour,
    demarrer(periode = PERIODE_MS) {
      minuterie = setInterval(() => tour().catch((e) => journal.warn(`worker : ${e.stack ?? e.message}`)), periode);
    },
    arreter() {
      clearInterval(minuterie);
    },
  };
}
