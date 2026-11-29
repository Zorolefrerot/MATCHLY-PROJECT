# Kinshasa la Belle — TP Développement Web I

Site vitrine statique consacré à Kinshasa, capitale de la République Démocratique du Congo.
Sujet 50 du catalogue : « Création d'un site web pour une ville ou une province de la RDC ».

UNIKIN · FASEG · Département d'Informatique de Gestion et Anglais des Affaires
Génie logiciel · L2 LMD · Année académique 2026-2027

## Technologies

- HTML5 pour la structure
- CSS3 personnalisé (`assets/css/style.css`)
- Bootstrap 5.3.9 (vendored localement) pour la mise en page responsive
- Bootstrap Icons 1.13.2 (vendored localement)
- JavaScript léger (`assets/js/main.js`), sans commentaire, pour : compteurs animés, filtre des sites, validation du formulaire maquette, bouton retour en haut, année du footer, apparition au scroll.

Aucun PHP, aucune base de données, aucune authentification, aucun traitement serveur.
Le formulaire de contact est une maquette non fonctionnelle (validation côté client uniquement).

## Pages (5 minimum imposé)

| Fichier | Rôle |
|---|---|
| `index.html` | Accueil |
| `presentation.html` | Présentation / histoire / géographie |
| `sites.html` | Page propre au sujet n°1 : sites remarquables (filtre + modales) |
| `culture-economie.html` | Page propre au sujet n°2 : culture & économie |
| `contact.html` | Contact (formulaire maquette, carte, FAQ, crédits) |

## Arborescence

```
tp-kinshasa/
├── index.html
├── presentation.html
├── sites.html
├── culture-economie.html
├── contact.html
└── assets/
    ├── css/style.css
    ├── js/main.js
    ├── fonts/ (Bricolage Grotesque, Manrope — woff2)
    ├── img/ (photos optimisées en .webp + favicon.svg)
    └── vendor/
        ├── bootstrap/ (bootstrap.min.css, bootstrap.bundle.min.js)
        └── bootstrap-icons/ (css + polices)
```

## Lancer en local

Ouvrir `index.html` dans un navigateur, ou servir le dossier :

```
python3 -m http.server 8080 --directory tp-kinshasa
```

puis visiter `http://localhost:8080`.

## Répartition indicative du travail (10 membres)

| Membre | Contribution |
|---|---|
| 1 | Coordination, charte graphique (palette drapeau RDC, typographies, logo) |
| 2 | Gabarit commun : navbar, footer, `style.css` |
| 3 | Page d'accueil (`index.html`) |
| 4 | Page présentation (`presentation.html`) — rédaction + intégration |
| 5 | Page sites remarquables (`sites.html`) — cards, filtre, modales |
| 6 | Page culture & économie (`culture-economie.html`) |
| 7 | Page contact (`contact.html`) — formulaire maquette, carte, FAQ |
| 8 | Recherche, tri et optimisation des images (WebP, redimensionnement) |
| 9 | Scripts JS (`main.js`) + tests responsive (mobile / tablette / PC) |
| 10 | Mise en ligne (GitHub Pages / Netlify), vérification des liens, rapport |

Chaque membre doit pouvoir expliquer sa contribution lors de la défense.

## Mise en ligne sur Render (URL publique exigée)

Le site est 100 % statique : aucun build, aucune variable d'environnement.
Un service `tp-kinshasa` (runtime `static`) est déjà déclaré dans le `render.yaml` à la racine du dépôt.

### Option A — Static Site manuel (le plus simple, recommandé)

1. Ouvrir [dashboard.render.com](https://dashboard.render.com/) et se connecter avec le compte GitHub qui a accès à `Zorolefrerot/MATCHLY-PROJECT`.
2. **New + → Static Site**.
3. Connecter le dépôt `Zorolefrerot/MATCHLY-PROJECT`.
4. Régler :
   - **Name** : `tp-kinshasa`
   - **Branch** : `arena/887c759c-matchly-project` (ou `main` une fois la branche fusionnée)
   - **Root Directory** : laisser vide
   - **Build Command** : laisser vide (ou `echo "no build"`)
   - **Publish Directory** : `tp-kinshasa`
5. **Create Static Site**. Render publie le dossier et fournit une URL `https://tp-kinshasa.onrender.com` (ou similaire).

### Option B — Blueprint (render.yaml)

Le `render.yaml` racine contient déjà trois services : `shopflow-site`, `matchly-fc-27` et `tp-kinshasa`.

1. **New + → Blueprint** et importer le dépôt.
2. Sélectionner la branche `arena/887c759c-matchly-project`.
3. Render crée / met à jour les services ; le service statique `tp-kinshasa` publie `./tp-kinshasa`.

Si les services ShopFlow / Matchly existent déjà, préférer l'option A pour ne pas les recréer.

### Après déploiement

- Vérifier que les 5 pages et les images s'affichent sur l'URL publique.
- Copier cette URL dans le rapport et le dépôt du TP (3 jours avant la défense).
- Une fois la branche fusionnée dans `main`, changer la branche du service Render vers `main`.

## Crédits

Images utilisées à des fins pédagogiques ; sources listées dans `contact.html` (section « Crédits & sources »).
Repères : UNESCO (rumba congolaise, 2021), Wikipédia, visit-kinshasa.com.
