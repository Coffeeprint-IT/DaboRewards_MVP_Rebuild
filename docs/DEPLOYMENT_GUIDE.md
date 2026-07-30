# DaboRewards — Deployment Guide

> Use this document whenever you need to spin up a new environment (demo, staging, production) from scratch.

---

## Overview

DaboRewards has three deployable pieces:

| Piece | What it is | Deploy target |
|---|---|---|
| **Consumer Web** | Mobile PWA — phone OTP login, QR scan, wallet, spin wheel | Vercel |
| **Admin Dashboard** | Desktop CMS — manage QR, merchants, campaigns, users | Vercel |
| **Backend** | Postgres schema + RPCs + Edge Functions | Supabase |

---

## Prerequisites

Install these tools before starting:

```bash
npm install -g vercel
npm install -g supabase
npm install -g pnpm
```

Verify:
```bash
vercel --version
supabase --version
pnpm --version
```

---

## Step 1 — Create a Supabase Project

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard) and create a new project.
2. Choose **Southeast Asia (Singapore)** region (or closest to your users).
3. Wait for the project to finish provisioning (~2 minutes).
4. Note down from **Project Settings → API**:
   - `Project URL` → e.g. `https://XXXXXXXXXXXX.supabase.co`
   - `anon` public key
   - `service_role` secret key (click the eye icon to reveal)
   - `Project Ref` → the `XXXXXXXXXXXX` part of the URL

---

## Step 2 — Push the Database Schema

Link the Supabase CLI to your project:

```bash
supabase link --project-ref XXXXXXXXXXXX
```

Push all migrations:

```bash
supabase db push
```

This applies everything in `supabase/migrations/` in order, including:
- All tables, indexes, RLS policies
- All RPC functions (`claim_qr`, `spin_wheel`, `generate_qr_batch`, `enter_campaign`, etc.)
- Seed data: `system_config` defaults, spin segments, tiers, storage buckets + RLS policies

> **Migration structure note:** Older patch migrations live in `supabase/migrations/archive/` — they've already been applied to existing projects and are kept for history. Only files directly in `supabase/migrations/` (not subdirectories) are picked up by `supabase db push`. For fresh deployments, the key migration is `20260606000001_consolidated_fixes.sql` which consolidates all post-launch fixes (system_config seed, storage buckets, `enter_campaign` analytics, correct `generate_qr_export` using `net.http_post`).

> **Do NOT push `20260604165526_remote_schema.sql`** — this was a bad full-schema dump that was accidentally committed. Delete it if it appears in `supabase/migrations/` (it currently lives in `archive/` where it is harmless).

Verify it worked — run this in the Supabase SQL editor:

```sql
SELECT key, value FROM public.system_config ORDER BY key;
```

You should see all of these rows:

| key | expected value |
|---|---|
| `qr_sequence_current` | `0` |
| `edge_function_base_url` | your project URL (to be updated in Step 3) |
| `service_role_key` | your service role key (to be updated in Step 3) |
| `qr_base_url` | consumer app URL |
| `pin_max_attempts` | `5` |
| `pin_lockout_minutes` | `15` |
| `daily_streak_rewards` | JSON object |

Also verify storage buckets were created:
```sql
SELECT id, name, public FROM storage.buckets ORDER BY name;
```

You should see: `ads`, `campaigns`, `merchant-media`, `missions`, `prizes`, `qr-exports`, `qr-images`, `rewards`, `user-avatars`.

---

## Step 3 — Configure system_config

After the migration push, update these two rows in **Supabase SQL Editor**:

```sql
-- Replace XXXXXXXXXXXX with your actual project ref
UPDATE public.system_config
SET value = 'https://XXXXXXXXXXXX.supabase.co/functions/v1'
WHERE key = 'edge_function_base_url';

-- Paste your service_role key here (Project Settings → API → service_role)
UPDATE public.system_config
SET value = 'your-service-role-key-here'
WHERE key = 'service_role_key';

-- Set the consumer app URL (used in QR CSV export and referral links)
UPDATE public.system_config
SET value = 'https://your-consumer-app.vercel.app'
WHERE key = 'qr_base_url';
```

> ⚠️ The `service_role_key` in `system_config` is used by `pg_net` to call Edge Functions after QR batch generation. Without it, batches will be created but the CSV export won't generate.

---

## Step 4 — Storage Buckets

Storage buckets are now created automatically by the migration (`20260605000002_seed_storage_buckets.sql`). **No manual creation needed.**

The following buckets are created with correct RLS policies:

| Bucket | Public? | Purpose |
|---|---|---|
| `user-avatars` | Yes | User profile pictures |
| `campaigns` | Yes | Campaign banner images |
| `ads` | Yes | Sponsored ad images |
| `merchant-media` | Yes | Partner/merchant logos |
| `rewards` | Yes | Reward catalog images |
| `prizes` | Yes | Prize images |
| `missions` | Yes | Mission images |
| `qr-exports` | **No** | QR batch CSV exports (admin only, signed URLs) |
| `qr-images` | **No** | QR batch PNG/SVG exports (admin only) |

