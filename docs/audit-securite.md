# Audit de sécurité ShopFlow

## Portée et limites

Revue défensive du code présent dans le dépôt, des configurations de build et des dépendances, complétée par des tests automatisés locaux. Ce n'est ni un test d'intrusion exhaustif ni une garantie d'absence de faille. Les corrections restent à déployer et les versions distribuées à reconstruire. Ne pas inclure de données client, jetons ou clés dans les captures de tests.

## Corrections préparées

- Notifications push : les destinations contrôlées par l'utilisateur sont limitées aux services push HTTPS connus avant tout envoi sortant, y compris pour les abonnements déjà enregistrés. Tester les notifications sur chaque navigateur cible ; si un fournisseur légitime change de domaine, adapter explicitement la liste. Cette correction doit être déployée dans la fonction Supabase avec son module voisin `trusted-endpoint.mjs` pour être effective.
- Les limiteurs en mémoire des API ont une taille bornée et refusent les nouvelles entrées si la capacité est atteinte, au lieu de croître sans limite. Il s'agit d'un garde-fou local, pas d'une protection distribuée ni d'une identification fiable du client.
- L'origine API n'est plus considérée comme légitime sur la base du seul en-tête `X-Forwarded-Host`; les réponses du site Render et Vercel reçoivent les en-têtes `nosniff`, `SAMEORIGIN` et une politique de référent restrictive.
- Certaines dépendances indirectes ont été actualisées dans les fichiers de verrouillage. La compatibilité du paquetage Windows et des fonctions push déployées reste à vérifier dans leurs environnements respectifs.

## Priorités restantes avant diffusion

1. **Abus des API et coûts** : les API IA et création de catalogue sont accessibles sans authentification. Les limites sont locales à chaque processus et fondées sur le premier élément de `X-Forwarded-For`, potentiellement falsifiable. CORS n'est pas une authentification. Configurer un WAF/rate limiter partagé au point d'entrée avec une IP client reconstruite uniquement à partir de proxys de confiance, des quotas, des alertes de facturation et de disponibilité. Concevoir une authentification/autorisation compatible avec l'utilisation hors ligne et les applications natives avant de la rendre obligatoire.
2. **Données et rôles** : contrôler en production les politiques RLS, les privilèges et les corps des fonctions `SECURITY DEFINER`. Tester au moins deux comptes, plusieurs boutiques et tous les rôles. Dans les migrations locales, les politiques directes de `shopflow_records` autorisent les membres à insérer, modifier et supprimer tandis que certaines RPC exigent le propriétaire ; confirmer les permissions attendues avant de modifier les règles. Vérifier aussi l'accès au catalogue et au stockage. Aucune migration n'a été appliquée pendant cette revue.
3. **Notifications** : déployer et tester le correctif push, imposer des quotas par utilisateur et limiter le nombre d'abonnements. Vérifier les droits de création et de suppression d'abonnement. Une liste d'hôtes approuvés n'empêche pas tous les abus vers ces fournisseurs.
4. **Dépendances** : lors de l'audit npm, l'application indiquait encore 4 alertes faibles en dépendances de production, et l'outillage Windows 1 élevée et 5 modérées après les mises à jour ciblées. L'audit complet de l'application indique aussi des alertes dans les outils de développement (notamment critiques). Examiner les avis, mettre à jour sans forcer de changement majeur non testé et reconstruire/tester les paquets signés.
5. **Déploiement** : contrôler le commit réellement servi, les en-têtes, HTTPS/HSTS, les redirections, la politique CSP compatible avec l'authentification, les scripts/styles existants et les applications natives. Activer MFA sur GitHub, l'hébergeur, Supabase et les comptes des boutiques d'applications ; limiter les accès, gérer les secrets hors dépôt et définir un plan de rotation et de réponse aux incidents.
6. **Disponibilité et sauvegardes** : tester l'isolation, l'authentification, les récupérations de compte, la restauration des données et photos, la surveillance et les alertes. Le projet Supabase était signalé `INACTIVE` par la liste des projets lors de cette revue ; vérifier son statut réel et sa disponibilité auprès du fournisseur avant toute opération.

## Ports et réseau

Le serveur Node écoute sur `PORT` fourni par l'hébergeur, ou 3000 par défaut, sur `0.0.0.0` à l'intérieur du conteneur. Cela ne prouve pas que ce port est exposé directement sur Internet. Les ports observés dans l'environnement de travail appartiennent à cet environnement et ne décrivent pas la production. Aucun scan externe ni changement de pare-feu de production n'a été effectué.

Sur l'hébergeur, vérifier que seul le trafic web HTTPS nécessaire est public, que le port d'application interne n'est joignable qu'à travers le proxy et que base de données, administration et SSH ne sont pas exposés inutilement. Restreindre par réseau privé ou liste d'adresses les accès administratifs lorsque le fournisseur le permet. Vérifier séparément les règles de sortie, les services Supabase, les sauvegardes et les journaux. Ne pas fermer aveuglément un port géré par le fournisseur.
