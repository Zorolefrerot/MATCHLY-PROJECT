# Une lettre pour toi ❤️ — invitation romantique interactive

Une petite expérience web entièrement statique (HTML5 + CSS3 + JavaScript moderne,
sans dépendance ni build) : une enveloppe scellée s'ouvre en 3D, une lettre se
dévoile, un bouton « NON » fuit le doigt et la souris, et un « OUI » déclenche une
pluie de cœurs et l'écran du rendez-vous.

## Lancer le site

Le plus simple : **ouvrir `index.html`** dans un navigateur. Tout fonctionne en
local (`file://`), y compris la musique.

Pour un rendu identique à la mise en ligne (chemins absolus, cache, téléphone sur
le réseau local), servir le dossier :

```bash
# au choix
npx serve .            # puis ouvrir l'adresse affichée
python3 -m http.server 8000
```

Depuis la racine du dépôt, vous pouvez aussi générer une copie prête à publier :

```bash
npm run build:invitation   # → dist/invitation/
```

## Personnaliser (sans toucher au code)

Tout est dans **`config.js`** :

| Réglage | Description |
| --- | --- |
| `to` | Prénom de la personne invitée. Vide → « Coucou toi ! » |
| `date` | Jour, mois, année (`0` = prochaine occurrence automatique) |
| `place`, `placeQuery` | Lieu affiché et adresse utilisée pour Google Maps |
| `time` | Heure affichée (`"13h00"`) |
| `durationHours` | Durée du rendez-vous dans le fichier agenda `.ics` |
| `music` | Fichier audio, titre affiché, volume initial |
| `noMessages` | Petits mots du bouton NON (l'emoji est ajouté automatiquement) |
| `allowReplay` | Afficher ou non « Revoir la lettre » |

La date s'adapte : si le 11 janvier est déjà passé, le site propose directement
le 11 janvier suivant, et le fichier agenda est généré avec la bonne année.

### Remplacer la musique

1. Déposez votre fichier dans `assets/audio/` (MP3 de préférence).
2. Dans `config.js`, remplacez `music.src` par son nom, par exemple
   `"assets/audio/ma-chanson.mp3"`, et adaptez `music.title`.

> Utilisez uniquement une musique dont vous possédez les droits, libre de droits
> ou explicitement autorisée. Le fichier fourni (`love-theme.mp3`) est une piste
> instrumentale neutre, laissée comme **emplacement de démonstration** : elle a
> été réencodée et normalisée pour le web, sans métadonnées de provenance.
> Remplacez-la par votre morceau avant de partager le site.

## Mise en ligne

### Déjà en ligne (test sur téléphone)

| Adresse | Usage |
| --- | --- |
| **https://shopflow-rdc-test.vercel.app/lettre** | adresse courte, idéale à dicter/taper sur téléphone |
| https://shopflow-rdc-test.vercel.app/invitation/ | adresse complète |

Le déploiement Vercel est automatique à chaque fusion sur `main`.

### Version en un seul fichier (à envoyer tel quel)

```bash
npm run build:invitation-standalone          # dist/invitation-standalone.html (~2,4 Mo, audio inclus)
npm run build:invitation-standalone -- --no-audio   # ~470 Ko, audio à part
```

Cette page unique contient **tout en interne** (CSS, polices, emojis, scripts,
musique) : elle s'ouvre par double-clic en local, se partage par WhatsApp ou
s'héberge n'importe où, sans problème de type MIME ni de CORS.

### Hébergement de votre choix

Le dossier est 100 % statique : glissez `invitation/` (ou `dist/invitation/`)
sur Netlify Drop, Vercel, Render, GitHub Pages, ou n'importe quel hébergement.

> ⚠️ Les proxys de type jsDelivr / statically.io renvoient le HTML en texte brut :
> ils ne conviennent pas comme page d'entrée, seulement pour les assets.

Pour que l'aperçu de partage (WhatsApp, iMessage…) affiche la jolie carte,
publiez le site en HTTPS et vérifiez que `assets/og-preview.jpg` est accessible.

## Ce qui a été soigné

- **Enveloppe 3D** : sceau de cire (texture, reflet, inclinaison), rabat animé en
  `rotateX`, lettre qui monte, halo, rayons diffus, inclinaison au survol.
- **Lettre** : papier crème, bordure fine, lignes qui apparaissent en fondu
  décalé, défilement interne si besoin (avec dégradé de fin), boutons toujours
  visibles en bas de la carte.
- **Bouton NON fugitif** : détection de proximité à la souris, esquive au
  `touchstart`/`pointerdown` avant le clic, appui maintenu qui le fait céder,
  bulles taquines, jamais hors écran, jamais au-dessus du OUI.
- **OUI** : explosion de cœurs (canvas), pluie montante, ondulation du volume,
  transition douce vers la carte du rendez-vous.
- **Musique** : lecteur discret (lecture/pause, muet, volume), démarrage à la
  première interaction (règles navigateurs), coupure mémorisée.
- **Responsive** : téléphones Android/iPhone (y compris encoches et barre
  d'adresse via `svh`/`env(safe-area-inset-*)`), tablettes, ordinateurs,
  paysage sur mobile. Aucun défilement horizontal.
- **Accessibilité & confort** : navigation clavier (l'enveloppe est un vrai
  `<button>`), `aria-live` pour les messages, textes alternatifs, respect de
  `prefers-reduced-motion`.

## Structure

```
invitation/
├── index.html          # structure des trois scènes
├── config.js           # tous les réglages (date, lieu, musique, messages)
├── css/styles.css      # palette, enveloppe 3D, animations, responsive
├── js/app.js           # orchestration : enveloppe → lettre → célébration
├── js/runaway.js       # bouton NON fugitif (souris, tactile, clavier)
├── js/music.js         # lecteur audio
├── js/effects.js       # canvas : cœurs d'ambiance et explosion
└── assets/
    ├── audio/love-theme.mp3
    ├── emoji/*.svg      # Twemoji (CC-BY 4.0) pour un rendu identique partout
    ├── fonts/*.woff2    # Cormorant Garamond, Manrope, Great Vibes (OFL)
    ├── noise.png        # grain très léger
    └── og-preview.jpg   # aperçu de partage
```

Polices : Cormorant Garamond, Manrope et Great Vibes (SIL Open Font License),
hébergées localement — aucun appel réseau externe, aucune fuite de vie privée.
Émojis : Twemoji © Twitter/X, sous licence CC-BY 4.0 (voir
`assets/emoji/LICENSE-CC-BY-4.0.txt`).
