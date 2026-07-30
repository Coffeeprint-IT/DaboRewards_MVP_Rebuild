import { supabase } from './supabase';

export interface NotificationEntry {
  id:         string;
  event_type: string;
  metadata:   Record<string, unknown>;
  created_at: string;
}

/** Fetch the most recent analytics events for a user as their notification feed. */
export async function getUserNotifications(
  userId: string,
  limit = 20
): Promise<NotificationEntry[]> {
  const { data, error } = await supabase
    .from('analytics')
    .select('id, event_type, metadata, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data ?? []) as NotificationEntry[];
}
