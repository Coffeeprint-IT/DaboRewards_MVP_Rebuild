/**
 * Admin-only service functions.
 * All functions require the caller to be authenticated as an admin user.
 * The underlying RPCs and RLS policies enforce this server-side.
 */
import { supabase } from './supabase';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface QRBatch {
  id:                      string;
  size:                    number;
  start_sequence:          number;
  end_sequence:            number;
  generation_status:       'pending' | 'generating' | 'complete' | 'failed';
  generation_started_at:   string | null;
  generation_completed_at: string | null;
  excel_url:               string | null;
  csv_url:                 string | null;
  error_message:           string | null;
  metadata:                Record<string, unknown>;
  created_at:              string;
  generated_by:            string;
}

export interface QRCodeRow {
  code:         string;
  batch_id:     string;
  is_used:      boolean;
  used_at:      string | null;
  used_by:      string | null;
  created_at:   string;
  pin:          string | null;    // from qr_security join
  merchant?:    string | null;
  campaign?:    string | null;
  used_user?:   { full_name: string; phone: string } | null;
}

export interface MerchantMappingRow {
  qr_code:      string;
  merchant_id:  string | null;
  campaign_id:  string | null;
  token_reward: number;
  stamp_reward: number;
  is_active:    boolean;
  merchants?:   { name: string } | null;
  campaigns?:   { title: string } | null;
}

export interface ImportMappingResult {
  imported: number;
  updated:  number;
  skipped:  number;
  errors:   string[];
}

export interface AdminDashboardStats {
  totalUsers:    number;
  totalScans:    number;
  activeQRCodes: number;
  totalBatches:  number;
  activeCampaigns: number;
}

// ─── Registry types (populated by DB, admin-managed) ─────────────────────────

/** A campaign mechanic registered in campaign_types. Admin can add new ones. */
export interface CampaignType {
  slug:            string;
  label:           string;
  entry_currency:  string;
  mechanic_config: Record<string, unknown> | null;
  is_active:       boolean;
}

/** An action event registered in mission_action_types. Admin can add new ones. */
export interface MissionActionType {
  slug:        string;
  label:       string;
  description: string | null;
  is_active:   boolean;
}

export interface AdminCampaign {
  id:                   string;
  title:                string;
  description:          string | null;
  banner_url:           string | null;
  merchant_id:          string | null;
  prize_id:             string | null;
  status:               string;
  campaign_type:        string;   // FK → campaign_types.slug
  start_date:           string | null;
  end_date:             string | null;
  draw_date:            string | null;
  winner_user_id:       string | null;
  max_tickets_per_user: number | null;
  created_at:           string;
  /** Provider (campaigns.merchant_id → merchants). null = DaboRewards. */
  merchant?:            { name: string; logo_url: string | null } | null;
}

export interface AdminMissionCondition {
  id:           string;
  mission_id:   string;
  action_type:  string;
  action_count: number;
  sort_order:   number;
}

export interface AdminMission {
  id:             string;
  title:          string;
  description:    string | null;
  action_type:    string;
  period_type:    string;  // DB column 'type', aliased in query
  action_count:   number;
  reward_type:    string;
  reward_amount:  number;
  is_active:      boolean;
  is_repeatable:  boolean;
  campaign_id:    string | null;
  reset_strategy: string | null;
  valid_from:     string | null;
  valid_until:    string | null;
  image_url:      string | null;
  created_at:     string;
  conditions:     AdminMissionCondition[];
}

export interface AdminUser {
  id:           string;
  full_name:    string;
  first_name:    string | null;
  last_name:     string | null;
  date_of_birth: string | null;
  address_line1: string | null;
  address_line2: string | null;
  postcode:      string | null;
  city:          string | null;
  state:         string | null;
  country:       string | null;
  phone:        string;
  email:        string | null;
  role:         string;
  tier:         string;
  total_stamps: number;        // lifetime stamps (all-time)
  qualifying_stamps: number;   // rolling 90-day QR-scan stamps that drive the tier
  referral_code: string;
  is_suspended: boolean;
  created_at:   string;
  /** Acquisition source: the referrer this user signed up under (null = direct). */
  referred_by:  string | null;
  referrer?:    { full_name: string | null; first_name: string | null; phone: string | null } | null;
  wallet?:      { points: number; tokens: number; tickets: number; stamps: number };
}

export interface SpinSegmentRow {
  id:            string;
  label:         string;
  reward_type:   string;
  reward_amount: number;
  weight:        number;
  color:         string | null;
  is_active:     boolean;
  sort_order:    number;
}

export interface Prize {
  id:              string;
  name:            string;
  description:     string | null;
  category:        string;
  value:           number;
  stock_total:     number;
  stock_remaining: number;
  is_active:       boolean;
  image_url:       string | null;
}

// ─── Reward Catalog Admin ─────────────────────────────────────────────────────

export interface AdminRewardCatalogItem {
  id:                string;
  name:              string;
  description:       string | null;
  image_url:         string | null;
  category:          string | null;
  points_required:   number;
  stock_total:       number;
  stock_remaining:   number;
  is_active:         boolean;
  expiry_type:       'none' | 'days_after_redemption' | 'fixed_date' | 'fixed_datetime' | null;
  expiry_days:       number | null;
  expiry_fixed_date: string | null;
  merchant_id:       string | null;          // provider (null = DaboRewards Exclusive)
  provider_name?:    string | null;          // joined from merchants for display
  max_per_user:      number | null;          // null = unlimited, 1 = once
  requires_partner_visit: boolean;           // only redeemable after scanning the provider's QR
  created_at:        string;
}

export interface RewardCatalogUpsertParams {
  name:              string;
  description?:      string;
  image_url?:        string;
  category?:         string;
  points_required:   number;
  stock_total:       number;
  stock_remaining:   number;
  is_active:         boolean;
  expiry_type?:      'none' | 'days_after_redemption' | 'fixed_date' | 'fixed_datetime';
  expiry_days?:      number | null;
  expiry_fixed_date?: string | null;
  merchant_id?:      string | null;          // provider; null/'' = DaboRewards Exclusive
  max_per_user?:     number | null;          // null = unlimited
  requires_partner_visit?: boolean;
}

// ─── QR Batches ───────────────────────────────────────────────────────────────

export async function generateQRBatch(adminId: string, size: number): Promise<string> {
  const { data, error } = await supabase.rpc('generate_qr_batch', {
    p_size:     size,
    p_admin_id: adminId,
  });
  if (error) throw error;
  return data as string;
}

export async function listQRBatches(limit = 50): Promise<QRBatch[]> {
  const { data, error } = await supabase
    .from('qr_batches')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data ?? []) as QRBatch[];
}

export async function getQRBatch(batchId: string): Promise<QRBatch | null> {
  const { data, error } = await supabase
    .from('qr_batches')
    .select('*')
    .eq('id', batchId)
    .single();

  if (error) return null;
  return data as QRBatch;
}

/** Search QR codes with optional filters.
 *  Includes PIN from qr_security and used-by user info. */
