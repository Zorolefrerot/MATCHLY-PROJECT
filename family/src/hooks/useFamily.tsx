import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Family, FamilyMember, Profile } from '../lib/types';
import { useAuth } from './useAuth';

interface FamilyValue {
  family: Family | null;
  membership: FamilyMember | null;
  members: FamilyMember[];
  profiles: Profile[];
  loading: boolean;
  error: string | null;
  isAdmin: boolean;
  isManager: boolean;
  refresh: () => Promise<void>;
}

const FamilyContext = createContext<FamilyValue | null>(null);

export function FamilyProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const [family, setFamily] = useState<Family | null>(null);
  const [membership, setMembership] = useState<FamilyMember | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(Boolean(user));
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user || !isSupabaseConfigured) {
      setFamily(null); setMembership(null); setMembers([]); setProfiles([]); setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data: memberships, error: membershipError } = await supabase
        .from('family_members')
        .select('*, families(*)')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .order('joined_at', { ascending: true });
      if (membershipError) throw membershipError;
      const current = (memberships?.[0] || null) as (FamilyMember & { families?: Family }) | null;
      setMembership(current);
      setFamily(current?.families || null);
      if (!current?.family_id) {
        setMembers([]); setProfiles([]);
        return;
      }
      const { data: familyMembers, error: membersError } = await supabase
        .from('family_members')
        .select('*')
        .eq('family_id', current.family_id)
        .eq('status', 'active')
        .order('joined_at', { ascending: true });
      if (membersError) throw membersError;
      const rows = (familyMembers || []) as FamilyMember[];
      setMembers(rows);
      const ids = rows.map((member) => member.user_id);
      if (ids.length) {
        const { data: profileRows, error: profilesError } = await supabase.from('profiles').select('*').in('id', ids);
        if (profilesError) throw profilesError;
        setProfiles((profileRows || []) as Profile[]);
      } else setProfiles([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible de charger la famille.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (!user || !membership || !profile) return;
    const lastActive = profile.privacy_settings?.show_last_active === false ? null : new Date().toISOString();
    void supabase.from('family_members').update({ last_active_at: lastActive }).eq('id', membership.id).then(({ error }) => {
      if (!error) setMembership((current) => current ? { ...current, last_active_at: lastActive } : current);
    });
  }, [user?.id, membership?.id, profile?.privacy_settings?.show_last_active]);

  const value = useMemo<FamilyValue>(() => ({
    family, membership, members, profiles, loading, error,
    isAdmin: membership?.role === 'admin',
    isManager: membership?.role === 'admin' || membership?.role === 'manager',
    refresh,
  }), [family, membership, members, profiles, loading, error, refresh]);

  return <FamilyContext.Provider value={value}>{children}</FamilyContext.Provider>;
}

export function useFamily() {
  const context = useContext(FamilyContext);
  if (!context) throw new Error('useFamily doit être utilisé dans FamilyProvider');
  return context;
}

export function useProfileMap() {
  const { profiles } = useFamily();
  return useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);
}
