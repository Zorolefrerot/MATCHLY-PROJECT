# AI CIVILIZATION 3D — Refonte indépendante

**Document créé le 28 décembre 2026 — version 0.2, choix validés et première tranche développée.**

## 1. Décision de départ et état réel

À la demande du propriétaire, le nouveau jeu sera réécrit depuis zéro. Le cahier des charges comprend le jeu principal, le mode Dieu et le système d’inventaires réels. Aucun de ces trois ensembles n’est optionnel dans la cible finale.

La réécriture ne signifie pas supprimer les autres applications du dépôt. Le nouvel espace proposé est `ai-civilization/`, indépendant de `civilization/`, `game/`, `terrain/`, ShopFlow et des autres projets. Aucun basculement de production ni changement Render ne doit être effectué avant validation d’une version de remplacement.

**État de livraison :** nouveau jeu Web indépendant dans `ai-civilization/`, avec noyau de simulation, rendu 3D et première boucle récolte–transport–construction. Les étapes finales ne sont pas terminées. Aucun modèle externe connecté, APK ou EXE n’est annoncé prêt. Voir le [README du nouveau jeu](../ai-civilization/README.md) pour les fonctionnalités exactes et les limites connues.

Les descriptions ci-dessous constituent l’architecture cible. Elles ne signifient pas que tous les systèmes décrits sont déjà implémentés.

### Constat de coexistence, non audit exhaustif de l’ancien jeu

Fichiers consultés : `package.json`, `README.md`, `civilization/package.json`, `civilization/render.yaml`, début de `civilization/server.mjs`, arborescence du dépôt.

- Le dépôt contient plusieurs applications indépendantes. Les commandes de construction racine concernent surtout ShopFlow.
- L’ancien jeu contient des fichiers Three.js, un serveur HTTP Node et un projet Android Capacitor.
- Son serveur propose une fonction de décision avec un seul fournisseur Gemini et un secours à règles. Cela ne constitue pas quatre fournisseurs indépendants.
- Le modèle IA nommé dans l’ancien code n’a pas été vérifié auprès du fournisseur ; ne pas le reprendre comme modèle garanti disponible.
- Les sauvegardes serveur inspectées utilisent une `Map` en mémoire. Elles ne survivent pas au redémarrage du processus. Les commentaires évoquent IndexedDB, dont le fonctionnement client n’a pas été vérifié ici.
- Le fichier Render du sous-projet référence une ancienne branche. Aucun fichier de déploiement n’a été changé.
- L’URL de production n’a pas été fournie : pas de mesure du site en ligne, de son matériel, de sa facturation ou de ses performances.

L’ancien code ne sert donc ni de fondation ni de preuve que les exigences du nouveau jeu seraient remplies.

## 2. Produit et périmètre

Un monde autonome, observable et modifiable, avec quatre civilisations initialement éloignées, chacune composée de 25 personnes dont son chef. Les 100 identités initiales sont permanentes et uniques. Les morts restent dans la chronique ; une résurrection restaure la même identité. Les naissances et nouvelles apparitions sont des extensions explicitement activées, pas une augmentation cachée de la population initiale.

Le joueur est observateur ou administrateur divin, jamais obligé d’incarner un membre. La simulation doit continuer à fonctionner sans fournisseur IA externe. Elle ne doit jamais présenter une heuristique locale comme une connexion à Gemini, ChatGPT, Grok ou Claude.

### Principes non négociables

1. Une source de vérité pour chaque quantité, entité, construction et événement.
2. Simulation indépendante du rendu et de la fréquence d’écran.
3. Pas d’appel à un modèle pour les pas, animations ou actions élémentaires.
4. Chaque commande divine modifie réellement le monde et laisse une trace.
5. Pas de fonctionnalité déclarée terminée sans test adapté.
6. Aucun abonnement, provisionnement cloud ou déploiement payant automatique.
7. Les recommandations graphiques, de coût et de performance restent des objectifs jusqu’à mesure.
8. Pas de prétendues pensées privées : seulement objectifs, décisions et résumés opérationnels publics.