export async function searchQRCodes(
  opts: { batchId?: string; code?: string; merchantId?: string; limit?: number }
): Promise<QRCodeRow[]> {
  let query = supabase
    .from('qr_master')
    .select(`
      code, batch_id, is_used, used_at, used_by, created_at,
      qr_security(pin),
      qr_merchant_mapping(merchant_id, merchants(name), campaigns(title))
    `)
    .order('code')
    .limit(opts.limit ?? 100);

  if (opts.batchId)    query = query.eq('batch_id', opts.batchId);
  if (opts.code)       query = query.ilike('code', `%${opts.code}%`);

  const { data, error } = await query;
  if (error) throw error;

  // Flatten nested objects into the shape consumers expect
  return ((data ?? []) as unknown as Array<{
    code: string; batch_id: string; is_used: boolean; used_at: string | null;
    used_by: string | null; created_at: string;
    qr_security: { pin: string } | null;
    qr_merchant_mapping: { merchants: { name: string } | null; campaigns: { title: string } | null } | null;
  }>).map((row) => ({
    code:       row.code,
    batch_id:   row.batch_id,
    is_used:    row.is_used,
    used_at:    row.used_at,
    used_by:    row.used_by,
    created_at: row.created_at,
    pin:        row.qr_security?.pin ?? null,
    merchant:   row.qr_merchant_mapping?.merchants?.name ?? null,
    campaign:   row.qr_merchant_mapping?.campaigns?.title ?? null,
  }));
}

// ─── Merchant Mapping ─────────────────────────────────────────────────────────

export async function importMerchantMapping(
  adminId: string,
  rows: Array<{
    qr_code:      string;
    merchant_id?: string;
    campaign_id?: string;
    token_reward?: number;
  }>
): Promise<ImportMappingResult> {
  const { data, error } = await supabase.rpc('import_merchant_mapping', {
    p_rows:     rows,
    p_admin_id: adminId,
  });
  if (error) throw error;
  return data as ImportMappingResult;
}

export async function listMerchantMappings(limit = 200): Promise<MerchantMappingRow[]> {
  const { data, error } = await supabase
    .from('qr_merchant_mapping')
    .select(`
      qr_code, merchant_id, campaign_id, token_reward, stamp_reward, is_active,
      merchants(name),
      campaigns(title)
    `)
    .order('qr_code')
    .limit(limit);

  if (error) throw error;
  return (data ?? []) as unknown as MerchantMappingRow[];
}

// ─── QR Range Assignment ────────────────────────────────────────────────────────

export interface AssignRangeParams {
  merchantId:    string;
  campaignId?:   string | null;
  seqStart:      number;
  seqEnd:        number;
  tokenReward?:  number;   // default 1
  pointsReward?: number;   // default 0 (stored for future use)
  ticketReward?: number;   // default 0 (stored for future use)
  notes?:        string | null;
  status?:       'active' | 'suspended' | 'completed';
}

/** Result of assign_qr_range(). On conflict, ok=false with details and nothing is written. */
export interface AssignRangeResult {
  ok:                boolean;
  reason?:           string;
  assignment_id?:    string;
  assigned?:         number;
  code_start?:       string;
  code_end?:         string;
  // conflict details
  used_count?:       number;
  used_samples?:     string[];
  already_assigned?: number;
  assigned_samples?: string[];
  requested?:        number;
  found?:            number;
  missing?:          number;
}

export interface QrAssignmentRow {
  id:            string;
  merchant_id:   string;
  campaign_id:   string | null;
  seq_start:     number;
  seq_end:       number;
  code_start:    string;
  code_end:      string;
  quantity:      number;
  stamp_reward:  number;
  token_reward:  number;
  points_reward: number;
  ticket_reward: number;
  status:        'active' | 'suspended' | 'completed';
  notes:         string | null;
  assigned_by:   string | null;
  assigned_at:   string;
  merchants?:    { name: string } | null;
  campaigns?:    { title: string } | null;
}

export interface BatchInventoryRow {
  batch_id:   string;
  created_at: string;
  generated:  number;
  assigned:   number;
  redeemed:   number;
  available:  number;
}

/** Assign a contiguous range of QR codes to a merchant in one action. */
export async function assignQrRange(adminId: string, params: AssignRangeParams): Promise<AssignRangeResult> {
  const { data, error } = await supabase.rpc('assign_qr_range', {
    p_merchant_id:   params.merchantId,
    p_seq_start:     params.seqStart,
    p_seq_end:       params.seqEnd,
    p_token_reward:  params.tokenReward  ?? 1,
    p_campaign_id:   params.campaignId   ?? null,
    p_points_reward: params.pointsReward ?? 0,
    p_ticket_reward: params.ticketReward ?? 0,
    p_notes:         params.notes        ?? null,
    p_status:        params.status       ?? 'active',
    p_admin_id:      adminId,
  });
  if (error) throw error;
  return data as AssignRangeResult;
}

