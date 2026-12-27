# MATCHLY — Monde voxel 3D + plateforme d'applications

Jeu **open world façon Minecraft** en WebGL (sans aucune bibliothèque externe),
aux côtés de la plateforme « crée ta propre application ».

Tout est **embarqué et autonome** : les textures sont générées en SVG par le
code, la police pixel est en base64, les ressources du jeu ne déclenchent
aucune requête réseau. Seul le web service Node contacte l'API qu'il expose.

Hébergé comme **web service Node** : il sert l'interface et expose l'API de la
plateforme (création, publication, exécution sandboxée dans le navigateur) ainsi
qu'un relais IA qui garde la clé côté serveur.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Écrans : menu, jeu 3D, pause, inventaire, multijoueur, options, Atelier |
| `style.css` | Habillage « Minecraft » + disposition paysage, commandes tactiles 3D |
| `blocks.js` | Moteur de textures procédurales (blocs/objets + cœurs + faim + panorama) |
| `math.js` | Matrices 4×4, projection, caméra, extraction du frustum |
| `world.js` | Génération du monde : chunks, biomes, grottes, minerais, arbres, eau |
| `mesher.js` | Maillage des faces visibles + occlusion ambiante (AO) |
| `engine.js` | Physique, collisions, marche/sprint/saut/nage, vol, raycast, minage |
| `renderer.js` | Rendu WebGL : atlas, shaders, brouillard, cycle jour/nuit |
| `play.js` | Boucle de jeu : streaming de chunks, entrées clavier/souris/tactile |
| `game.js` | Logique d'interface : navigation, HUD, inventaire, options |
| `creator.js` | Atelier : éditeur d'applications + exécution en iframe sandboxée |
| `server.mjs` | Service web : fichiers statiques + API applications + relais IA |
| `lib/apps-store.mjs` | Stockage des applications (Supabase ou mémoire) |
| `lib/gemini-proxy.mjs` | Relais IA (la clé ne sort jamais du serveur) |
| `build.mjs` | Assemble le dossier `public/` publié |
| `fonts.css` | Police Monocraft embarquée (WOFF2, ~7 Ko) |
| `preview/` | Captures de référence générées hors-ligne |

## Lancer

```bash
npm ci             # jsdom et analyseur GLSL ES pour les tests
npm start          # build + serveur sur http://localhost:3000
npm test           # 93 tests (monde, rendu, interface, API)
```

Les shaders sont analysés de façon synchrone pendant les tests. Si WebGL ou
un shader échoue au lancement, l'interface affiche le journal technique au
lieu de présenter toute erreur comme une absence de WebGL.

### Graine du monde

Le monde est tiré au sort à chaque partie. Pour retrouver **exactement** le
même monde — partage d'une partie, reproduction d'un bug, comparaison de
captures — on peut imposer la graine :

- `http://localhost:3000/?seed=4242` dans l'adresse du navigateur ;
- `MATCHLY_SEED=4242` dans l'environnement du serveur Node.

La même graine produit toujours le même terrain, les mêmes biomes et les
mêmes mines.

## Le monde

Un monde **infini** généré à la demande autour du joueur, par morceaux de
16 × 16 colonnes sur 64 blocs de haut.

- **Biomes** : plaines, forêt, désert, montagnes, neige (bruit de température
  et d'humidité).
- **Terrain** : bruit fractal avec crêtes, falaises, vallées et lacs.
- **Grottes** : bruit 3D sous la surface, échantillonné sur grille grossière.
- **Minerais** : charbon, fer, or, redstone, diamant, répartis par profondeur.
- **Arbres** : placement déterministe en coordonnées monde, donc continus
  d'un morceau à l'autre (aucune trou de forêt aux frontières).
- **Eau** : niveau de mer, nage, et verre translucide.

### Rendu

Un seul shader, trois passes par morceau :

1. **opaque** — pierre, terre, bois ;
2. **cutout** — feuillage, dont les pixels transparents sont percés ;
3. **translucide** — eau et verre, mélangés par alpha.

Les textures sont regroupées dans un **atlas** construit à partir des SVG de
`blocks.js`. L'atlas est un carré en puissance de deux (512 × 512) : chaque
cellule de 64 × 64 px contient une tuile de 32 × 32 px entourée d'une
**bordure répliquée** de 16 px. Cette marge empêche les niveaux de détail
(`LINEAR_MIPMAP_LINEAR`) de faire déborder la texture voisine dans la
cellule, ce qui faisait scintiller le lointain. Les UV portent la coordonnée
locale de la face et la cellule d'atlas ; l'échantillonnage suit exactement
la même géométrie que la construction de l'atlas
(`cellule × 64 + 16 + uv × 32`).

Le streaming des morceaux est **temporel** : la boucle de jeu ne maillage
au plus que trois morceaux par image et s'arrête dès que le budget de 6 ms
est atteint. Le décor reste fluide, même quand le joueur traverse une zone
entièrement nouvelle.

## Commandes

| Touche | Action |
|---|---|
| `Z Q S D` / `W A S D` / flèches | Se déplacer |
| `Espace` | Sauter (ou monter en vol) |
| `Maj` | Courir |
| Souris | Regarder autour de soi (clic pour capturer le pointeur) |
| Clic gauche | Miner (durée selon la dureté du bloc) |
| Clic droit | Poser le bloc sélectionné |
| `E` | Ouvrir / fermer l'inventaire |
| `Échap` | Pause / fermer un panneau |
| `1`–`9` | Choisir un emplacement de la barre d'actions |
| Molette | Faire défiler la barre d'actions |
| `F` | Voler (mode creative) |

## Sur téléphone (Android / iOS)

Le jeu **se joue en paysage** : un overlay invite à tourner l'appareil, et le
bouton de plein écran demande le verrouillage d'orientation.

- **Bouton gauche** : joystick de déplacement
- **Bouton droit** : glissement pour regarder autour de soi
- **⛏ / ▣ / ▲** : miner, poser, sauter
- **» / ✈** : courir, voler

## L'API

Voir `DEPLOY.md` pour le tableau complet des routes et l'authentification.

## Textures disponibles

Blocs : `grass`, `grass_top`, `dirt`, `stone`, `sand`, `water`, `gravel`,
`obsidian`, `planks`, `log`, `log_top`, `cobblestone`, `glass`, `tnt`,
`crafting_table`, `furnace`, `chest`, `bookshelf`, `leaves`,
`diamond_ore`, `coal_ore`, `iron_ore`, `gold_ore`, `redstone_ore`.
Objets : `torch`, `apple`, `sword`, `pickaxe`, `book`, `bread`, `stick`, `diamond`.

API exposée par `blocks.js` : `window.MC = { textures, hearts, food, panorama }`
(chaque valeur est une data-URI `image/svg+xml`).

## Crédits

- Police **Monocraft** — Idrees Inc., SIL Open Font License 1.1
  (https://github.com/IdreesInc/Monocraft), sous-ensemble WOFF2 embarqué dans `fonts.css`.
- Textures, icônes et panorama : générés par `blocks.js`, style pixel-art original
  inspiré du jeu voxel — aucune image de Minecraft n'est utilisée.
