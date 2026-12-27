# Déploiement sur Render — MATCHLY

L'interface est **100 % statique** : HTML + CSS + JS, aucune ressource externe,
aucune variable d'environnement, aucune base de données. Le build consiste
simplement à assembler les fichiers dans `game/public/`.

---

## Option 1 — Créer le service depuis le dashboard Render (recommandé)

Dans Render : **New +** → **Static Site**

| Champ du formulaire | Valeur à saisir |
|---|---|
| **Name** | `matchly-game` (ou le nom de ton choix) |
| **Repository** | `Zorolefrerot/MATCHLY-PROJECT` |
| **Branch** | `arena/433ae8c6-matchly-project` *(la branche courante)* |
| **Root Directory** | `game` |
| **Build Command** | `npm run build` |
| **Publish Directory** | `public` |
| **Environment** | `Production` |
| **Node Version** | `20` *(Render le détecte ; 18+ suffit)* |
| **Auto-Deploy** | `Yes` |

Aucune variable d'environnement à ajouter. Laisse `Build Filter` vide
(pas d'exclusion de fichiers).

➜ Ensuite : **Create Static Site**. Le build démarre, puis ton jeu est
disponible sur `https://matchly-game.onrender.com`.

---

## Option 2 — Blueprint (tout d'un coup)

Le `render.yaml` de la racine du dépôt contient déjà le service :

```yaml
  - type: web
    name: matchly-game
    runtime: static
    rootDir: game
    buildCommand: npm run build
    staticPublishPath: ./public
    pullRequestPreviewsEnabled: true
    autoDeploy: true
```

Dans Render : **New +** → **Blueprint** → sélectionne le dépôt.
Render lit le `render.yaml` et crée les services manquants.

> ⚠️ Le service `shopflow-site` du `render.yaml` pointe vers la branche
> `arena/0b9f89cc-matchly-project`. Si tu veux que ShopFlow se reconstruise
> avec tes commits actuels, remplace cette valeur par
> `arena/433ae8c6-matchly-project` (ou supprime la ligne `branch:`).

---

## Vérifier que tout est bon

```bash
# build local (identique à ce que Render exécute)
cd game && npm run build

# tester le résultat servi en HTTP
cd game/public && python3 -m http.server 8000
# → http://localhost:8000
```

Puis dans le navigateur : menu → **Jouer en solo** → `E` pour l'inventaire.

---

## Ce qui est publié

| Fichier | Rôle |
|---|---|
| `index.html` | Structure des écrans |
| `style.css` | Habillage Minecraft + responsive mobile |
| `fonts.css` | Police Monocraft en base64 (7 Ko) |
| `blocks.js` | Générateur de textures procédurales |
| `game.js` | Logique d'interface (HUD, inventaire, options) |
| `favicon.svg` | Icône de l'onglet |
| `_headers` | En-têtes HTTP (cache, sécurité) |
| `FONTS-LICENSE.txt` | Licence de la police (OFL) |

**Poids total : ~90 Ko.** Aucune requête vers un tiers : le site fonctionne
même si Google Fonts est bloqué.

---

## Nom de domaine personnalisé

Dans Render : ton service → **Settings** → **Custom Domains** → ajoute
`jeu.tondomaine.com`. Render génère automatiquement le certificat HTTPS
(Let's Encrypt) et redirige `www` si tu le souhaites.
