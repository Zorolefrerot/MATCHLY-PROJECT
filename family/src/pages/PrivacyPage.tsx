import { Link } from 'react-router-dom';
import { ArrowLeft, LockKeyhole, MapPin, ShieldCheck } from 'lucide-react';
import { Logo } from '../components/Logo';

export function PrivacyPage() {
  return <main className="legal-page"><div className="legal-shell"><Logo /><Link to="/" className="back-link"><ArrowLeft size={16} /> Retour à l’application</Link><p className="eyebrow">MADIMBA FAMILY</p><h1>Politique de confidentialité</h1><p className="legal-updated">Version du 29 décembre 2026</p>
    <section><h2>Un espace familial privé</h2><p>MADIMBA FAMILY est destiné aux membres invités d’une famille. Les comptes ne donnent pas automatiquement accès à une famille : une invitation ou un code d’administrateur est nécessaire.</p></section>
    <section><h2>Données que nous traitons</h2><p>Nous traitons les informations de profil, les messages, les médias, les événements, les dépenses et les tâches que vous choisissez de partager. La position n’est enregistrée que lorsque vous activez volontairement son partage, pour une durée limitée.</p></section>
    <section><h2>Position et consentement</h2><p><MapPin size={17} /> Le partage de position est désactivé par défaut. Vous choisissez les destinataires et la durée. Une position ancienne n’est jamais présentée comme actuelle. La PWA ne garantit pas une localisation en arrière-plan lorsque le téléphone est verrouillé ou le navigateur fermé.</p></section>
    <section><h2>Sécurité</h2><p><LockKeyhole size={17} /> Les données sont protégées par l’authentification Supabase et des politiques Row Level Security. Les médias sont stockés dans un bucket privé. Les clés secrètes ne sont jamais placées dans le frontend.</p></section>
    <section><h2>Vos choix</h2><p>Vous pouvez modifier votre profil, désactiver le partage de position, révoquer un appareil ou demander la suppression de votre compte depuis les paramètres. Les alertes SOS servent à alerter votre famille et ne remplacent pas les services d’urgence.</p></section>
    <div className="legal-security"><ShieldCheck size={22} /><p>Pour toute question sur vos données, contactez l’administrateur de votre famille.</p></div>
  </div></main>;
}
