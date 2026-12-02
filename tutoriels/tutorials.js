const list = document.querySelector('#topic-list');
const search = document.querySelector('#topic-search');
const titleEl = document.querySelector('#guide-title');
const summaryEl = document.querySelector('#guide-summary');
const stepsEl = document.querySelector('#guide-steps');
const statusEl = document.querySelector('#play-status');
const kickerEl = document.querySelector('#player-kicker');
const noteEl = document.querySelector('#guide-note');
const emptyEl = document.querySelector('#empty-state');

const guides = [
  {
    id:'add', icon:'＋', title:'Comment ajouter un article ?', short:'Nom, catégorie, photo, quantité et prix.', kind:'add',
    summary:'Ajoutez au catalogue les articles vendus par votre boutique. Cette maquette utilise uniquement des exemples fictifs.',
    steps:['Ouvrez « Marchandises & Stock », puis « Ajouter une marchandise ».','Saisissez le nom et la catégorie de l’article.','Ajoutez une photo si vous le souhaitez, puis indiquez l’unité, la quantité, le prix d’achat, le prix de vente et le seuil d’alerte.','La maquette s’arrête avant l’enregistrement : aucun article n’est créé par ce tutoriel.'],
  },
  {
    id:'stock', icon:'▤', title:'Comment consulter le stock ?', short:'Recherche, quantités et actions d’article.', kind:'stock',
    summary:'La page « Mes Marchandises & Stock » permet de rechercher les articles, consulter leurs quantités et ouvrir leurs actions.',
    steps:['Ouvrez « Mes Marchandises & Stock ».','Recherchez un article ou parcourez le tableau et les cartes.','Vérifiez la quantité et le seuil d’alerte défini pour cet article.','« + Stock » ouvre la saisie d’un arrivage; cette démonstration ne modifie pas le stock.'],
  },
  {
    id:'sale', icon:'◎', title:'Comment préparer un ticket ?', short:'Articles, paiement et choix des frais de livraison.', kind:'sale',
    summary:'Parcourez le vrai parcours de caisse en mode illustratif : la démonstration s’arrête avant la confirmation et ne crée jamais de vente.',
    steps:['Ouvrez « Caisse & Vente Rapide » et ajoutez un article au ticket avec « Facture + ».','Ajustez les quantités dans le ticket et choisissez le mode de paiement à titre d’exemple.','Choisissez « Sans frais » ou « Avec frais » de livraison; le montant ajouté dépend de la saisie du vendeur.','Vérifiez le total et la monnaie à rendre. Le tutoriel s’arrête avant toute validation : aucune vente n’est enregistrée.'],
  },
  {
    id:'receipt', icon:'▧', title:'Comment vérifier un reçu ?', short:'Aperçu, Image PNG, impression et WhatsApp.', kind:'receipt',
    summary:'Le reçu comporte un aperçu et les formats proposés dans l’application. Les exemples et actions montrés ici restent simulés.',
    steps:['Consultez l’aperçu schématique du reçu et relisez les articles, le total et les frais éventuels.','Au besoin, ouvrez « Infos client / livraison » pour vérifier les champs facultatifs.','Les options proposées sont « Image PNG », « Imprimer » et « Envoyer sur WhatsApp ».','Cette maquette ne télécharge aucun fichier, n’ouvre pas WhatsApp et n’envoie aucun message.'],
  },
  {
    id:'credits', icon:'◷', title:'Comment consulter le carnet des crédits ?', short:'Soldes restants, avances notées et rappels.', kind:'credits',
    summary:'Le carnet suit les crédits et les avances saisies par le commerçant. ShopFlow ne reçoit ni ne traite l’argent d’une avance.',
    steps:['Ouvrez « Carnet Bon / Crédit Clients » depuis « Plus ».','Consultez le montant restant et les avances déjà enregistrées.','« Encaisser avance » sert à noter une avance reçue hors de l’application; le tutoriel ne crée pas de paiement.','« Rappel WhatsApp » prépare un message à vérifier. Aucun message n’est envoyé par cette maquette.'],
  },
  {
    id:'currency', icon:'¤', title:'Comment changer rapidement de devise ?', short:'Passer de FC à USD depuis l’en-tête.', kind:'currency',
    summary:'Le bouton de devise dans l’en-tête de gestion bascule l’affichage sans passer par Paramètres.',
    steps:['Repérez le bouton FC / USD près du nom ShopFlow.','Touchez-le pour afficher les montants dans l’autre devise.','Le taux initial est de 2 400 FC pour 1 USD; un taux personnalisé de la boutique peut être conservé.','Cette bascule ne lance ni ne modifie aucun paiement.'],
  },
  {
    id:'ai', icon:'✦', title:'Comment poser une question à ShopFlow AI ?', short:'Question, réponse et vérification.', kind:'ai',
    summary:'Les réponses en ligne dépendent de la connexion et de la disponibilité du service. Elles doivent être vérifiées.',
    steps:['Ouvrez « ShopFlow AI » depuis « Plus ».','Posez une question, par exemple : « Comment ajouter un article ? ».','Lisez la réponse et vérifiez les informations avant de les utiliser.','La démonstration n’analyse aucune donnée de boutique et ne déclenche aucune action.'],
  },
  {
    id:'shop', icon:'⌂', title:'Comment créer ma boutique ?', short:'La création se fait dans l’application, pas sur la vitrine.', kind:'shop',
    summary:'Le site public présente ShopFlow; il ne crée pas de boutique. La création se déroule dans l’application.',
    steps:['Installez ou ouvrez l’application ShopFlow.','Suivez le parcours d’inscription / création de boutique dans l’application.','Renseignez les informations demandées dans cet espace sécurisé.','Cette page d’aide ne crée aucun compte et ne collecte pas vos informations.'],
  },
  {
    id:'subscription', icon:'◇', title:'Comment consulter les formules ?', short:'Tarifs mensuels et annuels informatifs.', kind:'subscription',
    summary:'Les prix affichés sont informatifs. Le choix d’une formule n’active aucun paiement réel.',
    steps:['Ouvrez « Abonnement » dans l’application ou consultez les formules de la vitrine.','Mensuel : Starter 5 USD / 12 000 FC; Pro 12 USD / 28 800 FC; Business 25 USD / 60 000 FC.','Annuel : Starter 50 USD / 120 000 FC; Pro 120 USD / 288 000 FC; Business 250 USD / 600 000 FC — 10 mois facturés sur 12.','Taux public : 1 USD = 2 400 FC. Cette maquette n’accepte aucun paiement.'],
    note:'Les tarifs restent informatifs. Aucun prestataire ni paiement réel n’est activé par cette démonstration.',
  },
  {
    id:'backup', icon:'↧', title:'Comment sauvegarder mes données ?', short:'Consulter les options de sauvegarde disponibles.', kind:'backup',
    summary:'Les options de sauvegarde dépendent de l’appareil et de la version ShopFlow; vérifiez toujours le résultat avant de changer de téléphone.',
    steps:['Ouvrez les paramètres de l’application.','Repérez les commandes de sauvegarde ou d’export disponibles dans votre version.','Conservez une copie dans un endroit sûr et vérifiez qu’elle est accessible.','Cette maquette ne lit, n’exporte ni ne supprime aucune donnée.'],
  },
];

