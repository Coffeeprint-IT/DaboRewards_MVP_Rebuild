# DaboRewards — Architecture

## Overview

DaboRewards is a loyalty rewards platform split into two independent applications sharing common packages via a pnpm monorepo.

---

## Monorepo Structure

```
DaboRewards/
├── apps/
│   ├── consumer-web/          Mobile PWA (Vite + React + React Query)
│   └── admin-dashboard/       Desktop CMS (Vite + React + React Query)
├── packages/
│   ├── ui/                    Design system
│   ├── types/                 Shared TypeScript contracts
│   ├── hooks/                 React Query hooks
│   ├── services/              Supabase client + all DB calls
│   └── utils/                 Pure utility functions
├── docs/
│   ├── architecture.md        This file
│   ├── database.md            Tables and relationships
│   ├── qr-workflow.md         QR + PIN system
│   └── merchant-binding.md    Merchant mapping layer
└── figma-export/              Source Figma designs (migration origin)
```

---

## Consumer / Admin Separation

| Concern | Consumer (`consumer-web`) | Admin (`admin-dashboard`) |
|---|---|---|
| Target device | Mobile (max-width 428px) | Desktop (full-width) |
| Auth method | Phone + OTP (SMS) | Email + Password |
| Navigation | Bottom tab bar | Fixed left sidebar |
| Layout wrapper | `ConsumerLayout` (PWAWrapper + BottomNav) | `AdminLayout` (AdminSidebar + Outlet) |
| Route protection | None at browse level — actions gate individually | `ProtectedRoute` checks `role = admin` |
| Primary users | End consumers | Platform administrators |
| Bundle | Independent Vite build | Independent Vite build |

The two apps are never combined in the same build. They share code only through `packages/`.

---

## Consumer App

### Route Tree

```
/                         ConsumerLayout (PWAWrapper + BottomNav)
  /                       Home
  /mission                Mission
  /game                   Game (Spin & Win)
  /campaigns              CampaignList
  /campaigns/:id          CampaignDetail
  /rewards                Rewards
  /account                Account
/scan                     ScanFlow (full-screen, no layout)
/notifications            Notifications (no BottomNav)
/partners                 Partners (no BottomNav)
```

### Consumer Auth Flow (Phone OTP)

```
User triggers action requiring auth
  → OTPLoginModal opens (overlay, no route change)
  → Step 1: Phone entry → supabase.auth.signInWithOtp({ phone })
  → Step 2: OTP verify → supabase.auth.verifyOtp({ phone, token, type: 'sms' })
  → Check: does public.users row exist for this uid?
      YES (returning user) → modal closes, proceed
      NO  (new user)       → register_new_user RPC:
                               INSERT users row
                               INSERT wallet row (all zeros)
                               Credit +1 welcome ticket
                               SET welcome_ticket_claimed = TRUE
  → modal closes, action resumes
```

OTP is delivered via the configured SMS provider. Provider is set by the `SMS_PROVIDER` environment variable — see SMS Provider Abstraction below.

### ScanFlow States

```
scanning → qr-lookup → pin-entry → pin-invalid
                                 → pin-locked (too many attempts)
                                 → preview → login-required (if unauthed)
                                           → claiming → claimed
                                                      → already-redeemed
                                 → not-found
```

---

## Admin App

### Route Tree

```
/admin/login              AuthLayout → Login (email + password)
/admin                    AdminLayout (ProtectedRoute: role = admin)
  /admin                  Dashboard
  /admin/qr               QR Management
  /admin/merchants        Merchants
  /admin/campaigns        Campaigns
  /admin/missions         Missions
  /admin/prizes           Prizes
  /admin/games            Games (spin segment weight editor)
  /admin/analytics        Analytics
  /admin/reports          Reports
  /admin/users            Users
```

### Admin Auth Flow (Email + Password)

```
POST email + password
  → supabase.auth.signInWithPassword({ email, password })
  → Fetch public.users WHERE id = auth.uid()
  → If role != 'admin' → signOut() + redirect /admin/login + "Access denied"
  → If role = 'admin'  → set auth state + redirect /admin
```

Admin accounts are created manually via the Supabase dashboard or seeded migrations. No self-registration exists for admin users.

---

## SMS Provider Abstraction

The consumer OTP flow routes through a provider interface so the SMS transport can be swapped without touching auth hooks or components.

```
packages/services/sms/
├── interface.ts      SMSProvider interface
├── supabase.ts       SupabasePhoneProvider (MVP default)
└── index.ts          Factory — reads SMS_PROVIDER env var
```

Supported `SMS_PROVIDER` values:

| Value | Provider |
|---|---|
| `supabase` | Supabase Phone Auth (default) |
| `twilio` | Twilio direct (future) |
| `messagebird` | MessageBird (future) |
| `firebase` | Firebase Auth (future) |
| `local` | Local SMS gateway (future) |

---

## Package Module Map

### `packages/types`
TypeScript contracts only. No runtime dependencies.

```
user.ts         UserProfile, UserTier, UserRole
wallet.ts       Wallet, WalletCurrencyType
qr.ts           QRCode, QRTemplate, PINLockStatus, QRScanState, QRBatchSize
campaign.ts     Campaign, CampaignEntry, CampaignStatus, RaffleWeight
mission.ts      Mission, MissionType, MissionProgress, MissionReward
spin.ts         SpinSegment, SpinResult
merchant.ts     Merchant, ScanLocation
prize.ts        Prize
analytics.ts    AnalyticsEvent, EventType
```

