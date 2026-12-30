import React from 'react';
import { PhoneScreenCapture } from './ScreenshotsGuidePage';

const VISUAL_GUIDES = [
  { id: 'cap-dashboard', number: '01', title: 'Accueil et premières étapes', description: 'L’accueil oriente vers la création du catalogue, puis vers la caisse.' },
  { id: 'cap-pos', number: '02', title: 'Préparer une vente', description: 'Parcourez le catalogue, préparez un ticket et vérifiez les modes de paiement et la livraison.' },
  { id: 'cap-receipt', number: '03', title: 'Relire un reçu', description: 'Vérifiez les lignes, le total et les options de partage proposées.' },
  { id: 'cap-stock', number: '04', title: 'Consulter le stock', description: 'Retrouvez les articles avec la recherche, les vues tableau/cartes et les actions de stock.' },
  { id: 'cap-ai', number: '05', title: 'Poser une question à ShopFlow AI', description: 'L’assistant donne des suggestions à vérifier; il ne déclenche pas d’action dans la boutique.' },
  { id: 'cap-credits', number: '06', title: 'Suivre les crédits clients', description: 'Consultez les soldes et les avances enregistrées; aucun paiement n’est exécuté ici.' },
  { id: 'cap-security', number: '07', title: 'Comprendre le Mode Vendeur', description: 'Les écrans protégés par le PIN propriétaire restent privés.' },
  { id: 'cap-currency', number: '08', title: 'Changer de devise', description: 'Le bouton de devise bascule l’affichage entre FC et USD.' },
] as const;

interface VideosTutorialsPageProps {
  language: string;
}

/** Static, app-aligned visual guide. No simulated pointer, playback, audio or transaction. */
export const VideosTutorialsPage: React.FC<VideosTutorialsPageProps> = ({ language }) => {
  void language;
  return (
    <main className="bg-slate-50 pb-20">
      <section className="bg-[#101a33] px-4 py-14 text-white sm:px-6 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <p className="text-xs font-extrabold tracking-[.16em] text-[#d6ff56]">GUIDES VISUELS SHOPFLOW</p>
          <h1 className="sf-display-heading mt-4 max-w-3xl text-3xl font-extrabold tracking-tight sm:text-5xl">Les parcours de l’application, écran par écran.</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-300 sm:text-base">Ces maquettes statiques reprennent les intitulés et les parcours présents dans ShopFlow. Les données sont fictives : aucune vente, modification de stock, avance, sauvegarde, paiement ou demande WhatsApp n’est exécuté.</p>
        </div>
      </section>
      <section className="mx-auto max-w-6xl space-y-12 px-4 py-12 sm:px-6">
        {VISUAL_GUIDES.map((guide, index) => (
          <article key={guide.id} className="grid items-center gap-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 lg:grid-cols-2 lg:gap-12">
            <div className={`flex justify-center ${index % 2 ? 'lg:order-2' : ''}`}>
              <PhoneScreenCapture captureId={guide.id} />
            </div>
            <div className={index % 2 ? 'lg:order-1' : ''}>
              <span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs font-extrabold text-blue-800">ÉCRAN {guide.number} / 08</span>
              <h2 className="sf-display-heading mt-4 text-2xl font-extrabold text-slate-950 sm:text-3xl">{guide.title}</h2>
              <p className="mt-3 max-w-xl text-sm leading-7 text-slate-600">{guide.description}</p>
              <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-6 text-amber-950">Maquette illustrative fondée sur l’interface ShopFlow. Les actions affichées ne sont pas interactives et les exemples ne modifient aucune donnée.</p>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
};
