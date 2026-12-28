# Genesis · AI Civilization

Nouvelle base Web indépendante, créée depuis zéro dans `ai-civilization/`. Les autres jeux et applications du dépôt ne sont ni remplacés ni utilisés comme fondation.

**Version 0.1 : première tranche fonctionnelle du noyau, pas le jeu final.** Aucun déploiement Render existant n’a été changé.

## Choix validés

- Web prioritaire, Android et Windows dans des lots ultérieurs.
- Quatre modèles ouverts distincts à terme ; aucun modèle n’est encore connecté.
- Monde en pause pendant l’absence, sans promesse de simulation serveur permanente.
- Direction artistique 3D stylisée ; personnages procéduraux provisoires.

## Lancer

Node 22 LTS recommandé.

```bash
cd ai-civilization
npm ci
npm run dev -- --port 5173
```

Le serveur de développement écoute sur `0.0.0.0` et accepte le domaine de prévisualisation. Pour une publication de production indépendante :

```bash
npm ci
npm run build
PORT=4173 npm start
```

Le serveur Node sert uniquement le répertoire `dist/`. Il ne simule pas le monde et n’en conserve aucune sauvegarde. Santé : `/api/health`. Il peut être remplacé par un hébergement statique compatible avec les fichiers JS de Workers. Ne pas pointer les déploiements racine existants vers ce sous-projet sans préparer et approuver le basculement.

## Fonctionnel dans cette tranche

### Monde et habitants

- Terrain analytique procédural, vallée et rivière centrale, ressources physiques et quatre campements espacés de plus de 400 unités.
- Exactement 100 personnes officielles nommées : 25 par clan, chefs inclus, identités immuables.
- Apparence paramétrée, couleurs par clan, chefs distinctifs, animation procédurale de marche/travail et sac visible lors du transport.
- Santé, faim, soif, énergie, vitesse, expérience et compétences individuelles. Récolte et construction dépendent de leurs compétences ; épuisement et météo influencent l’efficacité et le mouvement.
- Besoins vitaux, consommation réelle, repos amélioré par les abris, mortalité, conservation de l’identité et dépôt physique des objets transportés à la mort.

### Économie et construction

- Les habitants rejoignent un gisement, travaillent, prélèvent sa quantité, portent les biens et les déposent à la réserve.
- Les chefs locaux analysent périodiquement leurs propres stocks et mettent en file des affectations. Un changement d’ordre n’efface pas une livraison en cours.
- Premier type de bâtiment : abri, cinq maximum par clan dans cette tranche.
- Un abri réserve 30 bois et 18 pierres, nécessite transport au chantier puis travail progressif. La consommation définitive intervient à l’achèvement.
- Stocks par ressource et emplacement, sacs individuels, matériaux de chantier, réservations, disponible non réservé, comparaison des quatre clans et flux cumulés.
- Historique échantillonné du bois, recherche, liste des 25 membres et fiches individuelles.
- La liste des ressources futures est visible avec des zéros réels ; minerais, artisanat, équipements et armes n’ont pas encore de chaîne de production.

### Observation et mode Dieu initial

- Caméra orbitale sans collision, zoom, déplacement, vue d’ensemble, accès à chaque clan, sélection et suivi d’une personne.
- Pause et vitesses 1×, 2×, 5× et 10× ; caméra utilisable en pause. Les vitesses élevées ne sont pas garanties sur chaque appareil.
- Heure solaire réglable sans avancer artificiellement les besoins.
- Soleil, pluie, tempête, neige et canicule. Effets présents : recharge des sources par pluie, ralentissement par neige, hausse de soif par chaleur, retour au village pendant les tempêtes.
- Don réel de ressources au dépôt d’un clan et soin d’un vivant sélectionné. Interventions consignées dans la chronique.

### Sauvegarde

- IndexedDB, sauvegarde manuelle et automatique tentée toutes les 30 secondes réelles et au passage en arrière-plan.
- Dernière version locale et version précédente, restauration depuis l’interface.
- Export JSON, import validé, rejet des formats/identités/valeurs incohérents et reprise en pause.
- Pas de rattrapage d’absence. Quand l’onglet est masqué, la simulation est suspendue ; elle reprend à son retour si elle était active.
- Une fermeture brutale peut perdre les dernières secondes avant l’autosauvegarde. L’écriture en arrière-plan n’est pas garantie par tous les navigateurs. Le stockage navigateur peut être supprimé : exporter les parties importantes.

## Limites connues, explicites