### `packages/services`
Supabase client and all database calls. No React.

```
supabase.ts             Client initialisation
sms/                    SMS provider abstraction (see above)
auth.ts                 sendOTP, verifyOTP, signInAdmin, signOut, getSession, onAuthChange, isNewUser
wallet.ts               getWallet
qr.ts                   lookupQR, previewQRWithPin, claimQR
campaigns.ts            getCampaigns, getCampaign, enterCampaign
missions.ts             getMissions, getMissionProgress, completeMission
spin.ts                 spinWheel, getSpinSegments, getSpinHistory
merchants.ts            getMerchants, getMerchant, getScanLocations
prizes.ts               getPrizes
analytics.ts            logEvent
admin/
  users.ts              listUsers, updateUserTier
  qr.ts                 generateQRBatch, watchBatchStatus, downloadBatchExport,
                        importMerchantMappingCSV, resetPINLock, regeneratePIN
  campaigns.ts          createCampaign, updateCampaign, drawWinner
  missions.ts           createMission, updateMission, toggleMission
  merchants.ts          createMerchant, updateMerchant
  spin.ts               getSpinSegments, updateSegmentWeights
  prizes.ts             createPrize, updateStock
  analytics.ts          getDashboardStats, getChartData
  reports.ts            generateReport, listReports
```

### `packages/hooks`
React Query hooks consuming `packages/services`.

```
auth/           useAuth, useSendOTP, useVerifyOTP, useSignInAdmin, useSignOut
wallet/         useWallet
qr/             useQRLookup, useVerifyPIN, useClaimQR
campaigns/      useCampaigns, useCampaign, useEnterCampaign
missions/       useMissions, useCompleteMission
spin/           useSpinSegments, useSpin
merchants/      useMerchants
admin/          useAdminTable, useAdminStats, useAdminUsers
```

### `packages/ui`
Visual components only. No business logic.

```
primitives/     shadcn/ui components (button, card, input, table, …)
components/     WalletCard, MissionCard, CampaignCard, SpinWheel,
                QRScanner, RewardPreview, OTPLoginModal
```

### `packages/utils`
Pure functions. No React, no Supabase, no side effects.

```
qr/
  format.ts           formatQRCode, isValidQRFormat, generateSequence
  generator.ts        generateQRMatrix (ECL-H)
  print-template.ts   assemblePrintTemplate
pin.ts                isWeakPIN, generateSecurePIN
raffle.ts             calculateWinProbability
spin.ts               weightedRandom (client preview only)
formatting.ts         formatPoints, formatTokens, formatDate, formatTier
wallet.ts             canAffordSpin, canEnterCampaign, getTierMultiplier
```

---

## Backend

**Provider:** Supabase (Postgres + Auth + Storage + Edge Functions)
**Data layer:** React Query v5 wrapping Supabase client calls and RPCs

### Atomic RPC Functions (server-side, Postgres)

All state-mutating operations that touch multiple tables are Postgres functions
called via `supabase.rpc()`. Never multi-step client calls.

| RPC | Purpose |
|---|---|
| `register_new_user(user_id)` | Create user + wallet + credit welcome ticket (exactly once) |
| `preview_qr_with_pin(qr_code, pin)` | Validate QR + PIN, return reward preview (non-destructive) |
| `claim_qr(user_id, qr_code, pin)` | Full atomic claim: validate → debit → credit → mark used |
| `spin_wheel(user_id)` | Deduct token + weighted draw + credit reward |
| `enter_campaign(user_id, campaign_id, tickets_count)` | Deduct tickets + insert entries atomically |
| `draw_campaign_winner(campaign_id)` | Weighted random winner selection |
| `complete_mission(user_id, mission_id)` | Mark complete + credit reward |
| `generate_qr_batch(size, admin_id)` | Bulk insert QR codes + PINs atomically |
| `reset_pin_lock(qr_code)` | Admin: clear failed attempt count and lock |
| `regenerate_pin(qr_code)` | Admin: generate new PIN for unused QR |
| `get_tier_multiplier(user_id)` | Returns token multiplier for user's tier |

### Edge Function: `generate-qr-images`

Triggered after `generate_qr_batch` RPC via pg_net. Handles async image generation
for large batches (10k–100k QRs). Processes in chunks of 1,000. Uploads PNG zip,
SVG zip, and CSV to Supabase Storage. Updates `qr_batches.generation_status`.

---

## Implementation Phases

| Phase | Deliverable |
|---|---|
| 0 | Cleanup dead files, create docs, isWeakPIN utility |
| 1 | Monorepo scaffold — workspace, packages, apps shells |
| 2 | Supabase schema, RPCs, RLS policies, seed data |
| 3 | Auth layer — OTP consumer + email admin + ProtectedRoute |
| 4 | Core QR claim loop (scan → PIN → wallet update) |
| 5 | Mission engine |
| 6 | Spin & Win game |
| 7 | Campaign entry system |
| 8 | Admin dashboard (all pages wired to real data) |
| 9 | Polish — PWA, notifications, account, edge cases |
