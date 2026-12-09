# Jonction du 10/12 (T3) et bout en bout (T4) : la procédure

Issues : T3 [#57](https://github.com/dyzlek/sae-une-chaine-trois-regards/issues/57), T4 [#58](https://github.com/dyzlek/sae-une-chaine-trois-regards/issues/58). Spec v1.1 §10.3 · décision `D-052`.

Deux scripts, qui **observent seulement** (ils n'envoient ni message ni bloc aux nœuds des autres binômes) :

| Script | Pour | Ce qu'il fait |
| --- | --- | --- |
| `npm run jonction -- <étape>` | T3, le jeudi 10/12 | Lit `GET /api/v1/status` des trois nœuds et l'en-tête `Date` d'un site HTTPS (port 443) |
| `npm run bout-en-bout` | T4 | Écrit un message par la page et le suit jusqu'à ce que lit l'œuvre |

Chaque contrôle de `jonction` est ajouté à `data/jonction/AAAA-MM-JJ.md` (hors de Git : il contient les adresses Tailscale). On recopie le résultat dans le journal et dans l'issue #57.

## 1. Jeudi 10/12 : la jonction (T3)

Les adresses viennent du `.env` (`NODE_ID`, `HOST_NODE`, `PORT_NODE`, `PEERS`) ; sinon `--noeuds noeud-a=100.x.y.z:8080,noeud-b=…,noeud-c=…`.

**Sur la chaîne d'essai** (`CHAINE=essai`) :

| Étape §10.3 | Commande | OK si |
| --- | --- | --- |
| 1. Les trois répondent | `npm run jonction -- etat` | trois `OK`, bloc zéro d'essai `9af1db54…652b08`, aucun en `SYNCING` |
| 2. Horloges | `npm run jonction -- horloges` | ce poste et chaque nœud à moins d'1 s de la référence, deux à deux à moins de 2 s. **Sinon : régler l'heure de Windows à la main avant de relancer le nœud** |
| 3. Cas de test | `npm test` (nos vecteurs), puis les scénarios réseau de chaque binôme | noter chaque cas en échec avec l'écart observé |
| 4. Trois messages par binôme | écrire depuis chaque page, puis `npm run jonction -- tete` | `même tête … après N s` (2 min au plus) |
| 5. Coupure de 2 minutes | `npm run jonction -- suivre` dans un terminal, couper un nœud, le rallumer | la ligne du nœud coupé (`—`) revient à la hauteur et à la tête des autres |
| 6. Redémarrage des trois | les trois relancent à moins de 2 s d'écart, puis `npm run jonction -- tete` | même tête en 60 s |

`npm run jonction -- tout` enchaîne 1, 2 et 4.

**Ouverture de la chaîne réelle :**

| Étape §10.3 | Commande | OK si |
| --- | --- | --- |
| 7. Clés et bloc zéro | `npm run jonction -- zero` | les trois clés lues à voix haute correspondent ; les trois nœuds annoncent `440b204e…c987b453` (empreinte des clés `7606b714…1646586f`). Avant le passage en `reelle`, le script affiche `ÉCHEC` (les nœuds sont encore en essai) : c'est normal |
| 8. Passage en `reelle` | `CHAINE=reelle`, `DB_PATH=data/node-reelle.db`, `IA_MODE=reelle` dans `.env`, puis `npm start` | `npm run jonction -- etat --chaine reelle` : trois `OK` |
| 9. Une heure d'usage réel | les trois pages ouvertes | `npm run bout-en-bout -- --app http://127.0.0.1:3000` sur notre poste (voir 2.) |

**Si une étape échoue :** on note l'écart, on corrige la spec avant le code si deux binômes lisent la même règle différemment (§10.3). Le vendredi matin reste réservé à la jonction (backlog §3).

## 2. Bout en bout (T4)

```powershell
npm run bout-en-bout
```

Lance trois nœuds sur `127.0.0.1` à `.3` (chaîne d'essai), le worker de `noeud-c` (IA simulée) et sa page sur `http://127.0.0.1:13000`, écrit un message par `POST /api/messages`, puis vérifie, comme la page le voit (SSE) :

1. `201` et un `id` ;
2. `message_state` `en_attente`, puis `dans_un_bloc` **avec des valeurs** (prévision : locales) ;
3. `values_ready` (observation : valeurs de l'IA) ;
4. `message_state` `confirme` ;
5. `/api/chaine`, que lit l'œuvre, rend le message avec les **mêmes** valeurs que `values_ready`, texte intact ; un seul `values_ready`.

Environ 75 s, 11 vérifications. Variantes :

- `npm run bout-en-bout -- --garder` : laisse tout tourner pour ouvrir la page ; dans la console du navigateur, `window.oeuvre.messages` contient le message, et `window.oeuvre.miseAJour` change à chaque nouvel événement ;
- `npm run bout-en-bout -- --app http://127.0.0.1:3000` : ne lance rien, suit un message sur la page déjà lancée par `npm start`. **Sur la chaîne réelle, ce message est un vrai message de la chaîne commune et il consomme une requête de l'IA réelle** : à faire une fois, le 11/01, avec un texte choisi.

**L'œuvre en direct :** `app.js` relit `/api/chaine` à chaque événement SSE et publie l'événement `chaine` ; `oeuvre/index.js` reprend la liste et appelle `sculpter(scene, messages)`. Aujourd'hui `sculpter` dessine l'état initial (O1) : **O2 n'a qu'à remplacer son corps** pour que l'île change avec chaque message.

## 3. Répétitions du 09/12 (sur un seul PC)

- **Jonction**, trois nœuds sur `127.0.0.1` à `.3` : `etat`, `horloges` (ce poste à −62 ms de la référence, ± 183 ms ; les nœuds entre eux à 4 ms au plus), `tete` après trois messages (hauteur 1), `noeud-b` coupé 70 s pendant qu'un bloc 2 est produit sans lui puis rattrapé dès sa relance, redémarrage des trois : même tête en 5 s. `zero` retrouve `440b204e…c987b453` et `7606b714…1646586f`.
- **Bout en bout :** 11 vérifications sur 11, deux fois (`dans_un_bloc` en 2 s, `values_ready` en 1 s de plus, `confirme` à 70 s). Dans le navigateur, un message écrit depuis la page arrive dans `window.oeuvre.messages` avec les valeurs de l'IA en 4 s, sans recharger, aucune erreur dans la console.

**Pas encore vérifié :** la jonction avec les nœuds de `noeud-a` et `noeud-b` sur Tailscale (jeudi), l'île qui change avec les messages (O2), l'IA réelle (11/01).
