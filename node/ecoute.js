// N9 · Écouter sur HOST_NODE avec de nouvelles tentatives (dossier §11).
// Au démarrage du PC, le nœud peut être lancé avant que Tailscale ait posé son adresse 100.x.y.z :
// `listen` échoue alors avec EADDRNOTAVAIL. Plutôt que de quitter (et d'attendre le lanceur, dont le
// délai monte jusqu'à 30 s), on réessaie ici toutes les 5 s, sans fin, en le disant dans la console.
// Les autres erreurs (port déjà pris, droits) ne se règlent pas en attendant : elles sont renvoyées.

export const REESSAI_ECOUTE_MS = 5000;

/** Erreurs qui veulent dire « l'adresse n'est pas (encore) sur ce poste ». */
const ADRESSE_ABSENTE = new Set(['EADDRNOTAVAIL', 'EINVAL']);

/**
 * @param {import('node:net').Server} serveur
 * @param {{ port: number, hote: string, delai?: number, journal?: { warn: Function },
 *   attendre?: (ms: number) => Promise<void> }} options
 * @returns {Promise<{ tentatives: number }> & { arreter(): void }} résolue quand le serveur écoute ;
 *   rejetée pour une erreur qui n'est pas une adresse absente, ou si `arreter()` est appelée pendant l'attente
 */
export function ecouterAvecReprises(serveur, { port, hote, delai = REESSAI_ECOUTE_MS, journal = console, attendre }) {
  let arrete = false;
  let minuterie = null;
  let reveiller = () => {};
  const pause =
    attendre ??
    ((ms) =>
      new Promise((r) => {
        reveiller = r;
        minuterie = setTimeout(r, ms);
      }));

  const promesse = (async () => {
    for (let tentative = 1; ; tentative++) {
      try {
        await new Promise((resoudre, rejeter) => {
          const surErreur = (e) => {
            serveur.off('listening', surEcoute);
            rejeter(e);
          };
          const surEcoute = () => {
            serveur.off('error', surErreur);
            resoudre();
          };
          serveur.once('error', surErreur);
          serveur.once('listening', surEcoute);
          serveur.listen(port, hote);
        });
        return { tentatives: tentative };
      } catch (e) {
        if (!ADRESSE_ABSENTE.has(e.code)) throw e;
        journal.warn(
          `${hote} n'est pas (encore) une adresse de ce poste (${e.code}, tentative ${tentative}) : ` +
            `Tailscale est-il connecté ? Nouvel essai dans ${delai / 1000} s`,
        );
        await pause(delai);
        if (arrete) throw new Error('écoute abandonnée (arrêt du nœud)');
      }
    }
  })();

  return Object.assign(promesse, {
    /** Abandonne les tentatives (arrêt du nœud pendant l'attente). */
    arreter() {
      arrete = true;
      clearTimeout(minuterie);
      reveiller();
    },
  });
}
