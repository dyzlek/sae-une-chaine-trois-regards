# Polices locales (D-028)

Servies sur `/fonts` par le serveur de l'application, sans appel à un service extérieur : la page
s'affiche pareil hors ligne.

| Fichier | Police | Axes | Sous-ensemble | Source | Licence |
| --- | --- | --- | --- | --- | --- |
| `BricolageGrotesque.woff2` | Bricolage Grotesque (titres) | `wght` 200 à 800 | latin (accents français compris) | `@fontsource-variable/bricolage-grotesque` 5.3.1, fichier `latin-wght` | SIL Open Font License 1.1 |
| `Recursive.woff2` | Recursive (interface et données) | `wght` 300 à 1000, `MONO` 0 à 1 | latin | `@fontsource-variable/recursive` 5.3.1, fichier `latin-mono` | SIL Open Font License 1.1 |

L'axe `MONO` donne Recursive Linear (`'MONO' 0`) pour l'interface et Recursive Mono (`'MONO' 1`) pour les
données, avec un seul fichier (bible DA §4).

La licence OFL 1.1 permet d'utiliser, de modifier et de redistribuer ces polices, y compris dans ce dépôt
public, à condition de ne pas les vendre seules : https://openfontlicense.org