let selected = guides[0];
const screenContent = document.querySelector('#screen-content');
const screenTitle = document.querySelector('#screen-title');

const money = (n) => `${n.toLocaleString('fr-FR')} FC`;
const productRows = [
  { name: 'Collier doré délicat', category: 'Bijoux', price: 45000, stock: 12, gain: 17000, image: '../app/products/bijoux-collection.png' },
  { name: 'Bracelet perlé', category: 'Bijoux', price: 28000, stock: 18, gain: 12000, image: '../app/products/bijoux-collection.png' },
];
const row = (name, value, note = '') => `<div class="app-row"><span>${name}</span><strong>${value}</strong>${note ? `<small>${note}</small>` : ''}</div>`;
const action = (label, tone = '') => `<div class="app-action ${tone}">${label}</div>`;
const field = (label, placeholder = 'Saisir ici') => `<div class="app-field"><small>${label}</small><span>${placeholder}</span></div>`;

function renderScreen(guide) {
  const bottom = `<nav class="app-bottom"><span>⌂<small>Accueil</small></span><span>▣<small>Vendre</small></span><span>▤<small>Stock</small></span><span>•••<small>Plus</small></span></nav>`;
  let title = 'Accueil';
  let content = '';
  switch (guide.kind) {
    case 'add':
      title = 'Ajouter une marchandise';
      content = `<div class="app-summary"><small>Nouvel article</small><strong>Informations du produit</strong></div>${field('Nom de la marchandise *', 'Ex. Collier doré')}${field('Catégorie', 'Bijoux　⌄')}${field('Unité / quantité', 'Pièce　　1')}${field('Prix d’achat (FC)', '28 000')}${field('Prix de vente (FC)', '45 000')}${field('Alerte stock bas', '5')}${action('Ajouter au stock', 'green')}`;
      break;
    case 'stock':
      title = 'Mes Marchandises & Stock';
      content = `${action('+ Ajouter une marchandise', 'green')}<div class="app-search">⌕　Filtrer vos marchandises...</div><div class="app-switch"><b>Tableau complet</b><span>Cartes photos</span></div>${productRows.map(p => `<div class="product-row"><img class="product-thumb" src="${p.image}" alt="" /><div class="product-copy"><strong>${p.name}</strong><small>${p.category} · Gain/u : +${money(p.gain)}</small><b>${money(p.price)}</b></div><span class="stock-pill">Stock: ${p.stock}</span></div>`).join('')}${action('+ Stock　　+1 Vendu')}`;
      break;
    case 'sale':
      title = 'Caisse & Vente Rapide';
      content = `<div class="app-switch"><b>Catalogue</b><span>Historique</span></div><div class="app-search">⌕　Rechercher un article...</div>${productRows.map(p => `<div class="product-row"><img class="product-thumb" src="${p.image}" alt="" /><div class="product-copy"><strong>${p.name}</strong><small>Stock disponible : ${p.stock}</small><b>${money(p.price)}</b></div><button class="mini-add">Facture +</button></div>`).join('')}<div class="app-summary"><small>Ticket · 2 articles</small><strong>Total　73 000 FC</strong></div><div class="app-switch"><span>Cash</span><b>Mobile Money</b></div>${field('Livraison', 'Sans frais　○　Avec frais')}${action('Valider + Générer Reçu Image WhatsApp', 'blue')}${action('Encaisser rapidement sans reçu')}`;
      break;
    case 'receipt':
      title = 'Aperçu du reçu';
      content = `<div class="receipt-card"><div class="receipt-brand"><span class="store-mark">SF</span><div><strong>Ma Boutique</strong><small>Kinshasa · Reçu de vente</small></div></div><div class="receipt-line"><span>1 × Collier doré délicat</span><b>45 000 FC</b></div><div class="receipt-line"><span>1 × Bracelet perlé</span><b>28 000 FC</b></div><div class="receipt-total"><span>Total</span><strong>73 000 FC</strong></div><small class="receipt-foot">Paiement : Mobile Money · Exemple fictif</small></div>${field('Infos client / livraison', 'Facultatif')}${action('Image PNG　　Imprimer')}${action('Envoyer sur WhatsApp', 'green')}`;
      break;
    case 'credits':
      title = 'Carnet Bon / Crédit Clients';
      content = `${action('+ Ajouter un crédit', 'green')}<div class="app-summary"><small>Client exemple</small><strong>Commande : 195 000 FC</strong></div><div class="credit-bar"><span>Avance enregistrée</span><b>100 000 FC</b></div><div class="credit-due"><small>Reste à payer</small><strong>95 000 FC</strong></div>${field('Échéance', 'À définir')}${action('Encaisser avance')}${action('Rappel WhatsApp', 'green')}`;
      break;
    case 'currency':
      title = 'Paramètres de devise';
      content = `<div class="app-summary"><small>Devise affichée</small><strong>FC　⌄</strong></div>${row('Taux de conversion', '1 USD = 2 400 FC')}${action('FC　⇄　USD', 'blue')}<p class="app-hint">Le bouton FC / USD de l’en-tête permet aussi de basculer rapidement l’affichage.</p>`;
      break;
    case 'ai':
      title = 'ShopFlow AI';
      content = `<div class="ai-greeting"><span class="ai-spark">✦</span><strong>Bonjour ! Comment puis-je vous aider ?</strong><small>Posez une question sur la gestion de votre boutique.</small></div><div class="chat-bubble">Comment ajouter un article ?</div><div class="chat-answer">Ouvrez <b>Mes Marchandises & Stock</b>, puis touchez <b>Ajouter une marchandise</b>. Renseignez le nom, la quantité et les prix.</div>${field('Votre message', 'Écrivez votre question...')}${action('Envoyer', 'blue')}`;
      break;
    case 'shop':
      title = 'Créer ma boutique';
      content = `<div class="app-summary"><small>Bienvenue sur ShopFlow</small><strong>Votre boutique, en quelques étapes</strong></div>${field('Nom de la boutique', 'Ex. Boutique Nzambe')}${field('Votre nom', 'Saisir votre nom')}${field('Téléphone WhatsApp', '+243...')}${field('Devise principale', 'FC　⌄')}${action('Continuer', 'blue')}<p class="app-hint">Les informations sont saisies dans l’application, pas sur cette vitrine.</p>`;
      break;
    case 'subscription':
      title = 'Abonnement';
      content = `<div class="app-summary"><small>Votre formule actuelle</small><strong>Pro · accès de test</strong></div>${row('Starter', '5 USD / mois')}${row('Pro', '12 USD / mois')}${row('Business', '25 USD / mois')}<div class="app-hint">Tarifs affichés à titre informatif · 1 USD = 2 400 FC</div>${action('Voir les formules', 'blue')}`;
      break;
    case 'backup':
      title = 'Paramètres';
      content = `<div class="app-switch"><b>Compte</b><span>Préférences</span></div><div class="app-summary"><small>Données de la boutique</small><strong>Sauvegarde & export</strong></div>${row('Exporter les données', '›', 'Enregistrer une copie de vos informations')}${row('Importer une sauvegarde', '›', 'Restaurer une copie existante')}<div class="app-hint">Vérifiez toujours le fichier avant de changer d’appareil.</div>${action('Ouvrir les options')}`;
      break;
  }
  screenTitle.textContent = title;
  screenContent.innerHTML = content + bottom;
  screenContent.dataset.guide = guide.kind;
}

