import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bell, CalendarDays, CheckCheck, MessageCircle, Phone, Settings2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/states';
import { useAuth } from '../hooks/useAuth';
import { useFamily } from '../hooks/useFamily';
import { useFamilyRealtime } from '../hooks/useFamilyRealtime';
import { useToast } from '../hooks/useToast';
import { supabase } from '../lib/supabase';
import type { AppNotification } from '../lib/types';
import { errorMessage, formatRelative } from '../lib/utils';

export function NotificationsPage() {
  const { user } = useAuth();
  const { family } = useFamily();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const familyId = family?.id;
  useFamilyRealtime(familyId, user?.id);
  const notificationsQuery = useQuery({
    queryKey: ['notifications', familyId, user?.id], enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase.from('notifications').select('*').eq('user_id', user!.id).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return (data || []) as AppNotification[];
    },
  });
  const notifications = notificationsQuery.data || [];
  const visible = notifications.filter((notification) => filter === 'all' || !notification.read_at);
  const unread = notifications.filter((notification) => !notification.read_at).length;

  async function markRead(notification: AppNotification) {
    if (notification.read_at) return;
    const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', notification.id);
    if (error) { toast(errorMessage(error), 'error'); return; }
    await queryClient.invalidateQueries({ queryKey: ['notifications', familyId, user?.id] });
  }
  async function openNotification(notification: AppNotification) {
    await markRead(notification);
    if (notification.link?.startsWith('/')) navigate(notification.link);
  }
  async function markAllRead() {
    if (!user) return;
    const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', user.id).is('read_at', null);
    if (error) { toast(errorMessage(error), 'error'); return; }
    toast('Toutes les notifications sont marquées comme lues.');
    await queryClient.invalidateQueries({ queryKey: ['notifications', familyId, user?.id] });
  }
  const iconFor = (type: string) => type === 'message' ? <MessageCircle size={19} /> : type === 'call' ? <Phone size={19} /> : type === 'sos' ? <AlertTriangle size={19} /> : type === 'event' ? <CalendarDays size={19} /> : <Bell size={19} />;

  return <div><PageHeader eyebrow="CENTRE DE NOTIFICATIONS" title="Ce qui compte, au bon moment." description="Messages, appels, événements et alertes familiaux." actions={<><Button variant="outline" onClick={() => navigate('/settings')}><Settings2 size={17} /> Préférences</Button><Button onClick={markAllRead} disabled={!unread}><CheckCheck size={17} /> Tout marquer comme lu</Button></>} />
    <div className="segmented-tabs page-tabs"><button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>Toutes <Badge tone="neutral">{notifications.length}</Badge></button><button className={filter === 'unread' ? 'active' : ''} onClick={() => setFilter('unread')}>Non lues <Badge tone="blue">{unread}</Badge></button></div>
    <Card><CardContent>{notificationsQuery.isLoading ? <LoadingState full label="Chargement des notifications…" /> : notificationsQuery.isError ? <ErrorState message={errorMessage(notificationsQuery.error)} retry={() => void notificationsQuery.refetch()} /> : visible.length ? <div className="notifications-list">{visible.map((notification) => <button key={notification.id} className={`notification-row ${!notification.read_at ? 'unread' : ''}`} onClick={() => void openNotification(notification)}><span className={`notification-type notification-${notification.type}`}>{iconFor(notification.type)}</span><div><div><strong>{notification.title}</strong>{!notification.read_at && <span className="unread-dot" />}</div><p>{notification.body}</p><small>{formatRelative(notification.created_at)}</small></div><Badge tone={notification.type === 'sos' ? 'red' : notification.read_at ? 'neutral' : 'blue'}>{notification.type === 'sos' ? 'Urgent' : notification.read_at ? 'Lu' : 'Nouveau'}</Badge></button>)}</div> : <EmptyState icon={<Bell size={24} />} title={filter === 'unread' ? 'Tout est lu' : 'Aucune notification'} description={filter === 'unread' ? 'Vous n’avez aucune notification non lue.' : 'Les nouvelles activités familiales apparaîtront ici.'} />}</CardContent></Card>
  </div>;
}
