import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { FamilyProvider, useFamily } from './hooks/useFamily';
import { ThemeProvider } from './hooks/useTheme';
import { ToastProvider } from './hooks/useToast';
import { isSupabaseConfigured } from './lib/supabase';
import { AppShell } from './components/AppShell';
import { LoadingState } from './components/ui/states';
import { AuthPage } from './pages/AuthPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { DashboardPage } from './pages/DashboardPage';
import { FamilyPage } from './pages/FamilyPage';
import { MapPage } from './pages/MapPage';
import { MessagesPage } from './pages/MessagesPage';
import { CallsPage } from './pages/CallsPage';
import { CalendarPage } from './pages/CalendarPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { TasksPage } from './pages/TasksPage';
import { AlbumPage } from './pages/AlbumPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { AdminPage } from './pages/AdminPage';
import { SettingsPage } from './pages/SettingsPage';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 10_000 } } });

function RegisterServiceWorker() {
  const location = useLocation();
  useEffect(() => {
    if ('serviceWorker' in navigator && isSupabaseConfigured) {
      const register = () => navigator.serviceWorker.register('/sw.js').catch(() => undefined);
      if (document.readyState === 'complete') register(); else window.addEventListener('load', register, { once: true });
    }
  }, [location.pathname]);
  return null;
}

function ApplicationRoutes() {
  const { user, loading: authLoading } = useAuth();
  const { family, loading: familyLoading } = useFamily();
  const location = useLocation();
  if (location.pathname === '/privacy') return <PrivacyPage />;
  if (!isSupabaseConfigured || (!authLoading && !user)) return <AuthPage />;
  if (authLoading || (user && familyLoading)) return <LoadingState full label="Ouverture de votre espace familial…" />;
  if (user && !family) return <OnboardingPage />;
  return <Routes><Route element={<AppShell />}><Route index element={<DashboardPage />} /><Route path="family" element={<FamilyPage />} /><Route path="map" element={<MapPage />} /><Route path="messages" element={<MessagesPage />} /><Route path="calls" element={<CallsPage />} /><Route path="calendar" element={<CalendarPage />} /><Route path="expenses" element={<ExpensesPage />} /><Route path="tasks" element={<TasksPage />} /><Route path="album" element={<AlbumPage />} /><Route path="notifications" element={<NotificationsPage />} /><Route path="admin" element={<AdminPage />} /><Route path="settings" element={<SettingsPage />} /><Route path="*" element={<Navigate to="/" replace />} /></Route></Routes>;
}

export default function App() {
  return <QueryClientProvider client={queryClient}><ThemeProvider><ToastProvider><AuthProvider><FamilyProvider><BrowserRouter><RegisterServiceWorker /><ApplicationRoutes /></BrowserRouter></FamilyProvider></AuthProvider></ToastProvider></ThemeProvider></QueryClientProvider>;
}
