# Déploiement sur Render — MATCHLY

Le jeu est un **web service Node** : il sert l'interface **et** expose l'API de la
plateforme d'applications (création, publication, exécution) et le relais IA.

---

## Option 1 — Créer le service depuis le dashboard Render (recommandé)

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
| **Auto-Deploy** | `Yes` |

### Variables d'environnement (optionnelles mais recommandées)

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

## Option 2 — Blueprint (tout d'un coup)

Le `render.yaml` de la racine du dépôt contient déjà le service :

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
    autoDeploy: true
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

Dans Render : **New +** → **Blueprint** → sélectionne le dépôt, puis choisis la
branche `arena/433ae8c6-matchly-project`.

> Le service `matchly-game` suit la branche ci-dessus : chaque `git push` sur
> cette branche reconstruit et redéploie le jeu (auto-deploy). Si tu fusionnes
> la branche dans `main`, pense à mettre à jour la ligne `branch:` du
> `render.yaml` (à la racine **et** dans `game/`).

> ⚠️ Le service `shopflow-site` du `render.yaml` pointe vers la branche
> `arena/0b9f89cc-matchly-project`. Si tu veux que ShopFlow se reconstruise
> avec tes commits actuels, remplace cette valeur par
> `arena/433ae8c6-matchly-project` (ou supprime la ligne `branch:`).

---

## Vérifier que tout est bon

```bash
# build + démarrage local (identique à Render)
cd game && npm ci && npm start

# dans un autre terminal
curl http://localhost:3000/api/health
# → {"ok":true,"service":"matchly-game","storage":"memory",...}
```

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
(`math.js`, `world.js`, `mesher.js`, `engine.js`, `renderer.js`, `play.js`)
et l'API. Aucun réglage particulier n'est nécessaire pour le monde 3D.

## Note sur le plan gratuit

Un service Node gratuit **se met en veille après 15 min** d'inactivité : le
premier visiteur suivant attend ~30 à 50 s. Le jeu client (interface, rendu,
monde voxel) reste instantané ; seule l'API (Atelier, IA) reprend en veille.
Pour un service toujours chaud, passe sur l'instance **Starter**.
