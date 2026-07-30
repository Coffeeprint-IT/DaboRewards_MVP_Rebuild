// SQL migrations: packages/backend/migrations/
//   20250523000001_create_tables.sql        — all 19 tables in dependency order
//   20250523000002_create_indexes.sql       — all performance indexes
//   20250523000003_enable_rls.sql           — RLS enable + all policies
//   20250523000004_seed_data.sql            — system_config + spin_segments defaults
//   20250523000005_helper_functions.sql     — is_weak_pin, get_tier_multiplier, _credit_wallet, _debit_wallet
//   20250523000006_rpc_register_user.sql    — register_new_user
//   20250523000007_rpc_mission.sql          — increment_mission_progress, complete_mission
//   20250523000008_rpc_qr_engine.sql        — generate_qr_batch, preview_qr_with_pin, claim_qr, reset_pin_lock, regenerate_pin
//   20250523000009_rpc_spin.sql             — spin_wheel
//   20250523000010_rpc_campaign.sql         — enter_campaign, draw_campaign_winner
//   20250523000011_rpc_merchant_binding.sql — import_merchant_mapping
//
// Supabase Edge Function (generate-qr-images) — Phase 2C
// Service layer — Phase 2C
// See docs/database.md for schema and docs/qr-workflow.md for RPC definitions

export {};
