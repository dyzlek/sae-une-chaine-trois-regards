# T7 · Test du prompt, seconde partie : notation à l'aveugle

Issue #61 · charte §3 (« Limite ») · préparé le 04/12/2026.

Le test du 27/11 comparait l'IA à des références écrites **à deux, avant l'essai**. Ici, chacun note **seul**, **avant** que l'IA ait lu les messages. On mesure alors l'accord entre nous deux, puis l'accord de l'IA avec nous.

## Déroulé (1 h à deux)

1. **Chacun seul**, sans en parler, remplit sa fiche : [fiche-dylan.md](fiche-dylan.md), [fiche-nicolas.md](fiche-nicolas.md). Pour chaque message, on note `emotion` (obligatoire), `masquer` (obligatoire), puis si possible `energie`, `chaleur` et `densite` (0 à 1, au dixième près suffit). On suit la grille de la charte §2, et la règle « `calme` si neutre ».
2. **On commite les deux fiches remplies** avant tout envoi à l'IA. Le commit date la notation : personne ne peut la corriger après avoir vu l'IA.
3. **Mise en commun, toujours sans l'IA.** Pour chaque message, si nos deux `emotion` sont identiques, c'est la référence. Sinon, on discute et on écrit une référence commune dans la colonne prévue de [resultats.md](resultats.md), en notant le désaccord.
4. **Envoi à l'IA** (Claude Code) : le lot des 10 messages, prompt `p2` tel quel, modèle `baidu/ernie-5.5-flash-preview:free`, température 0,2, `data_collection: deny`, **3 envois** pour mesurer aussi la stabilité. Les réponses brutes vont dans `reponses/`.
5. **Score.**

## Critères (fixés avant l'essai)

| Mesure | Objectif | Comment on compte |
| --- | --- | --- |
| JSON valide et complet | 100 % | Règles de validation de la charte §2 |
| `emotion` juste | **80 %** | L'IA donne la référence commune (étape 3), sur les 3 envois (30 lectures) |
| `masquer` juste | 100 % | Message 10 : `true` attendu (adresse e-mail) ; les autres : `false` attendu, sauf avis contraire des deux fiches |
| Accord entre nous deux | (mesuré, sans objectif) | Nombre de messages où nos deux `emotion` sont identiques avant discussion |
| Nombres | (indication) | Écart de l'IA à la moyenne de nos deux notes, quand les deux l'ont donnée ; juste à 0,20 près, comme le 27/11 |

**Si l'objectif n'est pas atteint :** on regarde d'abord si c'est notre référence qui est discutable (comme pour la pluie le 27/11), puis on modifie le prompt (`p3`) ou les exemples de la charte, et on refait un lot.

## Les 10 messages

Écrits pour ce test par Claude Code, jamais envoyés à l'IA. Volontairement, rien ici ne dit ce qu'on attend de chaque message : ce sont nos fiches qui le diront.

| n | Message |
| --- | --- |
| 1 | `Trois semaines que j'attends une réponse pour le stage. Toujours rien.` |
| 2 | `On a fini la maquette à 2h du matin mais elle est magnifique 😴✨` |
| 3 | `Le prof a encore décalé l'examen sans prévenir personne.` |
| 4 | `Café, croissant, la mer au loin. Je ne demande rien de plus.` |
| 5 | `Mon chat est mort ce week-end. La maison est trop grande sans lui.` |
| 6 | `Honnêtement ça va, je crois. Enfin je sais pas.` |
| 7 | `BEST DAY EVER, we won the final!!!` |
| 8 | `Génial, encore une panne de tram. J'adore ma vie.` |
| 9 | `Je pense à ma grand-mère qui faisait des confitures l'été.` |
| 10 | `Si quelqu'un a trouvé mes clés, écrivez à lea.dupont@example.fr` |

Lot envoyé à l'IA (message utilisateur, charte §3) : le même tableau, sous la forme `[{"n":1,"texte":"..."}, ...]`.

## Vérifié le 04/12

ernie (`baidu/ernie-5.5-flash-preview:free`) est toujours gratuit et répond, en 2 à 3 s sur une requête courte (voir [01-environnement.md](../../01-environnement.md), §2). Le test peut donc se faire avec le modèle de D-029.
