# MATCHLY — Interface style Minecraft + plateforme d'applications

Reproduction de l'interface de Minecraft (menu principal, HUD en jeu, inventaire)
dans un dossier autonome, **sans aucune ressource externe** : toutes les textures
sont générées en SVG par le code, et la police pixel est embarquée en base64.

Hébergé comme **web service Node** : il sert l'interface et expose l'API de la
plateforme « crée ta propre application » (création, publication, exécution
sandboxée dans le navigateur) ainsi qu'un relais IA qui garde la clé côté serveur.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Structure des écrans : menu, jeu, pause, inventaire, multijoueur, options |
| `style.css` | Habillage « Minecraft » : boutons biseautés, panneaux gris, HUD, inventaire |
| `blocks.js` | Moteur de textures procédurales (28 blocs/objets + cœurs + faim + panorama) |
| `game.js` | Logique : navigation, HUD, inventaire avec glisser/déposer, options, serveur |
| `creator.js` | Atelier : éditeur d'applications + exécution en iframe sandboxée |
| `server.mjs` | Service web : fichiers statiques + API applications + relais IA |
| `lib/apps-store.mjs` | Stockage des applications (Supabase ou mémoire) |
| `lib/gemini-proxy.mjs` | Relais IA (la clé ne sort jamais du serveur) |
| `build.mjs` | Assemble le dossier `public/` publié |
| `fonts.css` | Police Monocraft embarquée (WOFF2, ~7 Ko) |
| `preview/` | Captures de référence générées hors-ligne |

## Lancer

```bash
npm install        # aucune dépendance, mais génère package-lock.json
npm start          # build + serveur sur http://localhost:3000
npm test           # tests de l'API (node --test)
```

## L'API

Voir `DEPLOY.md` pour le tableau complet des routes et l'authentification.

## Commandes

| Touche | Action |
|---|---|
| `E` | Ouvrir / fermer l'inventaire |
| `Échap` | Pause / fermer un panneau |
| `1`–`9` | Choisir un emplacement de la barre d'actions |
| Molette | Faire défiler la barre d'actions |
| Clic gauche sur un slot | Prendre / poser / échanger un objet |

## Sur téléphone (Android / iOS)

L'interface s'adapte automatiquement aux écrans tactiles :

- **Barre d'actions** : balayez horizontalement pour changer d'emplacement
- **Inventaire** : touchez un slot pour prendre un objet, puis touchez un autre
  slot pour le poser ou l'échanger — l'objet suit votre doigt
- **Bouton ⛶** (haut à droite en jeu) : passe en plein écran
- Les panneaux se rétrécissent automatiquement s'ils dépassent la largeur
  de l'écran ; les écrans superposés deviennent défilables

La grille d'inventaire (9 colonnes) et la barre d'action sont redimensionnées
sous 620 px de large pour tenir dans un écran de 360 px.

## Textures disponibles

Blocs : `grass`, `dirt`, `stone`, `sand`, `gravel`, `obsidian`, `planks`, `log`,
`cobblestone`, `glass`, `tnt`, `crafting_table`, `furnace`, `chest`, `bookshelf`,
`diamond_ore`, `coal_ore`, `iron_ore`, `gold_ore`, `redstone_ore`.
Objets : `torch`, `apple`, `sword`, `pickaxe`, `book`, `bread`, `stick`, `diamond`.

API exposée par `blocks.js` : `window.MC = { textures, hearts, food, panorama }`
(chaque valeur est une data-URI `image/svg+xml`).

## Crédits

- Police **Monocraft** — Idrees Inc., SIL Open Font License 1.1
  (https://github.com/IdreesInc/Monocraft), sous-ensemble WOFF2 embarqué dans `fonts.css`.
- Textures, icônes et panorama : générés par `blocks.js`, style pixel-art original
  inspiré du jeu voxel — aucune image de Minecraft n'est utilisée.
