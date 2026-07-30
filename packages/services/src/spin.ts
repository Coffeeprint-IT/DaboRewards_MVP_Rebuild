import { supabase } from './supabase';

export type SpinRewardType = 'points' | 'tokens' | 'tickets' | 'stamps';

export interface SpinSegment {
  id:           string;
  label:        string;
  reward_type:  SpinRewardType;
  reward_amount: number;
  weight:       number;
  color:        string | null;
}

export interface SpinResult {
  result:        'success' | 'insufficient_tokens' | 'no_segments';
  reward_type:   SpinRewardType | null;
  reward_amount: number | null;
  segment_label: string | null;
  segment_id:    string | null;   // unique winning segment id (match the wheel slice by this, not label)
}

export interface SpinHistoryEntry {
  id:            string;
  reward_type:   string;
  reward_amount: number;
  spun_at:       string;
}

// DB result codes → TypeScript interface codes
const SPIN_RESULT_MAP: Record<string, SpinResult['result']> = {
  spun:                     'success',
  insufficient_tokens:      'insufficient_tokens',
  no_active_spin_segments:  'no_segments',
  no_segments:              'no_segments',
};

/** Spend 1 token to spin the wheel. */
export async function spinWheel(userId: string): Promise<SpinResult> {
  const { data, error } = await supabase.rpc('spin_wheel', { p_user_id: userId });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as SpinResult & { result: string };
  return {
    ...row,
    result: (SPIN_RESULT_MAP[row.result] ?? row.result) as SpinResult['result'],
  };
}

/** Fetch active spin wheel segments ordered by admin-configured sort_order. */
export async function getSpinSegments(): Promise<SpinSegment[]> {
  const { data, error } = await supabase
    .from('spin_segments')
    .select('id, label, reward_type, reward_amount, weight, color')
    .eq('is_active', true)
    .order('sort_order')
    .order('id');

  if (error) throw error;
  return (data ?? []) as SpinSegment[];
}

/** Fetch recent spin history for a user.
 *  NOTE: spin_history has no FK to spin_segments, so we only select its own columns. */
export async function getUserSpinHistory(userId: string, limit = 10): Promise<SpinHistoryEntry[]> {
  const { data, error } = await supabase
    .from('spin_history')
    .select('id, reward_type, reward_amount, spun_at')
    .eq('user_id', userId)
    .order('spun_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data ?? []) as SpinHistoryEntry[];
}
