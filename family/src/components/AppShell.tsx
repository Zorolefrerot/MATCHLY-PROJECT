import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Bell, CalendarDays, Camera, ChevronRight, CircleDollarSign, LayoutDashboard, ListChecks, Map, Menu, MessageCircle, Moon, Phone, Settings, ShieldCheck, Sun, Users, WalletCards, WifiOff, X } from 'lucide-react';
import { Logo } from './Logo';
import { Avatar } from './ui/avatar';
import { Button } from './ui/button';
import { InstallButton } from './InstallButton';
import { SosModal } from './SosModal';
import { useAuth } from '../hooks/useAuth';
import { useFamily } from '../hooks/useFamily';
import { useTheme } from '../hooks/useTheme';
import { supabase } from '../lib/supabase';
import { cn, displayName } from '../lib/utils';

const primaryNav = [
  { to: '/', label: 'Accueil', icon: LayoutDashboard, end: true },
  { to: '/map', label: 'Carte', icon: Map },
  { to: '/messages', label: 'Messages', icon: MessageCircle },
  { to: '/family', label: 'Famille', icon: Users },
];
const secondaryNav = [
  { to: '/calls', label: 'Appels', icon: Phone },
  { to: '/calendar', label: 'Agenda', icon: CalendarDays },
  { to: '/expenses', label: 'Dépenses', icon: CircleDollarSign },
  { to: '/tasks', label: 'Courses & tâches', icon: ListChecks },
  { to: '/album', label: 'Album & journal', icon: Camera },
];

export function AppShell() {
  const { user, profile, signOut } = useAuth();
  const { family, membership, isManager } = useFamily();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [sosOpen, setSosOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!user) return;
    const load = async () => {
      const { count } = await supabase.from('notifications').select('*', { count: 'exact', head: true }).is('read_at', null);
      setUnread(count || 0);
    };
    void load();
    const channel = supabase.channel('shell-notifications').on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, load).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user]);

  const navLink = (item: typeof primaryNav[number]) => <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('nav-link', isActive && 'active')}><item.icon size={19} /><span>{item.label}</span>{item.to === '/notifications' && unread > 0 && <span className="nav-count">{unread > 99 ? '99+' : unread}</span>}</NavLink>;

  return <div className="app-shell">
    <aside className={cn('sidebar', mobileOpen && 'mobile-open')}>
      <div className="sidebar-top"><Logo /><button className="sidebar-close" onClick={() => setMobileOpen(false)} aria-label="Fermer le menu"><X size={20} /></button></div>
      <div className="family-switcher"><span className="family-avatar">{family?.name?.slice(0, 1) || 'M'}</span><div><strong>{family?.name || 'Ma famille'}</strong><small>{membership?.role === 'admin' ? 'Administrateur' : membership?.role === 'manager' ? 'Responsable' : 'Espace familial'}</small></div><ChevronRight size={15} /></div>
      <nav className="sidebar-nav" aria-label="Navigation principale"><p className="nav-section-label">ESSENTIEL</p>{primaryNav.map(navLink)}<p className="nav-section-label">VIE FAMILIALE</p>{secondaryNav.map(navLink)}<p className="nav-section-label">GESTION</p>{navLink({ to: '/notifications', label: 'Notifications', icon: Bell })}{isManager && navLink({ to: '/admin', label: 'Administration', icon: ShieldCheck })}{navLink({ to: '/settings', label: 'Paramètres', icon: Settings })}</nav>
      <div className="sidebar-footer"><div className="sidebar-user"><Avatar profile={profile} size="sm" /><div><strong>{displayName(profile)}</strong><small>{user?.email}</small></div><button onClick={() => void signOut()} title="Se déconnecter" aria-label="Se déconnecter"><X size={16} /></button></div></div>
    </aside>
    {mobileOpen && <button className="sidebar-backdrop" aria-label="Fermer le menu" onClick={() => setMobileOpen(false)} />}
    <div className="app-main">
      <header className="topbar"><div className="topbar-left"><button className="mobile-menu-button" onClick={() => setMobileOpen(true)} aria-label="Ouvrir le menu"><Menu size={21} /></button><Logo compact className="mobile-brand" /><div className="topbar-family"><span className="status-dot online" /><span>{family?.name || 'MADIMBA FAMILY'}</span></div></div><div className="topbar-actions"><span className={cn('connection-label', !online && 'offline')} >{online ? <><span className="status-dot online" /> En ligne</> : <><WifiOff size={14} /> Hors ligne</>}</span><InstallButton compact /><button className="icon-button" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Activer le mode clair' : 'Activer le mode sombre'}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button><NavLink to="/notifications" className="icon-button notification-button" aria-label={`Notifications${unread ? `, ${unread} non lues` : ''}`}><Bell size={18} />{unread > 0 && <span className="notification-dot" />}</NavLink><Button variant="danger" size="sm" className="sos-top-button" onClick={() => setSosOpen(true)}><AlertTriangle size={15} /> SOS</Button></div></header>
      {!online && <div className="offline-banner"><WifiOff size={15} /> Vous êtes hors ligne. Les données déjà chargées restent consultables ; la synchronisation reprendra automatiquement.</div>}
      <main className="page-content"><Outlet /></main>
      <nav className="mobile-bottom-nav" aria-label="Navigation mobile">{primaryNav.map((item) => <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => isActive ? 'active' : ''}><item.icon size={20} /><span>{item.label}</span></NavLink>)}<button onClick={() => setMobileOpen(true)} className={mobileOpen ? 'active' : ''}><Menu size={20} /><span>Plus</span></button></nav>
    </div>
    <SosModal open={sosOpen} onOpenChange={setSosOpen} />
  </div>;
}
