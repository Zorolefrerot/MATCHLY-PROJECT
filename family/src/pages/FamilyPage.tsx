import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MessageCircle, MapPin, Phone, Search, ShieldCheck, UserRound } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Avatar } from '../components/ui/avatar';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { EmptyState } from '../components/ui/states';
import { Modal } from '../components/ui/dialog';
import { useAuth } from '../hooks/useAuth';
import { useFamily, useProfileMap } from '../hooks/useFamily';
import { supabase } from '../lib/supabase';
import type { FamilyMember, Profile } from '../lib/types';
import { displayName, errorMessage, formatRelative } from '../lib/utils';
import { useToast } from '../hooks/useToast';

const roleLabels = { admin: 'Administrateur', manager: 'Responsable', member: 'Membre', child: 'Compte enfant' };
const presenceLabels: Record<string, string> = { home: 'À la maison', away: 'En déplacement', school: 'À l’école', university: 'À l’université', work: 'Au travail', church: 'À l’église', custom: 'Lieu personnalisé', unknown: 'Présence inconnue' };

export function FamilyPage() {
  const { family, members, membership } = useFamily();
  const profileMap = useProfileMap();
  const { profile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<FamilyMember | null>(() => members.find((member) => member.user_id === params.get('member')) || null);
  const [busy, setBusy] = useState(false);
  const filtered = useMemo(() => members.filter((member) => displayName(profileMap.get(member.user_id)).toLowerCase().includes(search.toLowerCase())), [members, profileMap, search]);

  async function openConversation(member: FamilyMember) {
    if (!family) return; setBusy(true);
    try {
      const { data, error } = await supabase.rpc('create_private_conversation', { other_user: member.user_id });
      if (error) throw error;
      navigate(`/messages?conversation=${data}`);
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setBusy(false); }
  }
  function selectMember(member: FamilyMember) { setSelected(member); setParams({ member: member.user_id }); }
  const selectedProfile = selected ? profileMap.get(selected.user_id) : null;

  return <div><PageHeader eyebrow="ANNULAIRE FAMILIAL" title="La famille Madimba" description="Profils, liens familiaux et présence partagée avec votre consentement." actions={<Button variant="outline" onClick={() => navigate('/map')}><MapPin size={17} /> Voir la carte</Button>} />
    <div className="directory-toolbar"><div className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un membre…" aria-label="Rechercher un membre" /></div><Badge tone="blue">{members.length} membre{members.length > 1 ? 's' : ''}</Badge></div>
    {filtered.length ? <div className="directory-grid">{filtered.map((member) => {
      const memberProfile = profileMap.get(member.user_id) || (member.user_id === profile?.id ? profile : undefined);
      return <Card key={member.id} className="directory-card"><CardContent><div className="directory-card-top"><Avatar profile={memberProfile} size="lg" /><div><button className="member-name-button" onClick={() => selectMember(member)}>{displayName(memberProfile)}</button><p>{member.relation || memberProfile?.relation || 'Lien familial non renseigné'}</p><Badge tone={member.role === 'admin' ? 'blue' : 'neutral'}>{roleLabels[member.role]}</Badge></div></div><div className="directory-presence"><span className={`presence-dot ${member.user_id === profile?.id ? 'online' : 'unknown'}`} /><span>{member.user_id === profile?.id ? 'Cet appareil' : 'Présence détaillée sur la carte'}</span><small>{memberProfile?.privacy_settings?.show_last_active === false ? 'Dernière activité masquée' : formatRelative(member.last_active_at)}</small></div><div className="directory-actions"><Button size="sm" variant="secondary" loading={busy} onClick={() => void openConversation(member)}><MessageCircle size={15} /> Message</Button><Button size="sm" variant="ghost" onClick={() => navigate(`/calls?callee=${member.user_id}&kind=voice`)}><Phone size={15} /> Appeler</Button><Button size="icon" variant="ghost" aria-label="Voir le profil" onClick={() => selectMember(member)}><UserRound size={17} /></Button></div></CardContent></Card>;
    })}</div> : <EmptyState icon={<Search size={23} />} title="Aucun membre trouvé" description="Essayez un autre nom ou invitez un nouveau membre." />}
    <Modal open={Boolean(selected)} onOpenChange={(open) => { if (!open) { setSelected(null); setParams({}); } }} title={displayName(selectedProfile)} description={selected?.relation || 'Profil familial'}>
      {selected && <div className="profile-detail"><div className="profile-detail-hero"><Avatar profile={selectedProfile} size="xl" /><div><h3>{displayName(selectedProfile)}</h3><Badge tone="blue">{roleLabels[selected.role]}</Badge></div></div>{selectedProfile?.bio && <p>{selectedProfile.bio}</p>}<dl><div><dt>Prénom</dt><dd>{selectedProfile?.first_name || '—'}</dd></div><div><dt>Nom</dt><dd>{selectedProfile?.last_name || '—'}</dd></div><div><dt>Date de naissance</dt><dd>{selectedProfile?.birth_date || 'Non renseignée'}</dd></div><div><dt>Téléphone</dt><dd>{selectedProfile?.phone || 'Non partagé'}</dd></div></dl><div className="profile-privacy-note"><ShieldCheck size={17} /> Les informations sensibles ne sont visibles que selon les permissions de la famille.</div><div className="dialog-actions"><Button variant="secondary" loading={busy} onClick={() => void openConversation(selected)}><MessageCircle size={16} /> Envoyer un message</Button><Button onClick={() => navigate(`/calls?callee=${selected.user_id}&kind=voice`)}><Phone size={16} /> Appeler</Button></div></div>}
    </Modal>
  </div>;
}
