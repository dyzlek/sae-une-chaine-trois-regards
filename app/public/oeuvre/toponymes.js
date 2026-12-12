// O3 · Noms des lieux habités (D-067) : la ville du port et les villages des autres îles portent un nom,
// écrit au-dessus d'eux (etiquettes.js). Module sans rendu : testé dans Node (tests/campagne.test.js).
//
// Le nom dit d'où vient le lieu : l'humeur de la terre où il a été fondé, c'est-à-dire les émotions des
// messages qui l'ont fait émerger (bible §1) : prairies chaudes de la joie, plages du calme, mousse froide de
// la tristesse, cendres de la colère. Il est tiré une fois pour toutes à la fondation (site et terrain de ce
// moment-là, jamais ceux du message suivant) : un lieu ne change pas de nom quand la chaîne grandit.
// Noms inventés, à la manière des côtes françaises ; aucun ne reprend une commune réelle connue.

/** Le port principal : toujours « Port-… ». */
const PORTS = {
  joie: ['Port-Lumière', 'Port-Soleil', 'Port-Clairet', 'Port-Fleuri'],
  calme: ['Port-Aurore', 'Port-Abri', 'Port-Paisible', 'Port-Sablon'],
  tristesse: ['Port-Brume', 'Port-Embrun', 'Port-Saule', 'Port-Pluie'],
  colere: ['Port-Cendre', 'Port-Braise', 'Port-Basalte', 'Port-Ardent'],
  neutre: ['Port-Écume', 'Port-Vigie', 'Port-Mouette', 'Port-Sel'],
};

/** Villages et hameaux des autres îles. */
const VILLAGES = {
  joie: ['Clairval', 'Beaupré-sur-Mer', 'Mirefleur', 'Rieuclair', 'Pré-Doré', 'Bellerive', 'Joyval'],
  calme: ['Anse-Claire', 'Les Sablons', 'Douce-Rive', 'Grève-Blanche', 'Lagonnet', 'Calmeplage', 'Rive-Paisible'],
  tristesse: ['Brumeval', 'Kerbrume', 'Les Saules', 'Mousseau', 'Val-Gris', 'Kerglaz', 'Pluvenec'],
  colere: ['Cendrac', 'Roche-Noire', 'Braisemont', 'Les Laves', 'Basaltine', 'Feu-Follet', 'Roche-Ardente'],
  neutre: ['Kervent', 'Saint-Ervan', 'Sainte-Écume', 'Les Mouettes', 'Vigie-Haute', 'Pointe-du-Sel', 'Lesvents'],
};

export const HUMEURS = Object.keys(PORTS);

/**
 * Humeur du site de fondation : `warm` (chaleur de la terre, joie), `plage` (0 à 1, calme), `volcan`
 * (distance au foyer, colère ; Infinity sans volcan).
 */
export function humeurDuSite({ warm = 0.5, plage = 0, volcan = Infinity }) {
  if (volcan < 6.5) return 'colere';
  if (warm >= 0.62) return 'joie';
  if (warm <= 0.4) return 'tristesse';
  if (plage >= 0.5) return 'calme';
  return 'neutre';
}

/**
 * Nom d'un lieu. `u` (0 à 1) vient d'un hachage du site de fondation ; `pris` contient les noms déjà donnés
 * (deux lieux n'ont jamais le même nom : on prend le suivant de la liste, puis d'une autre humeur).
 */
export function nommer(u, humeur, sorte, pris = new Set()) {
  const listes = sorte === 'port' ? PORTS : VILLAGES;
  const ordre = [humeur, ...HUMEURS.filter((h) => h !== humeur)];
  for (const h of ordre) {
    const liste = listes[h] ?? listes.neutre;
    const depart = Math.floor(u * liste.length) % liste.length;
    for (let k = 0; k < liste.length; k++) {
      const nom = liste[(depart + k) % liste.length];
      if (!pris.has(nom)) {
        pris.add(nom);
        return nom;
      }
    }
  }
  return sorte === 'port' ? 'Port' : 'Hameau';
}

/** Rang d'un lieu selon son nombre de maisons : ville (14 et plus, port principal seulement), village, hameau. */
export function rangDuLieu(maisons, principal) {
  if (principal && maisons >= 14) return 'ville';
  if (maisons >= (principal ? 5 : 4)) return 'village';
  return 'hameau';
}
