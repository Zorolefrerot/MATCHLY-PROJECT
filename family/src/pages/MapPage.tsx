import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Clock3, LocateFixed, MapPin, Navigation, Plus, ShieldCheck, StopCircle, WifiOff } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { FamilyMap } from '../components/FamilyMap';
import { Avatar } from '../components/ui/avatar';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/states';
import { Modal } from '../components/ui/dialog';
import { Field, Input, Select } from '../components/ui/input';
import { useAuth } from '../hooks/useAuth';
import { useFamily, useProfileMap } from '../hooks/useFamily';
import { useFamilyRealtime } from '../hooks/useFamilyRealtime';
import { useToast } from '../hooks/useToast';
import { supabase } from '../lib/supabase';
import type { EmergencyAlert, FamilyPlace, LocationShare, Presence } from '../lib/types';
import { displayName, errorMessage, formatRelative } from '../lib/utils';

type GpsState = 'idle' | 'requesting' | 'active' | 'denied' | 'unavailable' | 'offline';

const presenceLabels: Record<string, string> = {
  home: 'Maison', away: 'Absent', school: 'École', university: 'Université', work: 'Travail', church: 'Église', custom: 'Lieu personnalisé', unknown: 'Inconnue',
  online: 'En ligne', offline: 'Hors ligne',
};
const presenceLabel = (value?: string | null) => presenceLabels[value || 'unknown'] || value || 'Inconnue';

