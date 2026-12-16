# Décisions

Un choix = un bloc court : contexte, décision, pourquoi, ce qui est écarté. Plus récent en haut.

## Modèle
```
### D-00X · Titre
- **Date :** AAAA-MM-JJ
- **Contexte :** …
- **Décision :** …
- **Pourquoi :** …
- **Écarté :** … (et pourquoi)
```

---

### D-081 · Convention des messages de commit, vérifiée par un hook, et noms réels dans l'historique
- **Date :** 2026-12-16 · D1 (conduite de projet)
- **Contexte :** relecture des 40 derniers commits : aucun corps de message (`88e8016` : 30 fichiers, +7 598 lignes, D-071 à D-079 sous une seule ligne) ; titres de 125 à 305 caractères, coupés par GitHub ; six préfixes différents (`feat(o3):`, `O3 :`, `T4 :`, `Journal :`, `/admin :`, sans préfixe) ; les commits O3 ne renvoient plus à leur issue ; un commit « en cours » ; auteurs sous pseudo (`Moxolote`, `hextra`) alors que la conduite de projet est notée individuellement.
- **Décision :**
  - **Titre** `type(tâche): résumé`, 72 caractères au plus. Types : `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `chore`, `style`. Tâche : code du backlog en minuscules (`n5`, `a2b`, `p2`, `o3`, `t4`, `o3/o8`) ou `journal`, facultative.
  - **Corps** après une ligne vide : ce qui change et pourquoi (renvoi à la D-0xx), puis comment c'est vérifié (`npm test : N / 0`, capture, planche). **Pied** : `refs #NN`.
  - **Un commit = une décision ou une tâche**, pas de travail « en cours » poussé ; une PR par lot cohérent, fusionnée sans attendre des dizaines de commits.
  - **Vérification** : `scripts/verifier-commit.js`, appelé par le hook `.githooks/commit-msg`. Il **refuse** un titre hors format ou trop long, l'absence de ligne vide après le titre et un co-auteur Claude ; il **avertit** sans bloquer si le corps, l'issue liée manquent ou si le titre dit « en cours ». Fusions, `Revert`, `fixup!` et `squash!` sont exemptés. Testé par `tests/verifier-commit.test.js`.
  - **Activation** : `npm install` lance `scripts/installer-hooks.js` (script `prepare`), qui règle `core.hooksPath=.githooks` et `commit.template=.gitmessage` (modèle commenté affiché par `git commit`).
  - **`.mailmap`** : `Moxolote` → Dylan Belledent, `hextra` → Nicolas Rapuzzi--Pisarczyk, pour `git log`, `git shortlog -sn` et `git blame`.
  - L'historique déjà poussé n'est **pas** réécrit (branches partagées, PR ouvertes) : la convention vaut à partir de D-081.