## 3. Choix validés avant programmation

Les réponses au QCM ont été reçues :

- **Web d’abord**, base TypeScript/Three.js.
- **Quatre modèles ouverts distincts** à terme ; secours heuristique local visible pendant le développement.
- **Pause et reprise sauvegardée** en l’absence, sans serveur permanent.
- **3D stylisée détaillée**, compatible avec une optimisation mobile progressive.

Les quatre sujets de cadrage étaient :

- priorité Web/Android/Windows et moteur ;
- nécessité des quatre fournisseurs officiels dès le départ ou acceptation d’un mode local clairement identifié ;
- comportement attendu navigateur fermé et budget serveur ;
- direction artistique et disponibilité des quatre références de personnages.

**Trajectoire retenue : Web d’abord, simulation locale autonome, rendu 3D stylisé, sauvegardes locales exportables, puis services d’inférence et applications.** Cela réduit les dépendances initiales sans éliminer les fonctionnalités finales. Les quatre services propriétaires ne sont pas supposés connectés sous le seul prétexte que les clans portent leurs noms.

## 4. Architecture proposée si la voie Web est retenue

### Technologies et séparation

- TypeScript strict pour le noyau et les interfaces de données.
- Vite pour construire le client ; Three.js pour le rendu, sans réutilisation du code de l’ancien jeu.
- Interface HTML/CSS accessible, séparée de la scène et adaptée aux écrans tactiles.
- Web Worker pour exécuter la simulation locale hors du fil de rendu.
- Node pour la passerelle stratégique et, si retenu, la simulation distante autoritaire.
- Schémas de validation à toutes les frontières : commandes, sauvegardes, réseau, réponses IA.
- Tests unitaires et d’intégration du noyau sans WebGL ; tests navigateur pour la vraie interaction.
- Capacitor envisagé pour Android ; Electron ou Tauri à comparer pour Windows après mesure du client. Aucun emballage n’est une garantie de performance.

Si la priorité devient le natif, Godot et ses contraintes d’export Web devront être comparés avant de figer cette pile. Ne pas développer simultanément deux moteurs de rendu.

### Arborescence cible, non encore créée

```text
ai-civilization/
  apps/web/                   # scène, interface, commandes clavier/tactile
  apps/server/                # accès distant, autorisation, passerelle IA
  packages/core/              # temps, identités, commandes et état du monde
  packages/world/             # chunks, biomes, eau, ressources, modifications
  packages/agents/            # besoins, tâches, navigation, compétences
  packages/civilizations/     # chefs, projets, progression et territoires
  packages/economy/           # inventaires, réservations et transactions
  packages/construction/      # plans, transport, étapes et dégâts
  packages/society/           # relations, dialogues contextuels et mémoire
  packages/conflict/          # contacts, diplomatie, combat et paix
  packages/ecology/           # végétation, faune et climat
  packages/strategy/          # observation limitée, décisions et secours
  packages/persistence/       # snapshots, migrations et reprise
  packages/protocol/         # schémas et messages partagés
  tests/                      # scénarios de bout en bout et performances
  assets/                     # sources autorisées, licences et versions légères
  docs/                       # décisions d’architecture et preuves de validation
```

### Flux d’exécution

```text
Interface → commande validée → simulation autoritaire → événements
                                         ↓                ↓
                                 sauvegarde locale     rendu + tableaux
                                         ↑
                              décision stratégique validée
                                         ↑
                         observation autorisée d’un seul clan
```

Un monde a une autorité unique : Worker local OU processus serveur. Pas de simulation concurrente du même monde par les deux côtés. Le passage de l’un à l’autre exige une sauvegarde cohérente et un transfert explicite d’autorité.

### Temps, reproductibilité et charge

