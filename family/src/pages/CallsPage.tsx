import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, CameraOff, Phone, PhoneCall, PhoneOff, ShieldCheck, Video, VideoOff, Volume2, VolumeX, Mic, MicOff } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Avatar } from '../components/ui/avatar';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/states';
import { useAuth } from '../hooks/useAuth';
import { useFamily, useProfileMap } from '../hooks/useFamily';
import { useFamilyRealtime } from '../hooks/useFamilyRealtime';
import { useToast } from '../hooks/useToast';
import { supabase } from '../lib/supabase';
import type { FamilyCall } from '../lib/types';
import { WebRTCCallManager, type CallKind, type CallRole } from '../lib/webrtc';
import { displayName, errorMessage, formatDate } from '../lib/utils';

const statusLabels: Record<FamilyCall['status'], string> = { ringing: 'Appel en cours', active: 'En appel', ended: 'Terminé', missed: 'Manqué', declined: 'Refusé', cancelled: 'Annulé' };

export function CallsPage() {
  const { user, profile } = useAuth();
  const { family, members } = useFamily();
  const profileMap = useProfileMap();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [selectedCallee, setSelectedCallee] = useState(params.get('callee') || '');
  const [activeCall, setActiveCall] = useState<FamilyCall | null>(null);
  const activeCallRef = useRef<FamilyCall | null>(null);
  const managerRef = useRef<WebRTCCallManager | null>(null);
  const [callState, setCallState] = useState<'idle' | 'ringing' | 'connecting' | 'active' | 'error'>('idle');
  const [callError, setCallError] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [starting, setStarting] = useState(false);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const familyId = family?.id;
  useFamilyRealtime(familyId, user?.id);

  const incomingQuery = useQuery({
    queryKey: ['incoming_calls', familyId, user?.id], enabled: Boolean(familyId && user),
    queryFn: async () => {
      const { data, error } = await supabase.from('calls').select('*').eq('family_id', familyId!).eq('callee_id', user!.id).eq('status', 'ringing').order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as FamilyCall[];
    },
  });
  const historyQuery = useQuery({
    queryKey: ['calls', familyId], enabled: Boolean(familyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('calls').select('*').eq('family_id', familyId!).order('created_at', { ascending: false }).limit(40);
      if (error) throw error;
      return (data || []) as FamilyCall[];
    },
  });
  const incomingCalls = incomingQuery.data || [];
  const history = historyQuery.data || [];

  useEffect(() => { activeCallRef.current = activeCall; }, [activeCall]);
  useEffect(() => { if (localVideoRef.current) localVideoRef.current.srcObject = localStream; }, [localStream, activeCall]);
  useEffect(() => {
    if (remoteVideoRef.current) { remoteVideoRef.current.srcObject = remoteStream; remoteVideoRef.current.muted = !speakerOn; }
    if (remoteAudioRef.current) { remoteAudioRef.current.srcObject = remoteStream; remoteAudioRef.current.muted = !speakerOn; }
  }, [remoteStream, speakerOn, activeCall]);

  async function finishCall(call: FamilyCall | null, status: FamilyCall['status'] = 'ended') {
    if (!call) return;
    if (activeCallRef.current?.id === call.id) activeCallRef.current = null;
    setActiveCall(null);
    managerRef.current?.cleanup(); managerRef.current = null;
    setCallState('idle'); setLocalStream(null); setRemoteStream(null); setCallError(null);
    const { error } = await supabase.from('calls').update({ status, ended_at: new Date().toISOString() }).eq('id', call.id);
    if (error) toast(`Impossible de mettre à jour l’appel : ${errorMessage(error)}`, 'error');
    await queryClient.invalidateQueries({ queryKey: ['calls', familyId] });
    await queryClient.invalidateQueries({ queryKey: ['incoming_calls', familyId, user?.id] });
  }

  function makeManager(call: FamilyCall, role: CallRole, autoAccept: boolean) {
    const manager = new WebRTCCallManager({
      onStatus: (status) => {
        setCallState(status === 'ringing' ? 'ringing' : status);
        if (status !== 'active' || activeCallRef.current?.id !== call.id) return;
        void supabase.from('calls').update({ status: 'active', started_at: new Date().toISOString() }).eq('id', call.id).then(({ error }) => {
          if (error) {
            setCallError(errorMessage(error));
            toast(`Statut de l’appel non enregistré : ${errorMessage(error)}`, 'error');
          }
          void queryClient.invalidateQueries({ queryKey: ['calls', familyId] });
        });
      },
      onLocalStream: setLocalStream,
      onRemoteStream: setRemoteStream,
      onError: (message) => { setCallError(message); setCallState('error'); },
      onAccepted: () => {
        if (activeCallRef.current?.id === call.id) setCallState('connecting');
      },
      onEnded: (reason) => {
        const status = reason === 'decline' ? 'declined' : reason === 'cancel' ? 'cancelled' : 'ended';
        void finishCall(activeCallRef.current, status);
      },
    });
    managerRef.current = manager;
    return manager;
  }

  async function startCall(kind: CallKind) {
    if (!familyId || !user || !selectedCallee || selectedCallee === user.id) { toast('Choisissez un membre à appeler.', 'error'); return; }
    setStarting(true); setCallError(null);
    try {
      const { data: callId, error } = await supabase.rpc('create_call', { target_family: familyId, callee: selectedCallee, call_kind: kind });
      if (error) throw error;
      const call: FamilyCall = { id: callId, family_id: familyId, caller_id: user.id, callee_id: selectedCallee, kind, status: 'ringing', created_at: new Date().toISOString() };
      setActiveCall(call); activeCallRef.current = call; setCallState('ringing');
      const manager = makeManager(call, 'caller', false);
      await manager.start(call.id, 'caller', kind, false);
      setParams({});
      await queryClient.invalidateQueries({ queryKey: ['calls', familyId] });
    } catch (cause) {
      const message = errorMessage(cause);
      if (activeCallRef.current) {
        await finishCall(activeCallRef.current, 'cancelled');
        toast(message, 'error');
      } else {
        setCallError(message);
        toast(message, 'error');
      }
    } finally { setStarting(false); }
  }

  async function acceptCall(call: FamilyCall) {
    if (!user) return;
    setActiveCall(call); activeCallRef.current = call; setCallState('connecting'); setCallError(null);
    try {
      const manager = makeManager(call, 'callee', true);
      await manager.start(call.id, 'callee', call.kind, true);
    } catch (cause) {
      const message = errorMessage(cause);
      await finishCall(call, 'declined');
      toast(message, 'error');
    }
    await queryClient.invalidateQueries({ queryKey: ['incoming_calls', familyId, user?.id] });
  }

  async function declineCall(call: FamilyCall) {
    const manager = makeManager(call, 'callee', false);
    try {
      await manager.startSignaling(call.id, 'callee', call.kind, false);
      manager.decline();
    } catch (cause) {
      toast(`Signalisation du refus impossible : ${errorMessage(cause)}`, 'error');
      manager.cleanup();
    } finally {
      manager.cleanup();
      if (managerRef.current === manager) managerRef.current = null;
    }
    const { error } = await supabase.from('calls').update({ status: 'declined', ended_at: new Date().toISOString() }).eq('id', call.id);
    if (error) toast(`Impossible de refuser l’appel : ${errorMessage(error)}`, 'error');
    await queryClient.invalidateQueries({ queryKey: ['incoming_calls', familyId, user?.id] });
    await queryClient.invalidateQueries({ queryKey: ['calls', familyId] });
  }

  const activeProfile = activeCall ? profileMap.get(activeCall.caller_id === user?.id ? activeCall.callee_id : activeCall.caller_id) : null;
  const otherMembers = members.filter((member) => member.user_id !== user?.id);

  return <div className="calls-page"><PageHeader eyebrow="APPELS WEBRTC" title="La voix, sans intermediare." description="Appels vocal et vidéo entre membres authorized, avec signalisation sécurisée." actions={activeCall ? <Badge tone="green">Appel {callState}</Badge> : <Button variant="outline" onClick={() => document.getElementById('call-history')?.scrollIntoView()}><PhoneCall size={17} /> Historique</Button>} />
    <div className="call-limitations"><ShieldCheck size={17} /><p>WebRTC fonctionne lorsque les deux navigateurs sont ouverts. Les appels entrants ne sont pas garantis en arrière-plan sur iPhone ou lorsque la PWA est fermée. Un serveur TURN est nécessaire dans certains réseaux.</p></div>
    {activeCall ? <Card className="active-call-card"><CardContent><div className="active-call-heading"><div><Badge tone={callState === 'active' ? 'green' : 'blue'}>{callState === 'active' ? 'Connexion établie' : callState === 'ringing' ? 'Appel sortant…' : callState === 'connecting' ? 'Connexion en cours…' : 'Connexion à vérifier'}</Badge><h2>{displayName(activeProfile)}</h2><p>{activeCall.kind === 'video' ? 'Appel vidéo' : 'Appel vocal'} · {activeCall.id.slice(0, 8)}</p></div><Button variant="danger" size="lg" onClick={() => { managerRef.current?.hangup(); void finishCall(activeCall, 'ended'); }}><PhoneOff size={19} /> Raccrocher</Button></div>
      {callError && <div className="form-message form-error">{callError}</div>}
      <div className={`call-stage ${activeCall.kind}`}>
        {activeCall.kind === 'video' ? <><video ref={remoteVideoRef} autoPlay playsInline className="remote-video" /><div className="call-avatar-placeholder"><Avatar profile={activeProfile} size="xl" /><span>{displayName(activeProfile)}</span></div><video ref={localVideoRef} autoPlay playsInline muted className="local-video" /></> : <><div className="voice-call-visual"><Avatar profile={activeProfile} size="xl" /><div className="voice-wave"><span /><span /><span /><span /><span /></div><h3>{displayName(activeProfile)}</h3><p>{callState === 'active' ? 'Appel vocal en cours' : 'En attente de la réponse…'}</p></div><audio ref={remoteAudioRef} autoPlay /></>}
      </div>
      <div className="call-controls"><Button variant={muted ? 'danger' : 'secondary'} onClick={() => setMuted(managerRef.current?.toggleMute() === false)}>{muted ? <MicOff size={19} /> : <Mic size={19} />}<span>{muted ? 'Micro coupé' : 'Micro'}</span></Button>{activeCall.kind === 'video' && <Button variant={cameraOff ? 'danger' : 'secondary'} onClick={() => setCameraOff(managerRef.current?.toggleCamera() === false)}>{cameraOff ? <CameraOff size={19} /> : <Camera size={19} />}<span>{cameraOff ? 'Caméra coupée' : 'Caméra'}</span></Button>}<Button variant={speakerOn ? 'secondary' : 'danger'} onClick={() => setSpeakerOn((value) => !value)}>{speakerOn ? <Volume2 size={19} /> : <VolumeX size={19} />}<span>{speakerOn ? 'Haut-parleur' : 'Son coupé'}</span></Button></div>
    </CardContent></Card> : <div className="calls-layout">
      <Card className="start-call-card"><CardHeader><div><CardTitle>Nouvel appel</CardTitle><CardDescription>Choisissez un membre et un type d’appel.</CardDescription></div><Phone size={20} /></CardHeader><CardContent><div className="field-group"><label className="field-label" htmlFor="callee">Destinataire</label><select id="callee" className="field select" value={selectedCallee} onChange={(event) => setSelectedCallee(event.target.value)}><option value="">Choisir un membre…</option>{otherMembers.map((member) => <option key={member.id} value={member.user_id}>{displayName(profileMap.get(member.user_id))}</option>)}</select></div><div className="call-type-buttons"><Button size="lg" loading={starting} disabled={!selectedCallee} onClick={() => void startCall('voice')}><Phone size={19} /> Appel vocal</Button><Button size="lg" variant="secondary" loading={starting} disabled={!selectedCallee} onClick={() => void startCall('video')}><Video size={19} /> Appel vidéo</Button></div>{!otherMembers.length && <p className="muted">Invitez d’autres membres pour pouvoir les appeler.</p>}<div className="call-permissions-note"><ShieldCheck size={16} /> Le navigateur vous demandera l’autorisation du micro{selectedCallee ? ' et de la caméra pour la vidéo' : ''}.</div></CardContent></Card>
      <Card className="incoming-call-card"><CardHeader><div><CardTitle>Appels entrants</CardTitle><CardDescription>{incomingCalls.length ? `${incomingCalls.length} appel(s) en attente` : 'Aucun appel en attente'}</CardDescription></div><PhoneCall size={20} /></CardHeader><CardContent>{incomingQuery.isLoading ? <LoadingState label="Vérification…" /> : incomingQuery.isError ? <ErrorState message={errorMessage(incomingQuery.error)} retry={() => void incomingQuery.refetch()} /> : incomingCalls.length ? <div className="incoming-list">{incomingCalls.map((call) => <div className="incoming-call" key={call.id}><Avatar profile={profileMap.get(call.caller_id)} size="lg" /><div><strong>{displayName(profileMap.get(call.caller_id))}</strong><span>{call.kind === 'video' ? 'Appel vidéo entrant' : 'Appel vocal entrant'}</span><small>{formatDate(call.created_at, true)}</small></div><div><Button size="icon" variant="danger" onClick={() => void declineCall(call)} aria-label="Refuser l’appel"><PhoneOff size={18} /></Button><Button size="icon" onClick={() => void acceptCall(call)} aria-label="Accepter l’appel"><Phone size={18} /></Button></div></div>)}</div> : <EmptyState icon={<PhoneCall size={22} />} title="Vous êtes disponible" description="Les nouveaux appels apparaîtront ici sans actualisation." />}</CardContent></Card>
    </div>}
    <Card id="call-history" className="call-history-card"><CardHeader><div><CardTitle>Historique des appels</CardTitle><CardDescription>Uniquement les appels auxquels vous participez</CardDescription></div><Badge tone="neutral">{history.length}</Badge></CardHeader><CardContent>{historyQuery.isLoading ? <LoadingState label="Chargement de l’historique…" /> : historyQuery.isError ? <ErrorState message={errorMessage(historyQuery.error)} retry={() => void historyQuery.refetch()} /> : history.length ? <div className="call-history-list">{history.map((call) => { const otherId = call.caller_id === user?.id ? call.callee_id : call.caller_id; return <div key={call.id} className="call-history-row"><Avatar profile={profileMap.get(otherId)} size="sm" /><div><strong>{displayName(profileMap.get(otherId))}</strong><span>{call.kind === 'video' ? <Video size={13} /> : <Phone size={13} />} {statusLabels[call.status]}</span></div><time>{formatDate(call.created_at, true)}</time><Button size="sm" variant="ghost" onClick={() => { setSelectedCallee(otherId); window.scrollTo({ top: 0, behavior: 'smooth' }); }} aria-label={`Rappeler ${displayName(profileMap.get(otherId))}`}><Phone size={16} /></Button></div>; })}</div> : <EmptyState icon={<Phone size={22} />} title="Aucun appel" description="Votre historique commencera avec le premier appel réel." />}</CardContent></Card>
  </div>;
}
