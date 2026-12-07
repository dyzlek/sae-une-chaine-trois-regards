// T1 · Un test par vecteur de tests/vectors/ (et sous-dossiers). Logique : tests/vecteurs.js.
// Lancer : npm test   (ou : node --test tests/vecteurs.test.js)

import { test } from 'node:test';
import { jouerCas, optionsDuCas, trouverVecteurs } from './vecteurs.js';

for (const { fichier, cas } of trouverVecteurs()) {
  test(`cas ${cas.numero} · ${cas.nom ?? ''} [${fichier}]`, optionsDuCas(cas), () => jouerCas(cas));
}