/** Assignment history (most recent first), with merchant + campaign names. */
export async function listQrAssignments(limit = 100): Promise<QrAssignmentRow[]> {
  const { data, error } = await supabase
    .from('qr_assignments')
    .select(`
      id, merchant_id, campaign_id, seq_start, seq_end, code_start, code_end,
      quantity, stamp_reward, token_reward, points_reward, ticket_reward,
      status, notes, assigned_by, assigned_at,
      merchants(name), campaigns(title)
    `)
    .order('assigned_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data ?? []) as unknown as QrAssignmentRow[];
}

/** Change an assignment's status (suspended also deactivates its codes). */
export async function setAssignmentStatus(
  assignmentId: string,
  status: 'active' | 'suspended' | 'completed'
): Promise<void> {
  const { data, error } = await supabase.rpc('set_assignment_status', {
    p_assignment_id: assignmentId,
    p_status:        status,
  });
  if (error) throw error;
  const res = data as { ok: boolean; reason?: string };
  if (!res?.ok) throw new Error(res?.reason ?? 'Failed to update status');
}

/** Per-batch inventory counts: generated / assigned / redeemed / available. */
export async function getBatchInventory(): Promise<BatchInventoryRow[]> {
  const { data, error } = await supabase.rpc('get_qr_inventory');
  if (error) throw error;
  return ((data ?? []) as Array<{
    batch_id: string; created_at: string;
    generated: number; assigned: number; redeemed: number; available: number;
  }>).map((r) => ({
    batch_id:   r.batch_id,
    created_at: r.created_at,
    generated:  Number(r.generated),
    assigned:   Number(r.assigned),
    redeemed:   Number(r.redeemed),
    available:  Number(r.available),
  }));
}

// ─── QR CSV preview + assignment edit ───────────────────────────────────────────

export interface CsvPreviewRow { url: string; pin: string; serial: string; }

/** Preview the first N rows of a batch's CSV (URL, PIN, Serial) without downloading. */
export async function previewBatchCsv(batchId: string, limit = 10): Promise<CsvPreviewRow[]> {
  const [rowsRes, cfgRes] = await Promise.all([
    supabase.rpc('get_qr_batch_export_page', { p_batch_id: batchId, p_limit: limit, p_offset: 0 }),
    supabase.from('system_config').select('value').eq('key', 'qr_base_url').single(),
  ]);
  if (rowsRes.error) throw rowsRes.error;
  const base = String(cfgRes.data?.value ?? 'https://app.daborewards.com').replace(/\/+$/, '');
  return ((rowsRes.data ?? []) as Array<{ code: string; pin: string }>).map((r) => ({
    url:    `${base}/q/${r.code}`,
    pin:    r.pin,
    serial: r.code,
  }));
}

export interface UpdateAssignmentParams {
  token_reward?:  number;
  points_reward?: number;
  ticket_reward?: number;
  notes?:         string | null;
  status?:        'active' | 'suspended' | 'completed';
  campaign_id?:   string | null;   // pass null to unlink the campaign
}

/** Edit an assignment's rewards/notes/status/campaign; propagate token_reward,
 *  active/inactive status and campaign_id to its child mappings. */
export async function updateAssignment(id: string, params: UpdateAssignmentParams): Promise<void> {
  const upd: Record<string, unknown> = {};
  if (params.token_reward  !== undefined) upd.token_reward  = params.token_reward;
  if (params.points_reward !== undefined) upd.points_reward = params.points_reward;
  if (params.ticket_reward !== undefined) upd.ticket_reward = params.ticket_reward;
  if (params.notes         !== undefined) upd.notes         = params.notes;
  if (params.status        !== undefined) upd.status        = params.status;
  if (params.campaign_id   !== undefined) upd.campaign_id   = params.campaign_id;
  if (Object.keys(upd).length) {
    const { error } = await supabase.from('qr_assignments').update(upd).eq('id', id);
    if (error) throw error;
  }
  const mUpd: Record<string, unknown> = {};
  if (params.token_reward !== undefined) mUpd.token_reward = params.token_reward;
  if (params.status       !== undefined) mUpd.status       = params.status === 'suspended' ? 'inactive' : 'active';
  if (params.campaign_id  !== undefined) mUpd.campaign_id  = params.campaign_id;
  if (Object.keys(mUpd).length) {
    const { error } = await supabase.from('qr_merchant_mapping').update(mUpd).eq('assignment_id', id);
    if (error) throw error;
  }
}

// ─── Campaigns ────────────────────────────────────────────────────────────────

export interface AdminCampaignUpsertParams {
  title:                string;
  description?:         string;
  merchant_id?:         string;
  prize_id?:            string;
  banner_url?:          string;
  campaign_type?:       string;   // FK → campaign_types.slug; defaults to 'raffle' in DB
  start_date:           string;   // ISO string
  end_date:             string;   // ISO string
  draw_date?:           string;   // ISO string (defaults to end_date + 1 day)
  status:               'draft' | 'active' | 'scheduled' | 'completed' | 'cancelled';
  max_tickets_per_user: number;
}

export async function createAdminCampaign(params: AdminCampaignUpsertParams): Promise<AdminCampaign> {
  const drawDate = params.draw_date ?? (() => {
    const d = new Date(params.end_date);
    d.setDate(d.getDate() + 1);
    return d.toISOString();
  })();

  const { data, error } = await supabase
    .from('campaigns')
    .insert({
      title:                params.title,
      description:          params.description         ?? null,
      merchant_id:          params.merchant_id         ?? null,
      prize_id:             params.prize_id            ?? null,
      banner_url:           params.banner_url          ?? null,
      campaign_type:        params.campaign_type       ?? 'raffle',
      start_date:           params.start_date,
      end_date:             params.end_date,
      draw_date:            drawDate,
      status:               params.status,
      max_tickets_per_user: params.max_tickets_per_user,
    })
    .select('id, title, description, status, start_date, end_date, winner_user_id, max_tickets_per_user, created_at')
    .single();

  if (error) throw error;
  return data as AdminCampaign;
}

export async function updateAdminCampaign(id: string, params: Partial<AdminCampaignUpsertParams>): Promise<void> {
  const update: Record<string, unknown> = {};
  if (params.title                !== undefined) update.title                = params.title;
  if (params.description          !== undefined) update.description          = params.description ?? null;
  if (params.merchant_id          !== undefined) update.merchant_id          = params.merchant_id ?? null;
  if (params.prize_id             !== undefined) update.prize_id             = params.prize_id ?? null;
  if (params.banner_url           !== undefined) update.banner_url           = params.banner_url ?? null;
  if (params.start_date           !== undefined) update.start_date           = params.start_date;
  if (params.end_date             !== undefined) update.end_date             = params.end_date;
  if (params.draw_date            !== undefined) update.draw_date            = params.draw_date;
  if (params.status               !== undefined) update.status               = params.status;
  if (params.max_tickets_per_user !== undefined) update.max_tickets_per_user = params.max_tickets_per_user;
  if (params.campaign_type        !== undefined) update.campaign_type        = params.campaign_type;

  if (Object.keys(update).length === 0) return;
  const { error } = await supabase.from('campaigns').update(update).eq('id', id);
  if (error) throw error;
}

export async function listAdminCampaigns(): Promise<AdminCampaign[]> {
  const { data, error } = await supabase
    .from('campaigns')
    .select('id, title, description, banner_url, merchant_id, prize_id, status, campaign_type, start_date, end_date, draw_date, winner_user_id, max_tickets_per_user, created_at, merchant:merchant_id(name, logo_url)')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as AdminCampaign[];
}

/** List all registered campaign mechanics. Used by admin type selector. */
export async function listCampaignTypes(): Promise<CampaignType[]> {
  const { data, error } = await supabase
    .from('campaign_types')
    .select('slug, label, entry_currency, mechanic_config, is_active')
    .order('slug');
  if (error) throw error;
  return (data ?? []) as CampaignType[];
}

/** List all registered mission action types. Used by admin action dropdown. */
export async function listMissionActionTypes(): Promise<MissionActionType[]> {
  const { data, error } = await supabase
    .from('mission_action_types')
    .select('slug, label, description, is_active')
    .eq('is_active', true)
    .order('label');
  if (error) throw error;
  return (data ?? []) as MissionActionType[];
}

export async function drawCampaignWinner(
  campaignId: string
): Promise<{ result: string; winner_user_id: string | null }> {
  const { data, error } = await supabase.rpc('draw_campaign_winner', {
    p_campaign_id: campaignId,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row as { result: string; winner_user_id: string | null };
}

// ─── Missions ─────────────────────────────────────────────────────────────────

export async function listAdminMissions(): Promise<AdminMission[]> {
  const { data, error } = await supabase
    .from('missions')
    .select(`
      id, title, description, action_type, period_type:type,
      action_count, reward_type, reward_amount, is_active,
      is_repeatable, campaign_id, reset_strategy,
      valid_from, valid_until, image_url, created_at,
      conditions:mission_conditions(id, action_type, action_count, sort_order)
    `)
    .order('created_at', { ascending: false });

  if (error) throw error;
  const rows = (data ?? []) as (AdminMission & { conditions?: AdminMissionCondition[] | null })[];
  return rows.map((r) => ({ ...r, conditions: r.conditions ?? [] }));
}

export interface MissionConditionParam {
  action_type:  string;
  action_count: number;
  sort_order?:  number;
}

export interface MissionUpsertParams {
  title:          string;
  description?:   string;
  type:           string;   // 'daily'|'weekly'|'one_time'|'campaign_repeatable'|'referral'|'campaign'|'partner'
  action_type:    string;   // used for legacy single-condition missions
  action_count:   number;   // used for legacy single-condition missions
  reward_type:    string;   // 'points' | 'tokens' | 'tickets'
  reward_amount:  number;
  is_repeatable?: boolean;
  campaign_id?:   string;
  reset_strategy?: string;  // 'daily'|'weekly'|'campaign'|'manual'
  valid_from?:    string;
  valid_until?:   string;
  image_url?:     string;
  conditions?:    MissionConditionParam[];  // if set, replaces all mission_conditions
}

async function _upsertConditions(missionId: string, conditions: MissionConditionParam[]): Promise<void> {
  // Delete existing conditions and recreate
  await supabase.from('mission_conditions').delete().eq('mission_id', missionId);
  if (conditions.length === 0) return;
  const rows = conditions.map((c, i) => ({
    mission_id:   missionId,
    action_type:  c.action_type,
    action_count: c.action_count,
    sort_order:   c.sort_order ?? i,
  }));
  const { error } = await supabase.from('mission_conditions').insert(rows);
  if (error) throw error;
}

export async function createAdminMission(params: MissionUpsertParams): Promise<AdminMission> {
  const { data, error } = await supabase
    .from('missions')
    .insert({
      title:          params.title,
      description:    params.description   ?? null,
      type:           params.type,
      action_type:    params.action_type,
      action_count:   params.action_count,
      reward_type:    params.reward_type,
      reward_amount:  params.reward_amount,
      is_repeatable:  params.is_repeatable ?? false,
      campaign_id:    params.campaign_id   ?? null,
      reset_strategy: params.reset_strategy ?? null,
      valid_from:     params.valid_from    ?? null,
      valid_until:    params.valid_until   ?? null,
      image_url:      params.image_url     ?? null,
      is_active:      true,
    })
    .select('id')
    .single();

  if (error) throw error;
  const missionId = (data as { id: string }).id;

  if (params.conditions && params.conditions.length > 0) {
    await _upsertConditions(missionId, params.conditions);
  }

  // Re-fetch full row
  const missions = await listAdminMissions();
  return missions.find((m) => m.id === missionId) ?? ({ id: missionId } as AdminMission);
}

export async function updateAdminMission(id: string, params: Partial<MissionUpsertParams>): Promise<void> {
  const update: Record<string, unknown> = {};
  if (params.title          !== undefined) update.title          = params.title;
  if (params.description    !== undefined) update.description    = params.description;
  if (params.type           !== undefined) update.type           = params.type;
  if (params.action_type    !== undefined) update.action_type    = params.action_type;
  if (params.action_count   !== undefined) update.action_count   = params.action_count;
  if (params.reward_type    !== undefined) update.reward_type    = params.reward_type;
  if (params.reward_amount  !== undefined) update.reward_amount  = params.reward_amount;
  if (params.is_repeatable  !== undefined) update.is_repeatable  = params.is_repeatable;
  if (params.campaign_id    !== undefined) update.campaign_id    = params.campaign_id ?? null;
  if (params.reset_strategy !== undefined) update.reset_strategy = params.reset_strategy ?? null;
  if (params.valid_from     !== undefined) update.valid_from     = params.valid_from ?? null;
  if (params.valid_until    !== undefined) update.valid_until    = params.valid_until ?? null;
  if (params.image_url      !== undefined) update.image_url      = params.image_url  ?? null;

  if (Object.keys(update).length > 0) {
    const { error } = await supabase.from('missions').update(update).eq('id', id);
    if (error) throw error;
  }

  if (params.conditions !== undefined) {
    await _upsertConditions(id, params.conditions);
  }
}

export async function toggleAdminMission(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase.from('missions').update({ is_active: isActive }).eq('id', id);
  if (error) throw error;
}

/**
 * Permanently delete a mission.
 * Postgres ON DELETE CASCADE automatically wipes:
 *   - mission_conditions
 *   - mission_progress        (all users — same effect as "reset all user progress")
 *   - mission_condition_progress (all users)
 * Analytics rows (event_type='mission_complete') are kept as an audit trail.
 * Wallet credits already earned are NOT reversed.
 */
export async function deleteAdminMission(id: string): Promise<void> {
  const { error } = await supabase.from('missions').delete().eq('id', id);
  if (error) throw error;
}

export async function resetAdminMissionProgress(missionId: string): Promise<number> {
  const { data, error } = await supabase
    .from('mission_progress')
    .delete()
    .eq('mission_id', missionId)
    .select('id');

  if (error) throw error;
  return (data ?? []).length;
}

// ─── Admin Merchant CRUD ──────────────────────────────────────────────────────

export interface MerchantUpsertParams {
  name:         string;
  category:     string;
  description?: string;
  logo_url?:    string;
  address?:     string;
  phone?:       string;
  website?:     string;
}

export async function listAllAdminMerchants() {
  const { data, error } = await supabase
    .from('merchants')
    .select('id, name, description, category, logo_url, address, phone, website, is_active, created_at')
    .order('name');

  if (error) throw error;
  return (data ?? []) as Array<{
    id: string; name: string; description: string | null; category: string;
    logo_url: string | null; address: string | null; phone: string | null;
    website: string | null; is_active: boolean; created_at: string;
  }>;
}

export async function createAdminMerchant(params: MerchantUpsertParams) {
  const { data, error } = await supabase
    .from('merchants')
    .insert({
      name:        params.name,
      category:    params.category,
      description: params.description ?? null,
      logo_url:    params.logo_url ?? null,
      address:     params.address ?? null,
      phone:       params.phone ?? null,
      website:     params.website ?? null,
      is_active:   true,
    })
    .select('id, name, description, category, logo_url, address, phone, website, is_active, created_at')
    .single();

  if (error) throw error;
  return data;
}

export async function updateAdminMerchant(id: string, params: Partial<MerchantUpsertParams>) {
  const update: Record<string, unknown> = {};
  if (params.name        !== undefined) update.name        = params.name;
  if (params.category    !== undefined) update.category    = params.category;
  if (params.description !== undefined) update.description = params.description;
  if (params.logo_url    !== undefined) update.logo_url    = params.logo_url;
  if (params.address     !== undefined) update.address     = params.address;
  if (params.phone       !== undefined) update.phone       = params.phone;
  if (params.website     !== undefined) update.website     = params.website;

  const { error } = await supabase.from('merchants').update(update).eq('id', id);
  if (error) throw error;
}

export async function toggleAdminMerchantStatus(id: string, isActive: boolean) {
  const { error } = await supabase.from('merchants').update({ is_active: isActive }).eq('id', id);
  if (error) throw error;
}

export async function deleteAdminMerchant(id: string): Promise<void> {
  const { error } = await supabase.from('merchants').delete().eq('id', id);
  if (error) throw error;
}

/** Returns outlet count keyed by merchant_id. */
export async function getOutletCountsByMerchant(): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from('scan_locations')
    .select('merchant_id');
  if (error) throw error;
  const counts: Record<string, number> = {};
  (data ?? []).forEach((row: { merchant_id: string }) => {
    counts[row.merchant_id] = (counts[row.merchant_id] ?? 0) + 1;
  });
  return counts;
}

// ─── Users ────────────────────────────────────────────────────────────────────

export async function listAdminUsers(limit = 100): Promise<AdminUser[]> {
  const { data, error } = await supabase
    .from('users')
    .select(`
      id, full_name, first_name, last_name, date_of_birth,
      address_line1, address_line2, postcode, city, state, country,
      phone, email, role, tier, total_stamps, qualifying_stamps, referral_code,
      is_suspended, created_at, referred_by,
      referrer:referred_by(full_name, first_name, phone),
      wallet(points, tokens, tickets, stamps)
    `)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data ?? []) as unknown as AdminUser[];
}

/**
 * QA/support helper: simulate `count` QR scans for a user so their rolling
 * 90-day tier + multiplier update without scanning by hand. Seeds the real
 * scan ledger (claim_history) + mirrors lifetime stamps. Admin-only.
 */
export async function simulateScans(
  userId: string,
  count: number,
): Promise<{ qualifying_stamps: number; tier: string }> {
  const { data, error } = await supabase.rpc('admin_simulate_scans', { p_user_id: userId, p_count: count });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { qualifying_stamps: Number(row?.qualifying_stamps ?? 0), tier: String(row?.tier ?? 'rookie') };
}

/** Toggle suspended state for a user. */
export async function suspendAdminUser(userId: string, suspend: boolean): Promise<void> {
  const { error } = await supabase
    .from('users')
    .update({ is_suspended: suspend })
    .eq('id', userId);
  if (error) throw error;
}

/** Update basic user profile fields (admin). Keeps full_name in sync with
 *  first_name + last_name for backwards compatibility with legacy code. */
export async function updateAdminUserProfile(
  userId: string,
  params: {
    first_name?:    string;
    last_name?:     string;
    date_of_birth?: string | null;
    address_line1?: string | null;
    address_line2?: string | null;
    postcode?:      string | null;
    city?:          string | null;
    state?:         string | null;
    country?:       string | null;
    email?:         string | null;
  }
): Promise<void> {
  const update: Record<string, unknown> = {};
  if (params.first_name    !== undefined) update.first_name    = params.first_name;
  if (params.last_name     !== undefined) update.last_name     = params.last_name;
  if (params.date_of_birth !== undefined) update.date_of_birth = params.date_of_birth;
  if (params.address_line1 !== undefined) update.address_line1 = params.address_line1;
  if (params.address_line2 !== undefined) update.address_line2 = params.address_line2;
  if (params.postcode      !== undefined) update.postcode      = params.postcode;
  if (params.city          !== undefined) update.city          = params.city;
  if (params.state         !== undefined) update.state         = params.state;
  if (params.country       !== undefined) update.country       = params.country;
  if (params.email         !== undefined) update.email         = params.email;
  // Sync full_name when either name part is being edited.
  if (params.first_name !== undefined || params.last_name !== undefined) {
    update.full_name = `${params.first_name ?? ''} ${params.last_name ?? ''}`.trim();
  }
  if (Object.keys(update).length === 0) return;
  const { error } = await supabase.from('users').update(update).eq('id', userId);
  if (error) throw error;
}

// ─── Spin Segments ────────────────────────────────────────────────────────────

export async function listSpinSegments(): Promise<SpinSegmentRow[]> {
  const { data, error } = await supabase
    .from('spin_segments')
    .select('id, label, reward_type, reward_amount, weight, color, is_active, sort_order')
    .order('sort_order')
    .order('id');

  if (error) throw error;
  return (data ?? []) as SpinSegmentRow[];
}

// ─── Prizes ───────────────────────────────────────────────────────────────────

export async function listPrizes(): Promise<Prize[]> {
  const { data, error } = await supabase
    .from('prizes')
    .select('id, name, description, category, value, stock_total, stock_remaining, is_active, image_url')
    .order('name');

  if (error) throw error;
  return (data ?? []) as Prize[];
}

// ─── Analytics / Dashboard ────────────────────────────────────────────────────

export async function getAdminDashboardStats(): Promise<AdminDashboardStats> {
  const [usersRes, scansRes, qrRes, batchRes, campaignRes] = await Promise.all([
    supabase.from('users').select('id', { count: 'exact', head: true }),
    supabase.from('analytics').select('id', { count: 'exact', head: true }).eq('event_type', 'qr_claim'),
    supabase.from('qr_master').select('id', { count: 'exact', head: true }).eq('is_used', false),
    supabase.from('qr_batches').select('id', { count: 'exact', head: true }),
    supabase.from('campaigns').select('id', { count: 'exact', head: true }).eq('status', 'active'),
  ]);

  return {
    totalUsers:     usersRes.count ?? 0,
    totalScans:     scansRes.count ?? 0,
    activeQRCodes:  qrRes.count    ?? 0,
    totalBatches:   batchRes.count ?? 0,
    activeCampaigns: campaignRes.count ?? 0,
  };
}

/** Recent weekly scan counts (last 7 days). */
export async function getWeeklyScanData(): Promise<Array<{ name: string; scans: number }>> {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const now  = new Date();
  const results: Array<{ name: string; scans: number }> = [];

  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString();
    const dayEnd   = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).toISOString();

    const { count } = await supabase
      .from('analytics')
      .select('id', { count: 'exact', head: true })
      .eq('event_type', 'qr_claim')
      .gte('created_at', dayStart)
      .lt('created_at', dayEnd);

    results.push({ name: days[d.getDay()], scans: count ?? 0 });
  }
  return results;
}