Pas de temps fixe pour le noyau, interpolation pour le rendu. Générateur pseudo-aléatoire de simulation initialisé par graine et état sauvegardé. Ordre stable des systèmes ; tests de répétabilité sur une même version. Les réponses IA externes sont enregistrées comme commandes : elles ne sont pas reproductibles à partir de la seule graine.

Vitesses accélérées limitées par le budget de calcul. Afficher le temps réellement simulé, ne pas laisser croire qu’un multiplicateur élevé est tenu s’il ne l’est pas. La caméra fonctionne même lorsque le noyau est en pause.

## 5. Monde et environnement modifiable

Monde borné mais extensible par coordonnées de chunks, plutôt que promesse immédiate d’un univers infini. Génération par graine, chargement des zones visibles et simulation des zones actives. Les quatre implantations doivent respecter une distance minimale et posséder un accès initial viable à l’eau et aux ressources essentielles.

Terrain hybride à prototyper : surface par chunks avec niveaux de détail, volumes creusables dans les zones modifiées et souterraines. Les cavernes exigent une vraie géométrie volumétrique et une navigation adaptée ; un simple plan de hauteur ne suffit pas. Faire un test technique de raccordement surface/volumes avant de généraliser cette solution.

Biomes cibles : plaines, forêts, montagnes, collines, déserts, rochers, terres fertiles ; hydrologie : sources, rivières, lacs et océans ; sous-sol : grottes, cavernes et minerais.

Sauvegarder les différences par rapport à la génération, pas seulement la graine : arbres coupés/plantés, gisements épuisés, terrain creusé, bâtiments et interventions divines. Une mise à jour du générateur ne doit pas réécrire silencieusement un monde existant : sa version est conservée.

La navigation doit tenir compte des pentes, obstacles, eaux, passages et modifications du terrain. Une tâche inaccessible est annulée ou replanifiée, jamais téléportée discrètement.

## 6. Personnages, survie et travail réel

Chaque personnage possède un identifiant immuable, un nom officiel, un clan, une apparence paramétrée, une personnalité, des compétences, des besoins, un inventaire, des relations, des souvenirs significatifs et une tâche courante.

Statistiques : santé, faim, soif, énergie, force, intelligence pratique, construction, récolte, combat, vitesse, expérience, émotion et loyauté. Fixer explicitement la convention : faim et soif augmentent avec le manque ; santé et énergie diminuent avec l’épuisement.

Décision locale par utilité et machine à états : urgences vitales > sécurité > ordres du clan > préférences et activité sociale. Les compétences affectent la durée et la qualité du travail ; les blessures et l’épuisement affectent la mobilité et l’efficacité.

Exemple de récolte : choisir une ressource connue et accessible → s’y rendre → animation de travail et progression → diminuer le gisement → ajouter la quantité au sac dans une transaction → transporter → déposer. Aucun revenu global sans origine.

Exemple de construction : plan valide → réservation des matériaux → récupération et transport → dépôt au chantier → travaux par étapes → consommation comptable → bâtiment utilisable. Fondations, murs, portes et toiture ont une progression visible. Abri, stockage et production dépendent de l’état réel du bâtiment.

Animation prévue : locomotion, course, saut, repos, outils, portage, construction, récolte, combat et réactions. Modèles temporaires signalés comme tels ; les modèles finaux attendent références et validation artistique. Variations corporelles et vestimentaires, accessoires métiers et silhouette distinctive des chefs.

## 7. Inventaires et comptabilité des ressources

### Modèle canonique

- `ResourceDefinition` : identifiant, unité, catégorie, empilement et propriétés.
- `Inventory` : identifiant, propriétaire, emplacement, capacité et piles.
- `Reservation` : quantité affectée à un projet, sans duplication physique.
- `Transaction` : identifiant unique, instant simulé, motif, sources, destinations et quantités.

Emplacements : entrepôts, bâtiments, maisons, coffres, sacs individuels, chantiers et objets déposés au sol avec propriétaire explicite. La propriété et la position physique sont deux notions distinctes.

