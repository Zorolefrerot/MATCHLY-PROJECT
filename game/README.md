# MATCHLY — Interface style Minecraft

Reproduction de l'interface de Minecraft (menu principal, HUD en jeu, inventaire)
dans un dossier autonome, **sans aucune ressource externe** : toutes les textures
sont générées en SVG par le code, et la police pixel est embarquée en base64.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Structure des écrans : menu, jeu, pause, inventaire, multijoueur, options |
| `style.css` | Habillage « Minecraft » : boutons biseautés, panneaux gris, HUD, inventaire |
| `blocks.js` | Moteur de textures procédurales (28 blocs/objets + cœurs + faim + panorama) |
| `game.js` | Logique : navigation, HUD, inventaire avec glisser/déposer, options, serveur |
| `fonts.css` | Police Monocraft embarquée (WOFF2, ~7 Ko) |
| `preview/` | Captures de référence générées hors-ligne |

## Lancer

```bash
python3 -m http.server 8123     # puis ouvrir http://localhost:8123/game/
```

## Commandes

| Touche | Action |
|---|---|
| `E` | Ouvrir / fermer l'inventaire |
| `Échap` | Pause / fermer un panneau |
| `1`–`9` | Choisir un emplacement de la barre d'actions |
| Molette | Faire défiler la barre d'actions |
| Clic gauche sur un slot | Prendre / poser / échanger un objet |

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
