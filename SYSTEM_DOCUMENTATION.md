# DaboRewards System Documentation
> **Version:** 2025-05-27 | **Status:** Source of Truth | **DO NOT IMPLEMENT FEATURES UNTIL THIS DOCUMENT IS READ**

---

## TABLE OF CONTENTS
1. [Data Dictionary](#1-data-dictionary)
2. [Source of Truth Table](#2-source-of-truth-table)
3. [Variable Standardization Audit](#3-variable-standardization-audit)
4. [Schema Map — Screen → API → RPC → Table](#4-schema-map)
5. [Mismatch Report](#5-mismatch-report)
6. [Storage Buckets Reference](#6-storage-buckets-reference)
7. [GitHub Workflow](#7-github-workflow)

---

# 1. DATA DICTIONARY

## 1.1 USER

| Field | Type | Meaning | Owner | Used By | Status | Example | Required | Relationship |
|---|---|---|---|---|---|---|---|---|
| id | uuid | FK to auth.users.id | backend | consumer + admin | active | `abc-123` | YES | 1:1 wallet, 1:N claim_history |
| full_name | text | Display name | backend | consumer + admin | active | `Ahmad Rauf` | YES | — |
| phone | text | E.164 Malaysian phone | backend | auth flow | active | `+60123456789` | YES | Unique in auth.users |
| email | text | Optional email | backend | login | active | `user@mail.com` | NO | — |
| avatar_url | text | Profile picture URL | backend | consumer profile | active | `https://...` | NO | storage bucket: user-avatars |
| role | text | `consumer` or `admin` | backend | RLS / admin gate | active | `consumer` | YES | CHECK constraint |
| tier | text | Loyalty tier | backend | consumer, missions | active | `rookie` | YES | CHECK: rookie/scout/captain/elite |
| total_stamps | integer | Lifetime QR scans | backend | tier calculation | active | `42` | YES | ≥ 0 |
| current_stamp_progress | integer | Progress in current tier | backend | tier display | active | `12` | YES | ≥ 0 |
| referral_code | text | User's own referral code | backend | referral flow | active | `DABO-X7K2` | NO | UNIQUE |
| referred_by | uuid | Who referred this user | backend | referral reward | active | user uuid | NO | FK → users.id |
| welcome_ticket_claimed | boolean | 1 free ticket on join | backend | register flow | active | `true` | YES | — |
| is_suspended | boolean | Admin-suspended account | backend | admin | active | `false` | YES | Added migration 028 |
| created_at | timestamptz | Row creation time | backend | admin | active | ISO string | YES | auto |
| updated_at | timestamptz | Last update time | backend | admin | active | ISO string | YES | trigger-managed |

**Source table:** `public.users`
**Created by:** `register_new_user` RPC only. NOT auto-created on auth.users insert.
**⚠️ CRITICAL:** A user can exist in `auth.users` without a `public.users` row if `register_new_user` was never called.

---

## 1.2 WALLET

| Field | Type | Meaning | Owner | Used By | Status | Example | Required | Relationship |
|---|---|---|---|---|---|---|---|---|
| id | uuid | Row PK | backend | — | active | uuid | YES | — |
| user_id | uuid | FK to users.id | backend | all wallet ops | active | user uuid | YES | 1:1 users, UNIQUE |
| points | integer | Redeemable loyalty points | backend | Rewards catalog | active | `1500` | YES | ≥ 0, changed via `_credit_wallet` / `_debit_wallet` |
| tokens | integer | Spin wheel currency | backend | Game/Spin | active | `3` | YES | ≥ 0, earned by QR scan |
| tickets | integer | Campaign entry currency | backend | Campaigns | active | `5` | YES | ≥ 0, earned by missions/referral |
| stamps | integer | Lifetime scan count (wallet copy) | backend | Tier display | active | `27` | YES | ≥ 0, also mirrored in users.total_stamps |
| updated_at | timestamptz | Last balance change | backend | admin | active | ISO string | YES | trigger-managed |

**Source table:** `public.wallet`
**Created by:** `register_new_user` RPC (1 welcome ticket on join). Also guaranteed by `claim_qr` (migration 031 INSERT ON CONFLICT DO NOTHING).
**⚠️ NOTE:** Frontend NEVER computes balances. Always read from wallet table via `getWallet()`.

---

## 1.3 MERCHANT (Partner)

| Field | Type | Meaning | Owner | Used By | Status | Example | Required | Relationship |
|---|---|---|---|---|---|---|---|---|
| id | uuid | PK | backend | qr_mapping, campaigns | active | uuid | YES | 1:N scan_locations, 1:N qr_merchant_mapping |
| name | text | Brand name | backend | consumer home, admin | active | `McDonald's` | YES | — |
| category | text | Business type | backend | admin filtering | active | `food` | YES | — |
| logo_url | text | Brand logo image URL | backend | consumer home | active | `https://...` | NO | storage: merchant-media |
| description | text | Short bio | backend | consumer partners | active | `...` | NO | Added migration 020 |
| address | text | Physical address | backend | consumer partners | active | `123 Jalan...` | NO | Added migration 020 |
| phone | text | Contact number | backend | consumer partners | active | `+603...` | NO | Added migration 020 |
| website | text | Brand website | backend | consumer partners | active | `https://...` | NO | Added migration 020 |
| is_active | boolean | Show on consumer | backend | consumer + admin | active | `true` | YES | — |
| created_at | timestamptz | Created | backend | admin | active | ISO string | YES | auto |

**Source table:** `public.merchants`
**⚠️ NOTE:** "Partner" and "Merchant" mean the same thing. Consumer UI uses "Partner", backend uses "merchant". Always use `merchants` table.

---

## 1.4 OUTLET (Scan Location)

| Field | Type | Meaning | Owner | Used By | Status | Example | Required | Relationship |
|---|---|---|---|---|---|---|---|---|
| id | uuid | PK | backend | scan history | active | uuid | YES | — |
| merchant_id | uuid | Parent merchant | backend | scan location | active | merchant uuid | YES | FK → merchants.id |
| name | text | Outlet name | backend | scan map | active | `KLCC Branch` | YES | — |
| address | text | Full address | backend | scan map | active | `KLCC, KL` | YES | — |
| city | text | City | backend | analytics | active | `Kuala Lumpur` | YES | — |
| latitude | numeric | GPS lat | backend | location analytics | active | `3.1579` | NO | — |
| longitude | numeric | GPS lng | backend | location analytics | active | `101.712` | NO | — |

**Source table:** `public.scan_locations`

---

## 1.5 QR CODE

| Field | Type | Meaning | Owner | Used By | Status | Example | Required | Relationship |
|---|---|---|---|---|---|---|---|---|
| id | uuid | PK | backend | claim_history | active | uuid | YES | — |
| code | text | Human-readable serial | backend | scan/claim flow | active | `DABO-000042` | YES | Format: `^DABO-[0-9]+$`, UNIQUE |
| batch_id | uuid | Generation batch | backend | admin QR mgmt | active | batch uuid | NO | FK → qr_batches.id |
| is_used | boolean | Already claimed | backend | claim gate | active | `false` | YES | Set TRUE by claim_qr RPC |
| used_by | uuid | Claimer | backend | admin audit | active | user uuid | NO | FK → users.id |
| used_at | timestamptz | Claim timestamp | backend | admin audit | active | ISO string | NO | — |
| expires_at | timestamptz | Expiry date | backend | future use | active | ISO string | NO | — |

**Source table:** `public.qr_master`

### QR Security (PIN)

| Field | Type | Meaning | Required |
|---|---|---|---|
| qr_code | text | FK → qr_master.code | YES |
| pin | text | 6-digit PIN (`^[0-9]{6}$`) | YES |
| failed_attempt_count | integer | Wrong PIN counter | YES |
| locked_until | timestamptz | Lockout expiry | NO |

**Source table:** `public.qr_security`
**⚠️ NEVER read PIN directly from frontend. Only via `preview_qr_with_pin` RPC.**

### QR Merchant Mapping

| Field | Type | Meaning | Required |
|---|---|---|---|
| qr_code | text | FK → qr_master.code | YES |
| merchant_id | uuid | FK → merchants.id | YES |
| campaign_id | uuid | FK → campaigns.id | NO |
| token_reward | integer | Tokens earned on claim | YES (default 1) |
| stamp_reward | integer | Always 1 | YES (CHECK = 1) |
| status | text | `active` \| `inactive` | YES |

**Source table:** `public.qr_merchant_mapping`
**⚠️ NOTE:** `token_reward` here is the per-code token value. Final tokens = `token_reward × tier_multiplier`.

---

## 1.6 CAMPAIGN

| Field | Type | Meaning | Owner | Used By | Status | Example | Required | Relationship |
|---|---|---|---|---|---|---|---|---|
| id | uuid | PK | backend | campaign_entries, analytics | active | uuid | YES | — |
| title | text | Campaign name | admin | consumer + admin | active | `Win an iPhone` | YES | — |
| description | text | Details | admin | consumer detail | active | `...` | NO | — |
| banner_url | text | Header image URL | admin | consumer + admin | active | `https://...` | NO | storage: campaigns |
| merchant_id | uuid | Sponsoring merchant | admin | admin display | active | merchant uuid | NO | FK → merchants.id |
| prize_id | uuid | Linked prize | admin | consumer + admin | active | prize uuid | NO | FK → prizes.id (nullable since mig 020) |
| start_date | timestamptz | Campaign open | admin | filtering | active | ISO string | YES | — |
| end_date | timestamptz | Campaign close | admin | consumer countdown | active | ISO string | YES | > start_date |
| draw_date | timestamptz | Winner drawn | admin | admin draw UI | active | ISO string | YES | ≥ end_date |
| status | text | Lifecycle state | admin | consumer filter | active | `active` | YES | draft/active/completed/cancelled |
| max_tickets_per_user | integer | Entry cap per user | admin | enter_campaign RPC | active | `5` | YES | > 0 |
| winner_user_id | uuid | Drawn winner | backend | admin result | active | user uuid | NO | Set by draw_campaign_winner RPC |

**Source table:** `public.campaigns`

---

## 1.7 CAMPAIGN ENTRY (Ticket Use)

| Field | Type | Meaning | Owner | Used By | Status | Example | Required | Relationship |
|---|---|---|---|---|---|---|---|---|
| id | uuid | PK | backend | — | active | uuid | YES | — |
| campaign_id | uuid | Which campaign | backend | entry count query | active | campaign uuid | YES | FK → campaigns.id |
| user_id | uuid | Entrant | backend | entry count query | active | user uuid | YES | FK → users.id |
| tickets_used | integer | Tickets spent in this row | backend | total calc | active | `2` | YES | > 0 |
| created_at | timestamptz | Entry time | backend | admin | active | ISO string | YES | auto |

**Source table:** `public.campaign_entries`
**⚠️ IMPORTANT:** Multiple rows per user per campaign are allowed. `SUM(tickets_used)` across all rows = total entries. Max is `campaigns.max_tickets_per_user`.

---

## 1.8 PRIZE

| Field | Type | Meaning | Owner | Used By | Status | Example | Required | Relationship |
|---|---|---|---|---|---|---|---|---|
| id | uuid | PK | backend | campaigns | active | uuid | YES | 1:N campaigns (via prize_id) |
| name | text | Prize name | admin | consumer campaigns | active | `iPhone 16 Pro` | YES | — |
| description | text | Details | admin | consumer campaigns | active | `...` | NO | — |
| image_url | text | Prize photo | admin | consumer campaigns | active | `https://...` | NO | storage: prizes |
| category | text | Prize type | admin | admin filtering | active | `electronics` | YES | — |
| value | numeric | Monetary value (MYR) | admin | admin analytics | active | `4999.00` | YES | ≥ 0 |
| stock_total | integer | Total allocated | admin | admin tracking | active | `1` | YES | ≥ 0 |
| stock_remaining | integer | Available stock | backend | entry gate | active | `1` | YES | ≤ stock_total |
| is_active | boolean | Visible/usable | admin | consumer display | active | `true` | YES | — |

**Source table:** `public.prizes`
**⚠️ NOTE:** Prizes are campaign prizes (physical goods). NOT the same as `reward_catalog` items.

---

## 1.9 MISSION

| Field | Type | Meaning | Owner | Used By | Status | Example | Required | Relationship |
|---|---|---|---|---|---|---|---|---|
| id | uuid | PK | backend | mission_progress | active | uuid | YES | — |
| title | text | Display name | admin | consumer missions | active | `Scan 3 QR Codes` | YES | — |
| description | text | Details | admin | consumer missions | active | `...` | NO | — |
| type | text | Reset cadence | admin | mission engine | active | `daily` | YES | daily/weekly/referral/campaign/partner |
| action_type | text | What user must do | admin | mission engine | active | `scan_qr` | YES | scan_qr/spin_wheel/refer_user/enter_campaign/partner_visit |
| action_count | integer | How many times | admin | mission engine | active | `3` | YES | > 0 |
| reward_type | text | Currency awarded | admin | consumer missions | active | `tokens` | YES | points/tokens/tickets |
| reward_amount | integer | Amount awarded | admin | consumer missions | active | `2` | YES | > 0 |
| is_active | boolean | Currently running | admin | consumer filter | active | `true` | YES | — |
| is_repeatable | boolean | Can repeat after completion | admin | mission engine | active | `false` | YES | Added migration 030 |
| campaign_id | uuid | Linked campaign | admin | campaign missions | active | campaign uuid | NO | FK → campaigns.id |
| reset_strategy | text | How progress resets | admin | mission engine | active | `daily` | NO | Added migration 030 |
| valid_from | timestamptz | Active start | admin | date gating | active | ISO string | NO | — |
| valid_until | timestamptz | Active end | admin | date gating | active | ISO string | NO | — |
| image_url | text | Mission banner | admin | consumer missions | active | `https://...` | NO | Added migration 030, storage: missions |

**Source table:** `public.missions`

---

## 1.10 MISSION PROGRESS

| Field | Type | Meaning | Required |
|---|---|---|---|
| mission_id | uuid | FK → missions.id | YES |
| user_id | uuid | FK → users.id | YES |
| progress | integer | Current action count | YES |
| completed | boolean | Mission done flag | YES |
| completed_at | timestamptz | When completed | NO |
| period_key | text | `YYYY-MM-DD` (daily) or `YYYY-WXX` (weekly) or NULL (one-time) | NO |

**Source table:** `public.mission_progress`

---

## 1.11 SPIN SEGMENT

| Field | Type | Meaning | Owner | Status | Required |
|---|---|---|---|---|---|
| id | uuid | PK | backend | active | YES |
| label | text | Display text on wheel | admin | active | YES |
| reward_type | text | `points`/`tokens`/`tickets` | admin | active | YES |
| reward_amount | integer | Amount won | admin | active | YES |
| weight | integer | Probability weight (relative) | admin | active | YES |
| color | text | Hex color for segment | admin | active | NO (default `#9A4EF9`, added migration 024) |
| is_active | boolean | Show on wheel | admin | active | YES |

**Source table:** `public.spin_segments`
**Spin cost:** Always 1 token per spin (hardcoded in `spin_wheel` RPC).

---

## 1.12 SPIN HISTORY

| Field | Type | Meaning | Required |
|---|---|---|---|
| user_id | uuid | FK → users.id | YES |
| tokens_spent | integer | Always 1 | YES |
| reward_type | text | What was won | YES |
| reward_amount | integer | How much was won | YES |
| spun_at | timestamptz | When | YES |

**Source table:** `public.spin_history`

---

## 1.13 SPONSORED ADS

| Field | Type | Meaning | Owner | Status | Required |
|---|---|---|---|---|---|
| id | uuid | PK | backend | active | YES |
| merchant_id | uuid | FK → merchants.id | admin | active | NO |
| title | text | Ad headline | admin | active | YES |
| subtitle | text | Ad subtext | admin | active | NO |
| banner_url | text | Full-width image | admin | active | NO |
| logo_url | text | Small brand logo | admin | active | NO |
| cta_text | text | Button label | admin | active | YES (default `Visit Now`) |
| cta_url | text | Button destination | admin | active | NO |
| bg_color_from | text | Gradient start hex | admin | active | YES (default `#FEBF46`) |
| bg_color_to | text | Gradient end hex | admin | active | YES (default `#F59E0B`) |
| display_order | integer | Sort order | admin | active | YES (default 0) |
| is_active | boolean | Show on consumer | admin | active | YES |

**Source table:** `public.sponsored_ads`
**Display rule:** Full-opacity `banner_url` image is BOTTOM layer. Tinted gradient overlay is MIDDLE layer. Text content is TOP layer (z-10).

---

## 1.14 REWARD CATALOG

| Field | Type | Meaning | Owner | Status | Required |
|---|---|---|---|---|---|
| id | uuid | PK | backend | active | YES |
| name | text | Reward name | admin | active | YES |
| description | text | Details | admin | active | NO |
| image_url | text | Item photo | admin | active | NO |
| category | text | `voucher`/`cash`/`gift`/`experience` | admin | active | YES (default `voucher`) |
| points_required | integer | Cost in points | admin | active | YES |
| stock_total | integer | Total allocated | admin | active | YES |
| stock_remaining | integer | Remaining stock | backend | active | YES |
| is_active | boolean | Show to consumer | admin | active | YES |

**Source table:** `public.reward_catalog`
**⚠️ NOTE:** Reward catalog items use `points`. Campaign prizes use `prizes` table (different thing entirely).

---

## 1.15 REWARD REDEMPTION

| Field | Type | Meaning | Owner | Status | Required |
|---|---|---|---|---|---|
| id | uuid | PK | backend | active | YES |
| user_id | uuid | FK → wallet.user_id | backend | active | YES |
| reward_id | uuid | FK → reward_catalog.id | backend | active | YES |
| points_spent | integer | Points deducted | backend | active | YES |
| status | text | `pending`/`fulfilled`/`cancelled` | backend | active | YES |
| redeemed_at | timestamptz | When redeemed | backend | active | YES |

**Source table:** `public.reward_redemptions` (added migration 031)

---

## 1.16 REFERRAL

| Field | Type | Meaning | Owner | Status | Required |
|---|---|---|---|---|---|
| id | uuid | PK | backend | active | YES |
| referrer_id | uuid | FK → users.id (who shared) | backend | active | YES |
| referred_user_id | uuid | FK → users.id (who joined) | backend | active | YES |
| referral_code | text | Code used | backend | active | YES |
| status | text | `pending`/`rewarded`/`expired` | backend | active | YES |
| referrer_rewarded | boolean | Bonus given to referrer | backend | active | YES |
| new_user_rewarded | boolean | Bonus given to new user | backend | active | YES |

**Source table:** `public.referrals`

---

## 1.17 CLAIM HISTORY

| Field | Type | Meaning | Owner | Status | Required |
|---|---|---|---|---|---|
| id | uuid | PK | backend | active | YES |
| user_id | uuid | Claimer | backend | active | YES |
| qr_id | uuid | FK → qr_master.id | backend | active | YES |
| merchant_id | uuid | Merchant at time of claim | backend | active | NO |
| location_id | uuid | Outlet at time of claim | backend | active | NO |
| campaign_id | uuid | Campaign if linked | backend | active | NO |
| tokens_earned | integer | Final tokens credited | backend | active | YES |
| stamps_earned | integer | Always 1 | backend | active | YES |
| tier_multiplier | numeric | Multiplier applied | backend | active | YES |
| claimed_at | timestamptz | When claimed | backend | active | YES |

**Source table:** `public.claim_history`
**⚠️ Immutable audit log. No client writes. INSERT is non-fatal in claim_qr (migration 031).**

---

## 1.18 ANALYTICS

| Field | Type | Meaning | Owner | Allowed event_types |
|---|---|---|---|---|
| id | uuid | PK | backend | — |
| event_type | text | Event category | backend | `qr_claim`, `spin`, `mission_complete`, `campaign_entry`, `referral`, `login` |
| user_id | uuid | Actor | backend | — |
| metadata | jsonb | Event-specific data | backend | — |
| created_at | timestamptz | When | backend | — |

**Source table:** `public.analytics`
**⚠️ CRITICAL MISMATCH:** `reward_redeem` event type is NOT in the CHECK constraint. Added in migration 031 but will silently fail (wrapped in EXCEPTION). See [Mismatch Report #5](#mismatch-5-analytics-event_type-constraint-gap).

---

## 1.19 TIER SYSTEM

| Tier | Name | Trigger (total_stamps) | Effect |
|---|---|---|---|
| 0 | `rookie` | 0 stamps | Multiplier 1.0x |
| 1 | `scout` | 10 stamps | Multiplier 1.0x (MVP) |
| 2 | `captain` | 30 stamps | Multiplier 1.0x (MVP) |
| 3 | `elite` | 100 stamps | Multiplier 1.0x (MVP) |

**Source:** `public.users.tier` (string) + `public.users.total_stamps` (integer)
**NOTE:** In MVP, all tiers have 1.0x multiplier. Multiplier only escalates in post-MVP.

---

## 1.20 TOKEN / STAMP / POINT / TICKET — Currency Summary

| Currency | Field | Source Table | Earned By | Spent On | Unit |
|---|---|---|---|---|---|
| **tokens** | `wallet.tokens` | wallet | QR scan (`claim_qr`), spin win | Spin wheel (1 per spin) | integer |
| **stamps** | `wallet.stamps` | wallet | QR scan (always +1) | Nothing (cosmetic) | integer |
| **points** | `wallet.points` | wallet | Missions, spin win | Reward catalog redemption | integer |
| **tickets** | `wallet.tickets` | wallet | Referrals, missions, welcome gift | Campaign entry | integer |

---

---

# 2. SOURCE OF TRUTH TABLE

| Business Object | Source of Truth | Consumer Reads? | Admin Writes? | API / RPC | Notes |
|---|---|---|---|---|---|
| **User token balance** | `wallet.tokens` | YES via `getWallet()` | NO | `getWallet(userId)` | NEVER compute frontend |
| **User stamp balance** | `wallet.stamps` | YES via `getWallet()` | NO | `getWallet(userId)` | Also mirrored in `users.total_stamps` |
| **User point balance** | `wallet.points` | YES via `getWallet()` | NO | `getWallet(userId)` | NEVER compute frontend |
| **User ticket balance** | `wallet.tickets` | YES via `getWallet()` | NO | `getWallet(userId)` | NEVER compute frontend |
| **User tier** | `users.tier` | YES via profile | admin can write | `public.users.tier` | Only changed by tier-upgrade RPC (post-MVP) |
| **Campaign entries** | `campaign_entries` (SUM tickets_used) | YES via `getUserCampaignEntries()` | NO | `getUserCampaignEntries(userId)` | Multiple rows per user per campaign |
| **Spin reward** | `spin_wheel` RPC result | YES — real-time result | NO | `spinWheel(userId)` | Cost = 1 token, returns `reward_type` + `reward_amount` |
| **QR claim reward** | `claim_qr` RPC result | YES — real-time result | NO | `claimQR(userId, qrCode, pin)` | tokens = `token_reward × tier_multiplier` |
| **QR preview** | `preview_qr_with_pin` RPC | YES (anon + authed) | NO | `previewQR(qrCode, pin)` | Read-only, does NOT claim |
| **Merchant/Partner data** | `merchants` table | YES via `listMerchants()` | YES (admin) | `listMerchants()` | "Partner" = "Merchant" |
| **Partner logo** | `merchants.logo_url` | YES | YES (admin) | stored in `merchant-media` bucket | NEVER hardcode fallback color only |
| **Campaign banner** | `campaigns.banner_url` | YES via `listActiveCampaigns()` | YES (admin) | stored in `campaigns` bucket | Was missing from SELECT — fixed mig 031 |
| **Campaign prize** | `campaigns.prize_id → prizes.*` | YES via `prizes(id, name...)` join | YES (admin) | nested select from campaigns | Single prize per campaign (1:1) |
| **Sponsored ads** | `sponsored_ads` table | YES via `listSponsoredAds()` | YES (admin) | `listSponsoredAds()` | Ordered by `display_order` |
| **Prize stock** | `prizes.stock_remaining` | YES (read-only) | YES (admin) | `prizes` table | Decremented by `enter_campaign` RPC |
| **Reward inventory** | `reward_catalog.stock_remaining` | YES | YES (admin) | `reward_catalog` table | Decremented by `redeem_reward` RPC |
| **Reward status (redeemed)** | `reward_redemptions` table | YES (own rows only) | admin all | `redeem_reward(userId, rewardId)` | Added migration 031 |
| **QR used/expired** | `qr_master.is_used` | NO (protected) | YES (view only) | claim_qr sets is_used=TRUE | Consumer never reads directly |
| **Referral count** | `referrals` table | NO (not yet consumer-exposed) | YES | admin only | future consumer feature |
| **Wallet balance** | `wallet.*` | YES via getWallet() | NO | RPC-managed | ALL 4 currencies together |
| **Mission progress** | `mission_progress.progress` | YES via `getUserMissions()` | NO | `missions.ts` | Per-user, per-period |
| **Mission completion** | `mission_progress.completed` | YES | NO | `missions.ts` | Set by `complete_mission` RPC |
| **Analytics/events** | `analytics` table | NO (Notifications uses it as feed) | NO | `getUserNotifications()` | Feed for notification display |
| **Scan history** | `scan_history` (Edge Function) | NO direct | NO | `recordScanHistory()` | Fire-and-forget analytics |

---

---

# 3. VARIABLE STANDARDIZATION AUDIT

## 3.1 Ticket Variables

| Old Name(s) Found | Location | Standard Name | Action |
|---|---|---|---|
| `tickets_used` | `campaign_entries.tickets_used` (DB), `UserCampaignEntry.tickets_used` (TS), `enter_campaign` RPC param | **`tickets_used`** | ✅ CORRECT — keep |
| `p_tickets` | `enter_campaign` RPC parameter | **`p_tickets`** | ✅ CORRECT — keep |
| `ticketsToUse` | `Campaigns.tsx` state variable | **`ticketsToUse`** | ✅ OK (component-local) |
| `max_tickets_per_user` | `campaigns` table, `AdminCampaignUpsertParams`, `Campaign` interface | **`max_tickets_per_user`** | ✅ CORRECT |
| `maxCanEnter` | `Campaigns.tsx` computed | **`maxCanEnter`** | ✅ OK (component-local) |
| `myEntries` | `Campaigns.tsx` state | **`myEntries`** | ✅ OK (component-local) |
| `campaign_ticket` | NOT FOUND in codebase | — | ✅ NOT USED |

**Standard:** `tickets_used` in DB/API. `ticketsToUse` in component state. `max_tickets_per_user` for the cap.

---

## 3.2 Reward Variables

| Old Name(s) Found | Location | Standard Name | Action |
|---|---|---|---|
| `token_reward` | `qr_merchant_mapping.token_reward`, `QRPreviewResult.token_reward`, `qr.ts` preview result, scan_history | **`token_reward`** | ✅ CORRECT — per-code config value |
| `tokens_earned` | `QRClaimResult.tokens_earned`, `claim_qr` RPC return, `claim_history.tokens_earned` | **`tokens_earned`** | ✅ CORRECT — actual credited amount |
| `stamp_reward` | `qr_merchant_mapping.stamp_reward` (always 1), `QRPreviewResult.stamp_reward` | **`stamp_reward`** | ✅ CORRECT |
| `stamps_earned` | `QRClaimResult.stamps_earned`, `claim_history.stamps_earned` (always 1) | **`stamps_earned`** | ✅ CORRECT |
| `reward_type` | `spin_segments.reward_type`, `spin_history.reward_type`, `missions.reward_type`, `SpinResult.reward_type`, `SpinHistoryEntry.reward_type` | **`reward_type`** | ✅ CORRECT |
| `reward_amount` | `spin_segments.reward_amount`, `missions.reward_amount`, `SpinResult.reward_amount` | **`reward_amount`** | ✅ CORRECT |
| `points_required` | `reward_catalog.points_required` | **`points_required`** | ✅ CORRECT — for catalog redemption |
| `points_spent` | `reward_redemptions.points_spent`, `RedeemRewardResult.points_spent` | **`points_spent`** | ✅ CORRECT |

**Standard:** `token_reward` = configured per-code reward. `tokens_earned` = actual credited (after multiplier). NEVER mix these.

---

## 3.3 Campaign ID Variables

| Old Name(s) Found | Location | Standard Name | Action |
|---|---|---|---|
| `campaign_id` | DB columns everywhere | **`campaign_id`** | ✅ CORRECT |
| `campaignId` | TypeScript function args (`getCampaign(campaignId)`, `enterCampaign(userId, campaignId, tickets)`) | **`campaignId`** | ✅ OK (camelCase in TS) |
| `p_campaign_id` | RPC parameters (`enter_campaign`, `draw_campaign_winner`) | **`p_campaign_id`** | ✅ CORRECT |

---

## 3.4 User ID Variables

| Context | Name Used | Standard | Status |
|---|---|---|---|
| DB column | `user_id` | **`user_id`** | ✅ |
| TypeScript function arg | `userId` | **`userId`** | ✅ |
| RPC parameter | `p_user_id` | **`p_user_id`** | ✅ |
| Auth context | `user.id` | **`user.id`** | ✅ |
| Wallet type (TS) | `userId` (camelCase mapping of `user_id`) | **`userId`** | ✅ |

---

## 3.5 QR Code Variables

| Context | Name Used | Standard | Status |
|---|---|---|---|
| DB column | `code` (in `qr_master`) | **`code`** | ✅ |
| URL param | `:serial` (in `/q/:serial`) | **`serial`** | ✅ |
| TypeScript variable | `qrCode`, `qrSerial` | **`qrCode`** in ScanFlow, **`qrSerial`** in QRDeepLink | ⚠️ INCONSISTENT |
| Service function arg | `qrCode` in `previewQR(qrCode, pin)` / `claimQR(userId, qrCode, pin)` | **`qrCode`** | ✅ |
| RPC parameter | `p_qr_code` | **`p_qr_code`** | ✅ |
| Format | `DABO-[0-9]+` | **`DABO-XXXXXX`** | ✅ |

**⚠️ ACTION NEEDED:** `qrSerial` in `QRDeepLink.tsx` and `qrCode` in `ScanFlow.tsx` refer to the same thing. Standardize to `qrCode` everywhere in TypeScript.

---

## 3.6 Analytics Event Types

| Event Type (DB) | Used In | Notifications.tsx Handles? | Notes |
|---|---|---|---|
| `qr_claim` | `claim_qr` RPC (mig 031) | ✅ Yes (`case 'qr_claim': case 'claim':`) | — |
| `spin` | `spin_wheel` RPC | ✅ Yes | — |
| `mission_complete` | `complete_mission` RPC | ❌ No — handled as `'mission'` | ⚠️ MISMATCH |
| `campaign_entry` | `enter_campaign` RPC | ✅ Yes | — |
| `referral` | referral trigger | ✅ Yes | — |
| `login` | `register_new_user` | ❌ Not handled | Expected, not shown |
| `reward_redeem` | `redeem_reward` RPC (mig 031) | ❌ Not handled | ⚠️ Also violates CHECK constraint |
| `claim` | Old code only | ✅ Fallback in Notifications | Legacy alias — should become `qr_claim` |
| `mission` | NOT a valid DB event type | ✅ Handled in Notifications | ⚠️ MISMATCH — DB stores `mission_complete` |

---

## 3.7 Wallet Field Naming (DB vs TypeScript)

| DB Column | TypeScript (Wallet interface in @dabo/types) | Status |
|---|---|---|
| `user_id` | `userId` | ✅ Mapped in `getWallet()` |
| `points` | `points` | ✅ |
| `tokens` | `tokens` | ✅ |
| `tickets` | `tickets` | ✅ |
| `stamps` | `stamps` | ✅ |
| `updated_at` | `updatedAt` | ✅ Mapped |

---

## 3.8 Image URL Variable Names

| Entity | DB Column | TypeScript Field | Storage Bucket | Status |
|---|---|---|---|---|
| Merchant logo | `merchants.logo_url` | `logo_url` | `merchant-media` | ✅ |
| Campaign banner | `campaigns.banner_url` | `banner_url` | `campaigns` | ✅ |
| Sponsored ad banner | `sponsored_ads.banner_url` | `banner_url` | `ads` | ✅ |
| Sponsored ad logo | `sponsored_ads.logo_url` | `logo_url` | `ads` | ✅ |
| Prize image | `prizes.image_url` | `image_url` | `prizes` | ✅ |
| Reward catalog image | `reward_catalog.image_url` | `image_url` | `rewards` | ✅ |
| Mission image | `missions.image_url` | `image_url` | `missions` | ✅ |
| User avatar | `users.avatar_url` | `avatar_url` | `user-avatars` | ✅ |

---

---

# 4. SCHEMA MAP

## 4.1 QR Claim Flow

```
Consumer Screen: ScanFlow.tsx / QRDeepLink.tsx
        │
        ├── STEP 1: Validate PIN (non-destructive)
        │   └── previewQR(qrCode, pin)
        │       └── supabase.rpc('preview_qr_with_pin', { p_qr_code, p_pin })
        │           └── Function: public.preview_qr_with_pin(text, text)
        │               ├── SELECT qr_master WHERE code = p_qr_code
        │               ├── SELECT qr_security WHERE qr_code = p_qr_code
        │               ├── SELECT qr_merchant_mapping WHERE qr_code = p_qr_code
        │               └── Returns: result, token_reward, stamp_reward, merchant_name, campaign_title
        │               GRANT: anon + authenticated
        │
        └── STEP 2: Claim (destructive, auth required)
            └── claimQR(userId, qrCode, pin)
                └── supabase.rpc('claim_qr', { p_user_id, p_qr_code, p_pin })
                    └── Function: public.claim_qr(uuid, text, text) — Migration 031
                        ├── AUTH CHECK: p_user_id = auth.uid() [throws 'unauthorized']
                        ├── SELECT qr_master FOR UPDATE (lock row)
                        ├── SELECT qr_security
                        ├── PIN validation (increments failed_attempt_count)
                        ├── SELECT qr_merchant_mapping
                        ├── get_tier_multiplier(p_user_id)
                        ├── UPDATE qr_master SET is_used=TRUE
                        ├── INSERT wallet ON CONFLICT DO NOTHING (safety net)
                        ├── UPDATE wallet SET tokens+=, stamps+=
                        ├── UPDATE users SET total_stamps+=   [EXCEPTION → NULL]
                        ├── INSERT claim_history               [EXCEPTION → NULL]
                        ├── INSERT analytics (qr_claim)        [EXCEPTION → NULL]
                        ├── increment_mission_progress(scan_qr) [EXCEPTION → NULL]
                        └── Returns: result='claimed', tokens_earned, stamps_earned
                        GRANT: authenticated only
```

**Tables touched:** `qr_master`, `qr_security`, `qr_merchant_mapping`, `wallet`, `users`, `claim_history`, `analytics`, `mission_progress`

---

## 4.2 Spin Flow

```
Consumer Screen: Game.tsx
        │
        └── spinWheel(userId)
            └── supabase.rpc('spin_wheel', { p_user_id })
                └── Function: public.spin_wheel(uuid) — Migration 027
                    ├── AUTH CHECK: p_user_id = auth.uid()
                    ├── _debit_wallet(p_user_id, 'tokens', 1)
                    │   ├── SELECT wallet FOR UPDATE
                    │   ├── IF no wallet row → RAISE 'wallet_not_found'
                    │   ├── IF tokens < 1 → returns FALSE → 'insufficient_tokens'
                    │   └── UPDATE wallet SET tokens -= 1
                    ├── SELECT SUM(weight) FROM spin_segments WHERE is_active=TRUE
                    ├── IF sum=0 → _credit_wallet(tokens, 1) → return 'no_active_spin_segments'
                    ├── Weighted random selection across spin_segments
                    ├── _credit_wallet(p_user_id, reward_type, reward_amount)
                    ├── INSERT spin_history
                    ├── INSERT analytics (spin)
                    └── increment_mission_progress(spin_wheel) [EXCEPTION → NULL]
                    Returns: result='spun', reward_type, reward_amount, segment_label
                    GRANT: authenticated only

Game.tsx Result Handling:
    'success'              → show wheel animation + reward
    'insufficient_tokens'  → "Not enough tokens to spin."
    'no_segments'          → "No prizes configured yet."
    catch(error)           → "Spin failed. Try again."
```

**Tables touched:** `wallet`, `spin_segments`, `spin_history`, `analytics`, `mission_progress`

---

## 4.3 Campaign Entry Flow

```
Consumer Screen: Campaigns.tsx (CampaignDetail)
        │
        ├── Load: getCampaign(campaignId)
        │   └── supabase.from('campaigns').select('..., prizes(id, name, ...)')
        │       Tables: campaigns + prizes (join via prize_id)
        │
        ├── Load: getWallet(userId)
        │   └── supabase.from('wallet').select('...')
        │       Table: wallet
        │
        ├── Load: getUserCampaignEntries(userId)
        │   └── supabase.from('campaign_entries').select('campaign_id, tickets_used, created_at')
        │       Table: campaign_entries (all rows for user)
        │
        └── Enter: enterCampaign(userId, campaignId, tickets)
            └── supabase.rpc('enter_campaign', { p_user_id, p_campaign_id, p_tickets })
                └── Function: public.enter_campaign — Migration 026
                    ├── AUTH CHECK
                    ├── SELECT campaigns FOR UPDATE
                    ├── Check status=active, end_date > now()
                    ├── SELECT SUM(tickets_used) FROM campaign_entries (user's total)
                    ├── Check tickets_used + p_tickets ≤ max_tickets_per_user
                    ├── UPDATE wallet SET tickets -= p_tickets
                    ├── INSERT campaign_entries (campaign_id, user_id, tickets_used=p_tickets)
                    ├── INSERT analytics (campaign_entry)
                    └── UPDATE prizes SET stock_remaining -= 1
                    Returns: result, tickets_used, tickets_remaining, total_entered
```

**Tables touched:** `campaigns`, `prizes`, `wallet`, `campaign_entries`, `analytics`

---

## 4.4 Reward Redemption Flow

```
Consumer Screen: Rewards.tsx
        │
        ├── Load: listRewardCatalog()
        │   └── supabase.from('reward_catalog').select('...')
        │       Table: reward_catalog WHERE is_active=TRUE
        │
        ├── Load: getWallet(userId)
        │   └── wallet.points (for affordability check)
        │
        └── Redeem: redeemReward(userId, rewardId)
            └── supabase.rpc('redeem_reward', { p_user_id, p_reward_id })
                └── Function: public.redeem_reward(uuid, uuid) — Migration 031
                    ├── AUTH CHECK
                    ├── SELECT reward_catalog FOR UPDATE (check is_active, stock)
                    ├── INSERT wallet ON CONFLICT DO NOTHING
                    ├── SELECT wallet.points FOR UPDATE
                    ├── IF points < points_required → 'insufficient_points'
                    ├── UPDATE wallet SET points -= points_required
                    ├── UPDATE reward_catalog SET stock_remaining -= 1
                    ├── INSERT reward_redemptions
                    ├── INSERT analytics (reward_redeem) [EXCEPTION → NULL]
                    └── Returns: result='redeemed', points_spent, points_left
```

**Tables touched:** `reward_catalog`, `wallet`, `reward_redemptions`, `analytics`

---

## 4.5 Mission Flow

```
Consumer Screen: Mission.tsx
        │
        ├── Load: getUserMissions(userId)
        │   └── supabase.from('missions').select('..., mission_progress!inner(...)')
        │       Tables: missions + mission_progress
        │
        └── Complete: completeMission(userId, missionId)
            └── supabase.rpc('complete_mission', { p_user_id, p_mission_id })
                └── Function: public.complete_mission — Migration 007/016
                    ├── AUTH CHECK
                    ├── SELECT mission (validate active, period)
                    ├── SELECT/UPDATE mission_progress
                    ├── _credit_wallet(reward_type, reward_amount)
                    ├── INSERT analytics (mission_complete)
                    └── Returns: result, reward_type, reward_amount
```

**Tables touched:** `missions`, `mission_progress`, `wallet`, `analytics`

---

## 4.6 Image Upload Flow

```
Admin Screen: AdminMissions.tsx / AdminCampaigns.tsx / AdminPrizes.tsx / etc.
        │
        └── uploadMediaFile(bucket, path, file)
            └── supabase.storage.from(bucket).upload(path, file)
                └── Storage bucket: depends on screen
                    ├── AdminCampaigns  → bucket: 'campaigns'
                    ├── AdminMissions   → bucket: 'missions'
                    ├── AdminPrizes     → bucket: 'prizes'
                    ├── AdminAds        → bucket: 'ads'
                    ├── AdminMerchants  → bucket: 'merchant-media'
                    └── AdminPrizes(rewards) → bucket: 'rewards'
                RLS: authenticated INSERT allowed on all buckets
                Returns: public URL (supabase getPublicUrl)
```

---

## 4.7 Sponsored Ads Display

```
Consumer Screen: Home.tsx
        │
        └── listSponsoredAds()
            └── supabase.from('sponsored_ads').select('...')
                Table: sponsored_ads WHERE is_active=TRUE ORDER BY display_order

Display layers (CORRECT ORDER — fixed migration 031):
    Layer 1 (bottom): banner_url image (full opacity) OR gradient fallback
    Layer 2 (middle): bg_color_from/to gradient with opacity (for text readability)
    Layer 3 (top):    title, subtitle, CTA button (z-10)
```

---

## 4.8 Partner/Merchant Display

```
Consumer Screen: Home.tsx (preview) + Partners.tsx (full list)
        │
        └── listMerchants()
            └── supabase.from('merchants').select('id, name, description, logo_url, address, phone, website, is_active')
                Table: merchants WHERE is_active=TRUE ORDER BY name

Display rule:
    IF merchant.logo_url → <img src={logo_url} />
    ELSE → gradient div with first-letter initial

"Partner" in UI = "merchant" in DB. Same table.
```

---

## 4.9 Referral Flow

```
Consumer: share referral_code (from users.referral_code)
New User: opens /register?ref=CODE
        │
        └── Register.tsx → registerUser({ ..., referredByCode: CODE })
            └── supabase.rpc('register_new_user', { ..., p_referred_by_code: CODE })
                └── Function: public.register_new_user — Migration 012
                    ├── INSERT users
                    ├── INSERT wallet (tickets: 1)
                    ├── INSERT referrals (referrer, referred_user, code)
                    └── Trigger: rewards both parties via wallet credits
```

---

---

# 5. MISMATCH REPORT

## Mismatch #1 — Analytics event_type Constraint vs reward_redeem INSERT

**Severity:** 🔴 HIGH — Functional gap
**File:** `supabase/migrations/20250526000031_fix_claim_qr_wallet_and_missions_rls.sql` line ~301
**DB constraint:** `analytics.event_type CHECK IN ('qr_claim', 'spin', 'mission_complete', 'campaign_entry', 'referral', 'login')`
**Actual insert:** `INSERT INTO analytics (event_type...) VALUES ('reward_redeem', ...)`
**Impact:** The analytics insert for reward redemptions silently fails (wrapped in EXCEPTION). No reward_redeem events are logged.
**Fix needed:** New migration to `ALTER TABLE analytics DROP CONSTRAINT analytics_event_type_check; ALTER TABLE analytics ADD CONSTRAINT analytics_event_type_check CHECK (event_type IN ('qr_claim', 'spin', 'mission_complete', 'campaign_entry', 'referral', 'login', 'reward_redeem'));`

---

## Mismatch #2 — Notifications.tsx uses 'mission' but DB stores 'mission_complete'

**Severity:** 🟡 MEDIUM — Notification shows wrong entries
**Files:** `apps/consumer-web/src/pages/Notifications.tsx` line 38 (`case 'mission':`) and `TransactionHistory.tsx` line 37 (`case 'mission':`)
**DB value:** `analytics.event_type = 'mission_complete'`
**Frontend expects:** `'mission'`
**Impact:** Mission completion notifications never match → "Mission Completed" never shown in notifications feed.
**Fix needed:** Change `case 'mission':` to `case 'mission_complete':` in both files.

---

## Mismatch #3 — QR variable naming inconsistency (qrCode vs qrSerial)

**Severity:** 🟡 MEDIUM — Readability and future confusion
**Files:** `ScanFlow.tsx` uses `qrCode`; `QRDeepLink.tsx` uses `qrSerial`
**Both refer to:** The same DABO-XXXXXX formatted string
**Impact:** No runtime bug, but violates DRY principle and causes confusion.
**Fix needed:** Standardize to `qrCode` in `QRDeepLink.tsx` (the URL param is `:serial` by convention, but the variable can be `qrCode`).

---

## Mismatch #4 — campaigns.prize_id is 1:1 but consumer expects array

**Severity:** 🟡 MEDIUM — UI vs schema mismatch
**DB schema:** `campaigns.prize_id` = single FK to `prizes.id` (nullable)
**Consumer query:** `prizes(id, name, description, stock_remaining)` — Supabase traverses FK, returns SINGLE object as array-compatible
**Consumer UI:** `campaign.prizes?.[0]?.name` — accesses first element
**Impact:** Only one prize per campaign. UI cannot show multiple prizes.
**Current state:** Works for single prize. Multi-prize requires a `campaign_prizes` junction table (not yet implemented).
**Fix needed:** Decide architecture — keep 1:1 and update UI, OR add `campaign_prizes` table for many-to-many.

---

## Mismatch #5 — Analytics constraint gap for 'reward_redeem'

*(Same as Mismatch #1 — listed separately for completeness)*
See Mismatch #1.

---

## Mismatch #6 — SpinSegment id type: integer in service, uuid in DB

**Severity:** 🟡 MEDIUM — Type mismatch
**DB schema:** `spin_segments.id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
**Service type:** `SpinSegment.id: number` (in `spin.ts` line 3)
**Impact:** The `id` field is never used in spin flow (segments are not referenced by ID), so no runtime error. But the type is wrong.
**Fix needed:** Change `id: number` to `id: string` in `SpinSegment` interface.

---

## Mismatch #7 — Register.tsx did not check registerUser() error (now fixed)

**Severity:** ✅ FIXED in current session
**Was:** `await registerUser(...)` — error return discarded, user silently sent home with no wallet/users row.
**Now:** `const { error: regError } = await registerUser(...); if (regError) { setError(...); return; }`

---

## Mismatch #8 — claim_history INSERT blocked if no public.users row (now fixed)

**Severity:** ✅ FIXED in migration 031
**Was:** `INSERT INTO claim_history(user_id, ...)` would throw FK violation if no `public.users` row
**Now:** Wrapped in `BEGIN/EXCEPTION` — non-fatal, claim succeeds regardless.

---

## Mismatch #9 — Missions storage bucket had no RLS policies (now fixed)

**Severity:** ✅ FIXED in migration 031
**Was:** `missions` bucket created (migration 030) with no `storage.objects` policies → "new row violates row-level security"
**Now:** `public_read_missions`, `auth_insert_missions`, `auth_update_missions`, `auth_delete_missions` added.

---

## Mismatch #10 — Campaign banner_url missing from service SELECT (now fixed)

**Severity:** ✅ FIXED in current session
**Was:** `listAdminCampaigns()` and `listActiveCampaigns()` did not SELECT `banner_url`
**Now:** Both queries include `banner_url` in SELECT.

---

## Mismatch #11 — AdminCampaign openEdit() hardcoded empty strings (now fixed)

**Severity:** ✅ FIXED in current session
**Was:** `banner_url: ''`, `prize_id: ''`, `merchant_id: ''` in `openEdit()` — overwrote real values on save
**Now:** Hydrated from loaded campaign data: `c.banner_url ?? ''`, `c.prize_id ?? ''`, `c.merchant_id ?? ''`

---

## Mismatch #12 — enter_campaign result codes: mismatch between RPC and frontend

**Severity:** 🟡 MEDIUM — Some error paths not shown
**RPC returns (migration 026):** `entered`, `insufficient_tickets`, `campaign_not_active`, `ticket_cap_exceeded`, `campaign_not_found`
**Frontend handles:** `entered` ✅, `insufficient_tickets` ✅, `campaign_expired` ❌ (wrong), `campaign_not_active` ✅, `ticket_cap_exceeded` ✅ (labeled `max_tickets_reached` in some versions)
**Impact:** `campaign_expired` from frontend vs `campaign_not_active` from RPC — may miss "campaign ended" error path.
**Fix needed:** Audit enter_campaign RPC exact result codes vs Campaigns.tsx handling.

---

## Mismatch #13 — Wallet type (TypeScript) uses camelCase but DB is snake_case

**Severity:** ✅ ACCEPTABLE (by design)
**DB columns:** `user_id`, `updated_at`
**TypeScript Wallet interface:** `userId`, `updatedAt`
**Mapping:** Done correctly in `getWallet()` (explicit mapping in return statement)
**Status:** No fix needed — this is intentional and correctly implemented.

---

## Mismatch #14 — analytics 'claim' vs 'qr_claim' in legacy code paths

**Severity:** 🟡 LOW — Legacy alias, not a runtime bug
**Details:** Some older code paths (now unused) used `'claim'` as event_type. The DB constraint only allows `'qr_claim'`. The `Notifications.tsx` handles both with `case 'qr_claim': case 'claim':` — the fallthrough is fine for display, but `'claim'` would fail the CHECK constraint if ever inserted.
**Fix needed:** Remove `case 'claim':` fallthrough — keep only `case 'qr_claim':`. Or keep it as a display-only alias (safe).

---

---

# 6. STORAGE BUCKETS REFERENCE

| Bucket ID | Public? | Max File Size | Allowed Types | Used For | RLS Status | Added In |
|---|---|---|---|---|---|---|
| `campaigns` | YES | 10 MB | jpeg, jpg, png, webp, gif | Campaign banner images | ✅ Full (public_read + auth_insert/update/delete) | Migration 025 |
| `ads` | YES | 10 MB | jpeg, jpg, png, webp, gif | Sponsored ad banners + logos | ✅ Full | Migration 025 |
| `merchant-media` | YES | 10 MB | jpeg, jpg, png, webp, gif | Merchant logos | ✅ Full | Migration 025 |
| `rewards` | YES | 10 MB | jpeg, jpg, png, webp, gif | Reward catalog item images | ✅ Full | Migration 025 |
| `prizes` | YES | 10 MB | jpeg, jpg, png, webp, gif | Campaign prize images | ✅ Full | Migration 025 |
| `user-avatars` | YES | (custom) | (custom) | User profile photos | ✅ Full (user-scoped) | Migration 023 |
| `missions` | YES | 10 MB | (default) | Mission banner images | ✅ Full (added migration 031) | Migration 030 (bucket), 031 (RLS) |

**Admin upload function:** `uploadMediaFile(bucket, path, file)` in `packages/services/src/admin.ts`
**Returns:** Public URL string

---

---

# 7. GITHUB WORKFLOW

## 7.1 Repository
- **Remote:** `https://github.com/aqitaarraf/DaboRewards_MVP_Rebuild.git`
- **Branch strategy:** All fixes on `main` (current — single-dev workflow)

## 7.2 Correct Deploy Workflow

```
1. Make code changes locally
        ↓
2. Build (if consumer or admin changed):
   pnpm --filter consumer-web build
   pnpm --filter admin-dashboard build
        ↓
3. Push migration to Supabase:
   npx supabase db push
        ↓
4. Copy new dist to .vercel/output/static:
   cd apps/consumer-web && rm -rf .vercel/output/static && mkdir -p .vercel/output/static && cp -r dist/* .vercel/output/static/
   cd apps/admin-dashboard && rm -rf .vercel/output/static && mkdir -p .vercel/output/static && cp -r dist/* .vercel/output/static/
        ↓
5. Deploy to Vercel (prebuilt):
   cd apps/consumer-web && npx vercel deploy --prebuilt --prod
   cd apps/admin-dashboard && npx vercel deploy --prebuilt --prod
        ↓
6. Commit and push to GitHub:
   git add -A
   git commit -m "fix: [description]"
   git push origin main
```

## 7.3 URLs
| App | Production URL | Vercel Project |
|---|---|---|
| Consumer | `https://consumer-web-ten.vercel.app` | `consumer-web` |
| Admin | `https://daborewards-admin.vercel.app` | `daborewards-admin` |
| Supabase | Project `klwawbjkhzxotbzkxkve` | `app.supabase.com` |

## 7.4 Current Git State (as of 2025-05-27)
- **1 commit on main:** `277c657 Initial DaboRewards commit`
- **All subsequent work is uncommitted** — needs to be committed and pushed.

---

*End of System Documentation. This document supersedes all in-code comments for schema decisions.*
