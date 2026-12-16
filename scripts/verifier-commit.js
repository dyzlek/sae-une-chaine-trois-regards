// Vérifie un message de commit selon la convention du dépôt (D-081).
// Appelé par le hook .githooks/commit-msg avec le chemin du fichier du message.
// Utilisable aussi à la main : node scripts/verifier-commit.js <fichier>

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const TYPES = ['feat', 'fix', 'docs', 'test', 'refactor', 'perf', 'chore', 'style'];
export const LONGUEUR_TITRE_MAX = 72;

const MOTIF_TITRE = new RegExp(`^(${TYPES.join('|')})(\\([a-z0-9/,-]+\\))?!?: \\S`);
const EXEMPTES = /^(Merge |Revert |fixup! |squash! |amend! )/;
const CISEAUX = '# ------------------------ >8 ------------------------';

// Lignes réellement gardées par Git : sans commentaires, sans le diff de --verbose.
export function lignesUtiles(texte) {
  const lignes = [];
  for (const ligne of texte.replace(/\r\n/g, '\n').split('\n')) {
    if (ligne === CISEAUX) break;
    if (ligne.startsWith('#')) continue;
    lignes.push(ligne.replace(/\s+$/, ''));
  }
  while (lignes.length && lignes[0] === '') lignes.shift();
  while (lignes.length && lignes.at(-1) === '') lignes.pop();
  return lignes;
}

// Renvoie { erreurs, avertissements } : les erreurs bloquent le commit.
export function verifierMessage(texte) {
  const erreurs = [];
  const avertissements = [];
  const lignes = lignesUtiles(texte);
  const titre = lignes[0] ?? '';

  if (!titre) return { erreurs: ['message vide'], avertissements };
  if (EXEMPTES.test(titre)) return { erreurs, avertissements };

  if (!MOTIF_TITRE.test(titre)) {
    erreurs.push(`titre attendu « type(tâche): résumé », type parmi ${TYPES.join(', ')} ; exemple : « fix(o3): échelle des barques au port (D-080) »`);
  }
  if ([...titre].length > LONGUEUR_TITRE_MAX) {
    erreurs.push(`titre de ${[...titre].length} caractères (${LONGUEUR_TITRE_MAX} au plus) : mettre le détail dans le corps`);
  }
  if (lignes.length > 1 && lignes[1] !== '') {
    erreurs.push('ligne vide attendue entre le titre et le corps');
  }
  if (lignes.some((l) => /^co-authored-by:.*(claude|anthropic)/i.test(l))) {
    erreurs.push('pas de co-auteur Claude dans les commits');
  }

  const corps = lignes.slice(2).filter((l) => l !== '');
  if (corps.length === 0) {
    avertissements.push('pas de corps : dire ce qui change, pourquoi et comment c\'est vérifié');
  }
  if (/\b(wip|en cours)\b/i.test(titre)) {
    avertissements.push('travail « en cours » : finir avant de commiter, ou regrouper avant de pousser');
  }
  if (!/(refs|closes|fixes) #\d+/i.test(lignes.join('\n'))) {
    avertissements.push('aucune issue liée (« refs #NN ») : le tableau du projet ne verra pas ce commit');
  }
  return { erreurs, avertissements };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fichier = process.argv[2];
  if (!fichier) {
    console.error('usage : node scripts/verifier-commit.js <fichier du message>');
    process.exit(2);
  }
  const { erreurs, avertissements } = verifierMessage(readFileSync(fichier, 'utf8'));
  for (const a of avertissements) console.error(`[commit] attention : ${a}`);
  for (const e of erreurs) console.error(`[commit] refusé : ${e}`);
  if (erreurs.length) {
    console.error('[commit] convention : docs/decisions.md, D-081 ; modèle : .gitmessage');
    process.exit(1);
  }
}
