import { supabase } from './supabase';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface StreakStatus {
  current_streak:      number;
  longest_streak:      number;
  last_claim_date:     string | null;  // ISO date (YYYY-MM-DD) or null
  can_claim_today:     boolean;
  next_reward_tokens:  number;
  total_days:          number;
}

export interface StreakClaimResult {
  result:              'claimed' | 'already_claimed' | 'unauthorized' | string;
  tokens_earned:       number;
  current_streak:      number;
  next_reward_tokens:  number;
}

// ─── Functions ───────────────────────────────────────────────────────────────

/**
 * Returns the current user's streak status.
 * Safe to call unauthenticated — returns a 'not found' shape if user is new.
 */
export async function getStreakStatus(userId: string): Promise<StreakStatus> {
  const { data, error } = await supabase.rpc('get_streak_status', { p_user_id: userId });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as StreakStatus;
  return row;
}

/**
 * Claims the daily streak reward for today.
 * Returns 'already_claimed' if the user already claimed today.
 */
export async function claimDailyStreak(userId: string): Promise<StreakClaimResult> {
  const { data, error } = await supabase.rpc('claim_daily_streak', { p_user_id: userId });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as StreakClaimResult;
  return {
    result:             row.result,
    tokens_earned:      row.tokens_earned      ?? 0,
    current_streak:     row.current_streak     ?? 0,
    next_reward_tokens: row.next_reward_tokens ?? 1,
  };
}

/**
 * Reads the 7-day streak reward schedule from system_config.
 * Returns { day_1: N, day_2: N, ..., day_7: N }
 */
export async function getStreakSchedule(): Promise<Record<string, number>> {
  const FALLBACK = { day_1: 1, day_2: 1, day_3: 2, day_4: 1, day_5: 1, day_6: 1, day_7: 3 };

  // Read via SECURITY DEFINER RPC: system_config's only RLS policy is is_admin(),
  // so a direct table read fails for consumers. The RPC exposes just the schedule.
  const { data, error } = await supabase.rpc('get_streak_schedule');
  if (error || data == null) return FALLBACK;

  try {
    const obj = typeof data === 'string' ? JSON.parse(data) : data;
    return obj as Record<string, number>;
  } catch {
    return FALLBACK;
  }
}
