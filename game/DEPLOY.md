# Déploiement sur Render — MATCHLY

Le jeu est un **web service Node** : il sert l'interface **et** expose l'API de la
plateforme d'applications (création, publication, exécution) et le relais IA.

---

## Runbook — créer le service (une seule fois)

### Étape 0 — Vérifier en local (30 s)

```bash
cd game
npm run preflight
```

Le script rejoue exactement la chaîne de Render : `npm run build`, démarrage du
serveur, health check `/api/health`, puis contrôle des 17 ressources statiques.
Il doit afficher **18/18 contrôles réussis**. Ne passe pas à l'étape 1 sinon.

### Étape 1 — Créer le service

Dans Render : **New +** → **Web Service**

| Champ du formulaire | Valeur à saisir |
|---|---|
| **Name** | `matchly-game` |
| **Repository** | `Zorolefrerot/MATCHLY-PROJECT` |
| **Branch** | `arena/433ae8c6-matchly-project` *(la branche courante)* |
| **Root Directory** | `game` |
| **Runtime** | `Node` |
| **Build Command** | `npm ci && npm run build` |
| **Start Command** | `npm start` |
| **Health Check Path** | `/api/health` |
| **Instance Type** | `Free` |
| **Environment** | `Production` |
| **Node Version** | `20` *(18+ suffit)* |
| **Auto-Deploy** | `No` — tu lances chaque déploiement à la main depuis Render |

➜ **Create Web Service**. Le build démarre, puis ton jeu est sur
`https://matchly-game.onrender.com`.

### Étape 2 — Vérifier l'accès public

```bash
node game/scripts/verify-deploy.mjs
# 18/18 contrôles réussis — le jeu est servi correctement.
```

---

## Variables d'environnement (optionnelles mais recommandées)

| Clé | Valeur | Obligatoire ? |
|---|---|---|
| `GEMINI_API_KEY` | *ta clé Gemini gratuite* | non — sans elle, l'IA répond « service indisponible » |
| `SUPABASE_URL` | `https://<ton-projet>.supabase.co` | non — sans elle, les apps sont stockées **en mémoire** (perdues au redémarrage) |
| `SUPABASE_SECRET_KEY` | *ta clé service_role* | non — idem |

> **Sans configuration, tout fonctionne déjà** : le jeu tourne, l'Atelier enregistre
> les applications en mémoire, l'IA est désactivée proprement (message clair, pas de crash).

➜ **Create Web Service**. Le build démarre, puis ton jeu est sur
`https://matchly-game.onrender.com`.

### Obtenir la clé Gemini gratuite (2 min, sans carte bancaire)

1. Va sur <https://aistudio.google.com/apikey> et connecte-toi avec ton compte Google.
2. **Create API key** → copie la clé.
3. Colle-la dans Render : ton service → **Environment** → **Add Environment Variable** → `GEMINI_API_KEY`.
4. Redéploie (Render le fait automatiquement).

Le modèle `gemini-3.8-flash` est **gratuit** sur le free tier.

### Activer le stockage durable (Supabase)

1. Exécute `supabase/20261227_matchly_apps.sql` dans l'éditeur SQL de ton projet Supabase.
2. Dans Render, ajoute `SUPABASE_URL` et `SUPABASE_SECRET_KEY` (Dashboard du projet → *API Keys*).

Les applications sont alors persistées et lisibles via le client `anon`.

---

## Redéployer ensuite

Le service suit la branche `arena/433ae8c6-matchly-project` mais **en
déploiement manuel** (`autoDeployTrigger: off`) : un `git push` ne met
rien en ligne tout seul.

Pour mettre en ligne : Render → ton service → **Manual Deploy** → *Deploy
latest commit*. Le bouton **Manual Deploy** sert aussi à réveiller un
service en veille.

Après chaque déploiement, contrôle l'instance publique :

```bash
node game/scripts/verify-deploy.mjs https://matchly-game.onrender.com
```

> ⚠️ **La branche du service est figée dans le dashboard.** Si la branche
> `arena/433ae8c6-matchly-project` est fusionnée puis supprimée, le service ne
> recevra plus rien : change la branche suivie dans
> *Settings → Build & Deploy → Branch*, et mets à jour la ligne `branch:` du
> `render.yaml` (à la racine **et** dans `game/`).

---

## Option 2 — Créer le service via un Blueprint

Alternative au runbook ci-dessus : Render lit la description du service dans
un fichier `render.yaml` et le crée tout seul.

Le dépôt contient deux Blueprints :

| Fichier | Services créés | Quand l'utiliser |
|---|---|---|
| `game/render.yaml` | `matchly-game` **seul** | ✅ recommandé — aucun autre service n'est touché |
| `render.yaml` (racine) | `shopflow-site`, `matchly-fc-27`, `matchly-game` | si tu veux gérer toute la pile d'un coup |

### 2a. Blueprint ciblé (recommandé)

Dans Render : **New +** → **Blueprint**

| Champ | Valeur |
|---|---|
| **Repository** | `Zorolefrerot/MATCHLY-PROJECT` |
| **Branch** | `arena/433ae8c6-matchly-project` |
| **Blueprint Path** | `game/render.yaml` |

Le service créé :

