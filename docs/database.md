# DaboRewards — Database

**Provider:** Supabase (Postgres)
**Auth:** Supabase Auth (`auth.users` managed by Supabase; `public.users` is our extension row)

---

## Table Dependency Order (migration sequence)

```
1.  users
2.  wallet
3.  merchants
4.  scan_locations
5.  prizes
6.  qr_batches
7.  qr_master
8.  qr_security
9.  campaigns
10. missions
11. claim_history
12. campaign_entries
13. mission_progress
14. spin_segments
15. spin_history
16. analytics
17. reports
18. qr_merchant_mapping
19. system_config
```

---

## Tables

### `users`
Extension row for `auth.users`. Created by `register_new_user` RPC on first login.

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK, FK → `auth.users.id` | |
| `full_name` | `text` | NOT NULL | |
| `phone` | `text` | NOT NULL | Required for consumer OTP auth |
| `email` | `text` | nullable | Optional for consumers; required for admins |
| `avatar_url` | `text` | nullable | Supabase Storage URL |
| `role` | `text` | NOT NULL | `consumer` or `admin` |
| `tier` | `text` | NOT NULL, default `rookie` | MVP: always `rookie` — see Tier System |
| `total_stamps` | `integer` | NOT NULL, default `0` | Lifetime stamp count; incremented by `claim_qr` RPC |
| `current_stamp_progress` | `integer` | NOT NULL, default `0` | Reserved for tier progress bar — not computed in MVP |
| `referral_code` | `text` | UNIQUE | Auto-generated on registration |
| `referred_by` | `uuid` | nullable, FK → `users.id` | |
| `welcome_ticket_claimed` | `boolean` | NOT NULL, default `FALSE` | Set to TRUE after first ticket credit |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

### `wallet`
One row per user. Single source of truth for all balances. Never written from the client — only via RPCs.

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `user_id` | `uuid` | UNIQUE, FK → `users.id` | |
| `points` | `integer` | NOT NULL, default `0` | Earned from spins, missions, campaigns |
| `tokens` | `integer` | NOT NULL, default `0` | Earned from QR claims; spent on spins |
| `tickets` | `integer` | NOT NULL, default `0` | Campaign raffle entries |
| `stamps` | `integer` | NOT NULL, default `0` | 1 per QR claim, always fixed |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

### `merchants`

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `name` | `text` | NOT NULL | |
| `category` | `text` | NOT NULL | |
| `logo_url` | `text` | nullable | Supabase Storage |
| `is_active` | `boolean` | NOT NULL, default `TRUE` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

### `scan_locations`
Physical outlet of a merchant.

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `merchant_id` | `uuid` | FK → `merchants.id` | |
| `name` | `text` | NOT NULL | Outlet name |
| `address` | `text` | NOT NULL | |
| `city` | `text` | NOT NULL | |
| `latitude` | `numeric` | nullable | |
| `longitude` | `numeric` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

### `prizes`

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `name` | `text` | NOT NULL | |
| `description` | `text` | nullable | |
| `image_url` | `text` | nullable | Supabase Storage |
| `category` | `text` | NOT NULL | |
| `value` | `numeric` | NOT NULL | Monetary value |
| `stock_total` | `integer` | NOT NULL | |
| `stock_remaining` | `integer` | NOT NULL | Decremented on campaign draw |
| `is_active` | `boolean` | NOT NULL, default `TRUE` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

### `qr_batches`
Tracks QR generation jobs. One row per admin batch request.

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `size` | `integer` | NOT NULL | 100, 500, 1000, 5000, 10000, 50000, 100000 |
| `generated_by` | `uuid` | FK → `users.id` | Admin user |
| `start_sequence` | `integer` | NOT NULL | First code number in batch |
| `end_sequence` | `integer` | NOT NULL | Last code number in batch |
| `generation_status` | `text` | NOT NULL, default `pending` | `pending` / `generating` / `complete` / `failed` |
| `png_zip_url` | `text` | nullable | Supabase Storage — zip of all PNGs |
| `svg_zip_url` | `text` | nullable | Supabase Storage — zip of all SVGs |
| `csv_url` | `text` | nullable | Supabase Storage |
| `generation_started_at` | `timestamptz` | nullable | |
| `generation_completed_at` | `timestamptz` | nullable | |
| `error_message` | `text` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