// ─── Phase 6: Location analytics ──────────────────────────────────────────────

export interface MerchantLeaderboardRow {
  merchant_id:   string | null;
  merchant_name: string | null;
  scan_count:    number;
  last_scan_at:  string | null;
}

export interface CityScanRow {
  city:       string | null;
  state:      string | null;
  country:    string | null;
  scan_count: number;
}

export interface StateScanRow {
  state:      string | null;
  country:    string | null;
  scan_count: number;
}

export interface CampaignPerformanceRow {
  campaign_id:    string | null;
  campaign_title: string | null;
  scan_count:     number;
  total_tokens:   number;
  total_stamps:   number;
}

export interface LocationConsentRow {
  location_source: string;
  scan_count:      number;
  percentage:      number;
}

export interface DailyScanRow {
  scan_date:  string;   // ISO date string
  scan_count: number;
}

export interface HourlyScanRow {
  hour_bucket: string;  // ISO timestamp string
  scan_count:  number;
}

export interface RepeatScanStats {
  repeat_users: number;
  total_users:  number;
  repeat_rate:  number;
}

/** Top merchants by scan volume. */
export async function getMerchantLeaderboard(limit = 10): Promise<MerchantLeaderboardRow[]> {
  const { data, error } = await supabase.rpc('get_merchant_scan_leaderboard', { p_limit: limit });
  if (error) throw error;
  return ((data ?? []) as MerchantLeaderboardRow[]).map((r) => ({
    ...r,
    scan_count: Number(r.scan_count),
  }));
}

