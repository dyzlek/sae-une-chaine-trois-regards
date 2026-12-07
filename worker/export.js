// A5 · Export JSON de `ai_results` (dossier §4, « Sauvegarde des ai_results ») : sans ces lignes, l'œuvre
// ne se reconstruirait pas à l'identique (rappeler l'IA donnerait d'autres valeurs). Le worker l'écrit toutes
// les 50 lignes et à son arrêt, dans `data/exports/` (hors de Git) ; chaque membre en garde une copie.
//
// Deux fichiers : `ai_results-<chaîne>.json`, toujours le dernier état (écrit à côté puis renommé : jamais à
// moitié écrit), et `ai_results-<chaîne>-<jour>.json`, une copie par jour (UTC) pour revenir en arrière.

import { copyFileSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const EXPORT_TOUTES_LES = 50;

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{ dossier: string, chaine: string, heure: number }} o `heure` : horloge du nœud (N1)
 * @returns {{ chemin: string, copieDuJour: string, lignes: number }}
 */
export function exporterResultats(db, { dossier, chaine, heure }) {
  const lignes = db
    .prepare('SELECT * FROM ai_results ORDER BY id')
    .all()
    .map((l) => ({ ...l, values: l.values === null ? null : JSON.parse(l.values) }));
  const contenu = {
    chaine,
    exporte_le: new Date(heure).toISOString(),
    lignes: lignes.length,
    ai_results: lignes,
  };
  mkdirSync(dossier, { recursive: true });
  const chemin = join(dossier, `ai_results-${chaine}.json`);
  const provisoire = `${chemin}.tmp`;
  writeFileSync(provisoire, `${JSON.stringify(contenu, null, 2)}\n`, 'utf8');
  renameSync(provisoire, chemin);
  const copieDuJour = join(dossier, `ai_results-${chaine}-${contenu.exporte_le.slice(0, 10)}.json`);
  copyFileSync(chemin, copieDuJour);
  return { chemin, copieDuJour, lignes: lignes.length };
}
