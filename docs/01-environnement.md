# Environnement : Tailscale et OpenRouter

À préparer chez soi pendant la S49, avant la reprise du lundi 7/12.

> ⚠️ Ce fichier ne contient **aucune clé**. La clé Tailscale est sur Moodle ; la clé OpenRouter reste dans un `.env` ignoré par Git.

## 1. Tailscale (réseau)
- [ ] Installer : https://tailscale.com/download
- [ ] Rejoindre le tailnet de la SAÉ (clé sur Moodle, à venir). Le nom de machine dépend du rôle :
  - **la machine qui fait tourner notre nœud** doit s'appeler exactement **`noeud-c`** (spec §6.1, décision 13) :
    ```
    tailscale up --auth-key=<CLÉ> --hostname=noeud-c
    ```
  - l'autre machine (développement seulement) : `--hostname=sae-<prenom>`. Deux machines ne doivent jamais s'appeler `noeud-c` en même temps.
- [ ] Déjà un compte Tailscale perso ? `tailscale login --auth-key=<CLÉ> --hostname=<nom ci-dessus>` puis `tailscale switch`
- [ ] La clé reste dans l'historique du terminal : l'effacer ensuite (ou se connecter sans `--auth-key`, par le lien affiché)
- [ ] Changer de nom plus tard : `tailscale set --hostname noeud-c`
- [ ] Vérifier : `tailscale status` liste les autres machines SAÉ

Règles : clé réservée à la SAÉ, ne pas la partager ni la committer, révoquée en fin de SAÉ.

## 2. OpenRouter (IA)
- [ ] Compte sur https://openrouter.ai/ (un par personne)
- [ ] Créer une clé d'API, vérifier qu'un modèle gratuit répond
- [ ] Stocker la clé dans `.env` (`OPENROUTER_API_KEY=...`), jamais dans Git

Règles : modèles **gratuits** uniquement ; `openrouter/free` accepté si on **enregistre en base le modèle qui a réellement répondu** ; clé jamais dans Git.

**Quota (vérifié le 04/12/2026).** Offre Free (moins de 10 crédits achetés) : **50 requêtes par jour** sur les modèles `:free`, **20 par minute**. Le compteur est par **jour UTC** : il repart à **01:00 heure de Paris** en hiver (02:00 en été). On le lit dans `free_model_daily_requests` de `GET /api/v1/key` (`used`, `limit`, `remaining`). Les champs `limit` et `limit_reset` de la même réponse sont le plafond de crédits de la clé, pas ce quota. Source : page « Limits » de la documentation d'OpenRouter.

**Modèle (04/12).** `baidu/ernie-5.5-flash-preview:free` (D-029) est toujours dans la liste des 12 modèles gratuits et répond : 2 à 3 s sur une requête courte. Un premier appel à froid a pris 31 s, et avec `max_tokens` à 20 la réponse était vide : ernie dépense d'abord des jetons de raisonnement (53 à 123 ici). Ne jamais mettre `max_tokens` trop bas.

**Modèle (07/12) : ernie n'est plus gratuit.** Avec la clé de Nicolas, `baidu/ernie-5.5-flash-preview:free` répond `404` « This model is unavailable for free », et propose la version payante (interdite). Il n'est plus dans la liste des modèles `:free` (11 ce jour-là). `openrouter/free` répond toujours. D-029 est donc à revoir avant A2b et l'étape 4 du T7 : choisir un autre modèle gratuit, ou `openrouter/free` en enregistrant le modèle qui a répondu.

