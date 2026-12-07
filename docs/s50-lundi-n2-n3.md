# Fiche de démarrage · lundi 07/12 · N2 et N3 (Dylan)

Préparée le 04/12/2026 (S49, document seulement : aucun code du nœud avant le 07/12). Elle sert à commencer à 9h sans relire toute la spec.

**Objectif du soir (backlog §3) :** `npm test` rejoue **par appel de fonction**, sans HTTP ni disque, les cas **3 à 8, 10 à 14, 18, 19, 23, 28 à 32**, et ils passent.

**Qui fait quoi lundi :** Nicolas fait N1 (structure, mode test : horloge injectable, chargement de `chaines.json`) et T1 (le lanceur `node:test` qui lit `tests/vectors/`). Dylan fait N2 puis N3. Les deux se rejoignent sur la **forme des fonctions** ci-dessous : à valider ensemble au daily de 9h, avant d'écrire.

---

## 1. Ce qui existe déjà et sert de référence

| Fichier | Ce qu'on peut en reprendre |
| --- | --- |
| [tests/vectors/generer.mjs](../tests/vectors/generer.mjs) | Le calcul de N2 en Node.js : `sha256`, préfixes PKCS#8 et SPKI, `message()`, `bloc()`, bloc zéro d'essai et réel, et les **15 contrôles** des valeurs de la spec (ils deviennent les premiers tests de N2) |
| [tests/vectors/verifier.py](../tests/vectors/verifier.py) | Les règles 3.1 et 3.2 dans l'ordre (en Python) : un plan de N3, règle par règle |
| [tests/vectors/chaines.json](../tests/vectors/chaines.json) | `genese`, `genese+bloc1`, `chaine-12`, les fourches : états de départ des cas |
| Cas des binômes 1 et 2 | Pas encore reçus au 04/12. **Tant qu'ils manquent**, on teste N3 avec nos propres cas (23, 30, 32) et les exemples de la spec ; on les branche dès leur dépôt |

## 2. La forme des fonctions (à valider avec Nicolas)