Les quantités sont des entiers dans la plus petite unité choisie. Aucun stock négatif. Une transaction est atomique et idempotente. Une tentative rejouée ne produit pas deux fois son effet.

### Invariants

- Un transfert conserve la quantité totale et n’est ni une récolte ni une production.
- La quantité transportée est déjà incluse dans le total : ne pas l’ajouter une deuxième fois.
- Une réservation est un sous-ensemble du stock, pas un nouveau stock.
- Le total physique inclut le stock réservé ; le disponible exclut le réservé et le stock inaccessible à l’usage demandé.
- Les matériaux livrés à un chantier restent comptés tant qu’ils ne sont pas consommés.
- Un matériau incorporé à un mur quitte l’inventaire ; il n’est plus disponible. La destruction peut générer une récupération partielle explicitement comptabilisée.
- Récolte, production, consommation, perte et intervention divine ont des catégories différentes.
- Une recette consomme ses entrées et produit ses sorties dans une même opération validée.
- Le retrait divin impossible est refusé, jamais converti en quantité négative.
- Un décès définit explicitement le sort du sac : dépôt récupérable, transfert ou perte, avec événement associé.

### Interface cible

Inventaire général, stocks par clan, stocks par bâtiment, inventaire individuel, production/consommation et comparaison des quatre civilisations. Recherche, catégories, quantités exactes et détail des emplacements. Courbes issues d’échantillons réels, jamais de données décoratives.

Afficher séparément total, disponible, réservé, transporté et stocké ; flux récoltés, produits, consommés et perdus sur une période explicite. Alertes nourriture/eau basées sur la consommation observée ; au début, signaler une estimation insuffisante plutôt qu’inventer une autonomie exacte.

## 8. Chefs et quatre systèmes stratégiques

Les chefs affectent des objectifs et des budgets de tâches exécutables, pas des scripts de mouvements. Chaque clan a ses préférences initiales mais peut changer de stratégie selon ses contraintes.

Une observation stratégique contient uniquement les informations connues du clan : membres, stocks, projets, menaces et découvertes. L’interface divine peut tout inspecter ; cette omniscience ne doit pas être transmise aux chefs.

Réponse attendue : objectifs publics, affectations bornées, projets proposés, posture diplomatique et durée de validité. Valider les rôles, effectifs, ressources, coordonnées autorisées, prérequis et relations découvertes. Une réponse invalide n’est jamais exécutée directement.

Interventions périodiques espacées, événements importants regroupés, délai minimal par clan, une seule demande en cours par chef, délais d’expiration, quotas, cache et coupe-circuit. Une requête échouée ne gèle pas les habitants. Le plan local prend le relais et son origine est affichée.

### Identités des IA et coûts

- Quatre fournisseurs officiels signifient quatre intégrations et des conditions distinctes. Rien ne garantit quatre offres gratuites compatibles avec cet usage.
- Quatre modèles ouverts sont une autre option, mais ils ne sont pas les services propriétaires portant les noms des clans.
- Quatre profils d’un même modèle ne sont pas quatre fournisseurs distincts ; l’interface doit le préciser.
- L’inférence locale peut éviter une facturation à la requête, pas le coût matériel, mémoire et électrique.
- Les clés restent côté serveur ou dans un service local sécurisé, jamais dans le client Web ou un APK distribué.

**Étude documentaire initiale réalisée pour les modèles ouverts :** [sources officielles, présélection et limites de vérification](../ai-civilization/docs/MODELES-OUVERTS.md). Aucun quota d’API, tarif ou droit commercial sur des checkpoints précis n’est certifié dans ce document. Pour chaque candidat, constituer une fiche datée avec liens officiels : disponibilité géographique, modèle exact, RPM/TPM, quotas journaliers, carte bancaire, coûts au-delà du quota, usage commercial, conservation des données et licence des poids. L’accès réseau disponible dans cette session peut limiter les essais directs des fournisseurs ; toute vérification impossible sera indiquée.

