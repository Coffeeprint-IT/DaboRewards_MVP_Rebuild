import { supabase } from './supabase';

export interface Campaign {
  id:                   string;
  title:                string;
  description:          string | null;
  banner_url:           string | null;
  status:               'draft' | 'active' | 'completed' | 'cancelled';
  /** Mechanic slug from campaign_types registry — e.g. 'raffle', 'leaderboard', 'stamp_card'. */
  campaign_type:        string;
  start_date:           string | null;
  end_date:             string | null;
  max_tickets_per_user: number | null;
  created_at:           string;
  /**
   * prize is a single OBJECT — campaigns.prize_id is a forward FK (many→one).
   * PostgREST returns a plain object, NOT an array, for forward FK joins.
   * Use `campaign.prize?.name`, NOT `campaign.prizes?.[0]?.name`.
   */
  prize?: Prize | null;
  /** Partner running this campaign (campaigns.merchant_id → merchants).
   *  null = DaboRewards. Branding read live from merchants. */
  merchant?: { name: string; logo_url: string | null } | null;
}

export interface Prize {
  id:              string;
  name:            string;
  description:     string | null;
  stock_remaining: number;
}

export interface EnterCampaignResult {
  result:            'success' | 'insufficient_tickets' | 'campaign_ended' | 'max_tickets_reached' | 'campaign_not_found';
  tickets_used:      number | null;
  tickets_remaining: number | null;
  total_entered:     number | null;
}

export interface UserCampaignEntry {
  campaign_id:  string;
  tickets_used: number;
  created_at:   string;  // column is created_at in DB (not entered_at)
}

/** List active campaigns visible to consumers. */
export async function listActiveCampaigns(): Promise<Campaign[]> {
  const { data, error } = await supabase
    .from('campaigns')
    .select(`
      id, title, description, banner_url, status, campaign_type,
      start_date, end_date, max_tickets_per_user, created_at,
      prize:prize_id(id, name, description, stock_remaining),
      merchant:merchant_id(name, logo_url)
    `)
    .eq('status', 'active')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as Campaign[];
}

/** Get a single campaign by ID. */
export async function getCampaign(campaignId: string): Promise<Campaign | null> {
  const { data, error } = await supabase
    .from('campaigns')
    .select(`
      id, title, description, banner_url, status, campaign_type,
      start_date, end_date, max_tickets_per_user, created_at,
      prize:prize_id(id, name, description, stock_remaining),
      merchant:merchant_id(name, logo_url)
    `)
    .eq('id', campaignId)
    .single();

  if (error) return null;
  return data as unknown as Campaign;
}

/** Enter a raffle campaign using the caller's tickets. */
export async function enterCampaign(
  userId: string,
  campaignId: string,
  tickets: number
): Promise<EnterCampaignResult> {
  const { data, error } = await supabase.rpc('enter_campaign', {
    p_user_id:    userId,
    p_campaign_id: campaignId,
    p_tickets:    tickets,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row as EnterCampaignResult;
}

/** A single prize row in the campaign_prizes junction table, joined to prizes. */
export interface CampaignPrizeEntry {
  id:         string;
  rank_label: string;
  sort_order: number;
  quantity:   number;
  prize: {
    id:          string;
    name:        string;
    description: string | null;
    image_url:   string | null;
  };
}

/** Fetch all prizes configured for a campaign, sorted by rank. */
export async function getCampaignPrizes(campaignId: string): Promise<CampaignPrizeEntry[]> {
  const { data, error } = await supabase
    .from('campaign_prizes')
    .select('id, rank_label, sort_order, quantity, prize:prizes(id, name, description, image_url)')
    .eq('campaign_id', campaignId)
    .order('sort_order');

  if (error) return [];
  return (data ?? []) as unknown as CampaignPrizeEntry[];
}

/** How many tickets the user has entered across all campaigns. */
export async function getUserCampaignEntries(userId: string): Promise<UserCampaignEntry[]> {
  const { data, error } = await supabase
    .from('campaign_entries')
    .select('campaign_id, tickets_used, created_at')
    .eq('user_id', userId);

  if (error) throw error;
  return (data ?? []) as UserCampaignEntry[];
}