Un seul module de calcul, **pur** (aucun accès au disque, au réseau ni à l'heure du système) : l'heure et l'état arrivent en paramètres. C'est ce qui permet de rejouer les cas par appel de fonction lundi, puis de réutiliser les mêmes fonctions dans les routes mardi (N5) et pour valider notre propre bloc mercredi (N6, auto-vérification de la spec §4.2).

**N2 · `node/crypto.js`**

| Fonction | Rôle | Spec |
| --- | --- | --- |
| `sha256(texte)` | Empreinte hex minuscule d'un texte UTF-8 | 2 |
| `idMessage({node, timestamp, content})` | `v1|message|node|timestamp|sha256(content)` | 2.1 |
| `messagesHash(messages)` | `sha256` des `id` reliés par `,` (texte vide → `e3b0c442…`) | 2.2 |
| `hashBloc(bloc)` | `v1|block|index|timestamp|previous_hash|producer|messages_hash` | 2.2 |
| `signer(graineHex, texteAscii)` / `verifier(clePubliqueB64, texteAscii, signatureB64)` | Ed25519 ; `verifier` ne lève jamais d'erreur, il renvoie `false` | 2.1, 10.1 |
| `blocZero(chaine, cles)` | `essai` : `9af1db54…` ; `reelle` : `previous_hash` = empreinte des clés, `timestamp` d'ouverture | 2.3, 2.3.1 |

**N3 · `node/validite.js`** : chaque fonction renvoie `null` (valide) ou `{ statut, error }`, à la **première** règle qui échoue.

| Fonction | Paramètres | Spec |
| --- | --- | --- |
| `validerMessage(m, ctx)` | `ctx = { cles, heure, origine }`, avec `origine` = `post` (fenêtre de 60 s), `pending` (borne future seule), `bloc` ou `disque` (pas de fenêtre) | 3.1 |
| `validerBloc(b, precedent, ctx)` | `ctx = { cles, heure, post, idsDejaDansLaChaine }` ; `post = true` ajoute la borne passée 9b | 3.2 |
| `validerChaine(blocs, ctx)` | Bloc zéro exact, puis `validerBloc` en boucle avec `post = false` ; `id` uniques dans toute la chaîne | 3.3 |

**Codes HTTP :** `MESSAGE_FORMAT` et `BLOCK_FORMAT` → `400` ; `BAD_LINK` → `409` ; tous les autres codes de 3.1 et 3.2 → `422` (spec 6.2, 6.3). `503`, `429` et `413` viennent avant la validité mais relèvent des routes (N5, mardi).

## 3. Les cas du lundi, un par un

| Cas | Ce qu'il teste | Fonction | Règle | Attendu |
| --- | --- | --- | --- | --- |
| 19 | `id` de `Café à Béziers 🎨` | `idMessage` | 2.1 | `cd52fdfe…` |
| 3 | 281 points de code | `validerMessage` | 3.1.2 | `422 MESSAGE_LIMITS` |
| 4 | Finit par U+00A0 | `validerMessage` | 3.1.2 | `422 MESSAGE_LIMITS` |
| 30 | 280 emojis (560 unités UTF-16) puis 281 | `validerMessage` | 3.1.2 | `201`, puis `422 MESSAGE_LIMITS` |
| 7 | `node` = `noeud-z` | `validerMessage` | 3.1.3 | `422 UNKNOWN_NODE` |
| 5 | Un caractère modifié | `validerMessage` | 3.1.4 | `422 BAD_ID` |
| 6 | Signature de `noeud-b` sur un message de `noeud-a` | `validerMessage` | 3.1.5 | `422 BAD_SIGNATURE` |
| 8 | `timestamp` 120 s avant, recalculé | `validerMessage`, `origine = post` | 3.1.7 | `422 BAD_TIMESTAMP` |
| 10 | `previous_hash` = 64 fois `1` | `validerBloc` | 3.2.2 | `409 BAD_LINK` |
| 11 | `producer` = `noeud-b` au créneau de `noeud-a` | `validerBloc` | 3.2.4 | `422 WRONG_PRODUCER` |
| 12 | `messages_hash` faux, recalculé (sans recalcul : `BAD_HASH`) | `validerBloc` | 3.2.7 (3.2.3) | `422 BAD_MESSAGES` |
| 13 | 51 messages | `validerBloc` | 3.2.7 | `422 BAD_MESSAGES` |
| 28 | Deux messages à la même milliseconde, triés par `id` | `validerBloc` | 2.2, 3.2.7 | valide, même `hash` partout |
| 29 | Les mêmes, inversés | `validerBloc` | 3.2.7 | `422 BAD_MESSAGES` |
| 14 | Bloc 2 qui reprend le message du bloc 1 | `validerBloc` avec `idsDejaDansLaChaine` | 3.2.8 | `422 DUPLICATE` |
| 18 | Bloc 2 de `noeud-a` au **même créneau** que le bloc 1 | `validerBloc` | 3.2.5 | `422 BAD_TIMESTAMP` |
| 31 | `content` pas en NFC, recalculé | `validerMessage` | 2.1 (M1) | valide : la NFC n'est **pas** vérifiée |
| 32 | Bloc 1 à 6 s dans le futur, puis 31 s dans le passé | `validerBloc`, `post = true` | 3.2.9a, 3.2.9b | `422 BAD_TIMESTAMP` deux fois |
| 23 | Même producteur que le bloc précédent, heure `1796889672000` | `validerBloc` | 3.2.10 | `422 SAME_PRODUCER` |

Plus les tests de N2 : les 15 valeurs que `generer.mjs` contrôle déjà (bloc zéro, message et bloc 1 avec leurs signatures, clés publiques, bloc zéro réel d'exemple `ec91e835…`).

## 4. Les pièges connus (relus dans la spec v1.1)

- **Compter les caractères :** `[...texte].length`, jamais `texte.length` (cas 30).
- **Pas de `trim()`** pour les espaces au début et à la fin : la liste exacte est en 2.1. U+200D est **autorisé** (emojis composés).
- **Types :** un booléen n'est pas un entier ; un champ `null`, absent ou en trop est refusé ; `1.0` vaut `1` (`JSON.parse` le fait déjà), `1.5` donne `400`. Clé répétée : la dernière gagne (`JSON.parse` le fait aussi).
- **Ordre des règles :** format avant calcul, horloge en dernier. Le cas 23 à l'heure par défaut donnerait `BAD_TIMESTAMP` (règle 9) avant `SAME_PRODUCER` (règle 10) : il faut l'heure du cas.
- **Fenêtres :** 60 s pour un message seulement à la première réception par `POST` ; jamais pour un message dans un bloc. 9a (5 s dans le futur) partout ; 9b (30 s dans le passé) seulement par `POST /blocks`. Les bornes sont **incluses** (exactement 5 s ou 30 s : accepté).
- **Tri strict des messages :** `timestamp` comme nombre, puis `id` comme texte ; deux fois le même message dans un bloc → `BAD_MESSAGES`.
- **Signature :** 88 caractères Base64 exactement ; la signature vide du bloc zéro n'est jamais validée. `verifier` doit renvoyer `false` sur une Base64 mal formée, pas planter.
- **Créneau :** `Math.floor(timestamp / 20000)`, producteur `ordre[créneau % 3]`.

## 5. À dire à Nicolas au daily (N2 fait le 07/12 avant 9h)

N2 est dans `node/crypto.js`, avec ses tests dans `node/crypto.test.js` (22/22, dont les 15 valeurs de la spec ; `D-034`). Avec le début de N3 : 45/45.

- **Forme des fonctions :** elle suit le §2 ci-dessus. Le seul ajout est le paramètre `ouverture` de `blocZero(chaine, cles, ouverture)`, qui vaut par défaut l'ouverture n° 1 de la chaîne réelle (`1796889600000`). Il y a aussi deux fonctions en plus : `empreinteCles(cles)` et `clePubliqueDepuisGraine(graineHex)`, qui sert à vérifier `.env` au démarrage.
- **`package.json` (N1) :** il doit contenir `"type": "module"`. Le module est écrit en `import`/`export`, et sans ce réglage Node affiche un avertissement (`MODULE_TYPELESS_PACKAGE_JSON`).
- **Début de N3 (`node/validite.js`, fait aussi avant le daily) :** seulement les règles sans contexte : `formatMessage` (3.1.1, `400 MESSAGE_FORMAT`), `limitesContenu` (3.1.2, `422 MESSAGE_LIMITS`) et `formatBloc` (3.2.1, `400 BLOCK_FORMAT`). Elles renvoient `null` ou `{ statut, error, detail }`, avec `detail` en plus du §2 (texte libre pour les journaux, non contractuel). Cas 3, 4, 30 et 31 couverts. `validerMessage`, `validerBloc` et `validerChaine` attendent la forme de `ctx` validée au daily.
- **Lancer les tests :** `node --test "node/*.test.js"`, avec un motif de fichiers. `node --test node/` échoue, parce que Node prend le dossier pour un module. Le lanceur T1 et `npm test` doivent donc utiliser un motif.

**Fait le 07/12 après N1 :** N3 complet (`validerMessage`, `validerBloc`, `validerChaine`), forme du §2 gardée telle quelle. Tous les cas du §3 passent (`node/validite-cas.test.js`, `npm test` : 86/86). Trois choix d'interprétation dans `D-035`.

## 6. Ordre de travail proposé

1. **9h, daily :** valider avec Nicolas la forme du §2 et le format de chargement des cas (T1).
2. **N2 (2 h) :** `crypto.js`, puis les 15 contrôles de la spec en tests `node:test`.
3. **N3, messages (2 h) :** `validerMessage`, cas 19, 3, 4, 30, 7, 5, 6, 8, 31.
4. **N3, blocs et chaîne (3 h) :** `validerBloc`, `validerChaine`, cas 10 à 14, 18, 23, 28, 29, 32.
5. **Fin de journée :** `npm test` vert sur tout ce qui existe, liste des cas encore attendus des autres binômes, entrée dans `journal.md`.