Les textes et réponses externes sont des données non fiables. Aucune décision IA ne peut exécuter de code, administrer le serveur ou accorder un pouvoir divin.

## 9. Société, progression, diplomatie et combat

Relations bornées et contextuelles, entraide avec transfert réel, dialogues courts fondés sur les activités et événements connus. Système local contextualisé d’abord ; génération linguistique facultative et mise en cache ensuite. Une conversation ne doit pas inventer une guerre ou une ressource.

Progression conditionnée par alimentation, abris, compétences, outils, infrastructures et recherche effective : survie primitive → village → civilisation développée → capacité militaire → civilisation avancée. Pas de montée de niveau au simple écoulement du temps ; un clan peut stagner ou régresser.

Les clans commencent sans connaître les positions privées des autres. La découverte résulte d’une rencontre ou d’une exploration. Diplomatie avec états, propositions, acceptations et engagements enregistrés. Le commerce déplace de vrais biens.

Combat : portée, déplacement, attaque, défense, blessures, fuite, mort et dégâts matériels. Une déclaration de guerre n’est pas une preuve que le combat fonctionne. La paix doit arrêter les hostilités planifiées selon une règle explicite. Conquête et destruction restent des mécanismes ultérieurs testés séparément.

Mémoire : événements significatifs, liens entre entités et résumés périodiques. Historique consultable des créations, découvertes, bâtiments, contacts, alliances, guerres, morts et successions. Ne pas conserver chaque pas ou chaque frame.

## 10. Mode Dieu

Le bouton du mode Dieu ouvre uniquement les catégories réellement implémentées. Les catégories cibles sont : climat, temps, terrain, eau, végétation, animaux, ressources, personnages, civilisations, événements, téléportation et sauvegarde.

Chaque commande a un schéma, des limites de quantité, une position valide, une prévisualisation lorsque nécessaire, une autorisation et un événement d’audit. L’interface désactivée n’est pas une mesure de sécurité : le serveur doit vérifier les droits sur les mondes distants.

- Temps : pause/reprise, vitesse, heure précise, aube, coucher du soleil et durée du jour. Distinguer heure solaire et vieillissement des personnages pour éviter des effets involontaires.
- Climat : normal, soleil, nuages, pluie légère/intense, orage/éclairs, brouillard, neige, tempête, vent et canicule. Température et effets mesurables sur eau, cultures, déplacements et abris.
- Terrain/eau : élever, abaisser, creuser, remplir, vallée, passage, montagne, lac, source, rivière. Les rivières doivent suivre une solution d’écoulement cohérente ; pas de décor liquide présenté comme hydrologie simulée.
- Végétation : individus et brosses de plantation, croissance, récolte et repousse conditionnelle.
- Ressources : ajouter, retirer, détruire, transférer entre clans, créer un coffre, donner à un personnage ; toutes ces opérations passent par le même registre comptable.
- Personnages : inspecter, suivre, téléporter, soigner, modifier dans des bornes définies, invincibilité temporaire, résurrection de la même identité. Toute nouvelle personne doit avoir un identifiant et un nom unique.
- Événements : sécheresse, tempête, découverte, migration et rencontre provoquée, avec effets concrets et origine divine visible.

### Faune

Registre extensible : vaches, moutons, chèvres, chevaux, chiens, chats, poules, cochons, cerfs, lapins, loups, ours, oiseaux, poissons et insectes. Implantation progressive par familles de locomotion et d’alimentation. Eau obligatoire pour les poissons ; support de vol pour les oiseaux ; pas de duplication d’un comportement terrestre sous des noms différents.

Besoins, déplacement, alimentation, reproduction bornée, chasse, danger, élevage et domestication seront ajoutés avec tests d’équilibre et limites de population. La production végétale, l’élevage, les puits, l’irrigation, les outils, les armes, routes, ponts et mines doivent ensuite être accessibles aux civilisations sans intervention divine.

