-- ============================================================================
--  Make wallet.stamps the SINGLE SOURCE OF TRUTH for tier + multiplier.
--
--  Root cause of the admin/consumer/backend tier mismatch:
--    There are two stamp counters — wallet.stamps (live balance the consumer
--    reads) and users.total_stamps (a denormalised mirror). They drifted:
--    a real user had wallet.stamps = 16 (Scout) but users.total_stamps = 2.
--    Consequences:
--      • get_tier_multiplier() read users.total_stamps (2) → returned 1.0, so a
--        Scout earned only 1 token per scan instead of 1.5.  ← the +1 bug
--      • users.tier (derived from total_stamps) showed "rookie" in admin.
--      • claim_qr kept its OWN counter (`SELECT total_stamps + 1 ...`) off the
--        stale column, competing with the wallet trigger and re-introducing drift.
--
--  Fix: every tier/multiplier derivation reads wallet.stamps. users.total_stamps
--  becomes a pure mirror, maintained ONLY by the wallet trigger (which already
--  sets total_stamps = NEW.stamps + tier). claim_qr no longer maintains its own
--  counter. One-time backfill heals existing drift.
-- ============================================================================

-- 1. Multiplier from the live wallet balance (never the stale mirror) ------------
CREATE OR REPLACE FUNCTION public.get_tier_multiplier(p_user_id uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (SELECT t.token_multiplier
       FROM public.tiers t
       JOIN public.wallet w ON w.user_id = p_user_id
      WHERE t.min_stamps <= w.stamps
      ORDER BY t.min_stamps DESC
      LIMIT 1),
    1.0);
$function$;

-- 2. Wallet trigger also fires on INSERT (wallet created with stamps > 0) --------
--    Function body unchanged in spirit: mirror wallet.stamps → users + recompute
--    tier. On INSERT, OLD is NULL so the DISTINCT check passes.
CREATE OR REPLACE FUNCTION public._sync_tier_on_stamp_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stamps IS DISTINCT FROM OLD.stamps THEN
    UPDATE public.users
       SET total_stamps = NEW.stamps,
           tier         = public.get_tier_for_stamps(NEW.stamps::integer)
     WHERE id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_tier_on_stamp_change ON public.wallet;
CREATE TRIGGER trg_sync_tier_on_stamp_change
  AFTER INSERT OR UPDATE OF stamps ON public.wallet
  FOR EACH ROW
  EXECUTE FUNCTION public._sync_tier_on_stamp_change();

-- 3. Config-change resync now derives from wallet.stamps (heals any drift too) ---
CREATE OR REPLACE FUNCTION public._resync_tiers_on_config_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.users u
     SET total_stamps = w.stamps,
         tier         = public.get_tier_for_stamps(w.stamps::integer)
    FROM public.wallet w
   WHERE w.user_id = u.id
     AND (u.total_stamps IS DISTINCT FROM w.stamps
          OR u.tier IS DISTINCT FROM public.get_tier_for_stamps(w.stamps::integer));
  RETURN NULL;
END;
$$;
-- (trigger trg_resync_tiers_on_config already exists from ...0005)

