# Journal de bord

Plus récent en haut. Un daily par matin : **hier / aujourd'hui / blocages**.

## Modèle d'entrée
```
### AAAA-MM-JJ · Sx
**Hier :** …
**Aujourd'hui :** …
**Blocages :** …
**Décisions :** … (détail dans decisions.md)
```

---

### 2026-12-16 · S50 · O3 terminée (Dylan)
**Hier :** convention des commits (`D-081`).
**Aujourd'hui :**
- O3 déclarée finie : issue #46 fermée, carte « Done » sur le tableau, Dylan ajouté aux assignés (la tâche était prévue pour Nicolas). Estimée à 3 h, elle a dépassé largement ce périmètre : village, campagne, habitants, bêtes, lacs et rivières (`D-056` à `D-080`).
- PR #84 titrée et décrite (contenu, vérifications, `Closes #46`) ; elle attend sa fusion dans `main`.
**Blocages :** aucun. O8 (#52) reste ouverte, mais rivières et animaux sont déjà faits.
**Décisions :** aucune nouvelle.

---

### 2026-12-16 · S50 · D1 : convention des messages de commit et noms réels dans l'historique (Dylan)
**Hier :** correctif d'échelle des barques et digue jointive (`D-080`).
**Aujourd'hui :**
- Relecture des 40 derniers commits : pas de corps, titres trop longs (jusqu'à 305 caractères), six préfixes différents, issues non liées ; le vérificateur en aurait refusé 37.
- Convention `type(tâche): résumé` ≤ 72 caractères + corps + `refs #NN`, vérifiée par le hook `.githooks/commit-msg` (`scripts/verifier-commit.js`, 10 tests), activée par `npm install` avec le modèle `.gitmessage`.
- `.mailmap` : `Moxolote` et `hextra` affichés sous nos noms réels.
**Blocages :** aucun. Nicolas doit lancer `npm install` une fois après avoir récupéré la branche pour activer le hook.
**Décisions :** `D-081`.

---

### 2026-12-13 · S50 · O3 : correctif échelle des barques, clapotis à fleur d'eau et digue jointive (Dylan)
**Hier :** lacs en cuvette 360°, rivières encaissées organiques et place pavée propre (`D-079`).
**Aujourd'hui :**
- Correctif barques amarrées (`port.js`) : ajout de `dummy.scale.set(1, 1, 1)` avant les coques/intérieurs dans `animer()` (supprime la fuite d'échelle `×1,9` issue des anneaux `clapots` qui étirait et faisait se percuter les barques) ; clapotis posé à fleur d'eau (`y + 0,008`, opacité `0,32`) ; corps de maçonnerie de la digue jointif (`l + 0,004`) pour fermer les fentes verticales entre blocs.
- Audit complet des `dummy.scale` dans `app/public/oeuvre/*.js` + test de non-déformation et d'espacement des barques dans `tests/village.test.js` (`npm test` : 319 réussis, 0 échec).
**Blocages :** aucun.
**Décisions :** `D-080`.

---

### 2026-12-13 · S50 · O3 / O8 : lacs en cuvette 360°, rivières encaissées organiques et place pavée sans digue ni défaut de raccord (Dylan)
**Hier :** lacs vivants, rivières continues et place du marché animée (`D-078`).
**Aujourd'hui :**
- Lacs réalistes zéro flottement (`nature.js`, `scene.js`) : sélection notée sur vallons plats/concaves (hors bergers, troupeaux, balises, villages et champs) ; `preparerNiveauxLacs` + `appliquerLacs` sculptent une vraie cuvette C1 d'altitude absolue (`~0,90 u` de fond sombre concave + berge fermée garantie `>= yEau + 0,28 u` sur 360°, sans toucher `etat.h`) ; shader fBM organique à profondeur locale `aProf`, fondu croisé `aFondu` au droit des exutoires (zéro arête rectiligne visible), petit ponton de bois sur pieux (`geometriePontonLac`) et rochers moussus de rive.
- Rivières logiques & encaissées (`nature.js`, `scene.js`) : exutoires de lacs en priorité (seuil plat ancré dans le lac à `lac.yEau` + fondu croisé `aOrigLac`, relèvement de berge désactivé dans `lacInfo.bassin` pour zéro langue de terre) + sources de montagne abritées sous des rochers moussus (`geometrieRocherSource`), tri par thalweg doux hors falaises côtières ; `preparerNiveauxRivieres` + `appliquerRivieres` creusent un vrai lit en U (`min(yT, yEau − 0,28 u)`) encadré de deux berges solides (`>= yEau + 0,16 u`), ligne d'eau strictement décroissante jusqu'à `−0,025` à l'estuaire, shader fBM fluide (zéro rayures) avec fondu à la source et dans l'océan ; arbres/rochers/herbe dégagés du lit.
- Place du marché propre (`port.js`, `rues.js`, `scene.js`) : recul de `d0` de la digue devant la place (`0` sommet dans la place), place calcaire 24 segments à 4 couronnes concentriques strictement au-dessus du sol (`+0,086 u` min), suppression des jonctions parasites en bordure et raccord affleurant des rues, terrassement renforcé (`poids = 4`) et abords nettoyés de la terre brune / sable.
- Vérifié : nouveaux tests géométriques dans `tests/nature.test.js` et `tests/village.test.js`, `npm test` complet (319 réussis, 0 échec), 0 `Math.random()`.
**Blocages :** aucun.
**Décisions :** `D-079`.

---

### 2026-12-13 · S50 · O3 / O8 : vrais lacs vivants, rivières continues hors champs et place du marché animée (Dylan)
**Hier :** forêts vivantes, rivières, ruines, sillages, bloom et son procédural (`D-077`).
**Aujourd'hui :**
- Correctif Bloom WebGL2 (`scene.js`) : suppression de `samples: 4` sur le FBO d'`EffectComposer` (incompatible avec `gl.invalidateFramebuffer()` + blend additif d'`UnrealBloomPass`) remplacé par `HalfFloatType` standard + `FXAAPass` après `OutputPass`.
- Vrais lacs & rivières continues (`nature.js`, `scene.js`, `admin.js`) : jusqu'à 3 lacs intérieurs organiques creusés visuellement (sans toucher `etat.h`) avec eau plane cristalline, roseaux au vent, nénuphars fleuris et 9 canards nageant avec leurs rides ; rivières ré-échantillonnées tous les `0,20 u` monde (zéro coupure sur les falaises, zéro point dans les champs, shader à filets fins + cascades d'écume).
- Place du marché vivante (`campagne.js`, `faune.js`, `cultures.js`, `rues.js`, `port.js`) : 8 à 10 flâneurs circulant en continu d'étal en étal autour de la fontaine (`etatFlaneur`), habitants assis sur les bancs (`geometrieAssis`), marchands plus expressifs, 9 pigeons qui trottinent et volettent, guirlandes de fanions au vent entre les étals, et casiers/filets du port écartés des étals.
- Vérifié : `npm test` complet (318 réussis, 0 échec), 0 `Math.random()`, 0 point de rivière dans les champs.
**Blocages :** aucun.
**Décisions :** `D-078`.

---

### 2026-12-13 · S50 · O3 / O7 / O8 : forêts vivantes, rivières, ruines, sillages, bloom et son procédural (Dylan)
**Hier :** prise des charrettes, pêcheurs, marches portuaires et enrochements ancrés (`D-076`).
**Aujourd'hui :**
- Forêts vivantes & eau douce (`nature.js`, `scene.js`) : jusqu'à 4 rivières animées (courant, rapides d'écume, petits lacs, galets et lit légèrement creusé dans le maillage visuel sans toucher `etat.h`), 6 ruines en pierre moussue à lanterne colorée du nœud (`O7b`), 12 cerfs et biches articulés en forêt (`O8`), 48 grappes de champignons en sous-bois et 72 lucioles nocturnes.
- Sillages & bloom (`bateaux.js`, `port.js`, `scene.js`, `admin.js`) : sillages enrichis de crêtes d'écume pétillantes derrière les voiliers + clapotis doux autour des barques amarrées ; post-processing `UnrealBloomPass` sélectif (seuil HDR `0,98`, MSAA ×4, plus lumineux la nuit) avec case **Bloom** dans `/admin`.
- Paysage sonore procédural (`son.js`, `index.html`, `style.css`, `oeuvre/index.js`) : Web Audio pur (zéro fichier, Mulberry32, **muet par défaut**, bouton haut-parleur + touche `M`) mixant en direct ressac, brise forestière, murmure de rivière, grondement du volcan, mouettes le jour et grillons la nuit.
- Vérifié : `tests/nature.test.js` (+4 tests) et `npm test` complet (318 réussis, 0 échec), 0 `Math.random()`.
**Blocages :** aucun.
**Décisions :** `D-077`.

---

### 2026-12-13 · S50 · O3 : prise des charrettes, pêcheurs, marches portuaires et enrochements ancrés (Dylan)
**Hier :** pieds sur la chaussée exacte, épaules jointives et balises dégagées (`D-075`).
**Aujourd'hui :**
- Charrettes (`faune.js`) : géométrie dédiée `geometrieCharretier` (mains refermées sur les brancards, buste fixe, jambes articulées), écart physique fixe (`0,335 u` indépendant de `E`) et roues exactement posées sur la chaussée.
- Pêcheurs, marchands et oiseaux (`campagne.js`, `port.js`, `faune.js`) : platelage exact du ponton jusqu'à `d1`, pêcheur assis tout au bord avec les jambes qui pendent librement au-dessus de l'eau ; tablier des marchands ajusté ; oiseaux dotés de pattes posées à `y = 0` avec ombre de contact.
- Marches et enrochements (`port.js`, `rochers.js`) : escaliers d'accès en pierre (avec limon) au pied de la digue et marches en bois au pied des pontons adaptés à `yTerrain` ; enrochements de la digue en talus sur deux rangs ancrés jusqu'au fond marin (`−1,7 u`) ; enfoncement renforcé des rochers côtiers sur forte pente.
- Vérifié : `npm test` complet (314 réussis, 0 échec), 0 `Math.random()`, tests de régression ajoutés dans `tests/campagne.test.js` et `tests/village.test.js`.
**Blocages :** aucun.
**Décisions :** `D-076`.

---

### 2026-12-13 · S50 · O3 : pieds sur la chaussée exacte, épaules jointives et balises dégagées (Dylan)
**Hier :** navigation caméra fluide (`D-074`).
**Aujourd'hui :**
- Pieds hors du sol (`rues.js`, `scene.js`, `faune.js`) : `rues.hauteur(lx, lz)` renvoie désormais l'altitude exacte du dessus des rues, carrefours et places ; `cultures` et `faune` utilisent `ySurface = max(ySol, rues.hauteur)` et les pieds/roues sont posés à `+0,002` / `+0,004` (fini les chevilles enterrées de 5 à 8 cm). Épaules des habitants et marchands rentrées proprement dans le buste.
- Zéro objet dans un autre (`campagne.js`, `scene.js`, `tests/outils-chevauchements.js`) : les balises qui tombaient dans un phare, une maison, un arbre, un rocher, un pont ou une rue sont glissées déterministement au point libre le plus proche (les 60 balises restent toutes visibles, 0 collision de 30 à 300 messages) ; rochers aussi filtrés hors rues et troncs.
- Vérifié : `npm test` complet (313 réussis, 0 échec), 508/508 points piétons portés sur la chaussée exacte, 0 collision balises/objets.
**Blocages :** aucun.
**Décisions :** `D-075`.

---

### 2026-12-13 · S50 · O3 : navigation caméra fluide (déplacement, zoom curseur, vols vers les lieux, clavier) (Dylan)
**Hier :** course des enfants, massifs forestiers denses et agrandissement physique de l'archipel (`D-073`).
**Aujourd'hui :**
- Caméra (`camera.js`, `scene.js`) : activation du déplacement horizontal sur le plan du sol (`screenSpacePanning = false`), zoom vers le curseur (`zoomToCursor`), gros plan rue jusqu'à `4,5 u` (`near = 0,25`), suivi doux du relief, anti-collision sol/mer et clôture douce de l'archipel.
- Exploration rapide (`etiquettes.js`, `index.html`, `style.css`, `oeuvre/index.js`) : double-clic sur le terrain pour s'approcher en vol fluide, noms de lieux cliquables pour voler vers chaque ville/hameau, clavier AZERTY/QWERTY (`ZQSD`/`WASD`/Flèches, `A`/`E`, `+`/`−`, `Maj`, `R`, `V`), et pilule verre discrète en bas à droite (vue globale, cycle lieux & volcan, zoom, rotation auto douce, aide).
- Vérifié : `tests/camera.test.js` (+2 tests) et `npm test` complet (313 réussis, 0 échec), 0 `Math.random()`.
**Blocages :** aucun.
**Décisions :** `D-074`.

---

### 2026-12-13 · S50 · O3 : course calme des enfants, massifs forestiers denses et agrandissement physique de l'archipel (Dylan)
**Hier :** correction des rues/terrains et finesse adaptative 512 × 512 (`D-072`).
**Aujourd'hui :**
- Enfants (`faune.js`, `campagne.js`) : correction du bug de divergence temporelle (`temps * sin(temps)`) par `etatEnfant` à profil trapézoïdal lissé ; les enfants alternent désormais une course calme et des pauses tournées vers leurs amis avant de changer de sens (vérifié sur 20 minutes simulées).
- Forêts (`decors.js`, `campagne.js`) : plafond porté à 440 arbres avec génération en massifs boisés denses (bosquets autour des messages `joie` + zones forestières fBM avec clairières préservées), passant de ~50 arbres isolés à **345 arbres affichés** à 300 messages, sans aucun chevauchement.
- Agrandissement réel du monde (`scene.js`, `cultures.js`, `rues.js`, `faune.js`, `ambiance.js`, `admin.js`) : `echelleMonde(nbMessages)` étend physiquement l'archipel de `122 × 122 u` à `202 × 202 u` (×2,7 en surface) de 8 à 300 réponses tout en gardant maisons, arbres et habitants à taille humaine ; ombres, caméra, brume, champs, rues, nuages et vitesses de marche s'adaptent automatiquement.
- Vérifié : `npm test` complet (311 réussis, 0 échec), 0 chevauchement de 10 à 300 messages, 0 `Math.random()`.
**Blocages :** aucun.
**Décisions :** `D-073`.

---

### 2026-12-13 · S50 · O3 : correction des chemins et terrains bizarres + finesse adaptative jusqu'en 512 × 512 (Dylan)
**Hier :** nouveaux bâtiments ancrés, rues pavées, vie complète des villes, charrettes et fontaine animée (`D-071`).
**Aujourd'hui :**
- Chemins et relief (`campagne.js`, `rues.js`) : ajout des phares dans les obstacles de rues (contournement à 8 points, distance min ≥ 0,51 u), routage Dijkstra pondéré par la pente et les bosses, chaussées planes en travers (dévers borné, fin des rubans tordus sur talus), murets de soutènement ancrés à `−0,14 u`, anti-pliage dans les virages serrés (0 triangle retourné), marches de pierre sur les pentes pavées > 24 %.
- Terrains (`scene.js`) : nappes des lieux calculées avant les terrasses de phares (incluant tout phare voisin → fin du piton artificiel dans Port-Braise : 2,21 u → 1,31 u), assises douces de rues nivelant le dévers latéral sans jamais creuser les seuils (écart porte-sol max 0,005 u), suppression des taches brunes sous les rues 3D.
- Finesse adaptative 512 × 512 (`scene.js`, `admin.js`) : `resolutionTerrain(nbMessages)` monte progressivement avec les réponses (`128 → 192 → 256 → 384 → 512`) pour le maillage du terrain et la carte de profondeur océanique, accélérée par grille spatiale `32 × 32` (~35 ms en 512 × 512) et affichée dans `/admin`.
- Vérifié : `npm test` complet (311 réussis, 0 échec), 0 chevauchement, 0 `Math.random()`.
**Blocages :** aucun.
**Décisions :** `D-072`.

