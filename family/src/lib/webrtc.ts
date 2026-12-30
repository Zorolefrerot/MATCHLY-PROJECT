import { supabase } from './supabase';

export type CallRole = 'caller' | 'callee';
export type CallKind = 'voice' | 'video';
type CallStatus = 'connecting' | 'ringing' | 'active' | 'error';

interface CallEvents {
  onStatus: (status: CallStatus, detail?: string) => void;
  onLocalStream: (stream: MediaStream | null) => void;
  onRemoteStream: (stream: MediaStream | null) => void;
  onError: (message: string) => void;
  onAccepted: () => void;
  onEnded: (reason: string) => void;
}

interface SignalMessage {
  type: string;
  callId?: string;
  from?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  error?: string;
}

export class WebRTCCallManager {
  private socket: WebSocket | null = null;
  private peer: RTCPeerConnection | null = null;
  private peerPromise: Promise<RTCPeerConnection> | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream = new MediaStream();
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private iceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
  private callId = '';
  private role: CallRole = 'caller';
  private kind: CallKind = 'voice';
  private closed = false;
  private autoAccept = false;
  private connectPromise: Promise<void> | null = null;

  constructor(private events: CallEvents) {}

  async start(callId: string, role: CallRole, kind: CallKind, autoAccept = false) {
    this.callId = callId; this.role = role; this.kind = kind; this.autoAccept = autoAccept; this.closed = false;
    await this.setupMedia();
    await this.connect();
  }

  // Les refus d’appels entrants ont besoin de la signalisation, mais pas du média.
  async startSignaling(callId: string, role: CallRole, kind: CallKind, autoAccept = false) {
    this.callId = callId; this.role = role; this.kind = kind; this.autoAccept = autoAccept; this.closed = false;
    await this.connect();
  }

