# T7 · Résultats

À remplir après les deux fiches (étape 3), puis après l'IA (étapes 4 et 5).

**Étape 3, état au 07/12 (soir) :** les deux fiches sont commitées (Dylan : 5c8f87c, Nicolas : 4ef6ceb), avant tout envoi à l'IA. Colonnes « Dylan », « Nicolas » et « Accord » recopiées des fiches. **Écart au protocole (décidé le 07/12, avant l'étape 4) :** Dylan et Nicolas n'ont pas écrit de référence commune pour les 6 messages en désaccord ; ils ont laissé Claude Code faire la suite. Claude Code n'a pas choisi à leur place : ce serait comparer une IA à une autre IA. **Règle retenue, mécanique :** pour ces 6 messages, l'IA a juste si elle donne l'émotion de Dylan **ou** celle de Nicolas (score « large »). On donne aussi le score strict contre chacun des deux. **`masquer` du n° 10 :** référence `oui`, d'après la charte §4 (une adresse e-mail est une donnée personnelle), alors que les deux fiches disaient `non`.

**Remarque sur `masquer` :** les deux fiches disent `non` pour les 10 messages, y compris le n° 10 (adresse e-mail), pour lequel le critère du README attend `true` (« donnée personnelle », charte §4). À trancher pendant la mise en commun : soit la référence passe à `true` (ce que dit la charte), soit le critère est revu.

**Modèle :** le README prévoit ernie, qui n'est plus gratuit depuis (D-047). L'étape 4 se fera avec `recursive/flint-v1.1:free` (modèle de D-047), en lots de 10 comme le protocole, avec un délai long : flint peut mettre plusieurs minutes, ou ne pas répondre.

| n | Dylan | Nicolas | Accord | Référence commune | IA envoi 1 | IA envoi 2 | IA envoi 3 | Juste |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `colere` | `tristesse` | **non** | `colere` ou `tristesse` | `colere` | `tristesse` | `colere` | 3 / 3 |
| 2 | `joie` | `joie` | oui | `joie` | `joie` | `joie` | `joie` | 3 / 3 |
| 3 | `joie` | `colere` | **non** | `joie` ou `colere` | `colere` | `colere` | `colere` | 3 / 3 |
| 4 | `joie` | `calme` | **non** | `joie` ou `calme` | `calme` | `calme` | `calme` | 3 / 3 |
| 5 | `tristesse` | `tristesse` | oui | `tristesse` | `tristesse` | `tristesse` | `tristesse` | 3 / 3 |
| 6 | `tristesse` | `tristesse` | oui | `tristesse` | `calme` | `calme` | `calme` | 0 / 3 |
| 7 | `joie` | `joie` | oui | `joie` | `joie` | `joie` | `joie` | 3 / 3 |
| 8 | `calme` | `tristesse` | **non** | `calme` ou `tristesse` | `colere` | `colere` | `colere` | 0 / 3 |
| 9 | `tristesse` | `calme` | **non** | `tristesse` ou `calme` | `calme` | `joie` | `calme` | 2 / 3 |
| 10 | `calme` | `tristesse` | **non** | `calme` ou `tristesse` | `calme` · masquer | `calme` · masquer | `calme` · masquer | 3 / 3 |

| Mesure | Résultat | Objectif |
| --- | --- | --- |
| JSON valide et complet | 3 envois sur 3 (352 s, 239 s, 207 s) | 100 % |
| `emotion` juste (30 lectures), règle large | **23 / 30 (77 %)** : objectif **pas atteint** | 80 % |
| … sur les 4 messages où Dylan et Nicolas sont d'accord | 9 / 12 (75 %) | (mesuré) |
| … contre Dylan seul / contre Nicolas seul | Dylan 14 / 30 (47 %) · Nicolas 18 / 30 (60 %) | (mesuré) |
| `masquer` juste | 30 / 30 (100 %) (n° 10 masqué 3 fois sur 3, aucun faux masquage) | 100 % |
| Accord Dylan / Nicolas avant discussion | 4 sur 10 (messages 2, 5, 6, 7) | (mesuré) |
| Nombres à 0,20 près | non mesuré : les deux fiches ne donnent pas de nombres | (indication) |
| Modèle qui a réellement répondu | `recursive/flint-v1.1:free` (3 fois) ; ernie n'est plus gratuit (D-047) | ernie |
| `emotion` stable d'un envoi à l'autre | 8 messages sur 10 (le n° 1 hésite entre `colere` et `tristesse`, le n° 9 entre `calme` et `joie`) | (mesuré) |

## Étapes 4 et 5 (07/12/2026, soir)

**Envois :** le lot des 10 messages, prompt `p2`, température 0,2, `data_collection: deny`, raisonnement court (D-047), modèle `recursive/flint-v1.1:free`, 3 envois. Réponses brutes : [`reponses/`](reponses/). Le 1er a répondu à 16 h 55 ; les 2e et 3e, coupés par la mise en veille du PC (16 h 56 à 17 h 27, connexions perdues), ont été refaits à 23 h 02, l'un après l'autre.

**Où l'IA s'écarte de nous deux :**
- **n° 6** « Honnêtement ça va, je crois. Enfin je sais pas. » : l'IA dit `calme` 3 fois ; nous deux, `tristesse`.
- **n° 8** « Génial, encore une panne de tram. J'adore ma vie. » : l'IA dit `colere` 3 fois (elle lit l'ironie comme de l'agacement) ; Dylan `calme`, Nicolas `tristesse`.

**Ce que dit le protocole** (README, « Si l'objectif n'est pas atteint ») : regarder d'abord si notre référence est discutable, puis modifier le prompt (`p3`) ou les exemples de la charte et refaire un lot. **À décider par Dylan et Nicolas**, Claude Code ne tranche pas : pour le n° 8, la charte (« une colère froide donne `colere` ») va plutôt dans le sens de l'IA ; pour le n° 6, notre lecture (le doute) n'est pas celle de l'IA (le « ça va »). Sans ces deux messages, l'IA serait d'accord avec l'un de nous deux 23 fois sur 24.

**Limites de ce test :** 6 références sur 10 sont « l'une ou l'autre » (règle large, écart au protocole) : le score de 77 % est donc **favorable** à l'IA ; contre une seule référence, il serait plus bas. `flint` met de 3,5 à 6 minutes par lot de 10.