/** Scan counts grouped by city (top N). */
export async function getCityDistribution(limit = 10): Promise<CityScanRow[]> {
  const { data, error } = await supabase.rpc('get_city_distribution', { p_limit: limit });
  if (error) throw error;
  return ((data ?? []) as CityScanRow[]).map((r) => ({ ...r, scan_count: Number(r.scan_count) }));
}

/** Scan counts grouped by state (top N). */
export async function getStateDistribution(limit = 10): Promise<StateScanRow[]> {
  const { data, error } = await supabase.rpc('get_state_distribution', { p_limit: limit });
  if (error) throw error;
  return ((data ?? []) as StateScanRow[]).map((r) => ({ ...r, scan_count: Number(r.scan_count) }));
}

/** Scan counts and rewards per campaign. */
export async function getCampaignScanPerformance(): Promise<CampaignPerformanceRow[]> {
  const { data, error } = await supabase.rpc('get_campaign_scan_performance');
  if (error) throw error;
  return ((data ?? []) as CampaignPerformanceRow[]).map((r) => ({
    ...r,
    scan_count:   Number(r.scan_count),
    total_tokens: Number(r.total_tokens),
    total_stamps: Number(r.total_stamps),
  }));
}

/** Location source breakdown (GPS / approx / merchant_only / none). */
export async function getLocationConsentStats(): Promise<LocationConsentRow[]> {
  const { data, error } = await supabase.rpc('get_location_consent_stats');
  if (error) throw error;
  return ((data ?? []) as LocationConsentRow[]).map((r) => ({
    ...r,
    scan_count: Number(r.scan_count),
    percentage: Number(r.percentage),
  }));
}

