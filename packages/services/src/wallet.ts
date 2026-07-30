import { supabase } from './supabase';
import type { Wallet } from '@dabo/types';

export async function getWallet(userId: string): Promise<Wallet | null> {
  const { data, error } = await supabase
    .from('wallet')
    .select('id, user_id, points, tokens, tickets, stamps, updated_at, users(qualifying_stamps)')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  if (!data)  return null;

  // Embedded users row → rolling 90-day qualifying stamps (drives tier).
  const u = Array.isArray((data as { users?: unknown }).users)
    ? (data as { users: { qualifying_stamps?: number }[] }).users[0]
    : (data as { users?: { qualifying_stamps?: number } }).users;

  return {
    id:        data.id,
    userId:    data.user_id,
    points:    data.points,
    tokens:    data.tokens,
    tickets:   data.tickets,
    stamps:    data.stamps,
    qualifyingStamps: u?.qualifying_stamps ?? 0,
    updatedAt: data.updated_at,
  };
}
