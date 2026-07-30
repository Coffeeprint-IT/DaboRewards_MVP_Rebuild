import { supabase } from './supabase';
import type { LocationSource } from './location';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface RecordScanParams {
  user_id:               string;
  qr_serial:             string;
  merchant_id?:          string | null;
  merchant_name?:        string | null;
  campaign_id?:          string | null;
  campaign_title?:       string | null;
  token_reward:          number;
  stamp_reward:          number;
  location_source:       LocationSource;
  lat?:                  number | null;
  lng?:                  number | null;
  accuracy?:             number | null;
  city?:                 string | null;
  state?:                string | null;
  country?:              string | null;
  location_captured_at?: string | null;
}

export interface ScanHistoryEntry {
  id:                   string;
  user_id:              string | null;
  qr_serial:            string;
  merchant_id:          string | null;
  merchant_name:        string | null;
  campaign_id:          string | null;
  campaign_title:       string | null;
  token_reward:         number;
  stamp_reward:         number;
  location_source:      LocationSource | null;
  lat:                  number | null;
  lng:                  number | null;
  accuracy:             number | null;
  city:                 string | null;
  state:                string | null;
  country:              string | null;
  location_captured_at: string | null;
  created_at:           string;
}

// ─── Write ────────────────────────────────────────────────────────────────────

/**
 * Insert a scan_history row after a successful QR claim.
 * Non-blocking on failure — the claim is already confirmed; history is
 * supplementary analytics data.
 */
export async function recordScanHistory(params: RecordScanParams): Promise<void> {
  const { error } = await supabase.from('scan_history').insert({
    user_id:               params.user_id,
    qr_serial:             params.qr_serial,
    merchant_id:           params.merchant_id    ?? null,
    merchant_name:         params.merchant_name  ?? null,
    campaign_id:           params.campaign_id    ?? null,
    campaign_title:        params.campaign_title ?? null,
    token_reward:          params.token_reward,
    stamp_reward:          params.stamp_reward,
    location_source:       params.location_source,
    lat:                   params.lat            ?? null,
    lng:                   params.lng            ?? null,
    accuracy:              params.accuracy       ?? null,
    city:                  params.city           ?? null,
    state:                 params.state          ?? null,
    country:               params.country        ?? null,
    location_captured_at:  params.location_captured_at ?? null,
  });

  if (error) throw error;
}

// ─── Read ─────────────────────────────────────────────────────────────────────

/** Fetch a consumer's own scan history, newest first. */
export async function getUserScanHistory(
  userId: string,
  limit = 20
): Promise<ScanHistoryEntry[]> {
  const { data, error } = await supabase
    .from('scan_history')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data ?? []) as ScanHistoryEntry[];
}
