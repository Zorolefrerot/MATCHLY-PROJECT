import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Camera, Check, Laptop, LockKeyhole, LogOut, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Avatar } from '../components/ui/avatar';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Field, Input, Textarea } from '../components/ui/input';
import { Modal } from '../components/ui/dialog';
import { useAuth } from '../hooks/useAuth';
import { useFamily } from '../hooks/useFamily';
import { useToast } from '../hooks/useToast';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { errorMessage, formatDate } from '../lib/utils';

interface DeviceRow { id: string; device_key: string; name: string; platform: string; last_seen_at: string; revoked_at: string | null }

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((character) => character.charCodeAt(0)));
}

export function SettingsPage() {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { family } = useFamily();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [firstName, setFirstName] = useState(profile?.first_name || '');
  const [lastName, setLastName] = useState(profile?.last_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [relation, setRelation] = useState(profile?.relation || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [birthDate, setBirthDate] = useState(profile?.birth_date || '');
  const [avatar, setAvatar] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [password, setPassword] = useState('');
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [pushState, setPushState] = useState('Vérification…');
  const deviceKey = useRefDeviceKey();

  useEffect(() => {
    if (!profile) return;
    setFirstName(profile.first_name || ''); setLastName(profile.last_name || ''); setPhone(profile.phone || ''); setRelation(profile.relation || ''); setBio(profile.bio || ''); setBirthDate(profile.birth_date || '');
  }, [profile]);
  useEffect(() => {
    if (!user || !family) return;
    void supabase.from('devices').upsert({ user_id: user.id, device_key: deviceKey, name: navigator.userAgent.includes('Mobile') ? 'Téléphone' : 'Ordinateur', platform: /iPhone|iPad/i.test(navigator.userAgent) ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'web', last_seen_at: new Date().toISOString() }, { onConflict: 'user_id,device_key' }).then(() => {
      void supabase.from('devices').select('*').eq('user_id', user.id).is('revoked_at', null).order('last_seen_at', { ascending: false }).then(({ data }) => setDevices((data || []) as DeviceRow[]));
    });
  }, [user, family, deviceKey]);
  useEffect(() => {
    if (!('PushManager' in window) || !('serviceWorker' in navigator)) { setPushState('Web Push non disponible sur ce navigateur'); return; }
    setPushState(Notification.permission === 'granted' ? 'Autorisation accordée' : Notification.permission === 'denied' ? 'Notifications bloquées dans le navigateur' : 'Permission non demandée');
  }, []);

  async function saveProfile(event: FormEvent) {
    event.preventDefault(); if (!user || !family) return; setSaving(true);
    try {
      let avatarPath = profile?.avatar_url || null;
      if (avatar) {
        avatarPath = `${family.id}/${user.id}/${crypto.randomUUID()}/${avatar.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const { error } = await supabase.storage.from('family-media').upload(avatarPath, avatar, { contentType: avatar.type, upsert: false }); if (error) throw error;
      }
      const payload = { first_name: firstName.trim(), last_name: lastName.trim(), full_name: `${firstName.trim()} ${lastName.trim()}`.trim(), phone: phone.trim() || null, relation: relation.trim() || null, bio: bio.trim() || null, birth_date: birthDate || null, avatar_url: avatarPath };
      const { error } = await supabase.from('profiles').update(payload).eq('id', user.id); if (error) throw error;
      await refreshProfile(); setAvatar(null); toast('Profil mis à jour.');
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setSaving(false); }
  }
  async function savePreferences(key: 'notification_preferences' | 'privacy_settings', patch: Record<string, boolean>) {
    if (!user) return;
    const current = key === 'notification_preferences' ? profile?.notification_preferences : profile?.privacy_settings;
    const { error } = await supabase.from('profiles').update({ [key]: { ...current, ...patch } }).eq('id', user.id);
    if (error) { toast(errorMessage(error), 'error'); return; }
    await refreshProfile(); toast('Préférences enregistrées.');
  }
  async function updatePassword(event: FormEvent) {
    event.preventDefault(); if (password.length < 6) { toast('Le mot de passe doit contenir au moins 6 caractères.', 'error'); return; }
    const { error } = await supabase.auth.updateUser({ password }); if (error) { toast(errorMessage(error), 'error'); return; }
    setPassword(''); toast('Mot de passe mis à jour.');
  }
  async function revokeDevice(device: DeviceRow) {
    const { error } = await supabase.from('devices').update({ revoked_at: new Date().toISOString() }).eq('id', device.id); if (error) { toast(errorMessage(error), 'error'); return; }
    setDevices((current) => current.filter((item) => item.id !== device.id)); toast('Appareil révoqué.', 'info');
  }
  async function enablePush() {
    try {
      if (!('PushManager' in window) || !('serviceWorker' in navigator)) throw new Error('Web Push n’est pas disponible sur ce navigateur.');
      const permission = await Notification.requestPermission(); if (permission !== 'granted') { setPushState('Permission non accordée'); return; }
      const configResponse = await fetch('/api/push/config'); const config = await configResponse.json() as { publicKey?: string };
      if (!config.publicKey) throw new Error('Web Push n’est pas configuré sur le serveur (VAPID_PUBLIC_KEY manquant).');
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription = existing || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(config.publicKey) });
      const { data: sessionData } = await supabase.auth.getSession();
      const response = await fetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionData.session?.access_token}` }, body: JSON.stringify(subscription.toJSON()) });
      if (!response.ok) throw new Error('Le serveur n’a pas pu enregistrer l’abonnement.');
      setPushState('Notifications push activées'); toast('Notifications push activées sur cet appareil.');
    } catch (cause) { setPushState(errorMessage(cause)); toast(errorMessage(cause), 'error'); }
  }
  async function deleteAccount() {
    if (!user || deleteConfirmation !== 'SUPPRIMER') return; setSaving(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const response = await fetch('/api/account/delete', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionData.session?.access_token}` }, body: JSON.stringify({ confirmation: deleteConfirmation }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Suppression refusée.');
      await signOut(); navigate('/'); toast('Votre compte a été supprimé.', 'info');
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setSaving(false); }
  }

  return <div><PageHeader eyebrow="PARAMÈTRES" title="Votre compte, vos choix." description="Profil, confidentialité, appareils et sécurité." />
    <div className="settings-grid">
      <Card><CardHeader><div><CardTitle>Profil familial</CardTitle><CardDescription>Les informations partagées avec votre famille</CardDescription></div><UserRound size={20} /></CardHeader><CardContent><form onSubmit={saveProfile} className="modal-form"><div className="profile-edit-avatar"><Avatar profile={profile} size="xl" /><div><Button type="button" variant="outline" size="sm" onClick={() => document.getElementById('avatarInput')?.click()}><Camera size={16} /> Changer la photo</Button><input id="avatarInput" type="file" accept="image/*" hidden onChange={(event) => setAvatar(event.target.files?.[0] || null)} />{avatar && <small>{avatar.name}</small>}</div></div><div className="form-row"><Field label="Prénom" htmlFor="settingsFirst"><Input id="settingsFirst" value={firstName} onChange={(event) => setFirstName(event.target.value)} required /></Field><Field label="Nom" htmlFor="settingsLast"><Input id="settingsLast" value={lastName} onChange={(event) => setLastName(event.target.value)} required /></Field></div><div className="form-row"><Field label="Lien familial" htmlFor="settingsRelation"><Input id="settingsRelation" value={relation} onChange={(event) => setRelation(event.target.value)} placeholder="Ex. Maman" /></Field><Field label="Date de naissance (facultative)" htmlFor="settingsBirth"><Input id="settingsBirth" type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} /></Field></div><Field label="Téléphone (facultatif)" htmlFor="settingsPhone"><Input id="settingsPhone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></Field><Field label="Biographie (facultative)" htmlFor="settingsBio"><Textarea id="settingsBio" value={bio} onChange={(event) => setBio(event.target.value)} rows={3} /></Field><Button type="submit" loading={saving}>Enregistrer le profil</Button></form></CardContent></Card>
      <div className="settings-side-stack">
        <Card><CardHeader><div><CardTitle>Notifications</CardTitle><CardDescription>Choisissez ce que vous souhaitez recevoir</CardDescription></div><Bell size={20} /></CardHeader><CardContent><div className="preference-list">{([['messages', 'Nouveaux messages'], ['calls', 'Appels'], ['events', 'Événements'], ['sos', 'Alertes SOS']] as const).map(([key, label]) => <label className="check-label" key={key}><input type="checkbox" checked={profile?.notification_preferences?.[key] !== false} onChange={(event) => void savePreferences('notification_preferences', { [key]: event.target.checked })} />{label}</label>)}</div><div className="push-setting"><div><strong>Notifications Web Push</strong><small>{pushState}</small></div><Button size="sm" variant="outline" onClick={() => void enablePush()}>Activer</Button></div></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Confidentialité</CardTitle><CardDescription>Contrôlez les informations visibles</CardDescription></div><ShieldCheck size={20} /></CardHeader><CardContent><div className="preference-list"><label className="check-label"><input type="checkbox" checked={profile?.privacy_settings?.show_last_active !== false} onChange={(event) => void savePreferences('privacy_settings', { show_last_active: event.target.checked })} /> Montrer ma dernière activité</label><label className="check-label"><input type="checkbox" checked={profile?.privacy_settings?.allow_messages !== false} onChange={(event) => void savePreferences('privacy_settings', { allow_messages: event.target.checked })} /> Autoriser les messages privés</label></div><p className="privacy-note">Le partage de position reste toujours désactivé par défaut et requiert votre action.</p></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Mot de passe</CardTitle><CardDescription>Changez le mot de passe de votre compte Supabase</CardDescription></div><LockKeyhole size={20} /></CardHeader><CardContent><form onSubmit={updatePassword} className="modal-form"><Field label="Nouveau mot de passe" htmlFor="settingsPassword"><Input id="settingsPassword" type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={6} required /></Field><Button type="submit" variant="outline">Mettre à jour</Button></form></CardContent></Card>
      </div>
      <Card><CardHeader><div><CardTitle>Appareils connectés</CardTitle><CardDescription>Révoquez un accès si vous perdez un appareil</CardDescription></div><Laptop size={20} /></CardHeader><CardContent>{devices.length ? <div className="device-list">{devices.map((device) => <div key={device.id}><Laptop size={18} /><div><strong>{device.name}</strong><span>{device.platform} · vu {formatDate(device.last_seen_at, true)}</span></div><Button size="sm" variant="ghost" onClick={() => void revokeDevice(device)}>Révoquer</Button></div>)}</div> : <p className="muted">Aucun appareil enregistré.</p>}<Button variant="ghost" size="sm" onClick={() => void supabase.auth.signOut({ scope: 'global' })}><LogOut size={16} /> Déconnecter toutes les sessions</Button></CardContent></Card>
      <Card className="danger-zone"><CardHeader><div><CardTitle>Suppression du compte</CardTitle><CardDescription>Supprime le compte Auth et ses données associées selon les contraintes de la base</CardDescription></div><Trash2 size={20} /></CardHeader><CardContent><p>Cette action est irréversible. La suppression nécessite la clé service_role côté serveur Render ; elle n’est jamais wykonée depuis le frontend.</p><Button variant="danger" onClick={() => setDeleteOpen(true)}>Demander la suppression</Button></CardContent></Card>
    </div>
    <Modal open={deleteOpen} onOpenChange={setDeleteOpen} title="Supprimer votre compte ?" description="Cette action supprimera votre compte Supabase Auth et les données liées autorisées par la base."><div className="modal-form"><p>Saisissez <strong>SUPPRIMER</strong> pour confirmer.</p><Field label="Confirmation" htmlFor="deleteConfirmation"><Input id="deleteConfirmation" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} placeholder="SUPPRIMER" /></Field><div className="dialog-actions"><Button variant="ghost" onClick={() => setDeleteOpen(false)}>Annuler</Button><Button variant="danger" loading={saving} disabled={deleteConfirmation !== 'SUPPRIMER'} onClick={() => void deleteAccount()}>Supprimer définitivement</Button></div></div></Modal>
  </div>;
}

function useRefDeviceKey() {
  const [key] = useState(() => {
    try { const existing = localStorage.getItem('madimba-device-key'); if (existing) return existing; const created = crypto.randomUUID(); localStorage.setItem('madimba-device-key', created); return created; } catch { return crypto.randomUUID(); }
  });
  return key;
}
