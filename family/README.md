# MADIMBA FAMILY

Application familiale React/Vite avec un serveur Node.js pour l’API, WebRTC, Web Push et la PWA.

## Paquet de préparation

- Le service Render `madimba-family` est déclaré dans le `render.yaml` racine : `rootDir: family`, Node 22, build `npm ci && npm run build`, démarrage `npm start`, contrôle `/api/health` et déploiement manuel (`autoDeployTrigger: off`).
- Les 21 migrations de `supabase/migrations/` correspondent aux migrations du projet Supabase `hxavuncqvnwnxcfniobt` par leur empreinte MD5. Les anciens brouillons et les fichiers temporaires ont été retirés du dossier des migrations.
- Les contrôles locaux réussis sont : typage TypeScript, build de production, 6 tests serveur et analyse syntaxique des 21 fichiers SQL.
- Le serveur de production a également été vérifié en HTTP sur la page d’accueil, `/api/health`, le manifeste, le service worker et les icônes.

**La mise en ligne Render, les tests sur deux vrais appareils et la validation des médias/push ne sont pas encore effectués.**

## Démarrage local

```bash
cd family
cp .env.example .env
npm ci
npm run dev
```

Le serveur de développement écoute sur `0.0.0.0:5173`. Les fichiers `.env` et `.env.local` sont ignorés par Git ; ne jamais y placer une clé `service_role` ou une clé secrète Supabase.

Commandes utiles :

```bash
npm run typecheck
npm test
npm run build
npm start
```

En production, `npm start` sert le dossier `dist/` sur le port `10000` par défaut (ou `PORT`).

## Variables Render

Renseigner les variables dans le service Render, pas dans le frontend. Les valeurs ci-dessous sont des noms de variables, jamais des secrets à copier ici.

| Variable | Utilisation |
| --- | --- |
| `VITE_SUPABASE_URL` | URL publique Supabase ; déjà renseignée dans `render.yaml` pour `https://hxavuncqvnwnxcfniobt.supabase.co`. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Clé publishable Supabase, nécessaire au build du frontend. Ne jamais utiliser une clé secrète dans une variable `VITE_*`. |
| `SUPABASE_URL` | URL Supabase pour les routes Node ; peut reprendre la même URL publique. |
| `SUPABASE_PUBLISHABLE_KEY` | Clé publishable pour les routes Node, si elle n’est pas reprise depuis `VITE_SUPABASE_PUBLISHABLE_KEY`. |
| `SUPABASE_SECRET_KEY` | Clé secrète Supabase avec rôle `service_role` ; obligatoire pour la suppression du compte Auth. À garder uniquement côté Render. |
| `VITE_SUPABASE_AUTH_REDIRECT_URL` | URL publique de l’application utilisée pour les liens email d’inscription et de réinitialisation. |
| `ALLOWED_ORIGINS` | Origins CORS séparés par des virgules, sans slash final. Renseigner l’URL publique Render et, si nécessaire, l’origin de prévisualisation utilisée pour les appels API cross-origin. |
| `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` | Serveur TURN recommandé pour la fiabilité des appels WebRTC sur les réseaux restrictifs. STUN est inclus par défaut. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Configuration Web Push. L’abonnement est implémenté ; l’envoi effectif des notifications reste à valider avant de considérer cette fonction comme opérationnelle. |

Les variables marquées `sync: false` dans `render.yaml` doivent être renseignées dans le tableau de bord Render. Ne pas les commiter dans Git.

## Configuration Auth Supabase avant la mise en ligne

Au moment de la vérification, le projet Supabase avait encore :

- `site_url` = `http://localhost:3000` ;
- une liste d’URL de redirection vide.

Dans les paramètres Auth du projet `hxavuncqvnwnxcfniobt`, définir l’URL Site et les URLs Redirect avec l’URL publique du service Render (et les origins de développement nécessaires). Aligner `VITE_SUPABASE_AUTH_REDIRECT_URL` sur cette URL publique. Cette modification distante n’a pas été effectuée pendant la préparation du paquet.

## Migrations Supabase

Le projet existant contient déjà les 21 migrations. **Ne pas les rejouer sur `hxavuncqvnwnxcfniobt`.** Les fichiers locaux sont un instantané réconcilié pour le dépôt et pour un nouvel environnement.

Pour un nouvel environnement, appliquer les fichiers SQL dans l’ordre de leur version, de `20261230000846` à `20261230003059`, avec le CLI Supabase ou l’éditeur SQL. Vérifier ensuite les politiques RLS, le bucket privé `family-media` et la publication `supabase_realtime`.

Contrôle local des empreintes :

```bash
cd family/supabase/migrations
md5sum 20261230*.sql
```

## Mise en ligne manuelle

1. Renseigner toutes les variables Render nécessaires, en particulier les variables publishable et la clé secrète `service_role` réservée au serveur.
2. Configurer les URLs Auth Supabase comme indiqué ci-dessus.
3. Dans Render, ouvrir le service `madimba-family` et choisir **Manual Deploy**.
4. Vérifier `/api/health` sur l’URL publique du service Render.
5. Tester la connexion, une invitation, un message, une photo et un appel avec deux comptes/appareils avant de considérer le déploiement comme validé.

## Validations restantes

- Navigateur réel : rendu responsive, installation PWA, service worker et permissions géolocalisation/caméra/micro.
- Deux comptes et deux appareils : messages, appels WebRTC, TURN et alertes SOS.
- Storage privé : téléversement, isolation entre familles et URL signée.
- Web Push : permission, abonnement et envoi effectif d’une notification.
- Suppression du compte avec la clé `service_role` côté serveur.
- Realtime Supabase : le service est signalé `ACTIVE_HEALTHY`, mais l’inspection indique `db_connected: false` et `replication_connected: false` ; tester la connexion temps réel avant la mise en ligne.
