import type { ReactNode } from 'react';
import { LoaderCircle, SearchX } from 'lucide-react';
import { Button } from './button';

export function LoadingState({ label = 'Chargement…', full = false }: { label?: string; full?: boolean }) {
  return <div className={full ? 'loading-state loading-full' : 'loading-state'} role="status">
    <LoaderCircle className="spin" size={22} /><span>{label}</span>
  </div>;
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

export function EmptyState({ title, description, action, icon }: { title: string; description: string; action?: ReactNode; icon?: ReactNode }) {
  return <div className="empty-state">
    <div className="empty-icon">{icon || <SearchX size={24} />}</div>
    <h3>{title}</h3><p>{description}</p>{action}
  </div>;
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return <div className="error-state" role="alert">
    <strong>Impossible de charger cette section</strong><p>{message}</p>
    {retry && <Button variant="outline" size="sm" onClick={retry}>Réessayer</Button>}
  </div>;
}