- **Pourquoi :** l'historique est la trace de la conduite de projet (10 %, individuelle) et sert à l'oral ; des titres courts et homogènes se lisent dans `git log --oneline` et sur GitHub ; le corps garde le « pourquoi » à côté du code ; le lien à l'issue fait avancer le tableau GitHub Project (D-032). Appliqué aux 40 derniers commits, le vérificateur en aurait refusé 37.
- **Écarté :** commitlint et husky (dépendances npm en plus pour une règle de 60 lignes) ; une vérification seulement en CI (le refus arriverait après le push, trop tard pour corriger sans réécrire) ; bloquer l'absence de corps ou d'issue (trop strict pour un correctif d'une ligne : simple avertissement) ; réécrire l'historique (casserait les branches des deux binômes et la PR #84) ; changer `user.name` seul (ne corrige pas les commits passés, que le `.mailmap` couvre).

---

### D-080 · Correctif d'échelle des barques amarrées, clapotis à fleur d'eau et maçonnerie jointive de la digue (O3)
- **Date :** 2026-12-13 · O3 (branche `feat/o3-decors`)
- **Contexte :** sur capture du port, les barques amarrées apparaissaient étirées en longueur (×1,9 à ×2,7) et s'emboîtaient les unes dans les autres ; de fines fentes verticales laissaient aussi filtrer l'eau entre les blocs de pierre de la digue.
- **Décision :**
  - **Réinitialisation `dummy.scale.set(1, 1, 1)` (`port.js`)** : `animer()` appliquait `dummy.scale.set(sc * 0.85, 1, sc * 1.9)` aux anneaux de clapotis sans remettre l'échelle à `1` pour la barque suivante (ni pour la trame suivante), ce qui étirait et faisait pulser chaque coque. Le reset explicite redonne aux barques leurs proportions exactes (`0,74 × 0,28 u`) et leur espacement libre.
  - **Clapotis à fleur d'eau (`port.js`)** : anneaux abaissés à `y + 0,008` (au lieu de `y + 0,04` qui coupait la coque) avec opacité douce `0,32`.
  - **Blocs de digue jointifs (`port.js`)** : corps de maçonnerie légèrement recouvrant (`l + 0,004`) pour supprimer toute fente transparente, tout en gardant les joints nets (`l − 0,03`) sur le dallage supérieur.
  - **Audit & test (`tests/village.test.js`)** : vérification de tous les `dummy.scale` du dossier `oeuvre/` (seul `port.js` fuyait) et assertion de non-déformation `(1, 1, 1)` + espacement `> 0,85 u` entre barques.
- **Pourquoi :** corrige immédiatement la déformation et les collisions des barques au port et empêche toute régression similaire.
- **Écarté :** allonger le ponton (inutile une fois l'échelle des barques revenue à `1`).

---

### D-079 · Lacs en cuvette fermée 360°, rivières encaissées en thalweg à shader organique et place pavée sans couture ni empiètement de digue (O3 / O8)
- **Date :** 2026-12-13 · O3 / O8 (branche `feat/o3-decors`)
- **Contexte :** trois retours visuels sur captures après D-078 : (1) les lacs placés sur des pentes avaient une moitié de miroir d'eau flottant dans le vide et côtoyaient les troupeaux ; (2) les rivières ressemblaient à un ruban rayé posé sur l'herbe puis plongeant en carré par-dessus une falaise au-dessus de l'océan ; (3) sur la place du marché, la digue du port et ses marches mordaient directement sur les dalles pavées, une jonction en bordure créait une oreille grise avec encoche, et les abords sableux/bruns empiétaient sur le pourtour.
- **Décision :**
  - **Vrais lacs en cuvette d'altitude absolue (`nature.js`, `scene.js`)** : sélection notée privilégiant les vallons plats/concaves (hors troupeaux, bergers, balises, champs, villages et rues) ; `preparerNiveauxLacs` fixe le niveau absolu `yEau` sous le 15e centile du pourtour naturel, et `appliquerLacs` sculpte une cuvette C1 continue dans le maillage visuel (sans toucher `etat.h` → T6 intact) : fond concave franc (`(u/1,02)^1,85`) jusqu'à `~−0,90 u` (gravier/limon sombre visible par transparence, zéro langue de terre dans le bassin), berge fermée garantie `>= yEau + 0,28 u` sur 360° (zéro eau flottante possible), fondu lisse vers le relief alentour jusqu'à `2,15 × rl`. Miroir d'eau à 5 anneaux avec profondeur réelle `aProf` par sommet et fondu croisé `aFondu` vers 0 au droit d'un exutoire (supprime toute arête rectiligne visible sur l'eau), shader fBM organique (reflets, scintillements, transparence progressive), petit ponton de bois sur pieux (`geometriePontonLac`) et rochers moussus de rive.
  - **Hydrographie logique et rivières encaissées (`nature.js`, `scene.js`)** : évaluation et tri des cours d'eau candidats (exutoires naturels de lacs en priorité avec seuil plat ancré à `0,78 × rl` au niveau exact `lac.yEau` + sources rocheuses de montagne abritées par un amas de rochers moussus `geometrieRocherSource`) en favorisant les thalwegs doux et en rejetant les plongeons sur falaise côtière abrupte. `preparerNiveauxRivieres` calcule une ligne d'eau strictement décroissante jusqu'au niveau marin (`−0,025`) ; `appliquerRivieres` creuse un vrai chenal en U (`min(yT, yEau − 0,28 u)`) et garantit des berges solides `>= yEau + 0,16 u` des deux côtés sur terre tout en désactivant le relèvement de berge dans `lacInfo.bassin` (aucune languette de terre dans le lac) et en ouvrant naturellement l'estuaire. Surface d'eau plane à 5 sommets rentrant dans les berges, shader fBM organique étiré dans le courant (zéro rayures/points réguliers) avec fondu croisé `aOrigLac` à la sortie du lac et fondu `aProg` à la source et dans l'océan. Arbres, rochers, galets, roseaux et herbes filtrés hors du lit et de la gorge d'exutoire.
  - **Place pavée architecturale et digue dégagée (`port.js`, `rues.js`, `scene.js`)** :
    - `digue()` (`port.js`) projette les places dans le repère du port et recule son départ `d0` devant la bordure de la place (0 sommet de digue ou marche dans la place).
    - `rues.js` élève la place en 24 segments / 4 couronnes concentriques en pierre calcaire (anneau d'ardoise autour de la fontaine + assises décalées + bordure ancrée) à `max(yC + 0,044, yMaxSol + 0,028)` (zéro percée de sol), supprime les disques de `jonction` en bordure de place (`< 1,38 × r`) et prolonge proprement les rues arrivantes jusque dans la couronne pavée à niveau.
    - `scene.js` renforce le terrassement des places (`r0 = 1,24 × r`, `poids = 4`), interdit `terreChemin` autour de la place et adoucit le sable de plage immédiat en esplanade verte soignée.
- **Pourquoi :** assure une cohérence géologique, hydraulique et architecturale démontrable mathématiquement (0 pixel d'eau flottante sur 360°, 0 berge de rivière dépassée, 0 sommet de digue dans la place).
- **Écarté :** soustraction relative simple pour les lacs/rivières (conservait le dévers des versants et faisait flotter l'eau côté aval) ; motifs sinusoïdaux périodiques dans le shader d'eau (aspect toboggan artificiel).

---

### D-078 · Lacs vivants creusés, rivières 100 % continues hors champs et place du marché animée (O3 / O8)
- **Date :** 2026-12-13 · O3 / O8 (branche `feat/o3-decors`)
- **Contexte :** deux retours visuels sur captures après D-077 : (1) le ruban de rivière se coupait sur les bosses convexes et les falaises (pas de 0,67 u trop large + lissage vers le bas), traversait deux champs cultivés et avait des motifs trop laiteux ; il manquait aussi de vrais lacs intérieurs ; (2) la place du marché paraissait figée (8 badauds immobiles en cercle, bancs vides, pigeons quasi fixes, filets/casiers du port dépassant sous un étal).
- **Décision :**
  - **Vrais lacs intérieurs vivants (`nature.js`, `scene.js`, `admin.js`)** : génération déterministe jusqu'à **3 lacs** organiques (`r = 0,52..0,80 u` logiques, soit ~6 à 9 u de diamètre à `E = 5,6`) dans des vallons entourés de terre douce, loin des villages, rues, champs et volcan. `creuserLacs` creuse une cuvette visuelle dans le maillage terrain (avec bordure sableuse/humide, sans toucher `etat.h` → T6 intact), le miroir d'eau plan se cale juste sous le rebord bas (zéro eau flottante), et chaque lac s'anime de **roseaux** agités par le vent, **nénuphars fleuris**, galets de rive et **canards** nageant en huit avec leurs rides. Arbres, rochers et herbe sont filtrés hors des lacs.
  - **Rivières 100 % continues hors champs (`nature.js`)** : évitement et rejet strict des champs cultivés (`distanceChamp`) ; ré-échantillonnage dense tous les `~0,20 u` monde collé strictement au-dessus de la vraie surface `yTerrain` à chaque section (`+0,068 u` au centre, jamais abaissé sous la crête) avec shader à filets fins de courant et cascades d'écume sur les pentes fortes.
  - **Place du marché vivante (`campagne.js`, `faune.js`, `cultures.js`, `rues.js`, `port.js`)** :
    - **Flâneurs animés (`etatFlaneur`)** : 8 à 10 visiteurs circulent en continu d'étal en étal et autour de la fontaine par arcs polaires lissés (sans jamais couper la fontaine), s'arrêtent pour regarder les étals ou bavarder puis repartent.
    - **Bancs habités (`geometrieAssis`)** : bancs recalés sur la surface pavée (`rues.js`) avec 1 à 2 habitants assis dessus qui tournent la tête, discutent entre voisins et regardent passer la foule.
    - **Pigeons vifs, marchands expressifs et fanions au vent** : 9 pigeons qui trottinent, picorent et volettent en petits arcs sur les pavés ; marchands plus gestuels ; **guirlandes de fanions colorés** tendues entre les étals dont les pointes battent dans le vent commun (`cultures.js`) ; casiers et filets de `port.js` écartés de la place pour ne jamais toucher un étal.
- **Pourquoi :** corrige immédiatement la continuité physique des rivières, répond à la demande de vrais lacs et rend la place centrale chaleureuse et vivante en gros plan.
- **Écarté :** creuser les lacs dans `etat.h` (aurait altéré les empreintes T6 et l'équilibre des villages) ; faire marcher les flâneurs en ligne droite (traverseraient la fontaine).

---

### D-077 · Forêts vivantes, rivières animées, ruines à lanterne, sillages enrichis, bloom léger (`O7a`) et paysage sonore procédural (O3 / O7 / O8)
- **Date :** 2026-12-13 · O3 / O7 / O8 (branche `feat/o3-decors`)
- **Contexte :** l'archipel dispose désormais de grands massifs forestiers (`D-073`), d'une navigation rapprochée (`D-074`) et de villages/ports polis (`D-075`, `D-076`) ; pour renforcer l'effet « maquette vivante » et boucler les enrichissements `O7a` / `O7b` / `O8` de la bible DA (§6.5), il manquait la vie des forêts, l'eau douce courante, les ruines côtières à lanterne de nœud, le halo doux sur les sources lumineuses et une ambiance sonore optionnelle.
- **Décision :**
  - **Forêts vivantes & eau douce (`app/public/oeuvre/nature.js`, 100 % déterministe)** :
    - **Rivières animées + petits lacs** (jusqu'à 4 cours d'eau issus en priorité des messages `tristesse` en relief) : descente lissée par gradient avec méandre fBM et évitement doux des villages/rues/volcan jusqu'à la mer ou un lac d'altitude ; léger creusement visuel du lit dans le maillage de `scene.js` (sans toucher `etat.h`, T6 100 % préservé) ; ruban d'eau vive shaderisé avec courant animé, écume blanche sur les rapides/cascades (`aPente`) et galets de berge.
    - **Ruines solitaires (`O7b`, jusqu'à 6)** : arche de pierre moussue sur socle profond (`y = −0,45 u`), avec lanterne suspendue HDR à la couleur du nœud d'origine (double encodage §3.2) et halo doux la nuit.
    - **Cerfs & biches (`O8`, jusqu'à 12)** : petites hardes dans les massifs forestiers denses, pattes articulées aux genoux (`materiauVivant`), ramure sur les cerfs, cycle fluide guet/broutage/marche (`etatCerf`) sans glissement.
    - **Champignons de sous-bois (`O8`, jusqu'à 48 grappes)** au pied des arbres et **lucioles nocturnes (jusqu'à 72)** scintillant dès le crépuscule dans les clairières, prairies chaudes, ruines et berges de rivières.
  - **Sillages enrichis & Bloom léger (`bateaux.js`, `port.js`, `scene.js`, `admin.js`)** :
    - Sillage des voiliers allongé (`9,5 s`) avec ondulation des bras de Kelvin et crêtes/bulles d'écume animées derrière la poupe ; anneaux de clapotis doux autour des barques amarrées au port.
    - Chaîne post-processing `EffectComposer` (`HalfFloatType`, sans MSAA sur le FBO pour éviter `gl.invalidateFramebuffer()` lors du blend additif d'`UnrealBloomPass`) + `UnrealBloomPass` (seuil HDR `0,98` pour ne faire rayonner que le magma, les phares, les lanternes et les lucioles sans laver les teintes diurnes ; force `0,20` le jour → `0,44` la nuit) + `OutputPass` + `FXAAPass`, débrayable depuis `/admin` (case **Bloom**) avec repli transparent vers `renderer.render`.
  - **Paysage sonore procédural (`app/public/oeuvre/son.js`, `index.html`, `style.css`, `oeuvre/index.js`)** :
    - Web Audio API pure (zéro fichier audio, bruits générés par Mulberry32 sans `Math.random()`), **strictement muet par défaut** (`AudioContext` créé uniquement au clic sur le bouton haut-parleur de la barre caméra ou touche `M`, coupé en arrière-plan).
    - 6 couches spatialisées selon la caméra, la houle et le ciel (`calculerMixageSonore`) : ressac de l'océan, brise forestière, murmure de rivière à proximité, grondement sourd près du volcan actif, mouettes lointaines le jour et grillons la nuit.
- **Pourquoi :** donne une profondeur sensorielle et poétique complète à l'œuvre (de la vue panoramique jusqu'aux sous-bois) tout en respectant strictement le déterminisme (T6), les plafonds GPU et l'accessibilité (muet par défaut, bloom débrayable).
- **Écarté :** creuser `etat.h` dans `sculpture.js` pour les rivières (aurait modifié les empreintes T6 et déplacé des maisons/ponts) ; charger des fichiers `.mp3` externes ou activer le son automatiquement (poids dépôt et gêne en exposition) ; seuil de bloom bas `< 0,85` (ferait baver les plages et les nuages en plein jour).

---

### D-076 · Prise réelle des charrettes, pêcheurs au bout des pontons, marches portuaires et enrochements ancrés (O3)
- **Date :** 2026-12-13 · O3 (branche `feat/o3-decors`)
- **Contexte :** cinq défauts de détail repérés sur captures rapprochées après l'activation du gros plan caméra (D-074) et de l'agrandissement du monde (D-073) : (1) le charretier marchait 25 cm devant ses brancards sans les tenir (écart exprimé en unités logiques `0,10 × E = 0,56 u` à `E = 5,6` alors que les brancards mesurent `0,30 u`, et bras ballants) ; (2) le pêcheur s'asseyait trop en retrait sur le ponton (`0,08 × E = 0,45 u` du bord), faisant traverser ses jambes dans les planches ; (3) le tablier des marchands formait une grande plaque blanche démesurée et les petits oiseaux de la place flottaient sans pattes à `+0,022 u` ; (4) la digue en pierre (`Y_QUAI = 0,46`) et le ponton (`Y_PONTON = 0,30`) s'arrêtaient en paroi verticale sans marches côté terre ; (5) les enrochements de la digue s'arrêtaient vers `y = −0,25 u` au-dessus du fond dragué (`−0,70 u`), flottant visiblement dans l'eau transparente, et quelques cailloux satellites de `rochers.js` pouvaient dépasser sur forte pente.
- **Décision :**
  - **Charretiers agrippés aux brancards (`faune.js`)** : création de `geometrieCharretier()` (279 triangles, jambes articulées aux genoux, bras fixes sur le buste tendus vers l'arrière et mains fermées en `[±0,068 ; 0,1745 ; −0,025]`, sans torsion de buste pour ne jamais lâcher la poignée) ; brancards de `geometrieCharrette()` ajustés à `z = +0,325` ; `etatCharrette(ch, t, E)` fixe l'écart charretier/charrette en distance physique constante (`0,335 / E` pour `E > 1,5`), et les roues reposent exactement sur la chaussée (`yCh = yTerrain + 0,012`).
  - **Pêcheurs au ras du ponton (`campagne.js`, `port.js`, `faune.js`)** : `campagne.js` stocke `bout` (`ponton.b`) et `dir` ; `ponton()` divise exactement le platelage entre `d0` et `d1` (aucune planche qui déborde) ; `faune.js` pose le pêcheur à `0,065 u` en retrait de `bout` sur `Y_PONTON + 0,015`, de sorte que l'assise repose sur la dernière planche et que les jambes pendent librement au-dessus de l'eau (bras rentrés dans le buste).
  - **Marchands & oiseaux de la place (`faune.js`)** : tablier blanc du marchand ajusté à la taille ; ajout de deux fines pattes oranges ancrées à `y = 0` sur `geometrieOiseau()` (67 triangles ≤ 80), posé à `ySurface + 0,002` avec ombre de contact.
  - **Escaliers d'accès et enrochements ancrés (`port.js`, `rochers.js`)** : ajout de 1 à 4 marches de pierre dallées + limon en gradins côté terre au pied de la digue (adaptées à `yTerrain`, ancrées jusqu'au fond) et de 1 à 3 marches de bois ancrées au pied de chaque ponton ; chaque bloc d'enrochement (`rocher()`) reçoit un socle rocheux évasé descendant jusqu'à `fond = −1,7 u` sous son chapeau facetté, complété par un second rang immergé formant un talus continu ; cailloux satellites de `rochers.js` rapprochés et enfoncement en pente renforcé (`0,14 + 0,44 × raideur`).
- **Pourquoi :** assure une vraisemblance physique complète en gros plan (`4,5 u`) à toutes les échelles du monde (`E = 3,4 → 5,6`), en restant léger en triangles et 100 % déterministe.
- **Écarté :** passer l'écart du charretier et du pêcheur en logique pur (se dérègle dès que `echelleMonde` grandit) ; ajouter des marches fixes sans tester `yTerrain` (s'enterreraient ou flotteraient selon le relief de la plage).

---

### D-075 · Pieds posés sur la chaussée exacte (`rues.hauteur`), épaules jointives et dégagement des balises (O3)
- **Date :** 2026-12-13 · O3 (branche `feat/o3-decors`)
- **Contexte :** en gros plan rue (rendu possible par D-074), deux défauts apparaissent sur captures : (1) les habitants avaient les pieds enfoncés dans les chemins (posés sur `ySol − 0,015 u` alors que la chaussée et la place sont à `ySol + 0,030..0,038 u`, soit 5 à 8 cm sous la surface ; épaules légèrement décollées du buste) ; (2) certaines balises de nœuds (placées à `(cx, cz)` sans filtre) se plantaient dans un phare, une maison, un arbre ou un pont (7 collisions détectées à 300 messages).
- **Décision :**
  - **Surface exacte de chaussée et de place (`rues.js`, `scene.js`, `faune.js`)** : `rues.js` expose `hauteur(lx, lz)` qui retourne la hauteur exacte du dessus de la rue, du carrefour ou de la place (marge `×1,15` couvrant aussi l'accotement lors des croisements). `scene.js` pose d'abord `decors.rues`, construit `ySurface = max(ySol, rues.hauteur)` et la passe à `cultures` et `faune`. Dans `faune.js`, tous les personnages et charrettes posent leurs semelles/roues au-dessus de `ySurface` (`+0,002` / `+0,004`) avec ombre de contact visible sur le pavage ; les racines de bras de `geometrieHabitant` et `geometrieMarchand` sont rentrées dans le buste (0 triangle en plus).
  - **Dégagement déterministe des balises (`campagne.js`, `scene.js`, `tests/outils-chevauchements.js`)** : `filtrerDecors` conserve les 60 balises et glisse par recherche en spirale déterministe toute balise tombant dans un phare, un bâtiment, un arbre, un rocher, un pont, un port, un champ ou une rue (0 collision sur 30..300 messages). `scene.js` pose `libres.balises` (et `arbres`, `phares`, `rochers`, `ambiance` sur `ySol`). Contrôle ajouté dans `outils-chevauchements.js`.
- **Pourquoi :** supprime les deux derniers artefacts visibles en gros plan sans supprimer aucune balise ni toucher aux tirages de base §6.1.
- **Écarté :** supprimer les balises en collision (fausserait le compte des 60 derniers messages, bible §6.3) ; surélever arbitrairement tous les piétons de `+0,035 u` (les ferait flotter dans l'herbe hors des rues).

---

### D-074 · Navigation caméra fluide : déplacement horizontal, zoom vers le curseur, vols vers les lieux et clavier (O3)
- **Date :** 2026-12-13 · O3 (branche `feat/o3-decors`)
- **Contexte :** jusqu'ici la caméra était figée sur le centre de l'archipel (`enablePan = false`, `minDistance = 24`, `near = 0,8`), empêchant d'explorer de près les villes, hameaux, forêts, fontaines, charrettes et îles périphériques d'un monde désormais agrandi jusqu'en `202 × 202 u`.
- **Décision :**
  - **Nouveau module `app/public/oeuvre/camera.js`** (100 % déterministe, testable dans Node) :
    - Déplacement horizontal libre sur le plan du sol (`enablePan = true`, `screenSpacePanning = false`), zoom vers le point sous la souris (`zoomToCursor = true`), gros plan jusqu'à `4,5 u` (`camera.near = 0,25`), vue quasi zénithale (`0,14 rad`) jusqu'au ras de l'horizon (`0,475·π`).
    - Suivi doux de l'altitude du terrain sous la cible, anti-collision relief/mer (`y ≥ max(0,9 ; ySol + 0,95)`) et clôture circulaire douce de l'archipel (`0,56 × tailleMonde`) qui entraîne cible et caméra ensemble sans torsion.
    - Vols cinématiques cubiques (`allerVers`) au **double-clic** sur le terrain ou la mer (raycast), au **clic sur n'importe quel nom de lieu** (`etiquettes.js` cliquables + correction du test d'occlusion sur la vraie taille `18·E + 2`), ou par cycle guidé (villes → hameaux → volcan → vue globale) ; annulés immédiatement dès que l'utilisateur touche la souris ou le clavier.
    - Pilotage clavier AZERTY et QWERTY (`ev.code` : `ZQSD`/`WASD`/Flèches, `A`/`E` pivot, `+`/`−` zoom, `Maj` boost, `R`/`Origine` vue globale, `V` lieu suivant), inertie douce et vitesse proportionnelle à l'altitude, coupé automatiquement quand le champ de message a le focus.
  - **Barre discrète de navigation caméra (`index.html`, `style.css`, `oeuvre/index.js`)** : pilule verre assortie à la console en bas à droite (vue d'ensemble, explorer les lieux/volcan, `+`/`−`, rotation auto douce débrayable et bulle d'aide des commandes).
- **Pourquoi :** rend l'exploration de l'archipel naturel et fluide à toutes les échelles (du panorama global jusqu'aux rues pavées) sur souris, trackpad, tactile et clavier, sans encombrer l'interface.
- **Écarté :** `screenSpacePanning = true` (fait plonger la cible sous la mer ou monter dans le ciel) ; bloquer `OrbitControls` pendant un vol sans annulation au clic (sensation rigide).

---

### D-073 · Enfants fluides en ronde, massifs forestiers denses et agrandissement physique progressif de l'archipel (O3)
- **Date :** 2026-12-13 · O3 (branche `feat/o3-decors`)
- **Contexte :** trois retours visuels de Dylan après D-072 : (1) les enfants en ronde couraient n'importe comment (la formule `ang = temps * (1,65 + 0,25·sin(0,7·temps))` avait une dérivée qui divergeait linéairement avec `temps`, les faisant accélérer puis reculer brutalement au bout de 20 s) ; (2) manque de vraies forêts denses (plafond à 80 arbres espacés d'1,1 u, ~50 affichés) ; (3) l'augmentation de finesse `128 → 512` ne changeait pas la taille physique du monde (`122,4 u` fixe), d'où l'impression que l'archipel ne grandissait pas avec les réponses.
- **Décision :**
  - **Jeu des enfants naturel (`faune.js`, `campagne.js`)** : fonction pure `etatEnfant(en, t, E)` à profil de vitesse trapézoïdal `troncon()` sans aucune dérive temporelle (vérifié sur 20 min simulées : `v ≤ 0,072 u/s` log., cap tangent exact, alternance course calme → pause tournée vers les camarades → inversion de sens) ; `corps` adouci (`foulee: 0,44`, `plie: 0,72`) et rayon de ronde élargi (`0,095 u` quand la place le permet).
  - **Vrais massifs forestiers (`decors.js`, `campagne.js`)** : `PLAFONDS.arbres` porté de `80` à `440` (toujours 12 `InstancedMesh` LOD0/1/2 au total, 0 appel de dessin en plus). Après la boucle de base §6.1, deux passes déterministes (`mulberry32(0x20260301)`) densifient les germes `joie` en bosquets serrés (`0,35 u`) puis peuplent les zones boisées fBM sur toutes les îles en gardant des clairières (jusqu'à **345 arbres affichés** à 300 messages, 0 chevauchement). `filtrerDecors` dégage aussi rues 3D, ponts, rondes et houppiers contre façades.
  - **Agrandissement physique progressif de l'archipel (`scene.js`, `cultures.js`, `rues.js`, `faune.js`, `ambiance.js`, `admin.js`)** : `echelleMonde(nbMessages)` fait réellement grandir le monde de `3,4` (`122 × 122 u`) à `5,6` (`202 × 202 u`, **×2,7 en surface**) entre 8 et 300 réponses, tandis que maisons, arbres, bateaux et habitants gardent leur échelle humaine. La hauteur suit doucement (`×(E/3,4)^0,55`), la géométrie du terrain se met à l'échelle sans réallocation (transition douce 1,5 s incluse), la carte d'ombre (`±129 u`), le `maxDistance` caméra (`395`), la brume, le fond marin (`−5,2`), les couloirs de nuages, le pas de plantation des champs, la largeur des rues et la cadence des piétons/charrettes/bêtes s'adaptent automatiquement. Affichage `monde 202 × 202 u · terrain 512 × 512` dans `/admin`.
- **Pourquoi :** rend la croissance collective immédiatement perceptible à l'œil nu, couvre les îles de forêts crédibles et corrige définitivement le comportement des enfants, tout en gardant la grille logique `48 × 48` (T6) et zéro chevauchement.
- **Écarté :** reculer automatiquement la caméra quand le monde grandit (annulerait l'impression visuelle d'agrandissement) ; multiplier `temps` par une fréquence variable pour les enfants (dérive non bornée).

---

### D-072 · Rues naturelles sur le relief, fin des pitons artificiels et finesse adaptative du terrain jusqu'en 512 × 512 (O3)
- **Date :** 2026-12-13 · O3 (branche `feat/o3-decors`)
- **Contexte :** sur capture de Port-Braise à 300 messages, un phare voisin du centre créait un piton vert vertical de +1,2 u au milieu de la ville (sa terrasse utilisait l'altitude brute avant la nappe), une rue grimpait droit dessus (les phares manquaient dans `genants` et Dijkstra ne pondérait pas la pente), et les chaussées se tordaient de biais sur les talus latéraux (`yBord` sans plafond). Dylan demande aussi que la finesse globale du terrain augmente avec le nombre de réponses jusqu'en `512 × 512`.
- **Décision :**
  - **Routage des rues selon le relief et contournement des phares (`campagne.js`)** : ajout des phares dans `genants` avec anneaux de 8 points de contournement ; coût Dijkstra pondéré par dénivelé, bosse intermédiaire et pente maximale (`w = d + 4,2·dh + 6,5·bosse + 1,6·d·max(0, maxP − 0,24)`) ; promotion des micro-tronçons en terre coincés entre deux rues pavées ; déduplication des points trop proches (< 0,008 u).
  - **Relief naturel sans piton et assises de rues (`scene.js`)** : nappes des lieux calculées *en premier* (incluant tout phare situé à < 2,2 u d'un bâtiment du lieu, `k = 0,26`, `r0 = 2,0`, `r1 = 5,8`), puis terrasses des phares posées sur `yNappe` (le phare de Port-Braise passe de 2,21 u à 1,31 u, en douceur avec le moulin à 1,24 u). Ajout d'assises douces sous les rues (`r0 = 0,34`, `r1 = 1,45`, poids `0,24` afin que les seuils des maisons priment toujours : écart porte-sol max ramené à 0,005 u). Suppression des taches brunes `cheminsPeints` sous les rues 3D.
  - **Chaussées planes, murets ancrés, anti-pliage et marches (`rues.js`)** : dévers transversal borné (`±0,014 u` pavé, `±0,022 u` terre), lissage longitudinal de l'axe, murets de soutènement / talus ancrés jusqu'à `min(ySol, yBord) − 0,14 u`, limitation asymétrique de la demi-largeur côté intérieur des virages serrés (0 triangle retourné vers le bas), marches de pierre (giron plat + contremarche verticale) sur les tronçons pavés de pente > 24 %, carrefours et places à bordure ancrée.
  - **Finesse adaptative jusqu'en 512 × 512 (`scene.js`, `admin.js`)** : fonction pure `resolutionTerrain(nbMessages)` (`128` < 15, `192` < 60, `256` < 130, `384` < 220, `512` ≥ 220) qui fait évoluer à la fois la géométrie du terrain (perturbation réduite à `0,28 · pas` pour des facettes propres) et la carte de profondeur océanique (`seg + 1`), tout en conservant la grille logique de sculpture à `48 × 48` (compatibilité T6 / bible §6.4). Grille spatiale `32 × 32` pour `appliquerTerrasses`, boîtes englobantes et cache par palier : un recalcul complet en `512 × 512` (263 169 sommets) prend ~35 ms. Affichage de la résolution active dans `/admin`.
- **Pourquoi :** supprime intégralement les reliefs aberrants et les rues tordues visibles en gros plan, tout en offrant un archipel de plus en plus fin à mesure que la chaîne collective grandit.
- **Écarté :** agrandir la grille logique de `terrain.js` au-delà de `48 × 48` (casserait la bible §6.4 et les empreintes déterministes T6) ; garder une boucle linéaire sur les 477 terrasses en `512 × 512` (trop lent lors du défilement dans `/admin`).

---

### D-071 · Bâtiments ancrés et enrichis, rues pavées sans superposition, vie complète des villes, charrettes et fontaine animée (O3)
- **Date :** 2026-12-13 · O3 (branche `feat/o3-decors`)
- **Contexte :** retour de Dylan sur D-070 : portes de maisons et chemins dans le vide, chemins moches (13 rubans empilés au même endroit), envie de nouveaux bâtiments, vie des villes incomplète (marchands, rondes d'enfants et linge à 0 dans le calcul ; aucun affichage), souhait de charrettes traversant chaque ville et d'une fontaine animée.
- **Décision :**
  - **Ancrage et génération (`village.js`, `scene.js`, `maisons.js`)** :
    - `constructible` vérifie l'emprise sèche (4 côtés) ; `orienterMaison` choisit une orientation à seuil plat, sec et dégagé (tournée vers la place/rivage ou la courbe de niveau, jamais vers l'eau, un à-pic ou un voisin) ; trame élargie à 0,50 u en ville et 0,58 u en hameau.
    - Terrasses fusionnées par moyenne pondérée `w = f / (1,02 − f)` (indépendante de l'ordre : une maison plus basse ne creuse plus sous le seuil de sa voisine) et étendues en capsule devant chaque porte ; nappe aplatie (`k = 0,30`).
    - Maisons, cultures et port posés sur la hauteur du maillage réellement rendu (`ySol`), avec calage sur `min(yCentre, yPorte + 0,02)`. Tous les soubassements, perrons à double marche, socles d'auvents et appentis descendent jusqu'à `−0,40 u` (écart porte-sol max mesuré : 0,085 u sur les 35 maisons à 300 messages, contre 0,33 u avant).
  - **Nouveaux et meilleurs bâtiments (`maisons.js`, `village.js`, `apercu-village.html`)** :
    - 4 maisons existantes enrichies (perrons ancrés, chaînes d'angle, jardinières fleuries, balconnet, longère centrée à appentis ancré, chapelle à cloche et contreforts ancrés, moulin à garde-corps de galerie).
    - 3 nouveaux modèles de maisons (`colombage` à encorbellement, `boutique` à auvent rayé, vitrine et enseigne, `manoir` à tourelle octogonale) + 1 nouvel édifice civique réservé dès la fondation (`mairie` / beffroi à horloge dès le 75e message), tous en 3 LOD (≤ 900 tri. LOD0, ≤ 120 tri. LOD2).
  - **Rues, places et mobilier (`campagne.js`, `rues.js`)** :
    - Graphe de rues vérifiant sol sec/pente et dédupliqué en chaînes maximales uniques (0 doublon, fin du z-fighting).
    - Profil bombé à 5 points avec jupes latérales enterrées (`−0,034 u`) pour ne jamais flotter sur un dévers ; rues principales de la ville pavées avec bordures de granit, ruelles et villages en terre battue jalonnée de pierres plates, disques de carrefour, place pavée concentrique, réverbères de rue allumés la nuit et bancs autour de la place.
  - **Vie des villes corrigée, affichée et animée (`campagne.js`, `cultures.js`, `faune.js`, `materiaux.js`)** :
    - **Marchands** (4 derrière les étals) : réserve de la place et étal propre exclus du blocage ; `geometrieMarchand` à tablier blanc et béret, gesticulant face aux clients.
    - **Voisins qui bavardent** (jusqu'à 8 groupes de 2-3) : affichés en `figurants` / `figurantsChapeau`, prenant la parole à tour de rôle (hochements, gestes, regards).
    - **Enfants qui jouent** (jusqu'à 4 rondes, 1 par lieu ≥ 4 maisons) : recherche en spirale sur l'herbe dégagée ; affichés à l'échelle enfant (~0,62) courant en ronde avec foulées vives.
    - **Linge qui sèche** (jusqu'à 12 cordes) : placement par cadre orienté exact (`cadreMaison`) derrière ou sur le côté sans auto-collision ; `geometrieLinge` animé dans le vent commun via l'option `linge` du shader `materiauVivant` (haut fixé à la corde, bas qui flotte).
    - **Charrettes traversant chaque lieu habité** (2 en ville + 1 par village/hameau) : `geometrieCharrette` chargée + `geometrieRoue` tournant au prorata exact de la distance + charretier devant entre les brancards + inclinaison sur la pente + lanterne au crépuscule ; la foule (`creerFoule`) cède le passage aux charrettes.
    - **Fontaine animée** (`cultures.js`) : bassin sculpté ancré + 64 gouttelettes animées (jet central en panache + 4 arcs paraboliques + éclaboussures) + 5 rides concentriques.
    - **Vie globale** : papillons au-dessus des champs fleuris et jardins, petits oiseaux/pigeons qui picorent autour de la place.
- **Pourquoi :** rendre la maquette vivante, lisible et crédible jusqu'au gros plan, sans aucun élément flottant ni chevauchement, en restant 100 % déterministe et léger en appels de dessin.
- **Écarté :** terrasses appliquées séquentiellement (creusaient sous les portes voisines) ; rubans de rues indépendants par maison (13× superpositions) ; placement des rondes sur les mêmes candidats à 0,20 u de l'axe que les bavards (toujours rejetés par la marge rue).

---

### D-070 · Gens et bêtes à l'échelle, vraies rues, foule sans contact, genoux (O3, en cours)
- **Date :** 2026-12-12 · O3 (branche `feat/o3-decors`)
- **Contexte :** retour de Dylan : les gens se touchent, les mouvements ne sont pas réalistes, il n'y a pas vraiment de chemins, les fleurs sont plus grandes que les gens.
- **Décision :**
  - Échelle : herbe (×0,4 en hauteur), fleurs (×0,36), blé (~1 m), lavande et tournesols réduits ; bêtes à l'échelle d'un habitant de 1,75 m (`TAILLES` : mouton 0,6, vache 0,72, cheval 0,8, chien 0,55), foulées et emprises au sol réduites d'autant.
  - Rues (`vieDesRues`, `rues.js`) : de chaque porte, le plus court chemin vers la place, le port ou une tête de pont, une rue déjà tracée coûtant 2,5 fois moins (les rues se rejoignent en arbre) ; ruban de terre battue posé sur le sol réellement dessiné (`hauteurMaillage`). Les habitants ne marchent que sur les rues, trajets « tirés » sans épingle à cheveux.
  - Foule (`creerFoule`) : chacun suit son horaire avec sa propre horloge, ralentit derrière quelqu'un, cède le passage au carrefour, attend face à quelqu'un d'arrêté, et s'écarte avant de croiser (écart prévu sur la seconde à venir, perpendiculaire au mouvement relatif). Testé : jamais moins de 0,035 u entre deux habitants.
  - Genoux (bas de membre = partie + 10) pour les gens et les bêtes, buste qui tourne et corps penché chez l'habitant.
- **Écarté :** pas de côté choisi par chacun selon sa propre direction (les deux s'écartaient du même côté en biais) ; écart calculé sur les seuls horaires (il se retourne quand deux horaires se dépassent) ; patience qui laissait passer au travers.
- **Reste à faire :** affichage de la vie des villes (bavards calculés dans `vieDesVilles`, marchands, rondes d'enfants, linge : calcul à finir).

---

### D-069 · Marche fluide des habitants et sol aplani sous les villes (O3)
- **Date :** 2026-12-12 · O3 (branche `feat/o3-decors`)
- **Contexte :** retour de Dylan sur D-068 : « les mouvements des gens ne sont pas fluides » et « le terrain est trop élevé dans les villes ». Sur ses captures, les maisons montaient la colline une à une, chacune sur sa petite terrasse, avec des marches de terrain et des soubassements à nu. (Sa capture de la fontaine coiffée d'un toit datait d'avant la correction de D-068.)
- **Décision :**
  - **Marche** (`etatPassant`, faune.js) :
    - l'habitant démarre et s'arrête en douceur : sa vitesse monte puis descend en 0,8 s, et ses pas suivent sa vitesse ;
    - son trajet est arrondi à chaque coude (arc de 0,07 u au plus, `arrondir` dans campagne.js), au lieu de virages secs autour des coins de maisons ;
    - son orientation est lissée sur 0,12 u ;
    - au bout du trajet, il fait demi-tour en trois petits pas au lieu de pivoter sur place ;
    - il tient toujours sa droite, mais selon sa direction générale (lissée sur 0,36 u), et moins dans les virages serrés : avant, ce décalage le faisait reculer à l'intérieur d'un virage.
    - Un test parcourt tous les habitants image par image (toutes les 0,05 s pendant 2 minutes) : pas d'à-coup de vitesse, pas de virage de plus de 0,3 rad d'une image à l'autre, pas de pas qui saute.
  - **Nappe sous chaque lieu habité** (scene.js) :
    - autour des bâtiments de la ville et de chaque hameau (jusqu'à 3,4 u du monde, fondu dès 1,3 u), le relief au-dessus de la base du lieu est écrasé à 42 %, bosses comprises ;
    - la base du lieu est le quart le plus bas de ses bâtiments ;
    - les terrasses des maisons, de la chapelle, du moulin et de la place se posent ensuite sur cette nappe ;
    - le relief sous la base (plage, quai) n'est pas touché, ni l'eau.
    - La ville ne grimpe plus la colline maison par maison, et les soubassements ne restent à nu que sur une pente douce.
- **Pourquoi :** une marche se lit comme humaine quand la vitesse, la direction et les pas changent progressivement. Un village se bâtit sur un replat, pas en escalier sur une pente.
- **Écarté :**
  - Ralentir dans les virages selon la courbure : il faudrait intégrer la vitesse le long du trajet, et l'horaire de chaque habitant ne serait plus une simple fonction du temps.
  - Aplanir chaque maison plus largement : les terrasses voisines, à des hauteurs différentes, faisaient justement les marches.
  - Abaisser le terrain sous la ville jusqu'au niveau du port : la ville se serait retrouvée au fond d'une cuvette.

---

### D-068 · Plus rien ne se chevauche, bêtes redessinées, mouvements au pas (O3)
- **Date :** 2026-12-12 · O3 (branche `feat/o3-decors`)
- **Contexte :** retour de Dylan sur D-067, captures à l'appui : « pourquoi il y a un champ de cailloux ? », « les animaux sont moches et les animations pas ouf », « des problèmes de superposition et des trucs pas logiques ». Ses captures montraient un champ de lavande rempli de touffes grises, d'herbe et de lupins, et un arbre planté contre un phare.
- **Décision :**
  - **Champ de cailloux, deux causes.** Le coussin gris-vert des pieds de lavande se lisait comme un rocher : chaque pied devient un dôme vert sauge coiffé de violet et hérissé d'épis. Les pieds se touchent le long du rang. Et le filtre de l'herbe et des fleurs sauvages demandait une distance négative au champ, alors qu'elle vaut 0 dedans : il ne retirait rien. `filtreVegetation` (campagne.js) le remplace ; il est testé.
  - **Rien ne se chevauche**, vérifié par `tests/outils-chevauchements.js` de 30 à 300 messages :
    - `filtrerDecors` retire les arbres et rochers contre un phare (rayon du phare + houppier), en plus de ceux sous une maison, sur un chemin, le port ou un champ ;
    - les champs évitent les chemins, les phares et les balises ;
    - les fleurs de jardin évitent champs et chemins ;
    - les étals restent hors des maisons ; les clients sont entre l'étal et la fontaine, jamais dedans.
  - **Bêtes** : chacune a sa **case** dans son pré, à distance de la clôture. Elle broute et se déplace dans sa case seulement : elle ne sort jamais du pré et ne marche jamais sur une autre bête. Si les cases sont trop petites, le pré compte une bête de moins. Les moutons en liberté sont placés en tournesol autour du centre du troupeau, loin des arbres, rochers, chemins et champs.
  - **Habitants** : ils ne traversent plus les maisons. Ils sortent par **leur porte** et vont, par le plus court chemin, à la place, au port, à une tête de pont ou chez un voisin. Le chemin est cherché dans un graphe « à vue » : seuils, coins des maisons, tour de la place et des obstacles. Chaque maison est son rectangle au sol (largeur, profondeur, auvent), pas un cercle trop grand ou trop petit. Ils tiennent leur droite (deux passants qui se croisent ne se rentrent pas dedans) et tournent en douceur aux coudes.
  - **Bêtes redessinées**, toujours low-poly (`boule` à facettes dans `materiaux.js`) :
    - mouton : toison bouclée en trois boules, face sombre sous un toupet, oreilles à l'horizontale ;
    - vache : tête arrondie, mufle rose, cornes, mamelle, sabots, queue à toupet ; six races, une par pré (pie noire, pie rouge et normande tachées de blanc ; charolaise, limousine et aubrac unies) ;
    - cheval : longue encolure, crinière en crête, balzanes, sabots, queue fournie ;
    - nouveau **chien de berger** noir et blanc, qui trotte en arc autour du troupeau, s'arrête le nez vers les moutons, puis repart ;
    - habitants : mains, souliers, chapeau à ruban.
  - **Mouvements** : chaque membre tourne autour de **son articulation** (attribut `aPivot`), au lieu d'un cisaillement de toute la patte.
    - Pas en quatre temps : arrière gauche, avant gauche, arrière droit, avant droit. Le sabot se lève quand la patte revient vers l'avant.
    - La **phase du pas suit la distance parcourue** (une foulée par cycle) : les sabots et les pieds ne glissent plus.
    - Les bêtes broutent en mâchant, relèvent la tête, regardent autour d'elles, se tournent vers leur prochaine touffe, puis y vont. Le dos monte et descend au pas, et la queue chasse les mouches de temps en temps.
    - Les habitants balancent les bras à l'inverse des jambes, font une halte en regardant autour d'eux, et un demi-tour posé au bout du trajet. La lanterne de nuit balance au pas.
    - Les clients du marché tournent la tête vers l'étal ou vers leur voisin.
  - **Fontaine** : l'eau du bassin et de la vasque est visible (elle était sous la margelle), avec quatre filets d'eau. Le puits de port.js (D-065) était encore posé au même endroit et la coiffait d'un toit : il est retiré. La place a maintenant un seul objet en son milieu : le puits tant que le port n'est pas une ville, puis la fontaine.
- **Pourquoi :** une scène vivante n'est crédible que si chaque chose tient à sa place. Une bête qui traverse une clôture ou un habitant qui sort d'un mur se voient plus que tout le reste. Les règles sont vérifiées par des tests, pas seulement à l'œil.
- **Coût** à 300 messages : 44 bêtes, 3 chiens, 27 habitants. Les modèles passent de 80 à 120 triangles à 190 à 280. Faune : environ 20 000 triangles en tout. Le calcul de la campagne prend quelques dizaines de millisecondes, à chaque nouveau message seulement.
- **Écarté :**
  - Des détours autour de cercles pour les habitants : dans la ville serrée (trame de 0,46 u), un cercle ne laisse aucun passage et les trajets zigzaguaient.
  - Seulement les bouts de chemin « libres » : il ne restait que 5 habitants sur 31.
  - Une marche des bêtes au hasard image par image : impossible à rejouer à l'identique.
  - Un squelette animé (SkinnedMesh) : trop lourd pour des dizaines d'instances ; le shader avec articulations suffit.

---

### D-067 · Villes et villages nommés, campagne, fleurs, bêtes, habitants et vie marine (O3)
- **Date :** 2026-12-12 · O3 (branche `feat/o3-decors`)
- **Contexte :** Dylan veut « des petits villages et des villes avec des noms au-dessus, de la vie, d'autres variétés de fleurs, des champs de blé, des animaux ». Avant : un seul port de 20 maisons au plus, des hameaux de 4 maisons, une seule sorte de fleur, aucun être vivant à terre.
- **Décision :**
  - **Le village grandit plus vite et devient une ville** : une maison tous les **6** messages (8 avant), **48** au plus (36 avant) ; le port peut en compter 28 (20 avant), plus serrées (trame de 0,46 u), et chaque hameau 6 (4 avant) ; les hameaux commencent au 60e message (92e avant). Rang de chaque lieu selon ses maisons : le port est une **ville** à partir de 14 maisons, un **village** à 5 ; un hameau devient village à 4.
  - **Noms (`toponymes.js`)** : chaque lieu reçoit un nom inventé, à la manière des côtes françaises, tiré **une fois à sa fondation** d'après l'humeur de la terre à ce moment-là : joie (terre chaude) → Clairval, Port-Lumière… ; calme (plage) → Anse-Claire, Port-Aurore… ; tristesse (terre froide) → Kerbrume, Port-Brume… ; colère (près du volcan) → Cendrac, Port-Braise… Le port s'appelle toujours « Port-… ». Deux lieux n'ont jamais le même nom.
  - **Étiquettes (`etiquettes.js`)** : le nom en HTML au-dessus de chaque lieu, comme sur une carte (bible §4 et §8, « carnet cartographique ») : nom en Bricolage Grotesque, puis le rang et le nombre de maisons en Recursive Mono, précédés de la forme et de la couleur du nœud qui a fondé le lieu (bible §3.2), et un filet jusqu'aux toits. Elles s'effacent derrière le relief, hors de l'écran, et de près pour les lieux lointains. `aria-hidden` : l'œuvre reste décorative.
  - **Champs (`campagne.js`, rendu `cultures.js`)** : un champ pour deux maisons (18 au plus), en parcellaire aligné sur le rivage de chaque lieu, en quinconce, du plus proche au plus lointain, jusque sur les îles voisines (la ville de la base de test est sur une petite île volcanique, sans place pour ses champs). Ils ne prennent jamais une maison ni les prochaines places à bâtir ; quand la ville arrive jusqu'à eux, ils reculent. Cultures selon l'humeur du lieu : **blé** (touffes d'épis et grandes vagues dorées qui roulent au vent, un épouvantail dans certains champs), **lavande** en rangs, **tournesols** tournés vers le soleil, **prés** clôturés avec une barrière ouverte vers le village, **foin** en andains et balles rondes, **labours** en sillons. Le sol prend la couleur de la culture.
  - **Bêtes (`faune.js`)** : moutons (parfois un noir), vaches et chevaux dans les prés ; jusqu'à 3 troupeaux de moutons en liberté sur les hauteurs, chacun avec son berger, à partir du 30e message. Une bête broute tête basse, puis fait quelques pas vers une autre touffe (pattes qui bougent), sans sortir de son pré.
  - **Habitants** : environ un pour quatre maisons sur cinq, ils marchent sur les chemins (aller-retour sur quelques chemins, avec des haltes) ; la nuit, seuls quelques-uns sortent, une lanterne à halo à la main. Un pêcheur au ciré jaune au bout de chaque ponton ; en ville, un **marché** de 4 étals à toiles rayées autour d'une **fontaine**, avec leurs clients ; au village, un **puits** sur la place. Des fleurs devant les maisons.
  - **Fleurs** : six espèces au lieu d'une (marguerites, tulipes, coquelicots, lavande sauvage, lupins, campanules), chacune par grandes taches, selon l'étage : coquelicots et marguerites près des côtes, lupins et campanules en altitude. Toujours sur la terre chaude seulement (bible : les fleurs montrent la joie).
  - **Mer** : des bancs de 3 dauphins qui sautent en arc, avec une gerbe d'écume à la sortie et à l'entrée (à partir du 25e message) ; une baleine à bosse au large, devant la caméra de départ (40e message) : elle remonte, nage en surface en soufflant deux fois, puis sonde en montrant sa queue, toutes les 40 s.
  - **Technique** : un matériau commun (`materiaux.js`) complète le shader de Three.js : vent, vagues du blé, couleur d'instance sur les seules parties marquées (pétales, habits, toiles), tête et pattes animées par 3 nombres par bête. Tout est fonction du temps et d'un hachage des positions : aucun tirage, aucun état. Pas d'ombre portée pour ce qui bouge (la carte d'ombre n'est pas recalculée pour eux, D-058) : une tache sombre au sol à la place.
  - **Coût** à 300 messages : 304 000 triangles et 79 appels de dessin (267 000 et 53 avant) ; la carte graphique dessine une image en moins d'1 ms (mesure du panneau `/admin`).
- **Pourquoi :** la chaîne fait naître une terre, puis un monde habité ; les noms et les rangs rendent lisible ce que les messages ont bâti, et chaque nom garde la trace des émotions qui ont façonné son île. Les champs, les bêtes et les gens donnent une échelle humaine à l'archipel, sans rien ajouter d'arbitraire : tout grandit avec le nombre de messages.
- **Écarté :**
  - Des noms tirés du texte des messages : un mot d'un message pourrait être une donnée personnelle ou un mot interdit (charte §4.1), et le nom changerait au gré de l'IA.
  - Des noms écrits dans la 3D (sprites) : texte flou et polices de la bible impossibles à garder nettes ; le HTML suit la page.
  - Des champs dans un anneau au-delà des maisons : sur la petite île de la ville de la base de test, il ne restait aucune place.
  - Des animaux qui marchent au hasard image par image : impossible à rejouer à l'identique ; ils suivent des « places » tirées d'un hachage.
- **Planche :** `/apercu-campagne.html` (bêtes, habitants, fleurs, cultures, dauphin et baleine).

---

### D-066 · Cohérence de la DA O3 : un vent pour toute la scène, moins de phares, vraies balises, fumée douce, mouettes, ponts et darse du port
- **Date :** 2026-12-12 · O3 (branche `feat/o3-decors`)
- **Contexte :** retour de Dylan sur le village : « trop de phares », « les oiseaux sont bizarres », une fumée de cheminée plus réaliste et pas sur toutes les maisons, des ponts entre les îles, et « que toute la DA soit cohérente ». Sa capture montrait aussi un ponton qui semblait posé sur le sable, un pieu seul dans l'eau.
- **Décision :**
  - **Un seul vent (`vent.js`)**, celui de la houle du shader de la mer. L'herbe et les fleurs se couchent dans ce sens, la fumée des cheminées et le panache du volcan dérivent avec lui, les nuages avancent dans le vent (deux couloirs de part et d'autre de l'archipel, au lieu d'une ronde), les bateaux au mouillage pointent leur étrave vers lui et le moulin lui fait face. Avant, chaque élément avait sa direction.
  - **Phares : 8 au plus** (20 avant), à 6 u l'un de l'autre (3,6 avant) : un phare par cap.
  - **Balises de nœuds** : de vraies balises maritimes, une perche plantée à terre ou lestée dans l'eau (elle suit la houle), coiffée d'un voyant à la forme et à la couleur du nœud (pyramide, cube, losange), au lieu de gemmes lumineuses qui flottaient à 1,45 u du sol. Le double encodage forme + couleur de la bible §3.2 est gardé ; la balise devient discrète, comme le veut la bible §1.
  - **Mouettes** refaites : corps fuselé, bec jaune, queue, ailes en « M » (bras relevé, main abaissée), dessus gris perle et bouts noirs. Elles planent et ne battent des ailes que par courtes reprises (avant : battement continu, comme un insecte). Leurs cercles s'élargissent, se resserrent et dérivent avec le vent ; elles penchent dans les virages.
  - **Fumée douce (`fumee.js`)**, commune aux cheminées et au volcan : particules toujours face à la caméra, au bord en dégradé et au contour en trois lobes, qui se fondent en un panache continu (avant : des sphères éclairées qui se lisaient comme des bulles, et des blocs gris au volcan). Un seul feu par maison, et **une maison sur trois environ** fume : 45 % au nord, 33 % entre les deux, 20 % au sud. La fumée est grise la nuit.
  - **Ponts entre les îles** : le 1er au 50e message, puis un tous les 60 (4 au plus), sur le détroit le plus court entre deux îles (0,9 à 4,4 u, deux appuis bas au bord de l'eau, de l'eau tout du long dessous). Chaque pont est fondé sur l'île de son apparition (mis en cache) et gardé tant qu'il enjambe toujours l'eau entre deux îles. Le 1er et le 3e sont **en pierre** : tablier en dos d'âne, arches surbaissées, avant-becs, parapets, lanternes aux têtes. Les autres sont **en bois** : planches, longerons, chevalets en croix, garde-corps, une lanterne. Les pierres sont celles de la digue et les bois ceux du ponton (une seule palette). Un chemin prolonge chaque tête jusqu'à la maison la plus proche. Les voiliers ne les traversent pas et aucun ne mouille dessous.
  - **Port** : le ponton part du bord de l'eau et va jusqu'à une eau assez profonde ; ses pieux montent jusqu'au tablier, avec des traverses ; les barques sont amarrées depuis le bout du ponton (`h < −0,12`), jamais échouées. Une **darse** est creusée dans le rendu sous la digue et le ponton (jusqu'à −0,85 u monde) : la plage très plate donnait un haut-fond si clair qu'il passait pour du sable. Les terrasses du village ne comblent plus l'eau.
  - **Coût** à 300 messages : 267 000 triangles et 53 appels de dessin (264 000 et 53 avant), dont 7 500 triangles pour 4 ponts.
- **Pourquoi :** une scène cohérente raconte un seul temps qu'il fait et un seul monde. Les phares redeviennent des repères ; les balises appartiennent au monde marin au lieu de le survoler ; les ponts relient l'archipel que la chaîne a fait naître.
- **Écart avec la bible (rendu S48) :** plafond de 8 phares au lieu de 20 (§6.4) ; balise sur perche, voyant à 1,25 u, au lieu d'une forme flottant à 0,6 u (§6.3). Ces écarts touchent la mise en scène, pas le sens : même forme et même couleur par nœud, mêmes 60 messages récents.
- **Écarté :**
  - Garder 20 phares en les espaçant seulement : la place manquait, ils se seraient serrés sur les mêmes caps.
  - Fumée en sprites texturés (image chargée) : un shader suffit, sans fichier en plus.
  - Ponts partout dès qu'un détroit existe : l'archipel serait devenu un réseau ; il fallait qu'ils arrivent avec la chaîne, comme le village.
  - Relever le fond de la mer autour du port : ç'aurait déplacé le rivage et fait sauter le site du port.

### D-065 · Village, port et hameaux (O3) : ils grandissent avec la chaîne et restent en place
- **Date :** 2026-12-12 · O3 (branche `feat/o3-decors`)
- **Contexte :** Dylan veut « un petit port, des maisons… réaliste et joli ». L'île est vivante (arbres, herbe, bateaux), mais personne n'y habite.
- **Décision (`village.js` sans Three.js et testé dans Node, `maisons.js` et `port.js` pour le rendu) :**
  - **Le village grandit avec la chaîne.** Au 12e message, un port s'ouvre ; puis une maison tous les 8 messages (36 au plus) ; un moulin au 60e message, une chapelle au 90e ; à partir de la 9e maison, une sur trois va dans un hameau d'une autre île (4 hameaux, 4 maisons chacun, avec leur ponton et leur barque). Le ponton de bois devient une digue de pierre au 40e message. Les **volets** de chaque maison prennent la couleur du nœud du message qui l'a « bâtie » (le 12e, le 20e, le 28e…) : les trois regards se lisent jusque dans le village.
  - **Site du port** : la meilleure anse de l'archipel. Il faut une plage (le rendu y garde le sol plat jusqu'à l'eau, donc pas de falaise entre le village et son quai), de l'eau profonde devant, une passe vers le large, de l'abri (terre autour de l'eau du port) et du terrain doux pour bâtir derrière, loin du volcan. Un phare non loin et une vue de face depuis la caméra de départ ajoutent des points.
  - **Stabilité.** Le site est choisi sur l'île telle qu'elle était au 12e message. Il est gardé tant qu'il reste un abri valable à moins de 1,6 u, avec des exigences plus souples une fois le port fondé. Sinon, on prend le site de l'étape suivante encore valable (tous les 24 messages). Les maisons occupent les nœuds d'une **trame en quinconce fixe**, alignée sur le rivage de la fondation : si une place devient impossible, seule sa maison change de place. La chapelle et le moulin ont leur place réservée dès le début. Mesuré sur la simulation 12 → 300 messages : le port change d'île une seule fois (au 65e message) ; ensuite, une à quatre maisons bougent à moins de 1 message sur 10.
  - **Rendu.**
    - 4 maisons : pêcheur, à étage, longère, toit en croupe. S'y ajoutent la chapelle à clocher et le moulin aux ailes qui tournent. Chaque bâtiment a 3 niveaux de LOD en fondu tramé (`fondu-lod.js`), avec 1 InstancedMesh par modèle et par niveau.
    - Les couleurs de mur, de toit et de volets sont des attributs d'instance (part de chaque face dans `aPart`), selon le biome : ardoise et granit au nord, terre cuite et ocres au sud.
    - Les vitres s'allument le soir (`reglerCiel`). Les cheminées fument.
    - Sur la place : un puits. La digue a des blocs, un parapet, des enrochements, un feu vert et un lampadaire ; le ponton est sur pieux. Les barques peintes dansent sur la houle. Il y a aussi des caisses, des tonneaux, des casiers et des filets.
    - Les chemins de terre (arbre couvrant minimal) et les pavés de la place sont peints dans les couleurs du sol. Le sol est aplani en terrasses sous chaque bâtiment.
    - On dégage arbres, rochers, herbes et fleurs des maisons et des chemins. Les voiliers contournent digues et pontons (`obstacles` de `trajetVoilier`).
  - **Coût** à 300 messages : environ 20 000 triangles et 12 appels de dessin de plus (264 000 triangles et 53 appels). Le calcul du village prend 60 à 90 ms la première fois (sculpture des étapes de fondation, mise en cache), puis moins de 10 ms par message.
- **Pourquoi :** un village donne l'échelle et la vie de l'archipel. Le faire croître message après message garde la lecture « la chaîne bâtit le monde ». Les volets aux couleurs des nœuds prolongent le double encodage de la bible §3.2 sans ajouter de signe.
- **Écarté :**
  - Maisons posées au hasard sur toute l'île, ou une par message : ce serait illisible et ne ferait pas village.
  - Choisir le site « le meilleur du moment » : il sautait d'une île à l'autre 21 fois en 300 messages.
  - Choix glouton des emplacements : une place perdue décalait toutes les maisons suivantes.
  - Port au pied d'une falaise, sans accès au village : refusé après les premières captures.
  - Rues en maillage : elles flotteraient sur le terrain à facettes, d'où les chemins peints dans les couleurs du sol.

### D-064 · Navigation réaliste des bateaux et sillage qui suit leur trace (remplace les trajets et le sillage de D-060)
- **Date :** 2026-12-11 · O3 (branche `feat/o3-decors`)
- **Contexte :** les bateaux tournaient en rond à vitesse constante ou faisaient des allers-retours avec des demi-tours sur place ; le sillage était un V rigide collé à la coque, qui pivotait d'un bloc dans les virages ; les bateaux tanguaient sans suivre la houle de la mer.
- **Décision (`app/public/oeuvre/navigation.js`, sans Three.js, testé dans Node) :**
  - **Trajets en boucles douces** : la plus longue boucle en eau libre (`h < −0,3`, bords ± 0,25 compris) autour de l'ancrage, parmi des ellipses orientées et légèrement ondulées et des « pistes » (deux droites reliées par des demi-cercles) pour les chenaux étroits ; rayon de virage d'au moins 0,6 u logique (~2 longueurs de bateau). Chaque trajet reste dans un disque qui ne touche pas celui des voisins. Sans place, le bateau reste à l'ancre et évite lentement au vent. Recherche sur une grille d'eau calculée une fois, et trajets gardés tant que l'eau autour du bateau ne change pas (~80 ms la première fois à 300 messages, ~3 ms ensuite).
  - **Vitesse selon la courbure** : jusqu'à 55 % plus lent dans les virages serrés, lissée pour accélérer et freiner en douceur ; cap interpolé entre tangentes (il tourne en continu).
  - **Tenue à la mer** : hauteur, tangage et roulis pris sur la houle du shader de la mer (`hauteurMer`, même formule), gîte vers l'extérieur du virage, étrave un peu levée en marche.
  - **Sillage refait à chaque image à partir des positions passées** (le trajet est une fonction du temps) : traînée centrale derrière la poupe, deux bras d'écume partis de l'étrave qui s'écartent du chemin à ~19,5° (vagues de Kelvin : écart = vitesse × âge × tan 19,5°), moustaches d'étrave ; rubans plats posés sur la houle, bords transparents, effacés en 8 s. Dans un virage, le sillage dessine la courbe réellement parcourue.
- **Pourquoi :** un mouvement crédible (on ne tourne pas sur place, on ralentit pour virer, on suit les vagues) et un sillage qui raconte le trajet, sans hasard (mêmes positions pour tous à un instant donné) et pour ~4 k triangles de plus.
- **Écarté :** simulation physique avec évitement en direct (non déterministe, plus lourde) ; sillage en particules (des centaines d'objets) ; garder le V rigide en l'orientant (faux dans les virages).

### D-063 · Délai des appels aux pairs : une minuterie totale, connexion comprise
- **Date :** 2026-12-10 · fusion de `main` dans `feat/o3-decors` le 2026-12-11 (numérotée D-056 sur `main`)
**Contexte :** avec un pair absent sur Tailscale (`noeud-a` le 10/12), `GET /status` vers lui échouait en `ETIMEDOUT` après ~21 s : `req.setTimeout` ne mesure que l'inactivité d'une socket déjà ouverte, pas l'attente de connexion. La production attend tous les pairs avant de signer, donc la fenêtre de 2 à 15 s du créneau était toujours dépassée et `noeud-c` ne produisait plus aucun bloc.
**Choix :** une minuterie `setTimeout` de `DELAI_MS` (3 s) qui détruit la requête, effacée à la fermeture de la requête.
**Écarté :** retirer `noeud-a` de `PEERS` (ne règle rien quand un pair tombe en pleine journée) ; ne plus attendre tous les pairs avant de produire (change la règle de la spec 4.2, condition 4).

### D-062 · Console d'écriture en une barre : texte indicatif qui tourne, avertissement derrière ⓘ (essai, à valider avec Dylan)
- **Date :** 2026-12-10 · essai (branche `essai/o2-archipel`), reprise sur `feat/o3-decors` le 2026-12-11 (numérotée D-057 sur `main`)
- **Contexte :** la console de P2 (D-049) empilait la consigne, une sous-consigne de trois lignes, le champ, le bouton `INSCRIRE`, l'avertissement et le compteur. Elle prenait une grande part de l'écran au-dessus de l'île et restait jugée « trop imposante », même resserrée.
- **Décision :**
  - **Une seule barre en pilule :** ⓘ, le champ, le compteur, une flèche ronde. Le compteur n'apparaît qu'à partir de 200 caractères. Le champ grandit jusqu'à 5 lignes, puis défile. La consigne reste le libellé du champ, masqué à l'écran mais lu par les lecteurs d'écran.
  - **Texte du champ vide qui tourne toutes les 4,5 s** (`INDICATIONS` dans `app/public/ecrire.js`) : la question, les trois exemples de la charte §1, puis « une phrase, sans votre nom » et « pour toujours », en alternance. Chaque texte a une forme longue et une forme courte. `indicationsQuiTiennent()` mesure chaque forme dans la police réelle du champ et garde la plus longue qui tient sur une ligne ; un texte trop long est sauté, jamais coupé. La mesure est refaite quand la largeur change. La rotation s'arrête dès qu'on écrit.
  - **Flèche d'envoi :** vers le haut quand le champ est vide, tournée vers la droite (transition CSS de 320 ms) dès qu'il y a du texte. Quand le champ passe de vide à rempli (pas à chaque caractère), une pulsation (`Element.animate`, ×1,2, 360 ms, `ease-in-out`) sur un `span` qui enveloppe le `svg`, pour que l'échelle et la rotation ne s'écrasent pas. Rien ne bouge si le système demande moins d'animations.
  - **Le retour du nœud prend la place du texte tapé**, sur la même ligne, sans agrandir la barre. Le champ reste dessous, invisible mais actif. Retour arrière, Suppr, Entrée ou Échap font revenir le texte sans rien effacer ni envoyer ; une lettre ou un toucher le font aussi. Pendant un refus, qu'il vienne du nœud (charte §4.1) ou du réseau, la bordure passe en corail et ⓘ devient un triangle d'alerte, qui ouvre toujours l'avertissement. « Trop long » ne cache pas le texte (on est en train d'écrire) : bordure, triangle et compteur en corail suffisent. Le message reste lu par les lecteurs d'écran (zone `aria-live` masquée à l'œil, jamais `display: none`).
  - **Écarté pour le retour :** une pilule sous la barre (un deuxième bloc qui alourdit l'écran) ; une ligne au-dessus du texte dans la barre (la barre change de forme à chaque refus) ; écrire le message dans `textarea.value` (il pourrait partir au nœud à la place du message).
  - **L'avertissement complet de la charte §1** (définitif, ni nom ni adresse, 3114, 15, 112) est dans une bulle au-dessus de la barre. ⓘ, × et Échap l'ouvrent ou la ferment. Elle s'ouvre **toute seule au premier clic dans le champ**, une fois par navigateur (`localStorage`), parce que le texte du champ disparaît au moment où l'on écrit.
- **Pourquoi :** la consigne et l'avertissement restent présents, sans occuper l'écran en permanence. Mesurer les textes évite qu'un texte trop long soit coupé (« … ») ou passe sur deux lignes sur téléphone (champ de 224 px utiles).
- **Écarté :** un seul texte fixe et long (illisible sur téléphone) ; couper le texte avec `text-overflow` (une consigne coupée en plein milieu) ; avertissement uniquement dans le texte du champ (il disparaît à la première lettre) ; ⓘ à côté du bouton d'envoi (risque d'envoyer en voulant s'informer).
- **Écart à la charte §1 :** l'avertissement n'est plus une ligne visible sous le champ ; les exemples et la question partagent le même emplacement. À reporter dans la charte si Dylan valide.

### D-061 · Fondu tramé entre niveaux de LOD, et rochers en plusieurs modèles (finalement hors du volcan)
- **Date :** 2026-12-11 · O3 (branche `feat/o3-decors`)
- **Contexte :** en dézoomant, on voyait les arbres, bateaux et phares changer de forme d'un coup au seuil de LOD. Les rochers étaient un seul icosaèdre gris, seulement sur les côtes : rien sur le volcan ni dans son cratère.
- **Décision :**
  - **Fondu (`fondu-lod.js`)** : chaque passage de niveau se fait sur une bande de distance (arbres 36–50 et 84–106 u, bateaux 38–52 et 80–100, phares 48–64 et 94–116). Dans la bande, l'objet est posé aux deux niveaux et chaque pixel n'en garde qu'un (tramage par bruit de gradient entrelacé, complémentaire d'un niveau à l'autre) ; la part du niveau suivant monte en douceur de 0 à 100 %. La distance est recalculée par le shader à chaque image : le fondu suit la caméra sans travail du CPU, qui ne remet à jour que les niveaux posés (marge de 1,5 u). Remplace l'hystérésis : plus besoin de seuil, donc plus de saut.
  - **Rochers (`rochers.js`)** : 6 modèles low-poly (bloc, éboulis, dalle en strates, aiguille, orgue de basalte, bombe volcanique au cœur de lave qui perce entre les facettes), teinte selon le sol (gris de falaise → anthracite du volcan), enfoncés selon la pente et inclinés comme le terrain (inclinaison bornée à 0,35 rad pour les flancs raides).
  - **Rochers du volcan (decors.js, enrichissement tiré en dernier, graine `0x20260303`)** : dès la première éruption, 8 + 2 par éruption (plafond 30) : un quart sur l'arête et dans le cratère au-dessus de la lave (bombes et blocs), le reste sur les flancs (bombes, orgues, éboulis). Les rochers des côtes gardent leurs positions (même suite de tirages) ; les aiguilles de crête ne vont plus sur le volcan.
- **Pourquoi :** des transitions invisibles sans perte de détail (on garde les mêmes modèles et la même distance d'affichage) ; un volcan qui a l'air d'avoir éclaté.
- **Écarté :** fondu par transparence (tri des objets et ombres fausses) ; morphing entre géométries (sommets différents d'un niveau à l'autre) ; reculer seulement les seuils (le saut reste visible, plus loin) ; LOD pour les rochers (≤ 170 triangles chacun, ~95 rochers au plus).
- **Révision (même jour) :** l'utilisateur trouve les rochers sur et dans le volcan laids : ils sont **retirés** (plus de section « rochers du volcan », ni orgues de basalte ni bombes). Aucun rocher de côte ou de crête à moins de 3,4 u du foyer ni là où `volc ≥ 0,45`. Restent 4 modèles (bloc, éboulis, dalle, aiguille) sur les côtes rocheuses et les crêtes.

### D-060 · Ambiance vivante O3 : herbe et fleurs au vent, bateaux qui naviguent, nuages et mouettes
- **Date :** 2026-12-11 · O3 (branche `feat/o3-decors`), enrichissement « en plus » de la bible §6.5
- **Contexte :** l'archipel restait figé et nu entre les arbres : pas d'herbe, pas de fleurs, des bateaux qui tanguaient sur place. Il fallait de la vie sans toucher aux règles de base (§6.1 à §6.4), sans hasard non reproductible et sans recalculer la carte d'ombre à chaque image (D-058).
- **Décision :**
  - **Herbe et fleurs (`vegetation.js`, sans Three.js, testé dans Node)** : une grille de 150 × 150 cases (pas 0,24 u logique) avec 6 tirages Mulberry32 par case, toujours consommés (graine fixe, après tous les tirages de base). Herbe sur toute terre verte (hors plage, pente forte, volcan), plus dense où la terre est chaude ; **fleurs seulement sur la terre chaude (`warm ≥ 0,4`)**, en prairies (taches de bruit) d'une couleur chacune (coquelicot, bouton d'or, lavande, marguerite, bruyère) : elles montrent où sont tombés les messages joyeux. Plafonds 4 200 touffes et 900 bouquets.
  - **Rendu (`ambiance.js`)** : 1 `InstancedMesh` par sorte ; touffe de 6 brins (18 triangles), bouquet de 3 fleurs (~50) ; teinte de l'herbe = celle du sol (mousse → prairie). **Le vent est dans le shader** (`onBeforeCompile` : poussée selon le carré de la hauteur, rafales qui traversent l'île), donc aucune matrice réécrite ; herbe et fleurs ne projettent pas d'ombre (elles la reçoivent).
  - **Bateaux qui naviguent** : `trajetVoilier` (decors.js, sans tirage) donne à chaque bateau la plus grande boucle en eau libre (`h < −0,3`) autour de son ancrage, sinon un aller-retour le long de l'étendue d'eau la plus longue, sinon l'ancre ; chaque trajet reste dans un disque qui ne touche pas celui des voisins (pas de collision). `positionSurTrajet` (bateaux.js) : vitesse constante, cap dans le sens de la marche, gîte dans les virages, sillage d'écume en V qui s'efface.
  - **Nuages et mouettes** : nuages low-poly en couronne au-dessus de la mer (6, plus jusqu'à 14 selon la part de messages tristes), qui dérivent lentement ; jusqu'à 12 mouettes qui tournent au-dessus des phares et des bateaux, battement d'ailes dans le shader. Rien sur l'océan vierge.
- **Pourquoi :** une scène qui vit, lisible (les fleurs disent la joie, les nuages la tristesse), entièrement déterministe et peu coûteuse : ~240 k triangles par image en vue large à 300 messages (contre ~170 k), 36 appels de dessin, aucune ombre recalculée de plus pour le vent.
- **Écarté :** herbe en texture ou en carte de billboards (casse le style low-poly à facettes) ; ombres de l'herbe et des nuages (carte d'ombre à recalculer à chaque image) ; trajets libres avec évitement dynamique (non déterministe d'une image à l'autre, plus lourd à tester).

### D-059 · Arbres O3 (`arbres.js`) : 4 essences low-poly à 3 niveaux de LOD, à la place des sapins à 3 cônes
- **Date :** 2026-12-11 · O3 (branche `feat/o3-decors`)
- **Contexte :** les arbres étaient tous le même sapin (un tronc et deux cônes instanciés), pauvre à côté des phares et des bateaux détaillés. Il fallait des arbres plus beaux, sans changer leur placement ni la règle `joie` de la bible, et sans peser en vue large (jusqu'à 80 arbres, §6.4).
- **Décision :**
  - **4 essences (`app/public/oeuvre/arbres.js`)** : sapin à étages en étoile (sommets), feuillu rond à masses cabossées (collines), bouleau à écorce blanche marquée (collines), pin maritime en parasol au tronc penché (près des côtes). L'essence vient de l'altitude logique `h` et de l'angle `rot` déjà tiré par Mulberry32 dans `decors.js` : aucun nouveau tirage, placement inchangé.
  - **Rendu « maquette peinte »** : feuillage dégradé face par face (sombre en bas, clair en haut) avec une légère variation de clarté par face ; silhouettes cabossées par un hachage de la position (les sommets partagés bougent ensemble, pas de fissure) ; teinte propre à chaque arbre par `instanceColor`.
  - **LOD à 3 niveaux, 1 `InstancedMesh` par essence et par niveau** : LOD0 ~170 à 500 triangles (branches, empattement, 4 à 6 masses ou étages), LOD1 ~60 à 100, LOD2 36 (la vue large, qui garde la forme de l'essence). Seuils 44 / 96 u avec hystérésis ; tous les niveaux projettent une ombre, et la carte d'ombre est recalculée quand un arbre change de niveau (D-058).
- **Pourquoi :** une végétation variée et lisible (on lit l'altitude à l'essence), au niveau de détail des phares de près, et moins de triangles qu'avant de loin (80 arbres en LOD2 : ~2 900 triangles, comme les 3 cônes d'avant).
- **Écarté :** un vent animé dans le shader (il faudrait recalculer l'ombre à chaque image ou accepter une ombre décalée) ; `THREE.LOD` par arbre (perd l'instanciation) ; tirer l'essence au hasard sans lien avec le terrain.

### D-058 · Terrain 256 × 256, carte d'ombre à la demande et calcul du sol accéléré, sans changer le rendu
- **Date :** 2026-12-10 · O3 (branche `feat/o3-decors`)
- **Contexte :** le relief paraissait trop grossier ; il fallait le passer de 192 à 256 mailles par côté sans perdre en fluidité, et sans aucune optimisation qui dégrade l'image finale. Mesures (`/admin`, bloc « Rendu », et `scene.mesurerRendu` qui attend la carte graphique par lecture d'un pixel) : le rendu coûte peu (~1 ms par image en 1920 × 1080, ~3,3 ms en 4K sur ce poste), la carte d'ombre redessinait tout le terrain à chaque image, et redessiner la carte pour un nouveau message (`afficher`) prenait ~25 ms de processeur à 192.
- **Décision :**
  - **Terrain 256 × 256** (131 k triangles) et carte de profondeur de la mer en 256 × 256 (le dégradé des hauts-fonds suit le relief plus fin).
  - **Carte d'ombre à la demande** (`soleil.shadow.autoUpdate = false`) : recalculée quand le terrain change (chaque image de la transition de 1,5 s), quand les décors sont posés, quand un phare ou un bateau change de LOD, et 20 fois par seconde tant qu'un bateau qui projette une ombre (LOD0, LOD1) est à l'écran. En 50 ms un bateau bouge d'au plus ~0,015 u, un cinquième de texel d'ombre (156 u / 2048) : invisible. En vue large, l'ombre n'est plus jamais recalculée.
  - **`afficher` accéléré à résultat identique** : les bruits qui ne dépendent que de la position (exposition des plages, facettes des collines) et les coordonnées des points sont calculés une fois au chargement ; la pente lit seulement la hauteur ; copies par tableaux ; terrasses des phares ignorées hors de leur carré de 4,2 u. Empreinte de la géométrie, des couleurs et de la carte de profondeur comparée avant/après à 192 : identique au bit près.
  - **Transition** : les normales du sol ne sont recalculées qu'à la fin (avec `flatShading`, l'éclairage prend la normale des facettes, et `normalBias` vaut 0).
- **Résultat (base de 300 messages) :** à 256, 168 k triangles par image en vue large contre 189 k avant à 192 ; `afficher` ~25 ms à 256 contre ~25 ms avant à 192 (1,8 fois plus de points pour le même temps).
- **Pourquoi :** gagner en finesse là où ça se voit (le relief) en retirant du travail qui ne se voit pas (ombre redessinée à l'identique, bruits recalculés à l'identique).
- **Écarté :** plafonner la résolution d'écran, alléger le shader de la mer ou simplifier le fond marin (baisseraient la qualité finale, refusé) ; un terrain « fantôme » moins fin pour l'ombre (ombres différentes) ; déplacer `afficher` dans un Web Worker (gain réel mais gros chantier, à revoir si le délai à chaque message se voit).

### D-057 · Bateaux O3 (`bateaux.js`) : 4 modèles low-poly à 3 niveaux de LOD, à la place des voiliers simples
- **Date :** 2026-12-10 · O3 (branche `feat/o3-decors`)
- **Contexte :** les voiliers de D-056 (coque extrudée, un mât, une voile) juraient à côté des 4 phares détaillés. Il fallait des bateaux du même niveau de détail, lisibles par nœud, sans alourdir la vue large (jusqu'à 12 bateaux, §6.4).
- **Décision :**
  - **4 modèles (`app/public/oeuvre/bateaux.js`), même grammaire que `phares.js`** (pièces simples teintées par vertex colors, fusionnées par `mergeGeometries`) : sloop breton (`noeud-a`, bande Cyan), chalutier (`noeud-b`, coque Ambre), goélette à deux mâts (`noeud-c`, liseré Violet) et baliseur, navire de service des phares (~25 %, choisi par la phase du voilier déjà tirée par Mulberry32 ; son pavillon est un petit `InstancedMesh` teinté à la couleur du nœud).
  - **Rien dans le vide :** la coque est une fonction mesurable (`mesurer` : largeur au bord, plat-bord, pont à chaque x) ; filières, haubans, superstructures, grue, bossoirs se posent dessus ou sont tenus par un cordage entre deux points.
  - **LOD à 3 niveaux, 1 `InstancedMesh` par modèle et par niveau :** LOD0 (~2 900 à 4 300 triangles, tout l'accastillage), LOD1 (~270 à 500 : coque, superstructures, mâts, voiles, fanions), LOD2 (~120 à 220 : silhouette). Seuils plus courts que les phares (46 / 92 u, hystérésis 5 et 8 u), mis à jour seulement quand la caméra bouge ; le tangage réécrit chaque frame la matrice de chaque bateau dans le mesh de son niveau.
  - **Placement inchangé :** les positions, caps et phases viennent toujours de `calculerDecors` (`decors.js` n'a pas bougé), donc la règle `joie` et le plafond de 12 restent ceux de la bible.
- **Pourquoi :** une flotte cohérente avec les phares, où l'on reconnaît le nœud à la forme du bateau autant qu'à sa couleur (double encodage §3.2) ; en vue large tous les bateaux sont en LOD2, soit moins de 3 000 triangles pour 12 bateaux.
- **Écarté :** un seul modèle de bateau recoloré (pas de double encodage par la forme) ; LOD par `THREE.LOD` (un objet par bateau, perd l'instanciation) ; une flotte 100 % baliseurs ou sans baliseur (le baliseur relie les bateaux aux phares et balises de la scène).

### D-056 · Éléments 3D instanciés O3 (`decors.js` + `phares.js` + `scene.js`) : balises, arbres, 4 phares LOD, voiliers, rochers et fumée
- **Date :** 2026-12-10 · O3 (branche `feat/o3-decors`)
- **Contexte :** O3 (backlog §1, bible §3.2 et §6.1–§6.4) demande les éléments 3D de base en `InstancedMesh` : balises des 3 nœuds (double encodage forme + couleur WCAG AAA), arbres (`joie`), phares côtiers (`calme`) et voiliers (`joie`), tous 100 % déterministes (Mulberry32, zéro `Math.random()`) et sous les plafonds GPU de §6.4.
- **Décision :**
  - **Calcul séparé du rendu (`app/public/oeuvre/decors.js`) :** sans DOM ni Three.js (testé dans Node par `tests/decors.test.js`), consomme les tirages Mulberry32 dans l'ordre fixe de la bible §6.1 (①② impact, ③ voilier, ④ arbres, ⑤ positions). Plafonds stricts : **60 balises** (les 60 derniers messages), **80 arbres**, **20 phares**, **12 voiliers**, plus **44 rochers côtiers** tirés après les règles de base.
  - **Système de 4 modèles de phares + LOD par distance (`app/public/oeuvre/phares.js`) :** 4 architectures low-poly distinctes fusionnées via `mergeGeometries` avec vertex colors (**1 seul `InstancedMesh` par modèle et par niveau de LOD**) : (1) tour ronde bretonne Cyan (`noeud-a`), (2) bastion carré en pierre claire Ambre (`noeud-b`) avec socle à gradins, marches et porte, (3) flèche hexagonale élancée Violet (`noeud-c`) à double anneau, (4) phare avec maisonnette de gardien attenante (~25 % des phares). Bascule dynamique **`LOD0` (détaillé < 80 u) / `LOD1` (léger > 88 u)** avec hystérésis de 8 u et mise à jour paresseuse uniquement quand la caméra bouge. Faisceau volumétrique rotatif en shader GLSL Fresnel (`AdditiveBlending`, ~40 % des phares allumés, les autres en verre ardoise éteint).
  - **Rendu `InstancedMesh` (`app/public/oeuvre/scene.js`) :** balises en **Pyramide Cyan** (`#38BDF8`, `noeud-a`), **Cube Ambre** (`#FBBF24`, `noeud-b`) et **Losange Violet** (`#A78BFA`, `noeud-c`) en lévitation lente ; **sapins** à deux étages ; **voiliers** à coque bois, voile blanche, fanion couleur du nœud et tangage doux sur les vagues ; **rochers côtiers** et **panache de fumée** du volcan. Animations figées si `prefers-reduced-motion`.
- **Pourquoi :** donne vie à l'archipel dès 10 messages (esquisse 2) comme à 300, offre une vraie richesse architecturale en gros plan sans alourdir le GPU en vue large grâce au LOD instancié, et rend l'origine des 3 nœuds immédiatement lisible sans dépendre de la couleur seule.
- **Écarté :** un `THREE.Mesh` par objet (exploserait les draw calls à 300 messages) ; allumer 100 % des phares avec un cône opaque (surcharge visuelle et effet plastique) ; placer les voiliers sur les hauts-fonds (ils s'échouaient sur les plages : strictement filtrés sur `h < −0,22`).

### D-055 · Sculpture O2 en archipel dynamique à 8 îles, volcan à cratère inversé et panneau `/admin` (O3 séparé sur `feat/o3-decors`)
- **Date :** 2026-12-10 · O2 (branche `feat/o2-archipel` → `main`)
- **Contexte :** la spirale brute de la bible §6.2 fusionnait vite en une seule masse, et les messages `colere` éparpillés laissaient des taches noires. Il fallait un archipel de plusieurs îles séparées par de vrais bras de mer **sans aucune coordonnée figée**, un volcan à cratère inversé net, des plages plates sans gris, des falaises sans bavure bleue, des vagues côtières orientées vers le rivage, et une séparation stricte entre **O2** (terrain pur) et **O3** (arbres, rochers, fumée, balises, phares, voiliers).
- **Décision :**
  - **Sculpture O2 (`app/public/oeuvre/sculpture.js`) :** la spirale d'angle d'or (2 tirages Mulberry32, zéro `Math.random()`) ouvre dynamiquement jusqu'à **8 centres d'îles** bien espacés (`DIST_MIN_ILES = 7,6`), séparés par une garde de bras de mer Voronoï et tordus par *domain warping* `fbm`. Courbe logarithmique (vraies îles dès 10 messages : `15,9 %`, puis maturation douce jusqu'à `~28–30 %` à 300 messages). Le premier message `colere` désigne l'île volcanique et sculpte un cône haut et élancé à cratère inversé (`H_CRATERE = 3,15`).
  - **Rendu O2 pur + transition T4 (`app/public/oeuvre/scene.js`, `index.js`) :** grille logique `48 × 48` de `terrain.js` intacte (`tests/oeuvre.test.js` et T6). Rendu `192 × 192` low-poly (`flatShading: true`), monde `122,4` unités, plages plates sans marche, côtes mixtes sable/falaises sans bavure bleue, roche limitée aux parois raides et sommets abrupts, mer lisse d'aube avec vagues blanches roulant vers la plage, et transition douce de `1,5 s` sur les mises à jour SSE de T4 (`rejouer`). Les objets instanciés (arbres, rochers, fumée) sont mis de côté sur la branche `feat/o3-decors`.
  - **Outil `/admin` (`app/public/oeuvre/admin.js`, `app/serveur.js`) :** panneau d'évolution `0 → 300` (pas à pas, lecture auto, stats) totalement masqué sur `/` et accessible uniquement sur `/admin`.
- **Pourquoi :** donne un terrain O2 propre, déterministe, compatible T4 en direct, tout en laissant O3 sur sa propre branche.
- **Écarté :** garder arbres/rochers/fumée dans la PR O2 (mélangeait O2 et O3) ; îles à coordonnées fixes (contraire au principe que chaque message sculpte l'archipel).

### D-054 · L'œuvre suit la chaîne en direct (T4) : la page lui passe chaque lecture, la scène change de carte en 1,5 s
- **Date :** 2026-12-09 · Dylan, avec Claude Code · branche `feat/t4-oeuvre-en-direct`
- **Contexte :** T4 demande qu'un message écrit dans la page se voie dans l'œuvre. `npm run bout-en-bout` (D-053) suit le message jusqu'à `/api/chaine`, mais l'œuvre ne lisait la chaîne qu'au chargement de la page.
- **Décision :** `app.js` annonce chaque lecture de `/api/chaine` (événement `chaine-lue`, après chaque événement du flux) ; `oeuvre/index.js` la reçoit dans `rejouer(messages)`, garde la dernière lecture et redessine la carte ; `scene.afficher(etat, { transition: true })` passe de l'ancienne carte à la nouvelle en 1,5 s (bible §6.3), sans transition en mouvement réduit. En attendant O2, `rejouer` dessine l'état initial : O2 n'aura qu'à y sculpter la carte, O4 à y poser ses marques.
- **Pourquoi :** une seule connexion SSE pour toute la page ; toute la carte recalculée à chaque lecture donne la même carte en direct qu'au chargement, y compris après une fourche ou des valeurs de l'IA arrivées plus tard (bible §6.3, « la carte s'affine »).
- **Écarté :** une seconde connexion SSE pour l'œuvre ; ne traiter que le dernier message (faux après une fourche). O2 et O4 dans cette PR : ce sont les tâches de Nicolas (une version essayée est sur `essai/o2-o4-en-direct`).

### D-053 · Bout en bout (T4) : un message suivi par le flux SSE de la page, comme le navigateur le reçoit
- **Date :** 2026-12-09 · Nicolas, avec Claude Code · procédure [09-jonction.md](09-jonction.md), section 5
- **Contexte :** T4 demande de montrer qu'un message écrit dans la page arrive jusqu'à l'œuvre : il passe par l'API interne du nœud (N8), un bloc, le worker (IA), puis revient à la page par SSE et par `/api/chaine`, que lit l'œuvre.
- **Décision :**
  - `scripts/bout-en-bout.js` (`npm run bout-en-bout`) lance trois nœuds, le worker et la page de `noeud-c` sur un seul PC (chaîne d'essai, IA simulée) ;
  - il écrit par `POST /api/messages` et suit le message dans le flux `/api/evenements` : `en_attente`, `dans_un_bloc` avec des valeurs, `values_ready`, `confirme` ; puis il compare `/api/chaine` et `/api/messages/:id` à `values_ready` ;
  - `--garder` laisse tout tourner pour regarder la page, `--app <url>` suit un message sur une page déjà lancée (chaîne réelle et IA réelle, le 11/01).
- **Pourquoi :** le flux SSE est exactement ce que voit la page : un message qui passe ce test passe dans le navigateur. Trois nœuds sont nécessaires, car un nœud seul ne produit pas (spec 4.2, condition 4).
- **Écarté :**
  - lire la base SQLite au lieu du flux : on aurait testé le nœud, pas ce que reçoit la page ;
  - un test `node:test` dans `npm test` : il dure plus d'une minute et ouvre des ports réseau ; il reste un script à lancer à la main, comme `repetition-t5`.

### D-052 · Jonction (T3) : un script qui observe, une commande par étape de la spec §10.3
- **Date :** 2026-12-09 · Nicolas, avec Claude Code · procédure [09-jonction.md](09-jonction.md)
- **Contexte :** le jeudi 10/12, les six doivent dérouler les neuf étapes de la spec §10.3 sur trois postes, vite et sans se tromper de commande. L'étape 2 demande de comparer chaque horloge à une référence extérieure joignable par le port 443.
- **Décision :**
  - `scripts/jonction.js` (`npm run jonction -- etat|horloges|tete|suivre|zero|tout`) : une commande par étape, adresses lues dans `.env` ou données par `--noeuds`. Il ne fait que des `GET /status` et un `HEAD` HTTPS, et écrit un compte rendu dans `data/jonction/` (hors de Git) ;
  - la référence d'heure de l'étape 2 est l'en-tête `Date` d'un site HTTPS. Il est à la seconde : le script interroge toutes les 100 ms jusqu'à voir la seconde changer, ce qui donne l'écart à environ ± 200 ms ;
  - l'écart d'un nœud se mesure comme le nœud lui-même le fait avec ses pairs (6.4.3) : son champ `time` moins le milieu de l'aller-retour.
- **Pourquoi :** un script qui n'envoie rien peut tourner sur les nœuds des autres binômes sans rien changer à la chaîne commune. Une commande par étape évite de taper des `curl` à la main le jour J.
- **Écarté :**
  - automatiser la coupure et le redémarrage sur les postes des autres (étapes 5 et 6) : il faudrait agir sur leurs processus ; chacun coupe le sien, le script regarde ;
  - NTP (port 123) comme référence d'heure : il ne sort pas d'eduroam.

### D-050 · Scène de l'œuvre (O1) : Three.js servi depuis `node_modules`, calculs sans rendu dans des modules à part, trois bases de test tirées par Mulberry32
- **Date :** 2026-12-07 · O1 (Nicolas, avec Claude Code)
- **Contexte :** D-024 impose Three.js par `importmap`, sans CDN ni build. La bible §6.1 et §6.4 fixe le bassin, la grille de 48 × 48 sommets, Mulberry32, `ImprovedNoise`, le fBM et l'état initial. Le backlog demande trois bases de test (vide, 10 et 300 messages), qui serviront aussi à O2 et T6.
- **Décision :**
  - **Three.js servi par le serveur de l'application** depuis le paquet `three` (0.187.0, déjà dans `package.json`). Deux dossiers seulement sont exposés : `build/` sous `/vendor/three/build/` et `examples/jsm/` sous `/vendor/three/addons/`. L'`importmap` de la page y renvoie `three` et `three/addons/`.
  - **Le calcul est séparé du rendu**, dans `app/public/oeuvre/` :
    - `alea.js` : Mulberry32, graine tirée de l'`id`, `smoothstep` ;
    - `terrain.js` : grille, bruit, état initial, règle des biomes, `% de terre` ;
    - `bases-test.js` : les trois bases ;
    - `scene.js` : le dessin seulement ;
    - `index.js` : le démarrage.

    Les trois premiers modules n'utilisent ni le DOM ni WebGL. Ils tournent tels quels dans Node, ce qui permet `tests/oeuvre.test.js` et, plus tard, l'empreinte de T6.
  - **Bases de test générées et non stockées :** `genererBase(0 | 10 | 300)` fabrique des messages de la forme de `/api/chaine`, avec une graine fixe. Les 10 premiers messages de la base 300 sont ceux de la base 10. Chaque base contient au moins un message masqué et 3 messages encore en prévision (`local`). Dans le navigateur : `?base=vide`, `?base=10` ou `?base=300`, avec une étiquette « Base de test » pour ne pas confondre avec la chaîne. Sans paramètre, la page lit la vraie chaîne.
  - **Choix de rendu que la bible ne fixe pas**, repris de l'esquisse 1 (bible §7) :
    - caméra en `(0 ; 13,5 ; 31)`, champ de 36°, visée sur `(0 ; 0,4 ; 0)` ;
    - ciel et lumière d'aube ;
    - échelle verticale de 1,48 ;
    - mer d'opacité 0,74.

    En plus :
    - `OrbitControls` sans déplacement latéral, entre 12 et 70 unités, sans jamais passer sous l'eau ;
    - sur un écran en hauteur, la caméra recule pour garder tout le bassin, et l'image remonte d'un quart d'écran (`setViewOffset`) pour que l'île reste au-dessus de la console ;
    - les vagues sont calculées dans le shader de la mer (trois houles, amplitude `0,08 + 0,45 × energie_moy_5`, avec `energie` à 0 tant qu'O6 n'est pas fait) ;
    - un fond marin à la hauteur du bord du bassin cache son contour carré.
  - **Couleur sous l'eau adoucie :** la règle de la bible §6.2 décide toujours du biome. À l'affichage seulement, Abysse et Lagon se fondent autour de `h = −0,5`. Avec une coupure nette, la grille de 0,77 unité dessinait des marches sur le haut-fond central.
- **Pourquoi :**
  - Servir le paquet évite de copier les fichiers de Three.js dans le dépôt, et la version reste celle de `package.json`.
  - Des calculs sans rendu peuvent être testés et comparés d'une machine à l'autre (T6). La scène ne décide d'aucune forme.
  - Des bases générées n'ont besoin ni de nœud, ni d'IA, ni de signatures valides, et elles sont identiques à chaque chargement.
- **Écarté :**
  - Copier `three.module.js` dans `app/public/` : deux versions possibles, et des fichiers lourds dans Git.
  - Exposer tout `node_modules/three` : seuls `build/` et les addons servent.
  - Des bases SQLite signées via `TEST_CHAINE` : il faudrait 300 messages signés par les trois nœuds. Cela reste possible pour T6 si une base réelle est nécessaire.
  - Animer les vagues en JavaScript, sommet par sommet : la carte graphique le fait sans coût pour le processeur.
- **En passant :** un fichier absent dans `/fonts/` ou `/vendor/three/` renvoyait 500. Il renvoie maintenant 404, comme les autres routes inconnues.
- **Vérifié dans le navigateur :**
  - les trois bases : étiquette, 300 messages dont 12 masqués et 3 locaux ;
  - rotation et zoom ;
  - affichage sur téléphone ;
  - environ 100 images par seconde avec la base 300 (scène initiale) ;
  - aucune erreur dans la console.

  Captures dans `docs/captures/o1/`. En O1, les trois bases donnent la même image (état initial) : elles ne se distingueront qu'avec O2.

### D-049 · Écran d'écriture (P2) : une console fixée en bas, dans un module à part ; le nœud décide de tout
- **Date :** 2026-12-07 · P2 faite par Dylan (prévue pour Nicolas, qui garde O1 à O4 et la scène 3D)
- **Contexte :** bible DA §8.1 et §8.2 (grille, console, bouton, avertissement, ligne de journal, pastilles), charte §1 (consigne, phrases d'exemple) et §4.1 (refus et détresse). L'API interne N8 renvoie déjà chaque refus avec le texte de la charte.
- **Décision :**
  - **Une console fixée en bas** de la page : au centre sur écran large (40 rem au plus), sur toute la largeur sur téléphone (zone du pouce). Au-dessus, la **ligne de journal** (`aria-live`) montre le dernier message entré dans la chaîne : forme du nœud, texte (ou « message masqué »), effet de son émotion sur la carte, en « prévision » puis en « observation », et sa pastille.
  - **Code à part, dans `app/public/ecrire.js`.** `app.js` ne fait que l'initialiser et lui passer les événements du flux. La scène 3D (O1) pourra occuper toute la page sous la console sans toucher à ce code.
  - **La page prépare, le nœud décide :**
    - les sauts de ligne deviennent des espaces, car la spec §2.1 les interdit ; Entrée envoie ;
    - les espaces de bord de la liste de la spec §2.1 sont retirées, sans `trim()` ;
    - le compteur compte en points de code, passe en « proche » à 260 et en « dépassé » après 280 (bouton désactivé) ;
    - tout le reste vient de la réponse du nœud : `message` des refus, `Retry-After` du 429, 409 de détresse.
  - **Détresse :** l'avertissement 3114 / 15 / 112, puis deux boutons, « ENVOYER QUAND MÊME » et « Modifier mon message ». Le focus va sur « Modifier » : une pression sur Entrée ne peut pas envoyer par réflexe un message de détresse.
  - **Son propre message est suivi** par son `id` dans le flux : ○ en attente, ◐ dans un bloc, ● confirmé.
- **Pourquoi :**
  - La bible place la console en bas, par-dessus la scène.
  - Un module à part évite les conflits avec O1, qui sera dans les mêmes fichiers de `app/public/`.
  - Laisser les décisions au nœud évite deux règles qui divergent ; la page aide seulement à ne pas envoyer ce qui serait refusé à coup sûr.
- **Écarté :**
  - Un champ d'une seule ligne (`input`) : un message de 280 caractères doit rester lisible en entier pendant qu'on l'écrit.
  - Refaire le filtre N8 dans le navigateur : la liste de mots interdits ne doit pas partir chez le visiteur.
  - Mettre le focus sur « ENVOYER QUAND MÊME ».
- **Vérifié dans le navigateur** (chaîne d'essai, avec `noeud-a` et `noeud-b` en ligne) :
  - téléphone refusé, avec le texte de la charte ;
  - détresse : confirmation affichée, focus sur « Modifier », rien envoyé ;
  - compteur : 259 normal, 260 proche, 281 dépassé, 280 emojis acceptés ;
  - un vrai message, mis dans le bloc 6 par `noeud-b`, suivi de ○ à ◐, avec la ligne de journal passée de « prévision » à « observation » ;
  - affichage sur téléphone.

---

### D-048 · Valeurs locales (A1) : un module partagé dans `node/`, trois points de la charte précisés, valeurs jointes aux messages et aux `message_state`
- **Date :** 2026-12-07 · A1 faite par Dylan (prévue pour Nicolas, qui garde P2 et O1 à O4)
- **Contexte :** charte §2, « Le calcul exact » ; dossier §5. Avec l'IA lente de D-047, beaucoup de messages n'auront que ces valeurs : elles sculptent l'œuvre en prévision.
- **Décision :**
  - `node/valeurs-locales.js` : `valeursLocales(texte, id, { interdits })` est une fonction pure, sans écriture ni dépendance, qui renvoie le même format que l'IA. Le lexique `l2` y est écrit une fois, et un test le compare mot pour mot au tableau de la charte (95 mots et emojis).
  - **Trois points que la charte laisse ouverts :**
    - la « part des lettres en majuscules » est le nombre de majuscules (`\p{Lu}`) divisé par le nombre de lettres (`\p{L}`) du texte d'origine. C'est ce que donne l'exemple de la charte (2 / 56) ;
    - un mot répété compte une fois, mais un mot nié et le même mot non nié comptent chacun une fois ;
    - la `joie` douce de la règle anti-monotonie garde `chaleur` ≥ 0,55 **après** la variation légère, pour que la promesse de la charte tienne toujours.
  - **`masquer` :** on réutilise les détecteurs du filtre N8 (`node/filtre.js` : e-mail, téléphone, lien) et la liste `config/mots-interdits.txt`.
  - **Serveur de l'application :** chaque message entré dans un bloc reçoit `values` et `values_source` dans `/api/chaine`, dans `/api/messages/:id` et dans les événements `message_state` qui portent un `block_index`. Ce sont les valeurs de l'IA s'il existe une ligne `ok` dans `ai_results`, sinon les valeurs locales. Un message encore en file a `values: null`. L'événement `values_ready` du worker apporte ensuite l'observation.
- **Pourquoi :**
  - Le module est dans `node/` parce qu'il est « partagé avec le nœud » (backlog A1) et qu'il réutilise le filtre N8.
  - Joindre les valeurs aux événements évite à l'œuvre un appel à l'API par message : elle sculpte dès l'événement `dans_un_bloc`.
  - Le test contre la charte empêche le code et la charte de diverger.
- **Écarté :**
  - Calculer les valeurs dans le navigateur : le serveur masque déjà les contenus (P3), et la liste de mots interdits ne doit pas partir chez le visiteur.
  - Les écrire en base : la charte veut un calcul à la volée, reconstructible à l'identique.
- **Limite connue :** la charte garde l'apostrophe dans les mots, donc `l'amour` ou `c'est` ne sont pas reconnus comme `amour`. Un lexique `l3` pourrait couper à l'apostrophe, comme le filtre N8. On ne le change pas sans changer la charte, puisque chaque développeur doit trouver les mêmes valeurs.

---

### D-047 · Modèle fixe `recursive/flint-v1.1:free` en lots de 3, raisonnement court, délai de 180 s ; `google/gemma-4-31b-it:free` en secours (remplace D-029)
- **Date :** 2026-12-07 · décidé par Dylan, **à valider par Nicolas**
- **Contexte :** depuis le 27/11, `baidu/ernie-5.5-flash-preview:free` (D-029) n'est plus gratuit : OpenRouter répond 404. Mesures du 07/12 (D-045 ; une douzaine de requêtes au total) :
  - avec `data_collection: deny`, seuls `flint` et les deux `gemma` restent utilisables ;
  - `flint` répond juste, mais il raisonne avant de répondre : 122 s pour 3 messages avec un raisonnement court, aucune réponse en 90 s sans ce réglage, aucune réponse en 300 s pour un lot de 10 ;
  - `gemma-4-31b-it` et `gemma-4-26b-a4b-it` sont saturés chez Google (429) à chaque essai, aujourd'hui comme le 27/11 ;
  - `nemotron-3.5-lightning` exige d'accepter l'entraînement sur nos données (refusé, charte §4.3).
- **Décision :**
  - `OPENROUTER_MODEL = recursive/flint-v1.1:free`, avec `reasoning: { effort: low, exclude: true }` dans chaque requête ;
  - lots de 3 messages (`IA_BATCH_SIZE = 3`) ;
  - délai de 180 s pour le premier essai ;
  - l'unique nouvel essai passe par `google/gemma-4-31b-it:free`, avec un délai de 90 s (`OPENROUTER_FALLBACK`).
- **Pourquoi :**
  - `flint` est le seul modèle gratuit qui ait répondu juste aujourd'hui, en refusant la collecte des données.
  - L'œuvre n'attend jamais l'IA (prévision filaire, puis observation) : un délai long retarde seulement la solidification, il ne fige rien à l'écran.
  - La lenteur ne coûte pas de quota.
  - `gemma` en secours plutôt qu'`openrouter/free`, qui retombe sur `flint` : il répond vite quand il n'est pas saturé.
- **Ce que ça coûte :**
  - 150 messages par jour au mieux avec les valeurs de l'IA (au lieu de 500), et environ 1,5 message par minute ;
  - avant l'oral (`IA_MAX_PER_DAY = 20`), 60 messages, et 30 requêtes réservées (90 messages) pour la démonstration ;
  - les autres messages gardent leurs valeurs locales.
- **Écarté :**
  - Garder des lots de 10 : plus de 300 s, le délai serait dépassé à chaque lot et chaque lot coûterait deux requêtes pour rien.
  - `openrouter/free` seul : il choisit le modèle (lectures différentes, D-029) et tombe aujourd'hui sur `flint`.
  - Accepter la collecte des données pour avoir plus de modèles : seulement en dernier recours (charte §4.3).
  - Acheter des crédits : le sujet impose des modèles gratuits.
- **Limite constatée le soir même :** avec ce réglage, `flint` n'a pas répondu en 180 s à un lot de 3 (deux essais), alors qu'il avait mis 122 s l'après-midi. Son fournisseur produit environ 20 jetons par seconde, et le raisonnement est obligatoire chez lui : `enabled: false` est refusé (400), et un plafond de 300 jetons ne le rend pas plus rapide. En pratique, une partie des lots finira en `timeout`, puis en valeurs locales. C'est la conception prévue (l'œuvre reste vivante), mais il y aura moins de valeurs de l'IA qu'espéré.
- **À refaire :** le test du prompt de la charte §3 avec `flint-v1.1` (T7, S2) ; revérifier chaque jour de séance quels modèles gratuits répondent (la liste change), et changer de modèle si un modèle rapide qui refuse la collecte réapparaît ; revérifier avant l'oral que `flint` et `gemma` sont toujours gratuits (`npm run essai-ia -- --cle-seulement`, puis un lot).

---

### D-046 · T5 répété avec trois vrais processus sur un seul PC, et une horloge fictive commune
- **Date :** 2026-12-07
- **Contexte :** T5 (issue #59) : fourche provoquée, arrêt du worker pendant un créneau, redémarrage des trois nœuds. Les tests de `node/reseau-trois.test.js` couvrent déjà ces cas dans un seul processus, avec une horloge injectée. Il manquait la preuve avec de vrais processus, de vraies bases SQLite et un worker séparé, avant de dépendre des deux autres binômes.
- **Décision :**
  - `npm run repetition-t5` (`scripts/repetition-t5.js`) lance trois `node/index.js` sur `127.0.0.1` à `.3` (chaîne d'essai, spec 6.1) et le worker de `noeud-c` (IA simulée). Il vérifie seize points en lisant `/status` et les bases, puis arrête tout.
  - **La fourche vient des vecteurs** (`fourche-petite` pour `noeud-a`, `fourche-grande` pour `noeud-c`, le bloc zéro seul pour `noeud-b`), par `TEST_CHAINE`. On ne l'attend donc pas du hasard.
  - **Une horloge fictive commune :** chaque processus reçoit `TEST_HEURE` = heure réelle − un écart fixe, calculé une fois, avec `TEST_HORLOGE=defile`. Les trois horloges restent alignées à quelques millisecondes près, même lancées à des moments différents, et les blocs datés du 10/12 sont valides.
  - **Arrêts brutaux** (`kill`, c'est-à-dire `TerminateProcess` sous Windows) pour le worker et les trois nœuds : c'est le pire cas, une coupure de courant.
- **Pourquoi :**
  - Une partition réseau ne produit pas de fourche à trois nœuds, car un nœud isolé ne produit pas (spec, cas 21). Charger deux branches est le seul moyen sûr et reproductible d'en obtenir une.
  - Une horloge réelle rendrait les blocs des vecteurs « dans le futur », donc refusés (borne de 5 s).
- **Écarté :**
  - Faire la répétition à la main, avec trois terminaux : non reproductible, et elle se refait mal la veille de l'oral.
  - Un test de `npm test` : environ une minute, des ports fixes et des processus enfants. On le garde à part, lancé à la demande.
- **Résultat du 07/12 :** 16 vérifications réussies sur 16, en 53 s ; aucune erreur dans les journaux (`data/t5/journaux/`).

---

### D-045 · Appel OpenRouter réel (A2b) : erreurs rangées dans les codes du worker, prompt vérifié contre la charte ; le modèle de D-029 n'est plus gratuit
- **Date :** 2026-12-07
- **Contexte :** A2b (issue #34), avancée avant la jonction : avec `IA_MODE=reelle`, le worker n'écrivait rien, donc l'œuvre de la chaîne réelle serait restée sur ses valeurs locales le 10/12. Le reste du worker (lots, A3, A4, A5) était déjà fait (D-042, D-043).
- **Décision :**
  - `worker/openrouter.js` a le même contrat que l'IA simulée : un lot `[{ n, texte }]` donne `{ texte, modele }`, où `modele` est le champ `model` de la réponse, c'est-à-dire le modèle qui a **réellement** répondu (`model_used`, spec §9).
  - **Requête :** prompt `p2`, température 0,2, `provider.data_collection: deny` (charte §3 et §4.3). Le délai coupe vraiment la requête (`AbortSignal.timeout`), au lieu de la laisser tourner après l'abandon du worker.
  - **Erreurs rangées dans les codes du worker (A3) :**
    - 408 ou délai dépassé → `TIMEOUT` ;
    - 429 « par jour » et 402 → `QUOTA` ;
    - autre 429 → `HTTP_429`, avec `Retry-After`, sinon `X-RateLimit-Reset`, sinon 60 s ;
    - 403, `finish_reason: content_filter` ou `refusal` → `REFUSED` ;
    - le reste (400, 401, 404, 5xx, `error` dans une réponse 200, corps illisible, réseau coupé) → `RESEAU`, qui passe par le modèle de secours comme un délai dépassé.
  - **Rappel du format :** pour l'unique nouvel essai après une réponse hors format, une phrase est ajoutée à la fin du message système ; le prompt `p2` reste en tête, donc `prompt_version` ne change pas.
  - **Le prompt vit dans `worker/prompt.js`**, et un test le compare caractère pour caractère au bloc « Message système » de la charte §3.
  - **Démarrage :** la clé est vérifiée par `GET /key`, qui ne consomme pas de requête. Sans clé, le worker s'arrête avec le code « configuration invalide » et n'est pas relancé (D-036) ; le nœud et l'application continuent.
  - **`npm run essai-ia`** vérifie la clé, puis envoie un lot (les trois exemples de la charte) hors de la chaîne. `--cle-seulement` ne consomme rien.
- **Pourquoi :**
  - Le worker ne connaît que cinq codes : tout ce qui est propre à OpenRouter reste dans un seul fichier, testable avec un faux `fetch`, sans réseau ni quota (14 tests).
  - Un 401 ou un 404 rangé en `RESEAU` reçoit un seul nouvel essai, puis les valeurs locales : il ne bloque pas le worker, et le journal en donne la raison.
- **Écarté :**
  - Une bibliothèque cliente d'OpenRouter ou d'OpenAI : une seule route, `fetch` suffit, sans dépendance.
  - `response_format` (JSON imposé) : tous les fournisseurs gratuits ne le prennent pas, et notre lecture (`reponse.js`) accepte déjà le texte autour du JSON.
- **Constat du 07/12 (environ 8 requêtes) :**
  - `baidu/ernie-5.5-flash-preview:free` (D-029) **n'est plus gratuit** : OpenRouter répond 404 et ne propose que la version payante.
  - `recursive/flint-v1.1:free` répond juste, mais en **122 s** pour 3 messages : c'est un modèle qui raisonne (1 842 jetons de réflexion, même avec l'effort réglé sur « faible »).
  - `openrouter/free` tombe sur `flint` : pas de réponse en 90 s.
  - `google/gemma-4-31b-it:free` et `gemma-4-26b-a4b-it:free` sont saturés chez Google (429).
  - `nvidia/nemotron-3.5-lightning:free` exige d'accepter l'entraînement sur nos données, ce que refuse la charte §4.3.
- **À décider à deux (remplace D-029) :** le modèle fixe, son délai, et s'il faut refaire le test de la charte §3. Tant que rien n'est décidé, `OPENROUTER_MODEL` garde sa valeur par défaut, qui échoue (404) : chaque lot passe alors par le modèle de secours, puis par les valeurs locales.

---

### D-044 · API interne du nœud : filtre avant signature sans IA, débit par adresse du navigateur, listes hors de Git
- **Date :** 2026-12-07
- **Contexte :** N8 (issue #30). Un message écrit dans notre application doit passer le filtre de la charte §4.1 **avant** que le nœud ne le signe, car un message signé ne s'efface jamais (spec §8.1). Le serveur de l'application (P1, D-041) transmet `POST /api/messages` au nœud.
- **Décision :**
  - `node/filtre.js` regroupe des fonctions pures : données personnelles (e-mail, téléphone, lien), liste de mots interdits, liste de détresse, et débit de 5 envois par 10 s et par visiteur.
  - `node/api-interne.js` est un serveur `node:http` qui n'écoute que sur `127.0.0.1:PORT_INTERNAL` et n'a qu'une route, `POST /internal/messages`.
  - **Ordre des refus :** 413, puis 429 avec `Retry-After`, puis 400, puis le filtre (422 `PERSONAL_DATA`, 422 `FORBIDDEN_WORD`, 409 `CONFIRMATION_REQUIRED`), puis le nœud (`creerMessage` : 422 `MESSAGE_LIMITS`, 503 `CLOCK_SKEW` ou `CLOCK_BACKWARD`). Chaque refus porte `message`, le texte de la charte à montrer au visiteur.
  - **Comparaison des mots :** en mots entiers et contigus, sans accents ni majuscules, avec la même normalisation que les valeurs locales (charte §2).
  - **Détresse :** un message de détresse n'est jamais refusé. Le 409 demande de le renvoyer avec `confirme: true`, après l'avertissement 3114 (P2).
  - **Visiteur :** il est identifié par l'adresse du navigateur, que le serveur de l'application transmet dans l'en-tête `X-Visiteur`.
  - **Listes :** `config/mots-interdits.txt` et `config/mots-detresse.txt` sont ignorés par Git. Les exemples `*.example.txt` sont versionnés et servent quand les vrais fichiers manquent, ce que le nœud signale dans son journal.
- **Pourquoi :**
  - Le filtre est immédiat, gratuit et ne consomme pas le quota d'IA (charte §4.1).
  - Ce sont des fonctions pures, que P3 réutilisera pour masquer à l'affichage les messages des autres nœuds.
  - Le débit est vérifié avant le filtre, sinon on pourrait essayer des variantes d'un mot interdit sans limite.
  - L'en-tête `X-Visiteur` est sûr parce que l'API n'écoute que la machine elle-même.
  - Le mot trouvé et le texte refusé ne sont jamais renvoyés ni écrits dans les journaux.
  - 23 tests, dont un vrai nœud par HTTP qui vérifie qu'un message refusé n'est ni signé ni conservé, et qu'un message accepté passe la validation de la spec.
- **Écarté :**
  - Filtrer avec l'IA : appels doublés, attente, et une IA en panne bloquerait l'écriture (charte §4.1).
  - Filtrer dans le serveur de l'application : on pourrait le contourner en appelant l'API interne directement, alors que c'est le nœud qui signe.
  - Identifier le visiteur par un cookie : la page n'a pas de compte (charte §4.4), et un cookie s'efface en un clic.
  - Une comparaison par sous-chaîne : elle bloquerait « contente » à cause de « con ».
  - Un refus des messages de détresse : on ferait taire la personne (D-030, charte §4.1).

### D-043 · Journal des pairs et preuves de double signature ; worker : un seul nouvel essai, retraitement le lendemain, export JSON ; pastille d'état
- **Date :** 2026-12-07
- **Contexte :** avant la jonction du 10/12, il faut pouvoir comprendre après coup pourquoi un pair refuse ou se tait (dossier §4, `peers_log`) et garder la preuve d'une double signature (spec 8.3). A3, A4, A5 et P4 étaient prévus en S2, mais ils ne demandent ni réseau ni quota : ils sont faits en avance.
- **Décision :**
  - **Base (migrations 3 et 4) :**
    - `peers_log` (pair, sens `envoi`, `reception` ou `sondage`, route, statut, code, détail) ;
    - `double_signatures` (les deux blocs complets, une seule fois par paire) ;
    - dans `ai_results`, les colonnes `lot`, `lot_taille`, `essai` (1 ou 2) et `retraitement`.
  - **`peers_log` :**
    - une ligne quand un pair refuse ce que nous lui envoyons, ou ne répond pas ;
    - une ligne quand nous refusons un message, un bloc ou une chaîne d'un pair ;
    - une ligne quand un pair **devient** muet au sondage, et pas une toutes les 10 s. Une console indique aussi quand il répond de nouveau.
  - **Double signature (8.3) :** à chaque bloc reçu, et avant d'adopter une autre chaîne, le nœud cherche dans sa chaîne un bloc du même producteur au même créneau avec un autre `hash`. Si le hash recalculé et la signature du bloc reçu sont valides, les deux blocs sont gardés comme preuve et la console l'écrit en majuscules. La validation ne change pas, et personne n'est exclu.
  - **A3 :** un seul nouvel essai par lot.
    - Délai dépassé (20 s) : 5 s d'attente, puis le modèle de secours avec 90 s.
    - Réponse hors format ou lot incomplet : même modèle, avec un rappel du format.
    - 429 : pause selon `Retry-After`, rien n'est écrit, et le même lot repart ensuite.
    - Refus du modèle : `refused`, sans nouvel essai.
    - Quota épuisé chez le fournisseur : le compteur passe au plafond.
    - Compteur journalier (jour UTC) dans `node_state` : il compte chaque tentative et survit à un redémarrage.
    - L'IA simulée imite chaque panne avec `IA_PANNE`. Le worker ne voit que cinq codes d'erreur (`worker/erreur-ia.js`), ceux que l'appel réel (A2b) devra produire.
  - **A4 :** le retraitement n'a lieu que si aucun nouveau message n'attend. Il reprend une seule fois un message sans succès dont la dernière tentative date d'un jour précédent, du plus récent au plus ancien. Un lot refusé de plusieurs messages est repris coupé en deux ; un message refusé seul n'est jamais repris (il est masqué, charte §4.2).
  - **A5 :** `data/exports/ai_results-<chaîne>.json`, écrit à côté puis renommé, toutes les 50 lignes et à l'arrêt du worker, plus une copie par jour.
  - **P4 :** la page montre la pastille d'état de la bible DA (○ ◐ ● ↺), avec « confirmé » mis en avant. Une chaîne de test chargée au démarrage confirme ses blocs qui ont déjà 3 blocs au-dessus (spec 5.3, condition 1).
- **Pourquoi :**
  - Pendant la jonction, `peers_log` répond à la question « qui refuse quoi, et pourquoi » sans relire trois consoles.
  - La spec demande de garder la preuve d'une double signature, pas de punir.
  - Un seul nouvel essai et le retraitement le lendemain protègent le quota de 50 requêtes. Un retraitement le même jour échouerait sans doute pour la même raison et consommerait des requêtes pour rien.
  - Des codes d'erreur fixés avant A2b permettent de tester toutes les pannes sans appel réel.
- **Écarté :**
  - Journaliser chaque sondage muet : une ligne toutes les 10 s par pair noierait les vraies erreurs.
  - Refuser un bloc à cause d'une double signature : la spec 5.1 départage déjà, et exclure un nœud se décide à six.
  - Réessayer plusieurs fois : le quota.
  - Reprendre un échec le jour même.
  - Un export à chaque ligne : beaucoup d'écritures pour rien.
- **Limites :** le délai dépassé est mesuré par le worker (`Promise.race`), mais l'appel réel devra aussi s'annuler lui-même (A2b). Le refus d'un message seul est enregistré (`refused`, `lot_taille = 1`), mais c'est le masquage de P3 qui le cachera. Les polices de `app/fonts/` manquent encore, et le serveur répond `500` au lieu de `404` pour ces deux fichiers (P1 et #67, Nicolas).

### D-042 · Worker A2a (IA simulée, même vérification que l'IA réelle), écoute avec nouvelles tentatives (N9), `TEST_CHAINE` écrite dans `DB_PATH`
- **Date :** 2026-12-07
- **Contexte :** A2a (#33) et N9 (#31). Et un défaut vu en reliant le nœud à P1 : avec `TEST_CHAINE`, le nœud gardait la chaîne de test en mémoire, alors que l'application et le worker lisent le fichier `DB_PATH`. Ils ne voyaient donc aucun bloc.
- **Décision :**
  - **Base :** migration 2 de `node/stockage.js`, table `ai_results` (dossier §4). Une ligne par tentative. `values` reste vide sauf si `status = ok` (contrainte `CHECK`). Un index unique partiel empêche deux succès pour un même message. Le `block_index` suit le message quand il entre dans un bloc, et passe à vide s'il est remis en file après une fourche (spec §9, I1). Les migrations passent en transaction `IMMEDIATE`, parce que le nœud et le worker peuvent ouvrir la base au même moment.
  - **Worker (`worker/worker.js`) :** il lit les messages des blocs qui n'ont aucune ligne `ai_results`, dans l'ordre de la chaîne. Il les envoie par lots : 10 messages au plus ; un lot part quand il est plein ou 45 s après le plus ancien ; jamais plus d'une requête toutes les 30 s (réglages `IA_*`). Il vérifie la réponse avec `worker/reponse.js` (règles de la charte §2) et écrit, en une transaction, les lignes et un événement `values_ready` `{ id, block_index, values, values_source: 'ia', model_used }` par message réussi. Les délais des lots se mesurent au temps réel, même si l'horloge du nœud est figée en mode test ; `processed_at` prend l'heure du nœud.
  - **IA simulée (`worker/ia-simulee.js`) :** même contrat que l'appel réel : un lot `[{ n, texte }]` donne la réponse brute et le modèle. Elle renvoie une réponse au format de la charte §3, déterministe (quelques mots choisissent l'émotion, l'empreinte SHA-256 du texte fait le reste). `model_requested` et `model_used` valent `simulee`. Avec `IA_MODE=reelle`, le worker n'écrit rien tant que A2b n'est pas fait.
  - **N9 (`node/ecoute.js`) :** si `listen` échoue avec `EADDRNOTAVAIL`, l'adresse Tailscale n'est pas encore là : nouvel essai toutes les 5 s, avec un avertissement dans la console. Toute autre erreur (port déjà pris, droits) fait quitter le nœud, et le lanceur le relance.
  - **`TEST_CHAINE` :** la chaîne de test est écrite dans `DB_PATH`. Une base qui commence déjà par cette chaîne est gardée, par exemple quand le lanceur relance le nœud. Toute autre base est refusée avec un message qui dit quel fichier supprimer : le code n'efface jamais une base tout seul.
- **Pourquoi :**
  - La vérification de la réponse est la même pour l'IA simulée et pour l'IA réelle. A2b n'aura donc qu'à remplacer la fonction d'appel ; tout ce qui la suit est déjà testé (11 tests, dont la fourche).
  - Une IA simulée déterministe et différente des valeurs locales rend la solidification visible à l'écran (bible DA §6) sans consommer de quota.
  - Attendre 5 s dans le nœud est plus court et plus clair que quitter et attendre le lanceur, dont le délai monte jusqu'à 30 s.
  - Écrire la chaîne de test dans le fichier permet de tester l'application et le worker en mode test, ce que demandait T4.
- **Écarté :**
  - Une base à part pour le worker : il faudrait joindre deux fichiers, et la reconstruction de l'œuvre veut « chaîne + `ai_results` » ensemble (dossier §4).
  - Écrire des valeurs simulées sur la chaîne réelle : ce seraient de fausses traces de l'IA.
  - Effacer la base en mode test : on risquerait de perdre une base de démonstration.
  - Pour N9, attendre l'adresse en interrogeant `os.networkInterfaces()` : c'est plus de code, et l'erreur de `listen` dit déjà la même chose.
- **Limites :** les échecs ne sont pas repris (A4) ; il n'y a ni nouvel essai ni gestion des 429 (A3), ni compteur journalier (A2b). La base a maintenant deux écrivains, le nœud et le worker. Cela reste sûr avec WAL et `busy_timeout` à 5 s, et chaque écriture du worker est une transaction courte (dossier §4).

### D-041 · Serveur de l'application : Express 5, lecture de la base du nœud, SSE avec reprise par `Last-Event-ID`
- **Date :** 2026-12-07
- **Contexte :** P1 (issue #38). La page sur `127.0.0.1:3000` doit montrer la chaîne et ses changements en direct, sans que le navigateur lise la base ni parle au nœud (dossier §2 et §4).
- **Décision :** `app/serveur.js` exporte `creerApp({ stockage, config, horloge })`, `app/server.js` le démarre. Express 5.3.0 (dépendance exacte). Le serveur lit la base du nœud par `node/stockage.js` sans jamais y écrire. Il sert `GET /api/etat`, `GET /api/chaine?depuis=` (messages dans l'ordre, rang absolu `n`, plus la file), `GET /api/messages/:id` et `GET /api/evenements` (SSE). Il transmet `POST /api/messages` à l'API interne du nœud (`127.0.0.1:PORT_INTERNAL`, N8), seulement le champ `content`, en 3 s au plus, sinon `503 NOEUD_INJOIGNABLE`. Pour le SSE, la table `events` est relue toutes les 500 ms, chaque événement part avec son `id`, et une reconnexion reprend après `Last-Event-ID` (ou `?depuis=` au premier chargement). S'y ajoutent `retry: 2000` et un battement toutes les 15 s. La page (`app/public/`) est en HTML, CSS et JS sans outil de build ; le texte des messages est inséré par `textContent`. Les polices viennent de `app/fonts/` (servi sur `/fonts`), avec la police du système si ce dossier est vide.
- **Pourquoi :** une fonction qui reçoit le stockage et l'horloge se teste sans réseau ni fichier : 10 tests sur une base en mémoire, dont la reprise SSE sans perte ni doublon. L'`id` d'événement vient de la base, donc une page coupée, rechargée ou ouverte deux fois reçoit la même suite ; c'est le cœur du critère « rien n'est perdu ». Comme seul le nœud écrit, la base garde un seul écrivain (D-039). `textContent` empêche un message d'injecter du HTML dans la page des autres.
- **Écarté :**
  - WebSocket : bidirectionnel, ce qui ne sert à rien ici, et sans reprise intégrée comme `Last-Event-ID`.
  - Requêtes périodiques depuis la page : plus de trafic et un retard visible.
  - Un appel du nœud vers l'application à chaque changement : il ajouterait un couplage, et un événement serait perdu si l'application est arrêtée.
  - `node:http` sans Express : il faudrait réécrire les fichiers statiques et la lecture du JSON avec ses limites.
  - Un framework front avec build : rien à compiler pour une page de démonstration ; P2 pourra en décider.

### D-040 · Le nœud : un cœur sans HTTP, un serveur mince, un client qui choisit son adresse source
- **Date :** 2026-12-07
- **Contexte :** N5 (routes), N6 (production, envoi aux pairs) et N7 (sondage, rattrapage, `SYNCING`, choix de chaîne), issues #27 à #29. Il faut pouvoir tester la production et les fourches sans attendre les vrais créneaux de 20 s, et faire tourner trois nœuds sur un seul PC (spec 6.1).
- **Décision :**
  - `node/noeud.js` contient toute la logique, sans HTTP : réponses des routes, ordre des refus 503 puis 429 (fenêtre glissante, refus compris, M6), production en une tentative par seconde (conditions 1 à 8 de 4.2, signature entre 2 s et 15 s, créneau écrit **avant** de signer, auto-vérification avec `validerBloc` [B2]), écriture d'un message (`creerMessage` : NFC, `timestamp` strictement croissant, refus si l'horloge est fausse), sondage toutes les 10 s, rattrapage par pages de 20 depuis le bloc 1, chaîne construite à part puis validée par `validerChaine` et adoptée en une fois si elle est strictement meilleure, têtes ignorées 5 minutes, confirmation (5.3).
  - `node/serveur.js` ne fait que traduire HTTP : 413 (le corps trop gros est lu et jeté avant de répondre), puis 503 et 429, puis 400, puis la validité.
  - `node/reseau.js` utilise `node:http` et non `fetch` : il faut choisir l'**adresse source** des requêtes (`HOST_NODE`), sinon, sur un seul PC, les pairs reconnaissent mal l'expéditeur (6.1, I3).
  - Sur la chaîne d'essai, le nœud signe avec **notre graine de test** (10.1 : les clés de test sont celles de la chaîne d'essai) ; sur la chaîne réelle, avec `NODE_SEED_HEX`, et les clés publiques des trois nœuds sont dans `node/cles-reelles.json`.
- **Pourquoi :** avec l'horloge injectée (N1), les tests avancent de créneau en créneau en quelques millisecondes : trois vrais nœuds HTTP sur `127.0.0.1` à `127.0.0.3` passent la production, la diffusion, le rattrapage, la fourche, l'horloge décalée et le nœud isolé. Essai réel le 07/12 : trois processus, un bloc produit et la même tête sur les trois, puis `noeud-c` arrêté, la chaîne continue à deux, et `noeud-c` relancé rattrape tout seul.
- **Écarté :** Express ou Fastify (cinq routes, aucune dépendance de plus) ; `fetch` (pas d'adresse source) ; un rattrapage qui repart du dernier bloc commun (plus rapide, mais la spec conseille la méthode simple et la chaîne est petite) ; garder les blocs reçus en avance en mémoire (5.2 l'écarte).
- **Pas encore fait :** journaliser la double signature d'un même créneau (8.3) et la table `peers_log` ; l'API interne `127.0.0.1:8081` (N8, Nicolas), qui appellera `creerMessage`.

### D-039 · Stockage du nœud : blocs et messages séparés, événements écrits dans la même transaction
- **Date :** 2026-12-07
- **Contexte :** N4 (issue #26). La base SQLite est partagée par trois processus (dossier §4). Le nœud doit rendre chaque bloc exactement comme il l'a reçu (`GET /blocks`), tenir la file d'attente, survivre à un redémarrage (spec §7) et prévenir l'application des changements d'état.
- **Décision :** `node/stockage.js` (`better-sqlite3` 13.2.0, version testée en S49, dossier §7). Une table `blocks` (en-têtes) et une table `messages` (chaque message une seule fois, `block_index` et `position` vides tant qu'il est en file) : un bloc se reconstruit champ par champ dans l'ordre de la spec, et une fourche ne fait que déplacer des messages. `node_state` en clé → valeur JSON. Chaque écriture du nœud (bloc, file, fourche, confirmation) écrit ses événements `message_state` ou `chain_reorganized` **dans la même transaction**. Mode WAL, `busy_timeout` 5000 ms, `synchronous = NORMAL`, schéma versionné par `PRAGMA user_version`. Le module ne valide rien (N3 le fait avant) ; il refuse seulement un bloc qui ne suit pas la tête et une base d'une autre chaîne.
- **Pourquoi :** un message n'existe qu'une fois, donc pas de copie qui diverge entre la file et la chaîne. Un événement écrit dans la même transaction que le changement ne peut ni manquer ni annoncer un changement annulé. `synchronous = NORMAL` est sûr en WAL : une coupure de courant peut perdre la dernière transaction, jamais corrompre la base, et la chaîne se rattrape auprès des pairs.
- **Écarté :** le bloc entier en JSON dans une colonne (impossible de retrouver vite un message ou la file) ; une table de file séparée (un message changerait de table à chaque fourche) ; `node:sqlite` (encore expérimental en Node 24, dossier §7) ; un ORM (une dépendance de plus pour quatre tables).

### D-038 · Un dépôt commun public pour la spec et les vecteurs des six
- **Date :** 2026-12-07
- **Contexte :** le 27/11, faute de temps, la spec v1.1 avait été partagée en PDF et nos vecteurs sur Discord, sans dépôt commun (C11, O1 clos). Le lundi 07/12, les cas des binômes 1 et 2 manquent encore, et chaque binôme a sa propre copie de la spec : rien ne dit laquelle fait foi.
- **Décision :** [dyzlek/sae501-chaine-commune](https://github.com/dyzlek/sae501-chaine-commune), public, créé le 07/12 avec la structure de la spec §11 : `docs/spec.md` (v1.1), `docs/CHANGELOG.md`, `tests/vectors/` (clés de test, chaînes de départ, nos cas 20 à 26, 30, 32, 36, nos deux scripts), un modèle de pull request avec les trois accords, et un README qui rappelle la règle de changement. Notre `docs/spec-commune.md` devient une copie de travail.
- **Pourquoi :** un seul endroit où chaque binôme dépose ses cas par pull request et où un changement de spec passe par les trois accords (§11). Public plutôt que privé : la spec est déjà publique dans notre dépôt, on n'y met aucun secret (seulement les clés de test), et les enseignants comme les six le lisent sans invitation.
- **Écarté :** continuer sur Discord (fichiers dispersés, aucune version qui fait foi) ; un dépôt privé comme l'écrit la spec §11 (il faut inviter les huit personnes une à une). **À valider par les trois binômes**, puisque la spec §11 dit « privé ».

### D-037 · Lanceur des vecteurs : un pilote par appel de fonction, remplaçable par un pilote HTTP
- **Date :** 2026-12-07
- **Contexte :** T1 (issue du backlog) : rejouer les vecteurs de `tests/vectors/` (les nôtres, puis ceux des binômes 1 et 2) avec `node:test`. Le lundi soir, les cas doivent passer **par appel de fonction** ; les routes (N5) n'arrivent que mardi.
- **Décision :** `tests/vecteurs.js` lit tous les `cas-NN.json` de `tests/vectors/` **et de ses sous-dossiers** et rejoue chaque cas contre un « pilote » : pour l'instant `tests/pilote-fonctions.js`, un nœud en mémoire qui charge la chaîne de départ (`chargerChaine`), règle l'horloge injectée (`horlogeFixe`, heure du cas puis de chaque étape) et répond aux cinq routes avec `validerMessage` et `validerBloc` (N3), dans l'ordre des refus de 6.2 (413, 503, 400, puis 3.1 ou 3.2, avec 3.1.6 « déjà connu » avant la fenêtre 3.1.7). On compare `statut` et `error`, seuls contractuels, et les autres champs de `attendu` quand la réponse les contient (`syncing`, `height`…). Un `scenario` est sauté (`skip`, paliers 2 et 3) ; un cas qui attend `429` est `todo` (S2, socle §10.0). Un type, une version ou un champ `apres` inconnus font échouer le cas au lieu de le laisser passer.
- **Pourquoi :** les fichiers des autres binômes se déposent tels quels (un sous-dossier par binôme), sans code à écrire ; le même lanceur servira mardi avec un pilote HTTP sur le vrai nœud, et l'écart entre les deux pilotes montrera une erreur des routes. Échouer sur l'inconnu évite qu'un cas mal lu passe « au vert ».
- **Écarté :** recopier chaque cas à la main dans un test (ce que fait `validite-cas.test.js` en attendant les fichiers : double saisie, risque d'écart) ; attendre N5 pour tout rejouer par HTTP (rien à montrer le lundi soir) ; comparer `detail` (texte libre, spec 6.2).

### D-036 · Lanceur maison sans dépendance, mode test par variables `TEST_*`
- **Date :** 2026-12-07
- **Contexte :** N1 (issue #23) : lancer et relancer les trois processus (D-005), et permettre au nœud de démarrer avec une horloge injectée et une chaîne de `chaines.json` (spec v1.1 §10.2, « la façon de le faire est libre »).
- **Décision :** `scripts/lanceur.js` (~120 lignes, `node:child_process`) lance le nœud, le worker et le serveur avec `--env-file`, préfixe leurs journaux, relance un processus arrêté après 1 s puis 2, 4… 30 s s'il retombe dans la minute, et ne relance pas un processus sorti avec le code 78 (configuration invalide). Le mode test passe par `TEST_HEURE`, `TEST_HORLOGE` (`fixe` ou `defile`) et `TEST_CHAINE`, refusés avec `CHAINE=reelle` ; tout le code lit l'heure par `horloge.maintenant()`, jamais `Date.now()`. Les mêmes fonctions (`horlogeFixe`, `chargerChaine`) servent aux tests par appel de fonction (T1). `PEERS` s'écrit `id=adresse:port`, pour que la table de test du §6.1 (`127.0.0.x`) et le réseau aient le même format.
- **Pourquoi :** trois processus ne justifient pas un outil à installer ; un code court que nous savons expliquer à l'oral. Le délai croissant évite une boucle de relance qui remplit la console ; relancer une configuration fausse ne la répare pas. Une horloge injectée partout est la seule façon de rejouer les vecteurs à leur `heure_du_noeud`.
- **Écarté :** `pm2` (outil global, fichiers et démon en plus) ; `concurrently` et `nodemon` (dépendances pour un besoin de 120 lignes, et `nodemon` relance sur modification, pas sur plantage) ; un service Windows (pas portable, droits d'administrateur) ; simuler l'heure en modifiant l'horloge du PC (fausse les autres programmes et les pairs) ; un en-tête HTTP pour fixer l'heure (le code testé ne serait plus celui du réseau, même raison qu'en spec §6.1).

### D-035 · N3 : trois points où la spec laisse un choix, réglés comme le contrôle Python
- **Date :** 2026-12-07
- **Contexte :** N3 (`node/validite.js`). La spec v1.1 fixe les règles et leur ordre, mais trois détails ne sont pas écrits noir sur blanc.
- **Décision :**
  1. **Fenêtre de 60 s d'un message (3.1.7) :** « à moins de 60 s » se lit au sens strict. Par `POST`, un écart de 60 000 ms exactement est refusé. Pour la file d'un pair (`GET /messages/pending`), un message « de plus de 60 s dans le futur » est sauté : 60 000 ms pile est donc pris. Les bornes des blocs (5 s et 30 s) restent incluses, comme la spec le dit.
  2. **Créneau d'un horodatage négatif :** `ordre[(timestamp // 20000) mod 3]` se calcule avec un modulo positif, comme en Python. En JavaScript, `%` donnerait un indice négatif.
  3. **Bloc zéro différent dans une chaîne téléchargée (3.3) :** la spec ne donne pas de code (le pair est ignoré, 6.2). `validerChaine` renvoie `409 BAD_LINK` avec `index: 0`. Ce code ne part jamais dans une réponse HTTP : il sert aux journaux et au rattrapage.
- **Pourquoi :** les mêmes choix que `tests/vectors/verifier.py` (`abs(...) >= 60000`, `%` de Python), écrit le 04/12 de façon indépendante : deux lectures de la spec qui concordent. Pour le point 2, un nœud JavaScript ne doit pas trouver un producteur différent de celui d'un nœud Python ou PHP. Pour le point 3, `409` est déjà le code d'un lien qui ne se raccroche pas à ma chaîne (3.4).
- **Écarté :** une fenêtre de 60 s incluse (contraire au mot « moins ») ; un code nouveau comme `BAD_GENESIS` (absent de la spec, les autres binômes ne le connaîtraient pas). **À confirmer avec les six** au prochain point de spec : les points 1 et 3.

### D-034 · `verifier` n'est pas plus strict que la spec sur le Base64 des signatures
- **Date :** 2026-12-07
- **Contexte :** N2 (`node/crypto.js`). La spec (6.2) demande une signature de 88 caractères Base64. Le dernier caractère avant `==` porte 4 bits de bourrage : deux textes différents (`…Dg==` et `…Dh==`) donnent les mêmes 64 octets.
- **Décision :** `verifier` contrôle l'alphabet Base64 et la longueur exacte (88 caractères), puis la signature Ed25519. Il ne refuse pas un Base64 dont les bits de bourrage ne sont pas nuls. Il ne lève jamais d'erreur et renvoie `false` sur toute entrée mal formée.
- **Pourquoi :** Python (`base64.b64decode`, vérifié le 07/12) et PHP acceptent ces signatures. Un nœud plus sévère que les deux autres refuserait des blocs qu'ils acceptent, et la chaîne se séparerait. La signature n'entre dans aucune empreinte : l'accepter ne change ni un `id` ni un `hash`.
- **Écarté :** décoder puis réencoder et comparer (Base64 « canonique ») : plus sûr en apparence, mais c'est une règle que la spec n'a pas et que les autres binômes n'appliqueront pas.

### D-033 · Les vecteurs sont calculés par un script Node.js et contrôlés par un second script en Python
- **Date :** 2026-12-04
- **Contexte :** C13 demande nos vecteurs v1.1 (cas 30, 32, 36, cas 20 et 23 mis à jour), déposés aux six le 04/12. L'équipe enseignante accepte un script de calcul en S49 (O6, C14).
- **Décision :** `tests/vectors/generer.mjs` (Node.js 24, `node:crypto`, sans dépendance) retrouve d'abord toutes les valeurs de la spec (bloc zéro, message et bloc 1, cas 19, bloc zéro réel d'exemple, clés publiques) et s'arrête sans rien écrire si une seule diffère, puis écrit les cas. `tests/vectors/verifier.py` (Python, `cryptography`) réécrit les règles 3.1 et 3.2 de son côté et vérifie que chaque requête échoue à la règle attendue, et seulement à celle-là.
- **Pourquoi :** Node.js est le langage de notre nœud (le calcul des vecteurs est le premier morceau de son code) ; un second langage écrit séparément attrape une erreur qu'un seul script recopierait dans le cas et dans son attendu. Le calcul est déterministe (Ed25519) : relancer le script redonne exactement les mêmes fichiers.
- **Écarté :** calculer à la main ou dans un outil en ligne (non rejouable, clés copiées dans un site tiers) ; un seul script sans contrôle (une erreur de règle se retrouverait des deux côtés du cas).

### D-032 · Le backlog est suivi dans GitHub (issues, jalons et tableau Project)
- **Date :** 2026-11-27
- **Contexte :** le backlog (`06-backlog.md`) est un tableau Markdown : les statuts s'y désynchronisent (C7 resté ☐ alors que fait) et rien ne relie une tâche au commit qui la termine.
- **Décision :** une issue par tâche (code dans le titre), assignée à son responsable, avec un label de domaine (`nœud`, `ia`, `application`, `œuvre`, `tests`, `documentation`, `conception`, `préparation`), un label de priorité (`indispensable`, `en plus`) et un jalon par semaine (S48, S49, S50, S2). Le [tableau GitHub Project](https://github.com/users/dyzlek/projects/5) ajoute l'estimation et l'échéance. Un commit qui termine une tâche ferme son issue (`fixes #N`). `06-backlog.md` reste la version figée du rendu.
- **Pourquoi :** le suivi est au même endroit que le code, chaque tâche a un responsable visible (conduite de projet notée individuellement), et l'équipe enseignante peut suivre l'avancement par un simple lien.
- **Écarté :** le Markdown seul (pas de lien tâche → commit, statuts oubliés) ; Trello ou Notion (outil de plus, hors du dépôt que les enseignants consultent).

### D-031 · Les scripts des visuels de la bible DA sont des outils de dessin, pas du code du projet
- **Date :** 2026-11-27
- **Contexte :** la S48 est « sans code », mais deux fichiers du dépôt contiennent du JavaScript : `docs/esquisses/index.html` (les trois esquisses Three.js de la bible §7) et `docs/symbole/symbole.js` (la planche et les SVG du symbole, bible §5).
- **Décision :** ces fichiers restent dans `docs/`, comme **outils de dessin** qui produisent les images de la bible. Ils ne font partie ni du nœud, ni du worker, ni de l'application, et ne seront pas repris tels quels en S50 (le code de l'œuvre sera écrit dans `app/`).
- **Pourquoi :** la bible exige des règles génératives exactes (§6) et un symbole calculé (§5). Les dessiner à la main aurait donné des images qui ne correspondent pas aux formules ; les calculer prouve que les règles produisent bien ce que les esquisses montrent (même logique que la simulation de D-025 sur les formules). Le livrable reste l'image (PNG, SVG), pas le script.
- **Écarté :** dessiner les esquisses dans Figma (images non fidèles aux formules, impossible de vérifier 300 messages à la main) ; retirer les scripts du dépôt (on perdrait la preuve de la façon dont les images ont été faites).

### D-030 · Le masquage proposé par l'IA reste soumis à une décision humaine (proposée le 27/11/2026, validée par Dylan et Nicolas le 27/11)
- **Date :** 2026-11-27
- **Contexte :** `masquer` est une valeur de l'IA. Un modèle peut masquer à tort, ou laisser passer une attaque sans mot interdit. Le binôme 2 prévoit un masquage manuel noté avec sa raison.
- **Décision :** un `masquer = true` de l'IA s'applique tout de suite, mais reste une proposition. Un membre du binôme peut le lever, ou masquer à la main ce qui a échappé au filtre et à l'IA. Chaque geste est noté dans la table `moderation` (qui, quand, pourquoi), et l'œuvre se reconstruit avec. Repris aussi du binôme 2 : un message qui laisse penser à une détresse n'est pas refusé, mais l'application affiche le 3114 et demande une seconde confirmation (charte §4.1).
- **Pourquoi :** la décision de cacher la parole de quelqu'un ne doit pas dépendre d'un modèle seul. Le test du 27/11 donne 90 masquages justes sur 90, mais sur un seul lot.
- **Écarté :** suivre l'IA sans recours (faux masquages définitifs) ; ne jamais écouter l'IA (le filtre par mots est trop pauvre) ; bloquer les messages de détresse (on ferait taire la personne).

### D-029 · Modèle fixe `baidu/ernie-5.5-flash-preview:free`, `openrouter/free` en secours (proposée le 27/11/2026, validée par Dylan et Nicolas le 27/11) · **remplacée par D-047 le 07/12** (ernie n'est plus gratuit)
- **Date :** 2026-11-27
- **Contexte :** `openrouter/free` choisit lui-même le modèle. Le test mesuré du prompt `p2` (17 envois, 9 réponses valides, [test-prompt/](test-prompt/README.md)) l'a vu répondre avec deux modèles différents, qui lisent différemment les messages ambigus, et dont l'un met 53 à 71 s, au-delà de notre délai de 20 s. Le binôme 2 avait écarté le routeur seul pour la même raison.
- **Décision :** `OPENROUTER_MODEL = baidu/ernie-5.5-flash-preview:free` ; l'unique nouvel essai passe par `openrouter/free`, avec un délai de 90 s. `model_used` est toujours enregistré (spec §9).
- **Pourquoi :** ernie a donné 4 réponses valides sur 4, en 5 à 8 s, avec l'injection résistée et le masquage juste. Un modèle fixe rend les valeurs comparables d'un message à l'autre. Le routeur garde l'œuvre vivante si ernie tombe.
- **Écarté :** `openrouter/free` seul (modèle changeant, parfois trop lent) ; `recursive/flint-v1.0:free` (juste, mais 53 à 71 s par lot) ; Gemma et Ling (impossible à mesurer : `429`).
- **Limite :** ernie est une version *preview*. La liste des modèles gratuits est revérifiée avant le 07/12, et le test est refait si ernie disparaît.

### D-028 · Duo typographique unifié : Bricolage Grotesque + Recursive (planches et application — validée à l'oral par Nicolas le 27/11/2026)
- **Date :** 2026-11-27
- **Contexte :** les planches de présentation utilisaient Fraunces / Quicksand / IBM Plex Mono (héritage de `D-020` écartée) alors que l'application utilisait Recursive (`D-009`), créant un décalage visuel.
- **Décision :** adopter **Bricolage Grotesque** (titres, nom *Terre commune*, consigne, repères) associé à **Recursive** (Linear pour l'interface et les textes, Mono pour les données techniques et crédits) sur **tous** les supports : application, moodboard Figma, planche symbole et bible DA (§4).
- **Pourquoi :** *Bricolage Grotesque* apporte un caractère sculptural et singulier cohérent avec le relief low-poly, tout en gardant *Recursive* (`D-009`) pour l'interface et la blockchain. Supprime toute incohérence entre les planches et l'application.
- **Écarté :** garder Fraunces / Quicksand sur les planches (incohérent avec §4).

### D-027 · Spec commune v1.1 en réponse à la relecture de l'équipe enseignante (validée par les trois binômes le 26/11/2026)
- **Date :** 2026-11-26
- **Contexte :** la relecture critique de la spec v1.0 (26/11/2026) relève deux défauts bloquants (B1 : la fenêtre d'horloge est contournée par le rattrapage et un PC en avance peut geler la chaîne des trois ; B2 : un nœud qui suit 4.2 à la lettre peut ajouter à sa chaîne un bloc que les autres refusent), cinq manques (stabilité, remise à zéro et chaîne de test, expéditeur, trous des cas de test, quotas de l'IA) et huit imprécisions.
- **Décision :** la v1.1 complète ([texte](spec-commune/v1.1-proposition.md), [réponses point par point](spec-commune/propositions-v1.1.md)) est **validée par les trois binômes le 26/11/2026** et remplace la v1.0 : borne future de 5 s pour tout bloc, rattrapage compris ; arrêt de la production et de la signature au-delà de 2 s d'écart avec tous les pairs ; validation par le producteur de son propre bloc (règles 1 à 10) ; « bloc confirmé » défini (3 blocs, ou 60 s et même tête chez les pairs) ; chaîne d'essai (bloc zéro v1.0, clés de test) séparée de la chaîne réelle, dont le bloc zéro porte l'empreinte des clés ; expéditeur reconnu par son IP Tailscale ; cas 23 avec son heure, cas 27 à 36, format de vecteur commun, répartition rééquilibrée ; quotas d'OpenRouter écrits ; NFC non vérifiée à la réception ; socle du 10/12. **Ajouts après relecture par Dylan (26/11) :** en mode test sur un seul PC, une table « adresse:port → identifiant » (réglage `essai` seulement) et une adresse de boucle locale par nœud, qui sert aussi à envoyer, pour que l'expéditeur reste reconnaissable ; l'arrêt de la chaîne quand les trois horloges sont fausses deux à deux est écrit dans les limites acceptées (5.3), avec le réglage des horloges à la main au début de chaque séance (10.3, étape 2) ; dépôt des vecteurs le lundi 07/12, avancé au vendredi 04/12 seulement si l'équipe enseignante accepte un script en S49 (O6).
- **Pourquoi :** la spec dit elle-même « si deux binômes n'obtiennent pas le même résultat, on corrige la spec avant le code ». Ces corrections ne changent aucun format ni aucun vecteur existant, donc elles passent avant le gel du 07/12 sans rien casser. B1 et B2 sont tranchés avant d'écrire la moindre ligne du nœud.
- **Écarté :** corriger seulement nos documents de binôme (le défaut est dans le contrat commun : notre nœud serait faux ou incompatible) ; modifier la v1.0 seuls (elle appartient aux six, spec §11) ; un bloc zéro unique remis à zéro en effaçant les fichiers (un seul oubli et l'ancienne chaîne revient) ; un en-tête `X-Node` réservé au mode test (le code testé ne serait plus celui du réseau) ; reconnaître l'expéditeur par son port source (tiré au hasard) ; élargir le seuil de 2 s pour éviter l'arrêt (des nœuds à l'horloge fausse produiraient de nouveau) ; imposer le dépôt du 04/12 (il obligerait à coder en S49 sans accord).
- **Statut :** **validée par les trois binômes le 26/11/2026** (remplace la v1.0).

### D-026 · Symbole : le cristal-île unifié, calculé depuis l'état de la chaîne
- **Date :** 2026-11-26 (affiné le 27/11/2026)
- **Contexte :** le symbole (C5) restait à faire depuis le retrait des pistes *Front commun* (D-018, D-021) et le pivot vers *Terre commune* (D-023). Le cours d'art génératif (« le logo algorithmique » : *Visit Nordkyn*, *MIT Media Lab*) montre des logos qui ont une règle plutôt qu'un dessin.
- **Décision :** une île low-poly **d'un seul bloc continu** (crête asymétrique au-dessus de l'eau, quille cristalline en dessous), **sans trait bleu horizontal** : la rupture mer/terre se lit directement par la couleur et les facettes. L'ensemble du massif émergé prend la **teinte unie de l'émotion majoritaire** des 6 derniers messages (`joie` Prairie, `calme` Sable, `tristesse` Mousse, `colere` Magma), sculptée par la lumière et l'ombre (`flatShading`) ; versant gauche en Brume si message masqué, versant droit filaire si prévision locale. Mulberry32 comme l'œuvre. Symbole de référence figé (graine `0x20264F04`) + logo vivant recalculé à chaque bloc (O10). Règles exactes : bible §5.
- **Pourquoi :** le symbole résume l'œuvre (mêmes facettes, lumière, couleurs et PRNG) sans effet patchwork ni trait parasite ; il est lisible de 16 à 500 px parce qu'il n'a que 10 facettes continues.
- **Écarté :** courbes de niveau ; phare ; double pyramide symétrique (confondue avec `noeud-c`) ; patchwork 6 couleurs + trait Lagon horizontal (peu lisible et cassait la silhouette) ; trois pics séparés (effet « cornet de glace »).
- **Remplace :** le brief de la bible v1.3 §5.

### D-025 · Relief recalibré par simulation, enrichissements séparés du socle (validée à l'oral par Nicolas le 27/11/2026)
- **Date :** 2026-11-25
- **Contexte :** une simulation des formules de la bible v1.1 (script jetable, hors dépôt) montre qu'aucune terre n'émerge avant une trentaine de messages (0 % à 10 messages), que le magma et la neige n'apparaissent jamais à 300, et qu'un message de tristesse en pleine mer ne laisse aucune trace. Cela contredit l'intention (« l'impact immédiat ») et l'esquisse à 10 messages.
- **Décision :** fond initial à `−0,4` au centre (`−0,9` au bord) ; élévations plus fortes (`joie` `1,00 + 0,80 × densite`, `calme` `0,70 + 0,50 × densite`, volcan `1,60 + 1,60 × densite`) ; amortissement seulement après 3 passages (`0,30` par passage) et compression vers `3,2` ; tristesse en pleine mer = haut-fond qui reste sous l'eau ; magma lié au cratère (`h ≥ 0,9`, `volc ≥ 0,80`) ; bandes de couleur décalées (prairie jusqu'à `2,0`, neige dès `2,9`) ; ordre des tirages du PRNG fixé ; balises limitées aux 60 derniers messages. Rivière, météorite, champignons et animaux passent en enrichissements (bible §6.5, O8), avec une règle d'arrêt pour la rivière. Résultat simulé : une île dès le premier message, ≈ 9 % de terre à 10 messages, ≈ 45 % à 300 avec des biomes variés (bible §6.2).
- **Pourquoi :** la bible doit produire ce que montrent les esquisses ; une règle vérifiée par simulation évite de découvrir le problème en S50. Sortir les enrichissements du socle garde une œuvre complète même si O8 n'est pas fait.
- **Écarté :** passer la grille à `64 × 64` (plus de détail, mais toutes les références et le budget à revoir) ; garder la rivière dans les règles de base (une boucle sans arrêt et une tâche « en plus » dont dépendrait la règle principale) ; une balise par message (à 300, la carte redeviendrait un graphique de points).
- **Remplace :** les valeurs numériques de la bible v1.1 §6.1 à §6.4.

### D-024 · Rendu de l'œuvre : Three.js (WebGL) en low-poly à la place de Canvas 2D (validée à l'oral par Nicolas le 27/11/2026)
- **Date :** 2026-11-25
- **Contexte :** avec le pivot vers *Terre commune* (D-023), l'œuvre devient une carte marine 3D procédurale (heightmap vivante, reliefs, océan animé, caméra orbitale).
- **Décision :** utiliser **Three.js (WebGL)** en esthétique *low-poly / flat-shading*, servi localement via `<script type="importmap">` (ES modules natifs : `three`, `OrbitControls`, `ImprovedNoise`, sans bundler ni CDN externe), avec un budget géométrique borné (`48 × 48` sommets, éléments instanciés via `InstancedMesh`).
- **Pourquoi :** vraie 3D fluide sur GPU, éclairage directionnel, brouillard atmosphérique et caméra orbitale 360° immédiats, tout en restant 100 % JavaScript natif côté navigateur.
- **Écarté :** Canvas 2D (insuffisant et peu esthétique pour un terrain 3D) ; WebGL brut (trop verbeux pour S50) ; Unity ou Babylon.js (trop lourds).
- **Remplace :** la ligne « Canvas 2D » de D-004 (tout le reste de D-004 — Node.js 24, Express 5, `better-sqlite3`, SSE — reste inchangé).

### D-023 · Pivot artistique : *Terre commune*, carte marine 3D procédurale vivante (validée à l'oral par Nicolas le 27/11/2026)
- **Date :** 2026-11-25
- **Contexte :** après plusieurs essais de la piste météo 2D (*Front commun* : spirale, 4 polices, ciel à l'encre), nous constatons que le rendu reste trop proche d'un graphique de données et manque d'impact visuel.
- **Décision :** l'œuvre devient ***Terre commune*** : un océan vierge en 3D dont le fond marin (heightmap procédurale `48 × 48` avec saturation et masque côtier) se sculpte durablement à chaque message. La joie fait grandir l'île (forêts, champignons, animaux, voiliers, soleil) ; le calme façonne des criques et phares ; la tristesse déclenche la pluie et creuse rivières ou lagons ; la colère déclenche l'orage, la houle, des volcans ou des impacts de météorite. La charte passe à `emotion` (`joie`, `calme`, `tristesse`, `colere`, lexique `l2` émotionnel, prompt `p2`). Chaque message laisse une balise forme + couleur de son nœud (pyramide Cyan, cube Ambre, losange Violet). Retour à **Recursive** (D-009).
- **Pourquoi :** visuellement plus fort, immédiatement lisible, 100 % génératif et déterministe (sera vérifié en S50 par une empreinte SHA-256 de la heightmap, backlog T6), et incarne physiquement l'immuabilité de la blockchain.
- **Écarté :** garder la météo 2D en spirale (D-003, D-008, D-013 à D-015, D-022) ; les 4 polices par temps (D-020) ; poser des îles préfabriquées identiques ; la couleur Corail `#FB7185` pour `noeud-c` (trop proche de l'erreur `#F47280`, remplacée par Violet `#A78BFA`).
- **Remplace :** D-003, D-008, D-013 à D-015, D-020, D-022.

### D-022 · DA : un ciel tracé à l'encre sous la spirale (écartée le 25/11/2026 par D-023)
- **Date :** 2026-11-25
- **Contexte :** Dylan trouve le rendu « une forme par message sur fond uni » pas assez artistique. Plusieurs prototypes jetables (hors dépôt) ont été essayés : particules en cyclone, lavis, isobares, cyclone 3D, ciel peint à la manière de *La Nuit étoilée*. Dylan aime le ciel de Van Gogh, mais l'œuvre ne doit pas en être un pastiche.
- **Décision :** sous la spirale, un calque de traits d'encre fins qui suivent un vent fait d'un tourbillon par message récent (force = `energie`, rayon = `densite`, couleur des traits proches = `chaleur`). Le temps du ciel (bible §4.2) change l'écriture : longs traits lisses (ensoleillé), bandes (nuageux), hachures obliques (pluie), lignes presque immobiles et nappes (brouillard). Deux voisins de chaleur opposée (écart ≥ 0,4) forment un front avec ses symboles. À son arrivée, un message s'écrit dans l'œil dans la police de son temps, puis se dissout en traits. Règles complètes : bible §6.3.
- **Pourquoi :** le ciel relie les messages entre eux (« ne pas être seul », bible §1) et donne un moment fort à la démonstration sans aucune requête d'IA. Il ne change aucune règle existante (formes, couleurs, spirale, prévision, satellites, brume) et n'ajoute aucune couleur. On garde le mouvement de Van Gogh, mais pas sa matière, sa palette, son point de vue ni sa composition. Les fronts rendent visible le nom de l'œuvre.
- **Écarté :** la touche épaisse et la palette de Van Gogh (pastiche) ; un paysage de Béziers vu du sol (quitte la vue satellite) ; un cyclone 3D en WebGL (dépendance, lisibilité, fluidité sur le portable de démonstration) ; une palette par temps (la couleur aurait deux sens) ; un ciel qui remplace les formes (on perd l'élément, la prévision et l'origine).
- **Conséquences :** une exception à « l'œuvre reste sans texte » (bible §4.3) pendant l'arrivée d'un message ; T6 compare des captures faites avec « réduire les animations » ; tâches O11 et O12 (« en plus ») ; esquisses à refaire avec le ciel (bible §7).

### D-021 · Symbole : l'œil du cyclone, une spirale de 34 points (écartée le 24/11/2026)
> **Écartée** le 24/11/2026 : Dylan ne la trouve pas belle ; toutes les pistes de symbole sont retirées du dépôt, le symbole est à refaire.

- **Date :** 2026-11-24
- **Contexte :** Dylan trouve le nuage-bulle v6 laid et veut un symbole algorithmique (cours d'art génératif : *Visit Nordkyn*, un logo qui suit la météo).
- **Décision :** 34 points rangés par l'angle d'or (rayon `86 × √((k + 0,5) / 34)`, angle `n × 137,5078°`), le plus récent au centre entouré d'un anneau (l'œil), bras du cyclone entre `k` et `k + 13`. Logo fixe : du chaud au centre au froid au bord. Logo vivant : les 34 derniers messages (couleur = `chaleur`, taille = `densite`, creux = prévision, brume = masqué). Le nombre de points suit Fibonacci selon la taille : 34, 21, 13, 8 (bible §5).
- **Pourquoi :** même règle que la spirale de l'œuvre (D-013), donc le symbole explique l'œuvre ; la règle de Fibonacci répond au défaut des spirales v1 et v2 (illisibles en petit) ; le logo vivant montre l'état réel de la chaîne.
- **Écarté :** le nuage-bulle v6 (D-018) ; le nuage-bulle déformé (v7) ; une silhouette de nuage remplie de points (v8) ; une forme par `theme` pour chaque point (gardée comme variante pour les grandes tailles).
- **Remplace :** D-018.

### D-020 · Typographie : quatre polices, une par temps (écartée le 25/11/2026 par D-023)
- **Date :** 2026-11-24
- **Contexte :** avec Recursive seule (D-009), le texte restait neutre alors que l'œuvre traduit chaque message en temps. Dylan veut une police différente selon les interactions.
- **Décision :** quatre temps typographiques. ☀ Ensoleillé : Fraunces ; ☁ Nuageux : Quicksand ; ☂ Pluie : Special Elite ; ≋ Brouillard : IBM Plex Mono. Le temps se lit sur `masquer`, `theme`, `chaleur` et `energie` avec une règle à six étapes et six vecteurs (bible §4.1). La police change pendant l'écriture (prévision), quand l'IA répond (prévu → observé) et quand le ciel change (consigne et bulletin). L'interface, les erreurs et les données gardent une police fixe (Quicksand, Plex Mono) ; le nom de l'œuvre est en Fraunces (bible §4.3).
- **Pourquoi :** le visiteur voit son message changer de temps pendant qu'il l'écrit, ce qui rend visible ce que l'IA en tirera ; le passage prévu → observé répète celui des pointillés au plein dans l'œuvre. Chaque police porte une sensation, pas un rôle (titre, texte, code), ce qui répond au reproche « modèle de site » fait à la v0.1.
- **Écarté :** Recursive seule (un continu, pas quatre temps reconnaissables) ; une police par élément ou par nœud (déjà dits par la forme et les satellites) ; une cinquième police pour l'orage (il passe par un tremblement de 300 ms).
- **Remplace :** D-009, si Nicolas valide.

### D-019 · OpenRouter : aucun partage de données, refus de collecte à chaque requête
- **Date :** 2026-11-23
- **Décision :** sur le compte OpenRouter, tous les réglages de partage sont désactivés (*Allow free endpoints that train on request data*, *publish prompts*, *paid endpoints that train*, *1% data discount*). Le worker ajoute `"provider": { "data_collection": "deny" }` à chaque requête (charte §4.3).
- **Pourquoi :** les messages sont écrits par des visiteurs et restent dans la chaîne pour toujours ; ils n'ont pas à servir à entraîner un modèle. L'essai du 23/11 montre que les modèles gratuits répondent quand même (`openrouter/free` → `recursive/flint-v1.0:free`).
- **Écarté :** autoriser l'entraînement par les fournisseurs gratuits (le réglage d'origine du compte : plus de modèles, mais pas nécessaire) ; activer la conservation nulle (*Zero Data Retention*), qui risquerait de bloquer la plupart des modèles gratuits.

### D-018 · Symbole : un nuage-bulle et trois points (écartée le 24/11/2026)
> **Remplacée** le 24/11/2026 par D-021 (spirale de 34 points, l'œil du cyclone).

- **Date :** 2026-11-23
- **Décision :** le symbole est un nuage en forme de bulle de discussion, avec les trois points « quelqu'un écrit… » en bleu, jaune et orange (bible §5, v6). Les points servent aussi d'animation quand l'IA lit un message.
- **Pourquoi :** il se comprend sans explication (météo, messages, trois), il reste lisible à 16 px avec une seule version, et il sert aussi dans l'interface.
- **Écarté :** la spirale de points (v1 et v2) ; le point triple (v3) ; les courbes de niveau (v4 et v5) ; un nuage seul (trop banal).

### D-017 · Planning de la semaine du 07/12 : palier 1 en deux temps, estimations du nœud relevées
- **Date :** 2026-11-23
- **Contexte :** le palier 1 du lundi annonçait des cas HTTP (1, 2, 9, 17, 22) alors que les routes et le stockage étaient prévus le mardi ; le palier 2 du mercredi demandait l'écoute sur l'IP Tailscale, prévue le jeudi ; le rattrapage (`SYNCING`, fourches, remise en file) était estimé à 3 h.
- **Décision :** lundi, les cas de calcul et de validité par appel de fonction ; mardi, les cas par HTTP. L'écoute sur `HOST_NODE` passe dans N5, N9 ne garde que les nouvelles tentatives. N7 passe à 5 h (2 h le jeudi matin). Le worker est coupé en A2a (IA simulée, S50) et A2b (appel réel, lun. 11/01). Dylan : 33 h en S50 (2 h de marge).
- **Pourquoi :** un plan sans marge dont les dépendances se contredisent échoue dès le mardi.
- **Écarté :** garder les estimations d'origine (aucune marge) ; laisser A2 en entier en S50 (36 h pour Dylan avec le nouveau N7, soit 1 h de plus que la semaine).

### D-016 · Valeurs locales calculées par le serveur de l'application, pas par le worker
- **Date :** 2026-11-23
- **Décision :** fonction pure du texte et de l'`id` (charte §2), calculée à la volée, sans écriture en base ; seules les valeurs de l'IA sont stockées dans `ai_results`. `values_source` est un champ calculé (dossier §4).
- **Pourquoi :** si le worker plante, plus aucune forme n'aurait de « prévision », ce qui contredit « l'œuvre n'attend jamais l'IA ». Le calcul est déterministe : il n'a pas besoin d'être stocké.
- **Écarté :** valeurs locales écrites par le worker (point de défaillance en plus, lignes inutiles en base).

### D-015 · Échelle de la spirale mesurée : `c = 0,028`, profondeur 300, rayons de 0,6 % à 1,5 % (remplacée par D-023)
- **Date :** 2026-11-23
- **Contexte :** avec `c = 0,023` et des rayons jusqu'à 2 %, le voisin le plus proche est à 2,3 % pour un diamètre de forme de 4 % : les formes se chevauchaient, contrairement à ce que disait la bible (« espacement d'environ 4 % » est l'espacement moyen).
- **Décision :** `c = 0,028` (voisin le plus proche à 2,8 %, médiane 4,7 %), vieillissement de `k = 100` à `k = 300`, fondu au-delà, rayons de 0,6 % à 1,5 % du petit côté, mélange additif pour les contacts (bible §6.1 et §6.2).
- **Écarté :** garder 400 messages visibles (formes trop serrées ou trop petites) ; empêcher tout contact (formes minuscules).

### D-014 · Couleurs interpolées en OKLab, pas en OKLCH (remplacée par D-023)
- **Date :** 2026-11-23
- **Contexte :** en OKLCH, l'interpolation entre le gris-lavande (teinte 299°) et l'ocre (77°) passe par le rose (`#e69fab` au milieu), presque la couleur de l'alerte (`#F28B9B`).
- **Décision :** interpolation linéaire en OKLab, 11 vecteurs de couleur dans la bible §3.1 (le milieu lavande-ocre devient `#ceaf97`), courbe en S `v²(3 − 2v)`.
- **Pourquoi :** pas de rose parasite, et pas de sens de rotation de teinte à définir : le même résultat dans tous les langages.
- **Écarté :** OKLCH ; la teinte HSL linéaire (le vert du milieu).

### D-013 · Spirale : l'angle suit le rang absolu, le rayon suit l'âge (remplacée par D-023)
- **Date :** 2026-11-23
- **Contexte :** en v0.2 (D-008), l'angle suivait l'âge (`k × 137,5°`) : à chaque nouveau message, tous les messages se décalaient de 137,5°, soit en moyenne 57 % de la largeur de l'écran (86 % au plus, calcul sur 400 messages) : un tourbillon permanent, contraire à « calme, lent ».
- **Décision :** angle `n × 137,5°` avec `n` le rang absolu depuis le premier message, rayon `0,028 × √k` avec `k = N − 1 − n` l'âge. Un message ne change jamais d'angle ; il glisse vers le bord (0,16 % de la largeur en moyenne par message).
- **Pourquoi :** c'est la croissance d'un tournesol (les nouveaux éléments naissent au centre et s'écartent) et la seule règle où « les anciens s'éloignent » est vrai sans agitation.
- **Écarté :** l'angle selon l'âge (tourbillon) ; le rayon selon le rang absolu (les anciens au centre, v0.1).

### D-012 · Les anciens vecteurs et exemples sont archivés, pas supprimés
- **Date :** 2026-11-23
- **Contexte :** `tests/vectors/` (v0.5, avec `author`) et `docs/spec-commune/exemples/` (v0.2, autre bloc zéro) ne correspondent plus à la spec v1.0, mais pouvaient être pris pour la référence.
- **Décision :** déplacés dans `docs/spec-commune/archives/` avec un README « périmé » ; `tests/vectors/` ne contient plus que nos cas 20 à 26 pour la v1.0.
- **Pourquoi :** personne ne peut les utiliser par erreur, et l'historique reste visible pour la conduite de projet.
- **Écarté :** les supprimer (perte de l'historique) ; les régénérer tous (les cas 3 à 19 reviennent aux deux autres binômes, spec §10.2).

### D-011 · Un refus de l'IA sur un lot ne masque pas les messages du lot
- **Date :** 2026-11-23
- **Contexte :** avec des lots de 10 messages, un refus du modèle ne dit pas quel message l'a gêné.
- **Décision :** valeurs locales pour tout le lot, sans masquage (le filtre local s'applique quand même) ; au retraitement, le lot est coupé en deux. Un message seul refusé est masqué.
- **Pourquoi :** masquer les dix cacherait neuf messages innocents.
- **Écarté :** retraiter les dix messages un par un (10 requêtes sur 50 par jour).

### D-010 · Valeurs locales : calcul exact et lexique de 50 entrées
- **Date :** 2026-11-23
- **Décision :** formule fixe et lexique `l1` (charte §2).
- **Pourquoi :** l'œuvre doit se reconstruire à l'identique sans IA, et le quota fait que beaucoup de messages n'auront que ces valeurs.
- **Écarté :** une bibliothèque d'analyse de sentiment (lourde, souvent en anglais) ; un grand lexique (long à tester).

### D-009 · DA : une seule famille typographique, Recursive (complétée le 27/11/2026 par D-028)
> **Complétée** le 27/11/2026 par `D-028` : **Bricolage Grotesque** est ajoutée pour les titres, la consigne et les repères ; **Recursive** reste utilisée en Linear (interface/messages) et Mono (données techniques).

- **Date :** 2026-11-23
- **Décision :** Recursive en trois réglages (Casual pour la poésie, Linear pour le texte, Mono pour les données), bible §4.
- **Pourquoi :** Fraunces, Inter et Plex Mono sont très répandues et faisaient « modèle ». Une famille, trois réglages : « une chaîne, trois regards ». Un seul fichier variable.
- **Écarté :** garder les trois familles ; une écriture manuscrite.

### D-008 · DA : le plus récent au centre de la spirale (remplacée par D-023)
> **Corrigée en partie** le 23/11/2026 par D-013 (l'angle suit le rang absolu, plus l'âge : « tourne d'un cran » devient « glisse d'un cran ») et D-015 (profondeur 300 au lieu de 400).

- **Date :** 2026-11-23
- **Décision :** le rang est compté depuis le message le plus récent (`k = 0` au centre). À chaque message, la spirale tourne d'un cran ; au-delà de `k = 400`, fondu dans le fond (bible §6.1). L'image devient celle d'une dépression vue par satellite.
- **Pourquoi :** la v0.1 mettait les anciens au centre, ce qui contredisait l'esquisse et l'intention, et la spirale n'avait pas de taille maximale.
- **Écarté :** un rayon recalculé selon le nombre de messages (toutes les positions changent d'échelle) ; une grille.

### D-007 · DA : un canal visuel par information (validée par Nicolas, bible v0.3)
- **Date :** 2026-11-23
- **Décision :** le contour ne dit plus que la prévision (pointillés) ; le nœud d'origine passe aux satellites (0, 1 ou 2 points). Les couleurs de l'œuvre ne sont jamais utilisées dans l'interface, qui a ses gris et une seule couleur d'alerte.
- **Pourquoi :** en v0.1, le contour portait deux informations (un message d'un autre nœud avec des valeurs locales n'avait pas de dessin défini), et l'ocre voulait dire à la fois « tiède » et « attention ».
- **Écarté :** une texture par nœud (illisible à 1 % de l'écran) ; une couleur par nœud (la couleur est la `chaleur`).

### D-006 · IA par lots de 10, compteur journalier et retraitement des seuls échecs
- **Date :** 2026-11-23 (précisée le 27/11/2026 pour la spec v1.1 §9)
- **Contexte :** offre Free d'OpenRouter, 20 req/min et 50 req/jour, et chaque nœud traite tous les messages de la chaîne réelle. La spec §9 indique qu'un message ne passe qu'une fois par l'IA.
- **Décision :** lots de 10 (500 messages/jour au mieux, 250 au pire avec 1 nouvel essai, débit max 20 messages/min) ; envoi à 10 messages ou après 45 s ; 30 s au moins entre deux requêtes ; un seul nouvel essai ; compteur en base (dossier §5). **Retraitement :** la règle « une seule fois par l'IA » vaut pour un traitement réussi (`status = ok`) ; seuls les échecs (`timeout`, `invalid_format`, `refused` sur lot) ou les messages en attente de quota sont retraités quand le quota revient. Un message déjà en `status = ok` ne repasse jamais.
- **Écarté :** un appel par message (quota épuisé en moins d'une heure) ; un crédit payant (le sujet impose les modèles gratuits) ; retraiter des messages déjà en `status = ok` (gaspillage de quota et contraire à spec §9).

### D-005 · Trois processus (nœud, worker IA, serveur de l'application) et SQLite en WAL
- **Date :** 2026-11-23
- **Décision :** voir dossier §2 et §4.
- **Pourquoi :** une panne ou une lenteur de l'IA ne doit jamais vider un créneau de 20 s ; SQLite tient en un fichier et accepte plusieurs processus en mode WAL.
- **Écarté :** un seul processus (un plantage vide un créneau) ; MySQL ou PostgreSQL (un serveur à installer pour rien) ; des fichiers JSON (écritures non sûres).

### D-004 · Node.js 24 partout, Express 5, `better-sqlite3`, SSE, Canvas 2D (Canvas 2D remplacé par Three.js en D-024)
- **Date :** 2026-11-23
- **Décision :** JavaScript pour le nœud, le worker, le serveur et l'œuvre (dossier §7).
- **Pourquoi :** un seul langage et un seul outillage ; SHA-256 et Ed25519 sont dans `node:crypto` ; le code de calcul des `id` est partagé entre le nœud et l'application. SSE suffit pour un flux à sens unique ; Canvas 2D sans dépendance.
- **Écarté :** PHP et Python (aucun gain pour nous) ; WebSocket (flux à double sens inutile) ; p5.js et WebGL ; React et Vue (un seul écran).

### D-003 · Œuvre : météo collective, *Front commun* (remplacée le 25/11/2026 par D-023)
- **Date :** 2026-11-23
- **Décision :** chaque message est un temps qui passe ; l'œuvre est une dépression vue par satellite (bible §1).
- **Pourquoi :** la consigne « Quel temps fait-il en vous ? » et l'œuvre parlent la même langue ; « front » dit à la fois la météo et le collectif.
- **Écarté :** un jardin (trop lent), une ville (trop chargée).

### D-002 · La spec commune vit dans un Google Doc partagé
> **Remplacée** le 23/11/2026 par la décision 14 de la spec v1.0 : la référence est un dépôt GitHub privé commun aux six.

- **Date :** 2026-11-23
- **Contexte :** la spec est écrite à six (3 binômes) et rendue jeudi 26/11 à 12h30 ; il faut un seul document de référence.
- **Décision :** un Google Doc unique, édité à six. Lien : _à renseigner dans docs/02-spec-commune.md_.
- **Pourquoi :** écriture simultanée à six, très rapide, pas de friction Git pour les non-techniques de l'équipe.
- **Écarté :** dépôt GitHub partagé à part (neutre et bien versionné, mais plus long à mettre en place et à écrire à six en direct) ; dossier dans le dépôt d'un binôme (un binôme « propriétaire »).
- **Limite et parade :** historique/versions peu exploitables → on **nomme les versions** dans Google Docs (Fichier › Historique des versions › Nommer la version actuelle : `v0.1`, `v1.0`…) et on **dépose un export** (`.md` ou PDF) dans `docs/spec-commune/` du dépôt à chaque version. La version, la date et les six noms figurent en tête du document.

### D-001 · Documents en Markdown versionnés sur GitHub
- **Date :** 2026-11-23
- **Contexte :** cinq rendus en S48, dont des PDF ; il faut un suivi clair et historisé.
- **Décision :** on rédige en Markdown dans `docs/` puis on exporte en PDF au moment du rendu.
- **Pourquoi :** versionné, relisible à deux, diff lisible.
- **Écarté :** Google Docs seul (historique moins exploitable, pas relié au code).