## 11. Observation et interface

Caméras aérienne, libre sans collision, au niveau humain et suivi d’une personne. Le mode souterrain nécessite une coupe ou transparence du terrain sélectionné et une gestion correcte des faces internes ; passer la caméra sous un sol opaque n’est pas une vue souterraine suffisante.

Téléportation vers clan, personnage ou coordonnées. Commandes PC documentées ; gestes et contrôles tactiles dédiés. Suivi interrompu proprement si la personne meurt ou disparaît du rendu.

Tableau de bord : vivants/morts, population par clan, ressources, projets, bâtiments, niveau, territoires, contacts, alliances, guerres et état du système IA. Fiches individuelles et fiches clans reliées aux données du noyau. Journal des décisions opérationnelles avec source, date, application ou rejet.

## 12. Sauvegarde, reprise et autorité distante

Snapshot versionné : identifiants, graine, version du générateur, état aléatoire, heure, personnages, inventaires, réservations, tâches, constructions, terrain modifié, météo, faune, relations, décisions et chronique. Vérification de cohérence avant publication ; restauration atomique et conservation de la dernière sauvegarde valide.

Mode local : IndexedDB avec sauvegardes tournantes et export/import d’un fichier versionné. Afficher erreurs de quota et stockage indisponible. Le stockage navigateur peut être supprimé ; l’export constitue une protection complémentaire, pas une synchronisation cloud.

Mode distant éventuel : PostgreSQL pour métadonnées, événements et transactions, stockage adapté pour gros snapshots. Supabase est un candidat, pas encore configuré ni modifié. Politiques d’accès par propriétaire et sauvegardes serveur indispensables avant ouverture publique.

Trois comportements possibles à la fermeture :

1. Pause honnête, reprise au dernier état sauvegardé.
2. Rattrapage calculé au retour, borné et documenté ; ce n’est pas une simulation continue pendant l’absence.
3. Processus permanent hébergé et supervisé, autoritaire, avec stockage durable et coût explicitement accepté.

Une architecture cloud ne garantit pas un serveur actif si l’hébergeur suspend ou arrête le processus. Les conditions actuelles Render doivent être vérifiées avant déploiement. Ne pas utiliser des requêtes de maintien artificiel comme garantie de disponibilité.

## 13. Graphismes, performances et sécurité

Direction provisoire : stylisé cohérent, silhouettes reconnaissables, matériaux sobres, végétation instanciée et modèles animés légers. Jour/nuit progressif, atmosphère par biome et météo avec effets de simulation séparés des particules visuelles.

LOD, masquage hors champ, instanciation, pools, éclairage et ombres par niveau de qualité, limitation des particules, budgets de textures, partition spatiale et fréquence réduite des décisions lointaines. Pas de rendu de toutes les régions à pleine résolution.

Objectifs initiaux à mesurer : 100 personnages actifs ; fluidité cible de 60 images/s sur PC de référence et 30 sur Android de référence, après définition des appareils et paramètres. Mesurer percentiles de durée de frame, temps du noyau, draw calls, mémoire, taille des sauvegardes et chargement. Aucun de ces objectifs n’est actuellement certifié.

Service distant : authentification, droits propriétaire/observateur, limites de taille et fréquence, validation serveur, absence de secrets dans les assets et isolation entre mondes. Aucune action d’administration basée uniquement sur un bouton caché.

## 14. Plan de livraison et portes de validation

