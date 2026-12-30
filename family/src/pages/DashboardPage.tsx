import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, CalendarDays, CheckCircle2, ChevronRight, Clock3, Home, MapPin, MessageCircle, Phone, Plus, Users } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { FamilyMap } from '../components/FamilyMap';
import { Avatar } from '../components/ui/avatar';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/states';
import { useAuth } from '../hooks/useAuth';
import { useFamily, useProfileMap } from '../hooks/useFamily';
import { useFamilyRealtime } from '../hooks/useFamilyRealtime';
import { supabase } from '../lib/supabase';
import type { EmergencyAlert, FamilyEvent, LocationShare, Message, Presence, Task } from '../lib/types';
import { displayName, formatDate, formatRelative } from '../lib/utils';

const physicalLabels: Record<string, string> = { home: 'À la maison', away: 'En déplacement', school: 'À l’école', university: 'À l’université', work: 'Au travail', church: 'À l’église', custom: 'Lieu personnalisé', unknown: 'Présence inconnue' };

export function DashboardPage() {
  const { profile, user } = useAuth();
  const { family, members, loading, error, refresh } = useFamily();
  const profileMap = useProfileMap();
  const navigate = useNavigate();
  const familyId = family?.id;
  useFamilyRealtime(familyId, user?.id);

  const presenceQuery = useQuery({
    queryKey: ['presence_status', familyId], enabled: Boolean(familyId),
    queryFn: async () => (await supabase.from('presence_status').select('*').eq('family_id', familyId!)).data as Presence[],
  });
  const sharesQuery = useQuery({
    queryKey: ['location_shares', familyId], enabled: Boolean(familyId),
    queryFn: async () => (await supabase.from('location_shares').select('*').eq('family_id', familyId!).eq('active', true).gt('expires_at', new Date().toISOString())).data as LocationShare[],
  });
  const eventsQuery = useQuery({
    queryKey: ['family_events', familyId], enabled: Boolean(familyId),
    queryFn: async () => (await supabase.from('family_events').select('*').eq('family_id', familyId!).gte('start_at', new Date().toISOString()).order('start_at').limit(4)).data as FamilyEvent[],
  });
  const tasksQuery = useQuery({
    queryKey: ['tasks', familyId], enabled: Boolean(familyId),
    queryFn: async () => (await supabase.from('tasks').select('*').eq('family_id', familyId!).neq('status', 'done').order('created_at', { ascending: false }).limit(4)).data as Task[],
  });
  const alertsQuery = useQuery({
    queryKey: ['emergency_alerts', familyId], enabled: Boolean(familyId),
    queryFn: async () => (await supabase.from('emergency_alerts').select('*').eq('family_id', familyId!).eq('status', 'active').order('triggered_at', { ascending: false })).data as EmergencyAlert[],
  });
  const recentQuery = useQuery({
    queryKey: ['recent_messages', familyId], enabled: Boolean(familyId),
    queryFn: async () => {
      const { data: conversations } = await supabase.from('conversations').select('id').eq('family_id', familyId!);
      const ids = (conversations || []).map((conversation) => conversation.id);
      if (!ids.length) return [] as Message[];
      const { data } = await supabase.from('messages').select('*').in('conversation_id', ids).is('deleted_at', null).order('created_at', { ascending: false }).limit(5);
      return (data || []) as Message[];
    },
  });

  const presence = presenceQuery.data || [];
  const shares = sharesQuery.data || [];
  const onlineCount = presence.filter((item) => item.internet_status === 'online').length;
  const homeCount = presence.filter((item) => item.physical_status === 'home').length;
  const activeAlerts = alertsQuery.data || [];
  const firstName = profile?.first_name || profile?.full_name?.split(' ')[0] || 'vous';
  const upcomingEvents = eventsQuery.data || [];
  const tasks = tasksQuery.data || [];
  const recentMessages = recentQuery.data || [];
  const memberName = (id: string) => displayName(profileMap.get(id));
  const greeting = useMemo(() => new Date().getHours() < 18 ? 'Bon après-midi' : 'Bonsoir', []);

  if (loading) return <LoadingState full label="Chargement de votre tableau de bord…" />;
  if (error) return <ErrorState message={error} retry={() => void refresh()} />;
  if (!family) return null;

  return <div className="dashboard-page">
    <PageHeader eyebrow={new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())} title={`${greeting}, ${firstName}.`} description={`${family.name} · La famille, toujours connectée.`} actions={<><Button variant="outline" onClick={() => navigate('/messages')}><MessageCircle size={17} /> Messages</Button><Button onClick={() => navigate('/map')}><MapPin size={17} /> Ouvrir la carte</Button></>} />
    {activeAlerts.length > 0 && <Link to="/map" className="emergency-banner"><AlertTriangle size={20} /><div><strong>Alerte SOS active</strong><span>{activeAlerts.length} alerte{alertsQuery.data && activeAlerts.length > 1 ? 's' : ''} à traiter · {formatRelative(activeAlerts[0].triggered_at)}</span></div><ChevronRight size={18} /></Link>}
    <section className="dashboard-status-grid" aria-label="État de la famille">
      <div className="status-tile"><span className="status-tile-icon blue"><Users size={19} /></span><div><strong>{members.length}</strong><span>membre{members.length > 1 ? 's' : ''}</span></div><small>{onlineCount} en ligne</small></div>
      <div className="status-tile"><span className="status-tile-icon green"><Home size={19} /></span><div><strong>{homeCount}</strong><span>à la maison</span></div><small>présence physique</small></div>
      <div className="status-tile"><span className="status-tile-icon amber"><MapPin size={19} /></span><div><strong>{shares.length}</strong><span>position{shares.length > 1 ? 's' : ''} active{shares.length > 1 ? 's' : ''}</span></div><small>partage consenti</small></div>
    </section>
    <div className="dashboard-grid">
      <Card className="dashboard-map-card"><CardHeader><div><CardTitle>Carte familiale</CardTitle><CardDescription>Positions actuellement autorisées et non expirées</CardDescription></div><Link to="/map" className="text-link">Plein écran <ArrowRight size={15} /></Link></CardHeader><CardContent><FamilyMap shares={shares} members={members} compact />{sharesQuery.isLoading && <LoadingState label="Chargement des positions…" />}{sharesQuery.isError && <ErrorState message="La carte ne peut pas charger les positions." />}</CardContent></Card>
      <Card className="dashboard-members-card"><CardHeader><div><CardTitle>Membres</CardTitle><CardDescription>Présence internet et physique séparées</CardDescription></div><Link to="/family" className="text-link">Annuaire <ChevronRight size={15} /></Link></CardHeader><CardContent><div className="member-preview-list">{members.slice(0, 5).map((member) => { const itemPresence = presence.find((entry) => entry.user_id === member.user_id); return <Link to={`/family?member=${member.user_id}`} className="member-preview" key={member.id}><Avatar profile={profileMap.get(member.user_id)} size="sm" /><div><strong>{memberName(member.user_id)}</strong><span>{itemPresence ? physicalLabels[itemPresence.physical_status] : 'Présence inconnue'}</span></div><span className={`presence-dot ${itemPresence?.internet_status || 'unknown'}`} title={itemPresence?.internet_status || 'unknown'} /></Link>; })}</div>{!members.length && <EmptyState title="Votre famille commence ici" description="Invitez un membre pour voir sa présence." />}</CardContent></Card>
      <Card><CardHeader><div><CardTitle>Derniers messages</CardTitle><CardDescription>Synchronisation en temps réel</CardDescription></div><Link to="/messages" className="text-link">Tout voir <ArrowRight size={15} /></Link></CardHeader><CardContent>{recentQuery.isLoading ? <LoadingState label="Chargement des messages…" /> : recentMessages.length ? <div className="recent-message-list">{recentMessages.map((message) => <Link to={`/messages?conversation=${message.conversation_id}`} key={message.id} className="recent-message"><Avatar profile={profileMap.get(message.sender_id)} size="sm" /><div><strong>{memberName(message.sender_id)}</strong><p>{message.body || 'Nouvelle pièce jointe'}</p></div><time>{formatRelative(message.created_at)}</time></Link>)}</div> : <EmptyState icon={<MessageCircle size={23} />} title="Aucune conversation pour le moment" description="Ouvrez la messagerie pour écrire le premier message." action={<Button size="sm" onClick={() => navigate('/messages')}>Ouvrir les messages</Button>} />}</CardContent></Card>
      <div className="dashboard-side-stack">
        <Card><CardHeader><div><CardTitle>À venir</CardTitle><CardDescription>Événements familiaux</CardDescription></div><Link to="/calendar" className="text-link"><Plus size={15} /></Link></CardHeader><CardContent>{upcomingEvents.length ? <div className="compact-list">{upcomingEvents.map((event) => <Link to="/calendar" key={event.id} className="compact-list-item"><span className="date-chip"><strong>{new Date(event.start_at).getDate()}</strong><small>{new Date(event.start_at).toLocaleDateString('fr-FR', { month: 'short' })}</small></span><div><strong>{event.title}</strong><span>{formatDate(event.start_at, true)}{event.location ? ` · ${event.location}` : ''}</span></div></Link>)}</div> : <EmptyState icon={<CalendarDays size={22} />} title="Agenda libre" description="Aucun événement à venir." action={<Button size="sm" variant="outline" onClick={() => navigate('/calendar')}>Créer un événement</Button>} />}</CardContent></Card>
        <Card><CardHeader><div><CardTitle>Tâches à suivre</CardTitle><CardDescription>Responsables et échéances réelles</CardDescription></div><Link to="/tasks" className="text-link">Gérer <ChevronRight size={15} /></Link></CardHeader><CardContent>{tasks.length ? <div className="task-preview-list">{tasks.map((task) => <Link to="/tasks" key={task.id}><span className={`task-priority ${task.priority}`} /><div><strong>{task.title}</strong><small>{task.due_date ? formatDate(task.due_date) : 'Sans échéance'}</small></div><Badge tone={task.status === 'doing' ? 'blue' : 'neutral'}>{task.status === 'doing' ? 'En cours' : 'À faire'}</Badge></Link>)}</div> : <EmptyState icon={<CheckCircle2 size={22} />} title="Tout est à jour" description="Aucune tâche en cours." action={<Button size="sm" variant="outline" onClick={() => navigate('/tasks')}>Ajouter une tâche</Button>} />}</CardContent></Card>
      </div>
    </div>
    <div className="dashboard-quick-actions"><span><Clock3 size={16} /> Les données affichées proviennent de Supabase.</span><Button variant="ghost" size="sm" onClick={() => navigate('/calls')}><Phone size={16} /> Historique des appels</Button></div>
  </div>;
}