export function MapPage() {
  const { user, profile } = useAuth();
  const { family, members, isManager, refresh } = useFamily();
  const profileMap = useProfileMap();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const familyId = family?.id;
  const [gpsState, setGpsState] = useState<GpsState>(navigator.onLine ? 'idle' : 'offline');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [duration, setDuration] = useState(60);
  const [allFamily, setAllFamily] = useState(false);
  const [recipients, setRecipients] = useState<string[]>([]);
  const [showPlaceModal, setShowPlaceModal] = useState(false);
  const [placeName, setPlaceName] = useState('');
  const [placeKind, setPlaceKind] = useState<FamilyPlace['kind']>('home');
  const [placeBusy, setBusy] = useState(false);
  const settingsRef = useRef({ duration: 60, allFamily: false, recipients: [] as string[] });
  useFamilyRealtime(familyId, user?.id);

  const sharesQuery = useQuery({
    queryKey: ['location_shares', familyId], enabled: Boolean(familyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('location_shares').select('*').eq('family_id', familyId!).eq('active', true).gt('expires_at', new Date().toISOString());
      if (error) throw error;
      return (data || []) as LocationShare[];
    },
  });
  const ownShare = sharesQuery.data?.find((share) => share.user_id === user?.id) || null;
  const shares = sharesQuery.data || [];
  const activeAlertsQuery = useQuery({
    queryKey: ['emergency_alerts', familyId], enabled: Boolean(familyId),
    queryFn: async () => (await supabase.from('emergency_alerts').select('*').eq('family_id', familyId!).eq('status', 'active')).data as EmergencyAlert[],
  });
  const placesQuery = useQuery({
    queryKey: ['family_places', familyId], enabled: Boolean(familyId),
    queryFn: async () => (await supabase.from('family_places').select('*').eq('family_id', familyId!).order('name')).data as FamilyPlace[],
  });
  const presenceQuery = useQuery({
    queryKey: ['presence_status', familyId], enabled: Boolean(familyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('presence_status').select('*').eq('family_id', familyId!);
      if (error) throw error;
      return (data || []) as Presence[];
    },
  });
  const presenceByUser = useMemo(() => new Map((presenceQuery.data || []).map((presence) => [presence.user_id, presence])), [presenceQuery.data]);
  const historyQuery = useQuery({
    queryKey: ['location_history', familyId, user?.id], enabled: Boolean(familyId && ownShare),
    queryFn: async () => (await supabase.from('location_history').select('*').eq('family_id', familyId!).eq('user_id', user!.id).order('recorded_at', { ascending: false }).limit(8)).data || [],
  });

  useEffect(() => { settingsRef.current = { duration, allFamily, recipients }; }, [duration, allFamily, recipients]);
  useEffect(() => { if (!navigator.onLine) setGpsState('offline'); else if (gpsState === 'offline') setGpsState(ownShare ? 'active' : 'idle'); }, [navigator.onLine, ownShare, gpsState]);

  const getPosition = useCallback(() => new Promise<GeolocationPosition>((resolve, reject) => {
    if (!('geolocation' in navigator)) { reject(new Error('La géolocalisation n’est pas disponible sur cet appareil.')); return; }
    navigator.geolocation.getCurrentPosition(resolve, (error) => reject(error), { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 });
  }), []);

  const sharePosition = useCallback(async (position: GeolocationPosition, options = settingsRef.current) => {
    if (!familyId || !user) return;
    const { error } = await supabase.rpc('share_location', {
      target_family: familyId, lat: position.coords.latitude, lng: position.coords.longitude,
      accuracy_value: position.coords.accuracy, duration_minutes: options.duration,
      all_family: options.allFamily, recipient_ids: options.allFamily ? [] : options.recipients,
    });
    if (error) throw error;
    setGpsState('active'); setGpsError(null);
    await queryClient.invalidateQueries({ queryKey: ['location_shares', familyId] });
    await queryClient.invalidateQueries({ queryKey: ['location_history', familyId, user.id] });
  }, [familyId, user, queryClient]);

  async function startSharing() {
    if (!familyId) return;
    setGpsState('requesting'); setGpsError(null);
    try {
      const position = await getPosition();
      await sharePosition(position);
      toast(`Position partagée pendant ${duration} minutes.`);
    } catch (cause) {
      const geoError = cause as GeolocationPositionError;
      if (geoError.code === 1) { setGpsState('denied'); setGpsError('Permission de localisation refusée. Autorisez le GPS dans les réglages du navigateur.'); }
      else { setGpsState('unavailable'); setGpsError(errorMessage(cause)); }
    }
  }

  async function stopSharing() {
    if (!familyId) return;
    const { error } = await supabase.rpc('stop_location_sharing', { target_family: familyId });
    if (error) { toast(errorMessage(error), 'error'); return; }
    setGpsState('idle');
    await queryClient.invalidateQueries({ queryKey: ['location_shares', familyId] });
    toast('Partage de position arrêté.', 'info');
  }

  // Mise à jour périodique uniquement pendant que la page est ouverte et le partage actif.
  useEffect(() => {
    if (!ownShare || gpsState !== 'active') return;
    const timer = window.setInterval(() => {
      void getPosition().then((position) => sharePosition(position)).catch(() => setGpsError('Dernière position conservée : le GPS n’a pas pu être actualisé.'));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [ownShare, gpsState, getPosition, sharePosition]);

  async function addPlace() {
    if (!familyId || !user) return; setBusy(true);
    try {
      let coordinates: { latitude?: number; longitude?: number } = {};
      if ('geolocation' in navigator) {
        try { const position = await getPosition(); coordinates = { latitude: position.coords.latitude, longitude: position.coords.longitude }; } catch { /* lieu sans géorepérage */ }
      }
      const { error } = await supabase.from('family_places').insert({ family_id: familyId, name: placeName.trim(), kind: placeKind, radius_meters: 150, created_by: user.id, ...coordinates });
      if (error) throw error;
      setShowPlaceModal(false); setPlaceName(''); toast('Lieu familial ajouté.');
      await queryClient.invalidateQueries({ queryKey: ['family_places', familyId] });
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setBusy(false); }
  }

  const ageLabel = (share: LocationShare) => {
    const age = Date.now() - new Date(share.shared_at).getTime();
    if (age < 120_000) return 'Position actuelle';
    if (age < 15 * 60_000) return 'Position récente';
    return 'Position ancienne';
  };
  const activeAlerts = activeAlertsQuery.data || [];
  const otherRecipients = useMemo(() => members.filter((member) => member.user_id !== user?.id), [members, user]);

  return <div className="map-page"><PageHeader eyebrow="CARTE FAMILIALE" title="Où sont les vôtres ?" description="Visualisez uniquement les positions partagées, avec leur âge et leur précision." actions={<Button variant={ownShare ? 'danger' : 'default'} onClick={ownShare ? stopSharing : startSharing} loading={gpsState === 'requesting'}>{ownShare ? <StopCircle size={17} /> : <Navigation size={17} />}{ownShare ? 'Arrêter le partage' : 'Partager ma position'}</Button>} />
    {!navigator.onLine && <div className="offline-banner"><WifiOff size={15} /> Hors ligne : les positions déjà chargées restent visibles, mais les nouvelles mises à jour attendront la reconnexion.</div>}
    {activeAlerts.length > 0 && <div className="emergency-banner"><AlertTriangle size={20} /><div><strong>{activeAlerts.length} alerte SOS active{activeAlerts.length > 1 ? 's' : ''}</strong><span>Contactez le membre concerné. Une position SOS n’apparaît que si elle a été explicitement partagée.</span></div></div>}
    <div className="map-workspace">
      <Card className="map-main-card"><CardContent><FamilyMap shares={shares} members={members} />{sharesQuery.isLoading && <LoadingState full label="Chargement de la carte…" />}{sharesQuery.isError && <ErrorState message={errorMessage(sharesQuery.error)} retry={() => void sharesQuery.refetch()} />}</CardContent></Card>
      <aside className="map-side-panel">
        <Card className="sharing-card"><CardHeader><div><CardTitle>Mon partage de position</CardTitle><CardDescription>Activé uniquement sur votre initiative</CardDescription></div><Badge tone={ownShare ? 'green' : 'neutral'}>{ownShare ? 'Actif' : 'Inactif'}</Badge></CardHeader><CardContent>
          {gpsState === 'denied' && <div className="gps-state gps-error"><ShieldCheck size={18} /><div><strong>Permission refusée</strong><p>{gpsError}</p></div></div>}
          {gpsState === 'unavailable' && <div className="gps-state gps-error"><MapPin size={18} /><div><strong>Position indisponible</strong><p>{gpsError}</p></div></div>}
          {gpsState === 'offline' && <div className="gps-state"><WifiOff size={18} /><div><strong>Appareil hors ligne</strong><p>Reconnectez-vous pour partager une position.</p></div></div>}
          {ownShare ? <div className="sharing-active"><div className="sharing-active-row"><span className="status-dot online" /><strong>Partage actif</strong><Badge tone="green">{ageLabel(ownShare)}</Badge></div><p>Dernière mise à jour : {formatRelative(ownShare.shared_at)} · expire {formatRelative(ownShare.expires_at)}</p>{ownShare.accuracy_m && <small>Précision GPS ±{Math.round(ownShare.accuracy_m)} m</small>}<Button variant="outline" size="sm" onClick={startSharing}>Actualiser maintenant</Button></div> : <div className="sharing-form"><Field label="Durée du partage" htmlFor="shareDuration"><Select id="shareDuration" value={duration} onChange={(event) => setDuration(Number(event.target.value))}><option value={15}>15 minutes</option><option value={60}>1 heure</option><option value={240}>4 heures</option><option value={1440}>24 heures</option></Select></Field><label className="check-label"><input type="checkbox" checked={allFamily} onChange={(event) => setAllFamily(event.target.checked)} /> Partager avec tous les membres</label>{!allFamily && <div className="recipient-list"><p>Destinataires autorisés</p>{otherRecipients.map((member) => <label key={member.user_id} className="check-label"><input type="checkbox" checked={recipients.includes(member.user_id)} onChange={(event) => setRecipients((current) => event.target.checked ? [...current, member.user_id] : current.filter((id) => id !== member.user_id))} /><Avatar profile={profileMap.get(member.user_id)} size="sm" /><span>{displayName(profileMap.get(member.user_id))}</span></label>)}{!otherRecipients.length && <p className="muted">Invitez d’abord des membres pour choisir des destinataires.</p>}</div>}<Button onClick={startSharing} loading={gpsState === 'requesting'}><LocateFixed size={17} /> Autoriser et partager</Button><p className="privacy-note"><ShieldCheck size={14} /> La PWA ne suit pas en arrière-plan lorsque le téléphone est verrouillé.</p></div>}
        </CardContent></Card>
        <Card><CardHeader><div><CardTitle>Membres sur la carte</CardTitle><CardDescription>{shares.length} position{shares.length > 1 ? 's' : ''} visible{shares.length > 1 ? 's' : ''}</CardDescription></div></CardHeader><CardContent>{shares.length ? <div className="map-member-list">{shares.map((share) => <button key={share.id} onClick={() => { const element = document.querySelector(`[data-member="${share.user_id}"]`); element?.scrollIntoView({ behavior: 'smooth' }); }} className="map-member-row" data-member={share.user_id}><Avatar profile={profileMap.get(share.user_id)} size="sm" /><div><strong>{displayName(profileMap.get(share.user_id))}</strong><span>{ageLabel(share)} · {formatRelative(share.shared_at)}</span></div><Badge tone="green">Visible</Badge></button>)}</div> : <EmptyState icon={<MapPin size={22} />} title="Carte en attente" description="Aucun membre ne partage sa position actuellement." />}</CardContent></Card>
        <Card><CardHeader><div><CardTitle>Présence</CardTitle><CardDescription>La présence physique et la connexion Internet sont deux états distincts.</CardDescription></div></CardHeader><CardContent>{presenceQuery.isLoading ? <LoadingState label="Chargement de la présence…" /> : presenceQuery.isError ? <ErrorState message={errorMessage(presenceQuery.error)} retry={() => void presenceQuery.refetch()} /> : members.length ? <div className="place-list">{members.map((member) => { const presence = presenceByUser.get(member.user_id); return <div key={member.user_id}><Avatar profile={profileMap.get(member.user_id)} size="sm" /><div><strong>{displayName(profileMap.get(member.user_id))}</strong><small>Physique : {presenceLabel(presence?.physical_status)} · Internet : {presenceLabel(presence?.internet_status)}</small></div><Badge tone={presence?.internet_status === 'online' ? 'green' : 'neutral'}>{presenceLabel(presence?.internet_status)}</Badge></div>; })}</div> : <p className="muted">Aucun membre à afficher.</p>}</CardContent></Card>
        <Card><CardHeader><div><CardTitle>Lieux familiaux</CardTitle><CardDescription>Repères pour la présence et les géorepérages</CardDescription></div>{isManager && <Button size="icon" variant="ghost" onClick={() => setShowPlaceModal(true)} aria-label="Ajouter un lieu"><Plus size={17} /></Button>}</CardHeader><CardContent>{placesQuery.data?.length ? <div className="place-list">{placesQuery.data.map((place) => <div key={place.id}><MapPin size={16} /><span><strong>{place.name}</strong><small>{place.kind} · rayon {place.radius_meters} m</small></span></div>)}</div> : <p className="muted">Aucun lieu défini. Les notifications d’entrée/sortie ne sont pas générées.</p>}</CardContent></Card>
        {ownShare && <Card><CardHeader><div><CardTitle>Historique récent</CardTitle><CardDescription>Conservation maximale : 30 jours</CardDescription></div><Clock3 size={17} /></CardHeader><CardContent>{historyQuery.data?.length ? <div className="history-list">{historyQuery.data.map((item) => <div key={item.id}><span>{formatRelative(item.recorded_at)}</span><code>{Number(item.latitude).toFixed(4)}, {Number(item.longitude).toFixed(4)}</code></div>)}</div> : <p className="muted">Historique en cours de chargement ou vide.</p>}</CardContent></Card>}
      </aside>
    </div>
    <Modal open={showPlaceModal} onOpenChange={setShowPlaceModal} title="Ajouter un lieu familial" description="Le géorepérage d’entrée/sortie est calculé à chaque partage GPS explicitement autorisé. Aucun suivi en arrière-plan n’est simulé.">
      <div className="modal-form"><Field label="Nom du lieu" htmlFor="placeName"><Input id="placeName" value={placeName} onChange={(event) => setPlaceName(event.target.value)} placeholder="Maison familiale" required /></Field><Field label="Type" htmlFor="placeKind"><Select id="placeKind" value={placeKind} onChange={(event) => setPlaceKind(event.target.value as FamilyPlace['kind'])}><option value="home">Maison</option><option value="school">École</option><option value="university">Université</option><option value="work">Travail</option><option value="church">Église</option><option value="other">Autre</option></Select></Field><p className="form-note"><Check size={15} /> Si le GPS est disponible, les coordonnées du lieu seront enregistrées avec votre autorisation.</p><div className="dialog-actions"><Button variant="ghost" onClick={() => setShowPlaceModal(false)}>Annuler</Button><Button loading={placeBusy} disabled={!placeName.trim()} onClick={() => void addPlace()}>Enregistrer le lieu</Button></div></div>
    </Modal>
  </div>;
}
