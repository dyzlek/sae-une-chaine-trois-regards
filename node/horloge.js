// Horloge injectable (spec v1.1 §10.2, mode test).
// Tout le code du nœud lit l'heure par horloge.maintenant() (ms depuis l'époque Unix),
// jamais par Date.now() directement : on peut ainsi rejouer un vecteur à son heure_du_noeud.

// Horloge réelle du système (en fonctionnement normal).
export function horlogeSysteme() {
  return {
    type: 'systeme',
    maintenant: () => Date.now(),
  };
}

// Heure figée : ne bouge que si le test la règle ou l'avance (rejouer un vecteur par appel de fonction).
export function horlogeFixe(heure) {
  verifierHeure(heure);
  let t = heure;
  return {
    type: 'fixe',
    maintenant: () => t,
    regler(nouvelle) {
      verifierHeure(nouvelle);
      t = nouvelle;
    },
    avancer(ms) {
      verifierHeure(t + ms);
      t += ms;
    },
  };
}

// Part de l'heure donnée puis avance au rythme réel (lancer un nœud entier « le 10/12 à 08:00:15 »).
// performance.now() est monotone : un réglage de l'horloge du PC pendant l'essai ne la fait pas reculer.
export function horlogeQuiDefile(depart, { repere = () => performance.now() } = {}) {
  verifierHeure(depart);
  const origine = repere();
  return {
    type: 'defile',
    maintenant: () => depart + Math.floor(repere() - origine),
  };
}

// Choisit l'horloge d'après la configuration (node/config.js).
export function horlogeDepuisConfig(config) {
  const heure = config.test?.heure;
  if (heure === null || heure === undefined) return horlogeSysteme();
  return config.test.horloge === 'defile' ? horlogeQuiDefile(heure) : horlogeFixe(heure);
}

function verifierHeure(t) {
  if (!Number.isSafeInteger(t) || t < 0) throw new RangeError(`heure invalide : ${t}`);
}
