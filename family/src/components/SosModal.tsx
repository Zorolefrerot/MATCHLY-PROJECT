import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import { Modal } from './ui/dialog';
import { Button } from './ui/button';
import { useAuth } from '../hooks/useAuth';
import { useFamily } from '../hooks/useFamily';
import { useToast } from '../hooks/useToast';
import { supabase } from '../lib/supabase';
import type { EmergencyAlert } from '../lib/types';
import { errorMessage, formatRelative } from '../lib/utils';

export function SosModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { user } = useAuth();
  const { family } = useFamily();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [confirmed, setConfirmed] = useState(false);
  const [shareLocation, setShareLocation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeAlert, setActiveAlert] = useState<EmergencyAlert | null>(null);

  const familyId = family?.id;
  const userId = user?.id;

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setActiveAlert(null);
    if (!open || !familyId || !userId) return () => { cancelled = true; };
    void supabase.from('emergency_alerts').select('*').eq('family_id', familyId).eq('user_id', userId).eq('status', 'active').order('triggered_at', { ascending: false }).limit(1).maybeSingle().then(({ data, error: loadError }) => {
      if (cancelled) return;
      if (loadError) {
        setError(errorMessage(loadError));
        return;
      }
      setActiveAlert(data as EmergencyAlert | null);
    }, (cause: unknown) => {
      if (!cancelled) setError(errorMessage(cause));
    });
    return () => { cancelled = true; };
  }, [open, familyId, userId]);

  async function getPosition(): Promise<{ latitude: number; longitude: number; accuracy?: number } | null> {
    if (!('geolocation' in navigator)) return null;
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
      );
    });
  }

  async function trigger() {
    if (!family || !user || !confirmed) return;
    setBusy(true); setError(null);
    try {
      const position = shareLocation ? await getPosition() : null;
      if (shareLocation && !position) throw new Error('Position indisponible. Autorisez le GPS ou désactivez le partage de position pour cette alerte.');
      const { data, error: rpcError } = await supabase.rpc('trigger_sos', {
        target_family: family.id,
        lat: position?.latitude ?? null,
        lng: position?.longitude ?? null,
        accuracy_value: position?.accuracy ?? null,
        share_with_family: shareLocation,
      });
      if (rpcError) throw rpcError;
      setActiveAlert({ id: data, family_id: family.id, user_id: user.id, status: 'active', triggered_at: new Date().toISOString() } as EmergencyAlert);
      void queryClient.invalidateQueries({ queryKey: ['emergency_alerts', family.id] });
      void queryClient.invalidateQueries({ queryKey: ['family', family.id] });
      toast('Alerte SOS envoyée aux membres autorisés.', 'info');
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function cancelAlert() {
    if (!activeAlert) return;
    setBusy(true);
    try {
      const { error: rpcError } = await supabase.rpc('cancel_emergency_alert', { target_alert: activeAlert.id, note: 'Fausse alerte annulée par le membre.' });
      if (rpcError) throw rpcError;
      setActiveAlert(null); onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ['emergency_alerts', family?.id] });
      void queryClient.invalidateQueries({ queryKey: ['family', family?.id] });
      toast('Alerte annulée.', 'info');
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return <Modal open={open} onOpenChange={onOpenChange} title="Alerte SOS familiale" description="Cette alerte prévient les membres autorisés. Elle ne remplace pas les services d’urgence officiels.">
    {error && <div className="form-message form-error" role="alert">{error}</div>}
    {activeAlert ? <div className="sos-active"><div className="sos-active-icon"><AlertTriangle size={25} /></div><h3>Alerte active</h3><p>Déclenchée {formatRelative(activeAlert.triggered_at)}. Restez en contact avec les membres de la famille.</p><Button variant="outline" onClick={cancelAlert} loading={busy}>Annuler cette alerte</Button></div> : <div className="sos-confirmation">
      <div className="sos-warning"><ShieldCheck size={22} /><p>Confirmez uniquement en cas de besoin réel. Cette alerte ne remplace pas les services d’urgence officiels.</p></div>
      <label className="check-label"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Je confirme le déclenchement de l’alerte.</label>
      <label className="check-label"><input type="checkbox" checked={shareLocation} onChange={(event) => setShareLocation(event.target.checked)} /> J’autorise le partage de ma position avec la famille pendant 30 minutes pour cette alerte.</label>
      <p className="privacy-note">Sans cette case, aucune coordonnée GPS n’est demandée ni enregistrée.</p>
      <div className="dialog-actions"><Button variant="ghost" onClick={() => onOpenChange(false)}><X size={16} /> Annuler</Button><Button variant="danger" disabled={!confirmed} loading={busy} onClick={trigger}><AlertTriangle size={17} /> Envoyer l’alerte</Button></div>
    </div>}
    {!activeAlert && <p className="sos-footnote"><CheckCircle2 size={14} /> Vous pouvez annuler une fausse alerte après l’envoi.</p>}
  </Modal>;
}
