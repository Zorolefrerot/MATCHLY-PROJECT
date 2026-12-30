import { useEffect, useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { Button } from './ui/button';
import { Modal } from './ui/dialog';

interface InstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

export function InstallButton({ compact = false }: { compact?: boolean }) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [showIos, setShowIos] = useState(false);
  useEffect(() => {
    const listener = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPromptEvent); };
    window.addEventListener('beforeinstallprompt', listener);
    return () => window.removeEventListener('beforeinstallprompt', listener);
  }, []);
  async function install() {
    if (prompt) { await prompt.prompt(); const choice = await prompt.userChoice; if (choice.outcome === 'accepted') setPrompt(null); }
    else setShowIos(true);
  }
  return <>
    <Button variant="ghost" size={compact ? 'icon' : 'sm'} onClick={install} aria-label="Installer MADIMBA FAMILY" title="Installer l’application"><Download size={17} />{!compact && <span>Installer</span>}</Button>
    <Modal open={showIos} onOpenChange={setShowIos} title="Installer sur votre téléphone" description="L’installation dépend du navigateur et du système.">
      <div className="install-instructions"><Smartphone size={24} /><ol><li><strong>Android Chrome :</strong> menu ⋮ → « Installer l’application » ou « Ajouter à l’écran d’accueil ».</li><li><strong>iPhone Safari :</strong> Partager → « Sur l’écran d’accueil » → Ajouter.</li><li><strong>Ordinateur :</strong> icône d’installation dans la barre d’adresse.</li></ol><p>Sur iPhone, les notifications Web Push nécessitent une PWA installée et une version iOS compatible. Les appels entrants ne sont pas garantis lorsque l’application est fermée.</p></div>
      <div className="dialog-actions"><Button onClick={() => setShowIos(false)}>J’ai compris</Button></div>
    </Modal>
  </>;
}