### `qr_master`
Global QR code registry. QR codes are neutral — merchant association is in `qr_merchant_mapping`.

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `code` | `text` | UNIQUE | Format: `DABO-000001` |
| `batch_id` | `uuid` | nullable, FK → `qr_batches.id` | |
| `is_used` | `boolean` | NOT NULL, default `FALSE` | |
| `used_by` | `uuid` | nullable, FK → `users.id` | |
| `used_at` | `timestamptz` | nullable | |
| `expires_at` | `timestamptz` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

### `qr_security`
PIN security per QR code. PIN is server-generated and never exposed via client reads.

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `qr_code` | `text` | UNIQUE, FK → `qr_master.code` | |
| `pin` | `text` | NOT NULL | 6-digit zero-padded string; weak PINs rejected at generation |
| `failed_attempt_count` | `integer` | NOT NULL, default `0` | Not reset on success — audit trail |
| `last_attempt_at` | `timestamptz` | nullable | |
| `locked_until` | `timestamptz` | nullable | Set after 5 consecutive failures; cleared on successful PIN |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

**RLS:** Consumers have no direct read access. Validation via RPCs only.

### `qr_merchant_mapping`
Binds a neutral QR code to a merchant, campaign, and reward configuration. Loaded via CSV import.

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `qr_code` | `text` | UNIQUE, FK → `qr_master.code` | |
| `merchant_id` | `uuid` | FK → `merchants.id` | |
| `campaign_id` | `uuid` | nullable, FK → `campaigns.id` | |
| `token_reward` | `integer` | NOT NULL, default `1` | Configurable per mapping |
| `stamp_reward` | `integer` | NOT NULL, CHECK `stamp_reward = 1` | Always 1 — enforced by DB constraint |
| `status` | `text` | NOT NULL, default `active` | `active` or `inactive` |
| `imported_at` | `timestamptz` | NOT NULL, default `now()` | |
| `imported_by` | `uuid` | FK → `users.id` | Admin user who ran the import |

### `campaigns`

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `title` | `text` | NOT NULL | |
| `description` | `text` | nullable | |
| `banner_url` | `text` | nullable | Supabase Storage |
| `merchant_id` | `uuid` | nullable, FK → `merchants.id` | |
| `prize_id` | `uuid` | FK → `prizes.id` | |
| `start_date` | `timestamptz` | NOT NULL | |
| `end_date` | `timestamptz` | NOT NULL | |
| `draw_date` | `timestamptz` | NOT NULL | |
| `status` | `text` | NOT NULL | `draft` / `active` / `completed` / `cancelled` |
| `max_tickets_per_user` | `integer` | NOT NULL | Configurable cap per campaign |
| `winner_user_id` | `uuid` | nullable, FK → `users.id` | Set after draw |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

### `campaign_entries`
Each row is a batch of tickets entered by one user. Multiple rows per user allowed up to `max_tickets_per_user` total.

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `campaign_id` | `uuid` | FK → `campaigns.id` | |
| `user_id` | `uuid` | FK → `users.id` | |
| `tickets_used` | `integer` | NOT NULL | Tickets in this batch |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

**Raffle draw:** `SUM(tickets_used) WHERE campaign_id = X` = total pool.
User probability = their total tickets / pool total.
Cap enforced: `SUM(tickets_used) WHERE user_id = U AND campaign_id = X ≤ max_tickets_per_user`.