function selectGuide(guide) {
  selected = guide;
  document.querySelectorAll('.topic').forEach((button) => button.setAttribute('aria-current', String(button.dataset.id === guide.id)));
  kickerEl.textContent = guide.kind === 'subscription' ? 'INFORMATION ABONNEMENT' : 'GUIDE VISUEL SHOPFLOW';
  titleEl.textContent = guide.title;
  summaryEl.textContent = guide.summary;
  stepsEl.replaceChildren(...guide.steps.map((step) => { const li = document.createElement('li'); li.textContent = step; return li; }));
  noteEl.textContent = guide.note || 'Maquette visuelle basée sur les vrais libellés et parcours de ShopFlow. Les données sont fictives : aucune vente, modification de stock, avance, export, paiement ou message WhatsApp n’est exécuté.';
  renderScreen(guide);
  statusEl.textContent = 'Maquette statique · données fictives · aucune action exécutée.';
}
function paintList(filter = '') {
  const q = filter.trim().toLocaleLowerCase('fr');
  const visible = guides.filter((g) => `${g.title} ${g.short} ${g.summary}`.toLocaleLowerCase('fr').includes(q));
  list.replaceChildren(...visible.map((g) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'topic'; button.dataset.id = g.id; button.setAttribute('role', 'listitem'); button.setAttribute('aria-current', String(g.id === selected.id));
    const icon = document.createElement('span'); icon.className = 'topic-icon'; icon.textContent = g.icon;
    const text = document.createElement('span'); const b = document.createElement('b'); b.textContent = g.title; const small = document.createElement('small'); small.textContent = g.short; text.append(b, small);
    const arrow = document.createElement('span'); arrow.className = 'topic-arrow'; arrow.textContent = '→'; button.append(icon, text, arrow); button.addEventListener('click', () => selectGuide(g)); return button;
  }));
  emptyEl.style.display = visible.length ? 'none' : 'block';
}
search.addEventListener('input', () => paintList(search.value));
paintList();
selectGuide(guides[0]);