| Lot | Résultat fonctionnel attendu | Preuve obligatoire avant validation |
| --- | --- | --- |
| 0 — cadrage | Choix QCM, architecture figée, coûts à vérifier | Décisions documentées, aucune modification production |
| 1 — noyau neuf | Identités officielles, horloge, commandes, registre de stocks | 100 noms uniques, 25/clan, exactement 4 chefs inclus, invariants comptables |
| 2 — boucle verticale 3D | Carte procédurale, déplacement, récolte, portage, dépôt, construction progressive | Baisse du gisement, hausse du sac puis entrepôt, consommation du chantier et bâtiment visible |
| 3 — quatre villages | Implantations éloignées, 100 agents, besoins vitaux et chefs locaux adaptatifs | Réaffectation en pénurie, accessibilité, mort et événement vérifiés |
| 4 — reprise fiable | Autosauvegarde, export/import, modifications persistantes | Fermer/recharger et comparer état, gérer fichier invalide et ancienne version |
| 5 — observation et stocks | Caméras, suivi, fiches, comparatifs, recherche et courbes | Chiffres égaux au registre, pause avec caméra mobile, usage tactile |
| 6 — premiers pouvoirs | Heure, climat, plantation, ressources, soin et téléportation | Effets réels, refus sans autorisation, historique de chaque intervention |
| 7 — quatre stratégies | Adaptateurs retenus, observations privées et secours | Quota épuisé, délai dépassé, JSON invalide, plan irréalisable et isolation des clans |
| 8 — société et économie | Relations, dialogues, cultures, outils, élevage et progression | Dépendances de production, absence de ressources gratuites, trajectoires distinctes |
| 9 — diplomatie et combat | Découvertes, échanges, alliances, guerre et paix | Rencontre nécessaire, transfert conservatif, dégâts/morts réels et arrêt des combats |
| 10 — monde avancé | Souterrain, terrain éditable, hydrologie et faune élargie | Persistance, navigation recalculée et validité des habitats |
| 11 — applications | Paquets Android et Windows, distribution depuis le site | Installation réelle, démarrage hors ligne selon mode, sauvegarde, mise à jour et rapport appareil |
| 12 — endurance | Optimisation et équilibrage consolidés | Sessions longues, profilage, reprise après erreur et absence de fuite mémoire bloquante |

Les tests et optimisations accompagnent chaque lot ; le lot 12 n’est pas leur première exécution. Le lot 2 est une tranche fonctionnelle du vrai noyau, pas une maquette à jeter. Chaque lot conserve une version testable. Les interfaces ne présentent pas comme actives les fonctionnalités des lots ultérieurs.

## 15. Stratégie de test détaillée

- Tests de conservation : transferts aléatoires, réservations concurrentes, annulation, destruction, décès, dons et reprises idempotentes.
- Tests de simulation : même graine et mêmes commandes → même état sur même version ; pas de santé/stock hors bornes ; aucune affectation au-delà des membres disponibles.
- Scénarios de survie : famine, manque d’eau, fatigue, soin, refuge et mortalité enregistrée.
- Construction : insuffisance de matériaux, chemin bloqué, interruption, reprise et destruction partielle.
- IA : aucune connaissance privée d’un autre clan dans l’observation ; panne fournisseur ; réponse hostile ou mal formée ; limites de requêtes et coûts.
- Sauvegarde : round-trip complet, migration, interruption pendant écriture, corruption, quota disque et redémarrage serveur.
- Interface : contrôles réels, clavier et tactile, sélection et suivi, formulaires invalides, données et compteurs exacts.
- Rendu : contrôle navigateur WebGL réel, animations, ombres, météo et sélection au sol ; capture et inspection des erreurs console.
- Endurance : simulation accélérée sans rendu puis sessions rendues sur matériel cible. Publier les durées réellement exécutées, pas une promesse de semaines sur la base d’un test court.
- Plateformes : un build réussi ne vaut pas un test d’installation ; séparer debug, signature de production et distribution.

## 16. Registre initial officiel

Les chefs sont la première entrée de chaque liste et sont inclus dans les 25. Les identifiants techniques seront stables et distincts des noms affichés.

### Geminiens — Gemini Prime

Gemini Prime ; Astra ; Orion ; Nova ; Lyra ; Kael ; Elio ; Vesper ; Solen ; Nyra ; Altair ; Cyra ; Zephyr ; Auron ; Elya ; Nox ; Aris ; Kiro ; Selene ; Théo ; Mira ; Zénith ; Lior ; Cassian ; Eden.

