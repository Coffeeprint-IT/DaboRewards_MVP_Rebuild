// Type definitions — implemented in Phase 2
// See docs/database.md for full schema reference

export type UserRole = 'consumer' | 'admin';
export type UserTier = 'rookie' | 'scout' | 'captain' | 'elite';
export type WalletCurrencyType = 'points' | 'tokens' | 'tickets' | 'stamps';
export type CampaignStatus = 'draft' | 'active' | 'completed' | 'cancelled';
export type MissionType = 'daily' | 'weekly' | 'referral' | 'campaign' | 'partner';
export type MissionActionType = 'scan_qr' | 'spin_wheel' | 'refer_user' | 'enter_campaign' | 'partner_visit';
export type MissionRewardType = 'points' | 'tokens' | 'tickets';
export type QRGenerationStatus = 'pending' | 'generating' | 'complete' | 'failed';
export type QRBatchSize = 100 | 500 | 1000 | 5000 | 10000 | 50000 | 100000;
export type QRExportFormat = 'png' | 'svg' | 'csv';
export type AnalyticsEventType =
  | 'qr_claim'
  | 'spin'
  | 'mission_complete'
  | 'campaign_entry'
  | 'referral'
  | 'login'
  | 'reward_redemption'
  | 'daily_claim';

export type QRScanState =
  | 'scanning'
  | 'qr-lookup'
  | 'pin-entry'
  | 'pin-invalid'
  | 'pin-locked'
  | 'preview'
  | 'login-required'
  | 'claiming'
  | 'claimed'
  | 'already-redeemed'
  | 'not-found';

export type PINValidationResult =
  | 'valid'
  | 'invalid_pin'
  | 'pin_locked'
  | 'already_redeemed'
  | 'not_found';

export interface PINLockStatus {
  isLocked: boolean;
  lockedUntil: string | null;
  failedAttempts: number;
  attemptsRemaining: number;
}

export interface Wallet {
  id: string;
  userId: string;
  points: number;
  tokens: number;
  tickets: number;
  stamps: number;                  // lifetime stamps (all-time)
  qualifyingStamps?: number;       // rolling 90-day QR-scan stamps that drive the tier
  updatedAt: string;
}

export interface QRTemplate {
  qr_image: string;
  pin: string;
  print_template: PrintTemplate;
}

export interface PrintTemplate {
  width_px: number;
  height_px: number;
  dpi: number;
  qr_size_px: number;
  pin_zone_y: number;
  pin_zone_height: number;
  serial_font_size: number;
  serial_font_family: string;
  format: 'svg' | 'png';
}
