# Terrain 3D — sable & herbe

Un petit jeu web 3D minimaliste : une surface plane de terre, **juste du sable et de l'herbe, rien d'autre**.
On s'y promène au sol, et c'est tout.

## Jouer

Ouvrir le lien du service Render → on débouche **directement sur le terrain**,
pas de page d'accueil intermédiaire.

## Commandes

| Touche | Action |
| --- | --- |
| `W` `A` `S` `D` ou flèches | avancer / tourner |
| `Maj` | courant |
| Clic + glisser (ou tactile) | regarder |
| `H` | réafficher l'aide |

Le terrain est un sol plat de 1000 × 1000 unités, dont la texture
(sable / herbe) est générée procéduralement en canvas — aucune ressource
externe, Three.js est vendored dans `vendor/`.

## Architecture

Web service Node (`server.mjs`) qui sert le jeu et expose `/api/health`
pour le health check Render. Les routes `/api/*` sont prêtes à accueillir
de la logique backend pour la suite. Trois.js est vendored dans `vendor/`,
le jeu ne dépend d'aucune ressource externe.

| Route | Rôle |
| --- | --- |
| `/` | le jeu (index.html servi directement à la racine) |
| `/api/health` | health check → `{ "status": "ok" }` |

## Hébergement sur Render

Le service est déjà déclaré dans le `render.yaml` à la racine du dépôt
(service **`terrain-3d`**, type **Web Service**, `rootDir: terrain`).

**Via le Blueprint (recommandé) :**

1. Ouvrir [dashboard.render.com](https://dashboard.render.com/) et connecter
   le compte GitHub qui a accès à ce dépôt.
2. **New + → Blueprint** et importer `Zorolefrerot/MATCHLY-PROJECT`.
3. Vérifier que le service **`terrain-3d`** est de type **Web Service**
   (`runtime: node`) avec `rootDir: terrain`.
4. Confirmer la création : Render lance `npm run build` puis `npm start`,
   et le lien du service ouvre directement le terrain.

**Service manuel :**

- **Type :** Web Service
- **Runtime :** Node
- **Branch :** `arena/a68b9085-matchly-project`
- **Root Directory :** `terrain`
- **Build Command :** `npm run build`
- **Start Command :** `npm start`
- **Health Check Path :** `/api/health`

Le déploiement automatique est activé : chaque push sur la branche
relance la mise en ligne.

## Tester en local

```bash
cd terrain
npm start
# ouvrir http://localhost:8000
```