### `missions`

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `title` | `text` | NOT NULL | |
| `description` | `text` | nullable | |
| `type` | `text` | NOT NULL | `daily` / `weekly` / `referral` / `campaign` / `partner` |
| `action_type` | `text` | NOT NULL | `scan_qr` / `spin_wheel` / `refer_user` / `enter_campaign` / `partner_visit` |
| `action_count` | `integer` | NOT NULL | Required completions |
| `reward_type` | `text` | NOT NULL | `points` / `tokens` / `tickets` |
| `reward_amount` | `integer` | NOT NULL | |
| `is_active` | `boolean` | NOT NULL, default `TRUE` | |
| `valid_from` | `timestamptz` | nullable | |
| `valid_until` | `timestamptz` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

### `mission_progress`

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `mission_id` | `uuid` | FK → `missions.id` | |
| `user_id` | `uuid` | FK → `users.id` | |
| `progress` | `integer` | NOT NULL, default `0` | |
| `completed` | `boolean` | NOT NULL, default `FALSE` | |
| `completed_at` | `timestamptz` | nullable | |
| `period_key` | `text` | nullable | `YYYY-MM-DD` for daily; `YYYY-WXX` for weekly; NULL for one-time |

`period_key` is the reset mechanism. Daily/weekly missions get a new row each period.

### `claim_history`
Immutable log of every successful QR claim.

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `user_id` | `uuid` | FK → `users.id` | |
| `qr_id` | `uuid` | FK → `qr_master.id` | |
| `merchant_id` | `uuid` | nullable, FK → `merchants.id` | From mapping at time of claim |
| `location_id` | `uuid` | nullable, FK → `scan_locations.id` | |
| `campaign_id` | `uuid` | nullable, FK → `campaigns.id` | From mapping at time of claim |
| `tokens_earned` | `integer` | NOT NULL | `token_reward × tier_multiplier` |
| `stamps_earned` | `integer` | NOT NULL | Always `1` |
| `tier_multiplier` | `numeric` | NOT NULL | Multiplier applied — always `1.0` in MVP |
| `claimed_at` | `timestamptz` | NOT NULL, default `now()` | |

### `spin_segments`
Admin-configurable wheel prizes. Weights are relative integers (not percentages).

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `label` | `text` | NOT NULL | Display label on wheel |
| `reward_type` | `text` | NOT NULL | `points` / `tokens` / `tickets` |
| `reward_amount` | `integer` | NOT NULL | |
| `weight` | `integer` | NOT NULL | Relative probability weight |
| `is_active` | `boolean` | NOT NULL, default `TRUE` | |

Draw logic: cumulative weight selection using `random()` in `spin_wheel` RPC. Client wheel animation is cosmetic — server result is authoritative.

### `spin_history`

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `user_id` | `uuid` | FK → `users.id` | |
| `tokens_spent` | `integer` | NOT NULL, default `1` | Always 1 token per spin in MVP |
| `reward_type` | `text` | NOT NULL | |
| `reward_amount` | `integer` | NOT NULL | |
| `spun_at` | `timestamptz` | NOT NULL, default `now()` | |

### `analytics`
Raw event log. Feeds all charts and reports.

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `event_type` | `text` | NOT NULL | `qr_claim` / `spin` / `mission_complete` / `campaign_entry` / `referral` / `login` |
| `user_id` | `uuid` | nullable, FK → `users.id` | |
| `metadata` | `jsonb` | nullable | Merchant, campaign, reward details |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

### `reports`

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `report_type` | `text` | NOT NULL | `user` / `scan` / `campaign` / `revenue` / `custom` |
| `generated_by` | `uuid` | FK → `users.id` | Admin user |
| `file_url` | `text` | nullable | Supabase Storage |
| `parameters` | `jsonb` | nullable | Date range, filters |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

### `system_config`
Admin-configurable runtime constants. Read by RPCs at execution time.

| Column | Type | Constraint | Notes |
|---|---|---|---|
| `key` | `text` | PK | |
| `value` | `text` | NOT NULL | Cast to correct type at read time |
| `description` | `text` | nullable | Human-readable label |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

**Seeded values:**

