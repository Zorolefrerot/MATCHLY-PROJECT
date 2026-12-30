import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Users } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui/button';
import { Field, Input } from '../components/ui/input';
import { isSupabaseConfigured, supabase, supabaseConfigError, authRedirectUrl } from '../lib/supabase';
import { errorMessage } from '../lib/utils';

type Mode = 'login' | 'signup' | 'forgot' | 'reset';
interface InvitationInfo { family_name: string; role: string; expires_at: string; valid: boolean }

function friendlyAuthError(message: string) {
  if (/invalid login/i.test(message)) return 'Email ou mot de passe incorrect.';
  if (/email not confirmed/i.test(message)) return 'Confirmez votre email avant de vous connecter.';
  if (/password/i.test(message) && /at least/i.test(message)) return 'Le mot de passe doit contenir au moins 6 caractères.';
  if (/rate limit/i.test(message)) return 'Trop de tentatives. Patientez un instant avant de réessayer.';
  return message;
}

export function AuthPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const inviteToken = params.get('invite') || '';
  const [mode, setMode] = useState<Mode>(params.get('reset') ? 'reset' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<InvitationInfo | null>(null);

  useEffect(() => {
    if (!inviteToken || !isSupabaseConfigured) return;
    void supabase.rpc('get_family_invitation', { invite_token: inviteToken }).then(({ data, error: rpcError }) => {
      if (rpcError) setError(errorMessage(rpcError));
      else if (!data?.[0]?.valid) setError('Cette invitation est invalide, expirée ou déjà utilisée.');
      else setInvitation(data[0] as InvitationInfo);
    });
  }, [inviteToken]);

  if (!isSupabaseConfigured) return <main className="auth-page config-page">
    <div className="config-card"><Logo /><div className="config-icon"><LockKeyhole size={26} /></div>
      <h1>Connexion au backend requise</h1><p>{supabaseConfigError}</p>
      <ol><li>Copiez <code>family/.env.example</code> vers <code>family/.env</code>.</li><li>Renseignez l’URL et la clé publishable Supabase.</li><li>Redémarrez le serveur de développement.</li></ol>
      <p className="config-note">Aucune clé secrète ne doit être placée dans une variable <code>VITE_*</code>.</p>
    </div>
  </main>;

  async function submit(event: FormEvent) {
    event.preventDefault(); setError(null); setNotice(null); setBusy(true);
    try {
      if (mode === 'login') {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
        navigate('/');
      } else if (mode === 'signup') {
        if (password.length < 6) throw new Error('Le mot de passe doit contenir au moins 6 caractères.');
        const redirect = new URL(authRedirectUrl);
        if (inviteToken) redirect.searchParams.set('invite', inviteToken);
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: { emailRedirectTo: redirect.toString(), data: { first_name: firstName.trim(), last_name: lastName.trim(), full_name: `${firstName.trim()} ${lastName.trim()}`.trim(), invite_token: inviteToken || undefined } },
        });
        if (authError) throw authError;
        if (data.session) navigate(inviteToken ? `/onboarding?invite=${encodeURIComponent(inviteToken)}` : '/onboarding');
        else setNotice('Vérifiez votre boîte mail pour confirmer votre compte, puis revenez vous connecter.');
      } else if (mode === 'forgot') {
        const redirect = new URL(authRedirectUrl);
        redirect.searchParams.set('reset', '1');
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect.toString() });
        if (authError) throw authError;
        setNotice('Si ce compte existe, un lien de réinitialisation vient d’être envoyé.');
      } else {
        if (password.length < 6) throw new Error('Le mot de passe doit contenir au moins 6 caractères.');
        const { error: authError } = await supabase.auth.updateUser({ password });
        if (authError) throw authError;
        setNotice('Mot de passe mis à jour. Vous pouvez maintenant vous connecter.');
        setMode('login');
      }
    } catch (cause) { setError(friendlyAuthError(errorMessage(cause))); }
    finally { setBusy(false); }
  }

  const titles: Record<Mode, { title: string; subtitle: string }> = {
    login: { title: 'Heureuse de vous revoir.', subtitle: 'Connectez-vous à votre espace familial privé.' },
    signup: { title: 'Créez votre compte.', subtitle: inviteToken ? 'Votre invitation est vérifiée. Complétez votre profil.' : 'Un compte personnel, sans accès public à la famille.' },
    forgot: { title: 'Réinitialiser le mot de passe.', subtitle: 'Nous vous enverrons un lien sécurisé par email.' },
    reset: { title: 'Choisissez un nouveau mot de passe.', subtitle: 'Utilisez au moins 6 caractères.' },
  };

  return <main className="auth-page">
    <section className="auth-story">
      <Logo />
      <div className="auth-story-copy"><p className="eyebrow">VOTRE ESPACE FAMILIAL</p><h2>La famille,<br />toujours connectée.</h2>
        <p>Un lieu privé pour se retrouver, se rassurer et rester proche, où que vous soyez.</p>
      </div>
      <div className="auth-benefits"><span><Users size={17} /> Votre cercle, vos règles</span><span><ShieldCheck size={17} /> Données protégées par RLS</span><span><Check size={17} /> Installable sur votre téléphone</span></div>
      <div className="auth-orbit" aria-hidden="true"><span /><span /><span /></div>
    </section>
    <section className="auth-form-side">
      <div className="auth-mobile-logo"><Logo /></div>
      <div className="auth-form-wrap">
        {invitation && <div className="invite-banner"><span className="invite-dot" /><div><strong>Invitation pour {invitation.family_name}</strong><small>Rôle proposé : {invitation.role}</small></div></div>}
        <div className="auth-heading"><p className="eyebrow">MADIMBA FAMILY</p><h1>{titles[mode].title}</h1><p>{titles[mode].subtitle}</p></div>
        <form onSubmit={submit} className="auth-form">
          {mode === 'signup' && <div className="form-row"><Field label="Prénom" htmlFor="firstName"><Input id="firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" required /></Field><Field label="Nom" htmlFor="lastName"><Input id="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" required /></Field></div>}
          {(mode !== 'reset') && <Field label="Adresse email" htmlFor="email"><div className="input-with-icon"><Mail size={17} /><Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="vous@exemple.com" required /></div></Field>}
          {(mode === 'login' || mode === 'signup' || mode === 'reset') && <Field label={mode === 'reset' ? 'Nouveau mot de passe' : 'Mot de passe'} htmlFor="password"><div className="input-with-icon"><LockKeyhole size={17} /><Input id="password" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={6} /><button type="button" className="password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></Field>}
          {error && <div className="form-message form-error" role="alert">{error}</div>}
          {notice && <div className="form-message form-success" role="status">{notice}</div>}
          <Button type="submit" size="lg" loading={busy} className="auth-submit">{mode === 'login' ? 'Se connecter' : mode === 'signup' ? 'Créer mon compte' : mode === 'forgot' ? 'Envoyer le lien' : 'Mettre à jour'} {!busy && <ArrowRight size={17} />}</Button>
        </form>
        <div className="auth-links">
          {mode === 'login' && <><button onClick={() => { setMode('forgot'); setError(null); }}>Mot de passe oublié ?</button><span>Pas encore de compte ? <button onClick={() => { setMode('signup'); setError(null); }}>Créer un compte</button></span></>}
          {mode === 'signup' && <span>Déjà inscrit ? <button onClick={() => setMode('login')}>Se connecter</button></span>}
          {(mode === 'forgot' || mode === 'reset') && <button onClick={() => setMode('login')}>Retour à la connexion</button>}
        </div>
        <p className="auth-legal">En continuant, vous acceptez notre <Link to="/privacy">politique de confidentialité</Link>.</p>
      </div>
    </section>
  </main>;
}
