# ShopFlow — préparation à une diffusion générale

Ce document suit la préparation technique, la conformité et les essais. Il ne modifie pas le choix de tarification ou d’accès actuellement configuré.

## Contrôles déjà effectués

- Le build web/Render (`npm run build:hosted`) réussit sur le dépôt.
- Les tests automatisés couvrent les routes API du catalogue/IA et les calculs financiers; l’audit des traductions et les tests Android/Windows existants sont disponibles dans les workflows.
- Le projet Supabase ShopFlow répondait comme sain pour Auth, base, REST et Storage lors du contrôle de préparation.
- La vérification en lecture seule des tables `shopflow_*` a confirmé RLS activé sur les tables de compte, boutique, enregistrements, catalogue et notifications. Les politiques métier observées sont destinées au rôle `authenticated` et filtrent par propriétaire ou appartenance à la boutique. Cela ne remplace pas un essai d’accès avec deux comptes réels.
- Les migrations présentes dans Supabase correspondent au socle local, à l’import, à la synchronisation, aux notifications et aux règles de compte. La migration d’accès de test non appliquée ne figure pas dans l’historique en production.
- Les pages de confidentialité et conditions sont préparées pour `/confidentialite/` et `/conditions/`; leur déploiement public reste à vérifier. Elles décrivent l’état observé du service et les limites connues.

## Préparation des binaires

### Android

Le type de build `release` utilise désormais exclusivement une clé de signature de production injectée au moment du build. Aucun secret ni fichier de clé n’est conservé dans Git. Le workflow manuel `.github/workflows/shopflow-android-production.yml` produit un APK et un AAB signés, vérifie le package et les signatures puis conserve des artefacts temporaires; il ne publie rien sur Google Play.

Avant de le lancer, l’exploitant doit configurer les secrets GitHub `ANDROID_RELEASE_KEYSTORE_BASE64`, `ANDROID_RELEASE_STORE_PASSWORD`, `ANDROID_RELEASE_KEY_ALIAS`, `ANDROID_RELEASE_KEY_PASSWORD` et la variable publique `VITE_SUPABASE_PUBLISHABLE_KEY`. Générer une seule clé officielle, la sauvegarder hors ligne en deux lieux sûrs et ne jamais la remplacer après publication. L’APK/AAB officiel doit garder l’identifiant `cd.shopflow.app` et un `versionCode` jamais réutilisé.

Le workflow de test existant reste distinct : il produit un APK de test au package `.test`.

### Windows

Le workflow manuel `.github/workflows/shopflow-windows-production.yml` attend un certificat de signature de code d’éditeur vérifié, puis vérifie la signature Authenticode et produit un artefact temporaire. À configurer : secrets `WINDOWS_SIGNING_PFX_BASE64`, `WINDOWS_SIGNING_PASSWORD` et variable `VITE_SUPABASE_PUBLISHABLE_KEY`. Un certificat auto-signé ne constitue pas une signature de distribution officielle.

### iOS

L’accès web installable depuis Safari reste la voie disponible sans distribution App Store. Le workflow iOS Ad Hoc reste distinct. Un workflow manuel `.github/workflows/shopflow-ios-app-store.yml` prépare un IPA signé App Store et vérifie son bundle/signature, mais ne le téléverse pas. Il requiert `APPLE_TEAM_ID`, `IOS_CERTIFICATE_P12_BASE64`, `IOS_CERTIFICATE_PASSWORD`, `IOS_APP_STORE_PROFILE_BASE64` et la variable `VITE_SUPABASE_PUBLISHABLE_KEY`. L’exploitant doit ensuite valider la fiche, les captures, les textes de confidentialité et le téléversement App Store Connect avec son compte Apple.

## Validation de production restante

- Après chaque publication Render, ouvrir `GET /api/health` et confirmer `ok`, `catalogConfigured`, `catalogDatabaseReady` et `catalogImagesReady`; vérifier aussi que le commit déployé correspond au commit attendu.
- Configurer et tester un SMTP transactionnel vérifié avant de promettre une récupération fiable des anciens comptes e-mail. La configuration Auth consultée n’indiquait pas de serveur SMTP personnalisé.
- Avec deux comptes de test distincts, tester qu’un compte ne lit/modifie ni une autre boutique ni ses fichiers; tester également rôles, déconnexion, reconnexion, création/sélection de boutique et OAuth Google/GitHub.
- Auditer les fonctions ShopFlow `SECURITY DEFINER`, leurs vérifications d’autorisation et leur `search_path`; confirmer le chemin d’accès à `shopflow_catalogs`, qui a RLS activé mais aucune politique directement listée lors du contrôle.
- Examiner les alertes de sécurité des dépendances et corriger ou accepter explicitement les risques avant diffusion.
- Tester l’import non-écrasant, la synchronisation simultanée sur deux appareils, la perte puis le retour du réseau, l’export et la restauration complète d’une sauvegarde (données et photos).
- Vérifier la configuration des sauvegardes Supabase, leur rétention et une procédure de restauration hors production; aucune répétition de restauration n’est attestée par le dépôt.
- Tester les demandes de catalogue et le partage WhatsApp avec de vraies versions de WhatsApp, sans créer de ventes involontaires.

## Recette manuelle avant diffusion

À exécuter sur des appareils physiques et à consigner avec modèle, OS, version, résultat et capture non sensible :

| Plateforme | Parcours minimum |
| --- | --- |
| Android (version minimale prise en charge et version récente) | Installer, démarrer hors ligne, créer/sélectionner boutique, ajouter article, vente, reçu, redémarrage, sauvegarde/restauration, mise à jour par-dessus une version précédente. |
| iPhone/iPad — Safari PWA | Installer depuis Safari, ouvrir OAuth, retour à l’app, saisie clavier, photos, mode hors ligne, partage reçu/WhatsApp, mise à jour PWA. |
| Windows x64 | Installer/signature éditeur, premier lancement en ligne, fonctionnement hors ligne, fermeture/redémarrage, désinstallation sans effacer les données si c’est l’option choisie. |
| Navigateurs mobiles et desktop | Catalogue public, liens de commande, responsive, contraste, navigation clavier, tailles de texte et messages d’erreur. |

Ne jamais utiliser des coordonnées de vrais clients pendant la recette; employer des comptes et données synthétiques.

## Points légaux à confirmer par l’exploitant

Les pages publiques donnent une information produit, pas un avis juridique. Avant une diffusion générale, ajouter l’identité légale de l’éditeur, son adresse et le droit applicable après vérification locale; confirmer les durées de conservation et de sauvegarde avec les fournisseurs, la procédure de suppression de compte et les mentions requises pour les données de clients. L’application n’automatise pas encore la suppression de compte; les demandes doivent actuellement passer par l’assistance.

## Commandes locales de contrôle

```sh
npm run test:release
npm run build:hosted
```

La recette physique, le test avec comptes authentifiés et le contrôle de l’instance Render doivent être effectués sur leurs environnements respectifs; un build vert ne les remplace pas.