- Les chefs utilisent le **même type d’heuristique locale**, indépendamment sur leurs données. Ce n’est pas quatre modèles de langage connectés. Voir [l’étude initiale](docs/MODELES-OUVERTS.md).
- Pas encore d’observation exploratoire privée ou de diplomatie ; les règles actuelles ne consultent pas les stocks ennemis. L’isolation de futurs prompts n’est donc pas encore une fonctionnalité testée.
- Navigation en ligne directe : pas d’évitement des arbres, bâtiments ou obstacles, ni de physique de rivière. La récolte est limitée aux ressources proches du campement.
- Relief de base identique entre graines ; la graine change les habitants paramétrés et la répartition des ressources, pas encore les biomes.
- Pas de voxel creusable, souterrain, édition du terrain, faune, agriculture, reproduction, artisanat, société, dialogues, relations, guerre ou progression technologique.
- Force, intelligence pratique, combat, loyauté et personnalité sont des données individuelles préparées ; elles ne pilotent pas encore toutes des mécanismes. Les fiches signalent les compétences futures.
- Abri abstrait : il améliore le repos du clan au village. Il n’existe pas encore d’affectation de lits, de porte interactive ou d’entrée physique des habitants dans les pièces.
- Pas de dégâts météo ni de température numérique. Les sources sont finies mais très abondantes ; leur recharge n’est pas encore un cycle hydrologique complet.
- Pas de récupération autonome des dépôts laissés après un décès ; un constructeur mort avec du matériel peut donc bloquer un chantier jusqu’au futur système de récupération.
- Le registre conserve les 2 000 dernières transactions, la chronique 400 événements et les courbes 180 échantillons. Les flux cumulés sont conservés. L’archivage durable et les résumés de l’histoire longue restent à développer.
- Les commandes locales ne sont pas encore idempotentes via un identifiant fourni par l’appelant ; cela sera requis avant une API réseau susceptible de rejouer des commandes.
- Format de sauvegarde v1 uniquement, pas de migration d’anciennes versions de l’ancien jeu.
- Interface responsive vérifiée dans un navigateur émulant une largeur de 390 px, pas certification sur téléphone physique.
- Aucun APK, EXE, installateur ou fichier de téléchargement fictif.

## Architecture actuelle

```text
src/core/catalog.ts      identités et catalogue de ressources
src/core/model.ts        types et validation des sauvegardes
src/core/economy.ts      inspection de la source de vérité des stocks
src/core/simulation.ts   pas fixe, transactions, tâches, besoins et abris
src/core/worker.ts       autorité locale et protocole de commandes
src/core/storage.ts      sauvegardes IndexedDB transactionnelles
src/render/WorldView.ts  scène Three.js, instanciation, caméra et animations
src/main.ts              interface et coordination, hors calcul du noyau
src/style.css            interface PC et tactile
server.mjs               publication statique indépendante
```

Le noyau évolue par pas de 250 ms dans un Worker. Le rendu reçoit des instantanés et interpole les positions. Les quantités sont entières ; les transferts conservent la matière. La création divine et la récolte ont des origines explicites ; les matériaux incorporés sont consommés, pas comptés à la fois dans le bâtiment et le dépôt.

## Tests et vérifications

```bash
npm test
npm run build
# Avec npm run dev déjà lancé sur le port 5173 :
npm run test:browser
# Ou TEST_URL=http://127.0.0.1:4173 npm run test:browser pour la publication
```

Le navigateur embarqué et Playwright sont des dépendances de test uniquement, exclus des fichiers livrés par Vite. Le script navigateur nécessite un environnement Linux x64 compatible ou un `CHROME_PATH` approprié ; il extrait des bibliothèques de test dans le répertoire temporaire.

Validations exécutées le 28 décembre 2026 :

- Compilation TypeScript et build Vite réussis.
- **13 tests du noyau et du serveur réussis** : identités, distances initiales, conservation, réservations, refus atomique, déplacements, récolte, livraison, construction, reprise reproductible, corruption, météo, mortalité, nouveaux ordres et bornes.
- Endurance sans rendu : **une heure de temps simulé**, pas une heure de session graphique ni une garantie de plusieurs semaines.
- Parcours navigateur : WebGL, inventaire et fiche Astra, don de bois, neige, heure solaire, export/import, refus d’un fichier corrompu, sauvegarde IndexedDB comparée après rechargement, accélération, affichage mobile et accès aux clans.
- Parcours navigateur réexécuté avec succès sur la version compilée servie par Node, sans erreur console/page détectée.
- Audit npm exécuté : aucune vulnérabilité connue signalée dans les dépendances installées à cette date.
- Le parcours a permis de corriger une concurrence entre autosauvegarde et sauvegarde manuelle. Une sauvegarde manuelle attend désormais l’écriture en cours avant de prendre un instantané frais.
- Aucun objectif FPS PC/Android certifié à ce stade. Les captures sont des preuves d’interface, pas des benchmarks matériels.

## Documents

- [Conception globale et plan détaillé](../docs/AI-CIVILIZATION-3D-REFONTE.md)
- [Présélection documentaire de modèles ouverts](docs/MODELES-OUVERTS.md)

Prochains chantiers prioritaires : navigation avec obstacles et récupération de matériaux, persistance historique plus longue, modèles et animations plus riches, puis adaptateur stratégique vers un premier modèle ouvert réellement testé. Les autres lots du cahier des charges restent dans le plan, pas marqués terminés.
