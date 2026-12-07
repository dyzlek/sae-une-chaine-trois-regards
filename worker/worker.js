// Le worker IA (dossier §2, §5) : repère les messages entrés dans un bloc de NOTRE chaîne, les envoie par
// lots à l'IA, vérifie la réponse et écrit `ai_results` et l'événement `values_ready`.
// Il ne parle jamais au nœud : il lit et écrit SQLite. Son plantage ne touche pas la chaîne.
//
// A2a · Lots : jusqu'à `tailleLot` messages par requête, dans l'ordre de la chaîne ; un lot part quand il est
//       plein OU quand le plus ancien attend depuis `attenteLot` s ; jamais plus d'une requête toutes les
//       `intervalleMin` s.
// A3  · Pannes (dossier §5, tableau) : UN SEUL nouvel essai par lot. Délai dépassé (180 s, D-047) → 5 s
//       d'attente, nouvel essai par le modèle de secours avec 90 s ; réponse hors format ou lot incomplet → nouvel
//       essai avec un rappel du format ; 429 → pause selon Retry-After, rien d'écrit ; refus du modèle →
//       `refused`, pas de nouvel essai ; quota du jour → plus d'appel jusqu'à demain (valeurs locales).
//       Compteur journalier en base (`node_state`), qui compte CHAQUE tentative et survit à un redémarrage.
// A4  · Retraitement : seulement quand aucun nouveau message n'attend. Un message sans succès dont la
//       dernière tentative date d'un jour précédent (le quota est revenu) est repris UNE fois, du plus
//       récent au plus ancien. Un lot refusé de plusieurs messages est repris coupé en deux. Un message
//       refusé seul n'est pas repris : il est masqué (charte §4.2).
// A5  · Export JSON toutes les `EXPORT_TOUTES_LES` lignes (callback `exporter`), et à l'arrêt (index.js).

import { ErreurIA, versErreurIA } from './erreur-ia.js';
import { EXPORT_TOUTES_LES } from './export.js';
import { VERSION_PROMPT } from './prompt.js';
import { lireReponse } from './reponse.js';

export { VERSION_PROMPT }; // charte §3, défini dans prompt.js
export const PERIODE_MS = 1000;
// D-047 : flint-v1.1 raisonne avant de répondre (122 s mesurés pour un lot de 3, raisonnement court).
// L'œuvre n'attend jamais l'IA (prévision puis observation), un délai long ne fige donc rien à l'écran.
export const DELAI_IA_MS = 180_000;
export const DELAI_SECOURS_MS = 90_000; // le modèle de secours (gemma) répond vite quand il n'est pas saturé
export const ATTENTE_NOUVEL_ESSAI_MS = 5000;
export const CLE_COMPTEUR = 'ia_requetes'; // node_state : { jour: 'AAAA-MM-JJ' (UTC), n }
const JOUR_MS = 86_400_000;

const jourUTC = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * @param {object} o
 * @param {import('better-sqlite3').Database} o.db base du nœud (DB_PATH), schéma en version 4 au moins
 * @param {(lot: { n: number, texte: string }[], options: { modele: string, delai: number, rappel: boolean,
 *   essai: 1 | 2 }) => Promise<{ texte: string, modele: string }>} o.appeler lance une ErreurIA en cas d'échec
 * @param {string} o.modeleDemande `model_requested` du premier essai
 * @param {string} [o.modeleSecours] celui du nouvel essai après un délai dépassé
 * @param {{ tailleLot: number, attenteLot: number, intervalleMin: number, maxParJour: number }} o.reglages
 * @param {{ maintenant(): number }} o.horloge heure enregistrée et jour du quota : horloge du nœud (N1)
 * @param {() => number} [o.chrono] temps qui passe, pour les délais des lots et la pause 429
 * @param {(ms: number) => Promise<void>} [o.attendre] attente avant le nouvel essai (5 s)
 * @param {{ ia?: number, secours?: number }} [o.delais] délais d'appel en ms (180 s et 90 s par défaut, D-047)
 * @param {() => void} [o.exporter] export JSON (A5), appelé toutes les `exportToutesLes` lignes (50)
 * @param {number} [o.exportToutesLes]
 * @param {{ info: Function, warn: Function }} [o.journal]
 */