/** Daily scan totals for the last N days. */
export async function getDailyScanData(days = 30): Promise<DailyScanRow[]> {
  const { data, error } = await supabase.rpc('get_daily_scan_data', { p_days: days });
  if (error) throw error;
  return ((data ?? []) as DailyScanRow[]).map((r) => ({ ...r, scan_count: Number(r.scan_count) }));
}

/** Hourly scan counts for the last N days. */
export async function getHourlyScanData(days = 7): Promise<HourlyScanRow[]> {
  const { data, error } = await supabase.rpc('get_hourly_scan_data', { p_days: days });
  if (error) throw error;
  return ((data ?? []) as HourlyScanRow[]).map((r) => ({ ...r, scan_count: Number(r.scan_count) }));
}

/** Repeat-user scan statistics. */
export async function getRepeatScanStats(): Promise<RepeatScanStats> {
  const { data, error } = await supabase.rpc('get_repeat_scan_count');
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return {
    repeat_users: Number(row?.repeat_users ?? 0),
    total_users:  Number(row?.total_users  ?? 0),
    repeat_rate:  Number(row?.repeat_rate  ?? 0),
  };
}

// ─── Campaign Admin Actions ────────────────────────────────────────────────────

/** Delete a campaign. Cannot delete completed campaigns. */
export async function deleteAdminCampaign(id: string): Promise<void> {
  const { error } = await supabase.from('campaigns').delete().eq('id', id);
  if (error) throw error;
}

/** Archive (cancel) a campaign without deleting it. */
export async function archiveAdminCampaign(id: string): Promise<void> {
  const { error } = await supabase
    .from('campaigns')
    .update({ status: 'cancelled' })
    .eq('id', id);
  if (error) throw error;
}

// ─── Prize Admin Actions ───────────────────────────────────────────────────────

export interface PrizeUpsertParams {
  name:             string;
  description?:     string;
  category:         string;
  value:            number;
  stock_total:      number;
  stock_remaining:  number;
  is_active:        boolean;
  image_url?:       string;
}

export async function createAdminPrize(params: PrizeUpsertParams): Promise<Prize> {
  const { data, error } = await supabase
    .from('prizes')
    .insert({
      name:            params.name,
      description:     params.description  ?? null,
      category:        params.category,
      value:           params.value,
      stock_total:     params.stock_total,
      stock_remaining: params.stock_remaining,
      is_active:       params.is_active,
      image_url:       params.image_url    ?? null,
    })
    .select('id, name, description, category, value, stock_total, stock_remaining, is_active, image_url')
    .single();
  if (error) throw error;
  return data as Prize;
}

export async function updateAdminPrize(id: string, params: Partial<PrizeUpsertParams>): Promise<void> {
  const update: Record<string, unknown> = {};
  if (params.name             !== undefined) update.name             = params.name;
  if (params.description      !== undefined) update.description      = params.description ?? null;
  if (params.category         !== undefined) update.category         = params.category;
  if (params.value            !== undefined) update.value            = params.value;
  if (params.stock_total      !== undefined) update.stock_total      = params.stock_total;
  if (params.stock_remaining  !== undefined) update.stock_remaining  = params.stock_remaining;
  if (params.is_active        !== undefined) update.is_active        = params.is_active;
  if (params.image_url        !== undefined) update.image_url        = params.image_url   ?? null;
  if (Object.keys(update).length === 0) return;
  const { error } = await supabase.from('prizes').update(update).eq('id', id);
  if (error) throw error;
}

export async function deleteAdminPrize(id: string): Promise<void> {
  const { error } = await supabase.from('prizes').delete().eq('id', id);
  if (error) throw error;
}

// ─── Reward Catalog Admin CRUD ────────────────────────────────────────────────

export async function listAdminRewardCatalog(): Promise<AdminRewardCatalogItem[]> {
  const { data, error } = await supabase
    .from('reward_catalog')
    .select('id, name, description, image_url, category, points_required, stock_total, stock_remaining, is_active, expiry_type, expiry_days, expiry_fixed_date, max_per_user, requires_partner_visit, merchant_id, merchant:merchants(name), created_at')
    .order('name');
  if (error) throw error;
  return (data ?? []).map((r) => {
    const row = r as AdminRewardCatalogItem & { merchant?: { name: string } | { name: string }[] | null };
    const m = Array.isArray(row.merchant) ? row.merchant[0] : row.merchant;
    return { ...row, provider_name: m?.name ?? null };
  }) as AdminRewardCatalogItem[];
}

export async function createAdminRewardCatalogItem(params: RewardCatalogUpsertParams): Promise<AdminRewardCatalogItem> {
  const { data, error } = await supabase
    .from('reward_catalog')
    .insert({
      name:              params.name,
      description:       params.description  ?? null,
      image_url:         params.image_url    ?? null,
      category:          params.category     ?? 'voucher',
      points_required:   params.points_required,
      stock_total:       params.stock_total,
      stock_remaining:   params.stock_remaining,
      is_active:         params.is_active,
      expiry_type:       params.expiry_type      ?? 'days_after_redemption',
      expiry_days:       params.expiry_days       ?? 30,
      expiry_fixed_date: params.expiry_fixed_date ?? null,
      merchant_id:       params.merchant_id || null,
      max_per_user:      params.max_per_user ?? null,
      requires_partner_visit: params.requires_partner_visit ?? false,
    })
    .select('id, name, description, image_url, category, points_required, stock_total, stock_remaining, is_active, expiry_type, expiry_days, expiry_fixed_date, max_per_user, requires_partner_visit, merchant_id, created_at')
    .single();
  if (error) throw error;
  return data as AdminRewardCatalogItem;
}

export async function updateAdminRewardCatalogItem(id: string, params: Partial<RewardCatalogUpsertParams>): Promise<void> {
  const update: Record<string, unknown> = {};
  if (params.name            !== undefined) update.name            = params.name;
  if (params.description     !== undefined) update.description     = params.description     ?? null;
  if (params.image_url       !== undefined) update.image_url       = params.image_url       ?? null;
  if (params.category        !== undefined) update.category        = params.category        ?? 'voucher';
  if (params.points_required !== undefined) update.points_required = params.points_required;
  if (params.stock_total     !== undefined) update.stock_total     = params.stock_total;
  if (params.stock_remaining !== undefined) update.stock_remaining = params.stock_remaining;
  if (params.is_active         !== undefined) update.is_active         = params.is_active;
  if (params.expiry_type       !== undefined) update.expiry_type       = params.expiry_type;
  if (params.expiry_days       !== undefined) update.expiry_days       = params.expiry_days       ?? null;
  if (params.expiry_fixed_date !== undefined) update.expiry_fixed_date = params.expiry_fixed_date ?? null;
  if (params.merchant_id       !== undefined) update.merchant_id       = params.merchant_id || null;
  if (params.max_per_user      !== undefined) update.max_per_user      = params.max_per_user ?? null;
  if (params.requires_partner_visit !== undefined) update.requires_partner_visit = params.requires_partner_visit ?? false;
  if (Object.keys(update).length === 0) return;
  const { error } = await supabase.from('reward_catalog').update(update).eq('id', id);
  if (error) throw error;
}

export async function deleteAdminRewardCatalogItem(id: string): Promise<void> {
  const { error } = await supabase.from('reward_catalog').delete().eq('id', id);
  if (error) throw error;
}

// ─── Reward Redemptions Admin (consumption / validation) ──────────────────────

