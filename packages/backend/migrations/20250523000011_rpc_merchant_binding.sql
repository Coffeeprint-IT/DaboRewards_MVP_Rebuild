-- =============================================================
-- Migration 011: Merchant binding RPC
--
--   import_merchant_mapping   admin — bulk CSV import as JSONB array
--
-- Each row in p_rows must contain:
--   qr_code      text  (required, must exist in qr_master and be unused)
--   merchant_id  uuid  (required, must exist in merchants)
--   campaign_id  uuid  (optional, must exist in campaigns if supplied)
--   token_reward int   (optional, default 1, must be >= 0)
--   status       text  (optional, default 'active': 'active' | 'inactive')
--
-- stamp_reward is ALWAYS forced to 1 regardless of input —
-- this is the core business rule enforced here at the DB layer.
--
-- Behaviour:
--   INSERT new mappings.
--   UPDATE existing mappings (by qr_code) — allows remapping.
--   SKIP rows where qr_master.is_used = TRUE.
--   Collect per-row errors; never abort the whole batch for one bad row.
--
-- Returns jsonb:
--   {
--     "imported": N,   -- new rows inserted
--     "updated":  N,   -- existing rows updated
--     "skipped":  N,   -- already-used QR codes
--     "errors":   [{"qr_code": "...", "reason": "..."}]
--   }
-- =============================================================

CREATE OR REPLACE FUNCTION public.import_merchant_mapping(
  p_rows      jsonb,
  p_admin_id  uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row         jsonb;
  v_qr_code     text;
  v_merchant_id uuid;
  v_campaign_id uuid;
  v_token_rwd   integer;
  v_status      text;

  v_qr_rec      RECORD;
  v_imported    integer := 0;
  v_updated     integer := 0;
  v_skipped     integer := 0;
  v_errors      jsonb   := '[]'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  IF jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'p_rows must be a JSON array';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    -- Extract and validate fields
    v_qr_code := trim(v_row ->> 'qr_code');

    IF v_qr_code IS NULL OR v_qr_code = '' THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'qr_code_required'
      );
      CONTINUE;
    END IF;

    -- Parse merchant_id
    BEGIN
      v_merchant_id := (v_row ->> 'merchant_id')::uuid;
    EXCEPTION WHEN OTHERS THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'invalid_merchant_id'
      );
      CONTINUE;
    END;

    IF v_merchant_id IS NULL THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'merchant_id_required'
      );
      CONTINUE;
    END IF;

    -- Parse optional campaign_id
    v_campaign_id := NULL;
    IF v_row ->> 'campaign_id' IS NOT NULL THEN
      BEGIN
        v_campaign_id := (v_row ->> 'campaign_id')::uuid;
      EXCEPTION WHEN OTHERS THEN
        v_errors := v_errors || jsonb_build_object(
          'qr_code', v_qr_code, 'reason', 'invalid_campaign_id'
        );
        CONTINUE;
      END;
    END IF;

    -- Parse token_reward (default 1, must be >= 0)
    v_token_rwd := COALESCE((v_row ->> 'token_reward')::integer, 1);
    IF v_token_rwd < 0 THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'token_reward_negative'
      );
      CONTINUE;
    END IF;

    -- Parse status (default 'active')
    v_status := COALESCE(lower(trim(v_row ->> 'status')), 'active');
    IF v_status NOT IN ('active', 'inactive') THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'invalid_status'
      );
      CONTINUE;
    END IF;

    -- Verify qr_master row exists and is not already used
    SELECT id, is_used INTO v_qr_rec
    FROM public.qr_master
    WHERE code = v_qr_code;

    IF NOT FOUND THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'qr_not_found'
      );
      CONTINUE;
    END IF;

    IF v_qr_rec.is_used THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    -- Verify merchant exists
    IF NOT EXISTS (SELECT 1 FROM public.merchants WHERE id = v_merchant_id) THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'merchant_not_found'
      );
      CONTINUE;
    END IF;

    -- Verify campaign exists (if supplied)
    IF v_campaign_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.campaigns WHERE id = v_campaign_id)
    THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'campaign_not_found'
      );
      CONTINUE;
    END IF;

    -- Upsert mapping (stamp_reward is ALWAYS 1 — business rule)
    INSERT INTO public.qr_merchant_mapping (
      qr_code,
      merchant_id,
      campaign_id,
      token_reward,
      stamp_reward,     -- enforced = 1; input value is intentionally ignored
      status,
      imported_by
    )
    VALUES (
      v_qr_code,
      v_merchant_id,
      v_campaign_id,
      v_token_rwd,
      1,
      v_status,
      p_admin_id
    )
    ON CONFLICT (qr_code) DO UPDATE SET
      merchant_id  = EXCLUDED.merchant_id,
      campaign_id  = EXCLUDED.campaign_id,
      token_reward = EXCLUDED.token_reward,
      stamp_reward = 1,              -- enforce on update too
      status       = EXCLUDED.status,
      imported_at  = now(),
      imported_by  = EXCLUDED.imported_by;

    IF (xmax::text::bigint > 0) THEN
      -- xmax non-zero means an existing row was updated
      v_updated := v_updated + 1;
    ELSE
      v_imported := v_imported + 1;
    END IF;

  END LOOP;

  RETURN jsonb_build_object(
    'imported', v_imported,
    'updated',  v_updated,
    'skipped',  v_skipped,
    'errors',   v_errors
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.import_merchant_mapping(jsonb, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.import_merchant_mapping(jsonb, uuid) TO authenticated;
