import { supabase } from './supabase';

export interface SponsoredAd {
  id:            string;
  merchant_id:   string | null;
  title:         string;
  subtitle:      string | null;
  banner_url:    string | null;
  logo_url:      string | null;
  cta_text:      string;
  cta_url:       string | null;
  bg_color_from: string;
  bg_color_to:   string;
  display_order: number;
  is_active:     boolean;
}

export interface RewardCatalogItem {
  id:                string;
  name:              string;
  description:       string | null;
  image_url:         string | null;
  category:          string;
  points_required:   number;
  stock_total:       number;
  stock_remaining:   number;
  is_active:         boolean;
  expiry_type:       'none' | 'days_after_redemption' | 'fixed_date' | 'fixed_datetime' | null;
  expiry_days:       number | null;
  expiry_fixed_date: string | null;
  /** Max redemptions per user (null = unlimited, 1 = once). */
  max_per_user?:     number | null;
  /** When true (and provider set), only users who scanned this provider's QR may redeem. */
  requires_partner_visit?: boolean;
  /** Provider merchant id (for the partner-visit eligibility check). */
  merchant_id?:      string | null;
  /** Reward provider/owner (Part 3 ownership). null/undefined = DaboRewards
   *  Exclusive. Branding is read live from merchants. */
  provider?:         { name: string; logo_url: string | null } | null;
}

// ─── Tier config (dynamic from DB) ────────────────────────────────────────────
export interface TierConfig {
  id:               string;
  name:             string;
  slug:             'rookie' | 'scout' | 'captain' | 'elite';
  min_stamps:       number;
  token_multiplier: number;
  description:      string | null;
  benefits:         string[];
  /** Either an emoji (legacy) OR an image URL (badge asset). The UI renders an
   *  <img> when this looks like a URL, otherwise the emoji. See isBadgeImage(). */
  icon:             string;
  color_hex:        string;
  sort_order:       number;
}

/** Fetch all tiers ordered by sort_order. Public read, no auth required. */
export async function getTiers(): Promise<TierConfig[]> {
  const { data, error } = await supabase
    .from('tiers')
    .select('id, name, slug, min_stamps, token_multiplier, description, benefits, icon, color_hex, sort_order')
    .order('sort_order');
  if (error) throw error;
  return (data ?? []) as TierConfig[];
}

/** Fetch all active sponsored ads ordered by display_order. */
export async function listSponsoredAds(): Promise<SponsoredAd[]> {
  const { data, error } = await supabase
    .from('sponsored_ads')
    .select('id, merchant_id, title, subtitle, banner_url, logo_url, cta_text, cta_url, bg_color_from, bg_color_to, display_order, is_active')
    .eq('is_active', true)
    .order('display_order');
  if (error) throw error;
  return (data ?? []) as SponsoredAd[];
}

/** Fetch all active reward catalog items ordered by points required. */
export async function listRewardCatalog(): Promise<RewardCatalogItem[]> {
  const { data, error } = await supabase
    .from('reward_catalog')
    .select('id, name, description, image_url, category, points_required, stock_total, stock_remaining, is_active, expiry_type, expiry_days, expiry_fixed_date, max_per_user, requires_partner_visit, merchant_id, merchant:merchants(name, logo_url)')
    .eq('is_active', true)
    .order('points_required');
  if (error) throw error;
  return (data ?? []).map((r) => {
    const row = r as RewardCatalogItem & { merchant?: { name: string; logo_url: string | null } | { name: string; logo_url: string | null }[] | null };
    const m = Array.isArray(row.merchant) ? row.merchant[0] : row.merchant;
    return { ...row, provider: m ? { name: m.name, logo_url: m.logo_url ?? null } : null };
  });
}

export interface RedeemRewardResult {
  result:       'redeemed' | 'insufficient_points' | 'out_of_stock' | 'not_found' | 'unauthorized' | 'not_active' | 'limit_reached' | 'not_eligible';
  points_spent: number | null;
  points_left:  number | null;
}

/** True if the user has scanned a QR belonging to this merchant (claim_history).
 *  Used to pre-check partner-visit-gated rewards before showing Redeem. */
export async function hasVisitedMerchant(userId: string, merchantId: string): Promise<boolean> {
  const { count, error } = await supabase
    .from('claim_history')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('merchant_id', merchantId);
  if (error) return false;
  return (count ?? 0) > 0;
}

