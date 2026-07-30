// Supabase client + core auth types (re-exported so apps don't need @supabase/supabase-js directly)
export { supabase } from './supabase';
export type { User, Session } from '@supabase/supabase-js';

// Auth
export {
  sendOTP, verifyOTP, isNewUser, registerUser,
  signInAdmin, signOut, getSession, onAuthChange,
  needsOnboarding, completeOnboarding,
} from './auth';
export type { RegisterParams } from './auth';

// SMS provider abstraction
export { getSMSProvider } from './sms/index';
export type { SMSProvider, OTPSendResult, OTPVerifyResult } from './sms/interface';

// Wallet
export { getWallet } from './wallet';
export type { Wallet } from '@dabo/types';

// QR scan + claim
export { checkQRExists, previewQR, claimQR } from './qr';
export type { QRLookupResult, QRPreviewResult, QRClaimResult } from './qr';

// Campaigns
export { listActiveCampaigns, getCampaign, enterCampaign, getUserCampaignEntries, getCampaignPrizes } from './campaigns';
export type { Campaign, Prize, EnterCampaignResult, UserCampaignEntry, CampaignPrizeEntry } from './campaigns';

// Missions
export {
  listActiveMissions, getUserMissionProgress, getUserConditionProgress,
  completeMission, recordPartnerVisit, getMissionCompletedToday, backfillMissionProgress,
} from './missions';
export type {
  Mission, MissionCondition, MissionConditionProgress,
  MissionProgress, CompleteMissionResult, PartnerVisitResult,
} from './missions';

// Spin
export { spinWheel, getSpinSegments, getUserSpinHistory } from './spin';
export type { SpinSegment, SpinResult, SpinHistoryEntry } from './spin';

// Merchants
export { listMerchants, getMerchant, getMerchantWithOutlets } from './merchants';
export type { Merchant, ScanLocation, MerchantWithOutlets } from './merchants';

// Notifications
export { getUserNotifications } from './notifications';
export type { NotificationEntry } from './notifications';

// Location capture (Phase 6)
export { captureLocation, refineLocationWithMerchant } from './location';
export type { LocationSource, LocationResult } from './location';

// Scan history (Phase 6)
export { recordScanHistory, getUserScanHistory } from './scan_history';
export type { RecordScanParams, ScanHistoryEntry } from './scan_history';

// Daily Streak
export { getStreakStatus, claimDailyStreak, getStreakSchedule } from './streak';
export type { StreakStatus, StreakClaimResult } from './streak';

// Sponsored Ads + Reward Catalog + Tier config
export { listSponsoredAds, listRewardCatalog, redeemReward, hasVisitedMerchant, useReward, getUserRedemptions, getTiers, getReferralRewards, formatReferralReward, formatRewardParts, getReferralInvite } from './catalog';
export type { SponsoredAd, RewardCatalogItem, RedeemRewardResult, RedemptionEntry, UseRewardResult, TierConfig, ReferralRewards, ReferralInvite } from './catalog';

// Feedback
export { submitFeedback, listAdminFeedback, markFeedbackRead, getUnreadFeedbackCount } from './feedback';
export type { FeedbackEntry } from './feedback';

// Merchant gamification platform (scratch / spin / instant-win)
export {
  getActiveMerchantGame, playMerchantGame, getRecentWins, getWinnablePrizes,
  listMerchantGames, createMerchantGame, updateMerchantGame, toggleMerchantGame, deleteMerchantGame,
  listMerchantGamePrizes, upsertMerchantGamePrize, deleteMerchantGamePrize,
} from './merchantGames';
export type {
  MerchantGameType, MerchantPrizeType, MerchantGameTheme,
  MerchantGamePrizeDisplay, ActiveMerchantGame, MerchantGameWin, MerchantGamePlayResult,
  RecentWin, WinnablePrize,
  MerchantGameRow, MerchantGameUpsertParams, MerchantGamePrizeRow, MerchantGamePrizeUpsertParams,
} from './merchantGames';

// Admin operations
export {
  generateQRBatch, listQRBatches, getQRBatch, searchQRCodes,
  importMerchantMapping, listMerchantMappings,
  // QR range assignment
  assignQrRange, listQrAssignments, setAssignmentStatus, getBatchInventory,
  previewBatchCsv, updateAssignment,
  listAdminCampaigns, listCampaignTypes,
  drawCampaignWinner, createAdminCampaign, updateAdminCampaign,
  deleteAdminCampaign, archiveAdminCampaign,
  listAdminMissions, listMissionActionTypes, createAdminMission, updateAdminMission,
  toggleAdminMission, resetAdminMissionProgress, deleteAdminMission,
  listAllAdminMerchants, createAdminMerchant, updateAdminMerchant, toggleAdminMerchantStatus,
  listAdminUsers,
  listSpinSegments, upsertSpinSegment, toggleSpinSegment, deleteSpinSegment, updateSpinSegmentOrder,
  listCampaignPrizes, upsertCampaignPrize, deleteCampaignPrize,
  listPrizes, createAdminPrize, updateAdminPrize, deleteAdminPrize,
  listAdminRewardCatalog, createAdminRewardCatalogItem, updateAdminRewardCatalogItem, deleteAdminRewardCatalogItem,
  listAdminRedemptions, updateRedemptionStatus,
  getReferralConfig, updateReferralConfig,
  listAdminSponsoredAds, createAdminSponsoredAd, updateAdminSponsoredAd, deleteAdminSponsoredAd,
  uploadMediaFile,
  resetUserWallet, deleteAdminUser, adjustUserWallet, simulateScans,
  suspendAdminUser, updateAdminUserProfile,
  getAdminDashboardStats, getWeeklyScanData,
  getMerchantLeaderboard, getCityDistribution, getStateDistribution,
  getCampaignScanPerformance, getLocationConsentStats,
  getDailyScanData, getHourlyScanData, getRepeatScanStats,
  // Outlets
  listOutlets, createOutlet, updateOutlet, deleteOutlet,
  // Tiers
  listAdminTiers, updateAdminTier,
  // Merchant delete + outlet counts
  deleteAdminMerchant, getOutletCountsByMerchant,
} from './admin';
export type {
  QRBatch, QRCodeRow, MerchantMappingRow, ImportMappingResult,
  AssignRangeParams, AssignRangeResult, QrAssignmentRow, BatchInventoryRow,
  CsvPreviewRow, UpdateAssignmentParams,
  AdminDashboardStats, AdminCampaign, AdminMission, AdminMissionCondition, AdminUser,
  SpinSegmentRow, Prize as AdminPrize, PrizeUpsertParams, SpinSegmentUpsertParams,
  CampaignPrize, CampaignPrizeUpsertParams,
  MissionUpsertParams, MissionConditionParam, MerchantUpsertParams,
  AdminCampaignUpsertParams, CampaignType, MissionActionType,
  MerchantLeaderboardRow, CityScanRow, StateScanRow, CampaignPerformanceRow,
  LocationConsentRow, DailyScanRow, HourlyScanRow, RepeatScanStats,
  AdminSponsoredAd, SponsoredAdUpsertParams,
  AdminRewardCatalogItem, RewardCatalogUpsertParams,
  AdminRedemption, ReferralConfig,
  // Outlets
  OutletRow, OutletUpsertParams,
  // Tiers
  AdminTierRow, TierUpsertParams,
} from './admin';
