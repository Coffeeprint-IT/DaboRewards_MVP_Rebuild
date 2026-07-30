import { supabase } from './supabase';

export interface FeedbackEntry {
  id: string;
  user_id: string | null;
  rating: number | null;
  category: string | null;
  message: string;
  is_read: boolean;
  created_at: string;
  /** Joined submitter info (admin view). */
  user_name?: string | null;
  user_phone?: string | null;
}

/** Consumer: submit feedback. Returns the new feedback id. */
export async function submitFeedback(message: string, rating?: number | null, category?: string | null): Promise<string> {
  const { data, error } = await supabase.rpc('submit_feedback', {
    p_message: message,
    p_rating: rating ?? null,
    p_category: category ?? null,
  });
  if (error) throw error;
  return data as string;
}

/** Admin: list all feedback (newest first) with submitter info. */
export async function listAdminFeedback(): Promise<FeedbackEntry[]> {
  const { data, error } = await supabase
    .from('feedback')
    .select('id, user_id, rating, category, message, is_read, created_at, users:user_id(first_name, last_name, phone)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => {
    const u = (r as { users?: { first_name?: string; last_name?: string; phone?: string } | null }).users;
    const name = u ? [u.first_name, u.last_name].filter(Boolean).join(' ').trim() : '';
    return {
      id: r.id, user_id: r.user_id, rating: r.rating, category: r.category,
      message: r.message, is_read: r.is_read, created_at: r.created_at,
      user_name: name || null, user_phone: u?.phone ?? null,
    } as FeedbackEntry;
  });
}

/** Admin: mark a feedback row read/unread. */
export async function markFeedbackRead(id: string, isRead = true): Promise<void> {
  const { error } = await supabase.from('feedback').update({ is_read: isRead }).eq('id', id);
  if (error) throw error;
}

/** Admin: count of unread feedback (sidebar badge / notification). */
export async function getUnreadFeedbackCount(): Promise<number> {
  const { data, error } = await supabase.rpc('get_unread_feedback_count');
  if (error) throw error;
  return (data as number) ?? 0;
}