export function creerWorker(o) {
  const { db, appeler, modeleDemande, reglages, horloge } = o;
  const modeleSecours = o.modeleSecours ?? modeleDemande;
  const chrono = o.chrono ?? (() => Date.now());
  const attendre = o.attendre ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const delais = { ia: DELAI_IA_MS, secours: DELAI_SECOURS_MS, ...o.delais };
  const journal = o.journal ?? console;

  const r = {
    nouveaux: db.prepare(`
      SELECT m.id, m.content, m.block_index, m.position FROM messages m
      WHERE m.block_index IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM ai_results a WHERE a.message_id = m.id)
      ORDER BY m.block_index, m.position
      LIMIT 1000`),
    // A4 : sans succès, jamais repris, dernière tentative avant aujourd'hui ; le plus récent d'abord.
    aReprendre: db.prepare(`
      SELECT m.id, m.content, m.block_index, m.position, d.status, d.lot, d.lot_taille
      FROM messages m
      JOIN ai_results d ON d.id = (SELECT MAX(id) FROM ai_results WHERE message_id = m.id)
      WHERE m.block_index IS NOT NULL
        AND d.processed_at < @debutDuJour
        AND NOT (d.status = 'refused' AND d.lot_taille = 1)
        AND NOT EXISTS (SELECT 1 FROM ai_results a WHERE a.message_id = m.id AND (a.status = 'ok' OR a.retraitement = 1))
      ORDER BY m.block_index DESC, m.position DESC
      LIMIT 200`),
    resultat: db.prepare(`
      INSERT OR IGNORE INTO ai_results
        (message_id, block_index, model_requested, model_used, "values", status, processed_at, prompt_version,
         raw_response, lot, lot_taille, essai, retraitement)
      VALUES (@message_id, (SELECT block_index FROM messages WHERE id = @message_id), @model_requested, @model_used,
        @values, @status, @processed_at, @prompt_version, @raw_response, @lot, @lot_taille, @essai, @retraitement)
      RETURNING block_index`),
    evenement: db.prepare('INSERT INTO events (type, data, created_at) VALUES (?, ?, ?)'),
    lireEtat: db.prepare('SELECT value FROM node_state WHERE key = ?'),
    ecrireEtat: db.prepare('INSERT INTO node_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'),
    nbLignes: db.prepare('SELECT COUNT(*) AS n FROM ai_results'),
  };

  const vus = new Map(); // id → moment où le worker l'a vu entrer dans un bloc (chrono)
  let dernierEnvoi = -Infinity;
  let pauseJusqua = -Infinity; // 429 (chrono)
  let enCours = false;
  let minuterie = null;
  let dernierExport = r.nbLignes.get().n;

  // ---------- Compteur journalier (dossier §5) ----------

  function compteur() {
    const jour = jourUTC(horloge.maintenant());
    const x = r.lireEtat.get(CLE_COMPTEUR);
    const c = x ? JSON.parse(x.value) : null;
    return c?.jour === jour ? c : { jour, n: 0 };
  }
  const ecrireCompteur = (c) => r.ecrireEtat.run(CLE_COMPTEUR, JSON.stringify(c));
  const quotaAtteint = () => compteur().n >= reglages.maxParJour;
  function compterUneTentative() {
    const c = compteur();
    ecrireCompteur({ ...c, n: c.n + 1 });
  }

  // ---------- Écriture ----------

  // Une transaction pour tout le lot (dossier §4 : une écriture = une transaction courte).
  const ecrireLot = db.transaction((lot, { statut, modeleDemandeIci, modele, brut, valeurs, essai, idLot, retraitement }) => {
    const heure = horloge.maintenant();
    let ok = 0;
    lot.forEach((m, i) => {
      const v = valeurs?.[i] ?? null;
      const ligne = r.resultat.get({
        message_id: m.id,
        model_requested: modeleDemandeIci,
        model_used: modele ?? null,
        values: v ? JSON.stringify(v) : null,
        status: v ? 'ok' : statut,
        processed_at: heure,
        prompt_version: VERSION_PROMPT,
        raw_response: brut ?? null,
        lot: idLot,
        lot_taille: lot.length,
        essai,
        retraitement: retraitement ? 1 : 0,
      });
      if (v && ligne) {
        ok++;
        const data = { id: m.id, block_index: ligne.block_index, values: v, values_source: 'ia', model_used: modele };
        r.evenement.run('values_ready', JSON.stringify(data), heure);
      }
    });
    return ok;
  });

  function peutEtreExporter() {
    if (!o.exporter) return;
    const n = r.nbLignes.get().n;
    if (n - dernierExport < (o.exportToutesLes ?? EXPORT_TOUTES_LES)) return;
    try {
      o.exporter();
      dernierExport = n;
    } catch (e) {
      journal.warn(`export de ai_results : ${e.message}`);
    }
  }

  // ---------- Un appel, avec son délai ----------

  async function tenter(lot, options) {
    let minuterieDelai;
    const delai = new Promise((_, rejeter) => {
      minuterieDelai = setTimeout(() => rejeter(new ErreurIA('TIMEOUT', `pas de réponse en ${options.delai / 1000} s`)), options.delai);
    });
    try {
      const reponse = await Promise.race([appeler(lot, options), delai]);
      const lu = lireReponse(reponse.texte, lot.length);
      return lu.ok ? { type: 'ok', reponse, valeurs: lu.valeurs } : { type: 'invalid_format', reponse, raison: lu.raison };
    } catch (e) {
      return { type: 'erreur', erreur: versErreurIA(e) };
    } finally {
      clearTimeout(minuterieDelai);
    }
  }

  /**
   * Un lot, avec au plus un nouvel essai (A3).
   * @returns {Promise<string>} `lot_traite`, `timeout`, `invalid_format`, `refused`, `429` ou `quota`
   */
  async function traiterLot(lot, retraitement) {
    const idLot = `${horloge.maintenant()}-${lot[0].id.slice(0, 8)}`;
    const textes = lot.map((m, i) => ({ n: i + 1, texte: m.content }));
    const dire = `${lot.length} message(s)${retraitement ? ' (retraitement)' : ''}`;
    let options = { modele: modeleDemande, delai: delais.ia, rappel: false, essai: 1 };

    for (;;) {
      if (quotaAtteint()) {
        journal.warn(`IA : quota du jour atteint (${reglages.maxParJour}) : valeurs locales jusqu'à demain`);
        return 'quota';
      }
      compterUneTentative();
      const t = await tenter(textes, options);
      const commun = { modeleDemandeIci: options.modele, essai: options.essai, idLot, retraitement };

      if (t.type === 'ok') {
        const ok = ecrireLot(lot, { ...commun, statut: 'invalid_format', modele: t.reponse.modele, brut: t.reponse.texte, valeurs: t.valeurs });
        journal.info(`IA (${t.reponse.modele}, essai ${options.essai}) : ${ok} valeurs sur ${dire}`);
        peutEtreExporter();
        return 'lot_traite';
      }

      let statut;
      if (t.type === 'invalid_format') {
        statut = 'invalid_format';
        ecrireLot(lot, { ...commun, statut, modele: t.reponse.modele, brut: t.reponse.texte });
        journal.warn(`IA : réponse hors format (${t.raison}), essai ${options.essai}, ${dire}`);
      } else {
        const e = t.erreur;
        if (e.code === 'HTTP_429') {
          const s = Number.isFinite(e.retryAfter) && e.retryAfter > 0 ? e.retryAfter : 60;
          pauseJusqua = chrono() + s * 1000;
          journal.warn(`IA : 429, pause de ${s} s puis reprise dans l'ordre des blocs`);
          return '429';
        }
        if (e.code === 'QUOTA') {
          ecrireCompteur({ ...compteur(), n: Math.max(compteur().n, reglages.maxParJour) });
          journal.warn(`IA : quota du fournisseur épuisé (${e.message}) : valeurs locales jusqu'à demain`);
          return 'quota';
        }
        statut = e.code === 'REFUSED' ? 'refused' : 'timeout';
        ecrireLot(lot, { ...commun, statut, brut: `${e.code} : ${e.message}` });
        journal.warn(`IA : ${e.code} (${e.message}), essai ${options.essai}, ${dire}`);
        if (statut === 'refused') {
          peutEtreExporter();
          return 'refused'; // pas de nouvel essai : A4 coupera le lot en deux, un message seul est masqué
        }
      }
      peutEtreExporter();
      if (options.essai === 2) return statut; // un seul nouvel essai : valeurs locales de repli

      if (statut === 'timeout') {
        await attendre(ATTENTE_NOUVEL_ESSAI_MS);
        options = { modele: modeleSecours, delai: delais.secours, rappel: false, essai: 2 };
      } else {
        options = { ...options, rappel: true, essai: 2 }; // même modèle, avec un rappel du format
      }
    }
  }

  // ---------- Choisir le prochain lot ----------

  /** A4 : un demi-lot refusé, ou un lot de messages en échec, du plus récent au plus ancien. */
  function lotDeRetraitement() {
    const debutDuJour = Math.floor(horloge.maintenant() / JOUR_MS) * JOUR_MS;
    const candidats = r.aReprendre.all({ debutDuJour });
    if (candidats.length === 0) return null;
    const premier = candidats[0];
    const lotRefuse = (c) => c.status === 'refused' && c.lot_taille > 1;
    const choisis = lotRefuse(premier)
      ? candidats.filter((c) => c.lot === premier.lot).slice(0, Math.ceil(premier.lot_taille / 2))
      : candidats.filter((c) => !lotRefuse(c)).slice(0, reglages.tailleLot);
    // Dans le lot, l'ordre de la chaîne (dossier §5 : l'ordre ne change pas).
    return choisis.sort((a, b) => a.block_index - b.block_index || a.position - b.position);
  }

  /**
   * Un passage : envoie au plus un lot.
   * @returns {Promise<string>} `rien`, `en_cours`, `pause_429`, `attente_lot`, `intervalle`, `quota`,
   *   ou le résultat du lot (`lot_traite`, `timeout`, `invalid_format`, `refused`, `429`)
   */
  async function tour() {
    if (enCours) return 'en_cours';
    const t = chrono();
    if (t < pauseJusqua) return 'pause_429';

    const nouveaux = r.nouveaux.all();
    const presents = new Set(nouveaux.map((m) => m.id));
    for (const id of vus.keys()) if (!presents.has(id)) vus.delete(id);
    for (const m of nouveaux) if (!vus.has(m.id)) vus.set(m.id, t);

    let lot;
    let retraitement = false;
    if (nouveaux.length > 0) {
      const plusAncien = Math.min(...nouveaux.map((m) => vus.get(m.id)));
      if (nouveaux.length < reglages.tailleLot && t - plusAncien < reglages.attenteLot * 1000) return 'attente_lot';
      lot = nouveaux.slice(0, reglages.tailleLot);
    } else {
      lot = lotDeRetraitement(); // seulement s'il reste des requêtes après les nouveaux messages
      if (!lot) return 'rien';
      retraitement = true;
    }
    if (t - dernierEnvoi < reglages.intervalleMin * 1000) return 'intervalle';
    if (quotaAtteint()) return 'quota';

    dernierEnvoi = t;
    enCours = true;
    try {
      return await traiterLot(lot, retraitement);
    } finally {
      enCours = false;
    }
  }

  return {
    tour,
    /** Le compteur du jour : `{ jour, n }`. */
    compteur,
    demarrer(periode = PERIODE_MS) {
      minuterie = setInterval(() => tour().catch((e) => journal.warn(`worker : ${e.stack ?? e.message}`)), periode);
    },
    arreter() {
      clearInterval(minuterie);
    },
  };
}