**Gemma 4 (07/12, choix de Dylan après le retrait d'ernie).** Il est dans la liste gratuite, en deux tailles : `google/gemma-4-31b-it:free` et `google/gemma-4-26b-a4b-it:free`. Avec la clé de Nicolas, 3 appels courts ont tous été refusés en `429` « temporarily rate-limited upstream » : c'est le fournisseur (Google AI Studio) qui est saturé, pas notre quota, qui en était à 1 sur 50. C'est le même `429` que le 27/11. Si on garde Gemma, le worker doit donc vraiment savoir gérer le `429` (A3), ou repasser sur `openrouter/free`.

## 3. Node.js et SQLite
- [x] Node.js 24 (24.14.1 sur le poste de Dylan, npm 11.11)
- [x] `npm install better-sqlite3` sous Windows : version 13.2.0 avec SQLite 3.54.1, binaire précompilé, aucun outil de compilation à installer. Les emojis et les accents sont relus à l'identique (vérifié le 04/12).

## 4. Clé du nœud (chaîne réelle, point ouvert O3)
- La graine privée est dans `.env` (`NODE_SEED_HEX`, avec `NODE_ID=noeud-c`, noms du dossier §10), **jamais dans Git ni sur Discord**. Si `.env` est perdu, la clé est perdue : il faut alors en refaire une, la republier aux six, et la chaîne réelle repart d'une nouvelle ouverture (spec 2.3.1, 8.4). Garder une copie de `.env` hors du dépôt (clé USB, gestionnaire de mots de passe).
- **Clé publique de `noeud-c`** (générée le 04/12/2026, à publier aux six avant le 07/12) :

  ```
  e8uSmPno4YX3V3zDqtq1R+rq+HZz9DB3T6eUPRpBEro=
  ```
- Le jour J (spec 10.3, étape 7), les six la comparent **caractère par caractère** avec celle copiée dans leur nœud.

## 5. Horloge (spec 10.3, étape 2) : au début de chaque séance
NTP (port UDP 123) peut être bloqué sur eduroam, et le service de temps de Windows peut être arrêté : on ne compte pas dessus. On compare l'heure du PC à l'en-tête `Date` de serveurs HTTPS (port 443). Cet en-tête est à la seconde : la commande garde, pour chaque mesure, l'intervalle possible, puis l'intersection de toutes les mesures.

```powershell
$lo=[double]::MinValue; $hi=[double]::MaxValue; foreach($u in 'https://www.google.com','https://www.cloudflare.com','https://www.microsoft.com'){ 1..4 | ForEach-Object { $t0=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); $r=Invoke-WebRequest $u -Method Head -UseBasicParsing -Headers @{'Cache-Control'='no-cache'}; $t1=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); $d=[DateTimeOffset]::Parse($r.Headers['Date']).ToUnixTimeMilliseconds(); $lo=[Math]::Max($lo,$d-$t1); $hi=[Math]::Min($hi,$d+1000-$t0); Start-Sleep -Milliseconds (150*$_) } }; "Écart serveur - PC : entre $lo et $hi ms (négatif = le PC avance)"
```

- **Lire le résultat :** les deux bornes entre −1000 et +1000 : rien à faire. Une borne au-delà d'1 s : corriger avant de lancer le nœud. Si `$lo` est plus grand que `$hi`, un serveur renvoie une date en cache : relancer. Ne pas utiliser GitHub, dont la date est en cache (écart de 6 à 9 s mesuré le 04/12).
- **Corriger** (PowerShell **administrateur**) : `Start-Service w32time; w32tm /resync /force`. Si la synchronisation échoue (NTP bloqué), régler l'heure à la main dans les paramètres de Windows, puis remesurer.
- **Noter** l'écart mesuré dans le daily, puis l'écart que le nœud mesure avec chaque pair (spec 6.4.3).

**Première mesure (poste de Dylan, 04/12/2026, à la maison) :** le PC **avance de 0,7 à 1,1 s** (Google, Cloudflare, Microsoft et OpenRouter concordent). Le service de temps de Windows (`w32time`) est **arrêté**, en démarrage manuel : rien ne resynchronise l'heure. À corriger avant le 07/12.

**Mesure du 07/12/2026 (lundi, vers 5h, à la maison) :** le PC **avance de 0,34 à 0,51 s** : dans la tolérance d'1 s, rien à corriger. `w32time` est de nouveau arrêté (il ne démarre qu'à la main, droits administrateur) : remesurer au début de chaque séance. Veille sur secteur coupée le même jour (`powercfg /change standby-timeout-ac 0`).

## Suivi par personne
| Personne | Tailscale OK | OpenRouter OK | Node 24 + better-sqlite3 | Horloge | Hostname |
|---|---|---|---|---|---|
| Dylan (fait tourner le nœud, dossier §10) | ☑ sur le tailnet SAÉ (« MMI SAE ») le 07/12, nommé `noeud-c` (100.74.180.17) ; `noeud-b` visible, `noeud-a` pas encore connecté ; profil perso gardé (`tailscale switch`) | ☑ (vérifié le 23/11, D-019 ; quota et ernie revérifiés le 04/12) | ☑ (04/12) | ☑ +0,34 à 0,51 s le 07/12, à remesurer à chaque séance | `noeud-c` |
| Nicolas | ☑ sur le tailnet SAÉ (« MMI SAE ») le 07/12, nommé `sae-nicolas` (100.99.51.51) ; `noeud-c`, `noeud-b` et `noeud-b-secours` visibles, `noeud-c` répond au ping (relais Paris, 70 ms) ; profil perso gardé (`tailscale switch`) | ☑ compte et clé le 07/12 (plafond de crédits 0, offre Free, quota 50/50) ; `openrouter/free` répond (`recursive/flint-v1.1:free`) ; ernie gratuit **refusé** (§2) | ☑ Node 26.13, `better-sqlite3` 13.2.0, `three` 0.187.0 (07/12) | ☒ **+1,46 s** le 07/12 (au-delà de la tolérance d'1 s) : à corriger | `sae-nicolas` |
