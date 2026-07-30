# Environment Promotion & Parity Process

**Goal:** Testing, Demo, and Production must always share the same **code, schema,
functions, RPCs, triggers, policies, constraints, indexes, edge functions, and
migrations**. Only **environment-specific configuration and data** may differ.

| Environment | Git branch | Supabase project | Consumer URL (qr_base_url) |
|---|---|---|---|
| Testing | `testing` | DaboRewards-Testing (`tcxmwdqcyxjpdhsxwkir`) | `https://daborewards-consumer-web-testing.vercel.app` |
| Demo | `demo` | DaboRewards-Demo (`urmrxljwrswhenuoqolt`) | `https://demo.daborewards.com` |
| Production | `main` | DABOmvp (`klwawbjkhzxotbzkxkve`) | `https://app.daborewards.com` |

---

## Why Demo & Production kept drifting from Testing (root cause)

Drift was **never a missing-migration problem** — the migration files in
`supabase/migrations/` are the source of truth and were complete. Drift happened
because three things were applied **ad-hoc to one environment at a time** instead
of uniformly:

1. **Migrations** were run against whichever DB was in front (Supabase dashboard
   / Management API), so Testing advanced while Demo/Prod stayed on an older state
   (e.g., old `generate_qr_export` CSV order, old `qr_master_code_check`, missing
   `qr_assignments`, missing `qr-exports` bucket, missing `referral_config` row).
2. **Edge functions** (`generate-qr-images`) were deployed per-project manually,
   so Prod ran v2 (SVG) while Testing ran v11 (CSV-only).
3. **Comparisons were done by object *name*, not *definition*** — so same-named
   constraints/functions with different bodies looked "in parity" when they weren't.

## The rule

> **Every schema/function/RPC/trigger/policy/constraint/seed change goes into a
> committed migration file, and EVERY release is applied to ALL THREE databases
> and ALL THREE Vercel/edge deployments — never just one.**

---

## Promotion checklist (run for every change)

### 1. Land the change on `testing` first
- Schema/logic → a new file in `supabase/migrations/NNNN_description.sql`.
- Apply to **DaboRewards-Testing**, verify, commit to `testing`.

### 2. Promote the code
```
git checkout main  && git merge --no-ff testing && git push origin main
git checkout demo  && git merge --no-ff testing && git push origin demo
```
(Pushes auto-deploy the env-matched Vercel projects.)

### 3. Apply the SAME migrations to the other two databases
Apply every **new** migration file to **DaboRewards-Demo** and **DABOmvp**
(Management API `…/database/query`, or `supabase db push` linked per project).
Do them in filename order. Never copy data between environments.

### 4. Deploy edge functions to ALL three projects
```
supabase functions deploy <fn> --project-ref tcxmwdqcyxjpdhsxwkir   # testing
supabase functions deploy <fn> --project-ref urmrxljwrswhenuoqolt   # demo
supabase functions deploy <fn> --project-ref klwawbjkhzxotbzkxkve   # production
```

### 5. Keep environment-specific config correct (NEVER copy across envs)
Per Supabase project, in `system_config`:
- `qr_base_url` → that env's consumer URL (table above)
- `service_role_key` → **that project's own** service-role key
- `edge_function_base_url` → that project's `…supabase.co/functions/v1`

### 6. Verify parity by **definition**, not name
Run a 3-way comparison (Testing vs Demo vs Prod) of: tables, columns, indexes,
triggers, **policies (with qual)**, **constraints (pg_get_constraintdef)**,
**function bodies (pg_get_functiondef, whitespace-normalized)**, and
`system_config` keys. The only allowed differences are:
- env-specific `system_config` **values** (qr_base_url / service_role_key / edge_function_base_url),
- per-environment **data**,
- documented Production-only objects (`test` table, `_ag_demo_wallet_setup`,
  `reset_ag_demo`, `ag_demo_wallet_setup` trigger).

Everything else must be identical.

---

## Known intentional differences (not drift)
- **Production-only objects: none.** The former AG-demo helpers (`_ag_demo_wallet_setup()`,
  `reset_ag_demo()`, `ag_demo_wallet_setup` trigger) and the stray `test` table were
  removed after a zero-dependency audit; all three DBs are now identical in
  schema/functions/constraints. (The AG Pilot demo work still lives on the
  `feature/ag-demo` branch — 3 unmerged commits — if it is ever needed again.)
- **`wasm_asset_url`** is a vestigial config key from the removed SVG pipeline; the
  current CSV-only flow does not use it.
