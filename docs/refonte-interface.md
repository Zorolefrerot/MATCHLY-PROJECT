# Évolution de l’interface ShopFlow

## Principes

L’interface conserve les données réelles, les fonctions existantes et les réglages du commerçant (couleurs, densité, coins, police et mode clair/sombre). La hiérarchie privilégie les actions quotidiennes et des montants lisibles, sans importer de kit graphique ni de données de démonstration.

## Changements réalisés

- Navigation bureau : accès direct aux fonctions de gestion existantes, tout en gardant la navigation mobile et les contrôles d’accès existants.
- Accueil : titre simplifié et aperçu immédiat des ventes, du bénéfice et du nombre d’articles, avec accès à la caisse. Les calculs et le suivi détaillé existants restent disponibles.
- Stock : recherche par nom, catégorie et collection ; filtres de stock à surveiller ou en rupture ; nombre de résultats et état vide avec action utile. Les vues tableau et cartes et leurs actions sont conservées.
- Caisse : boutons et catégories avec état accessible, recherche étiquetée, état vide et grille adaptée aux petits écrans.
- Fondations communes : espacement, styles de titres, états vides, focus clavier, zones tactiles de navigation et réduction du mouvement ; adaptations au mode sombre existant.

## Références étudiées

Les descriptions et présentations des dépôts ont été étudiées, sans copier leurs composants :

- `stochastichimp/cottoncandy` : tables lisibles et présentation adaptée au téléphone.
- `Kiranism/next-shadcn-dashboard-starter` et `arhamkhnz/next-shadcn-admin-dashboard` : navigation structurée, composants cohérents et thèmes.
- `kadvsk2006/E-Commerce-Dashboard`, `mihad-khadem/next-dashboard` et `preranashinde0089/StorePulse-E-Commerce-Admin-Dashboard` : organisation des parcours stock, caisse et tableaux de gestion ; aucune donnée fictive n’a été reprise.
- `shadcn-ui/ui` et `adobe/react-spectrum` : composants adaptables, états explicites et accessibilité.
- `TanStack/table` : séparation entre modèle de données et présentation des tableaux ; la table existante a été conservée pour éviter une migration technique inutile.
- `lucide-icons/lucide` et `motiondivision/motion` : icônes cohérentes et mouvement réservé aux interactions utiles ; ces bibliothèques sont déjà présentes.

## Vérifications et travaux restants

Les tests API, calculs financiers, audit des traductions et build hébergé sont exécutables avec `npm run test:release` et `npm run build:hosted`. Des tests unitaires couvrent les filtres de stock. L’audit i18n signale que les nouvelles chaînes statiques et de nombreuses chaînes existantes utilisent encore le français comme langue de repli pour les autres langues.

La refonte détaillée des formulaires produit, de l’historique, des clients/crédits, statistiques, rapports, paramètres, profil et authentification reste à réaliser. La vérification interactive complète en navigateur, la recette tactile sur Android et iOS, l’accessibilité avec lecteur d’écran et les tests backend avec comptes réels restent nécessaires avant de déclarer la refonte terminée. Les builds signés et le déploiement ne sont pas réalisés par ce changement.
