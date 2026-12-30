import { Link } from 'react-router-dom';
import { cn } from '../lib/utils';

export function Logo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return <Link to="/" className={cn('brand', className)} aria-label="MADIMBA FAMILY — Accueil">
    <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
    {!compact && <span className="brand-type"><strong>MADIMBA</strong><small>FAMILY</small></span>}
  </Link>;
}
