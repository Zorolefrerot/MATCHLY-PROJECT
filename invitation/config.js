/* ============================================================================
   CONFIGURATION DE L'INVITATION  ❤️
   ----------------------------------------------------------------------------
   Tout se personnalise ici, sans toucher au reste du code.
   Modifie les valeurs entre guillemets, enregistre, recharge la page : c'est fait.
   ========================================================================== */

window.INVITATION_CONFIG = {
  /* Prénom de la personne invitée (facultatif).
     Exemple : "Sarah"  →  la lettre dira « Coucou Sarah ! »
     Laisser vide pour garder « Coucou toi ! ». */
  to: "",

  /* ------------------------------------------------------------------------
     LE RENDEZ-VOUS
     La date s'adapte automatiquement : si le 11 janvier de cette année est
     déjà passé, le site visera le 11 janvier de l'année suivante.
     ------------------------------------------------------------------------ */
  date: {
    day: 11,
    month: 1,          // 1 = janvier, 2 = février, …
    year: 0,           // 0 = prochaine occurrence automatique, sinon ex. 2027
  },

  place: "Premier Mall",
  placeQuery: "Premier Mall, Kinshasa", // utilisé pour le lien Google Maps
  time: "13h00",
  durationHours: 3,   // durée utilisée pour le fichier calendrier (.ics)

  /* ------------------------------------------------------------------------
     MUSIQUE DE FOND
     ------------------------------------------------------------------------
     Le fichier fourni est `assets/audio/love-theme.mp3`.
     Pour mettre TA chanson : dépose un fichier dans assets/audio/ et écris
     son nom dans `src`. Utilise uniquement une musique dont tu possèdes les
     droits (ou une source libre de droits / autorisée).
     ------------------------------------------------------------------------ */
  music: {
    src: "assets/audio/love-theme.mp3",
    title: "Notre petite mélodie",
    subtitle: "Musique libre de droits",
    volume: 0.55,      // volume initial entre 0 et 1
  },

  /* ------------------------------------------------------------------------
     PETITS MOTS DU BOUTON NON
     Chaque fois qu'il s'enfuit, le bouton NON laisse un message.
     Ajoute, retire ou réécris ces phrases comme tu veux.
     ------------------------------------------------------------------------ */
  /* L'emoji est ajouté automatiquement : pas besoin de le taper ici. */
  noMessages: [
    "T'es sûre ?",
    "Réfléchis encore un peu…",
    "Il a l'air sympa, ce rendez-vous",
    "Tu es rapide ! Moi aussi",
    "Le OUI a l'air plus doux, non ?",
    "Petit cœur, dis oui…",
    "Vraiment ? Je commence à douter",
    "Ce rendez-vous t'attend",
    "Bon… le NON est un peu timide",
    "File vite vers le OUI",
  ],

  /* Message affiché si (par miracle) quelqu'un arrive à cliquer sur NON. */
  noCaughtMessage: "Oups… ce bouton est cassé. Essayons le OUI ?",

  /* ------------------------------------------------------------------------
     FINAL : bouton « Rejouer » de l'écran de célébration.
     true  = recharge la page et rejoue toute l'expérience
     false = masque le bouton
     ------------------------------------------------------------------------ */
  allowReplay: true,
};