| Key | Default | Description |
|---|---|---|
| `pin_max_attempts` | `5` | Failed PIN attempts before lockout |
| `pin_lockout_minutes` | `15` | Lockout duration in minutes |

---

## Relationships Summary

```
auth.users (Supabase)
  └── users (1:1)
        ├── wallet (1:1)
        ├── claim_history (1:many)
        ├── campaign_entries (1:many)
        ├── mission_progress (1:many)
        ├── spin_history (1:many)
        └── analytics (1:many)

merchants
  ├── scan_locations (1:many)
  └── qr_merchant_mapping (1:many)

qr_master
  ├── qr_batches (many:1)
  ├── qr_security (1:1)
  ├── qr_merchant_mapping (1:1)
  └── claim_history (1:many)

campaigns
  ├── prizes (many:1)
  ├── campaign_entries (1:many)
  └── qr_merchant_mapping (1:many)

missions
  └── mission_progress (1:many)

spin_segments
  └── spin_history (1:many, via RPC)
```

---

## Row Level Security Summary

| Table | Consumer reads own | Consumer writes | Admin reads all | Admin writes all |
|---|---|---|---|---|
| `users` | Yes (own row) | Own row only | Yes | Yes |
| `wallet` | Yes (own) | RPC only | Yes | RPC only |
| `qr_master` | Code lookup only | RPC only | Yes | Yes |
| `qr_security` | No direct read | RPC only | Yes | Yes |
| `qr_merchant_mapping` | Read active | No | Yes | Yes |
| `claim_history` | Own rows | No | Yes | No |
| `campaigns` | Active only | No | Yes | Yes |
| `campaign_entries` | Own rows | RPC only | Yes | Yes |
| `missions` | Active only | No | Yes | Yes |
| `mission_progress` | Own rows | RPC only | Yes | Yes |
| `spin_history` | Own rows | RPC only | Yes | No |
| `spin_segments` | Active only | No | Yes | Yes |
| `analytics` | No | RPC (fire-forget) | Yes | Yes |
| `system_config` | No | No | Yes | Yes |

---

## Tier System (MVP: columns only — logic deferred)

The tier promotion engine is **not built in MVP**. The columns exist and `get_tier_multiplier()` returns `1.0` for all users. No promotion trigger is written until a later phase.

| Tier | Token Multiplier | Future Stamp Threshold |
|---|---|---|
| `rookie` | ×1.0 | Default (all MVP users) |
| `scout` | ×1.5 | TBD |
| `captain` | ×2.0 | TBD |
| `elite` | ×3.0 | TBD |

`users.total_stamps` is incremented on every QR claim by `claim_qr` RPC so it stays current. Tier promotion can be activated in a future phase without backfilling stamp history.

---

## Business Rules Enforced at DB Layer

| Rule | Enforcement |
|---|---|
| QR global single-use | `claim_qr` RPC: `SELECT FOR UPDATE` on `qr_master` before write |
| Welcome ticket exactly once | `register_new_user` RPC: check `welcome_ticket_claimed = FALSE` before credit |
| Stamp always = 1 | `qr_merchant_mapping.stamp_reward` has `CHECK (stamp_reward = 1)`; `claim_qr` RPC hardcodes `stamp_delta = 1` |
| Spin costs 1 token | `spin_wheel` RPC: check `wallet.tokens >= 1` before proceeding |
| Campaign ticket cap | `enter_campaign` RPC: `SUM(tickets_used) + new ≤ max_tickets_per_user` |
| PIN lockout | `preview_qr_with_pin` + `claim_qr` RPCs: check `locked_until > NOW()` |
| Weak PIN rejection | `generate_qr_batch` + `regenerate_pin` RPCs: loop until `isWeakPIN = false` |
| Admin-only draw | `draw_campaign_winner` RPC: `auth.uid()` role check = `admin` |
| PIN never client-exposed | `qr_security` RLS: no consumer `SELECT`; RPCs return `valid/invalid` only |
