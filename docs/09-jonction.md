# Jonction du 10/12 : la procédure (T3)

Issue : [#57](https://github.com/dyzlek/sae-une-chaine-trois-regards/issues/57). Spec v1.1 §10.3 · décision `D-052`.

`npm run jonction -- <étape>` lit `GET /api/v1/status` des trois nœuds et l'en-tête `Date` d'un site HTTPS (port 443). Il **observe seulement** : il n'envoie ni message ni bloc aux nœuds des autres binômes, et ne touche à aucune base.

Chaque contrôle est ajouté à `data/jonction/AAAA-MM-JJ.md` (hors de Git : il contient les adresses Tailscale). On recopie le résultat dans le journal et dans l'issue #57.

## 1. Les adresses

Les adresses viennent du `.env` (`NODE_ID`, `HOST_NODE`, `PORT_NODE`, `PEERS`). Depuis un poste qui n'est pas un nœud (par exemple `sae-nicolas`), on les donne :

```powershell
npm run jonction -- etat --noeuds noeud-a=100.124.201.14:8080,noeud-b=100.115.228.27:8080,noeud-c=100.74.180.17:8080
```

## 2. Sur la chaîne d'essai (`CHAINE=essai`)

| Étape §10.3 | Commande | OK si |
| --- | --- | --- |
| 1. Les trois répondent | `npm run jonction -- etat` | trois `OK`, bloc zéro d'essai `9af1db54…652b08`, aucun en `SYNCING` |
| 2. Horloges | `npm run jonction -- horloges` | ce poste et chaque nœud à moins d'1 s de la référence, deux à deux à moins de 2 s. **Sinon : régler l'heure de Windows à la main avant de relancer le nœud** |
| 3. Cas de test | `npm test` (nos vecteurs), puis les scénarios réseau de chaque binôme | noter chaque cas en échec avec l'écart observé |
| 4. Trois messages par binôme | écrire depuis chaque page, puis `npm run jonction -- tete` | `même tête … après N s` (2 min au plus) |
| 5. Coupure de 2 minutes | `npm run jonction -- suivre` dans un terminal, couper un nœud, le rallumer | la ligne du nœud coupé (`—`) revient à la hauteur et à la tête des autres |
| 6. Redémarrage des trois | les trois relancent à moins de 2 s d'écart, puis `npm run jonction -- tete` | même tête en 60 s |

`npm run jonction -- tout` enchaîne 1, 2 et 4. Les étapes 5 et 6 se font à la main : chaque binôme coupe son propre nœud, le script regarde.

## 3. Ouverture de la chaîne réelle

| Étape §10.3 | Commande | OK si |
| --- | --- | --- |
| 7. Clés et bloc zéro | `npm run jonction -- zero` | les trois clés lues à voix haute correspondent ; les trois nœuds annoncent `440b204e…c987b453` (empreinte des clés `7606b714…1646586f`). Avant le passage en `reelle`, le script affiche `ÉCHEC` (les nœuds sont encore en essai) : c'est normal |
| 8. Passage en `reelle` | `CHAINE=reelle`, `DB_PATH=data/node-reelle.db`, `IA_MODE=reelle` dans `.env`, puis `npm start` | `npm run jonction -- etat --chaine reelle` : trois `OK` |
| 9. Une heure d'usage réel | les trois pages ouvertes | les messages des trois binômes arrivent dans les trois pages ; `npm run jonction -- tete` de temps en temps |

**Si une étape échoue :** on note l'écart. Si deux binômes lisent la même règle différemment, on corrige la spec avant le code (§10.3). Le vendredi matin reste réservé à la jonction (backlog §3).

## 4. Ce qui est déjà passé

- **Répétition sur un seul PC (09/12)**, trois nœuds sur `127.0.0.1` à `.3` :
  - `etat` et `horloges` : ce poste à −62 ms de la référence (± 183 ms), les nœuds entre eux à 4 ms au plus ;
  - `tete` après trois messages : hauteur 1 ;
  - `noeud-b` coupé 70 s pendant qu'un bloc 2 est produit sans lui, rattrapé dès sa relance ;
  - redémarrage des trois : même tête en 5 s ;
  - `zero` retrouve `440b204e…c987b453` et `7606b714…1646586f`.
- **Sur Tailscale, les trois vrais nœuds, chaîne d'essai (09/12)**, depuis `sae-nicolas` :
  - étape 1 : les trois répondent avec le bloc zéro d'essai ; `noeud-c`, relancé, a rattrapé les 10 blocs des deux autres : même tête `91bc5a6b…` à la hauteur 10 ;
  - étape 2 : tous à moins d'1 s de la référence (`noeud-c` à −621 ms, le plus loin), au plus 587 ms d'écart deux à deux.

- **Sur Tailscale, depuis `noeud-c` (09/12, vers midi)**, avec la chaîne d'essai :
  - étape 1 : `noeud-a` d'abord injoignable, puis revenu ; `noeud-b` et `noeud-c` à la même tête (hauteur 11) ;
  - étape 2 : ce poste à −570 ms de la référence, `noeud-b` à −23 ms, 545 ms entre eux ;
  - étape 3 : nos vecteurs et les 12 cas du binôme 2 (dépôt commun, rangés dans `tests/vectors/binome-2/`) passent avec notre code : 249 réussis, 0 échec ; 16 et 34 sont des scénarios réseau, 17 (429) attend la S2. Les cas du binôme 1 (3 à 10, 27) ne sont pas encore dans le dépôt commun ;
  - étape 4 (notre part) : trois messages de `noeud-c` ; même tête `c769f5be…` chez les trois à la hauteur 12, après 1 s ;
  - étape 5 (notre nœud) : `noeud-c` coupé 2 min 10 s, relancé : même tête `9a61911d…` chez les trois à la hauteur 13, 9 s après. **Limite :** aucun bloc n'a été produit pendant la coupure (personne n'a écrit) ; le rattrapage d'un bloc manqué reste à voir à six, avec un message écrit pendant la coupure ;
  - étape 7 (contrôle) : le script recalcule `440b204e…c987b453` et `7606b714…1646586f` ; les trois nœuds annoncent encore le bloc zéro d'essai, comme prévu avant le passage en `reelle`.

