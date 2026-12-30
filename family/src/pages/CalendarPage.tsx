import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/states';
import { Modal } from '../components/ui/dialog';
import { Field, Input, Select, Textarea } from '../components/ui/input';
import { useAuth } from '../hooks/useAuth';
import { useFamily, useProfileMap } from '../hooks/useFamily';
import { useFamilyRealtime } from '../hooks/useFamilyRealtime';
import { useToast } from '../hooks/useToast';
import { supabase } from '../lib/supabase';
import type { FamilyEvent } from '../lib/types';
import { errorMessage, formatDate, toLocalInputValue } from '../lib/utils';

type View = 'month' | 'week' | 'day' | 'list';
const typeLabels = { event: 'Événement', birthday: 'Anniversaire', meeting: 'Réunion', outing: 'Sortie', ceremony: 'Cérémonie', appointment: 'Rendez-vous' };

function startOfWeek(date: Date) { const result = new Date(date); const day = result.getDay(); result.setDate(result.getDate() - (day === 0 ? 6 : day - 1)); result.setHours(0, 0, 0, 0); return result; }
function sameDay(a: Date, b: Date) { return a.toDateString() === b.toDateString(); }

export function CalendarPage() {
  const { user } = useAuth();
  const { family, members } = useFamily();
  const profileMap = useProfileMap();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>('month');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FamilyEvent | null>(null);
  const [selected, setSelected] = useState<FamilyEvent | null>(null);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<FamilyEvent['event_type']>('event');
  const [startAt, setStartAt] = useState(toLocalInputValue(new Date().toISOString()));
  const [endAt, setEndAt] = useState('');
  const [location, setLocation] = useState('');
  const [participants, setParticipants] = useState<string[]>([]);
  const familyId = family?.id;
  useFamilyRealtime(familyId, user?.id);

  const eventsQuery = useQuery({
    queryKey: ['family_events', familyId], enabled: Boolean(familyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('family_events').select('*').eq('family_id', familyId!).order('start_at');
      if (error) throw error;
      return (data || []) as FamilyEvent[];
    },
  });
  const events = eventsQuery.data || [];
  const monthDays = useMemo(() => {
    const first = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
    const start = startOfWeek(first); const days: Date[] = [];
    for (let index = 0; index < 42; index += 1) { const day = new Date(start); day.setDate(start.getDate() + index); days.push(day); }
    return days;
  }, [currentDate]);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, index) => { const day = startOfWeek(currentDate); day.setDate(day.getDate() + index); return day; }), [currentDate]);
  const visibleEvents = (date: Date) => events.filter((event) => sameDay(new Date(event.start_at), date));
  const listEvents = useMemo(() => {
    if (view === 'day') return events.filter((event) => sameDay(new Date(event.start_at), currentDate));
    if (view === 'week') return events.filter((event) => weekDays.some((day) => sameDay(new Date(event.start_at), day)));
    return events;
  }, [events, view, currentDate, weekDays]);

  function openCreate(date = new Date()) {
    setEditing(null); setSelected(null); setTitle(''); setDescription(''); setType('event'); setLocation(''); setParticipants([]);
    const start = new Date(date); start.setHours(10, 0, 0, 0); setStartAt(toLocalInputValue(start.toISOString())); setEndAt(''); setFormOpen(true);
  }
  function openEdit(event: FamilyEvent) {
    setEditing(event); setSelected(null); setTitle(event.title); setDescription(event.description); setType(event.event_type); setLocation(event.location || ''); setStartAt(toLocalInputValue(event.start_at)); setEndAt(toLocalInputValue(event.end_at)); setParticipants([]); setFormOpen(true);
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!familyId || !user) return; setSaving(true);
    try {
      const payload = { title: title.trim(), description: description.trim(), event_type: type, start_at: new Date(startAt).toISOString(), end_at: endAt ? new Date(endAt).toISOString() : null, location: location.trim() || null };
      if (editing) {
        const { error } = await supabase.from('family_events').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast('Événement mis à jour.');
      } else {
        const { data: event, error } = await supabase.from('family_events').insert({ ...payload, family_id: familyId, created_by: user.id }).select().single();
        if (error) throw error;
        const ids = Array.from(new Set([user.id, ...participants]));
        if (ids.length) { const { error: participantError } = await supabase.from('event_participants').insert(ids.map((userId) => ({ event_id: event.id, user_id: userId }))); if (participantError) throw participantError; }
        toast('Événement ajouté à l’agenda.');
      }
      setFormOpen(false); await queryClient.invalidateQueries({ queryKey: ['family_events', familyId] });
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setSaving(false); }
  }
  async function remove(event: FamilyEvent) {
    if (!window.confirm(`Supprimer « ${event.title} » ?`)) return;
    const { error } = await supabase.from('family_events').delete().eq('id', event.id);
    if (error) { toast(errorMessage(error), 'error'); return; }
    setSelected(null); toast('Événement supprimé.', 'info'); await queryClient.invalidateQueries({ queryKey: ['family_events', familyId] });
  }
  function move(amount: number) {
    const next = new Date(currentDate);
    if (view === 'month') next.setMonth(next.getMonth() + amount); else next.setDate(next.getDate() + amount * (view === 'week' ? 7 : 1));
    setCurrentDate(next);
  }

  return <div><PageHeader eyebrow="AGENDA PARTAGÉ" title="Les moments qui comptent." description="Événements, anniversaires et rendez-vous de toute la famille." actions={<Button onClick={() => openCreate(currentDate)}><Plus size={17} /> Nouvel événement</Button>} />
    <div className="calendar-toolbar"><div className="segmented-tabs">{(['month', 'week', 'day', 'list'] as View[]).map((item) => <button key={item} className={view === item ? 'active' : ''} onClick={() => setView(item)}>{item === 'month' ? 'Mois' : item === 'week' ? 'Semaine' : item === 'day' ? 'Jour' : 'Liste'}</button>)}</div><div className="calendar-navigation"><Button variant="ghost" size="icon" onClick={() => move(-1)} aria-label="Période précédente"><ChevronLeft size={18} /></Button><Button variant="ghost" onClick={() => setCurrentDate(new Date())}>Aujourd’hui</Button><Button variant="ghost" size="icon" onClick={() => move(1)} aria-label="Période suivante"><ChevronRight size={18} /></Button></div><strong>{new Intl.DateTimeFormat('fr-FR', view === 'month' ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long', year: 'numeric' }).format(currentDate)}</strong></div>
    {eventsQuery.isLoading ? <LoadingState full label="Chargement de l’agenda…" /> : eventsQuery.isError ? <ErrorState message={errorMessage(eventsQuery.error)} retry={() => void eventsQuery.refetch()} /> : view === 'month' ? <Card className="calendar-card"><CardContent><div className="calendar-weekdays">{['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-grid">{monthDays.map((day) => { const dayEvents = visibleEvents(day); return <button key={day.toISOString()} className={`calendar-day ${day.getMonth() !== currentDate.getMonth() ? 'outside' : ''} ${sameDay(day, new Date()) ? 'today' : ''}`} onClick={() => { setCurrentDate(day); setView('day'); }}><span>{day.getDate()}</span>{dayEvents.slice(0, 3).map((event) => <span className="calendar-event-chip" key={event.id}>{event.title}</span>)}{dayEvents.length > 3 && <small>+{dayEvents.length - 3} autres</small>}</button>; })}</div></CardContent></Card> : <Card><CardContent>{listEvents.length ? <div className="agenda-list">{listEvents.map((event) => <button key={event.id} className="agenda-item" onClick={() => setSelected(event)}><span className="agenda-date"><strong>{new Date(event.start_at).getDate()}</strong><small>{new Date(event.start_at).toLocaleDateString('fr-FR', { month: 'short' })}</small></span><div><Badge tone={event.event_type === 'birthday' ? 'amber' : 'blue'}>{typeLabels[event.event_type]}</Badge><h3>{event.title}</h3><p><Clock3 size={14} /> {formatDate(event.start_at, true)}{event.end_at ? ` – ${formatDate(event.end_at, true)}` : ''}</p>{event.location && <p><MapPin size={14} /> {event.location}</p>}</div><ChevronRight size={18} /></button>)}</div> : <EmptyState icon={<CalendarDays size={24} />} title="Aucun événement sur cette période" description="Créez un moment familial ou changez de vue." action={<Button onClick={() => openCreate(currentDate)}>Créer un événement</Button>} />}</CardContent></Card>}
    <Modal open={formOpen} onOpenChange={setFormOpen} title={editing ? 'Modifier l’événement' : 'Nouvel événement'} description="Les participants verront cet événement dans leur agenda familial.">
      <form onSubmit={save} className="modal-form"><Field label="Titre" htmlFor="eventTitle"><Input id="eventTitle" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={160} /></Field><div className="form-row"><Field label="Type" htmlFor="eventType"><Select id="eventType" value={type} onChange={(event) => setType(event.target.value as FamilyEvent['event_type'])}>{Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field><Field label="Lieu" htmlFor="eventLocation"><Input id="eventLocation" value={location} onChange={(event) => setLocation(event.target.value)} /></Field></div><div className="form-row"><Field label="Début" htmlFor="eventStart"><Input id="eventStart" type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} required /></Field><Field label="Fin (facultative)" htmlFor="eventEnd"><Input id="eventEnd" type="datetime-local" value={endAt} onChange={(event) => setEndAt(event.target.value)} /></Field></div><Field label="Description" htmlFor="eventDescription"><Textarea id="eventDescription" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} /></Field>{!editing && <div><p className="field-label">Participants</p><div className="group-member-picker">{members.filter((member) => member.user_id !== user?.id).map((member) => <label className="check-label" key={member.id}><input type="checkbox" checked={participants.includes(member.user_id)} onChange={(event) => setParticipants((current) => event.target.checked ? [...current, member.user_id] : current.filter((id) => id !== member.user_id))} />{memberProfileName(member.user_id)}</label>)}</div></div>}<div className="dialog-actions">{editing && <Button type="button" variant="danger" onClick={() => void remove(editing)}><Trash2 size={16} /> Supprimer</Button>}<Button type="button" variant="ghost" onClick={() => setFormOpen(false)}>Annuler</Button><Button type="submit" loading={saving}>{editing ? 'Enregistrer' : 'Créer l’événement'}</Button></div></form>
    </Modal>
    <Modal open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)} title={selected?.title || ''} description={selected ? typeLabels[selected.event_type] : ''}>{selected && <div className="event-detail"><p>{selected.description || 'Aucune description.'}</p><p><Clock3 size={16} /> {formatDate(selected.start_at, true)}</p>{selected.location && <p><MapPin size={16} /> {selected.location}</p>}<p className="muted">Créé par {profileMap.get(selected.created_by) ? memberProfileName(selected.created_by) : 'un membre'}</p><div className="dialog-actions"><Button variant="secondary" onClick={() => openEdit(selected)}><Pencil size={16} /> Modifier</Button><Button variant="danger" onClick={() => void remove(selected)}><Trash2 size={16} /> Supprimer</Button></div></div>}</Modal>
  </div>;

  function memberProfileName(id: string) { return profileMap.get(id)?.full_name || profileMap.get(id)?.first_name || 'Membre'; }
}