```yaml
  - type: web
    name: matchly-game
    runtime: node
    rootDir: game
    branch: arena/433ae8c6-matchly-project
    plan: free
    buildCommand: npm ci && npm run build
    startCommand: npm start
    healthCheckPath: /api/health
    autoDeployTrigger: off
    envVars:
      - key: NODE_VERSION
        value: 20
      - key: GEMINI_API_KEY
        sync: false
      - key: SUPABASE_URL
        sync: false
      - key: SUPABASE_SECRET_KEY
        sync: false
```

> ⚠️ **La branche du Blueprint doit être `arena/433ae8c6-matchly-project`.**
> Render lit le fichier `render.yaml` sur la branche choisie : si tu laisses
> `main`, le service `matchly-game` n'y est pas décrit et ne sera pas créé.

### 2b. Blueprint racine

Même procédure, mais **Blueprint Path** = `render.yaml` (racine) : Render
pilote alors les trois services. `shopflow-site` et `matchly-fc-27` y sont
épinglés sur `main` (leur code est identique à celui de la branche courante),
`matchly-game` sur `arena/433ae8c6-matchly-project`.

> Le service `matchly-game` suit la branche ci-dessus, mais reste en
> **déploiement manuel** : chaque mise en ligne passe par le bouton
> *Manual Deploy* du tableau de bord Render. Si tu fusionnes la branche
> dans `main`, pense à mettre à jour la ligne `branch:` du `render.yaml`
> (à la racine **et** dans `game/`).

---

## Vérifier que tout est bon

### Vérification locale (identique à Render)

```bash
cd game && npm run preflight
# build + démarrage + health check + 17 ressources → 18/18
```

Ou manuellement :

```bash
# build + démarrage local
cd game && npm ci && npm start

# dans un autre terminal
curl http://localhost:3000/api/health
# → {"ok":true,"service":"matchly-game","storage":"memory",...}
```

### Vérification du déploiement public

Le script `game/scripts/verify-deploy.mjs` contrôle l'instance publique :
endpoint de santé, page d'accueil et les 17 ressources 3D.

```bash
node game/scripts/verify-deploy.mjs
# → teste https://matchly-game.onrender.com

node game/scripts/verify-deploy.mjs https://ton-service.onrender.com
node game/scripts/verify-deploy.mjs --json   # sortie lisible par une machine
```

Exemple de sortie réussie :

```
  Déploiement MATCHLY — https://matchly-game.onrender.com

  ✓ /api/health                HTTP 200     46 ms  ok=true version=0.2.0
  ✓ /index.html                HTTP 200      6 ms  6198 o
  ...
  18/18 contrôles réussis — le jeu est servi correctement.
```

Le code de sortie vaut `0` quand tous les contrôles passent, `1` sinon
(`curl https://matchly-game.onrender.com/api/health` reste l'équivalent le
plus rapide).

Puis dans le navigateur : menu → **Atelier d'apps** → charge un exemple → **Exécuter**.

---

## L'API

| Méthode | Route | Rôle |
|---|---|---|
| `GET` | `/api/health` | état du service (utilisé par Render) |
| `POST` | `/api/ai/chat` | relais IA — la clé reste côté serveur |
| `GET` | `/api/apps?status=published` | applications publiées |
| `POST` | `/api/apps` | créer une application (jeton requis) |
| `GET` | `/api/apps/:id` | détail (sans le code) |
| `GET` | `/api/apps/:id?code=1` | détail **avec** le code (propriétaire uniquement) |
| `PUT` | `/api/apps/:id` | modifier (propriétaire) |
| `DELETE` | `/api/apps/:id` | supprimer (propriétaire) |
| `POST` | `/api/apps/:id/publish` | publier (propriétaire) |
| `POST` | `/api/apps/:id/run` | renvoie le code pour exécution locale |

### Authentification

Aucun compte à créer. Le client génère un jeton aléatoire, le garde en
`localStorage` et l'envoie en `Authorization: Bearer <jeton>`. Le serveur n'en
stocke que l'empreinte **SHA-256** — le jeton en clair n'est jamais écrit.

---

## Sécurité : le code des joueurs n'est pas exécuté par le serveur

Le code écrit dans l'Atelier est renvoyé au client via `/api/apps/:id/run` et
exécuté **dans une iframe `sandbox="allow-scripts"`**, sans `allow-same-origin` :

- l'iframe est dans une **origine opaque** (ni `localStorage`, ni cookies, ni DOM du jeu) ;
- le serveur **n'exécute jamais** de code utilisateur → pas de RCE sur Render ;
- l'API exposée au code est minimale (`matchly.say`, `matchly.setBlock`,
  `matchly.give`, `matchly.log`, `matchly.trade`).

---

## Nom de domaine personnalisé

Ton service → **Settings** → **Custom Domains** → ajoute `jeu.tondomaine.com`.
Render génère automatiquement le certificat HTTPS (Let's Encrypt).

---

## Le monde voxel 3D

Le jeu est servi tel quel : le monde est **généré dans le navigateur**, rien
n'est stocké côté serveur. Le service ne fait que livrer les fichiers
(`math.js`, `world.js`, `mesher.js`, `engine.js`, `renderer.js`, `sky.js`,
`particles.js`, `play.js`) et l'API. Aucun réglage particulier n'est
nécessaire pour le monde 3D.

## Note sur le plan gratuit

Un service Node gratuit **se met en veille après 15 min** d'inactivité : le
premier visiteur suivant attend ~30 à 50 s. Le jeu client (interface, rendu,
monde voxel) reste instantané ; seule l'API (Atelier, IA) reprend en veille.
Pour un service toujours chaud, passe sur l'instance **Starter**.
