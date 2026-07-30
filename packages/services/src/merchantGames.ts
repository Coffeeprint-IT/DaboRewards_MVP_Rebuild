import { supabase } from './supabase';

/**
 * Merchant gamification platform — generic, reusable across all merchants.
 * Consumer helpers (get/play via SECURITY DEFINER RPCs) + admin CRUD (direct
 * table access, gated by the merchant_games admin RLS policies).
 */

// ─── Shared shapes ────────────────────────────────────────────────────────────

export type MerchantGameType = 'scratch' | 'spin' | 'instant_win';
export type MerchantPrizeType = 'points' | 'tokens' | 'tickets' | 'voucher' | 'none';

export interface MerchantGameTheme {
  primary?: string;
  accent?: string;
  banner_url?: string;
  cover_image?: string;
  foil_color?: string;
}

/** Prize as shown to the consumer before playing (no weights/odds leaked). */
export interface MerchantGamePrizeDisplay {
  id: string;
  label: string;
  label_ms: string | null;
  label_zh: string | null;
  image_url: string | null;
  prize_type: MerchantPrizeType;
}

/** Active game returned to the consumer by get_active_merchant_game. */
export interface ActiveMerchantGame {
  id: string;
  merchant_id: string;
  merchant_name: string | null;
  merchant_logo: string | null;
  game_type: MerchantGameType;
  title: string;
  title_ms: string | null;
  title_zh: string | null;
  theme: MerchantGameTheme;
  can_play: boolean;
  prizes: MerchantGamePrizeDisplay[];
}

/** Winning prize returned by play_merchant_game. */
export interface MerchantGameWin {
  id: string;
  label: string;
  label_ms: string | null;
  label_zh: string | null;
  image_url: string | null;
  prize_type: MerchantPrizeType;
  prize_amount: number;
  reward_id: string | null;
}

export interface MerchantGamePlayResult {
  result: 'played' | 'limit_reached' | 'not_available' | 'no_prizes' | string;
  prize: MerchantGameWin | null;
  redemption_id: string | null;
}

// ─── Consumer ─────────────────────────────────────────────────────────────────

/** Look up the merchant's active in-window game (or null). */
export async function getActiveMerchantGame(merchantId: string): Promise<ActiveMerchantGame | null> {
  const { data, error } = await supabase.rpc('get_active_merchant_game', { p_merchant_id: merchantId });
  if (error) throw error;
  return (data ?? null) as ActiveMerchantGame | null;
}

/** Play the game: draws + grants a weighted prize, returns the win for reveal. */
export async function playMerchantGame(gameId: string, qrSerial?: string | null): Promise<MerchantGamePlayResult> {
  const { data, error } = await supabase.rpc('play_merchant_game', {
    p_game_id: gameId,
    p_qr_serial: qrSerial ?? null,
  });
  if (error) throw error;
  const row = (data ?? {}) as Partial<MerchantGamePlayResult>;
  return {
    result: row.result ?? 'not_available',
    prize: row.prize ?? null,
    redemption_id: row.redemption_id ?? null,
  };
}

// ─── Home gamification feeds ──────────────────────────────────────────────────

export interface RecentWin {
  mask: string;
  label: string;
  source: string;
  won_at: string;
}

/** Anonymized community "just won" feed for the Home ticker. */
export async function getRecentWins(limit = 12): Promise<RecentWin[]> {
  const { data, error } = await supabase.rpc('get_recent_wins', { p_limit: limit });
  if (error) throw error;
  return (data ?? []) as RecentWin[];
}

export interface WinnablePrize {
  prize_id: string;
  label: string;
  label_ms: string | null;
  label_zh: string | null;
  image_url: string | null;
  prize_type: MerchantPrizeType;
  merchant_id: string;
  merchant_name: string | null;
  merchant_logo: string | null;
}

/** Prizes currently winnable across all live merchant games (jackpot teaser). */
export async function getWinnablePrizes(limit = 12): Promise<WinnablePrize[]> {
  const { data, error } = await supabase.rpc('get_winnable_prizes', { p_limit: limit });
  if (error) throw error;
  return (data ?? []) as WinnablePrize[];
}

// ─── Admin: games ─────────────────────────────────────────────────────────────

export interface MerchantGameRow {
  id: string;
  merchant_id: string;
  game_type: MerchantGameType;
  title: string;
  title_ms: string | null;
  title_zh: string | null;
  theme: MerchantGameTheme;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  daily_play_limit: number | null;
  per_user_daily_limit: number | null;
  created_at: string;
}

