import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Copy, Flag, MapPin, Megaphone, Plus, ShieldCheck, UserCheck, UserX, Users } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Avatar } from '../components/ui/avatar';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/states';
import { Modal } from '../components/ui/dialog';
import { Field, Input, Select, Textarea } from '../components/ui/input';
import { useAuth } from '../hooks/useAuth';
import { useFamily, useProfileMap } from '../hooks/useFamily';
import { useToast } from '../hooks/useToast';
import { supabase } from '../lib/supabase';
import type { FamilyPlace, FamilyPost } from '../lib/types';
import { displayName, errorMessage, formatDate } from '../lib/utils';

interface InvitationRow { id: string; email: string | null; role: string; expires_at: string; accepted_at: string | null }
interface ReportRow { id: string; family_id: string; reporter_id: string; reported_user_id: string; reason: string; status: string; created_at: string }
interface AuditRow { id: string; action: string; entity_type: string; entity_id: string | null; created_at: string }

export function AdminPage() {
  const { user } = useAuth();
  const { family, members, isAdmin, isManager } = useFamily();
  const profileMap = useProfileMap();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('member');
  const [inviteMinutes, setInviteMinutes] = useState(10080);
  const [inviteLink, setInviteLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [placeName, setPlaceName] = useState('');
  const [placeKind, setPlaceKind] = useState<FamilyPlace['kind']>('home');
  const [placeLat, setPlaceLat] = useState('');
  const [placeLng, setPlaceLng] = useState('');
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [health, setHealth] = useState<{ ok: boolean; supabaseConfigured: boolean; turnConfigured: boolean } | null>(null);
  const familyId = family?.id;

  const invitationsQuery = useQuery({ queryKey: ['invitations', familyId], enabled: Boolean(familyId && isManager), queryFn: async () => (await supabase.from('invitations').select('id,email,role,expires_at,accepted_at').eq('family_id', familyId!).order('created_at', { ascending: false })).data as InvitationRow[] });
  const placesQuery = useQuery({ queryKey: ['family_places', familyId], enabled: Boolean(familyId && isManager), queryFn: async () => (await supabase.from('family_places').select('*').eq('family_id', familyId!)).data as FamilyPlace[] });
  const reportsQuery = useQuery({ queryKey: ['reports', familyId], enabled: Boolean(familyId && isAdmin), queryFn: async () => (await supabase.from('reports').select('*').eq('family_id', familyId!).order('created_at', { ascending: false })).data as ReportRow[] });
  const auditQuery = useQuery({ queryKey: ['audit_logs', familyId], enabled: Boolean(familyId && isAdmin), queryFn: async () => (await supabase.from('audit_logs').select('id,action,entity_type,entity_id,created_at').eq('family_id', familyId!).order('created_at', { ascending: false }).limit(50)).data as AuditRow[] });
  useEffect(() => { void fetch('/api/health').then((response) => response.json()).then(setHealth).catch(() => setHealth(null)); }, []);

  async function createInvitation(event: FormEvent) {
    event.preventDefault(); if (!familyId) return; setBusy(true);
    try {
      const { data: token, error } = await supabase.rpc('create_family_invitation', { target_family: familyId, invite_email: inviteEmail.trim() || null, invite_role: inviteRole, valid_minutes: inviteMinutes });
      if (error) throw error;
      setInviteLink(`${window.location.origin}/?invite=${token}`); toast('Invitation créée. Copiez le lien une seule fois.');
      await queryClient.invalidateQueries({ queryKey: ['invitations', familyId] });
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setBusy(false); }
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); toast('Copié dans le presse-papiers.'); } catch { toast('Copie impossible. Sélectionnez le texte manuellement.', 'error'); }
  }
  async function updateMember(memberId: string, patch: { role?: string; status?: string }) {
    const { error } = await supabase.from('family_members').update(patch).eq('id', memberId);
    if (error) { toast(errorMessage(error), 'error'); return; }
    toast('Membre mis à jour.'); await queryClient.invalidateQueries({ queryKey: ['family', familyId] }); window.location.reload();
  }
  async function savePlace(event: FormEvent) {
    event.preventDefault(); if (!familyId || !user) return; setBusy(true);
    try {
      const { error } = await supabase.from('family_places').insert({ family_id: familyId, name: placeName.trim(), kind: placeKind, latitude: placeLat ? Number(placeLat) : null, longitude: placeLng ? Number(placeLng) : null, radius_meters: 150, created_by: user.id });
      if (error) throw error;
      setPlaceOpen(false); setPlaceName(''); setPlaceLat(''); setPlaceLng(''); toast('Lieu enregistré.'); await queryClient.invalidateQueries({ queryKey: ['family_places', familyId] });
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setBusy(false); }
  }
  async function publishAnnouncement(event: FormEvent) {
    event.preventDefault(); if (!familyId || !user || !announcement.trim()) return; setBusy(true);
    const { error } = await supabase.from('family_posts').insert({ family_id: familyId, author_id: user.id, content: announcement.trim(), post_type: 'announcement' satisfies FamilyPost['post_type'] });
    setBusy(false); if (error) { toast(errorMessage(error), 'error'); return; }
    setAnnouncementOpen(false); setAnnouncement(''); toast('Annonce publiée dans le journal familial.');
  }
  async function reviewReport(report: ReportRow, status: string) {
    const { error } = await supabase.from('reports').update({ status }).eq('id', report.id); if (error) { toast(errorMessage(error), 'error'); return; }
    toast('Signalement mis à jour.'); await queryClient.invalidateQueries({ queryKey: ['reports', familyId] });
  }

  if (!isManager) return <div><PageHeader title="Administration" description="Cette section est réservée aux administrateurs et responsables." /><EmptyState icon={<ShieldCheck size={25} />} title="Accès réservé" description="Votre rôle ne permet pas de gérer la famille." /></div>;

  return <div><PageHeader eyebrow="ESPACE ADMINISTRATEUR" title="Gérer la famille avec clarté." description="Membres, invitations, lieux et sécurité — sans accès secret aux messages privés." actions={<Button onClick={() => { setInviteLink(''); setInviteOpen(true); }}><Plus size={17} /> Inviter un membre</Button>} />
    <div className="admin-status-grid"><Card><CardContent><Activity size={19} /><div><strong>{health?.ok ? 'Service en ligne' : 'Service à vérifier'}</strong><span>Serveur Node et health check</span></div><Badge tone={health?.ok ? 'green' : 'amber'}>{health?.ok ? 'OK' : '—'}</Badge></CardContent></Card><Card><CardContent><ShieldCheck size={19} /><div><strong>Supabase {health?.supabaseConfigured ? 'configuré' : 'non configuré'}</strong><span>Auth, PostgreSQL et RLS</span></div><Badge tone={health?.supabaseConfigured ? 'green' : 'red'}>{health?.supabaseConfigured ? 'Actif' : 'Inactif'}</Badge></CardContent></Card><Card><CardContent><Users size={19} /><div><strong>{members.length} membres actifs</strong><span>{members.filter((member) => member.role === 'admin').length} administrateur(s)</span></div></CardContent></Card></div>
    <div className="admin-grid">
      <Card className="admin-members-card"><CardHeader><div><CardTitle>Membres et rôles</CardTitle><CardDescription>La suspension retire l’accès familial sans supprimer le compte Auth.</CardDescription></div><Users size={20} /></CardHeader><CardContent><div className="admin-member-list">{members.map((member) => <div className="admin-member-row" key={member.id}><Avatar profile={profileMap.get(member.user_id)} size="sm" /><div><strong>{displayName(profileMap.get(member.user_id))}</strong><span>{member.user_id === user?.id ? 'Vous' : member.relation || 'Membre familial'}</span></div>{isAdmin ? <><Select value={member.role} onChange={(event) => void updateMember(member.id, { role: event.target.value })} aria-label="Rôle"><option value="admin">Administrateur</option><option value="manager">Responsable</option><option value="member">Membre</option><option value="child">Compte enfant</option></Select><Button size="sm" variant={member.status === 'active' ? 'danger' : 'secondary'} onClick={() => void updateMember(member.id, { status: member.status === 'active' ? 'suspended' : 'active' })}>{member.status === 'active' ? <UserX size={15} /> : <UserCheck size={15} />}{member.status === 'active' ? 'Suspendre' : 'Réactiver'}</Button></> : <Badge tone="blue">{member.role}</Badge>}</div>)}</div></CardContent></Card>
      <Card><CardHeader><div><CardTitle>Invitations</CardTitle><CardDescription>Liens à usage unique, hashés dans la base</CardDescription></div><Button size="sm" variant="outline" onClick={() => setInviteOpen(true)}><Plus size={15} /> Créer</Button></CardHeader><CardContent>{invitationsQuery.isLoading ? <LoadingState label="Chargement…" /> : invitationsQuery.data?.length ? <div className="admin-list">{invitationsQuery.data.map((invitation) => <div key={invitation.id}><div><strong>{invitation.email || 'Lien sans email'}</strong><span>{invitation.role} · expire {formatDate(invitation.expires_at, true)}</span></div><Badge tone={invitation.accepted_at ? 'neutral' : invitation.expires_at < new Date().toISOString() ? 'red' : 'green'}>{invitation.accepted_at ? 'Acceptée' : invitation.expires_at < new Date().toISOString() ? 'Expirée' : 'Active'}</Badge></div>)}</div> : <EmptyState title="Aucune invitation" description="Créez un lien pour inviter un membre." />}</CardContent></Card>
      <Card><CardHeader><div><CardTitle>Lieux familiaux</CardTitle><CardDescription>Repères utilisés pour le géorepérage lors des partages explicites</CardDescription></div><Button size="icon" variant="ghost" onClick={() => setPlaceOpen(true)} aria-label="Ajouter un lieu"><Plus size={17} /></Button></CardHeader><CardContent>{placesQuery.data?.length ? <div className="admin-list">{placesQuery.data.map((place) => <div key={place.id}><MapPin size={16} /><div><strong>{place.name}</strong><span>{place.kind} · {place.latitude && place.longitude ? `${Number(place.latitude).toFixed(4)}, ${Number(place.longitude).toFixed(4)}` : 'coordonnées non renseignées'}</span></div></div>)}</div> : <p className="muted">Aucun lieu enregistré.</p>}</CardContent></Card>
      <Card><CardHeader><div><CardTitle>Annonces & signalements</CardTitle><CardDescription>Communication et modération familiale</CardDescription></div><Megaphone size={20} /></CardHeader><CardContent><Button variant="outline" onClick={() => setAnnouncementOpen(true)}><Megaphone size={16} /> Publier une annonce</Button>{isAdmin && <div className="reports-section"><h3>Signalements</h3>{reportsQuery.data?.length ? reportsQuery.data.map((report) => <div className="report-row" key={report.id}><Flag size={16} /><div><strong>{displayName(profileMap.get(report.reported_user_id))}</strong><p>{report.reason}</p><small>Par {displayName(profileMap.get(report.reporter_id))} · {formatDate(report.created_at, true)}</small></div><Select value={report.status} onChange={(event) => void reviewReport(report, event.target.value)}><option value="open">Ouvert</option><option value="reviewed">Examiné</option><option value="dismissed">Rejeté</option></Select></div>) : <p className="muted">Aucun signalement ouvert.</p>}</div>}</CardContent></Card>
      {isAdmin && <Card className="audit-card"><CardHeader><div><CardTitle>Journal d’audit</CardTitle><CardDescription>Actions sensibles, sans coordonnées GPS dans les métadonnées</CardDescription></div><ShieldCheck size={20} /></CardHeader><CardContent>{auditQuery.isLoading ? <LoadingState label="Chargement…" /> : auditQuery.data?.length ? <div className="audit-list">{auditQuery.data.map((log) => <div key={log.id}><code>{log.action}</code><span>{log.entity_type} · {formatDate(log.created_at, true)}</span></div>)}</div> : <p className="muted">Aucune action auditée.</p>}</CardContent></Card>}
    </div>
    <Modal open={inviteOpen} onOpenChange={setInviteOpen} title="Inviter un membre" description="Le lien est à usage unique. Seule son empreinte est conservée.">
      <form onSubmit={createInvitation} className="modal-form"><Field label="Email (facultatif)" htmlFor="inviteEmail" hint="Si renseigné, seule cette adresse pourra accepter."><Input id="inviteEmail" type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} /></Field><div className="form-row"><Field label="Rôle" htmlFor="inviteRole"><Select id="inviteRole" value={inviteRole} onChange={(event) => setInviteRole(event.target.value)}><option value="member">Membre</option><option value="manager">Responsable</option><option value="admin">Administrateur</option><option value="child">Compte enfant</option></Select></Field><Field label="Validité (minutes)" htmlFor="inviteMinutes"><Input id="inviteMinutes" type="number" min="5" max="10080" value={inviteMinutes} onChange={(event) => setInviteMinutes(Number(event.target.value))} required /></Field></div><Button type="submit" loading={busy}>Générer le lien</Button>{inviteLink && <div className="invite-result"><label htmlFor="inviteLink">Lien d’invitation</label><div><Input id="inviteLink" readOnly value={inviteLink} /><Button type="button" variant="secondary" onClick={() => void copy(inviteLink)}><Copy size={16} /> Copier</Button></div><p>Copiez-le maintenant : le jeton complet ne sera pas affiché à nouveau.</p></div>}</form>
    </Modal>
    <Modal open={placeOpen} onOpenChange={setPlaceOpen} title="Ajouter un lieu familial"><form onSubmit={savePlace} className="modal-form"><Field label="Nom" htmlFor="adminPlaceName"><Input id="adminPlaceName" value={placeName} onChange={(event) => setPlaceName(event.target.value)} required /></Field><Field label="Type" htmlFor="adminPlaceKind"><Select id="adminPlaceKind" value={placeKind} onChange={(event) => setPlaceKind(event.target.value as FamilyPlace['kind'])}><option value="home">Maison</option><option value="school">École</option><option value="university">Université</option><option value="work">Travail</option><option value="church">Église</option><option value="other">Autre</option></Select></Field><div className="form-row"><Field label="Latitude" htmlFor="placeLat"><Input id="placeLat" type="number" step="any" value={placeLat} onChange={(event) => setPlaceLat(event.target.value)} /></Field><Field label="Longitude" htmlFor="placeLng"><Input id="placeLng" type="number" step="any" value={placeLng} onChange={(event) => setPlaceLng(event.target.value)} /></Field></div><div className="dialog-actions"><Button type="button" variant="ghost" onClick={() => setPlaceOpen(false)}>Annuler</Button><Button type="submit" loading={busy}>Enregistrer</Button></div></form></Modal>
    <Modal open={announcementOpen} onOpenChange={setAnnouncementOpen} title="Publier une annonce familiale"><form onSubmit={publishAnnouncement} className="modal-form"><Field label="Annonce" htmlFor="announcement"><Textarea id="announcement" value={announcement} onChange={(event) => setAnnouncement(event.target.value)} rows={5} required /></Field><div className="dialog-actions"><Button type="button" variant="ghost" onClick={() => setAnnouncementOpen(false)}>Annuler</Button><Button type="submit" loading={busy}>Publier</Button></div></form></Modal>
  </div>;
}