-- 4. claim_qr: stop maintaining a competing counter; trust the wallet trigger ----
CREATE OR REPLACE FUNCTION public.claim_qr(p_user_id uuid, p_qr_code text, p_pin text)
 RETURNS TABLE(result text, tokens_earned numeric, stamps_earned integer, locked_until timestamp with time zone, attempts_remaining integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_qr               RECORD;
  v_sec              RECORD;
  v_mapping          RECORD;
  v_multiplier       numeric;
  v_base_tokens      numeric  := 1.0;
  v_final_tokens     numeric;
  v_merchant_id      uuid     := NULL;
  v_location_id      uuid     := NULL;
  v_campaign_id      uuid     := NULL;
  v_ticket_reward    integer  := 0;
  v_points_reward    integer  := 0;
  v_camp_merchant    uuid;
  v_camp_status      text;
  v_camp_max         integer;
  v_camp_title       text;
  v_existing         integer;
  v_desired          integer  := 0;
  v_tickets_credited integer  := 0;
  v_entries_added    integer  := 0;
  v_max_attempts     integer;
  v_lockout_mins     integer;
  v_new_count        integer;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RETURN QUERY SELECT 'unauthorized'::text, NULL::numeric, NULL::integer,
                        NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  INSERT INTO public.users (id, full_name, phone, role, referral_code)
  VALUES (p_user_id, 'User', '', 'consumer', substr(md5(p_user_id::text), 1, 8))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.wallet (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;

  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  SELECT id, is_used INTO v_qr FROM public.qr_master WHERE code = p_qr_code FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::numeric, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;
  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::numeric, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  SELECT pin, failed_attempt_count, locked_until AS lu INTO v_sec
  FROM public.qr_security WHERE qr_code = p_qr_code FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::numeric, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;
  IF v_sec.lu IS NOT NULL AND v_sec.lu > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, NULL::numeric, NULL::integer, v_sec.lu, 0::integer;
    RETURN;
  END IF;

  IF v_sec.pin <> p_pin THEN
    v_new_count := v_sec.failed_attempt_count + 1;
    IF v_new_count >= v_max_attempts THEN
      UPDATE public.qr_security
      SET failed_attempt_count = v_new_count,
          locked_until = now() + (v_lockout_mins || ' minutes')::interval,
          last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'pin_locked'::text, NULL::numeric, NULL::integer,
                          (now() + (v_lockout_mins || ' minutes')::interval), 0::integer;
    ELSE
      UPDATE public.qr_security SET failed_attempt_count = v_new_count, last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'invalid_pin'::text, NULL::numeric, NULL::integer,
                          NULL::timestamptz, (v_max_attempts - v_new_count)::integer;
    END IF;
    RETURN;
  END IF;

  UPDATE public.qr_security SET failed_attempt_count = 0, locked_until = NULL, last_attempt_at = now()
  WHERE qr_code = p_qr_code;

  SELECT m.merchant_id, m.campaign_id, COALESCE(m.token_reward, 1.0) AS token_reward,
         COALESCE(a.ticket_reward, 0) AS ticket_reward,
         COALESCE(a.points_reward, 0) AS points_reward
  INTO v_mapping
  FROM public.qr_merchant_mapping m
  LEFT JOIN public.qr_assignments a ON a.id = m.assignment_id
  WHERE m.qr_code = p_qr_code;
  IF FOUND THEN
    v_merchant_id   := v_mapping.merchant_id;
    v_campaign_id   := v_mapping.campaign_id;
    v_base_tokens   := v_mapping.token_reward;
    v_ticket_reward := COALESCE(v_mapping.ticket_reward, 0);
    v_points_reward := COALESCE(v_mapping.points_reward, 0);
  END IF;

  -- Multiplier from the user's CURRENT tier (pre-scan wallet.stamps).
  v_multiplier   := public.get_tier_multiplier(p_user_id);
  v_final_tokens := GREATEST(0.1::numeric, v_base_tokens * v_multiplier);

  UPDATE public.qr_master SET is_used = TRUE, used_by = p_user_id, used_at = now() WHERE id = v_qr.id;

  BEGIN
    PERFORM public._credit_wallet(p_user_id, 'tokens', v_final_tokens);
    -- Crediting stamps fires trg_sync_tier_on_stamp_change, which mirrors
    -- wallet.stamps → users.total_stamps and recomputes users.tier. No manual
    -- counter here (that previously caused the two counters to drift).
    PERFORM public._credit_wallet(p_user_id, 'stamps', 1::numeric);
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.qr_master SET is_used = FALSE, used_by = NULL, used_at = NULL WHERE id = v_qr.id;
    RETURN QUERY SELECT 'wallet_error'::text, NULL::numeric, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END;

  BEGIN
    IF v_points_reward > 0 THEN
      PERFORM public._credit_wallet(p_user_id, 'points', v_points_reward);
    END IF;

    IF v_campaign_id IS NOT NULL THEN
      SELECT merchant_id, status, max_tickets_per_user, title
        INTO v_camp_merchant, v_camp_status, v_camp_max, v_camp_title
      FROM public.campaigns WHERE id = v_campaign_id;

      IF FOUND AND v_camp_merchant IS NOT NULL AND v_camp_status = 'active' THEN
        v_desired := CASE WHEN v_ticket_reward > 0 THEN v_ticket_reward ELSE 1 END;
        SELECT COALESCE(SUM(tickets_used), 0) INTO v_existing
          FROM public.campaign_entries WHERE campaign_id = v_campaign_id AND user_id = p_user_id;
        IF v_camp_max IS NOT NULL THEN
          v_entries_added := LEAST(v_desired, GREATEST(0, v_camp_max - v_existing));
        ELSE
          v_entries_added := v_desired;
        END IF;

        IF v_entries_added > 0 THEN
          INSERT INTO public.campaign_entries (campaign_id, user_id, tickets_used)
          VALUES (v_campaign_id, p_user_id, v_entries_added);
          BEGIN
            INSERT INTO public.analytics (event_type, user_id, metadata)
            VALUES ('campaign_entry', p_user_id, jsonb_build_object(
              'campaign_id', v_campaign_id, 'campaign_title', v_camp_title, 'tickets_used', v_entries_added));
          EXCEPTION WHEN OTHERS THEN NULL; END;
        END IF;

        IF v_ticket_reward > 0 AND v_entries_added < v_ticket_reward THEN
          v_tickets_credited := v_ticket_reward - v_entries_added;
          PERFORM public._credit_wallet(p_user_id, 'tickets', v_tickets_credited);
        END IF;
      ELSIF v_ticket_reward > 0 THEN
        PERFORM public._credit_wallet(p_user_id, 'tickets', v_ticket_reward);
        v_tickets_credited := v_ticket_reward;
      END IF;
    ELSIF v_ticket_reward > 0 THEN
      PERFORM public._credit_wallet(p_user_id, 'tickets', v_ticket_reward);
      v_tickets_credited := v_ticket_reward;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN
    INSERT INTO public.claim_history (user_id, qr_id, merchant_id, location_id, campaign_id,
                                      tokens_earned, stamps_earned, tier_multiplier, base_token_reward)
    VALUES (p_user_id, v_qr.id, v_merchant_id, v_location_id, v_campaign_id,
            v_final_tokens, 1, v_multiplier, v_base_tokens);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('qr_claim', p_user_id,
      jsonb_build_object(
        'qr_code',          p_qr_code,
        'tokens_earned',    v_final_tokens,
        'stamps_earned',    1,
        'multiplier',       v_multiplier,
        'tickets_earned',   v_ticket_reward,
        'tickets_to_wallet', v_tickets_credited,
        'points_earned',    v_points_reward,
        'campaign_entries', v_entries_added,
        'campaign_entered', CASE WHEN v_entries_added > 0 THEN v_camp_title ELSE NULL END
      ));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN PERFORM public.increment_mission_progress(p_user_id, 'scan_qr', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'claimed'::text, v_final_tokens, 1::integer, NULL::timestamptz, NULL::integer;
END;
$function$;

-- 5. One-time backfill: heal every user's mirror + tier from the real wallet -----
UPDATE public.users u
   SET total_stamps = w.stamps,
       tier         = public.get_tier_for_stamps(w.stamps::integer)
  FROM public.wallet w
 WHERE w.user_id = u.id
   AND (u.total_stamps IS DISTINCT FROM w.stamps
        OR u.tier IS DISTINCT FROM public.get_tier_for_stamps(w.stamps::integer));
