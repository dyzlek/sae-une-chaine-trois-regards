# SAÉ 5.D01 · Une chaîne, trois regards

BUT MMI 3 · Parcours Développement web · IUT Béziers (Université de Montpellier)
Enseignants : D. Marill, J. Azé, C. Surribas

> Une blockchain de messages, traités par une IA, pour générer une œuvre d'art.
> Une seule chaîne, trois nœuds (un par binôme), chaque binôme produit sa propre œuvre.

## Le principe

```
Des messages  →  Une blockchain  →  Une IA  →  Une œuvre
(écrits par      (3 nœuds, 1       (traite     (valeurs → rendu
 des gens)        seule chaîne)     chaque msg)  propre à chaque binôme)
```

## Ce qui est imposé

- Une seule chaîne, trois nœuds : un par binôme
- **Tailscale** pour le réseau (eduroam isole les postes, seuls 80/443/8080 sortent)
- **OpenRouter** pour l'IA (modèles gratuits uniquement)
- **GitHub** pour le code (accès donné à l'équipe enseignante)
- Une première semaine sans code
- Un daily chaque matin (10 min max par binôme)

Tout le reste est libre, mais **chaque choix doit être justifié**.

## Calendrier

| Semaine | Dates | Au programme |
|---|---|---|
| S48 | 23 au 27/11 | Pré-production : architecture, spec, direction artistique (sans code) |
| S49 | 30/11 au 4/12 | Pas de SAÉ : préparer son environnement chez soi |
| S50 | 7 au 11/12 | Production. **Jeudi 10/12 : les trois nœuds rejoignent la chaîne** |
| S51–S1 | 14/12 au 8/01 | Pause |
| S2 | 11 au 15/01 | Finalisation et soutenance orale (date précisée plus tard) |

Les créneaux de S50 et S2 peuvent bouger : l'emploi du temps fait foi.

## Rendus de la S48

| Rendu | Qui | Forme | Échéance |
|---|---|---|---|
| Spec commune | Les six | Fichier ou lien | Jeu 26/11, 12h30 |
| Dossier de binôme | Binôme | PDF | Ven 27/11, 17h |
| Charte éditoriale | Binôme | PDF | Ven 27/11, 17h |
| Bible DA | Binôme | PDF | Ven 27/11, 17h |
| Backlog et plan S50 / S2 | Binôme | PDF ou lien | Ven 27/11, 17h |

Tout se dépose sur Moodle.

## Évaluation

Nœud 25 % · Application 20 % · Direction artistique 20 % · Conception (S48) 15 % · Conduite de projet 10 % (indiv.) · Oral 10 % (indiv.)

## Organisation du dépôt

```
.
├── README.md              ce fichier
├── CLAUDE.md              contexte du projet pour l'assistant de code
├── docs/
│   ├── 00-sujet.md        résumé du sujet et des contraintes
│   ├── 01-environnement.md Tailscale + OpenRouter (sans aucun secret)
│   ├── 02-spec-commune.md  les 11 questions (à six)
│   ├── 03-dossier-binome.md les 10 sections
│   ├── 04-charte-editoriale.md
│   ├── 05-bible-da.md      les 8 éléments
│   ├── 06-backlog.md       tâches, estimations, plan S50/S2
│   ├── 07-evaluation.md    critères et auto-suivi
│   ├── 09-jonction.md      procédure de la jonction du 10/12 (T3, T4)
│   ├── journal.md          journal de bord + dailies
│   └── decisions.md        choix techniques justifiés (ADR courts)
├── node/                  le nœud (spec, stockage, production, rattrapage, API interne et filtre N8)
├── config/                exemples des listes de mots de la charte §4.1 (les vraies listes hors de Git)
├── worker/                le worker IA (A2a, A2b)
├── app/                   serveur de l'application (P1 : API, SSE), page (public/), polices (fonts/), œuvre à venir
├── scripts/               lanceur des trois processus
├── tests/                 tests node:test (*.test.js)
│   └── vectors/           nos cas de test (spec v1.1 : 20 à 26 faits, 30, 32, 36 à venir)
├── data/                  bases SQLite et exports (hors Git)
├── package.json
└── .env.example           modèle de configuration, sans secret
```

## Démarrer (S50, en cours)

```powershell
copy .env.example .env
npm start      # lance et relance le nœud, le worker et le serveur de l'application
npm test       # tests node:test, dont tous les vecteurs de tests/vectors/ (T1)
```

- **Vecteurs (T1, D-037) :** `tests/vecteurs.test.js` rejoue chaque `cas-NN.json` de `tests/vectors/` et de ses sous-dossiers (ranger les cas des autres binômes dans `tests/vectors/binome-1/`, `binome-2/`). Les scénarios réseau sont sautés, les cas `429` sont « todo » (S2).

- `npm start -- --env .env.autre` : un autre fichier de configuration ; `npm start -- --seulement noeud` : une partie des processus.
- **Page (P1, D-041) :** `http://127.0.0.1:3000`. **Écran d'écriture (P2, D-049) :** console en bas de la page (`app/public/ecrire.js`), qui envoie au nœud et affiche ses refus, la confirmation de détresse et l'état de son message. Elle montre l'état du nœud, les messages de la chaîne et les événements en direct (SSE `/api/evenements`, reprise par `Last-Event-ID`). L'API de la page : `/api/etat`, `/api/chaine?depuis=`, `/api/messages/:id`, `POST /api/messages` (transmis au nœud). **Valeurs pour l'œuvre (A1, D-048) :** chaque message entré dans un bloc porte `values` (`energie`, `chaleur`, `densite`, `emotion`, `masquer`) et `values_source` (`ia` ou `local`), y compris dans les événements `message_state` ; `values_ready` apporte ensuite celles de l'IA. Calcul local : `valeursLocales(texte, id)` dans `node/valeurs-locales.js` (charte §2).
- **Œuvre 3D (O1, D-050) :** scène Three.js plein écran sous la console (`app/public/oeuvre/`), Three.js servi en local sous `/vendor/three/`. Bases de test sans nœud ni IA : `http://127.0.0.1:3000/?base=vide`, `?base=10`, `?base=300`. Dans la console du navigateur, `window.oeuvre` donne les messages, l'état du terrain et `partDeTerre()`. Décors O3 : arbres en 4 essences, phares et bateaux à 3 niveaux de LOD (planches `/apercu-arbres.html`, `/apercu-bateaux.html`), herbe et fleurs au vent, bateaux qui naviguent, nuages et mouettes (D-056 à D-060). Village (D-065) : un port au 12e message, puis une maison tous les 6 messages (8 avant D-067), un moulin, une chapelle et des hameaux ; planche `/apercu-village.html`. Ponts entre les îles à partir du 50e message, un seul vent pour toute la scène, balises sur perche et fumée douce (D-066). Villes et villages nommés au-dessus de la scène, champs (blé, lavande, tournesols, prés, foin, labours), bêtes, habitants, six espèces de fleurs, dauphins et baleine (D-067) ; planche `/apercu-campagne.html` (les bêtes y marchent sur place, `?t=` fige l'image). Rien ne se chevauche, bêtes articulées et chien de berger (D-068), vérifié par `tests/outils-chevauchements.js`.
- **API interne du nœud (N8, D-044) :** `POST http://127.0.0.1:8081/internal/messages`. Elle filtre chaque message avant de le signer (charte §4.1 : données personnelles, mots interdits, détresse avec confirmation, 5 envois par 10 s). Les vraies listes de mots vont dans `config/mots-interdits.txt` et `config/mots-detresse.txt`, hors de Git ; sans elles, le nœud utilise les exemples `config/*.example.txt`.
- **Mode test** (`CHAINE=essai` seulement, spec v1.1 §10.2) : `TEST_HEURE=1796889615000` injecte l'horloge (`TEST_HORLOGE=fixe` ou `defile`), `TEST_CHAINE=genese+bloc1` écrit une chaîne de `tests/vectors/chaines.json` dans `DB_PATH` au démarrage (base vide ; une base qui commence déjà par cette chaîne est gardée, toute autre est refusée : supprimer le fichier ou changer `DB_PATH`). Par appel de fonction : `horlogeFixe()` (`node/horloge.js`) et `chargerChaine()` (`node/chaines-test.js`).
- Un processus arrêté est relancé après 1 s, puis 2, 4… 30 s s'il retombe aussitôt ; une configuration invalide n'est pas relancée (D-036).
- **Le nœud (N2 à N7, D-040) :** `node/index.js` écoute l'API de la spec sur `HOST_NODE:8080`, produit à son créneau et sonde ses pairs toutes les 10 s. Code : `crypto.js` (N2), `validite.js` (N3), `stockage.js` (N4), `serveur.js` (N5), `noeud.js` (N5 à N7), `reseau.js` (client vers les pairs), `cles.js` (clés de la chaîne).
- **Trois nœuds sur un seul PC** (chaîne d'essai, spec 6.1) : un terminal par nœud, par exemple pour `noeud-a` :

  ```powershell
  $env:NODE_ID='noeud-a'; $env:CHAINE='essai'; $env:HOST_NODE='127.0.0.1'; $env:PEERS='noeud-b=127.0.0.2:8080,noeud-c=127.0.0.3:8080'; $env:DB_PATH='data/essai-a.db'; node node/index.js
  ```

  puis `noeud-b` sur `127.0.0.2` et `noeud-c` sur `127.0.0.3` (chacun avec les deux autres dans `PEERS`). Vérifier : `curl http://127.0.0.2:8080/api/v1/status`.
- **Le worker IA (A2a, D-042) :** `worker/index.js` lit `DB_PATH`, envoie les messages des blocs par lots à l'IA **simulée** (`IA_MODE=simulee`, sans réseau ni quota) et écrit `ai_results` et les événements `values_ready`. Pour voir les valeurs arriver tout de suite en test : `IA_BATCH_WAIT=0` et `IA_MIN_INTERVAL=0`. Avec `IA_MODE=reelle` (chaîne réelle seulement), il appelle OpenRouter avec `OPENROUTER_API_KEY` (A2b, D-045).
- **Essayer l'IA réelle hors de la chaîne :** `npm run essai-ia -- --cle-seulement` vérifie la clé sans consommer de requête ; `npm run essai-ia -- --modele <modèle>` envoie un lot de 3 messages (**une** requête du quota du jour, non comptée par le worker). Modèle par défaut : `recursive/flint-v1.1:free` en lots de 3, environ 2 minutes par lot ; secours : `google/gemma-4-31b-it:free` (D-047).
- **Pannes de l'IA (A3 à A5, D-043) :** `IA_PANNE=delai` (ou `hors_format`, `lot_incomplet`, `refus`, `429`, `quota`) fait imiter une panne à l'IA simulée ; un seul nouvel essai par lot, retraitement des échecs le lendemain, export JSON de `ai_results` dans `data/exports/` (toutes les 50 lignes et à l'arrêt du worker).
- **Jonction du jeudi (T3, D-052) :** `npm run jonction -- etat`, `horloges`, `tete`, `suivre`, `zero` ou `tout` : une commande par étape de la spec §10.3. Le script lit seulement `/status` des trois nœuds (adresses du `.env`, ou `--noeuds`) et l'heure d'un site HTTPS. Compte rendu dans `data/jonction/`. Procédure : [docs/09-jonction.md](docs/09-jonction.md).
- **Bout en bout (T4, D-053) :** `npm run bout-en-bout` lance trois nœuds, le worker et la page de `noeud-c` (`http://127.0.0.1:13000`) puis suit un message de la page jusqu'à `/api/chaine` (11 vérifications, environ 75 s). `--garder` laisse tout tourner ; `--app http://127.0.0.1:3000` suit un message sur une page déjà lancée. Procédure : [docs/09-jonction.md](docs/09-jonction.md), section 5.
- **T5 en répétition (D-046) :** `npm run repetition-t5` lance trois nœuds sur `127.0.0.1` à `.3` et le worker de `noeud-c`, provoque une fourche, arrête le worker pendant plus d'un créneau puis redémarre brutalement les trois nœuds ; 16 vérifications, environ une minute (journaux dans `data/t5/journaux/`). Les ports `127.0.0.x:8080` et `18181` à `18381` doivent être libres.
- **Pendant la jonction :** la table `peers_log` garde les erreurs échangées avec les pairs, et `double_signatures` les preuves d'un nœud qui signe deux blocs au même créneau (spec 8.3). Les lire : `node -e "const D=require('better-sqlite3');console.table(new D('data/node-essai.db',{readonly:true}).prepare('select * from peers_log order by id desc limit 20').all())"`.
- **Tailscale pas encore connecté :** le nœud réessaie d'écouter sur `HOST_NODE` toutes les 5 s (N9) au lieu de quitter.
- **Chaîne réelle :** les clés publiques des trois nœuds sont dans `node/cles-reelles.json` (publiques, dans Git, reçues le 07/12). Bloc zéro réel attendu : `440b204e…c987b453` (empreinte des clés `7606b714…1646586f`) : le comparer avec les deux autres binômes avant jeudi (spec 10.3, étape 7).

## Commits (D-081)

`npm install` active le hook `.githooks/commit-msg` et le modèle `.gitmessage` (une fois par clone). Format :

```
fix(o3): échelle des barques au port (D-080)

- Ce qui change et pourquoi.
- npm test : 319 réussis / 0 échec.

refs #46
```

Titre `type(tâche): résumé` de 72 caractères au plus (`feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `chore`, `style`), une ligne vide, un corps, `refs #NN`. Un commit = une décision ou une tâche. Vérifier un message à la main : `node scripts/verifier-commit.js <fichier>`. Le `.mailmap` affiche nos noms réels dans `git log` et `git shortlog -sn`.

## Règles de sécurité

- **Jamais** dans Git : clé d'accès Tailscale, clé d'API OpenRouter, fichiers `.env`.
- La clé Tailscale est réservée à la SAÉ et sera révoquée à la fin.
- Uniquement des modèles OpenRouter gratuits.

## Équipe

| Binôme | Membres | Rôle de nœud |
|---|---|---|
| Binôme 3 (nous) | Dylan Belledent, Nicolas Rapuzzi--Pisarczyk | `noeud-c` |
| Binôme 2 | Maxens Sevilla, Rahim Tamhaev | `noeud-b` |
| Binôme 1 | Mouhamed Al Amine Bah, Hugo Delpuech | `noeud-a` |

Accès GitHub : le dépôt est public, l'équipe enseignante peut le consulter directement ; Nicolas en est collaborateur.

Dépôt commun des six (spec v1.1 et vecteurs de test) : [dyzlek/sae501-chaine-commune](https://github.com/dyzlek/sae501-chaine-commune) (`D-038`).

Backlog et suivi des tâches : [tableau GitHub Project](https://github.com/users/dyzlek/projects/5) (une issue par tâche, `D-032`).