export interface AdminRedemption {
  id:              string;
  redemption_code: string | null;
  status:          'active' | 'used' | 'expired' | 'cancelled';
  points_spent:    number;
  redeemed_at:     string;
  expires_at:      string | null;
  used_at:         string | null;
  user_id:         string;
  user_name:       string | null;
  user_phone:      string | null;
  reward_id:       string;
  reward_name:     string | null;
  reward_image:    string | null;
  reward_category: string | null;
  used_by:         string | null;
  used_by_name:    string | null;
}

/** List all reward redemptions (admin-only). Auto-expires stale active ones. */
export async function listAdminRedemptions(limit = 200): Promise<AdminRedemption[]> {
  const { data, error } = await supabase.rpc('admin_list_redemptions', { p_limit: limit });
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as AdminRedemption[];
}

/**
 * Update a redemption's lifecycle status (admin-only).
 * Marking 'used' stamps used_at and records the acting admin (auth.uid()) as used_by.
 */
export async function updateRedemptionStatus(
  redemptionId: string,
  status: 'active' | 'used' | 'expired' | 'cancelled',
  opts: { refund?: boolean } = {},
): Promise<void> {
  const { error } = await supabase.rpc('admin_update_redemption_status', {
    p_redemption_id: redemptionId,
    p_status:        status,
    p_refund:        opts.refund ?? false,
  });
  if (error) throw error;
}

// ─── Referral Program config (admin) ──────────────────────────────────────────

export interface ReferralConfig {
  enabled:                boolean;
  referrer_points:        number;
  referrer_tokens:        number;
  referrer_tickets:       number;
  referrer_stamps:        number;
  referee_points:         number;
  referee_tokens:         number;
  referee_tickets:        number;
  referee_stamps:         number;
  max_referrals_per_user: number | null;
  daily_referral_limit:   number | null;
}

/** Read the single referral-program config row (admin-only). */
export async function getReferralConfig(): Promise<ReferralConfig> {
  const { data, error } = await supabase.rpc('admin_get_referral_config');
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) as ReferralConfig;
}

/** Update the referral-program config (admin-only). */
export async function updateReferralConfig(cfg: ReferralConfig): Promise<void> {
  const { error } = await supabase.rpc('admin_update_referral_config', {
    p_enabled:                cfg.enabled,
    p_referrer_points:        cfg.referrer_points,
    p_referrer_tokens:        cfg.referrer_tokens,
    p_referrer_tickets:       cfg.referrer_tickets,
    p_referrer_stamps:        cfg.referrer_stamps,
    p_referee_points:         cfg.referee_points,
    p_referee_tokens:         cfg.referee_tokens,
    p_referee_tickets:        cfg.referee_tickets,
    p_referee_stamps:         cfg.referee_stamps,
    p_max_referrals_per_user: cfg.max_referrals_per_user,
    p_daily_referral_limit:   cfg.daily_referral_limit,
  });
  if (error) throw error;
}

// ─── Spin Segment Admin Actions ────────────────────────────────────────────────

export interface SpinSegmentUpsertParams {
  label:         string;
  reward_type:   'points' | 'tokens' | 'tickets';
  reward_amount: number;
  weight:        number;
  color?:        string;
  is_active:     boolean;
  sort_order?:   number;
}

export async function upsertSpinSegment(
  params: SpinSegmentUpsertParams,
  id?: string
): Promise<SpinSegmentRow> {
  const payload: Record<string, unknown> = {
    label:         params.label,
    reward_type:   params.reward_type,
    reward_amount: params.reward_amount,
    weight:        params.weight,
    color:         params.color ?? null,
    is_active:     params.is_active,
  };
  if (params.sort_order !== undefined) {
    payload.sort_order = params.sort_order;
  }

  if (id !== undefined) {
    const { data, error } = await supabase
      .from('spin_segments')
      .update(payload)
      .eq('id', id)
      .select('id, label, reward_type, reward_amount, weight, color, is_active, sort_order')
      .single();
    if (error) throw error;
    return data as SpinSegmentRow;
  } else {
    const { data, error } = await supabase
      .from('spin_segments')
      .insert(payload)
      .select('id, label, reward_type, reward_amount, weight, color, is_active, sort_order')
      .single();
    if (error) throw error;
    return data as SpinSegmentRow;
  }
}

export async function updateSpinSegmentOrder(id: string, sortOrder: number): Promise<void> {
  const { error } = await supabase
    .from('spin_segments')
    .update({ sort_order: sortOrder })
    .eq('id', id);
  if (error) throw error;
}

