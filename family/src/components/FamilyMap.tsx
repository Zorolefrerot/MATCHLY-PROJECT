import { useEffect, useMemo } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Crosshair, MessageCircle, Phone } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from './ui/avatar';
import { Button } from './ui/button';
import { useFamily, useProfileMap } from '../hooks/useFamily';
import type { FamilyMember, LocationShare, Profile } from '../lib/types';
import { displayName, formatRelative } from '../lib/utils';

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[character] || character);
}

function markerIcon(profile: Profile | undefined, member: FamilyMember) {
  const name = displayName(profile);
  const initials = escapeHtml(name.split(/\s+/).map((part) => part[0]).filter(Boolean).slice(0, 2).join('').toUpperCase());
  return L.divIcon({ className: 'family-map-marker', html: `<div class="marker-pin ${member.role === 'admin' ? 'marker-admin' : ''}"><span>${initials}</span></div>`, iconSize: [42, 48], iconAnchor: [21, 46], popupAnchor: [0, -44] });
}

function MapEffect({ shares }: { shares: LocationShare[] }) {
  const map = useMap();
  useEffect(() => {
    if (!shares.length) return;
    if (shares.length === 1) map.setView([shares[0].latitude, shares[0].longitude], 14);
    else map.fitBounds(L.latLngBounds(shares.map((share) => [share.latitude, share.longitude] as [number, number])), { padding: [42, 42], maxZoom: 15 });
  }, [map, shares]);
  return null;
}

function CenterButton({ shares }: { shares: LocationShare[] }) {
  const map = useMap();
  return <button className="map-center-button" aria-label="Centrer la carte" title="Centrer la carte" onClick={() => {
    if (shares.length === 1) map.flyTo([shares[0].latitude, shares[0].longitude], 15);
    else if (shares.length > 1) map.fitBounds(L.latLngBounds(shares.map((share) => [share.latitude, share.longitude] as [number, number])), { padding: [42, 42] });
    else map.setView([-4.4419, 15.2663], 12);
  }}><Crosshair size={19} /></button>;
}

function MemberPopup({ share, member, profile }: { share: LocationShare; member: FamilyMember; profile?: Profile }) {
  const navigate = useNavigate();
  const { family } = useFamily();
  async function message() {
    if (!family) return;
    const { data, error } = await supabaseRpcMessage(family.id, share.user_id);
    if (!error && data) navigate(`/messages?conversation=${data}`);
  }
  return <div className="map-popup-content"><div className="map-popup-profile"><Avatar profile={profile} size="sm" /><div><strong>{displayName(profile)}</strong><small>{member.relation || 'Membre de la famille'}</small></div></div><p>Dernière position : {formatRelative(share.shared_at)}</p>{share.accuracy_m && <small>Précision GPS : ±{Math.round(share.accuracy_m)} m</small>}<div className="map-popup-actions"><Button size="sm" variant="secondary" onClick={message}><MessageCircle size={15} /> Message</Button><Button size="sm" variant="ghost" onClick={() => navigate(`/calls?callee=${share.user_id}&kind=voice`)}><Phone size={15} /> Appeler</Button></div></div>;
}

// Isolée pour garder le composant de carte lisible ; l’appel RPC est fait avec le client Supabase.
import { supabase } from '../lib/supabase';
async function supabaseRpcMessage(_familyId: string, otherUser: string) {
  return supabase.rpc('create_private_conversation', { other_user: otherUser });
}

export function FamilyMap({ shares, members, compact = false }: { shares: LocationShare[]; members: FamilyMember[]; compact?: boolean }) {
  const profileMap = useProfileMap();
  const memberMap = useMemo(() => new Map(members.map((member) => [member.user_id, member])), [members]);
  const center: [number, number] = shares[0] ? [shares[0].latitude, shares[0].longitude] : [-4.4419, 15.2663];
  return <div className={compact ? 'family-map family-map-compact' : 'family-map'}>
    <MapContainer center={center} zoom={shares.length ? 14 : 12} scrollWheelZoom={!compact} className="map-canvas">
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <MapEffect shares={shares} /><CenterButton shares={shares} />
      {shares.map((share) => {
        const member = memberMap.get(share.user_id);
        const profile = profileMap.get(share.user_id);
        if (!member) return null;
        return <Marker key={share.id} position={[share.latitude, share.longitude]} icon={markerIcon(profile, member)}><Popup><MemberPopup share={share} member={member} profile={profile} /></Popup></Marker>;
      })}
    </MapContainer>
    {!shares.length && <div className="map-empty-overlay"><span className="map-empty-icon">⌖</span><strong>Aucune position partagée</strong><p>Activez votre partage depuis la carte pour faire apparaître votre marqueur.</p></div>}
    <div className="map-attribution-note">OpenStreetMap · positions consenties</div>
  </div>;
}
