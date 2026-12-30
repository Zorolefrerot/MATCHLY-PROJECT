import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';

const tables = ['messages', 'message_attachments', 'message_reactions', 'message_receipts', 'conversations', 'conversation_members', 'location_shares', 'presence_status', 'geofence_events', 'notifications', 'emergency_alerts', 'emergency_alert_locations', 'family_events', 'shopping_items', 'tasks', 'family_posts', 'calls'];

export function useFamilyRealtime(familyId?: string, userId?: string) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!familyId || !userId) return;
    const channel = supabase.channel(`family-${familyId}`);
    for (const table of tables) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        void queryClient.invalidateQueries({ queryKey: ['family', familyId] });
        void queryClient.invalidateQueries({ queryKey: [table, familyId] });
        if (table === 'calls') {
          void queryClient.invalidateQueries({ queryKey: ['incoming_calls', familyId, userId] });
        }
        if (['messages', 'message_attachments', 'message_reactions', 'message_receipts', 'conversations', 'conversation_members'].includes(table)) {
          void queryClient.invalidateQueries({ queryKey: ['conversations', familyId] });
          void queryClient.invalidateQueries({ queryKey: ['recent_messages', familyId] });
        }
      });
    }
    channel.subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [familyId, userId, queryClient]);
}
