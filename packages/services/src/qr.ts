import { supabase } from './supabase';

export interface QRPreviewResult {
  result: 'success' | 'wrong_pin' | 'locked' | 'already_used' | 'not_found' | 'inactive';
  locked_until:        string | null;
  attempts_remaining:  number | null;
  token_reward:        number | null;   // base reward from mapping
  actual_token_reward: number | null;   // base × tier multiplier — what will be credited
  stamp_reward:        number | null;
  merchant_id:         string | null;
  merchant_name:       string | null;
  campaign_id:         string | null;
  campaign_title:      string | null;
  ticket_reward:       number | null;   // entries/tickets this code grants (from the assignment)
  points_reward:       number | null;   // points this code grants (from the assignment)
}

export interface QRClaimResult {
  result:             'success' | 'wrong_pin' | 'locked' | 'already_used' | 'not_found' | 'unauthorized' | 'wallet_error';
  tokens_earned:      number | null;  // numeric from DB — supports decimals (e.g. 1.5)
  stamps_earned:      number | null;
  locked_until:       string | null;
  attempts_remaining: number | null;
}

// ─── Result code normalisers ─────────────────────────────────────────────────
// The Postgres RPCs return snake_case verb codes ('valid', 'invalid_pin' …).
// The TypeScript interfaces use the canonical codes consumed by ScanFlow.
// These maps keep the DB free to use its own vocabulary.

const PREVIEW_CODE_MAP: Record<string, QRPreviewResult['result']> = {
  valid:            'success',
  invalid_pin:      'wrong_pin',
  pin_locked:       'locked',
  already_redeemed: 'already_used',
  not_found:        'not_found',
  inactive:         'inactive',
};

const CLAIM_CODE_MAP: Record<string, QRClaimResult['result']> = {
  claimed:          'success',
  invalid_pin:      'wrong_pin',
  pin_locked:       'locked',
  already_redeemed: 'already_used',
  not_found:        'not_found',
  unauthorized:     'unauthorized',
  wallet_error:     'wallet_error',
};

export interface QRLookupResult {
  exists:   boolean;
  status:   'active' | 'used' | 'inactive' | 'not_found';
}

/**
 * Lightweight serial existence check — no PIN required, no attempt counter touched.
 * Queries qr_master directly (consumer SELECT policy allows authenticated reads).
 */
export async function checkQRExists(qrCode: string): Promise<QRLookupResult> {
  const serial = qrCode.toUpperCase().trim();
  const { data, error } = await supabase
    .from('qr_master')
    .select('serial, status')
    .eq('serial', serial)
    .maybeSingle();

  if (error) throw error;
  if (!data) return { exists: false, status: 'not_found' };

  const s = (data as { serial: string; status: string }).status;
  const status: QRLookupResult['status'] =
    s === 'active'   ? 'active'   :
    s === 'used'     ? 'used'     :
    s === 'inactive' ? 'inactive' : 'not_found';

  return { exists: true, status };
}

/**
 * Non-destructive PIN validation.
 * Pass userId when the user is authenticated so the DB can apply the tier
 * multiplier and return actual_token_reward (the exact amount that will be
 * credited on claim). Without userId, actual_token_reward equals token_reward.
 */
export async function previewQR(
  qrCode: string,
  pin: string,
  userId?: string
): Promise<QRPreviewResult> {
  const params: Record<string, string> = {
    p_qr_code: qrCode.toUpperCase().trim(),
    p_pin:     pin.trim(),
  };
  if (userId) params['p_user_id'] = userId;

  const { data, error } = await supabase.rpc('preview_qr_with_pin', params);
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as QRPreviewResult & { result: string };
  return { ...row, result: (PREVIEW_CODE_MAP[row.result] ?? row.result) as QRPreviewResult['result'] };
}

/** Atomic claim — requires authenticated session. */
export async function claimQR(
  userId: string,
  qrCode: string,
  pin: string
): Promise<QRClaimResult> {
  const { data, error } = await supabase.rpc('claim_qr', {
    p_user_id: userId,
    p_qr_code: qrCode.toUpperCase().trim(),
    p_pin:     pin.trim(),
  });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as QRClaimResult & { result: string };
  return { ...row, result: (CLAIM_CODE_MAP[row.result] ?? row.result) as QRClaimResult['result'] };
}
