-- ============================================================================
--  Surface POINTS in the QR preview, emit a dedicated campaign-entry activity
--  event, and define max-entries overflow. (Follow-up to …0002.)
--
--  Fixes from UAT:
--   • preview_qr_with_pin now also returns points_reward (so the "Valid QR"
--     screen can show "+N Points").
--   • claim_qr now writes a separate 'campaign_entry' analytics event when it
--     auto-joins a campaign, so the user sees "Entered · <campaign>" in Recent
--     Activity (in addition to the qr_claim row, whose metadata already carries
--     points_earned / tickets_earned / campaign_entries).
--   • MAX ENTRIES: if the linked campaign is at the per-user cap, the entry is
--     capped; any configured tickets BEYOND the cap fall back to the generic
--     ticket pool (only when ticket_reward > 0) so a paying customer is never
--     short-changed. Tokens/stamps/points are always credited regardless.
-- ============================================================================

-- ── preview_qr_with_pin: also return points_reward ───────────────────────────
DROP FUNCTION IF EXISTS public.preview_qr_with_pin(text, text, uuid);

CREATE OR REPLACE FUNCTION public.preview_qr_with_pin(p_qr_code text, p_pin text, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(result text, locked_until timestamp with time zone, attempts_remaining integer, token_reward numeric, actual_token_reward numeric, stamp_reward integer, merchant_id uuid, merchant_name text, campaign_id uuid, campaign_title text, ticket_reward integer, points_reward integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_qr               RECORD;
  v_sec              RECORD;
  v_mapping          RECORD;
  v_campaign_title   text    := NULL;
  v_merchant_id      uuid    := NULL;
  v_merchant_name    text    := NULL;
  v_campaign_id      uuid    := NULL;
  v_ticket_reward    integer := 0;
  v_points_reward    integer := 0;
  v_new_count        integer;
  v_max_attempts     integer;
  v_lockout_mins     integer;
  v_base_tokens      numeric := 1.0;
  v_multiplier       numeric := 1.0;
BEGIN
  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  SELECT id, is_used INTO v_qr FROM public.qr_master WHERE code = p_qr_code;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::timestamptz, NULL::integer,
      NULL::numeric, NULL::numeric, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text, NULL::integer, NULL::integer;
    RETURN;
  END IF;
  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::timestamptz, NULL::integer,
      NULL::numeric, NULL::numeric, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  SELECT pin, failed_attempt_count, locked_until AS lu INTO v_sec
  FROM public.qr_security WHERE qr_code = p_qr_code;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::timestamptz, NULL::integer,
      NULL::numeric, NULL::numeric, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text, NULL::integer, NULL::integer;
    RETURN;
  END IF;
  IF v_sec.lu IS NOT NULL AND v_sec.lu > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, v_sec.lu, 0::integer,
      NULL::numeric, NULL::numeric, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text, NULL::integer, NULL::integer;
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
      RETURN QUERY SELECT 'pin_locked'::text,
        (now() + (v_lockout_mins || ' minutes')::interval), 0::integer,
        NULL::numeric, NULL::numeric, NULL::integer,
        NULL::uuid, NULL::text, NULL::uuid, NULL::text, NULL::integer, NULL::integer;
    ELSE
      UPDATE public.qr_security
      SET failed_attempt_count = v_new_count, last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'invalid_pin'::text, NULL::timestamptz,
        (v_max_attempts - v_new_count)::integer,
        NULL::numeric, NULL::numeric, NULL::integer,
        NULL::uuid, NULL::text, NULL::uuid, NULL::text, NULL::integer, NULL::integer;
    END IF;
    RETURN;
  END IF;

  UPDATE public.qr_security
  SET failed_attempt_count = 0, last_attempt_at = now()
  WHERE qr_code = p_qr_code;

  SELECT m.token_reward, m.merchant_id, m.campaign_id,
         mer.name AS merchant_name,
         COALESCE(a.ticket_reward, 0) AS ticket_reward,
         COALESCE(a.points_reward, 0) AS points_reward
  INTO v_mapping
  FROM public.qr_merchant_mapping m
  LEFT JOIN public.merchants mer    ON mer.id = m.merchant_id
  LEFT JOIN public.qr_assignments a ON a.id   = m.assignment_id
  WHERE m.qr_code = p_qr_code;

  IF FOUND THEN
    v_base_tokens   := COALESCE(v_mapping.token_reward, 1.0);
    v_merchant_id   := v_mapping.merchant_id;
    v_merchant_name := v_mapping.merchant_name;
    v_campaign_id   := v_mapping.campaign_id;
    v_ticket_reward := COALESCE(v_mapping.ticket_reward, 0);
    v_points_reward := COALESCE(v_mapping.points_reward, 0);
    IF v_campaign_id IS NOT NULL THEN
      SELECT title INTO v_campaign_title FROM public.campaigns WHERE id = v_campaign_id;
    END IF;
  END IF;

  IF p_user_id IS NOT NULL THEN
    IF p_user_id = auth.uid() OR auth.uid() IS NULL THEN
      v_multiplier := public.get_tier_multiplier(p_user_id);
    END IF;
  END IF;

  RETURN QUERY SELECT
    'valid'::text, NULL::timestamptz, NULL::integer,
    v_base_tokens, GREATEST(0.1::numeric, v_base_tokens * v_multiplier), 1::integer,
    v_merchant_id, v_merchant_name, v_campaign_id, v_campaign_title,
    COALESCE(v_ticket_reward, 0), COALESCE(v_points_reward, 0);
END;
$function$;


-- ── claim_qr: campaign-entry activity event + max-entries overflow ───────────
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
  v_new_stamps       integer;
  v_new_tier         text;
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

  v_multiplier   := public.get_tier_multiplier(p_user_id);
  v_final_tokens := GREATEST(0.1::numeric, v_base_tokens * v_multiplier);

  UPDATE public.qr_master SET is_used = TRUE, used_by = p_user_id, used_at = now() WHERE id = v_qr.id;

  BEGIN
    PERFORM public._credit_wallet(p_user_id, 'tokens', v_final_tokens);
    PERFORM public._credit_wallet(p_user_id, 'stamps', 1::numeric);
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.qr_master SET is_used = FALSE, used_by = NULL, used_at = NULL WHERE id = v_qr.id;
    RETURN QUERY SELECT 'wallet_error'::text, NULL::numeric, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END;

  BEGIN
    SELECT total_stamps + 1 INTO v_new_stamps FROM public.users WHERE id = p_user_id;
    IF FOUND THEN
      SELECT t.slug INTO v_new_tier FROM public.tiers t
      WHERE t.min_stamps <= v_new_stamps ORDER BY t.min_stamps DESC LIMIT 1;
      UPDATE public.users SET total_stamps = v_new_stamps, tier = COALESCE(v_new_tier, 'rookie') WHERE id = p_user_id;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Points + tickets + campaign auto-join (non-fatal).
  BEGIN
    IF v_points_reward > 0 THEN
      PERFORM public._credit_wallet(p_user_id, 'points', v_points_reward);
    END IF;

    IF v_campaign_id IS NOT NULL THEN
      SELECT merchant_id, status, max_tickets_per_user, title
        INTO v_camp_merchant, v_camp_status, v_camp_max, v_camp_title
      FROM public.campaigns WHERE id = v_campaign_id;

      IF FOUND AND v_camp_merchant IS NOT NULL AND v_camp_status = 'active' THEN
        -- Merchant campaign: the scan IS the entry (proven buyer). Auto-join,
        -- capped at the per-user max; overflow falls back to generic tickets.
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
          -- Dedicated activity row so the user sees the campaign entry.
          BEGIN
            INSERT INTO public.analytics (event_type, user_id, metadata)
            VALUES ('campaign_entry', p_user_id, jsonb_build_object(
              'campaign_id', v_campaign_id, 'campaign_title', v_camp_title, 'tickets_used', v_entries_added));
          EXCEPTION WHEN OTHERS THEN NULL; END;
        END IF;

        -- Overflow beyond the cap → generic ticket pool (only if admin set tickets).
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
        'tickets_earned',   v_tickets_credited,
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