> ℹ️ The `qr-exports` bucket is private. The admin dashboard generates a 5-minute signed URL on-demand when you click the CSV download button — no permanent public links.

---

## Step 5 — Deploy Edge Functions

From the monorepo root:

```bash
# Required — handles QR batch CSV generation and storage upload
supabase functions deploy generate-qr-images --project-ref XXXXXXXXXXXX

# Optional — only needed if using the Sheet Sync feature in admin dashboard
supabase functions deploy sync-google-sheet --project-ref XXXXXXXXXXXX
```

If using `sync-google-sheet`, set its secrets in **Supabase Dashboard → Edge Functions → sync-google-sheet → Secrets**:
- `GOOGLE_SERVICE_ACCOUNT_JSON` — full JSON content of your Google service account key file

---

## Step 6 — Configure Supabase Auth (Phone OTP)

For the consumer app's phone login to work:

1. Go to **Authentication → Providers → Phone**
2. Enable it and configure your SMS provider (Twilio recommended for production)
3. For demo/testing environments only, add a test phone number:
   - Go to **Authentication → Configuration → Phone → Test numbers**
   - Add: Phone `+60139991122` / OTP `999888`
   - This lets you log in without a real SMS being sent

---

## Step 7 — Create the Admin User

The admin user must be created manually — there is no self-registration for admins.

**7a. Create the auth user:**

In **Supabase Dashboard → Authentication → Users → Add user → Create new user**:
- Email: your admin email (e.g. `admin@demo.com`)
- Password: set a strong password (NOT the database password — this is a separate account password)
- Check "Auto confirm user"

**7b. Copy the UUID** shown for the new user in the Users list.

**7c. Insert the `public.users` and `wallet` rows** in the SQL editor (replace both UUIDs and email):

```sql
INSERT INTO public.users (
  id, full_name, phone, email, role, tier,
  total_stamps, current_stamp_progress,
  welcome_ticket_claimed, is_suspended,
  first_name, country, created_at, updated_at
)
VALUES (
  'paste-uuid-here',
  'Admin',
  '+60100000000',
  'admin@demo.com',
  'admin',
  'rookie',
  0, 0, true, false,
  'Admin', 'Malaysia',
  now(), now()
);

INSERT INTO public.wallet (user_id, points, tokens, tickets, stamps)
VALUES ('paste-uuid-here', 0, 0, 0, 0);
```

**7d. Verify** the rows were inserted:
```sql
SELECT id, email, role FROM public.users WHERE email = 'admin@demo.com';
SELECT id, email FROM auth.users WHERE email = 'admin@demo.com';
```

Both should return the same UUID.

---

## Step 8 — Deploy Consumer Web to Vercel

**8a. Create the Vercel project:**

```bash
cd apps/consumer-web
vercel
```

Follow the prompts — link to your team/account, name the project (e.g. `daborewards-consumer-demo`).

**8b. Set environment variables in Vercel:**

Go to **Vercel → Project → Settings → Environment Variables** and add:

| Variable | Value | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://XXXXXXXXXXXX.supabase.co` | From Supabase → Project Settings → API |
| `VITE_SUPABASE_ANON_KEY` | `eyJ...` | Anon/public key from Supabase |
| `VITE_SMS_PROVIDER` | `supabase` | Keep as `supabase` for MVP |
| `VITE_DEMO_MODE` | `true` or `false` | `true` shows DEMO ACCOUNT badge |
| `VITE_PUBLIC_BASE_URL` | `https://your-consumer-url.vercel.app` | Used for referral links |

**8c. Deploy:**

```bash
cd apps/consumer-web
vercel --prod
```

Or use the deploy script from the monorepo root:

```bash
./scripts/deploy.sh consumer
```

> ⚠️ `VITE_*` variables are baked into the bundle at build time. If you add or change them in Vercel, you must **redeploy** for the changes to take effect.

---

## Step 9 — Deploy Admin Dashboard to Vercel

**9a. Create the Vercel project:**

```bash
cd apps/admin-dashboard
vercel
```

**9b. Set environment variables:**

| Variable | Value | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://XXXXXXXXXXXX.supabase.co` | Same Supabase project as consumer |
| `VITE_SUPABASE_ANON_KEY` | `eyJ...` | Same anon key |

**9c. Deploy:**

```bash
cd apps/admin-dashboard
vercel --prod
```

Or:

```bash
./scripts/deploy.sh admin
```

---

## Step 10 — Verify Everything Works

Run through this checklist after deploy:

### Admin Dashboard
- [ ] Navigate to `/admin/login` — login page loads
- [ ] Sign in with admin email + password — redirects to `/admin`
- [ ] Dashboard shows (even if all zeros)
- [ ] QR Management → Generate a small batch (e.g. 10) → status shows "Complete"
- [ ] QR Management → Click CSV button → file downloads (signed URL, 5-minute expiry)
- [ ] Partner Management → can create a merchant