/** Atomically deduct points and redeem a reward for the given user. */
export async function redeemReward(userId: string, rewardId: string): Promise<RedeemRewardResult> {
  const { data, error } = await supabase.rpc('redeem_reward', {
    p_user_id:  userId,
    p_reward_id: rewardId,
  });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as RedeemRewardResult;
  return row;
}

export interface RedemptionEntry {
  id:              string;
  reward_id:       string;
  reward_name:     string;
  reward_image:    string | null;
  points_spent:    number;
  status:          'active' | 'used' | 'expired' | 'cancelled';
  redeemed_at:     string;
  expires_at:      string | null;
  used_at:         string | null;
  /** Unique, scannable per-instance code presented to staff for consumption. */
  redemption_code: string | null;
  /** Reward content (from reward_catalog) for the detail view. */
  reward_description: string | null;
  reward_category:    string | null;
  /** Provider (merchant) branding for the "Use Now" confirmation screen. */
  merchant_name:      string | null;
  merchant_logo:      string | null;
}

export interface UseRewardResult {
  result:  'used' | 'already_used' | 'expired' | 'not_found' | string;
  used_at: string | null;
}

/** Consumer marks their OWN active reward as used (slide-to-confirm). */
export async function useReward(redemptionId: string): Promise<UseRewardResult> {
  const { data, error } = await supabase.rpc('use_my_reward', { p_redemption_id: redemptionId });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as UseRewardResult | undefined;
  return row ?? { result: 'not_found', used_at: null };
}

// ─── Referral reward summary (consumer-facing) ───────────────────────────────
export interface ReferralRewards {
  enabled: boolean;
  points:  number;
  tokens:  number;
  tickets: number;
  stamps:  number;
}

/** The current referrer reward (what the inviter earns), driven by admin config. */
export async function getReferralRewards(): Promise<ReferralRewards | null> {
  const { data, error } = await supabase.rpc('get_referral_rewards');
  if (error) return null;
  const row = (Array.isArray(data) ? data[0] : data) as ReferralRewards | undefined;
  return row ?? null;
}

/** Human summary of a referral reward, e.g. "100 points" or "2 tickets" or
 *  "100 points + 1 ticket". Returns '' when the program grants nothing. */
export function formatReferralReward(r: ReferralRewards | null): string {
  if (!r) return '';
  return formatRewardParts(r.points, r.tokens, r.tickets, r.stamps);
}

/** Human summary of arbitrary reward currencies, e.g. "+50 points · +1 ticket". */
export function formatRewardParts(points = 0, tokens = 0, tickets = 0, stamps = 0): string {
  const parts: string[] = [];
  if (points)  parts.push(`${points} point${points !== 1 ? 's' : ''}`);
  if (tokens)  parts.push(`${tokens} token${tokens !== 1 ? 's' : ''}`);
  if (tickets) parts.push(`${tickets} ticket${tickets !== 1 ? 's' : ''}`);
  if (stamps)  parts.push(`${stamps} stamp${stamps !== 1 ? 's' : ''}`);
  return parts.join(' + ');
}

// ─── Referral invite (pre-auth onboarding) ───────────────────────────────────
export interface ReferralInvite {
  valid:                 boolean;
  referrer_first_name:   string | null;
  referrer_phone_masked: string | null;
  enabled:               boolean;
  referee_points:        number;
  referee_tokens:        number;
  referee_tickets:       number;
  referee_stamps:        number;
}

/** Resolve a referral code into the referrer's name + masked phone + referee
 *  reward, for the onboarding "you were invited by …" banner. Callable pre-auth. */
export async function getReferralInvite(code: string): Promise<ReferralInvite | null> {
  if (!code || !code.trim()) return null;
  const { data, error } = await supabase.rpc('get_referral_invite', { p_code: code.trim() });
  if (error) return null;
  const row = (Array.isArray(data) ? data[0] : data) as ReferralInvite | undefined;
  return row ?? null;
}

/** Fetch the calling user's redemption history (auto-expires stale entries). */
export async function getUserRedemptions(userId: string): Promise<RedemptionEntry[]> {
  const { data, error } = await supabase.rpc('get_user_redemptions', {
    p_user_id: userId,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as RedemptionEntry[];
}