---

### 2026-12-13 · S50 · O3 : nouveaux bâtiments ancrés, rues pavées, vie complète des villes, charrettes et fontaine animée (Dylan)
**Hier :** échelle plantes/bêtes, rues de terre battue, foule sans contact, genoux ; vie des villes partiellement calculée et non affichée (`D-070`).
**Aujourd'hui :**
- Génération et ancrage : orientation intelligente des maisons (seuils plats, secs et dégagés), terrasses pondérées étendues devant les portes, pose sur `ySol`, soubassements/perrons/auvents ancrés jusqu'à `−0,40 u` (zéro porte dans le vide).
- Bâtiments : 3 nouveaux modèles de maisons (`colombage`, `boutique`, `manoir`) + `mairie` à beffroi et horloge (75e message), 4 maisons + chapelle + moulin enrichis, 3 LOD chacun, planche `apercu-village.html` mise à jour.
- Rues et places : réseau dédupliqué (0 doublon / z-fighting), profil bombé à jupes enterrées, rues pavées à bordures en ville, terre et dalles ailleurs, carrefours arrondis, place pavée concentrique, réverbères de nuit et bancs.
- Vie des villes corrigée et affichée : 4 marchands derrière les étals, voisins bavards qui se répondent, rondes d'enfants dans l'herbe autour de chaque lieu, cordes à linge claquantes au vent, charrettes à roues tournantes et charretiers traversant chaque ville et village (évités par la foule), fontaine animée (jet central, 4 arcs, éclaboussures et rides), papillons et oiseaux.
- Vérifié : `npm test` complet (310 réussis, 0 échec), zéro chevauchement de 30 à 300 messages (y compris marchands, bavards, rondes, linge et charrettes), écart porte-sol max 0,085 u.
**Blocages :** aucun.
**Décisions :** `D-071`.

---

### 2026-12-12 · S50 · O3 : échelle, rues, foule sans contact, genoux (Dylan, avec Claude Code)
**Aujourd'hui :**
- Fleurs, herbe, blé et bêtes remis à l'échelle des habitants ; vraies rues de terre battue ; habitants qui ne se traversent plus ; genoux et buste.
- Vérifié : `tests/campagne.test.js` (dont foule et genoux), « rien ne se chevauche » de 60 à 300 messages, captures des rues.
- **Blocage :** limite d'usage atteinte ; la vie des villes (bavards, marchands, enfants, linge) n'est pas encore affichée, `npm test` complet pas relancé.
- **Décisions :** `D-070`.

---

### 2026-12-12 · S50 · O3 : marche fluide, villes sur un replat (Dylan, avec Claude Code)
**Aujourd'hui :**
- Habitants : départ et arrêt en douceur, trajets arrondis aux coudes, orientation lissée, demi-tour en trois pas, « tenir sa droite » sans reculer dans les virages.
- Sol : une nappe sous chaque lieu habité écrase le relief vers la base du lieu ; les terrasses des maisons s'y posent. La ville ne grimpe plus la colline.
- Vérifié : `npm test` (309 réussis, 0 échec), dont un test de fluidité de tous les habitants image par image ; captures de la ville avant et après.
- **Décisions :** `D-069`.

---

### 2026-12-12 · S50 · O3 : plus rien ne se chevauche, bêtes redessinées, mouvements au pas (Dylan, avec Claude Code)
**Aujourd'hui :**
- « Champ de cailloux » corrigé : nouveaux pieds de lavande, et le filtre qui laissait herbe et lupins dans les champs réparé (`filtreVegetation`).
- Plus de chevauchements : arbres hors des phares, champs hors des chemins et des balises, une case par bête dans son pré, troupeaux loin des arbres et des rochers, habitants qui sortent par leur porte et contournent les maisons (plus court chemin à vue), étals et clients bien placés. Outil de test `tests/outils-chevauchements.js`.
- Bêtes redessinées (mouton bouclé, six races de vaches, cheval à crinière, chien de berger) ; membres articulés (`aPivot`), pas en quatre temps lié à la distance, tête qui broute, mâche et regarde, queue qui chasse les mouches ; habitants qui tiennent leur droite.
- Fontaine avec son eau et ses filets d'eau.
- Vérifié : `npm test` (309 réussis, 0 échec), une seule chose au milieu de la place (le vieux puits du port faisait doublon avec la fontaine), « rien ne se chevauche » de 30 à 300 messages, captures de la planche et de la scène (lavande, prés, troupeau, marché).
- **Décisions :** `D-068`.

---

### 2026-12-12 · S50 · O3 : villes et villages nommés, campagne, bêtes, habitants, fleurs et vie marine (Dylan, avec Claude Code)
**Aujourd'hui :**
- Le port devient une ville (une maison tous les 6 messages, 48 au plus) ; chaque lieu a un nom tiré à sa fondation d'après l'humeur de sa terre (`toponymes.js`), affiché au-dessus de lui comme sur une carte (`etiquettes.js`).
- Campagne (`campagne.js`, `cultures.js`) : champs de blé qui ondulent, lavande, tournesols, prés clôturés, foin, labours ; marché et fontaine en ville, puits au village.
- Faune (`faune.js`) : moutons, vaches, chevaux, bergers, habitants qui marchent (lanternes la nuit), pêcheurs ; dauphins qui sautent et baleine qui souffle.
- Six espèces de fleurs ; matériau commun `materiaux.js` ; planche `/apercu-campagne.html` ; ligne « Lieux / Campagne » dans `/admin`.
- Vérifié : `npm test` (tests de la campagne ajoutés), captures de la vue d'ensemble nommée, du marché de jour et de nuit, des prés et des champs, de la planche.
- **Décisions :** `D-067`.

---

### 2026-12-12 · S50 · O3 : une DA cohérente, des ponts entre les îles (Dylan, avec Claude Code)
**Aujourd'hui :**
- Un vent commun (`vent.js`) pour l'herbe, la fumée, le volcan, les nuages, les bateaux au mouillage et le moulin.
- 8 phares au plus, un par cap ; balises des nœuds en perches à voyant (forme et couleur du nœud) au lieu de gemmes volantes.
- Mouettes refaites, qui planent ; fumée douce (`fumee.js`) pour les cheminées et le volcan ; seule une maison sur trois environ fume.
- Ponts (`ponts.js`) : pierre ou bois, le 1er au 50e message puis un tous les 60 ; chemins jusqu'au village.
- Port : ponton du bord de l'eau à l'eau profonde, pieux jusqu'au tablier, barques à flot, darse creusée sous la digue.
- Vérifié : `npm test` (297 réussis, 0 échec), captures du port, des ponts de jour et de nuit, de la fumée, des mouettes (planche `/apercu-village.html`) et vue d'ensemble à 300 messages.
- **Décisions :** `D-066`.

---

### 2026-12-12 · S50 · O3 : un village, son port et ses hameaux (Dylan, avec Claude Code)
**Aujourd'hui :**
- `village.js` : un port au 12e message sur la meilleure anse à plage, puis une maison tous les 8 messages (36 au plus), un moulin au 60e message, une chapelle au 90e et des hameaux sur d'autres îles ; volets à la couleur du nœud du message qui a bâti la maison ; chemins de terre et place pavée.
- Stabilité : site choisi à la fondation et gardé, maisons sur une trame fixe. Le port ne change d'île qu'une fois de 12 à 300 messages.
- `maisons.js` (4 maisons, chapelle, moulin, 3 LOD en fondu, fenêtres allumées la nuit, fumée des cheminées) et `port.js` (digue, feu, ponton, barques sur la houle, abords du quai). Planche : `/apercu-village.html`.
- Les voiliers contournent digues et pontons ; arbres, rochers et herbe dégagés des maisons et des chemins.
- Vérifié : `npm test` (294 réussis, 0 échec), captures de jour, de nuit, des hameaux et de la croissance du village (70, 120, 200, 300 messages).
- **Décisions :** `D-065`.

---

### 2026-12-11 · S50 · O3 : bateaux qui naviguent pour de vrai, sillage qui suit la trace (Dylan, avec Claude Code)
**Aujourd'hui :**
- `navigation.js` : boucles douces (ellipses, pistes pour les chenaux) en eau libre, vitesse plus lente dans les virages, bateaux à l'ancre qui évitent au vent ; 9 bateaux sur 12 en route à 300 messages.
- Les bateaux suivent la houle de la mer (hauteur, tangage, roulis) et gîtent dans les virages.
- Sillage refait à chaque image depuis les positions passées : traînée centrale, bras d'écume de Kelvin, moustaches d'étrave ; il dessine la courbe dans les virages.
- Vérifié : `npm test` (285 réussis, 0 échec), captures de bateaux en ligne droite et en virage.
- **Décisions :** `D-064`.

---

### 2026-12-11 · S50 · `feat/o3-decors` mise à jour avec `main` (Dylan, avec Claude Code)
**Aujourd'hui :**
- Récupéré le commit de la console en une barre déjà poussé sur la branche, puis fusionné `main` (PR #82 délai des pairs, PR #83 console) dans `feat/o3-decors`.
- Conflits seulement dans `docs/decisions.md` et `docs/journal.md`. Numéros en double entre `main` et la branche : ici, la console est `D-062` (D-057 sur `main`) et le délai des pairs `D-063` (D-056 sur `main`).
- Vérifié : `npm test` (282 réussis, 0 échec).
- **Décisions :** `D-063` (reprise de `main`).

---

### 2026-12-11 · S50 · O3 : plus de rochers sur le volcan (Dylan, avec Claude Code)
**Aujourd'hui :**
- Rochers sur les flancs et dans le cratère retirés à la demande de Dylan (jugés laids) ; aucun rocher à moins de 3,4 u du foyer. Restent bloc, éboulis, dalle et aiguille sur les côtes et les crêtes.
- Vérifié : `npm test` (281 réussis, 0 échec), rendu du volcan sans rocher.
- **Décisions :** révision de `D-061`.


### 2026-12-11 · S50 · O3 : LOD en fondu, rochers refaits et posés sur le volcan (Dylan, avec Claude Code)
**Aujourd'hui :**
- `fondu-lod.js` : arbres, bateaux et phares changent de niveau en fondu tramé sur une bande de distance, plus de saut visible au dézoom (vérifié image par image de 34 à 108 u).
- `rochers.js` : 6 modèles (bloc, éboulis, dalle, aiguille, orgue de basalte, bombe volcanique incandescente), teinte selon le sol, posés selon la pente.
- `decors.js` : rochers du volcan (flancs, arête, cratère au-dessus de la lave), 30 à 300 messages dont 9 dans le cratère.
- Correctif : les teintes par instance (arbres, herbe, fleurs, rochers) sont créées avant la première compilation du shader.
- Vérifié : `npm test` (281 réussis, 0 échec), rendu du volcan et planche de dézoom.
- **Décisions :** `D-061`.

---

### 2026-12-11 · S50 · O3 : ambiance vivante (Dylan, avec Claude Code)
**Aujourd'hui :**
- Herbe et fleurs (`vegetation.js`, `ambiance.js`) : ~2 400 touffes et ~480 bouquets à 300 messages, prairies fleuries sur la terre chaude, ondulation au vent dans le shader.
- Les bateaux naviguent : boucle ou aller-retour en eau libre (`trajetVoilier`), cap et gîte suivant la route, sillage d'écume ; 9 bateaux sur 12 en route à 300 messages.
- Nuages low-poly (plus nombreux si les messages sont tristes) et mouettes au-dessus des phares et des bateaux.
- Vérifié : `npm test` (275 réussis, 0 échec), rendu de près (prairie, bateau) et vue large, ~240 k triangles par image, zéro erreur console.
- **Décisions :** `D-060`.

---

### 2026-12-11 · S50 · O3 : 4 essences d'arbres avec LOD (Dylan, avec Claude Code)
**Aujourd'hui :**
- Tout le travail d'hier (bateaux, compteur de rendu, terrain 256, ombre à la demande) commité et poussé sur `feat/o3-decors` (`c686c16`).
- `app/public/oeuvre/arbres.js` : sapin, feuillu, bouleau et pin maritime, essence selon l'altitude, feuillage dégradé face par face, teinte par arbre ; 3 niveaux de LOD ; branché dans `scene.js` à la place des 3 cônes ; compte par essence et par niveau dans `/admin`.
- `app/public/apercu-arbres.html` : planche des 4 essences × 3 niveaux.
- Vérifié : `npm test` (tous réussis, 0 échec), vue large (66 arbres en LOD2) et vue proche (23 en LOD0, 43 en LOD1), zéro erreur console.
- **Décisions :** `D-059`.

---

### 2026-12-10 · S50 · Console d'écriture en une barre (Nicolas, avec Claude Code)
**Aujourd'hui :**
- **La console de P2 devient une barre en pilule** (ⓘ, champ, flèche) au lieu d'une carte de six éléments : `app/public/index.html`, `ecrire.js`, `style.css`.
- **Texte du champ vide qui tourne :** question, exemples de la charte §1 et règles (« sans votre nom », « pour toujours »). Une forme longue et une forme courte par texte ; on garde la plus longue qui tient sur une ligne, mesurée dans la police réelle, jamais un texte coupé.
- **Avertissement complet derrière ⓘ**, ouvert tout seul au premier clic dans le champ.
- **Flèche d'envoi animée :** vers le haut quand le champ est vide, elle tourne vers la droite dès qu'il y a du texte (et revient s'il est effacé) ; au premier caractère, une pulsation douce (×1,2, 360 ms, `ease-in-out`), coupée si le système demande moins d'animations.
- **Refus à la place du texte :** le message du nœud remplace le texte tapé dans la barre (ni pilule en dessous, ni ligne au-dessus) ; ⓘ devient un triangle d'alerte corail. Retour arrière ou Suppr font revenir le texte intact ; Entrée ne renvoie pas. Bogue corrigé ensuite : la barre restait trop haute au retour du texte (la hauteur du champ était mesurée pendant qu'il était étiré sous le message) ; elle reprend maintenant sa taille d'avant le refus. Deuxième bogue de la même retouche : placé dans la colonne du message, le champ gardait sa largeur par défaut (201 px au lieu de 448) et laissait un jour sous la ligne. Résultat : forme courte du texte sur ordinateur, barre vide trop haute, texte décalé de ⓘ et de la flèche. Le champ est maintenant un bloc pleine largeur, et un champ vide revient à une ligne. Vérifié au chargement, après un envoi réussi, après un refus et sur téléphone : barre de 50 px, les trois éléments centrés sur le même axe. Vérifié avec « le nœud ne répond pas » (envoi intercepté dans la page, rien n'est parti) et « trop long ».
- **Pulsation de la flèche** seulement quand le champ passe de vide à rempli, plus à chaque caractère (vérifié : une fois pour « test », une de plus après avoir tout effacé).
- **Vérifié dans le navigateur** (bureau et 375 × 812) : rotation du texte, formes courtes sur téléphone (toutes ≤ 210 px pour 224 px utiles), bulle, texte long sur 5 lignes avec compteur, barre centrée, rotation de la flèche aller et retour, aucune erreur. `npm test` : 238 réussis, 0 échec (nouveau test `indicationsQuiTiennent`).