### Consumer Web
- [ ] App loads on mobile browser
- [ ] "Install" prompt appears (PWA)
- [ ] Phone login flow works (OTP sent or test number accepted)
- [ ] Home screen loads with wallet showing +1 ticket welcome balance
- [ ] Notifications page → "Notifications" tab shows "Welcome to DaboRewards! +1 Ticket"
- [ ] Transaction History → shows "+1 Ticket · Welcome Ticket"
- [ ] Scan a QR code: navigate to `/q/DABO-0000-0001` → enter PIN → claim reward
- [ ] Notifications → "Recent Activity" tab shows the QR claim

---

## Environment Summary

| Environment | Consumer URL | Admin URL | Supabase Project | Notes |
|---|---|---|---|---|
| **Demo** | `daborewards-consumer-web-demo.vercel.app` | `daborewards-admin-dashboard-demo.vercel.app` | DaboRewards-Demo | `VITE_DEMO_MODE=true` |
| **Testing** | `daborewards-consumer-web-testing.vercel.app` | `daborewards-admin-dashboard-testing.vercel.app` | DaboRewards-Demo (shared) | `VITE_DEMO_MODE=false` |
| **Production** | `app.daborewards.com` | `admin.daborewards.com` | DaboRewards-Prod | — |

---

## Common Issues

### "Failed to generate batch" on QR Management
**Cause:** `system_config` is missing `qr_sequence_current`.
**Fix:** Run `supabase db push` or manually:
```sql
INSERT INTO public.system_config (key, value)
VALUES ('qr_sequence_current', '0')
ON CONFLICT (key) DO NOTHING;
```

### "Invalid email or password" on admin login
**Cause 1:** Wrong password — the admin auth password is set in Supabase Auth, NOT the database password. Reset via Supabase Dashboard → Authentication → Users → edit user.
**Cause 2:** Env vars not baked in — redeploy Vercel after setting `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`.

### Admin login says "Your account does not have admin access"
**Cause:** `public.users` row is missing or `role` is not `admin`.
**Fix:** Run the SQL from Step 7c above.

### CSV download shows "Failed to generate download link: Object not found"
**Cause:** The CSV file was never uploaded to storage — Edge Function not deployed, or `edge_function_base_url` / `service_role_key` not set in `system_config`.
**Fix:** Follow Steps 3 and 5. Then re-generate the batch.

### QR batch stays in "Generating" status forever
**Cause:** `pg_net` fired the Edge Function but it failed silently. Most common causes: wrong `service_role_key`, wrong `edge_function_base_url`, or Edge Function not deployed.
**Fix:** Check Supabase Dashboard → Edge Functions → `generate-qr-images` → Logs for errors.

### QR batch stuck on "Generating" — error: `function net.http_request(method => unknown, ...) does not exist`
**Cause:** The Supabase project is running an older version of `pg_net` that does not support named parameters (`:=`) for `net.http_request`. Migration `20260605000005` fixes this by switching to positional arguments.
**Fix:** Run `supabase db push` to apply the fix, then generate a new batch. Stuck batches must be regenerated — they won't auto-recover.

### Consumer app shows blank page after deploy
**Cause:** `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` not set in Vercel.
**Fix:** Add the env vars in Vercel → Settings → Environment Variables → redeploy.

### Campaign entry not showing in Notifications / Transaction History
**Cause:** Old deployments — the `enter_campaign` RPC didn't log analytics events before migration `20260605000004`.
**Fix:** Run `supabase db push` to apply the fix, then redeploy consumer web.

---

## Redeploying After Code Changes

```bash
# Push DB changes (always run this if any migrations were added)
supabase db push

# Redeploy both apps
./scripts/deploy.sh all

# Or individually
./scripts/deploy.sh consumer
./scripts/deploy.sh admin
```

Edge Functions (only if the function code changed):
```bash
supabase functions deploy generate-qr-images --project-ref XXXXXXXXXXXX
supabase functions deploy sync-google-sheet --project-ref XXXXXXXXXXXX
```

---

## Migration File Reference

| File | What it does | Status |
|---|---|---|
| `archive/20260603000001_consolidated_schema.sql` | Full schema baseline | Applied — do not re-run |
| `archive/20260604000012_qr_export_via_csv_data_column.sql` | csv_data approach for QR export | Applied |
| `archive/20260605000001_seed_system_config.sql` | system_config seed | Applied |
| `archive/20260605000002_seed_storage_buckets.sql` | Storage buckets + RLS | Applied |
| `archive/20260605000004_fix_enter_campaign_analytics.sql` | enter_campaign analytics (broken generate_qr_export — superseded by 000006) | Applied |
| `archive/20260605000005_fix_pgnet_positional_args.sql` | Wrong fix attempt — superseded by 000006 | Applied (harmless) |
| `20260605000006_fix_generate_qr_export_final.sql` | Correct generate_qr_export (csv_data + net.http_post) | **Pending push** |
| `20260606000001_consolidated_fixes.sql` | All of the above in one clean file — use for fresh deployments | **Pending push** |

For new environments: run `supabase db push` — both pending files will be applied in order.
