import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, KeyRound, ShieldCheck, Users } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui/button';
import { Field, Input } from '../components/ui/input';
import { useAuth } from '../hooks/useAuth';
import { useFamily } from '../hooks/useFamily';
import { useToast } from '../hooks/useToast';
import { supabase } from '../lib/supabase';
import { errorMessage } from '../lib/utils';

export function OnboardingPage() {
  const { user, profile, refreshProfile } = useAuth();
  const { family, refresh } = useFamily();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const inviteToken = params.get('invite') || '';
  const [tab, setTab] = useState<'create' | 'join' | 'invite'>(inviteToken ? 'invite' : 'create');
  const [familyName, setFamilyName] = useState('Famille Madimba');
  const [firstName, setFirstName] = useState(profile?.first_name || '');
  const [lastName, setLastName] = useState(profile?.last_name || '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invitationName, setInvitationName] = useState('votre famille');

  useEffect(() => { if (family) navigate('/'); }, [family, navigate]);
  useEffect(() => {
    if (!inviteToken) return;
    void supabase.rpc('get_family_invitation', { invite_token: inviteToken }).then(({ data }) => {
      if (data?.[0]) setInvitationName(data[0].family_name);
    });
  }, [inviteToken]);

  async function submit(event: FormEvent) {
    event.preventDefault(); setError(null); setBusy(true);
    try {
      if (!user) throw new Error('Votre session a expiré. Reconnectez-vous.');
      if (tab === 'create') {
        const { error: rpcError } = await supabase.rpc('create_family', { p_family_name: familyName, p_first_name: firstName, p_last_name: lastName });
        if (rpcError) throw rpcError;
        toast('Votre famille est créée. Vous êtes administratrice ou administrateur.');
      } else if (tab === 'join') {
        const { error: rpcError } = await supabase.rpc('accept_family_invitation', { invite_token: code.trim() });
        if (rpcError) throw rpcError;
        toast('Vous avez rejoint la famille.');
      } else {
        const { error: rpcError } = await supabase.rpc('accept_family_invitation', { invite_token: inviteToken });
        if (rpcError) throw rpcError;
        toast(`Bienvenue dans ${invitationName}.`);
      }
      await refreshProfile(); await refresh(); navigate('/');
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return <main className="onboarding-page"><div className="onboarding-shell">
    <Logo />
    <div className="onboarding-intro"><p className="eyebrow">BIENVENUE CHEZ VOUS</p><h1>Installez votre espace familial.</h1><p>Créez une famille privée ou utilisez l’invitation reçue. personne ne peut rejoindre votre cercle sans cette étape.</p></div>
    <div className="onboarding-card">
      {!inviteToken && <div className="segmented-tabs" role="tablist"><button className={tab === 'create' ? 'active' : ''} onClick={() => setTab('create')} role="tab"><Users size={17} /> Créer une famille</button><button className={tab === 'join' ? 'active' : ''} onClick={() => setTab('join')} role="tab"><KeyRound size={17} /> Utiliser une invitation</button></div>}
      {inviteToken && <div className="invite-onboarding"><ShieldCheck size={22} /><div><strong>Vous avez été invité à {invitationName}</strong><p>Vérifiez votre identité en acceptant cette invitation.</p></div></div>}
      <form onSubmit={submit} className="onboarding-form">
        {tab === 'create' && <><Field label="Nom de la famille" htmlFor="familyName"><Input id="familyName" value={familyName} onChange={(e) => setFamilyName(e.target.value)} minLength={2} maxLength={100} required /></Field><div className="form-row"><Field label="Votre prénom" htmlFor="onboardingFirst"><Input id="onboardingFirst" value={firstName} onChange={(e) => setFirstName(e.target.value)} required /></Field><Field label="Votre nom" htmlFor="onboardingLast"><Input id="onboardingLast" value={lastName} onChange={(e) => setLastName(e.target.value)} required /></Field></div><p className="form-note"><Check size={15} /> Vous deviendrez le premier administrateur de cette famille.</p></>}
        {tab === 'join' && <Field label="Jeton d’invitation" htmlFor="inviteCode" hint="Collez le jeton complet reçu par un administrateur. Il est à usage unique et expirera."><Input id="inviteCode" value={code} onChange={(e) => setCode(e.target.value.trim())} placeholder="Jeton reçu dans le lien d’invitation" required /></Field>}
        {tab === 'invite' && <p className="form-note"><ShieldCheck size={15} /> L’invitation est à usage unique et peut expirer.</p>}
        {error && <div className="form-message form-error" role="alert">{error}</div>}
        <Button type="submit" size="lg" loading={busy}>{tab === 'create' ? 'Créer ma famille' : tab === 'join' ? 'Rejoindre la famille' : 'Accepter l’invitation'} {!busy && <ArrowRight size={17} />}</Button>
      </form>
    </div>
    <p className="onboarding-footnote">Votre compte Supabase est personnel. Les données de la famille restent protégées par des règles d’accès.</p>
  </div></main>;
}