**Reste à faire à six :** les étapes 4 et 5 avec les autres binômes (leurs messages, une coupure avec un bloc produit pendant), puis 6 à 9.

## 5. Bout en bout (T4)

Issue : [#58](https://github.com/dyzlek/sae-une-chaine-trois-regards/issues/58) · décision `D-053`.

```powershell
npm run bout-en-bout
```

Le script lance trois nœuds sur `127.0.0.1` à `.3` (chaîne d'essai), le worker de `noeud-c` (IA simulée) et sa page sur `http://127.0.0.1:13000`. Il écrit un message par `POST /api/messages`, puis vérifie ce que la page reçoit par son flux SSE :

1. `201` et un `id` ;
2. `message_state` `en_attente`, puis `dans_un_bloc` **avec des valeurs** (prévision : valeurs locales) ;
3. `values_ready` (observation : valeurs de l'IA) ;
4. `message_state` `confirme` ;
5. `/api/chaine`, que lit l'œuvre, rend le message avec les **mêmes** valeurs que `values_ready`, texte intact ; un seul `values_ready`.

Il faut environ 75 s pour 11 vérifications. Les ports `127.0.0.1-3:8080`, `18181` à `18381` et `13000` doivent être libres. Variantes :

- `npm run bout-en-bout -- --garder` laisse tout tourner pour ouvrir la page ; dans la console du navigateur, `window.oeuvre.messages` contient le message ;
- `npm run bout-en-bout -- --app http://127.0.0.1:3000` ne lance rien et suit un message sur la page déjà lancée par `npm start`. **Sur la chaîne réelle, c'est un vrai message de la chaîne commune, qui consomme une requête de l'IA réelle** : à faire une fois, le 11/01, avec un texte choisi.

**Répété le 09/12 :** 11 vérifications sur 11, deux fois (`dans_un_bloc` en 2 s, `values_ready` 1 s après, `confirme` à 70 s).

**Reste :** l'île qui change avec les messages (O2), puis T4 avec l'IA réelle le 11/01.
