-- ============================================================================
--  Reward ownership / provider — single source of truth for reward branding.
--
--  Finding: reward_catalog had NO ownership field, while sponsored_ads and
--  campaigns already reference merchants(id) via merchant_id, and merchants
--  already holds logo_url + banner_url (the brand assets). So rewards were the
--  only surface that couldn't say "Provided by <partner>".
--
--  This adds the ONE missing link: reward_catalog.merchant_id.
--    • NULL          = "DaboRewards Exclusive" (platform-owned reward)
--    • set to a merchant = "Provided by <merchant>" (branding pulled live from
--      the merchants row — no duplicated logo upload)
--
--  No other schema change is needed: merchants.logo_url / banner_url already
--  exist as the single source of truth, and sponsored_ads / campaigns already
--  carry merchant_id (so the same pattern is reused everywhere).
-- ============================================================================

ALTER TABLE public.reward_catalog
  ADD COLUMN IF NOT EXISTS merchant_id uuid REFERENCES public.merchants(id) ON DELETE SET NULL;

-- Helpful index for "rewards by provider" lookups.
CREATE INDEX IF NOT EXISTS idx_reward_catalog_merchant_id
  ON public.reward_catalog(merchant_id);

COMMENT ON COLUMN public.reward_catalog.merchant_id IS
  'Provider/owner of the reward. NULL = DaboRewards Exclusive (platform-owned). '
  'Branding (logo, name) is read live from merchants — no duplicated uploads.';