  private async setupMedia() {
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: this.kind === 'video' ? { width: 1280, height: 720, facingMode: 'user' } : false });
      this.events.onLocalStream(this.localStream);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Micro ou caméra inaccessible.';
      this.events.onError(`Impossible d’accéder au média : ${message}`);
      throw cause;
    }
  }

  private async connect() {
    if (this.connectPromise) return this.connectPromise;
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) throw new Error('Session Supabase expirée.');
    try {
      const response = await fetch('/api/rtc-config', { headers: { Authorization: `Bearer ${token}` } });
      if (response.ok) {
        const config = await response.json() as { iceServers?: RTCIceServer[] };
        if (config.iceServers?.length) this.iceServers = config.iceServers;
      }
    } catch { /* STUN reste utilisable si le service de configuration est momentanément indisponible. */ }
    this.connectPromise = new Promise<void>((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      this.socket = socket;
      socket.onopen = () => socket.send(JSON.stringify({ type: 'auth', token, callId: this.callId }));
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as SignalMessage;
          if (message.type === 'ready') resolve();
          if (message.type === 'error') reject(new Error(message.error || 'Erreur de signalisation.'));
          void this.handleMessage(message).catch((cause) => {
            this.events.onError(cause instanceof Error ? cause.message : 'Erreur de signalisation.');
          });
        } catch (cause) {
          this.events.onError(cause instanceof Error ? cause.message : 'Message de signalisation invalide.');
        }
      };
      socket.onerror = () => {
        const error = new Error('La signalisation temps réel est inaccessible.');
        this.events.onError(error.message);
        reject(error);
      };
      socket.onclose = () => {
        if (this.closed) return;
        const error = new Error('La connexion de signalisation a été fermée.');
        this.events.onError(error.message);
        reject(error);
      };
    });
    return this.connectPromise;
  }

  private async ensurePeer() {
    if (this.peer) return this.peer;
    if (this.peerPromise) return this.peerPromise;
    this.peerPromise = (async () => {
      const peer = new RTCPeerConnection({ iceServers: this.iceServers });
      this.peer = peer;
      this.localStream?.getTracks().forEach((track) => peer.addTrack(track, this.localStream!));
      peer.onicecandidate = (event) => {
        if (event.candidate) this.send({ type: 'ice', candidate: event.candidate.toJSON() });
      };
      peer.ontrack = (event) => {
        if (this.closed) return;
        if (event.streams[0]) this.remoteStream = event.streams[0];
        else {
          this.remoteStream.addTrack(event.track);
          this.remoteStream = new MediaStream(this.remoteStream.getTracks());
        }
        this.events.onRemoteStream(this.remoteStream);
      };
      peer.onconnectionstatechange = () => {
        if (this.closed) return;
        if (peer.connectionState === 'connected') this.events.onStatus('active');
        if (['failed', 'disconnected', 'closed'].includes(peer.connectionState)) this.events.onError('La connexion audio/vidéo a été interrompue.');
      };
      return peer;
    })();
    return this.peerPromise;
  }

  private send(message: Record<string, unknown>) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ ...message, callId: this.callId }));
  }

  private async flushCandidates(peer: RTCPeerConnection) {
    const candidates = [...this.pendingCandidates]; this.pendingCandidates = [];
    for (const candidate of candidates) await peer.addIceCandidate(candidate).catch(() => undefined);
  }

  private async handleMessage(message: SignalMessage) {
    if (message.type === 'error') { this.events.onError(message.error || 'Erreur de signalisation.'); return; }
    if (message.type === 'ready' || message.type === 'peer-joined') {
      if (this.role === 'callee' && this.autoAccept) this.send({ type: 'accept' });
      return;
    }
    if (message.type === 'accept') {
      if (this.role !== 'caller') return;
      this.events.onAccepted(); this.events.onStatus('connecting');
      const peer = await this.ensurePeer();
      const offer = await peer.createOffer(); await peer.setLocalDescription(offer);
      this.send({ type: 'offer', sdp: peer.localDescription });
      return;
    }
    if (message.type === 'offer') {
      if (this.role !== 'callee' || !message.sdp) return;
      const peer = await this.ensurePeer();
      await peer.setRemoteDescription(message.sdp); await this.flushCandidates(peer);
      const answer = await peer.createAnswer(); await peer.setLocalDescription(answer);
      this.send({ type: 'answer', sdp: peer.localDescription }); this.events.onStatus('connecting');
      return;
    }
    if (message.type === 'answer') {
      if (this.role !== 'caller' || !message.sdp || !this.peer) return;
      await this.peer.setRemoteDescription(message.sdp); await this.flushCandidates(this.peer);
      return;
    }
    if (message.type === 'ice' && message.candidate) {
      if (this.peer && this.peer.remoteDescription) await this.peer.addIceCandidate(message.candidate).catch(() => undefined);
      else this.pendingCandidates.push(message.candidate);
      return;
    }
    if (['decline', 'cancel', 'end', 'busy'].includes(message.type)) {
      this.events.onEnded(message.type); this.cleanup();
      return;
    }
    if (message.type === 'peer-left') this.events.onError('L’autre participant a quitté l’appel.');
  }

  accept() { this.send({ type: 'accept' }); }
  decline() { this.send({ type: 'decline' }); this.cleanup(); }
  hangup() { this.send({ type: 'end' }); this.cleanup(); }

  toggleMute() {
    const track = this.localStream?.getAudioTracks()[0];
    if (!track) return false;
    track.enabled = !track.enabled; return track.enabled;
  }
  toggleCamera() {
    const track = this.localStream?.getVideoTracks()[0];
    if (!track) return false;
    track.enabled = !track.enabled; return track.enabled;
  }

  cleanup() {
    this.closed = true;
    this.connectPromise = null;
    this.socket?.close(); this.socket = null;
    this.peer?.close(); this.peer = null; this.peerPromise = null;
    this.localStream?.getTracks().forEach((track) => track.stop()); this.localStream = null;
    this.remoteStream.getTracks().forEach((track) => track.stop()); this.remoteStream = new MediaStream();
    this.events.onLocalStream(null); this.events.onRemoteStream(null);
  }
}
