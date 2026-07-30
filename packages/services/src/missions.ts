import { supabase } from './supabase';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MissionCondition {
  id:           string;
  mission_id:   string;
  action_type:  string;
  action_count: number;
  sort_order:   number;
}

export interface MissionConditionProgress {
  condition_id: string;
  mission_id:   string;
  progress:     number;
  completed:    boolean;
  period_key:   string | null;
}

export interface Mission {
  id:             string;
  title:          string;
  description:    string | null;
  action_type:    string;   // for legacy single-condition missions
  period_type:    'daily' | 'weekly' | 'one_time' | 'campaign_repeatable' | string;
  action_count:   number;   // for legacy single-condition missions
  reward_type:    'points' | 'tokens' | 'tickets';
  reward_amount:  number;
  is_active:      boolean;
  is_repeatable:  boolean;
  campaign_id:    string | null;
  reset_strategy: string | null;
  conditions:     MissionCondition[];  // empty for legacy single-condition missions
}

export interface MissionProgress {
  mission_id:  string;
  progress:    number;
  completed:   boolean;
  period_key:  string | null;
}

export interface CompleteMissionResult {
  result:          'completed' | 'already_completed' | 'not_found' | 'not_active';
  progress:        number | null;
  action_count:    number | null;
  reward_credited: boolean | null;
}

// ─── Queries ──────────────────────────────────────────────────────────────────

/** List all active missions, including conditions for composite missions. */
export async function listActiveMissions(): Promise<Mission[]> {
  const { data, error } = await supabase
    .from('missions')
    .select(`
      id, title, description, action_type,
      period_type:type,
      action_count, reward_type, reward_amount, is_active,
      is_repeatable, campaign_id, reset_strategy,
      conditions:mission_conditions(id, action_type, action_count, sort_order)
    `)
    .eq('is_active', true)
    .order('type')
    .order('title');

  if (error) throw error;
  const rows = (data ?? []) as (Mission & { conditions?: MissionCondition[] | null })[];
  return rows.map((r) => ({ ...r, conditions: r.conditions ?? [] }));
}

/** Fetch a user's legacy mission_progress rows for the current period. */
export async function getUserMissionProgress(userId: string): Promise<MissionProgress[]> {
  const now       = new Date();
  const dailyKey  = now.toISOString().slice(0, 10);
  const weekNum   = getISOWeekKey(now);

  const { data, error } = await supabase
    .from('mission_progress')
    .select('mission_id, progress, completed, period_key')
    .eq('user_id', userId)
    .or(`period_key.is.null,period_key.eq.${dailyKey},period_key.eq.${weekNum}`);

  if (error) throw error;
  return (data ?? []) as MissionProgress[];
}

/** Fetch per-condition progress for composite missions. */
export async function getUserConditionProgress(userId: string): Promise<MissionConditionProgress[]> {
  const now      = new Date();
  const dailyKey = now.toISOString().slice(0, 10);
  const weekNum  = getISOWeekKey(now);

  const { data, error } = await supabase
    .from('mission_condition_progress')
    .select('condition_id, mission_id, progress, completed, period_key')
    .eq('user_id', userId)
    .or(`period_key.is.null,period_key.eq.${dailyKey},period_key.eq.${weekNum}`);

  if (error) throw error;
  return (data ?? []) as MissionConditionProgress[];
}

export interface PartnerVisitResult {
  result: 'checked_in' | 'cooldown' | 'merchant_not_found';
  next_visit_at: string | null;
}

/** Check in at a partner merchant outlet, advancing any active partner_visit missions.
 *  Enforces a 24-hour cooldown per merchant. */
export async function recordPartnerVisit(
  userId: string,
  merchantId: string,
): Promise<PartnerVisitResult> {
  const { data, error } = await supabase.rpc('record_partner_visit', {
    p_user_id:     userId,
    p_merchant_id: merchantId,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row as PartnerVisitResult;
}

/** Replay past analytics events against newly-created missions that have no
 *  progress row yet. Safe to call on every page load — skips missions that
 *  already have progress. */
export async function backfillMissionProgress(userId: string): Promise<void> {
  const { error } = await supabase.rpc('backfill_mission_progress', {
    p_user_id: userId,
  });
  // Non-fatal — best-effort backfill
  if (error) console.warn('[backfillMissionProgress]', error.message);
}

/** Count how many missions the user completed today (UTC day).
 *  Reads from analytics so repeatable missions that delete their progress
 *  row on completion are still counted correctly. */
export async function getMissionCompletedToday(userId: string): Promise<number> {
  const today    = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const { count, error } = await supabase
    .from('analytics')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('event_type', 'mission_complete')
    .gte('created_at', `${today}T00:00:00Z`)
    .lt('created_at', `${tomorrow}T00:00:00Z`);

  if (error) return 0;
  return count ?? 0;
}

/** Trigger mission completion for an explicit single-condition action. */
export async function completeMission(
  userId: string,
  missionId: string,
  periodKey: string | null = null
): Promise<CompleteMissionResult> {
  const { data, error } = await supabase.rpc('complete_mission', {
    p_user_id:    userId,
    p_mission_id: missionId,
    p_period_key: periodKey,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row as CompleteMissionResult;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getISOWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}
