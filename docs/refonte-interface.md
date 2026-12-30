# Évolution de l’interface ShopFlow

## Principes

L’interface conserve les données réelles, les fonctions existantes et les réglages du commerçant (couleurs, densité, coins, police et mode clair/sombre). La hiérarchie privilégie les actions quotidiennes et des montants lisibles, sans importer de kit graphique ni de données de démonstration.

## Changements réalisés

- Navigation bureau : accès direct aux fonctions de gestion existantes, tout en gardant la navigation mobile et les contrôles d’accès existants.
- Accueil : titre simplifié et aperçu immédiat des ventes, du bénéfice et du nombre d’articles, avec accès à la caisse. Les calculs et le suivi détaillé existants restent disponibles.
- Stock : recherche par nom, catégorie et collection ; filtres de stock à surveiller ou en rupture ; nombre de résultats et état vide avec action utile. Les vues tableau et cartes et leurs actions sont conservées.
- Caisse : boutons et catégories avec état accessible, recherche étiquetée, état vide et grille adaptée aux petits écrans.
- Fondations communes : espacement, styles de titres, états vides, focus clavier, zones tactiles de navigation et réduction du mouvement ; adaptations au mode sombre existant.

## Nouvelle tranche : vitrine et application installée

- Vitrine principale : nouvelle composition, palette et aperçu explicitement illustratif ; liens, coordonnées et informations existantes conservés.
- Accueil web de l’application : introduction et aperçu repensés, avec les mêmes actions et textes localisés existants.
- Application et PWA : surfaces, en-tête et navigation mobile revus ; tableau de bord, stock, caisse, crédits, paramètres et fenêtre d’accès harmonisés. Les actions et les calculs existants restent en place ; la plupart des changements sur les écrans secondaires sont visuels et non une refonte fonctionnelle de chaque formulaire.
- Thèmes : les couleurs d’action continuent de dépendre des réglages de la boutique ; adaptations spécifiques aux modes chaud et sombre et aux formes de coins.
- PWA : cache du service worker porté de v17 à v18 afin de récupérer la nouvelle interface. Le mécanisme existant remplace uniquement les caches `shopflow-pwa-*`, sans toucher aux données de la boutique. Une mise à jour nécessite une connexion ; fermer et rouvrir l’application après sa mise à jour peut être nécessaire. Ne pas supprimer les données ni désinstaller l’application pour obtenir cette version.

## Direction bleu et blanc et références examinées

La vitrine et l’accueil web utilisent une palette bleu/blanc et une même famille d’icônes. L’illustration est explicitement identifiée comme telle. L’accueil installé présente des cartes construites à partir des vraies données ; le graphique hebdomadaire, les alertes stock et les crédits sont visibles sans ouvrir le détail. Les préférences de thème enregistrées ne sont pas modifiées. Le cache PWA est désormais v19.

Pour cette nouvelle tranche, les fichiers suivants ont été consultés sur GitHub, sans reprise de composants ni données :

- `stochastichimp/cottoncandy`, `components/mu/system/blocks/settings-layout-block/SettingsLayoutBlock.tsx` : regroupement et recherche dans les paramètres.
- `Kiranism/next-shadcn-dashboard-starter`, `src/components/layout/app-sidebar.tsx` et `shadcn-ui/ui`, `apps/v4/registry/new-york-v4/blocks/dashboard-01/components/app-sidebar.tsx` : navigation hiérarchisée.
- `arhamkhnz/next-shadcn-admin-dashboard`, `src/app/(external)/_components/preview/dashboard-preview.tsx` : composition lisible de l’aperçu et du tableau de bord.
- `kadvsk2006/E-Commerce-Dashboard`, `src/pages/admin/Dashboard.tsx` ; `mihad-khadem/next-dashboard`, `app/dashboard/pos/page.tsx` ; `preranashinde0089/StorePulse-E-Commerce-Admin-Dashboard`, `src/pages/DashboardPage.jsx` : indicateurs, cartes, graphiques et organisation caisse. Aucune donnée fictive de ces projets n’a été reprise.
- `TanStack/table`, `docs/framework/react/guide/table-state.md` : distinction entre état et présentation ; la table ShopFlow reste en place.
- `adobe/react-spectrum`, `specs/accessibility/Table.mdx` : interaction et navigation des tableaux ; aucun rôle de grille complexe n’a été ajouté sans gestion clavier correspondante.
- `lucide-icons/lucide`, `docs/guide/react/advanced/accessibility.md` : icônes décoratives cachées aux lecteurs d’écran. Les icônes React proviennent de la dépendance déjà présente.
- `motiondivision/motion`, `packages/framer-motion/src/utils/reduced-motion/use-reduced-motion.ts` : respect des préférences de réduction des animations.

## Vérifications et travaux restants

Les tests API, calculs financiers, cache PWA simulé, audit des traductions et build hébergé ont été exécutés avec `npm run test:release` et `npm run build:hosted`. Les tests PWA simulent l’installation réussie, la consultation hors ligne et l’échec du préchargement ; ils ne remplacent pas un essai sur appareil. Une tentative de recette automatisée en navigateur n’a pas pu démarrer dans cet environnement : les bibliothèques système NSS manquent. Les vérifications visuelles et interactives restent donc nécessaires. Des tests unitaires couvrent les filtres de stock. L’audit i18n signale 491 chaînes JSX utilisant le français comme langue de repli pour chacune des quatre autres langues.

La refonte détaillée des formulaires produit, de l’historique, des clients/crédits, statistiques, rapports, paramètres, profil et parcours d’authentification reste à approfondir : ces écrans n’ont pas tous été restructurés. La vérification interactive complète en navigateur, la recette tactile sur Android et iOS, l’accessibilité avec lecteur d’écran et les tests backend avec comptes réels restent nécessaires avant de déclarer la refonte terminée. Les builds signés et le déploiement ne sont pas réalisés par ce changement.