export interface MerchantGameUpsertParams {
  merchant_id: string;
  game_type: MerchantGameType;
  title: string;
  title_ms?: string | null;
  title_zh?: string | null;
  theme?: MerchantGameTheme;
  is_active: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  daily_play_limit?: number | null;
  per_user_daily_limit?: number | null;
}

const GAME_COLS =
  'id, merchant_id, game_type, title, title_ms, title_zh, theme, is_active, starts_at, ends_at, daily_play_limit, per_user_daily_limit, created_at';

/** List merchant games, optionally filtered to one merchant. */
export async function listMerchantGames(merchantId?: string): Promise<MerchantGameRow[]> {
  let q = supabase.from('merchant_games').select(GAME_COLS).order('created_at', { ascending: false });
  if (merchantId) q = q.eq('merchant_id', merchantId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as MerchantGameRow[];
}

export async function createMerchantGame(params: MerchantGameUpsertParams): Promise<MerchantGameRow> {
  const { data, error } = await supabase
    .from('merchant_games')
    .insert({ theme: {}, ...params })
    .select(GAME_COLS)
    .single();
  if (error) throw error;
  return data as MerchantGameRow;
}

export async function updateMerchantGame(id: string, params: Partial<MerchantGameUpsertParams>): Promise<MerchantGameRow> {
  const { data, error } = await supabase
    .from('merchant_games')
    .update(params)
    .eq('id', id)
    .select(GAME_COLS)
    .single();
  if (error) throw error;
  return data as MerchantGameRow;
}

export async function toggleMerchantGame(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase.from('merchant_games').update({ is_active: isActive }).eq('id', id);
  if (error) throw error;
}

export async function deleteMerchantGame(id: string): Promise<void> {
  const { error } = await supabase.from('merchant_games').delete().eq('id', id);
  if (error) throw error;
}

// ─── Admin: prize pool ────────────────────────────────────────────────────────

export interface MerchantGamePrizeRow {
  id: string;
  game_id: string;
  label: string;
  label_ms: string | null;
  label_zh: string | null;
  image_url: string | null;
  prize_type: MerchantPrizeType;
  prize_amount: number;
  reward_id: string | null;
  weight: number;
  stock_total: number | null;
  stock_remaining: number | null;
  guaranteed_every: number | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
}

export interface MerchantGamePrizeUpsertParams {
  game_id: string;
  label: string;
  label_ms?: string | null;
  label_zh?: string | null;
  image_url?: string | null;
  prize_type: MerchantPrizeType;
  prize_amount?: number;
  reward_id?: string | null;
  weight: number;
  stock_total?: number | null;
  stock_remaining?: number | null;
  guaranteed_every?: number | null;
  is_active?: boolean;
  sort_order?: number;
}

const PRIZE_COLS =
  'id, game_id, label, label_ms, label_zh, image_url, prize_type, prize_amount, reward_id, weight, stock_total, stock_remaining, guaranteed_every, is_active, sort_order, created_at';

export async function listMerchantGamePrizes(gameId: string): Promise<MerchantGamePrizeRow[]> {
  const { data, error } = await supabase
    .from('merchant_game_prizes')
    .select(PRIZE_COLS)
    .eq('game_id', gameId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as MerchantGamePrizeRow[];
}

export async function upsertMerchantGamePrize(
  params: MerchantGamePrizeUpsertParams,
  id?: string,
): Promise<MerchantGamePrizeRow> {
  const payload: Record<string, unknown> = {
    game_id:      params.game_id,
    label:        params.label,
    label_ms:     params.label_ms ?? null,
    label_zh:     params.label_zh ?? null,
    image_url:    params.image_url ?? null,
    prize_type:   params.prize_type,
    prize_amount: params.prize_amount ?? 0,
    reward_id:    params.reward_id ?? null,
    weight:       params.weight,
    stock_total:     params.stock_total ?? null,
    stock_remaining: params.stock_remaining ?? null,
    guaranteed_every: params.guaranteed_every ?? null,
    is_active:    params.is_active ?? true,
    sort_order:   params.sort_order ?? 0,
  };
  if (id !== undefined) {
    const { data, error } = await supabase
      .from('merchant_game_prizes')
      .update(payload)
      .eq('id', id)
      .select(PRIZE_COLS)
      .single();
    if (error) throw error;
    return data as MerchantGamePrizeRow;
  }
  const { data, error } = await supabase
    .from('merchant_game_prizes')
    .insert(payload)
    .select(PRIZE_COLS)
    .single();
  if (error) throw error;
  return data as MerchantGamePrizeRow;
}

export async function deleteMerchantGamePrize(id: string): Promise<void> {
  const { error } = await supabase.from('merchant_game_prizes').delete().eq('id', id);
  if (error) throw error;
}