export async function toggleSpinSegment(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase
    .from('spin_segments')
    .update({ is_active: isActive })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteSpinSegment(id: string): Promise<void> {
  const { error } = await supabase.from('spin_segments').delete().eq('id', id);
  if (error) throw error;
}

// ─── Media Upload Helper ───────────────────────────────────────────────────────

/** Upload a media file to a storage bucket and return the public URL. */
export async function uploadMediaFile(
  bucket: string,
  path: string,
  file: File
): Promise<string> {
  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(path, file, { upsert: true, contentType: file.type });
  if (uploadError) throw uploadError;
  const { data: { publicUrl } } = supabase.storage.from(bucket).getPublicUrl(path);
  return publicUrl;
}

// ─── Sponsored Ads Admin ───────────────────────────────────────────────────────

export interface AdminSponsoredAd {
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
  created_at:    string;
  updated_at:    string;
}

export interface SponsoredAdUpsertParams {
  title:         string;
  subtitle?:     string;
  banner_url?:   string;
  logo_url?:     string;
  cta_text?:     string;
  cta_url?:      string;
  bg_color_from?: string;
  bg_color_to?:  string;
  display_order?: number;
  is_active:     boolean;
  merchant_id?:  string;
}

export async function listAdminSponsoredAds(): Promise<AdminSponsoredAd[]> {
  const { data, error } = await supabase
    .from('sponsored_ads')
    .select('*')
    .order('display_order');
  if (error) throw error;
  return (data ?? []) as AdminSponsoredAd[];
}

export async function createAdminSponsoredAd(params: SponsoredAdUpsertParams): Promise<AdminSponsoredAd> {
  const { data, error } = await supabase
    .from('sponsored_ads')
    .insert({
      title:         params.title,
      subtitle:      params.subtitle   || null,
      banner_url:    params.banner_url || null,
      logo_url:      params.logo_url   || null,
      cta_text:      params.cta_text   || 'Visit Now',
      cta_url:       params.cta_url    || null,
      bg_color_from: params.bg_color_from || '#FEBF46',
      bg_color_to:   params.bg_color_to   || '#F59E0B',
      display_order: params.display_order ?? 0,
      is_active:     params.is_active,
      merchant_id:   params.merchant_id || null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as AdminSponsoredAd;
}

export async function updateAdminSponsoredAd(id: string, params: Partial<SponsoredAdUpsertParams>): Promise<void> {
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (params.title         !== undefined) update.title         = params.title;
  if (params.subtitle      !== undefined) update.subtitle      = params.subtitle      || null;
  if (params.banner_url    !== undefined) update.banner_url    = params.banner_url    || null;
  if (params.logo_url      !== undefined) update.logo_url      = params.logo_url      || null;
  if (params.cta_text      !== undefined) update.cta_text      = params.cta_text      || 'Visit Now';
  if (params.cta_url       !== undefined) update.cta_url       = params.cta_url       || null;
  if (params.bg_color_from !== undefined) update.bg_color_from = params.bg_color_from;
  if (params.bg_color_to   !== undefined) update.bg_color_to   = params.bg_color_to;
  if (params.display_order !== undefined) update.display_order = params.display_order;
  if (params.is_active     !== undefined) update.is_active     = params.is_active;
  if (params.merchant_id   !== undefined) update.merchant_id   = params.merchant_id || null;
  const { error } = await supabase.from('sponsored_ads').update(update).eq('id', id);
  if (error) throw error;
}

export async function deleteAdminSponsoredAd(id: string): Promise<void> {
  const { error } = await supabase.from('sponsored_ads').delete().eq('id', id);
  if (error) throw error;
}

// ─── User Admin Actions ────────────────────────────────────────────────────────

/** Full factory-reset a user to the newly-registered state (admin):
 *  wallet → welcome (1 ticket), tier → rookie, and clears all activity history
 *  (redemptions, campaign entries, spins, claims, missions, streaks) while
 *  preserving the account + referral code. Releases the user's claimed QR codes. */
export async function resetUserWallet(userId: string): Promise<void> {
  const { error } = await supabase.rpc('admin_reset_user', { p_user_id: userId });
  if (error) throw error;
}

/** Delete a user record (admin). Goes through an admin-gated RPC that safely
 *  clears the user's qr_master usage first (avoids the qr_master check-constraint
 *  violation) before cascading the delete. The auth.users identity is left intact
 *  (full auth deletion requires the service-role admin API). */
export async function deleteAdminUser(userId: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_user', { p_user_id: userId });
  if (error) throw error;
}

/** Apply ±delta to a user's wallet (admin).
 *  Uses SECURITY DEFINER RPC — direct UPDATE is blocked by wallet RLS.
 *  The RPC clamps each balance to GREATEST(0, current + delta). */
export async function adjustUserWallet(
  userId: string,
  delta: { points?: number; tokens?: number; tickets?: number; stamps?: number }
): Promise<void> {
  const { error } = await supabase.rpc('admin_adjust_wallet', {
    p_user_id: userId,
    p_points:  delta.points  ?? 0,
    p_tokens:  delta.tokens  ?? 0,
    p_tickets: delta.tickets ?? 0,
    p_stamps:  delta.stamps  ?? 0,
  });
  if (error) throw error;
}

// ─── Campaign Prizes ─────────────────────────────────────────────────────────

export interface CampaignPrize {
  id:           string;
  campaign_id:  string;
  prize_id:     string;
  rank_label:   'Grand Prize' | '1st Prize' | '2nd Prize' | '3rd Prize' | 'Consolation Prize' | 'Special Prize';
  sort_order:   number;
  quantity:     number;
  winners_count: number;
  prize?:       Pick<Prize, 'id' | 'name' | 'description' | 'image_url'>;
}

export interface CampaignPrizeUpsertParams {
  prize_id:   string;
  rank_label: CampaignPrize['rank_label'];
  sort_order: number;
  quantity:   number;
}

export async function listCampaignPrizes(campaignId: string): Promise<CampaignPrize[]> {
  const { data, error } = await supabase
    .from('campaign_prizes')
    .select('id, campaign_id, prize_id, rank_label, sort_order, quantity, winners_count, prize:prizes(id, name, description, image_url)')
    .eq('campaign_id', campaignId)
    .order('sort_order');
  if (error) throw error;
  return (data ?? []) as unknown as CampaignPrize[];
}

export async function upsertCampaignPrize(
  campaignId: string,
  params: CampaignPrizeUpsertParams,
  id?: string
): Promise<CampaignPrize> {
  const { data, error } = await supabase.rpc('admin_upsert_campaign_prize', {
    p_campaign_id: campaignId,
    p_prize_id:    params.prize_id,
    p_rank_label:  params.rank_label,
    p_sort_order:  params.sort_order,
    p_quantity:    params.quantity,
    p_id:          id ?? null,
  });
  if (error) throw error;
  const newId = (Array.isArray(data) ? data[0] : data) as string;
  // Reload the row so we get full data
  const { data: row, error: rowErr } = await supabase
    .from('campaign_prizes')
    .select('id, campaign_id, prize_id, rank_label, sort_order, quantity, winners_count, prize:prizes(id, name, description, image_url)')
    .eq('id', newId)
    .single();
  if (rowErr) throw rowErr;
  return row as unknown as CampaignPrize;
}

export async function deleteCampaignPrize(id: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_campaign_prize', { p_id: id });
  if (error) throw error;
}

// ─── Partner Outlet Management ────────────────────────────────────────────────

export interface OutletRow {
  id:              string;
  merchant_id:     string;
  name:            string;
  address:         string;
  city:            string;
  state:           string | null;
  country:         string;
  latitude:        number | null;
  longitude:       number | null;
  phone:           string | null;
  operating_hours: string | null;
  created_at:      string;
}

export interface OutletUpsertParams {
  merchant_id:     string;
  name:            string;
  address:         string;
  city:            string;
  state:           string | null;
  country:         string;
  latitude:        number | null;
  longitude:       number | null;
  phone:           string | null;
  operating_hours: string | null;
}

export async function listOutlets(merchantId: string): Promise<OutletRow[]> {
  const { data, error } = await supabase
    .from('scan_locations')
    .select('id, merchant_id, name, address, city, state, country, latitude, longitude, phone, operating_hours, created_at')
    .eq('merchant_id', merchantId)
    .order('name');
  if (error) throw error;
  return (data ?? []) as OutletRow[];
}

export async function createOutlet(params: OutletUpsertParams): Promise<OutletRow> {
  const { data, error } = await supabase
    .from('scan_locations')
    .insert(params)
    .select('id, merchant_id, name, address, city, state, country, latitude, longitude, phone, operating_hours, created_at')
    .single();
  if (error) throw error;
  return data as OutletRow;
}

export async function updateOutlet(id: string, params: Partial<OutletUpsertParams>): Promise<OutletRow> {
  const { data, error } = await supabase
    .from('scan_locations')
    .update(params)
    .eq('id', id)
    .select('id, merchant_id, name, address, city, state, country, latitude, longitude, phone, operating_hours, created_at')
    .single();
  if (error) throw error;
  return data as OutletRow;
}

export async function deleteOutlet(id: string): Promise<void> {
  const { error } = await supabase
    .from('scan_locations')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

// ─── Tiers ────────────────────────────────────────────────────────────────────

export interface AdminTierRow {
  id:               string;
  name:             string;
  slug:             string;
  min_stamps:       number;
  token_multiplier: number;
  description:      string | null;
  benefits:         string[];
  /** Emoji (legacy) OR an image URL (badge asset) — see isBadgeImage(). */
  icon:             string;
  color_hex:        string;
  sort_order:       number;
  created_at:       string;
  updated_at:       string;
}

export interface TierUpsertParams {
  name?:             string;
  min_stamps?:       number;
  token_multiplier?: number;
  description?:      string;
  benefits?:         string[];
  icon?:             string;
  color_hex?:        string;
  sort_order?:       number;
}

export async function listAdminTiers(): Promise<AdminTierRow[]> {
  const { data, error } = await supabase
    .from('tiers')
    .select('*')
    .order('sort_order');
  if (error) throw error;
  return (data ?? []) as AdminTierRow[];
}

export async function updateAdminTier(id: string, params: Partial<TierUpsertParams>): Promise<AdminTierRow> {
  const { data, error } = await supabase
    .from('tiers')
    .update({ ...params, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return data as AdminTierRow;
}