### ChatGPTiens — GPT Sovereign

GPT Sovereign ; Atlas ; Aether ; Kaizen ; Dante ; Akira ; Raven ; Sora ; Magnus ; Eren ; Kaito ; Shiro ; Renji ; Yuki ; Tenzin ; Draven ; Isao ; Noam ; Hikari ; Ryuzen ; Jin ; Takumi ; Haru ; Kenzo ; Raiden.

### Grokiens — Grok Titan

Grok Titan ; Blitz ; Vandal ; Raze ; Onyx ; Khaos ; Fang ; Drax ; Volt ; Razor ; Maverick ; Knox ; Zarek ; Bane ; Jett ; Storm ; Axel ; Flint ; Rogue ; Havoc ; Slash ; Pyro ; Wolf ; Torque ; Venom.

### Claudiens — Claude Archon

Claude Archon ; Aurelius ; Lucian ; Alaric ; Caelum ; Isolde ; Evander ; Seraph ; Lysander ; Elowen ; Rowan ; Amaris ; Cedric ; Ophelia ; Tristan ; Maelis ; Sylvan ; Elric ; Valerian ; Estelle ; Corvin ; Thalia ; Dorian ; Meliora ; Orionis.

## 17. Risques et décisions restantes

| Risque | Mesure prévue |
| --- | --- |
| Portée très importante | Lots avec critères vérifiables ; aucune annonce de produit fini prématurée |
| Quatre fournisseurs non gratuits | Recherche officielle datée, budgets bloquants et secours local explicite |
| Monde entièrement creusable sur mobile | Prototype technique et budget mémoire avant généralisation |
| IA proposant des actions impossibles | Validation et planification locale, jamais exécution arbitraire |
| Confusion entre rendu et simulation | Tests du noyau sans rendu et vérifications visuelles complémentaires |
| Perte de données au redémarrage | Persistance versionnée testée, exports et sauvegardes durables si cloud |
| Simulation absente faussement annoncée continue | Mode pause/rattrapage/permanent clairement choisi et affiché |
| Modèles 3D trop lourds ou sans droits | Références autorisées, registre de licences et variantes légères |
| Applications impossibles à tester dans cet environnement | Livrer le code/build disponible et signaler précisément les validations restantes |
| Régression d’autres sites du dépôt | Nouveau dossier autonome, déploiement séparé et basculement validé |

## 18. Avancement au 28 décembre 2026

- Choix de cadrage reçus et enregistrés.
- Dossier indépendant `ai-civilization/` créé, sans reprise du code de l’ancien jeu.
- 100 identités, quatre campements, noyau à pas fixe dans un Worker et rendu Three.js instancié.
- Première boucle fonctionnelle : besoins, récolte de gisements finis, portage, dépôt, réservations, chantiers et consommation réelle des matériaux.
- Inspection des stocks, comparaison, fiches, chronique, observation, suivi, accélération et premiers pouvoirs.
- Sauvegardes locales avec export/import et rechargement contrôlé dans le navigateur.
- **13 tests automatisés réussis** du noyau et du serveur, build TypeScript/Vite réussi et parcours navigateur réussi sur la version compilée servie par Node. Aucune erreur console/page détectée dans ce parcours. Une heure simulée testée sans rendu ; aucun benchmark de téléphone réel.
- Modèles ouverts, navigation avec obstacles, société, faune, diplomatie, guerre, souterrain et applications : **non livrés**.

Les lots ne sont pas déclarés globalement terminés : par exemple, l’économie n’a pas encore de garantie d’idempotence réseau, le terrain n’est pas encore creusable et le système d’historique est borné sans archive longue durée. Le nouveau README distingue chaque limite.

**Suite prioritaire :** consolider navigation et récupération de matériaux, enrichir les modèles/animations, puis valider un premier adaptateur d’inférence ouverte avant l’activation des quatre dirigeants linguistiques.