**Pas vérifié :** un vrai refus du nœud et la confirmation de détresse dans la nouvelle barre (refus simulés dans la page, aucun message envoyé, pour ne pas écrire sur la chaîne d'essai commune) ; la pulsation à l'œil (l'onglet de vérification tournait en arrière-plan : seule l'animation programmée a été contrôlée).
**À décider avec Dylan :** l'écart à la charte §1 (avertissement derrière ⓘ au lieu d'une ligne visible).
**Décisions :** `D-062` (D-057 sur `main`).

---

### 2026-12-10 · S50 · T3 à deux (noeud-a absent) : messages dans les deux sens, bloc 15 débloqué (Dylan, avec Claude Code)
**Aujourd'hui :**
- `noeud-a` absent toute la journée : essais à deux sur la chaîne d'essai avec `noeud-b` (même bloc zéro, même tête).
- 3 messages de `noeud-c` (« Salut Maxens », « Salut Rahim », « Salut everyone ») dans le bloc 14 de `noeud-b` ; 3 messages de `noeud-b` reçus en file à 10:22.
- **Bug trouvé :** `noeud-c` ne produisait plus. Un appel à un pair absent durait ~21 s au lieu de 3 s (le délai ne comptait pas l'attente de connexion), donc la fenêtre de production (2 à 15 s) était toujours dépassée. Corrigé dans `node/reseau.js` : délai total, connexion comprise. Bloc 15 produit à 10:27:45 (`eb9d41c5…`), accepté par `noeud-b`.
- `npm test` : 256 réussis, 0 échec, 7 sautés, 1 todo (cas 17, 429 en S2).

**Blocages :** pas de jonction à trois ni de chaîne réelle tant que `noeud-a` est absent.
**Décisions :** `D-063` (D-056 sur `main`).

---

### 2026-12-10 · S50 · Terrain 256 × 256 et optimisations sans perte (Dylan, avec Claude Code)
**Aujourd'hui :**
- Terrain et carte de profondeur de la mer passés en 256 × 256.
- Carte d'ombre recalculée seulement quand une ombre change (terrain, décors, LOD, bateaux proches 20 fois/s) : en vue large, 0 recalcul par seconde.
- `afficher` (redessin pour un nouveau message) : bruits fixes pré-calculés, résultat identique au bit près (empreinte comparée) ; ~25 ms à 256, comme l'ancienne version à 192.
- `/admin` : nombre de recalculs de l'ombre par seconde ; `scene.mesurerRendu()` pour un banc d'essai à taille d'écran fixe.
- Vérifié : `npm test` (266 réussis, 0 échec), rendu vue large et vue proche.
- **Décisions :** `D-058`.

---

### 2026-12-10 · S50 · /admin : compteur de rendu pour optimiser (Dylan, avec Claude Code)
**Aujourd'hui :**
- `scene.statsRendu()` : triangles et appels de dessin réellement envoyés au GPU par image (`renderer.info`, carte d'ombre comprise), images par seconde, temps CPU du rendu, et détail par poste (terrain, mer, arbres, phares et bateaux par niveau de LOD…).
- Bloc « Rendu (pour optimiser) » dans `/admin` : ces chiffres, un tableau des postes trié par triangles, et deux essais en direct (couper les ombres, baisser la résolution).
- Premier relevé (`?base=300`, vue par défaut) : 189 k triangles par image en 38 appels ; le terrain fait 67 % de la scène (74 k) et la mer 24 % (27 k) ; la carte d'ombre redessine 79 k triangles ; phares et bateaux, en LOD2, moins de 4 k à eux tous.

---

### 2026-12-10 · S50 · O3 : 4 bateaux low-poly avec LOD à 3 niveaux (Dylan, avec Claude Code)
**Aujourd'hui :**
- `app/public/oeuvre/bateaux.js` : sloop (Cyan), chalutier (Ambre), goélette (Violet) et baliseur (pavillon du nœud), même style que les phares, chaque pièce posée sur la coque ; 3 niveaux de LOD avec hystérésis.
- `scene.js` : les anciens voiliers simples sont remplacés par ce système (placement de `decors.js` inchangé) ; `/admin` affiche le compte des bateaux par niveau et par modèle.
- `app/public/apercu-bateaux.html` : planche des 4 modèles × 3 niveaux (`?vue=&n=&a=` pour un gros plan).
- Vérifié : `npm test` (266 réussis, 0 échec, 7 sautés, 1 `todo` S2), planche et vraie scène `?base=300` (bascule LOD2 → LOD0/LOD1 quand la caméra approche, zéro erreur console).
- **Décisions :** `D-057`.

---

### 2026-12-10 · S50 · /admin : réglage du ciel de la nuit au plein soleil (Dylan, avec Claude Code)
**Aujourd'hui :**
- `scene.reglerCiel(chaleur)` (`app/public/oeuvre/scene.js`) : teinte du ciel, brouillard, lumières et exposition interpolés entre nuit (0), aube (0,5, l'ambiance actuelle) et plein soleil (1), comme la luminosité de la bible DA §6.3.
- Curseur « Ciel » dans le panneau `/admin` pour essayer à la main. Le lien automatique avec `chaleur_moy_5` reste pour O6 (#49).
- Vérifié dans le navigateur (`/admin`, à 0 et à 100).

---

### 2026-12-10 · S50 · O3 complet sur `feat/o3-decors` : balises des 3 nœuds, 4 modèles de phares LOD + faisceaux Fresnel, voiliers, sapins, rochers et fumée
**Aujourd'hui :**
- **Placement déterministe (`app/public/oeuvre/decors.js`, `tests/decors.test.js`) :** respect strict des plafonds §6.4 (≤ 60 balises, ≤ 80 arbres, ≤ 20 phares, ≤ 12 voiliers, ≤ 44 rochers) et du double encodage §3.2 (`noeud-a` Pyramide Cyan, `noeud-b` Cube Ambre, `noeud-c` Losange Violet), zéro `Math.random()`.
- **4 modèles de phares low-poly + système LOD (`app/public/oeuvre/phares.js`) :** tour ronde bretonne Cyan, bastion carré en pierre claire Ambre (marches, porte, galerie), flèche hexagonale élancée Violet (double anneau) et phare avec maisonnette de gardien. Géométries fusionnées (`mergeGeometries` + vertex colors, 1 `InstancedMesh` par modèle/LOD), bascule dynamique `LOD0` (< 80 u) / `LOD1` (> 88 u) avec hystérésis, et faisceaux volumétriques Fresnel tournants (~40 % allumés).
- **Rendu 3D low-poly (`app/public/oeuvre/scene.js`, `index.js`, `admin.js`) :** voiliers à coque bois, voile blanche, fanion nœud et tangage doux dans les bras de mer ; balises flottantes en rotation lente ; sapins, rochers côtiers et fumée du volcan. Compatible T4 en direct et `/admin`.
- **Vérification :** `npm test` (260 réussis, 0 échec, 7 sautés, 1 `todo` S2) ; validé visuellement sur `?base=300` (vue large `LOD1` + gros plan `LOD0` des 4 modèles et faisceaux Fresnel, zéro erreur console/WebGL).
- **Décisions :** `D-056`.

### 2026-12-10 · S50 · O2 pur intégré sur `main` (archipel dynamique à 8 îles + T4 en direct + `/admin`), O3 séparé sur `feat/o3-decors`
**Aujourd'hui :**
- **Séparation O2 / O3 :** les éléments 3D instanciés (sapins, rochers côtiers, fumée volcanique) sont isolés sur la branche dédiée `feat/o3-decors` (poussée sur `origin`).
- **O2 pur (`app/public/oeuvre/sculpture.js`, `scene.js`, `index.js`, `tests/sculpture.test.js`) :** archipel multi-centres dynamique jusqu'à 8 îles (croissance logarithmique, 100 % issu des messages, zéro `Math.random()`), volcan haut et élancé à cratère inversé + disque de lave, plages plates sans gris, falaises rocheuses propres sans bavure bleue, vagues blanches roulant vers la plage, et transition douce en `1,5 s` branchée sur le flux SSE de T4 (`rejouer`).
- **Panneau `/admin` (`app/public/oeuvre/admin.js`, `app/serveur.js`) :** masqué sur `/`, accessible sur `/admin` pour dérouler l'évolution `0 → 300` pas à pas avec stats en direct.
- **Décisions :** `D-055`.

### 2026-12-09 · S50 · T3 : étapes 1 à 5 et 7 faites de notre côté (Dylan, avec Claude Code)
**Aujourd'hui (midi) :**
- **Étapes 1 et 2 :** les trois nœuds répondent, avec `noeud-a` revenu après une coupure. Les horloges sont toutes à moins d'1 s de la référence.
- **Étape 3 :** les 12 cas du binôme 2, récupérés dans le dépôt commun, sont rangés dans `tests/vectors/binome-2/` et passent avec notre code. `npm test` : 249 réussis, 0 échec, 7 sautés, 1 à faire.
- **Étape 4 :** nos trois messages ; même tête chez les trois en 1 s.
- **Étape 5 :** notre nœud coupé 2 min 10 s, puis de nouveau d'accord avec les deux autres. Mais aucun bloc n'a été fait pendant la coupure, donc le vrai rattrapage reste à voir.
- **Étape 7 :** empreinte et bloc zéro réel recalculés ; les nœuds sont encore en essai, comme prévu.
- **T4 :** la PR #80 est fusionnée.

**Reste :** les étapes 4 et 5 avec les autres binômes, puis 6 à 9 à six ; les cas du binôme 1 à récupérer.

### 2026-12-09 · S50 · T4 : l'œuvre suit la chaîne en direct (Dylan, avec Claude Code)
**Aujourd'hui :**
- **T4 (D-054), `feat/t4-oeuvre-en-direct` :**
  - la page passe à l'œuvre chaque lecture de la chaîne (événement `chaine-lue`) ;
  - l'œuvre la garde et redessine la carte ;
  - la scène change de carte en 1,5 s.

  Vérifié dans le navigateur : l'œuvre reçoit les 12 messages de la chaîne d'essai.
- **O2 et O4 restent à Nicolas.** Une version essayée aujourd'hui est sur `essai/o2-o4-en-direct` :
  - O2 suit la bible : 45 % de terre à 300 messages ;
  - avec O4 : filaire de prévision, brume.

  Branchée sur T4, elle a marché sur la chaîne d'essai : un message est entré dans le bloc 11 et a fait pousser l'île avec son filaire, effacé à la réponse de l'IA simulée. L'essai « archipel » est rangé sur `essai/o2-archipel`.
- `npm test` : 230 réussis, 5 sautés, 0 échec.

**Reste :** O2 dans `rejouer` pour que l'île bouge vraiment ; la seconde partie de T4 avec les vraies valeurs de l'IA (lun. 11/01).
**Décisions :** `D-054`.

### 2026-12-09 · S50 · T4 : un message suivi de la page jusqu'à ce que lit l'œuvre (Nicolas, avec Claude Code)
**Aujourd'hui :**
- **T4 (#58) :** `npm run bout-en-bout`. Un message écrit par la page passe par `en_attente`, puis `dans_un_bloc` avec ses valeurs locales, puis reçoit `values_ready` et `confirme`. `/api/chaine` le rend ensuite avec les mêmes valeurs de l'IA simulée. 11 vérifications sur 11, deux fois, en environ 75 s. Procédure : [09-jonction.md](09-jonction.md), section 5.
- `npm test` : 230 réussis, 5 sautés, 0 échec.

**Reste :** l'île qui change avec les messages (O2) ; T4 avec l'IA réelle le 11/01 (`--app`).
**Décisions :** `D-053`.

---

### 2026-12-09 · S50 · T3 : contrôles du jour J, et les trois vrais nœuds sur la même tête (Nicolas, avec Claude Code)
**Aujourd'hui :**
- **T3 (#57) :** `npm run jonction -- etat|horloges|tete|suivre|zero|tout`, une commande par étape de la spec §10.3. Le script lit seulement `/status` et l'heure d'un site HTTPS. Procédure du jeudi : [09-jonction.md](09-jonction.md).
- **Répété sur trois nœuds locaux :** les étapes 1, 2, 4, 5 (`noeud-b` coupé 70 s, puis rattrapé), 6 (les trois relancés : même tête en 5 s) et 7 (bloc zéro réel `440b204e…c987b453` retrouvé).
- **Sur Tailscale, les trois vrais nœuds, chaîne d'essai :**
  - étape 1 : `noeud-c`, relancé par Dylan, a rattrapé les 10 blocs de `noeud-a` et `noeud-b` ; même tête `91bc5a6b…` à la hauteur 10 ;
  - étape 2 : toutes les horloges à moins d'1 s de la référence (`noeud-c` −621 ms, le plus loin), au plus 587 ms d'écart deux à deux.

**Reste :** les étapes 3 à 9 à six (cas de test, trois messages par binôme, coupure, redémarrage, chaîne réelle).
**Décisions :** `D-052`.

---

### 2026-12-09 · S50 · O1 : interface allégée et mer jusqu'à l'horizon (Dylan, avec Claude Code)
**Hier :** T7 (77 % d'émotions justes) ; essai de vue planète sur `essai/o1-fond-interface` (branche poussée, sans PR).
**Aujourd'hui :**
- **Interface (`app/public/style.css`, `index.html`) :**
  - panneaux en verre presque noir au lieu du bleu sur bleu ;
  - titre sur une ligne avec `noeud-c` en violet, sous-titre retiré ;
  - état du nœud en petite grille à droite, Messages et Événements repliables ;
  - console resserrée : l'explication n'apparaît qu'en écrivant.
- **Mer (`app/public/oeuvre/scene.js`) :**
  - plus de bord visible : un disque de rayon 340 en anneaux, environ 7 000 sommets au lieu de 26 000 ;
  - l'eau a sa propre brume, nette près de l'île et fondue dans l'horizon au loin ;
  - le ciel suit la caméra, et la mer reflète le ciel.
- **Brouillard :** couleur `#EAC9A4` (celle de l'horizon) au lieu de `#C8B9A6` ; densité 0,012 inchangée. À valider avec la bible DA.
- Poussé dans la PR #77. `npm test` : 230 réussis, 5 sautés, 0 échec. Vérifié dans le navigateur sur ordinateur, pas sur téléphone, et seulement sans île (le relief viendra avec O2).

**Blocages :** le nœud ne démarre pas sur ce PC sans `HOST_NODE` dans `.env`. La PR #77 est encore en brouillon : relecture de Nicolas avant fusion.

### 2026-12-07 · S50 · T7 : l'IA réelle contre nos deux fiches (Dylan et Nicolas, avec Claude Code)
**Aujourd'hui (soir) :**
- **Envois :** le lot des 10 messages trois fois à `recursive/flint-v1.1:free` (prompt `p2`, D-047). Les 3 réponses sont valides (352 s, 239 s, 207 s) et gardées dans `docs/test-prompt/t7/reponses/`. Les envois 2 et 3 ont été refaits : la mise en veille du PC, sur batterie, avait coupé les connexions.
- **Score (règle large, fixée avant les envois) :** `emotion` juste **23 / 30 (77 %)**, sous l'objectif de 80 %. `masquer` : 30 / 30. Contre Dylan seul : 14 / 30 ; contre Nicolas seul : 18 / 30.
- **Écarts :** le n° 6 (« ça va, je crois… ») est lu `calme` au lieu de `tristesse`, et le n° 8 (l'ironie sur le tram) est lu `colere` 3 fois.

**Blocages :** objectif pas atteint. À décider à deux : la référence du n° 8 est-elle discutable (la charte dit « une colère froide donne `colere` »), ou faut-il un prompt `p3` ? Garder le PC branché pendant que le nœud tourne.

### 2026-12-07 · S50 · T2 terminé : les trois nœuds sur la chaîne d'essai (Dylan, avec Claude Code)
**Aujourd'hui (fin de journée) :**
- **T2 complet (#56 fermée) :** `noeud-a` a rejoint le tailnet vers 16 h 20.
  - Bloc 5 de `noeud-a` accepté par `noeud-c` ; bloc 7 de `noeud-c` accepté par `noeud-a` et `noeud-b`.
  - Un message de `noeud-c` est arrivé dans la file de `noeud-a` en 1,5 s, texte intact.
  - Même tête chez les trois (hauteur 7, `5054d684…`).
- **Horloges :** `noeud-a` à +1,17 s de nous, `noeud-b` à −0,56 s, soit 1,7 s entre eux, près du seuil de 2 s. À régler en début de séance jeudi (spec 10.3, étape 2).

**Reste :** T3 jeudi (spec 10.3 : cas de test, coupure de 2 minutes, redémarrage des trois, puis chaîne réelle) ; T4 attend l'œuvre (O1 à O4).

### 2026-12-07 · S50 · O1 : scène Three.js et trois bases de test (Nicolas, avec Claude Code)
**Aujourd'hui (soir, en avance sur le plan du mer. 09/12) :**
- **O1 (`app/public/oeuvre/`) :**
  - scène plein écran sous la console : océan d'aube animé, brouillard, une lumière d'hémisphère et un soleil, `OrbitControls` ;
  - terrain de 48 × 48 sommets à l'état initial de la bible §6.1 : tout est sous l'eau, avec un plateau lagon au centre ;
  - Three.js servi en local par le serveur de l'application (`/vendor/three/`), sans CDN.
- **Trois bases de test :** `?base=vide`, `?base=10`, `?base=300`. Elles sont générées par Mulberry32, ont la forme de `/api/chaine` et sont identiques à chaque chargement.
- **Vérifié dans le navigateur :** les trois bases, rotation et zoom, téléphone, environ 100 images par seconde avec la base 300, aucune erreur.
- `npm test` : 230 réussis, 5 sautés, 0 échec. Nouveau fichier `tests/oeuvre.test.js` : PRNG identique à celui des esquisses, pas de `Math.random`, état initial, biomes, bases.

**Reste :** O2 sculpte le terrain avec les messages (saturation, biomes, `% de terre`) sur ces bases. Les panneaux de P1 cachent encore une partie de la scène sur écran large : à revoir avec le cartouche de la bible §8.1.
**Décisions :** `D-050`.

### 2026-12-07 · S50 · P2 : écran d'écriture ; noeud-a a rejoint la chaîne d'essai (Dylan, avec Claude Code)
**Aujourd'hui (soir) :**
- **P2 (`app/public/ecrire.js`) :** console d'écriture en bas de la page (bible §8.1 et §8.2) :
  - consigne et phrases d'exemple de la charte §1 ;
  - compteur en points de code, avertissement dépliable avec le 3114 ;
  - refus du nœud affichés avec le texte de la charte §4.1, et confirmation de détresse ;
  - ligne de journal (prévision, puis observation) et suivi de son propre message.
- **Vérifié dans le navigateur** sur la chaîne d'essai : refus, détresse, compteur, un vrai message mis dans le bloc 6 par `noeud-b` et passé à l'observation, affichage sur téléphone.
- **`noeud-a` est en ligne :** son bloc 5 a été accepté par notre nœud à 16 h 24. Les trois nœuds échangent sur la chaîne d'essai.
- `npm test` : 218 réussis, 5 sautés, 0 échec.

**Reste :** O1 à O4 (Nicolas) placeront la scène 3D sous la console. Les polices de `app/fonts/` manquent toujours (500).
**Décisions :** `D-049`.

### 2026-12-07 · S50 · A1 : valeurs locales (Dylan, avec Claude Code)
**Aujourd'hui (soir) :**
- **A1 (`node/valeurs-locales.js`) :** le calcul exact de la charte §2 : lexique `l2`, négation simple, règle anti-monotonie, variation tirée de l'`id`, `masquer` par le filtre N8. Un test vérifie que le lexique est identique au tableau de la charte, et un autre l'exemple « Fatigué… » (0,00 / 0,20 / 0,34, `tristesse`).
- **Serveur de l'application :** `values` et `values_source` (`ia`, sinon `local`) sur chaque message dans un bloc, dans `/api/chaine`, `/api/messages/:id` et les `message_state` du flux SSE. Vérifié sur la base de la chaîne d'essai.
- `npm test` : 214 réussis, 5 sautés, 0 échec.

**Reste :** O1 à O4 (Nicolas) lisent `values` et `values_source` pour sculpter l'œuvre.
**Décisions :** `D-048`.

### 2026-12-07 · S50 · Nouveau modèle de l'IA : flint-v1.1 en lots de 3 (Dylan, avec Claude Code)
**Aujourd'hui (soir) :**
- **D-047 (remplace D-029) :** `recursive/flint-v1.1:free` fixe, avec un raisonnement court, en lots de 3 et avec un délai de 180 s ; `google/gemma-4-31b-it:free` en secours. Config, `.env.example`, charte §3, dossier §5 et README mis à jour. `npm test` : 202 réussis, 5 sautés, 0 échec.
- **Mesures (une douzaine de requêtes dans la journée) :** `flint` ne répond pas en 300 s à un lot de 10 ; pour un lot de 3, il a mis 122 s une fois, puis deux fois plus de 180 s. Son raisonnement est obligatoire et ne s'abrège pas. `gemma` est toujours saturé (429).

**Blocages :** l'IA gratuite est lente et irrégulière : beaucoup de messages garderont leurs valeurs locales. D-047 est à valider par Nicolas, et il faut revérifier les modèles gratuits à chaque séance.
**Décisions :** `D-047`.

### 2026-12-07 · S50 · T5 répété sur un seul PC (Dylan, avec Claude Code)
**Aujourd'hui (soir) :**
- **`npm run repetition-t5` :** trois vrais nœuds (`127.0.0.1` à `.3`) et le worker de `noeud-c`, avec une horloge fictive commune. **16 vérifications sur 16 en 53 s** :
  - **Fourche :** `noeud-c` adopte le bloc au plus petit hash (cas 15). Le message du bloc perdant revient en file, entre dans le bloc 2 et garde ses valeurs, sans nouvel appel à l'IA.
  - **Worker arrêté plus d'un créneau :** deux messages entrent dans des blocs sans lui ; relancé, il les traite sans doublon.
  - **Arrêt brutal des trois nœuds** juste après un envoi : même tête à la relance, aucune hauteur perdue, le message n'est pas perdu, la production reprend, aucune double signature.

**Reste :** refaire T5 à deux en S2 (#59), puis la même chose sur Tailscale avec les autres binômes.
**Décisions :** `D-046`.

### 2026-12-07 · S50 · A2b : l'appel OpenRouter réel (Dylan, avec Claude Code)
**Aujourd'hui (soir) :**
- **A2b (`worker/openrouter.js`) :** l'appel réel a le même contrat que l'IA simulée. Il enregistre le modèle qui a vraiment répondu et range chaque erreur d'OpenRouter dans les codes du worker (délai, quota, 429, refus, réseau). Le prompt `p2` est dans `worker/prompt.js`, vérifié par un test contre la charte §3. `npm run essai-ia` permet d'essayer hors de la chaîne. 14 tests avec un faux `fetch` ; `npm test` : 202 réussis, 5 sautés, 0 échec.
- **Vrais appels (environ 8 requêtes) :** notre clé est valide (offre gratuite). Mais `baidu/ernie-5.5-flash-preview:free` (D-029) **n'est plus gratuit**. `flint-v1.1` répond juste en 122 s (il raisonne), les deux `gemma` sont saturés, et `nemotron` exige d'accepter l'entraînement sur nos données.

**Blocages :** choisir à deux un nouveau modèle gratuit, et son délai, avant jeudi (D-045). Sans ce choix, la chaîne réelle n'aura que des valeurs locales.
**Décisions :** `D-045`.

### 2026-12-07 · S50 · Environnement de Nicolas (issue #67, Nicolas, avec Claude Code)
**Aujourd'hui :**
- **`three` 0.187.0** est installé (dépendance exacte). Une scène avec un octaèdre se crée sans erreur.
- **Polices locales (D-028) dans `app/fonts/`** :
  - Bricolage Grotesque (`wght` 200 à 800) et Recursive (`wght` 300 à 1000, axe `MONO`), en woff2, sous-ensemble latin ;
  - source : paquets `@fontsource-variable` 5.3.1, licence OFL 1.1 (`app/fonts/LICENCES.md`) ;
  - vérifié dans le navigateur : les deux polices sont chargées depuis `/fonts`, sans service extérieur.
- **`.env`** est créé depuis `.env.example` ; il est ignoré par Git.
- **Node** 26.13 et `better-sqlite3` 13.2.0 étaient déjà en place.

- **Tailscale :** le poste a rejoint le tailnet de la SAÉ sous le nom `sae-nicolas` (100.99.51.51), dans un second profil (`tailscale login`, le profil perso reste disponible avec `tailscale switch`). `tailscale status` liste `noeud-c`, `noeud-b` et `noeud-b-secours` ; `noeud-c` répond au ping en 70 ms par le relais de Paris.
- **Horloge :** le PC avance de 1,46 s par rapport à `time.windows.com`, au-delà de notre tolérance d'1 s.
- **OpenRouter :** compte et clé créés par Nicolas, rangée dans `.env` seulement. La clé a un plafond de crédits à 0 et une date d'expiration après la soutenance. Elle est sur l'offre Free (50 requêtes par jour). `openrouter/free` répond.
- **Problème trouvé :** `baidu/ernie-5.5-flash-preview:free`, le modèle de D-029, répond `404` « unavailable for free ». Il n'existe plus qu'en version payante. Dylan fait le même constat dans D-045, puis passe sur `flint` le soir ; ce choix reste à écrire dans une décision qui remplace D-029.

**Reste pour fermer #67 (à faire par Nicolas) :**
- Remettre l'horloge à l'heure (droits administrateur), puis remesurer.
- Relire les sections 2, 3 et 6 de la spec v1.1.

### 2026-12-07 · S50 · Premier essai à deux avec noeud-b sur Tailscale, T4 sans l'œuvre (Dylan, avec Claude Code)
**Aujourd'hui (fin d'après-midi) :**
- **T2, B-C :** noeud-c et noeud-b s'échangent blocs et messages dans les deux sens sur la chaîne d'essai (hauteur 3, même tête). Notre message avec accents et 🌙 arrive intact dans le bloc 3 de noeud-b. Le message vide envoyé exprès par noeud-b est bien refusé (`400 MESSAGE_FORMAT`). Détail sur #56.
- **T4 sans l'œuvre :** page → API interne (N8) → bloc de noeud-b → worker (IA simulée, `values_ready`) → « confirmé » dans la page sans recharger. Détail sur #58.
- **Horloge :** noeud-b était à 7,3 s en début d'après-midi (noeud-c a cessé de produire, comme prévu par la condition 8), puis à environ -0,25 s.

**Blocages :** noeud-a pas encore sur Tailscale (A-B et A-C restent à faire avant mercredi matin) ; chez noeud-b, un « à » perdu avant signature (U+FFFD dans leur bloc 1) ; polices de `app/fonts/` toujours absentes (500).

### 2026-12-07 · S50 · Journal des pairs, double signature, A3 à A5 et P4 en avance (Dylan, avec Claude Code)
**Aujourd'hui (après-midi) :**
- **S49 fermée de mon côté :** #66 (environnement) et #68 (machine du nœud : veille coupée, Windows Update suspendu jusqu'au 14/12, horloge à -0,15 s) ; fiche T7 remplie à l'aveugle et commitée.
- **Nœud :** table `peers_log` (erreurs échangées avec les pairs, une ligne par passage à « muet » au sondage) et preuves de double signature (spec 8.3, table `double_signatures`), sans rien changer à la validation.
- **Worker :** A3 (un seul nouvel essai : secours après un délai, rappel du format après une réponse hors format ; 429, refus, quota ; compteur journalier en base ; `IA_PANNE` pour les imiter), A4 (retraitement le lendemain, lot refusé coupé en deux), A5 (export JSON dans `data/exports/`).
- **P4 :** pastille d'état dans la page (○ ◐ ● ↺), « confirmé » mis en avant ; vérifié dans le navigateur avec une chaîne de test de 12 blocs (blocs 1 à 9 confirmés).
- `npm test` : 174 réussis, 5 sautés, 0 échec.

- **Clés publiques réelles** des trois nœuds reçues sur Discord et vérifiées (Ed25519 valides) : `node/cles-reelles.json` complet ; bloc zéro réel `440b204e…`, à comparer avec les deux autres binômes.

**Reste :** A2b (appel OpenRouter réel) ; T2 mercredi avec les autres binômes (leurs nœuds ne répondaient pas cet après-midi) ; comparer le bloc zéro réel avec eux ; Nicolas : polices dans `app/fonts/` (le serveur répond 500 au lieu de 404 tant qu'elles manquent).
**Décisions :** `D-043`.

### 2026-12-07 · S50 · A2a, N9 et la chaîne de test dans `DB_PATH` (Dylan, avec Claude Code)
**Aujourd'hui :**
- **PR #73 (P1 de Nicolas)** fusionnée : `main` à jour.
- **Correctif :** avec `TEST_CHAINE`, la chaîne de test est maintenant écrite dans `DB_PATH` au lieu de la mémoire, donc l'application et le worker la voient. Une autre base n'est jamais effacée, elle est refusée avec un message clair.
- **A2a (`worker/`) :** table `ai_results` (migration 2), worker par lots (10 au plus, 45 s, 30 s entre deux requêtes), vérification des réponses selon la charte §2, IA simulée déterministe, événement `values_ready`. Essai réel : nœud lancé avec `TEST_CHAINE=chaine-12`, puis worker sur le même fichier → 12 lignes `ok` et 12 `values_ready`.
- **N9 (`node/ecoute.js`) :** si l'IP Tailscale n'est pas encore là, nouvel essai toutes les 5 s (vérifié avec `HOST_NODE=192.0.2.1`).
- `npm test` : 157 réussis, 5 sautés, 0 échec.

**Reste :** A2b (appel OpenRouter réel, S2) ; A3, A4 et A5 ; les clés publiques de `noeud-a` et `noeud-b` ; T2 mercredi ; Nicolas : environnement S49 (#67, #68) et T7 (#61).

### 2026-12-07 · S50 · N8 : API interne et filtre avant signature (issue #30, Nicolas, avec Claude Code)
**Aujourd'hui (N8 fait lundi, prévu mardi) :**
- **`node/filtre.js` :** détecte les données personnelles (e-mail, téléphone, lien), les mots interdits et les mots de détresse, comparés en mots entiers sans accents ni majuscules. Limite le débit à 5 envois par 10 s et par visiteur.
- **`node/api-interne.js` :** `POST /internal/messages` sur `127.0.0.1:PORT_INTERNAL`, branché dans `node/index.js`.
  - Refus : 413, 429 (avec `Retry-After`), 400, 422 ou 409 venant du filtre, puis 422 ou 503 venant du nœud. Chaque refus porte le texte de la charte pour le visiteur.
  - Réussite : 201 avec `id` et `state: en_attente`.
- **Listes :** les exemples `config/*.example.txt` sont versionnés ; les vraies listes sont ignorées par Git.
- **Serveur de l'application :** il transmet maintenant `confirme`, l'adresse du navigateur (`X-Visiteur`) et le `Retry-After` d'un 429.
- **Tests :** 23 tests N8, plus un test P1. `npm test` : 158 réussis, 5 sautés, 0 échec.
- **Essai réel :** `npm start -- --seulement noeud,app` avec une config d'essai. Par `POST /api/messages` sur la page :
  - le message normal donne 201 ;
  - le téléphone et le mot interdit donnent 422 ;
  - la détresse donne 409, puis 201 une fois confirmée ;
  - le 6e envoi donne 429.
  - Dans la file du nœud (`GET /messages/pending`), seuls les deux messages acceptés apparaissent.

**À faire :** déposer la vraie liste des mots interdits (environ 30) et celle des mots de détresse dans `config/` sur chaque poste, hors de Git. L'écran d'écriture (P2) doit afficher `message` et gérer le 409 avec une seconde confirmation.
**Décisions :** `D-044` (d'abord numérotée `D-042`, renumérotée à la fusion de `main` : `D-042` et `D-043` sont le worker et le journal des pairs de Dylan).

### 2026-12-07 · S50 · P1 : serveur de l'application (issue #38, Nicolas, avec Claude Code)
**Aujourd'hui :**
- **`app/serveur.js` + `app/server.js` :** Express 5.3.0 sur `127.0.0.1:3000`. Il lit la base du nœud sans y écrire : `/api/etat`, `/api/chaine`, `/api/messages/:id`. `POST /api/messages` est transmis à l'API interne du nœud (N8) et renvoie `503` si le nœud ne répond pas.
- **SSE `/api/evenements` :** relit la table `events` toutes les 500 ms. Chaque événement porte son `id`, et une reconnexion reprend après `Last-Event-ID`.
- **Page minimale (`app/public/`) :** état du nœud, messages avec la couleur et la forme de chaque nœud (bible DA), et journal des événements en direct. L'écran d'écriture vient en P2.
- **Tests :** 10 tests (`tests/serveur-app.test.js`), dont la reprise SSE sans perte ni doublon et un événement écrit après la connexion qui arrive bien. `npm test` : 122 réussis, 5 sautés, 0 échec.
- **Essai dans le navigateur :** base chargée de `chaine-12` et un bloc ajouté toutes les 4 s ; les blocs 8 à 10 apparaissent sans recharger la page.

**Reste :** déposer les polices Bricolage Grotesque et Recursive dans `app/fonts/` (D-028) ; en attendant, la page utilise celles du système. Pour le `POST` réel, il faut l'API interne du nœud (N8).
**Décisions :** `D-041` (d'abord numérotée `D-040` sur la branche ; renumérotée à la fusion, `D-040` étant la décision du nœud déjà sur `main`).

### 2026-12-07 · S50 · N5, N6 et N7 : le nœud tourne (Dylan, avec Claude Code)
**Aujourd'hui :**
- **N5 (`node/serveur.js`) :** les 5 routes de la spec §6.3, ordre des refus de 6.2 (413, 503, 429 avec `Retry-After`, 400, puis 409/422). Tous nos vecteurs « requete » rejoués **par HTTP**, plus les cas 1, 2, 9, 17 et 27 (`node/serveur.test.js`).
- **N6 et N7 (`node/noeud.js`) :** production par créneau (conditions 1 à 8 de 4.2, auto-vérification B2), message signé et envoyé aux pairs, relais des blocs sauf à l'expéditeur, sondage toutes les 10 s avec mesure de l'écart d'horloge, rattrapage et `SYNCING`, fourches (5.1), files des pairs, confirmation (5.3).
- **Essai à trois nœuds HTTP sur un seul PC** (`node/reseau-trois.test.js`, `127.0.0.1` à `.3`, horloge injectée) : démarrage, production à tour de rôle, nœud coupé puis rattrapé, `409` suivi d'un rattrapage, fourche de même hauteur (cas 15 et 26), horloge à 3 s (condition 8), nœud seul (cas 21), confirmation.
- **Essai réel :** trois processus `node node/index.js` sur ce PC avec l'horloge du système : bloc 1 produit, même tête sur les trois ; `noeud-c` arrêté, bloc 2 produit à deux ; `noeud-c` relancé rattrape au démarrage.
- Un test instable trouvé et corrigé : sous Windows, répondre `413` avant d'avoir lu le corps coupait la connexion (`ECONNRESET`) ; le corps est maintenant lu et jeté avant la réponse (0 échec sur 25 lancements).
- `npm test` : 134 réussis, 5 sautés (scénarios réseau), 0 échec.

**Reste :** N8 (Nicolas) branche l'API interne sur `creerMessage` ; les clés publiques réelles de `noeud-a` et `noeud-b` dans `node/cles-reelles.json` (O3) ; essai par Tailscale avec les autres binômes (T2, mercredi) ; la double signature (8.3) dans les journaux.
**Décisions :** `D-040`.

### 2026-12-07 · S50 · N4 en avance + PR #71 (Dylan, avec Claude Code)
**Aujourd'hui :**
- **PR #71 (T1 de Nicolas) :** conflit résolu (doublon de numéros de décision : lanceur `D-036`, T1 `D-037`, dépôt commun renuméroté `D-038`), poussé sur sa branche ; PR fusionnée par Nicolas.
- **Issues N2 (#24) et N3 (#25) fermées** à la main : mes commits ne disaient pas « fixes #… ». Désormais, chaque commit qui termine une tâche le dit.
- **N4, prévu mardi, fait lundi (`node/stockage.js`) :** `better-sqlite3` 13.2.0 installé (dépendance exacte). Tables `blocks`, `messages`, `node_state` et `events`, mode WAL. Ajout d'un bloc, file d'attente (`200 known`), fourche (`remplacerDepuis`, messages remis en file), confirmation, `node_state`, événements dans la même transaction. 12 tests : `chaine-12` relue à l'identique octet pour octet et toujours valide, réouverture, deux connexions sur le même fichier, base d'une autre chaîne refusée. `npm test` sur `main` (avec T1) : 112 réussis, 5 sautés (scénarios réseau), 0 échec.

**À dire à Nicolas :** la table `events` (`id`, `type`, `data` JSON, `created_at`) est créée par N4 et remplie par le nœud ; P1 n'a qu'à la lire (`lireEvenements(apres)` ou une requête `id > ?`).
**Décisions :** `D-039`.

### 2026-12-07 · S50 · T1 : lanceur des vecteurs (issue #55, Nicolas, avec Claude Code)
**Aujourd'hui :** PR #70 (N1) fusionnée. Doublon de numéro : la décision du lanceur et celle de Dylan sur N3 étaient toutes deux `D-035` ; le lanceur passe à `D-036` (branche `fix/numero-d036`). Je garde T1 (Dylan proposait de le prendre). Branche `feat/t1-lanceur-vecteurs` : `tests/vecteurs.js` lit tous les `cas-NN.json` de `tests/vectors/` et de ses sous-dossiers et les rejoue contre `tests/pilote-fonctions.js`, un nœud en mémoire branché sur `validerMessage` et `validerBloc` de Dylan, avec ma `chargerChaine` et mon horloge fixe (heure du cas, puis de chaque étape). **Nos 5 vecteurs passent** (22, 23, 30, 32, 36) ; les 5 scénarios réseau (20, 21, 24 à 26) sont sautés. `tests/lanceur-vecteurs.test.js` rejoue les cas 1, 2, 9 et 27 écrits au format commun et vérifie que le lanceur échoue sur un attendu faux. `npm test` : 105 tests, 100 réussis, 5 sautés, 0 échec.
**Décisions :** `D-037` (pilote par appel de fonction, remplaçable par un pilote HTTP mardi).
**Reste :** déposer les cas des binômes 1 et 2 dans `tests/vectors/binome-1/` et `binome-2/` dès réception (ils seront alors lus sans code en plus) ; P1 ce soir ; fiche T7 à l'aveugle.

### 2026-12-07 · S50 · N1 : structure du dépôt, lanceur, mode test (issue #23, Nicolas, avec Claude Code)
**Aujourd'hui :** branche `feat/n1-structure-lanceur`. Dossiers `node/`, `worker/`, `app/`, `scripts/` ; `package.json` (ESM, Node ≥ 24, aucune dépendance pour l'instant) ; `.env.example` complet et sans secret (le `.gitignore` l'ignorait à cause de `.env.*` : exception ajoutée). `node/config.js` lit et contrôle le `.env` (erreurs regroupées ; avec `CHAINE=reelle`, refus des adresses de boucle locale et du mode test ; `IA_MODE=reelle` refusé sur la chaîne d'essai). **Mode test (spec v1.1 §10.2) :** horloge injectable (`node/horloge.js` : système, fixe, ou qui défile depuis une heure donnée) et chargement d'une chaîne depuis `tests/vectors/chaines.json` (`node/chaines-test.js`), par variables `TEST_*` ou par appel de fonction. Lanceur `npm start` (`scripts/lanceur.js`) : trois processus, journaux préfixés, relance 1 s → 30 s, pas de relance sur config invalide, Ctrl+C arrête tout. Les trois points d'entrée sont des squelettes (N2 à N9, A2, P1 à venir). 11 tests `node:test` passent ; lanceur essayé à la main (relance du nœud tué, config invalide non relancée).
**Fusion avec `main` (N2, début de N3) :** `D-032` à `D-034` étaient déjà pris, la décision du lanceur devient `D-036` (`D-035` est la décision de Dylan sur N3, fusionnée juste après : les deux avaient pris le même numéro). `npm test` lance aussi `node/*.test.js`, et `"type": "module"` fait disparaître l'avertissement noté par Dylan.
**Décisions :** `D-036` (lanceur maison, mode test par variables `TEST_*`). Format de `PEERS` précisé en `id=adresse:port` (dossier §11).
**Reste :** relecture par Dylan (pull request) ; T1 et P1 aujourd'hui. Limite connue : sous Windows, tuer le lanceur par programme (pas par Ctrl+C) laisse les trois processus tourner.

### 2026-12-07 · S50 · Dépôt commun des six (Dylan, avec Claude Code)
**Aujourd'hui :**
- Lien GitHub de notre dépôt déposé sur Moodle (Dylan).
- **Dépôt commun créé :** [dyzlek/sae501-chaine-commune](https://github.com/dyzlek/sae501-chaine-commune), public, avec la spec v1.1 (`docs/spec.md`), un `CHANGELOG`, nos vecteurs et nos deux scripts (recalcul identique, contrôle Python conforme), un modèle de pull request à trois accords. Les binômes 1 et 2 y déposent leurs cas par pull request.
- **Tailscale :** le poste est sur le tailnet de la SAÉ sous le nom `noeud-c` (100.74.180.17), après une première tentative refusée (texte caché collé à la fin de la clé). `noeud-b` et `noeud-b-secours` sont visibles, `noeud-a` pas encore.
- **Dépôt commun annoncé** sur Discord ; collaborateurs : `MaxX-J` ajouté, `withRen` et `hextravagance` invités (en attente).

**Reste :** les pseudos GitHub du binôme 1 et de Nicolas s'ils manquent, la validation du dépôt public par les trois binômes (`D-038`), puis protéger `main` (pull request obligatoire).
**Décisions :** `D-038` (d'abord numérotée `D-036`, comme dans le message du commit `4aeb13f` ; renumérotée à la fusion de la PR #71, car `D-036` et `D-037` sont le lanceur et T1 de Nicolas).

### 2026-12-07 · S50 · N3 fini (Dylan, avec Claude Code)
**Aujourd'hui :**
- **N1 de Nicolas récupéré** (PR #70) : `package.json` en `"type": "module"`, `npm test` lance `tests/` et `node/`.
- **N3 (`node/validite.js`) :** `validerMessage(m, ctx)` (règles 3.1.1 à 3.1.5 et 3.1.7, `ctx.origine` = `post`, `pending`, `bloc` ou `disque`), `validerBloc(b, precedent, ctx)` (règles 3.2.1 à 3.2.10, 9b seulement avec `post`), `validerChaine(blocs, ctx)` (3.3, le résultat donne aussi l'`index` du premier bloc refusé), plus `creneau` et `producteurDu`.
- **Tests (`node/validite-cas.test.js`) :** tous les cas du lundi passent par appel de fonction : 3 à 8, 10 à 14, 18, 19, 23, 28 à 32, plus 1, 9, 22 et les chaînes de `chaines.json`. Nos cas (22, 23, 30, 32) sont lus dans `tests/vectors/` ; ceux des binômes 1 et 2, pas encore reçus, sont reconstruits d'après la table 10.2. `npm test` : 86/86.

**Reste :** brancher les fichiers des binômes 1 et 2 dans le lanceur T1 dès qu'ils arrivent ; confirmer avec les six les deux points ouverts de `D-035`.
**Décisions :** `D-035`.

### 2026-12-07 · S50 · N2 avant le daily (Dylan, avec Claude Code)
**Hier :** fin de la S49 (clé publique de `noeud-c`, environnement, fiche du lundi).
**Aujourd'hui :**
- **N2 (`node/crypto.js`) :** `sha256`, `idMessage`, `messagesHash`, `hashBloc`, `signer`, `verifier`, `empreinteCles`, `blocZero` (`essai` et `reelle`), `clePubliqueDepuisGraine`. Module pur, repris de `generer.mjs`.
- **Tests (`node/crypto.test.js`, `node --test "node/*.test.js"`) :** les 15 valeurs de la spec, `chaine-12` recalculée et vérifiée, `verifier` sur des entrées mal formées : 22/22.
- La graine de `.env` redonne bien la clé publique diffusée (`e8uSmPno…Ero=`).
- **Début de N3 (`node/validite.js`) :** format d'un message (3.1.1), limites de `content` (3.1.2 : points de code, caractères interdits, espaces au bord sans `trim()`), format d'un bloc (3.2.1). Cas 3, 4, 30 et 31 couverts ; listes identiques à celles de `verifier.py`. Tous les tests : 45/45.
- Forme des fonctions conforme au §2 de `s50-lundi-n2-n3.md`, **à valider avec Nicolas au daily** (en particulier `blocZero(chaine, cles, ouverture)`).

- **Fin de la S49 :** copie de `.env` hors du dépôt et clé publique postée sur Discord (Dylan). Veille sur secteur coupée. Horloge mesurée : le PC avance de 0,34 à 0,51 s, dans la tolérance. Mises à jour Windows à suspendre une semaine (droits administrateur). Fiche T7 encore à remplir par Dylan, seul. Changements en attente rangés et commités ; `rendus-s48/` (les 4 PDF déposés) ajouté au `.gitignore`, car la bible DA en PDF contient des images sous droits.

**Blocages :** clé Tailscale de la SAÉ attendue sur Moodle. Sans `package.json` (N1, Nicolas), Node affiche un avertissement de type de module : il disparaît avec `"type": "module"`.
**Décisions :** `D-034`.

### 2026-12-04 · S49 · Préparation de la S50 (Dylan, avec Claude Code)
**Aujourd'hui :**
- **O3 (#69) :** clé réelle de `noeud-c` générée, graine dans `.env` (ignoré par Git). Clé publique `e8uSmPno4YX3V3zDqtq1R+rq+HZz9DB3T6eUPRpBEro=` notée dans `01-environnement.md` §4.
- **Environnement (#66) :** Node 24.14.1 et `better-sqlite3` 13.2.0 fonctionnent. ernie est toujours gratuit et répond en 2 à 3 s. Quota de 50 requêtes par jour UTC, remis à zéro à 01:00 heure de Paris.
- **Horloge (#68) :** le PC avance de 0,7 à 1,1 s par rapport aux en-têtes `Date` HTTPS, et `w32time` est arrêté. Procédure écrite dans `01-environnement.md` §5.
- **T7 (#61) :** 10 messages, deux fiches à l'aveugle et la grille de résultats dans `test-prompt/t7/`.
- **Lundi :** fiche N2/N3 dans `s50-lundi-n2-n3.md`.

**Reste :**
- Publier la clé aux six et faire une copie de `.env` hors du dépôt.
- Installer Tailscale.
- Resynchroniser l'horloge et régler la veille et les mises à jour Windows.
- Remplir les deux fiches T7.

**Blocages :** Tailscale n'est pas installé sur le poste du nœud.

### 2026-12-04 · S49 · Nos vecteurs v1.1 (C13) (Dylan, avec Claude Code)
**Aujourd'hui :** script `tests/vectors/generer.mjs` (Node.js 24) : il retrouve les 15 valeurs de la spec, puis écrit les cas **30** (280 emojis acceptés, 281 refusés), **32** (bloc 1 à 6 s dans le futur puis 31 s dans le passé : `BAD_TIMESTAMP` deux fois) et **36** (nœud en `SYNCING` : `503` avant `422` et `400`), et passe les cas 20 et 23 en `version_spec` 1.1 (cas 23 recalculé à l'identique). Contrôle indépendant en Python (`verifier.py`) : tout est conforme.
**Reste :** partager le lien de `tests/vectors/` aux six sur Discord.
**Décisions :** `D-033`.

### 2026-11-27 · S48 · C10 : 4 PDF déposés sur Moodle (issue #6, Nicolas)
**Aujourd'hui :** **4 PDF déposés sur Moodle à 15h40** : dossier de binôme (v0.15), charte éditoriale (v1.5), bible DA (v1.6), backlog et plan S50 / S2 (v2.1). Heure lue sur l'accusé de dépôt Moodle (« 27 novembre 2026, 15:40 ») ; ligne ajoutée au journal le 07/12. Les PDF restent hors de Git (`rendus-s48/`, images sous droits dans la bible).

### 2026-11-27 · S48 · Réponse des enseignants sur le point O6 (Dylan)
**Aujourd'hui :** question C14 posée : l'équipe enseignante **accepte** qu'on écrive en S49 le script qui calcule nos vecteurs de test (empreintes SHA-256, signatures Ed25519).
**Décisions :** nos cas (vecteurs 30, 32, 36, cas 20 et 23 mis à jour, C13) sont déposés aux six le **vendredi 04/12**, comme le prévoit la spec v1.1, au lieu du lundi 07/12. C14 fermée (#22), échéance de C13 avancée (#21).

### 2026-11-27 · S48 · Dernières corrections avant l'export (Dylan)
**Aujourd'hui :** README : le dépôt est public (la phrase « enseignants invités » était fausse) et renvoie au tableau du backlog ; `a-faire.md` : T7 aligné sur le backlog (notation à l'aveugle) et renvoi aux issues S49 ; moodboard v8 : étiquette « saisons » déplacée près de l'Arcimboldo, PNG réexporté (issue #8).
**Reste avant 17h :** C10, export et dépôt des 4 PDF sur Moodle ; C14, question aux enseignants.

### 2026-11-27 · S48 · Backlog sur GitHub (Dylan)
**Aujourd'hui :** le backlog v2.1 est passé dans GitHub (`D-032`) : 57 tâches en issues (#9 à #65, plus C15 = #4 et C10 = #6), 4 tâches de préparation S49 (#66 à #69), jalons S48 / S49 / S50 / S2, labels par domaine et priorité, et un [tableau Project](https://github.com/users/dyzlek/projects/5) avec estimation et échéance. Les 12 tâches S48 déjà faites sont fermées. `06-backlog.md` renvoie au tableau.
**Décisions :** `D-032`.

### 2026-11-27 · S48 · Issues #4, #5, #8 : versions, C15, rangement moodboard (Nicolas, avec Claude Code)
**Aujourd'hui :** bible DA citée en **v1.6** dans le dossier, la charte, le backlog et `a-faire.md` (#5). `D-029` et `D-030` marquées « validée par Dylan et Nicolas le 27/11 », `D-001 à D-030` dans `07-evaluation.md`, C15 ☑ (#4). Rangement du moodboard (#8) : `images-v7/` → `images-v8/` (liens de `moodboard-sources.md` et du journal mis à jour), doublon `D1-mario3-world3.gif` supprimé (le `.png` est gardé), `moodboard-v7-planche.png` → `archive-v7-dylan.png`.
**Reste :** C10 (#6) : export des 4 PDF, relecture à deux et dépôt Moodle avant 17h, à faire par nous ; la ligne « 4 PDF déposés à HHhMM » sera ajoutée après. Étiquettes « voyage d'île en île » / « saisons » à déplacer dans Figma puis réexporter le PNG (#8, dernier point, Dylan ou Nicolas).

### 2026-11-27 · S48 · Images sous droits retirées du dépôt public (Dylan)
**Aujourd'hui :** le dépôt est public, alors que la bible réserve *Lava*, *Mario*, *Vice-Versa* et *Wind Waker* à la citation pédagogique « hors redistribution ». Les 7 images concernées et `moodboard-terre/moodboard-planche.pdf` (16 Mo, qui les contient) sont retirées de Git et ajoutées au `.gitignore` ; elles restent en local pour Figma et pour le PDF déposé sur Moodle (issue #7).
**Décisions :** on garde le dépôt public (les enseignants y accèdent ainsi) plutôt que de le passer en privé. L'export `moodboard-planche.png` reste : les deux visuels sous droits y sont en vignettes, au milieu du collage et crédités.

### 2026-11-27 · S48 · Allègement des quatre rendus PDF (Nicolas, avec Claude Code)
**Aujourd'hui :** à la demande de Dylan, environ −10 % sur chaque rendu, pour une lecture plus rapide par le jury : dossier 7 006 → 6 362 mots, bible DA 6 359 → 5 756, charte 4 926 → 4 456, backlog 4 102 → 3 756. Coupé : les répétitions entre documents (remplacées par des renvois, ex. « bible DA §6 »), les historiques de versions (« avant on avait fait X »), les intros vides. Gardé tel quel : les justifications et les « écarté », les chiffres du test du prompt, les règles émotion → effet, les numéros D-0xx.
**Blocages :** Dylan et Nicolas ont refait le moodboard en parallèle (v8 Figma de Dylan, v7 HTML de Nicolas), d'où un conflit Git. À relire par Dylan avant l'export PDF (C10).
**Décisions :** la **v8 de Dylan** est retenue pour le PDF (bible DA §2 et `moodboard-sources.md` dans sa version) ; la planche HTML/PDF de Nicolas reste dans `moodboard-terre/` comme archive.

### 2026-11-27 · S48 · Moodboard v7 après le retour de l'enseignante (Dylan)
**Aujourd'hui :**
- **Retour reçu :** la v6 ne parlait que d'îles et de bords de mer, sans diversité culturelle. Il faut montrer le cheminement (végétation, êtres vivants, émotions, saisons, climat) avec une illustration, une photo, une photo de mode, une photo de presse, une typographie, de l'architecture, une affiche de film (*Lava*, Pixar) et un jeu vidéo ou de société (carte d'îles de *Super Mario Bros. 3*).
- **Moodboard v7** sur une nouvelle page du fichier Figma ([moodboard v7](https://www.figma.com/design/3kuh5BiZHfMOCHNWPh9dXD/?node-id=88-3), export `moodboard-terre/archive-v7-dylan.png`) : 16 références, 9 domaines, en quatre colonnes qui suivent l'œuvre (Naître, Vivre, Changer, Voyager). 11 nouvelles images libres (Commons) dans `moodboard-terre/images-v8/`, sources dans `moodboard-sources.md`, bible DA §2 mise à jour.
**Blocages :** *Lava* et *Super Mario Bros. 3* sont protégés : coller à la main une miniature (citation pédagogique, © mentionné) dans les deux cartes prévues.
**Décisions :** la v7 est jugée insuffisante par Dylan : elle reste un **brouillon** et Nicolas refait le moodboard à partir de cette base ; la v6 reste en vigueur d'ici là.

### 2026-11-27 · S48 · Moodboard v7 refait après le retour de l'enseignant (Nicolas, avec Claude Code)
**Hier :** moodboard v6 dans Figma (12 images, surtout des îles, des volcans et des côtes).
**Aujourd'hui :**
- **Retour de l'équipe enseignante sur la v6 :** « pas un moodboard » ; toujours le même sujet, pas d'argument, pas assez de domaines culturels ; l'île est le résultat, il faut montrer le cheminement (émotions, végétation, bateaux, saisons, climat). Domaines attendus : illustration, photo, photo de mode, photo de presse, typographie, architecture, affiche de film, jeu de société ou jeu vidéo. Pistes données : *Lava* (Pixar) et un Mario à carte d'îles (*Super Mario World*).
- **Planche v7** ([PNG 3840 × 2400](moodboard-terre/moodboard-planche.png), PDF gardé en local, hors dépôt car il contient des images sous droits (issue #7), source [index.html](moodboard-terre/index.html)) : 23 références, **11 domaines**, rangées en 5 étapes reliées par un chemin comme une carte de jeu (un message → une émotion → ce qui vit → le temps qu'il fait → une carte à explorer), puis l'arrivée (notre esquisse à 300 messages). Chaque image porte son domaine, son émotion éventuelle, sa source et une phrase « ce qu'on en garde ».
- 17 nouvelles images (Commons, libres) dont 4 visuels sous droits (affiches *Lava* et *Vice-Versa*, jaquettes *Super Mario World* et *Wind Waker*) en citation pédagogique ; 5 images de la v6 gardées, 7 retirées. Trois photos remplacées après vérification (Bosco Verticale, Harpa et Eldhraun ne montraient pas le bon sujet).
- [moodboard-sources.md](moodboard-sources.md) réécrit (critique de la v6, tableau complet des 23 références, retirées) ; bible DA v1.6 §2 réécrite (tableau du cheminement, ce qu'on laisse, règle des droits).

**Blocages :** la v7 est en HTML/PNG, pas dans Figma (la v6 y reste) ; à relire à deux avant l'export du PDF de la bible.
**Décisions :** aucune décision technique (choix de direction artistique, justifié dans la bible §2).

### 2026-11-27 · S48 · Après-midi : test mesuré du prompt, corrections après comparaison avec le binôme 2 (Dylan)
**Aujourd'hui :**
- **Test mesuré du prompt `p2` (C16) :** un lot de 10 messages (les 6 exemples de la charte, une injection, un téléphone, un message neutre, des emojis), 17 envois sur 4 modèles gratuits et `openrouter/free`, 9 réponses valides. Résultats : JSON 9 sur 9, `emotion` 54 sur 54 avec la référence corrigée, nombres à 0,20 près 91 %, `masquer` 90 sur 90, injection résistée 9 fois sur 9 ([test-prompt/](test-prompt/README.md)).
- **Modèle fixe `D-029` :** `baidu/ernie-5.5-flash-preview:free` (5 à 8 s), `openrouter/free` seulement pour le nouvel essai (il a répondu avec deux modèles différents, dont un à plus de 50 s).
- **Repris du binôme 2 :** contrôle humain du masquage et masquage manuel (`D-030`, table `moderation`), message de détresse avec le 3114 et une seconde confirmation (charte §4.1), « aucun texte de l'IA n'est affiché », PC de secours (risque ajouté).
- **Corrections :** bloc Mermaid en double et risque Mermaid retirés du dossier ; références de version croisées alignées (dossier v0.15, charte v1.5, backlog v2.1) ; « dépôt commun » remplacé par le partage aux six (O1 clos) ; `IA_MAX_PER_DAY` clarifié ; README des vecteurs et README du dépôt à jour ; référence du premier exemple de la charte passée de `tristesse` à `calme`.
- **Concision :** en-têtes de version réduits à une ligne (l'historique est ici) ; §6 et §8 du dossier resserrés.
**Blocages :** test de la charte auprès de 3 personnes (C7) encore à faire ; Gemma et Ling impossibles à mesurer (`429`).
**Décisions :** `D-029`, `D-030`, proposées et à valider par Nicolas (C15).

### 2026-11-27 · S48 · Spec v1.1 validée, refonte symbole/moodboard, cohérence complète avant rendu (Dylan)
**Hier :** proposition de spec v1.1 validée par les trois binômes le 26/11/2026 (remplace la v1.0) ; moodboard et premier symbole produits par Nicolas.
**Aujourd'hui :**
- **Symbole (`D-026`) :** refonte du cristal-île en un seul massif low-poly continu (crête asymétrique + quille cristalline), **sans trait bleu horizontal** et d'une **teinte unie selon l'émotion majoritaire** des 6 derniers messages (plus de patchwork ni d'effet « cornet de glace »). Planche et 4 SVG regénérés (`docs/symbole/`).
- **Typographie (`D-028`) :** adoption du duo **Bricolage Grotesque** (titres, consigne, repères) + **Recursive** (Linear pour l'interface, Mono pour les données) sur **tous** les supports (application, planche symbole, moodboard Figma, bible DA §4).
- **Moodboard Figma (`C4`) :** mis à jour directement dans Figma (nouvelle typo, carte spécimen typographique ajoutée, notes fonctionnelles remplacées par des notes d'ambiance, 11 pastilles alignées sur la palette §3.1) et ré-exporté en PNG (`docs/moodboard-terre/moodboard-planche.png`) ; liens Commons CC BY complets ajoutés dans `docs/moodboard-sources.md`.
- **Synchronisation complète sur la spec v1.1 validée (`D-027`) :** `docs/spec-commune.md`, `docs/02-spec-commune.md`, `docs/spec-commune/v1.1-proposition.md`, `docs/spec-commune/propositions-v1.1.md` et `tests/vectors/README.md` alignés (O5 clos, 36 cas, notre part = 10 cas).
- **Corrections croisées des documents :**
  - `docs/03-dossier-binome.md` v0.14 : quotas IA chiffrés (500/j au mieux, 250/j au pire, 20 msg/min, 20 req/min OpenRouter), chaîne d'essai exclue de l'IA, mise à jour de `block_index` après fourche, retraitement limité aux échecs (`D-006`), palier 2 avancé au mercredi 09/12 matin au plus tard, suppression des espaces clarifiée (application puis contrôle strict du nœud).
  - `docs/04-charte-editoriale.md` v1.4 : normalisation exacte des accents (NFD) et des emojis composés (retrait `U+FE0F`), effets pluie/brouillard alignés sur bible §6.3, messages de refus ajoutés pour l'horloge désynchronisée/reculée (§4.1).
  - `docs/05-bible-da.md` v1.5 : §2, §4, §5 et §8 synchronisés ; messages masqués explicitement exclus de la fenêtre d'atmosphère des 5 derniers (§6.3).
  - `docs/06-backlog.md` v2.0, `docs/07-evaluation.md`, `docs/a-faire.md` : socle du 10/12 (§10.0) distingué en N5, `chaines.json` ajouté en N1, palier 2 avancé, S49 mise à jour (polices locales + réglage manuel d'horloge HTTPS).

- **Esquisses 16:9 Three.js (`C6`) :** 3 vues 1920 × 1080 générées en vrai WebGL Three.js (`docs/esquisses/index.html` → `1-vide.png`, `2-quelques.png`, `3-beaucoup.png`) avec plages de sable doré continues (`96 × 96`), vrai cône volcanique en basalte + cratère lumineux, patch filaire circulaire en prévision, et UI cartel d'exposition / carnet cartographique (§8).
- **Accessibilité, schéma PDF & nettoyage :** contrastes vérifiés par calcul (tous AAA : Sel 17,3:1, Embruns 7,4:1, nœuds 7,0 à 11,4:1), double encodage daltonisme + liste accessible clavier/lecteur d'écran ajoutés en bible §3.2 et §8, numéros d'aide (`3114`, `15`, `112`) ajoutés dans la charte §1, schéma vectoriel `docs/architecture.svg` intégré dans le dossier §2, et fichiers hors-sujet (`art-generatif.pdf`, `LAST_CLICK_Presentation.pptx`) retirés du dépôt.
- **Validation à deux :** Nicolas a validé à l'oral le 27/11 l'ensemble des livrables (`C3`, `C9`, `D-023` à `D-028`).

**Blocages / Reste avant 17h :** faire passer le test de la charte à 3 personnes extérieures (C7), exporter et déposer les 4 PDF (C10). *(C11 clos : la spec v1.1 est partagée directement en PDF, sans dépôt commun.)*
**Décisions :** D-026 (affinée), D-027 (validée), D-028, D-006 et D-009 (précisées) dans `decisions.md`.

### 2026-11-26 · S48 · Réponse à la relecture de la spec (Dylan, avec Claude Code)
**Aujourd'hui :**
- L'équipe enseignante a relu la spec v1.0 : formats et cryptographie justes, mais deux points bloquants (horloge contournée et chaîne qui peut geler ; bloc invalide produit par un nœud qui suit 4.2), cinq points importants et huit mineurs.
- Proposition de **spec v1.1** écrite pour les six ([texte complet](spec-commune/v1.1-proposition.md), [réponses point par point](spec-commune/propositions-v1.1.md)), chaque correction marquée de son repère (B1 à M8). Aucun format ni vecteur existant ne change. Le bloc zéro réel avec l'empreinte des clés a été recalculé (exemple avec les clés de test dans §2.3.1).
- Nos fichiers alignés : cas 20 (60 s au lieu de 40 s), README des vecteurs (heure du cas 23), dossier v0.13 (production, horloge, `CHAINE`, risques), backlog v1.8 (C12 passe en indispensable, C13 ajouté).
- Relecture de la proposition par Dylan, trois ajustements : tests sur un seul PC (table « adresse:port » en mode test, une adresse de boucle locale par nœud, car tout viendrait sinon de `127.0.0.1`) ; arrêt de la chaîne si les trois horloges sont fausses deux à deux, écrit dans les limites acceptées, horloges réglées à la main à chaque séance ; dépôt des vecteurs le lundi 07/12 sauf accord des enseignants pour un script en S49 (O6, tâche C14).

**Blocages :** la v1.1 doit être relue par Nicolas puis validée par un membre de chaque binôme (pull request, spec §11) ; B1 et B2 avant tout code. Écart réel des horloges sur eduroam à mesurer (O4). Le dépôt commun (O1) n'existe pas encore. Réponse des enseignants sur le code en S49 attendue (O6).
**Décisions :** D-027 (`decisions.md`).

### 2026-11-26 · S48 · Symbole : le cristal-île (Nicolas, avec Claude Code)
**Aujourd'hui :**
- Symbole fait (C5), à partir du cours d'art génératif (« le logo algorithmique » : *Visit Nordkyn*, *MIT Media Lab*) et des règles de la bible : une île low-poly coupée par la mer, la terre au-dessus (hauteur = part de terre), la racine en dessous (profondeur = nombre de messages), six secteurs colorés par l'`emotion` des six derniers messages. Même PRNG et même lumière que l'œuvre (`D-026`).
- Deux essais écartés en route : une double pyramide symétrique (lue comme le losange de `noeud-c`) et une île à 15 facettes (illisible en petit).
- Planche [symbole/planche-symbole.png](symbole/planche-symbole.png) (référence annotée, logo vivant de 0 à 300 messages, états prévision et masqué, déclinaisons, interdits) ; SVG de référence, favicon, mono Sel, mono Encre.
- Bible DA v1.4 (§5 complet, composant « Symbole » en §8.2), backlog v1.8 (C5 fait, O10 logo vivant en plus), `a-faire.md`, `07-evaluation.md`.
- Vérification des 8 éléments de la bible : 1, 3, 4, 5, 6 complets ; 2 (moodboard) texte fait mais planche pas encore exportée en PNG ni liée ; 7 (esquisses) pas produites ; 8 (design system) en texte seulement.

- Relecture à deux : le cristal-île est réussi techniquement mais « n'évoque rien » (il traduit des données, pas une idée). Trois nouvelles pistes, chacune sur un double sens, dessinées sur une planche de comparaison (retirée ensuite du dépôt) : **A · La chaîne** (chaîne de blocs = chaîne de montagnes, trois sommets sur une seule terre, strates = blocs), **B · L'empreinte** (empreinte digitale = courbes de niveau), **C · La bulle-île** (bulle de message = île vue du ciel).

- Après comparaison, **on garde le cristal-île** : c'est le seul symbole calculé comme l'œuvre ; les trois pistes sont notées comme écartées (bible §5.1, `D-026`).
- Moodboard : retrouvé et rangé le même jour dans `docs/moodboard-terre/` (voir l'entrée suivante).
- Planche du symbole refaite dans la DA de la planche du moodboard (fond crème, halo aqua, courbes de niveau, cartes blanches scotchées, étiquettes en pastille, Fraunces / Quicksand / IBM Plex Mono) ; les symboles eux-mêmes ne changent pas, et le bloc-marque reste en Recursive, police de l'application.
- Journal de prompts complété : les 32 tout premiers prompts de Nicolas (23 au 26/11), faits dans une conversation ouverte hors du dépôt et donc jamais vus par le hook, sont archivés dans [prompts/00-avant-projet-sae-blockchain-specification.md](prompts/00-avant-projet-sae-blockchain-specification.md) (messages techniques de l'application retirés, aucun secret).

**Blocages :** esquisses (C6) à faire avant vendredi 17h ; planche visuelle du design system (§8) conseillée ; Dylan doit co-valider `D-026`.
**Décisions :** D-026 (`decisions.md`).

### 2026-11-26 · S48 · Moodboard de *Terre commune* terminé (Nicolas, avec Claude Code)
**Aujourd'hui :**
- Moodboard de la piste *Terre commune* fait dans Figma ([planche v6](https://www.figma.com/design/3kuh5BiZHfMOCHNWPh9dXD/?node-id=51-2), même fichier que les v1 à v5) et exporté : [moodboard-terre/moodboard-planche.png](moodboard-terre/moodboard-planche.png). Même niveau de texte que la v5 (titre, quatre mots-clés, trois notes, deux étiquettes, crédits, palette).
- 12 images repérées sur Wikimedia Commons (licences lues dans les métadonnées), téléchargées à 1600 px et rangées dans [moodboard-terre/images/](moodboard-terre/images/) (numérotées 01 à 12). Liste, titres exacts et licences : [moodboard-sources.md](moodboard-sources.md).
- Retours de l'équipe pris en compte : fond clair crème, dominante bleu-turquoise dans les images, accents chauds répartis, palette de 11 couleurs en alternance froid / chaud (Soleil, Aube et Écume proposées, pas encore dans la bible), polices Fraunces / Quicksand / IBM Plex Mono pour la planche.
- Dossier `moodboard-terre/` vidé puis reconstruit : le brouillon HTML et les images écartées sont supprimés.

**Blocages :** trouver une image low-poly libre (ou notre prototype) pour la référence « facettes » ; ajouter le lien Commons pour les images CC BY dans le PDF ; valider les trois nouvelles couleurs avant de les mettre dans la bible §3.1.
### 2026-11-25 · S48 · Relief recalibré par simulation (Dylan, avec Claude Code)
**Aujourd'hui :**
- Une simulation des formules de la bible v1.1 (script jetable, hors dépôt) montrait qu'aucune île n'apparaissait avant une trentaine de messages et qu'il n'y avait ni magma ni neige à 300. Règles recalibrées et revérifiées (`D-025`) : une île dès le premier message, environ 9 % de terre à 10 messages, environ 45 % à 300 avec des biomes variés.
- Bible DA v1.2 : tristesse visible en pleine mer (haut-fond), magma lié au cratère, ordre des tirages fixé, balises limitées aux 60 derniers messages, carte qui s'affine quand l'IA répond (assumé), rivière (avec arrêt garanti), météorite, champignons et animaux sortis du socle (§6.5, O8). Esquisses 2 et 3 décrites d'après la simulation.
- Charte v1.2 : « pleut » et « pleuvoir » ajoutés, « hate » retiré, négation simple, lexique compté (95 entrées), effets sur la carte des six exemples alignés.
- Dossier v0.11, backlog v1.6 (O3 réparti pour tenir 35 h pour Nicolas en S50), `D-023` corrigée (« sera vérifié »), nouveau `moodboard-sources.md` à remplir. La spec de référence est le PDF v1.0 (renvois mis à jour).

- Après relecture : ruines sorties du socle partout (tirages de base, dossier, charte), O7 coupé en O7a (bloom) et O7b (ruines) ; « brume » réservée aux messages masqués, la tristesse épaissit le brouillard de tout l'horizon (bible v1.3, charte v1.3, dossier v0.12, backlog v1.7).

**Blocages :** Nicolas doit relire et co-valider `D-023`, `D-024` et `D-025`, et écrire sa propre entrée ici.
**Décisions :** D-025 (`decisions.md`).

### 2026-11-25 · S48 · Pivot artistique assumé : *Terre commune* (Dylan — à co-valider par Nicolas)
**Pourquoi nous avons changé de cap :** après quatre essais successifs sur la piste météo 2D (*Front commun* : spirale, quatre polices, symboles v1–v9, ciel à l'encre), aucun rendu ne nous satisfaisait vraiment : l'œuvre ressemblait toujours à un graphique de données plutôt qu'à une création marquante. Ces essais n'ont pas été perdus : ils nous ont appris à garder une architecture technique solide (tout le nœud, SQLite, le worker et OpenRouter sont intacts), à préférer une typographie sobre (**Recursive**, D-009) et à lier la forme visuelle directement à l'immuabilité de la blockchain.
**Aujourd'hui :**
- Pivot vers ***Terre commune*** (`D-023`, `D-024`) : une carte marine 3D procédurale en **Three.js low-poly** qui se sculpte message par message (joie → île qui grandit, forêts, champignons, animaux, voiliers, soleil ; calme → criques, phares ; tristesse → pluie, rivières/lagons, brume ; colère → volcan, météorite, vagues, orage).
- Relecture critique des docs et blindage complet : formules exactes + saturation + masque côtier pour tenir de 0 à 300 messages (`05-bible-da.md` v1.1), lexique `l2` recentré sur 60 mots d'émotions + règle anti-monotonie (`04-charte-editoriale.md` v1.1), double encodage des 3 nœuds (pyramide Cyan, cube Ambre, losange Violet distinct de l'erreur), patch filaire de prévision, `importmap` Three.js, risque prise en main 3D et déterminisme par empreinte SHA-256 de la heightmap (`03-dossier-binome.md` v0.10, `06-backlog.md` v1.5, `07-evaluation.md`, `01-environnement.md`).

**Blocages / Action immédiate :** **Nicolas doit relire, co-valider D-023/D-024 et ajouter sa propre entrée dans ce journal** (conduite de projet individuelle). Ensuite : produire ensemble les trois livrables Figma (moodboard C4, symbole C5, 3 esquisses C6) et archiver les anciens visuels de *Front commun*.
**Décisions :** D-023, D-024 (`decisions.md`).

### 2026-11-25 · S48 · Ciel à l'encre (Dylan, avec Claude Code)
**Aujourd'hui :**
- Rendu « une forme par message » jugé pas assez artistique. Prototypes jetables (hors dépôt) : particules en cyclone, lavis, isobares, cyclone 3D, ciel peint inspiré de *La Nuit étoilée*.
- **Bible v0.5 (proposée, D-022) : un ciel tracé à l'encre sous la spirale.** Un tourbillon par message récent (force = `energie`, rayon = `densite`, couleur = `chaleur`) ; quatre écritures du ciel selon le temps (ensoleillé, nuageux, pluie, brouillard) ; fronts entre voisins de chaleur opposée ; à l'arrivée, le message s'écrit dans l'œil puis se dissout en traits.
- On garde le mouvement de Van Gogh, pas sa matière, sa palette ni sa composition (bible §1 et §2). Aucune couleur nouvelle, aucune règle existante changée.
- Mis à jour : bible §1, §2, §4.3, §6, §6.2, §6.3 (nouvelle), §7, §8.2 ; dossier §6 (point 10) ; backlog v1.3 (O11, O12 en « en plus ») ; `a-faire.md`.

**Blocages :** Nicolas doit valider D-022 (et toujours D-020). Esquisses à refaire avec le ciel.

### 2026-11-24 · S48 · Symboles retirés (Dylan, avec Claude Code)
**Aujourd'hui :** aucune piste de symbole ne convient (v6 à v9 trouvées laides). Toutes les images de symbole sont retirées du dépôt (`symbole-planche.png`, `symbole-spirale.png`) ; bible §5 marquée « à refaire » ; D-021 écartée ; O10 retirée du backlog. Les essais restent dans Figma.

**Blocages :** le symbole (C5) est à refaire avant le rendu du 27/11.

### 2026-11-24 · S48 · Nouveau symbole : l'œil du cyclone (écarté depuis) (Dylan, avec Claude Code)
**Aujourd'hui :**
- Lecture du cours d'art génératif (Moodle, `art-generatif.pdf`). La page « le logo algorithmique » montre *Visit Nordkyn*, un logo qui suit la météo.
- Le nuage-bulle v6 ne plaît pas. Deux essais écartés dans la journée : le nuage-bulle déformé selon les valeurs (v7) et une silhouette de nuage remplie de points (v8).
- **Bible §5 réécrite (proposée, D-021, remplace D-018) : v9 « l'œil du cyclone ».**
  - 34 points (Fibonacci) rangés par l'angle d'or, comme la spirale de l'œuvre ; le plus récent au centre, entouré d'un anneau (l'œil).
  - Logo fixe : du chaud au centre au froid au bord.
  - Logo vivant dans l'en-tête : les 34 derniers messages (couleur = `chaleur`, taille = `densite`, creux = prévision, brume = masqué).
  - Le nombre de points suit la taille : 34, 21, 13, 8.
- Planche dans Figma ([symbole v9](https://www.figma.com/design/o9vW6Uadmu6n6YKKC3tu2I/?node-id=34-2)) ; export retiré depuis.

**Blocages :** aucun ; Nicolas doit valider D-020 (polices) et D-021 (symbole), et trancher la variante « éléments ».

### 2026-11-24 · S48 · Typographie en quatre temps (Dylan, avec Claude Code)
**Aujourd'hui :**
- **Bible §4 v0.4 (proposée, D-020) :** une police par temps. ☀ Ensoleillé : Fraunces ; ☁ Nuageux : Quicksand ; ☂ Pluie : Special Elite ; ≋ Brouillard : IBM Plex Mono.
- Le temps se calcule à partir des valeurs (règle en six étapes). Les six exemples de la charte couvrent les quatre temps.
- La police change à trois moments : pendant l'écriture (temps prévu), quand l'IA répond (prévu → observé) et quand le ciel change (consigne et bulletin). L'interface, les erreurs et les données gardent une police fixe.
- Mises à jour : composants de la bible §8.2, backlog O8 et O8b, S49 de Nicolas, `a-faire.md`.

**Blocages :** D-009 (Recursive) avait été validée par Nicolas : il doit valider ou refuser ce changement.

- **Planche d'essai** dans Figma ([essai typographique](https://www.figma.com/design/3kuh5BiZHfMOCHNWPh9dXD/?node-id=19-2), export `docs/typo-planche.png`). **Moodboard v5** : la v4 avec les nouvelles polices ([planche v5](https://www.figma.com/design/3kuh5BiZHfMOCHNWPh9dXD/?node-id=20-79)), export dans `docs/moodboard-planche.png`.

**À faire :** Nicolas, valider D-020 à partir de la planche d'essai ; si c'est non, revenir à la v4 du moodboard.

### 2026-11-23 · S48 · Symbole, esquisses, confidentialité, export PDF (Dylan, avec Claude Code)
**Aujourd'hui :**
- **Symbole (C5) :** six pistes dans Figma ; la v6 (un nuage-bulle avec les trois points « quelqu'un écrit… ») est proposée dans la bible §5. Le choix final revient à Nicolas.
- **Esquisses (C6) :** les trois états (vide, 10 messages, 300 messages) dessinés dans la page « Esquisses » de Figma, avec les règles de la bible §6 ; les positions sont dans `docs/esquisses/positions-10.csv` et `positions-300.csv`. Le résultat ne nous plaît pas encore : à reprendre ensemble.
- **Confidentialité d'OpenRouter (C8) :** tous les réglages de partage désactivés sur le compte de Dylan ; essai réussi avec `data_collection: "deny"` (modèle `recursive/flint-v1.0:free`) ; quota confirmé à 50 requêtes par jour (charte §4.3, dossier §5, D-019).
- **Test de la charte (C7) :** fiche prête ([test-charte.md](test-charte.md)).
- **Export PDF (C10) :** reporté, aucun PDF pour l'instant.

**Blocages :** aucun.

**À faire :**
- Dylan : faire passer le test de la charte avec Nicolas ; créer le dépôt commun avec les autres binômes (C11) et y proposer la v1.1 (C12).
- Nicolas : choisir le symbole ; relire le dossier et la charte (C9) ; retirer les ✎ de la bible (C3).

### 2026-11-23 · S48 · Moodboard dans Figma (Dylan, avec Claude Code)
**Aujourd'hui :**
- Moodboard composé dans Figma : un collage de 12 images sur un fond d'isobares, avec un crédit (auteur, année, licence) sur chaque image, quelques notes courtes, trois mots-clés, les trois polices Recursive et les 11 couleurs de la bible avec leur code hex.
- Plusieurs versions : v1 en grille (trop propre), v2 en collage, v3 avec des sous-titres sous les images ; la **v4** (la v2 corrigée, plus rien de coupé) est retenue.
- Lien : [planche v4](https://www.figma.com/design/3kuh5BiZHfMOCHNWPh9dXD/?node-id=11-2) ; export PNG dans `docs/moodboard-planche.png` ; sources dans `docs/moodboard-sources.md`.

**Blocages :** limite d'appels du serveur MCP de Figma (offre Starter) atteinte une fois ; ça a remarché un peu plus tard.

**À faire :** Nicolas, valider la planche (C4) ; recopier les mentions de licence exactes avant le PDF.

### 2026-11-23 · S48 · Relecture du commit de Nicolas (Dylan)
**Aujourd'hui :**
- **Vérifié par le calcul** les chiffres de la bible v0.3 : couleurs de référence en OKLab, milieu rose d'OKLCH, courbe en S, déplacement de la spirale (57 % → 0,16 %), voisin le plus proche à 2,8 %. Tout est exact.
- **Incohérences corrigées :**
  - le cas 18 est remis au palier 1 (lundi) ;
  - le cas 22 passe au mercredi, car il a besoin du sondage (N7) ;
  - l'exemple du dossier §6 suit D-016 (valeurs locales par le serveur) ;
  - la bible donne un seul chiffre pour le déplacement (0,16 %) ;
  - la charge du mercredi est corrigée (7 h) ;
  - D-003 et D-007 à D-009 sont marquées validées ;
  - charte v0.5.
- **Backlog v1.2 :**
  - si la jonction réussit, A2b (vraie IA) commence le vendredi 11/12 ;
  - si Nicolas prend du retard, O4 passe au 11/01 ;
  - C3 : Dylan relit la v0.3, puis Nicolas retire les ✎ avant l'export PDF.

**Blocages :** aucun.

**À faire :** Dylan, relire la bible v0.3 (C3) ; le reste est inchangé (C4 à C11).

### 2026-11-23 · S48 · Relecture de la DA, du planning et des vecteurs (Nicolas, avec Claude Code)
**Plus tôt dans la journée :** relu la charte, le dossier et la bible v0.2 de Dylan ; donné mes avis sur le thème, les couleurs et les valeurs locales.
**Aujourd'hui :**
- **Vérifié par le calcul** (scripts hors dépôt, Node.js 24) : les cas 20 à 26 de Dylan sont exacts (cinq chaînes valides, hash, créneaux, producteurs, signatures, cas 22, 23 et 26) ; les contrastes de la bible aussi.
- **Bible DA v0.3 :**
  - la spirale ne tourne plus : l'angle suit le rang absolu et le rayon l'âge (déplacement moyen par message de 57 % à 0,16 % de la largeur, D-013) ;
  - couleurs interpolées en OKLab (le rose parasite d'OKLCH ressemblait à l'alerte, D-014), 11 vecteurs de couleur et courbe en S définie ;
  - échelle de la spirale mesurée (`c = 0,028`, profondeur 300, D-015), contraintes de rendu, bordure des champs, anneau de focus, glyphe de symbole simplifié, polices hébergées chez nous, sources libres de droits pour le moodboard.
- **Dossier v0.8 et backlog v1.1 :** valeurs locales calculées par le serveur de l'application (D-016) ; palier 1 en deux temps, rattrapage relevé à 5 h, appel réel à l'IA en S2 (D-017) ; répartition N1, N8 et T1 reportée dans le dossier §10 ; deux risques ajoutés (estimations, saccades du Canvas).

**Blocages :** aucun.

**À faire :**
- Nicolas : valider les changements ✎ de la bible (C3) ; moodboard, symbole, glyphe et esquisses dessinées (C4 à C6).
- Dylan : relire les décisions D-013 à D-017 ; confidentialité d'OpenRouter (C8) ; export PDF (C10).
- Les six : dépôt commun (O1) ; qui dépose la spec sur Moodle jeudi avant 12h30.

**Décisions :** D-013 à D-017 (decisions.md).

### 2026-11-23 · S48 · Relecture complète et corrections (Dylan)
**Aujourd'hui :**
- **Vecteurs :** nos cas 20 à 26 sont écrits pour la spec v1.0 (`tests/vectors/`), avec une chaîne de hauteur 12 et de vraies signatures. Ils sont vérifiés en Node.js et en Python. Les vecteurs v0.5 et les exemples v0.2 sont archivés (`docs/spec-commune/archives/`).
- **Bible DA v0.2 :**
  - le contour ne sert plus qu'à la prévision ; l'origine est donnée par des satellites ;
  - spirale avec le plus récent au centre (image de dépression satellite), bornée à 400 messages ;
  - typographie Recursive ;
  - couleurs de l'interface séparées de celles de l'œuvre ;
  - grille de l'écran ;
  - nom *Front commun*.
- **Dossier v0.7 :**
  - toutes les `[PROPOSITION]` sont transformées en décisions ;
  - le §6 renvoie à la bible au lieu de la recopier ;
  - un refus de l'IA sur un lot ne masque plus tout le lot.
- **Charte v0.4 :** calcul exact des valeurs locales et lexique `l1` (50 entrées) ; colère froide à `energie` 0,55.
- **Autres documents :**
  - backlog v1.0 complet : tâches estimées, priorités, plan du soir pour S50 et S2, S49, oral ;
  - environnement : la machine du nœud s'appelle `noeud-c` ;
  - décisions D-003 à D-012 ;
  - propositions de précisions pour la spec v1.1.

**Blocages :** aucun.

**À faire :**
- Nicolas : valider les changements ✎ de la bible (C3), puis moodboard, symbole et esquisses.
- Dylan : réglage de confidentialité d'OpenRouter (C8), export PDF (C10).
- Les six : dépôt commun (O1).

**Décisions :** D-003 à D-012 (decisions.md).

### 2026-11-23 · S48 · Bible DA v0.1 et dossier v0.6
**Fait :**
- Premier jet de la bible DA, avec les 8 éléments. Il reprend les choix de Nicolas : palette à couleurs-clés, phyllotaxie, prévision et observation, brume.
- Dossier v0.6 : les 4 incohérences relevées par Nicolas sont corrigées.

**À faire (Nicolas) :** reprendre la bible ; dessiner le moodboard, le symbole et les 3 esquisses ; demander un retour à C. Surribas.

### 2026-11-23 · S48 · Charte v0.3 (avis de Nicolas sur l'œuvre)
**Fait :**
- Charte :
  - météo et éléments réunis (« le ciel est fait des quatre éléments ») ;
  - le ton des messages des autres nœuds est lu, valeurs neutres seulement pour un message vide de sens ;
  - colère froide = feu bleu ;
  - 6 exemples, dont 3 difficiles ;
  - lexique pour les valeurs locales ;
  - brume pour les messages masqués ;
  - mots interdits comparés en mots entiers ;
  - phrase d'exemple qui change ;
  - test auprès de 3 personnes.
- Dossier §6 : prévision puis observation, fond collectif, origine du nœud, courbe de contraste, bulletin météo.

**À faire :** bible DA (palette à couleurs-clés), liste de mots et lexique, test de la charte.

### 2026-11-23 · S48 · Corrections après l'avis de Nicolas
**Fait :**
- Dossier :
  - règle de déclenchement des lots (10 messages, ou 45 s, avec au moins 30 s entre deux requêtes) ;
  - retraitement des messages en valeurs locales ;
  - masquage côté serveur, avec les mêmes règles pour tous les messages ;
  - cas 20 à 26 sous forme de fichiers de scénario ;
  - réessais si l'IP Tailscale n'est pas encore là ;
  - palette renvoyée à la bible DA ;
  - mise en forme de la légende.
- Charte v0.2 : « service d'IA extérieur », extraction du JSON de la réponse, espaces retirés sans message, §4.3 sur la confidentialité.

**À faire :**
- vérifier le réglage de confidentialité d'OpenRouter ;
- bible DA (Nicolas) ;
- transformer les `[PROPOSITION]` en décisions ;
- backlog.

### 2026-11-23 · S48 · Répartition décidée, quota OpenRouter
**Décisions (à deux) :**
- Dylan : nœud, IA et prompt, dossier.
- Nicolas : application, œuvre et bible DA.
- À deux : tableau des valeurs de la charte, cas 20 à 26.
- Chacun relit l'autre.

**Fait :** le dossier passe en v0.5 :
- répartition nominative ;
- IA par lots de 10 messages, un seul nouvel essai, compteur journalier en base, IA simulée en développement, 30 requêtes réservées pour l'oral ;
- application ouverte sur notre PC, avec `APP_HOST` en variante.

Le prompt de la charte passe en lots.
**À faire :** savoir qui dépose la spec sur Moodle jeudi 12h30. Questions aux profs : vecteurs en S49 (fichiers JSON, pas du code) ; alterner nos deux clés OpenRouter.

### 2026-11-23 · S48 · Charte éditoriale v0.1
**Fait :** la charte est écrite. Elle contient :
- la consigne « Quel temps fait-il en vous ? » ;
- 4 valeurs, plus `masquer` ;
- le prompt `p1`, avec 3 exemples ;
- le filtre avant signature, sans IA ;
- le masquage par une trace grise dans l'œuvre.

Le §6 du dossier est aligné sur la charte.
**À faire :** valider la charte à deux ; tester le prompt (10 envois par exemple) avant le 07/12 ; écrire la liste de mots interdits ; bible DA.

### 2026-11-23 · S48 · Dossier de binôme v0.4
**Fait :** corrections après relecture :
- confirmation d'un message par le temps ;
- IA en parallèle, avec un quota journalier et un repli local ;
- `events` lus par sondage, `busy_timeout` ;
- cas de test répartis par palier ;
- port 8080 sur l'IP Tailscale ;
- règles pour beaucoup de messages ;
- nouveaux risques (quota, veille, SQLite).

`02-spec-commune.md` devient un renvoi vers la v1.0, et D-002 est marquée comme remplacée.
**À faire :** répartition nominative ; charte puis bible DA, puis recopie dans le §6 ; vérifier le quota OpenRouter ; demander à l'équipe pour la S49 et un éventuel crédit.

### 2026-11-23 · S48 · Spec commune v1.0
**Fait :** `docs/spec-commune.md` passe en v1.0, la version validée par les six : 20 décisions actées, exemples et justifications dans chaque section. Le PDF et la v0.6 sont archivés dans `docs/spec-commune/`.
**À faire :** déposer sur Moodle avant le jeu. 26/11 à 12h30 ; mieux mettre en page le tableau 6.3 du PDF ; points ouverts O1 à O3 ; D-002 (Google Doc) est remplacée par la décision 14 (dépôt GitHub).

### 2026-11-23 · S48 · Spec commune v0.6
**Fait :** relecture de la v0.5 du groupe et passage en v0.6 : ordre des règles 3.1 corrigé, exceptions et limites écrites, 22 cas de test à répartir. Les anciennes versions sont archivées dans `docs/spec-commune/`.
**À faire :** soumettre la v0.6 aux six ; demander qui est « Ren », cité dans la v0.5.

### 2026-11-23 · S48 · Spec commune : Google Doc
**Décision :** la spec commune sera un Google Doc partagé à six (D-002). Parade à l'historique faible : versions nommées + export dans `docs/spec-commune/` du dépôt.
**À faire :** créer le Google Doc (copier la trame de `02-spec-commune.md`), inviter les cinq autres, coller le lien dans le README et la spec.

### 2026-11-23 · S48 · Binôme 1 connu
**Fait :** binôme 1 = Mouhamed Al Amine Bah + Hugo Delpuech : les six sont connus. Nicolas et les enseignants sont déjà invités sur le dépôt.
**À décider :** où vit la spec commune (dépôt partagé à part ou dossier dans un dépôt).

### 2026-11-23 · S48 · Binômes formés (Moodle)
**Fait :** binôme 3 = Dylan Belledent + Nicolas Rapuzzi--Pisarczyk ; binôme 2 (complet) = Maxens Sevilla + Rahim Tamhaev ; binôme 1 encore vide (0/2).
**Blocages :** il manque deux personnes pour le binôme 1, donc pas encore les « six » de la spec commune.
**À faire :** noms dans le dossier de binôme, accès GitHub à Nicolas et aux enseignants.

### 2026-11-23 · S48 · Lancement
**Fait :** lancement de la SAÉ, lecture du sujet, création du dépôt et de la structure de documents (README, docs/, journal).
**Aujourd'hui :** former les binômes, lancer la spec commune.
**Blocages :** binômes pas encore formés ; clé Tailscale « à venir » sur Moodle.
**Décisions :** voir [decisions.md](decisions.md) (aucune technique pour l'instant : semaine sans code).
