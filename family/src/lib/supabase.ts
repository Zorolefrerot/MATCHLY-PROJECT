import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && publishableKey);
export const supabaseConfigError = !url || !publishableKey
  ? 'La configuration Supabase est absente. Renseignez VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY dans family/.env.'
  : null;

// Une valeur factice permet de charger l'écran de configuration sans effectuer de requête.
export const supabase = createClient(
  url || 'https://configuration-required.supabase.co',
  publishableKey || 'configuration-required',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'madimba-family-auth',
    },
    realtime: { params: { eventsPerSecond: 20 } },
  },
);

export const authRedirectUrl = import.meta.env.VITE_SUPABASE_AUTH_REDIRECT_URL as string | undefined || window.location.origin;
