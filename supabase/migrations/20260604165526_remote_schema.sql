


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE EXTENSION IF NOT EXISTS "pg_net" WITH SCHEMA "extensions";






COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "public"."_consumer_demo_wallet_setup"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_phone text;
BEGIN
  SELECT phone INTO v_phone
  FROM public.users
  WHERE id = NEW.user_id;

  IF v_phone = '+60139991122' THEN
    UPDATE public.wallet
    SET points = 5000, tokens = 20, tickets = 20, stamps = 30
    WHERE user_id = NEW.user_id;

    UPDATE public.users
    SET tier = 'captain'
    WHERE id = NEW.user_id;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."_consumer_demo_wallet_setup"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."_credit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE public.wallet
  SET
    points  = points  + CASE WHEN p_reward_type = 'points'  THEN p_amount ELSE 0 END,
    tokens  = tokens  + CASE WHEN p_reward_type = 'tokens'  THEN p_amount ELSE 0 END,
    tickets = tickets + CASE WHEN p_reward_type = 'tickets' THEN p_amount ELSE 0 END,
    stamps  = stamps  + CASE WHEN p_reward_type = 'stamps'  THEN p_amount ELSE 0 END
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;
END;
$$;


ALTER FUNCTION "public"."_credit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."_credit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" numeric) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE public.wallet
  SET
    points  = points  + CASE WHEN p_reward_type = 'points'  THEN p_amount ELSE 0 END,
    tokens  = tokens  + CASE WHEN p_reward_type = 'tokens'  THEN p_amount ELSE 0 END,
    tickets = tickets + CASE WHEN p_reward_type = 'tickets' THEN p_amount ELSE 0 END,
    stamps  = stamps  + CASE WHEN p_reward_type = 'stamps'  THEN p_amount ELSE 0 END
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;
END;
$$;


ALTER FUNCTION "public"."_credit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."_debit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" integer) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_balance integer;
BEGIN
  -- Lock the wallet row to prevent concurrent over-spend
  SELECT
    CASE p_reward_type
      WHEN 'points'  THEN points
      WHEN 'tokens'  THEN tokens
      WHEN 'tickets' THEN tickets
      WHEN 'stamps'  THEN stamps
      ELSE NULL
    END
  INTO v_balance
  FROM public.wallet
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_balance IS NULL THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;

  IF v_balance < p_amount THEN
    RETURN FALSE;
  END IF;

  UPDATE public.wallet
  SET
    points  = points  - CASE WHEN p_reward_type = 'points'  THEN p_amount ELSE 0 END,
    tokens  = tokens  - CASE WHEN p_reward_type = 'tokens'  THEN p_amount ELSE 0 END,
    tickets = tickets - CASE WHEN p_reward_type = 'tickets' THEN p_amount ELSE 0 END,
    stamps  = stamps  - CASE WHEN p_reward_type = 'stamps'  THEN p_amount ELSE 0 END
  WHERE user_id = p_user_id;

  RETURN TRUE;
END;
$$;


ALTER FUNCTION "public"."_debit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."_touch_sheet_sync_config"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."_touch_sheet_sync_config"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_adjust_wallet"("p_user_id" "uuid", "p_points" integer DEFAULT 0, "p_tokens" integer DEFAULT 0, "p_tickets" integer DEFAULT 0, "p_stamps" integer DEFAULT 0) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_new_stamps integer;
  v_new_tier   text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Update wallet balances
  UPDATE public.wallet
  SET
    points  = GREATEST(0, points  + p_points),
    tokens  = GREATEST(0, tokens  + p_tokens),
    tickets = GREATEST(0, tickets + p_tickets),
    stamps  = GREATEST(0, stamps  + p_stamps)
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;

  -- If stamps were adjusted, sync users.total_stamps and recalculate tier
  IF p_stamps <> 0 THEN
    SELECT GREATEST(0, total_stamps + p_stamps)
    INTO v_new_stamps
    FROM public.users
    WHERE id = p_user_id;

    IF FOUND THEN
      v_new_tier := public.get_tier_for_stamps(v_new_stamps);

      UPDATE public.users
      SET total_stamps = v_new_stamps,
          tier         = v_new_tier
      WHERE id = p_user_id;
    END IF;
  END IF;
END;
$$;


ALTER FUNCTION "public"."admin_adjust_wallet"("p_user_id" "uuid", "p_points" integer, "p_tokens" integer, "p_tickets" integer, "p_stamps" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_delete_campaign_prize"("p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  DELETE FROM public.campaign_prizes WHERE id = p_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'campaign_prize_not_found: %', p_id;
  END IF;
END;
$$;


ALTER FUNCTION "public"."admin_delete_campaign_prize"("p_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_delete_user"("p_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Deleting the public.users row cascades to wallet / redemptions / history;
  -- the BEFORE DELETE trigger clears qr_master safely first.
  -- NOTE: the corresponding auth.users identity is intentionally left intact
  -- (full auth deletion requires the service-role admin API).
  DELETE FROM public.users WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_found: %', p_user_id;
  END IF;
END;
$$;


ALTER FUNCTION "public"."admin_delete_user"("p_user_id" "uuid") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."referral_config" (
    "id" integer DEFAULT 1 NOT NULL,
    "enabled" boolean DEFAULT true NOT NULL,
    "referrer_points" integer DEFAULT 100 NOT NULL,
    "referrer_tokens" integer DEFAULT 0 NOT NULL,
    "referrer_tickets" integer DEFAULT 0 NOT NULL,
    "referrer_stamps" integer DEFAULT 0 NOT NULL,
    "referee_points" integer DEFAULT 50 NOT NULL,
    "referee_tokens" integer DEFAULT 0 NOT NULL,
    "referee_tickets" integer DEFAULT 0 NOT NULL,
    "referee_stamps" integer DEFAULT 0 NOT NULL,
    "max_referrals_per_user" integer,
    "daily_referral_limit" integer,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "referral_config_id_check" CHECK (("id" = 1))
);


ALTER TABLE "public"."referral_config" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_get_referral_config"() RETURNS "public"."referral_config"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v_row public.referral_config%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_required'; END IF;
  SELECT * INTO v_row FROM public.referral_config WHERE id = 1;
  RETURN v_row;
END; $$;


ALTER FUNCTION "public"."admin_get_referral_config"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_list_redemptions"("p_limit" integer DEFAULT 200) RETURNS TABLE("id" "uuid", "redemption_code" "text", "status" "text", "points_spent" integer, "redeemed_at" timestamp with time zone, "expires_at" timestamp with time zone, "used_at" timestamp with time zone, "user_id" "uuid", "user_name" "text", "user_phone" "text", "reward_id" "uuid", "reward_name" "text", "reward_image" "text", "reward_category" "text", "used_by" "uuid", "used_by_name" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  UPDATE public.reward_redemptions
  SET    status = 'expired'
  WHERE  status = 'active' AND expires_at IS NOT NULL AND expires_at < now();

  RETURN QUERY
    SELECT rr.id, rr.redemption_code, rr.status, rr.points_spent,
           rr.redeemed_at, rr.expires_at, rr.used_at,
           rr.user_id, u.full_name, u.phone,
           rr.reward_id, rc.name, rc.image_url, rc.category,
           rr.used_by, au.full_name
    FROM  public.reward_redemptions rr
    JOIN  public.users          u  ON u.id  = rr.user_id
    JOIN  public.reward_catalog rc ON rc.id = rr.reward_id
    LEFT JOIN public.users      au ON au.id = rr.used_by
    ORDER BY rr.redeemed_at DESC
    LIMIT p_limit;
END;
$$;


ALTER FUNCTION "public"."admin_list_redemptions"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_reset_user"("p_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'user_not_found: %', p_user_id;
  END IF;

  -- Wallet back to the newly-registered baseline (1 welcome ticket).
  UPDATE public.wallet
  SET points = 0, tokens = 0, tickets = 1, stamps = 0
  WHERE user_id = p_user_id;

  -- Users row back to baseline (identity + referral_code preserved).
  UPDATE public.users
  SET total_stamps = 0, current_stamp_progress = 0, tier = 'rookie'
  WHERE id = p_user_id;

  -- Return stock for ACTIVE (unconsumed) redemptions only.
  UPDATE public.reward_catalog rc
  SET stock_remaining = LEAST(rc.stock_total, rc.stock_remaining + agg.cnt)
  FROM (
    SELECT reward_id, COUNT(*)::int AS cnt
    FROM public.reward_redemptions
    WHERE user_id = p_user_id AND status = 'active'
    GROUP BY reward_id
  ) agg
  WHERE rc.id = agg.reward_id;

  -- Clear all per-user activity/progress history.
  DELETE FROM public.reward_redemptions         WHERE user_id = p_user_id;
  DELETE FROM public.campaign_entries           WHERE user_id = p_user_id;
  DELETE FROM public.spin_history               WHERE user_id = p_user_id;
  DELETE FROM public.claim_history              WHERE user_id = p_user_id;
  DELETE FROM public.mission_progress           WHERE user_id = p_user_id;
  DELETE FROM public.mission_condition_progress WHERE user_id = p_user_id;
  DELETE FROM public.daily_streaks              WHERE user_id = p_user_id;
  DELETE FROM public.scan_history               WHERE user_id = p_user_id;
  DELETE FROM public.analytics                  WHERE user_id = p_user_id;
  DELETE FROM public.referrals
    WHERE referrer_id = p_user_id OR referred_user_id = p_user_id;

  -- Release QR codes and reset their PIN security state.
  UPDATE public.qr_security qs
  SET failed_attempt_count = 0, locked_until = NULL, last_attempt_at = NULL
  FROM public.qr_master qm
  WHERE qm.code = qs.qr_code AND qm.used_by = p_user_id;

  UPDATE public.qr_master
  SET is_used = FALSE, used_by = NULL, used_at = NULL
  WHERE used_by = p_user_id;
END;
$$;


ALTER FUNCTION "public"."admin_reset_user"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_reset_wallet"("p_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  UPDATE public.wallet
  SET points = 0, tokens = 0, tickets = 0, stamps = 0
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;

  UPDATE public.users
  SET total_stamps = 0, current_stamp_progress = 0, tier = 'rookie'
  WHERE id = p_user_id;
END;
$$;


ALTER FUNCTION "public"."admin_reset_wallet"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_update_redemption_status"("p_redemption_id" "uuid", "p_status" "text", "p_used_by" "uuid" DEFAULT NULL::"uuid", "p_refund" boolean DEFAULT false) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_row     public.reward_redemptions%ROWTYPE;
  v_admin   uuid := auth.uid();
  v_did_refund boolean := false;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;
  IF p_status NOT IN ('active', 'used', 'expired', 'cancelled') THEN
    RAISE EXCEPTION 'invalid_status: %', p_status;
  END IF;

  SELECT * INTO v_row FROM public.reward_redemptions WHERE id = p_redemption_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'redemption_not_found: %', p_redemption_id;
  END IF;

  -- Cancel & refund: credit points back + restore stock, exactly once,
  -- and only when leaving a non-cancelled state (guards against double refund).
  IF p_status = 'cancelled' AND p_refund AND v_row.status <> 'cancelled' THEN
    PERFORM public._credit_wallet(v_row.user_id, 'points', v_row.points_spent::numeric);
    UPDATE public.reward_catalog
       SET stock_remaining = stock_remaining + 1
     WHERE id = v_row.reward_id;
    v_did_refund := true;
  END IF;

  UPDATE public.reward_redemptions
  SET
    status     = p_status,
    -- 'used' stamps consumption; reverting to 'active' clears it.
    used_at    = CASE WHEN p_status = 'used'   THEN now()
                      WHEN p_status = 'active' THEN NULL
                      ELSE used_at END,
    used_by    = CASE WHEN p_status = 'used'   THEN COALESCE(p_used_by, v_admin)
                      WHEN p_status = 'active' THEN NULL
                      ELSE used_by END,
    -- Reactivating an expired redemption gives it a fresh 30-day window.
    expires_at = CASE WHEN p_status = 'active' AND v_row.status = 'expired'
                      THEN now() + interval '30 days'
                      ELSE expires_at END
  WHERE id = p_redemption_id;

  -- Audit trail via the existing analytics table. Uses the allowed
  -- 'reward_redeem' event_type (the analytics CHECK constraint) and records
  -- the lifecycle action in metadata. Non-fatal.
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'reward_redeem', v_row.user_id,
      jsonb_build_object(
        'action',        'status_change',
        'redemption_id', p_redemption_id,
        'from_status',   v_row.status,
        'to_status',     p_status,
        'refunded',      v_did_refund,
        'points',        v_row.points_spent,
        'admin_id',      v_admin
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;
END;
$$;


ALTER FUNCTION "public"."admin_update_redemption_status"("p_redemption_id" "uuid", "p_status" "text", "p_used_by" "uuid", "p_refund" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_update_referral_config"("p_enabled" boolean, "p_referrer_points" integer, "p_referrer_tokens" integer, "p_referrer_tickets" integer, "p_referrer_stamps" integer, "p_referee_points" integer, "p_referee_tokens" integer, "p_referee_tickets" integer, "p_referee_stamps" integer, "p_max_referrals_per_user" integer, "p_daily_referral_limit" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_required'; END IF;
  UPDATE public.referral_config SET
    enabled = p_enabled,
    referrer_points = GREATEST(0, p_referrer_points),
    referrer_tokens = GREATEST(0, p_referrer_tokens),
    referrer_tickets = GREATEST(0, p_referrer_tickets),
    referrer_stamps = GREATEST(0, p_referrer_stamps),
    referee_points = GREATEST(0, p_referee_points),
    referee_tokens = GREATEST(0, p_referee_tokens),
    referee_tickets = GREATEST(0, p_referee_tickets),
    referee_stamps = GREATEST(0, p_referee_stamps),
    max_referrals_per_user = p_max_referrals_per_user,
    daily_referral_limit = p_daily_referral_limit,
    updated_at = now()
  WHERE id = 1;
END; $$;


ALTER FUNCTION "public"."admin_update_referral_config"("p_enabled" boolean, "p_referrer_points" integer, "p_referrer_tokens" integer, "p_referrer_tickets" integer, "p_referrer_stamps" integer, "p_referee_points" integer, "p_referee_tokens" integer, "p_referee_tickets" integer, "p_referee_stamps" integer, "p_max_referrals_per_user" integer, "p_daily_referral_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_upsert_campaign_prize"("p_campaign_id" "uuid", "p_prize_id" "uuid", "p_rank_label" "text" DEFAULT 'Grand Prize'::"text", "p_sort_order" integer DEFAULT 1, "p_quantity" integer DEFAULT 1, "p_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.campaign_prizes (
      campaign_id, prize_id, rank_label, sort_order, quantity
    )
    VALUES (p_campaign_id, p_prize_id, p_rank_label, p_sort_order, p_quantity)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.campaign_prizes
    SET
      prize_id    = p_prize_id,
      rank_label  = p_rank_label,
      sort_order  = p_sort_order,
      quantity    = p_quantity
    WHERE id = p_id AND campaign_id = p_campaign_id
    RETURNING id INTO v_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'campaign_prize_not_found: %', p_id;
    END IF;
  END IF;

  RETURN v_id;
END;
$$;


ALTER FUNCTION "public"."admin_upsert_campaign_prize"("p_campaign_id" "uuid", "p_prize_id" "uuid", "p_rank_label" "text", "p_sort_order" integer, "p_quantity" integer, "p_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."claim_daily_streak"("p_user_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_streak_row   public.daily_streaks%ROWTYPE;
  v_today        date := current_date;
  v_yesterday    date := current_date - 1;
  v_new_streak   integer;
  v_tokens       integer;
  v_next_tokens  integer;
BEGIN
  -- Auth check
  IF auth.uid() <> p_user_id AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('result', 'unauthorized');
  END IF;

  -- Get or create streak row
  SELECT * INTO v_streak_row
  FROM public.daily_streaks
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.daily_streaks (user_id, current_streak, longest_streak, last_claim_date, total_days)
    VALUES (p_user_id, 0, 0, NULL, 0)
    RETURNING * INTO v_streak_row;
  END IF;

  -- Already claimed today?
  IF v_streak_row.last_claim_date = v_today THEN
    v_next_tokens := public.streak_day_reward(v_streak_row.current_streak + 1);
    RETURN jsonb_build_object(
      'result',             'already_claimed',
      'current_streak',     v_streak_row.current_streak,
      'next_reward_tokens', v_next_tokens,
      'tokens_earned',      0
    );
  END IF;

  -- Calculate new streak
  IF v_streak_row.last_claim_date = v_yesterday THEN
    v_new_streak := v_streak_row.current_streak + 1;
  ELSE
    v_new_streak := 1;
  END IF;

  -- Tokens for this claim
  v_tokens := public.streak_day_reward(v_new_streak);

  -- Award tokens to wallet
  UPDATE public.wallet
  SET tokens = tokens + v_tokens
  WHERE user_id = p_user_id;

  -- Update streak record
  UPDATE public.daily_streaks
  SET
    current_streak  = v_new_streak,
    longest_streak  = GREATEST(longest_streak, v_new_streak),
    last_claim_date = v_today,
    total_days      = total_days + 1,
    updated_at      = now()
  WHERE user_id = p_user_id;

  -- Log to analytics so it appears in Recent Activities + Transaction History
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'daily_claim',
      p_user_id,
      jsonb_build_object(
        'tokens_earned',  v_tokens,
        'streak_day',     v_new_streak
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Next day preview
  v_next_tokens := public.streak_day_reward(v_new_streak + 1);

  RETURN jsonb_build_object(
    'result',             'claimed',
    'tokens_earned',      v_tokens,
    'current_streak',     v_new_streak,
    'next_reward_tokens', v_next_tokens
  );
END;
$$;


ALTER FUNCTION "public"."claim_daily_streak"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."claim_qr"("p_user_id" "uuid", "p_qr_code" "text", "p_pin" "text") RETURNS TABLE("result" "text", "tokens_earned" numeric, "stamps_earned" integer, "locked_until" timestamp with time zone, "attempts_remaining" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_qr              RECORD;
  v_sec             RECORD;
  v_mapping         RECORD;
  v_multiplier      numeric;
  v_base_tokens     numeric  := 1.0;
  v_final_tokens    numeric;
  v_merchant_id     uuid     := NULL;
  v_location_id     uuid     := NULL;
  v_campaign_id     uuid     := NULL;
  v_max_attempts    integer;
  v_lockout_mins    integer;
  v_new_count       integer;
  v_new_stamps      integer;
  v_new_tier        text;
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

  -- qr_merchant_mapping has NO location_id column — omitted intentionally.
  SELECT merchant_id, campaign_id, COALESCE(token_reward, 1.0) AS token_reward
  INTO v_mapping FROM public.qr_merchant_mapping WHERE qr_code = p_qr_code;
  IF FOUND THEN
    v_merchant_id := v_mapping.merchant_id;
    v_campaign_id := v_mapping.campaign_id;
    v_base_tokens := v_mapping.token_reward;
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

  BEGIN
    INSERT INTO public.claim_history (user_id, qr_id, merchant_id, location_id, campaign_id,
                                      tokens_earned, stamps_earned, tier_multiplier, base_token_reward)
    VALUES (p_user_id, v_qr.id, v_merchant_id, v_location_id, v_campaign_id,
            v_final_tokens, 1, v_multiplier, v_base_tokens);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Analytics now includes stamps_earned so Transaction History and
  -- Notifications can display the complete reward (tokens + stamps).
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('qr_claim', p_user_id,
      jsonb_build_object(
        'qr_code',       p_qr_code,
        'tokens_earned', v_final_tokens,
        'stamps_earned', 1,
        'multiplier',    v_multiplier
      ));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN PERFORM public.increment_mission_progress(p_user_id, 'scan_qr', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'claimed'::text, v_final_tokens, 1::integer, NULL::timestamptz, NULL::integer;
END;
$$;


ALTER FUNCTION "public"."claim_qr"("p_user_id" "uuid", "p_qr_code" "text", "p_pin" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."clear_qr_master_on_user_delete"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Clear all three fields together (the FK's ON DELETE SET NULL would clear
  -- only used_by and leave used_at, violating qr_master_used_fields_consistent).
  UPDATE public.qr_master
  SET is_used = FALSE, used_by = NULL, used_at = NULL
  WHERE used_by = OLD.id;
  RETURN OLD;
END;
$$;


ALTER FUNCTION "public"."clear_qr_master_on_user_delete"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."complete_mission"("p_user_id" "uuid", "p_mission_id" "uuid", "p_period_key" "text" DEFAULT NULL::"text") RETURNS TABLE("result" "text", "progress" integer, "action_count" integer, "reward_credited" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_mission      RECORD;
  v_prog         RECORD;
  v_period       text;
BEGIN
  -- Caller must be who they claim
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Load mission
  SELECT id, type, is_active, action_count, reward_type, reward_amount,
         valid_from, valid_until
  INTO v_mission
  FROM public.missions
  WHERE id = p_mission_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, 0, 0, false;
    RETURN;
  END IF;

  IF NOT v_mission.is_active
     OR (v_mission.valid_from  IS NOT NULL AND v_mission.valid_from  > now())
     OR (v_mission.valid_until IS NOT NULL AND v_mission.valid_until <= now())
  THEN
    RETURN QUERY SELECT 'not_active'::text, 0, v_mission.action_count, false;
    RETURN;
  END IF;

  -- Determine effective period key
  v_period := CASE v_mission.type
    WHEN 'daily'  THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
    WHEN 'weekly' THEN to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW')
    ELSE p_period_key
  END;

  -- Read existing progress row
  IF v_period IS NOT NULL THEN
    SELECT progress, completed INTO v_prog
    FROM public.mission_progress
    WHERE mission_id = p_mission_id
      AND user_id    = p_user_id
      AND period_key = v_period;
  ELSE
    SELECT progress, completed INTO v_prog
    FROM public.mission_progress
    WHERE mission_id = p_mission_id
      AND user_id    = p_user_id
      AND period_key IS NULL;
  END IF;

  -- Already completed this period
  IF FOUND AND v_prog.completed THEN
    RETURN QUERY SELECT 'already_completed'::text, v_prog.progress, v_mission.action_count, false;
    RETURN;
  END IF;

  -- Upsert progress and mark complete atomically
  IF v_period IS NOT NULL THEN
    INSERT INTO public.mission_progress
      (mission_id, user_id, progress, completed, completed_at, period_key)
    VALUES
      (p_mission_id, p_user_id, v_mission.action_count, TRUE, now(), v_period)
    ON CONFLICT (mission_id, user_id, period_key)
      WHERE period_key IS NOT NULL
    DO UPDATE SET
      progress     = v_mission.action_count,
      completed    = TRUE,
      completed_at = now();
  ELSE
    INSERT INTO public.mission_progress
      (mission_id, user_id, progress, completed, completed_at, period_key)
    VALUES
      (p_mission_id, p_user_id, v_mission.action_count, TRUE, now(), NULL)
    ON CONFLICT (mission_id, user_id)
      WHERE period_key IS NULL
    DO UPDATE SET
      progress     = v_mission.action_count,
      completed    = TRUE,
      completed_at = now();
  END IF;

  -- Credit reward
  PERFORM public._credit_wallet(p_user_id, v_mission.reward_type, v_mission.reward_amount);

  -- Log analytics
  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'mission_complete',
    p_user_id,
    jsonb_build_object(
      'mission_id',    p_mission_id,
      'mission_type',  v_mission.type,
      'reward_type',   v_mission.reward_type,
      'reward_amount', v_mission.reward_amount,
      'period_key',    v_period
    )
  );

  RETURN QUERY SELECT
    'completed'::text,
    v_mission.action_count,
    v_mission.action_count,
    true;
END;
$$;


ALTER FUNCTION "public"."complete_mission"("p_user_id" "uuid", "p_mission_id" "uuid", "p_period_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."draw_campaign_winner"("p_campaign_id" "uuid") RETURNS TABLE("result" "text", "winner_user_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_campaign    RECORD;
  v_grand_total bigint := 0;
  v_random      bigint;
  v_winner_id   uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Lock campaign to prevent concurrent draws
  SELECT id, status, prize_id INTO v_campaign
  FROM public.campaigns
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'campaign_not_found'::text, NULL::uuid;
    RETURN;
  END IF;

  IF v_campaign.status = 'completed' THEN
    RETURN QUERY SELECT 'already_drawn'::text, NULL::uuid;
    RETURN;
  END IF;

  -- Total ticket pool
  SELECT COALESCE(SUM(tickets_used), 0) INTO v_grand_total
  FROM public.campaign_entries
  WHERE campaign_id = p_campaign_id;

  IF v_grand_total = 0 THEN
    RETURN QUERY SELECT 'no_entries'::text, NULL::uuid;
    RETURN;
  END IF;

  -- Weighted random pick: random in [0, grand_total)
  v_random := floor(random() * v_grand_total)::bigint;

  -- Walk cumulative weights; first user whose running total exceeds
  -- v_random is the winner.
  SELECT user_id INTO v_winner_id
  FROM (
    SELECT
      user_id,
      SUM(tickets_used) OVER (ORDER BY user_id ROWS UNBOUNDED PRECEDING) AS cum_weight
    FROM (
      SELECT user_id, SUM(tickets_used) AS tickets_used
      FROM public.campaign_entries
      WHERE campaign_id = p_campaign_id
      GROUP BY user_id
    ) agg
  ) ranked
  WHERE cum_weight > v_random
  ORDER BY cum_weight
  LIMIT 1;

  -- Mark campaign complete with winner
  UPDATE public.campaigns
  SET
    winner_user_id = v_winner_id,
    status         = 'completed'
  WHERE id = p_campaign_id;

  -- Decrement prize stock
  UPDATE public.prizes
  SET stock_remaining = GREATEST(stock_remaining - 1, 0)
  WHERE id = v_campaign.prize_id;

  -- Log analytics
  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'campaign_entry',      -- closest available; metadata identifies draw
    auth.uid(),
    jsonb_build_object(
      'admin_action',   'draw_winner',
      'campaign_id',    p_campaign_id,
      'winner_user_id', v_winner_id,
      'total_tickets',  v_grand_total
    )
  );

  RETURN QUERY SELECT 'winner_drawn'::text, v_winner_id;
END;
$$;


ALTER FUNCTION "public"."draw_campaign_winner"("p_campaign_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enter_campaign"("p_user_id" "uuid", "p_campaign_id" "uuid", "p_tickets" integer) RETURNS TABLE("result" "text", "tickets_used" integer, "tickets_remaining" integer, "total_entered" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_campaign       RECORD;
  v_already_in     integer := 0;
  v_wallet_tickets integer;
  v_debited        boolean;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  IF p_tickets <= 0 THEN
    RAISE EXCEPTION 'tickets_must_be_positive';
  END IF;

  -- Lock campaign row to prevent concurrent status changes during entry
  SELECT id, status, end_date, max_tickets_per_user
  INTO v_campaign
  FROM public.campaigns
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'campaign_not_found'::text,
                        NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  IF v_campaign.status <> 'active' THEN
    RETURN QUERY SELECT 'campaign_not_active'::text,
                        NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  IF v_campaign.end_date <= now() THEN
    RETURN QUERY SELECT 'campaign_expired'::text,
                        NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  -- Sum user's existing entries for this campaign.
  -- Use explicit alias `ce` to avoid ambiguity with RETURNS TABLE column `tickets_used`.
  SELECT COALESCE(SUM(ce.tickets_used), 0) INTO v_already_in
  FROM public.campaign_entries ce
  WHERE ce.campaign_id = p_campaign_id
    AND ce.user_id     = p_user_id;

  IF (v_already_in + p_tickets) > v_campaign.max_tickets_per_user THEN
    RETURN QUERY SELECT 'ticket_cap_exceeded'::text,
                        NULL::integer, NULL::integer, v_already_in::integer;
    RETURN;
  END IF;

  -- Debit tickets from wallet (acquires wallet row lock)
  v_debited := public._debit_wallet(p_user_id, 'tickets', p_tickets);

  IF NOT v_debited THEN
    RETURN QUERY SELECT 'insufficient_tickets'::text,
                        NULL::integer, NULL::integer, v_already_in::integer;
    RETURN;
  END IF;

  -- Record the entry
  INSERT INTO public.campaign_entries (campaign_id, user_id, tickets_used)
  VALUES (p_campaign_id, p_user_id, p_tickets);

  -- Read updated wallet balance
  SELECT w.tickets INTO v_wallet_tickets
  FROM public.wallet w
  WHERE w.user_id = p_user_id;

  -- Sum total entries for this user in this campaign (including this one)
  SELECT COALESCE(SUM(ce2.tickets_used), 0) INTO v_already_in
  FROM public.campaign_entries ce2
  WHERE ce2.campaign_id = p_campaign_id
    AND ce2.user_id     = p_user_id;

  -- Advance enter_campaign mission progress (non-fatal — must not block the entry)
  BEGIN
    PERFORM public.increment_mission_progress(p_user_id, 'enter_campaign', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'entered'::text,
                      p_tickets::integer,
                      v_wallet_tickets::integer,
                      v_already_in::integer;
END;
$$;


ALTER FUNCTION "public"."enter_campaign"("p_user_id" "uuid", "p_campaign_id" "uuid", "p_tickets" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_qr_batch"("p_size" integer, "p_admin_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "statement_timeout" TO '120s'
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_batch_id      uuid;
  v_max_seq       bigint;
  v_start_seq     bigint;
  v_end_seq       bigint;
  v_edge_base_url text;
  v_service_key   text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  IF p_size < 1 OR p_size > 500000 THEN
    RAISE EXCEPTION 'invalid_batch_size: must be between 1 and 500000';
  END IF;

  -- Atomically claim sequence range
  SELECT value::bigint INTO v_max_seq
  FROM public.system_config
  WHERE key = 'qr_sequence_current'
  FOR UPDATE;

  v_start_seq := v_max_seq + 1;
  v_end_seq   := v_max_seq + p_size;

  IF v_end_seq > 99999999 THEN
    RAISE EXCEPTION 'sequence_exhausted: maximum 99,999,999 codes reached';
  END IF;

  UPDATE public.system_config
  SET value = v_end_seq::text
  WHERE key = 'qr_sequence_current';

  -- Create batch record
  INSERT INTO public.qr_batches (
    size, generated_by,
    start_sequence, end_sequence,
    generation_status
  )
  VALUES (
    p_size, p_admin_id,
    v_start_seq, v_end_seq,
    'pending'
  )
  RETURNING id INTO v_batch_id;

  -- Bulk-insert QR master rows using new XXXX-XXXX format
  INSERT INTO public.qr_master (code, batch_id)
  SELECT
    'DABO-' || public.to_dabo_serial(gs),
    v_batch_id
  FROM generate_series(v_start_seq, v_end_seq) AS gs;

  -- PIN generation (set-based, weak-PIN filtered)
  LOOP
    WITH candidates AS (
      SELECT
        qm.code,
        lpad((floor(random() * 1000000))::bigint::text, 6, '0') AS candidate_pin
      FROM public.qr_master qm
      LEFT JOIN public.qr_security qs ON qs.qr_code = qm.code
      WHERE qm.batch_id = v_batch_id AND qs.id IS NULL
    )
    INSERT INTO public.qr_security (qr_code, pin)
    SELECT code, candidate_pin FROM candidates
    WHERE NOT public.is_weak_pin(candidate_pin)
    ON CONFLICT (qr_code) DO NOTHING;

    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.qr_master qm
      LEFT JOIN public.qr_security qs ON qs.qr_code = qm.code
      WHERE qm.batch_id = v_batch_id AND qs.id IS NULL
    );
  END LOOP;

  -- Mark as generating
  UPDATE public.qr_batches
  SET generation_status = 'generating', generation_started_at = now()
  WHERE id = v_batch_id;

  -- Fire Edge Function via pg_net
  SELECT value INTO v_edge_base_url FROM public.system_config WHERE key = 'edge_function_base_url';
  SELECT value INTO v_service_key   FROM public.system_config WHERE key = 'service_role_key';

  IF v_edge_base_url IS NOT NULL
     AND v_edge_base_url NOT LIKE '%<project-ref>%'
     AND v_service_key IS NOT NULL
     AND v_service_key <> ''
  THEN
    PERFORM net.http_post(
      url     := v_edge_base_url || '/generate-qr-images',
      headers := jsonb_build_object(
        'Content-Type',  'application/json',
        'Authorization', 'Bearer ' || v_service_key
      ),
      body    := jsonb_build_object('batch_id', v_batch_id),
      timeout_milliseconds := 5000
    );
  END IF;

  RETURN v_batch_id;
END;
$$;


ALTER FUNCTION "public"."generate_qr_batch"("p_size" integer, "p_admin_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_qr_export"("p_batch_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_service_key   text;
  v_qr_base_url   text;
  v_edge_base_url text;
  v_batch         record;
  v_start_fmt     text;
  v_end_fmt       text;
  v_row_count     bigint;
  v_csv           text;
BEGIN
  SET LOCAL row_security = OFF;
  SET LOCAL work_mem = '256MB';

  -- ── 1. Load config ─────────────────────────────────────────────────────
  SELECT value INTO v_service_key   FROM public.system_config WHERE key = 'service_role_key';
  SELECT value INTO v_qr_base_url   FROM public.system_config WHERE key = 'qr_base_url';
  SELECT value INTO v_edge_base_url FROM public.system_config WHERE key = 'edge_function_base_url';

  IF v_service_key IS NULL OR v_service_key = '' THEN
    UPDATE public.qr_batches SET generation_status = 'failed',
      error_message = 'service_role_key not set in system_config' WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'service_role_key not configured');
  END IF;

  IF v_edge_base_url IS NULL OR v_edge_base_url LIKE '%<project-ref>%' THEN
    UPDATE public.qr_batches SET generation_status = 'failed',
      error_message = 'edge_function_base_url not configured in system_config' WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'edge_function_base_url not configured');
  END IF;

  v_qr_base_url := COALESCE(NULLIF(trim(v_qr_base_url), ''), 'https://app.daborewards.com');

  -- ── 2. Batch info ──────────────────────────────────────────────────────
  SELECT start_sequence, end_sequence INTO v_batch
  FROM public.qr_batches WHERE id = p_batch_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'batch not found');
  END IF;

  v_start_fmt := lpad((v_batch.start_sequence / 10000)::text, 4, '0') || '-' ||
                 lpad((v_batch.start_sequence % 10000)::text, 4, '0');
  v_end_fmt   := lpad((v_batch.end_sequence   / 10000)::text, 4, '0') || '-' ||
                 lpad((v_batch.end_sequence   % 10000)::text, 4, '0');

  -- ── 3. Verify rows exist ───────────────────────────────────────────────
  SELECT COUNT(*) INTO v_row_count
  FROM public.qr_master   m
  JOIN public.qr_security s ON s.qr_code = m.code
  WHERE m.batch_id = p_batch_id;

  IF v_row_count = 0 THEN
    UPDATE public.qr_batches SET generation_status = 'failed',
      error_message = 'No QR codes found for batch' WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'empty batch');
  END IF;

  -- ── 4. Build full CSV in Postgres ──────────────────────────────────────
  SELECT
    'QR URL,Serial,PIN' || chr(13) || chr(10) ||
    string_agg(
      '"' || (v_qr_base_url || '/q/' || m.code) || '",'
      || '"' || m.code || '",'
      || '"' || s.pin  || '"',
      chr(13) || chr(10)
      ORDER BY m.code
    )
  INTO v_csv
  FROM public.qr_master   m
  JOIN public.qr_security s ON s.qr_code = m.code
  WHERE m.batch_id = p_batch_id;

  IF v_csv IS NULL THEN
    UPDATE public.qr_batches SET generation_status = 'failed',
      error_message = 'string_agg returned NULL for ' || v_row_count || ' rows'
    WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'string_agg null', 'row_count', v_row_count);
  END IF;

  -- ── 5. Store CSV + signal Edge Function to upload ──────────────────────
  UPDATE public.qr_batches
  SET csv_data          = v_csv,
      generation_status = 'generating',
      error_message     = NULL
  WHERE id = p_batch_id;

  PERFORM net.http_post(
    url     := v_edge_base_url || '/generate-qr-images',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || v_service_key
    ),
    body    := jsonb_build_object('batch_id', p_batch_id, 'action', 'upload'),
    timeout_milliseconds := 10000
  );

  RETURN jsonb_build_object('ok', true, 'row_count', v_row_count,
                             'range', v_start_fmt || '_to_' || v_end_fmt);
END;
$$;


ALTER FUNCTION "public"."generate_qr_export"("p_batch_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_campaign_scan_performance"() RETURNS TABLE("campaign_id" "uuid", "campaign_title" "text", "scan_count" bigint, "total_tokens" bigint, "total_stamps" bigint)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT
    campaign_id,
    campaign_title,
    COUNT(*)              AS scan_count,
    SUM(token_reward)     AS total_tokens,
    SUM(stamp_reward)     AS total_stamps
  FROM public.scan_history
  WHERE campaign_id IS NOT NULL
  GROUP BY campaign_id, campaign_title
  ORDER BY scan_count DESC;
$$;


ALTER FUNCTION "public"."get_campaign_scan_performance"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_city_distribution"("p_limit" integer DEFAULT 10) RETURNS TABLE("city" "text", "state" "text", "country" "text", "scan_count" bigint)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT
    city,
    state,
    country,
    COUNT(*) AS scan_count
  FROM public.scan_history
  WHERE city IS NOT NULL
  GROUP BY city, state, country
  ORDER BY scan_count DESC
  LIMIT p_limit;
$$;


ALTER FUNCTION "public"."get_city_distribution"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_daily_scan_data"("p_days" integer DEFAULT 30) RETURNS TABLE("scan_date" "date", "scan_count" bigint)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT
    created_at::date      AS scan_date,
    COUNT(*)              AS scan_count
  FROM public.scan_history
  WHERE created_at >= now() - (p_days || ' days')::interval
  GROUP BY created_at::date
  ORDER BY scan_date ASC;
$$;


ALTER FUNCTION "public"."get_daily_scan_data"("p_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_hourly_scan_data"("p_days" integer DEFAULT 7) RETURNS TABLE("hour_bucket" timestamp with time zone, "scan_count" bigint)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT
    date_trunc('hour', created_at) AS hour_bucket,
    COUNT(*)                       AS scan_count
  FROM public.scan_history
  WHERE created_at >= now() - (p_days || ' days')::interval
  GROUP BY date_trunc('hour', created_at)
  ORDER BY hour_bucket ASC;
$$;


ALTER FUNCTION "public"."get_hourly_scan_data"("p_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_location_consent_stats"() RETURNS TABLE("location_source" "text", "scan_count" bigint, "percentage" numeric)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  WITH totals AS (
    SELECT COUNT(*) AS grand_total FROM public.scan_history
  )
  SELECT
    COALESCE(location_source, 'none') AS location_source,
    COUNT(*)                          AS scan_count,
    ROUND(
      COUNT(*) * 100.0 / NULLIF((SELECT grand_total FROM totals), 0),
      1
    )                                 AS percentage
  FROM public.scan_history
  GROUP BY location_source
  ORDER BY scan_count DESC;
$$;


ALTER FUNCTION "public"."get_location_consent_stats"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_merchant_scan_leaderboard"("p_limit" integer DEFAULT 10) RETURNS TABLE("merchant_id" "uuid", "merchant_name" "text", "scan_count" bigint, "last_scan_at" timestamp with time zone)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT
    merchant_id,
    merchant_name,
    COUNT(*)             AS scan_count,
    MAX(created_at)      AS last_scan_at
  FROM public.scan_history
  WHERE merchant_id IS NOT NULL
  GROUP BY merchant_id, merchant_name
  ORDER BY scan_count DESC
  LIMIT p_limit;
$$;


ALTER FUNCTION "public"."get_merchant_scan_leaderboard"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_qr_batch_export_page"("p_batch_id" "uuid", "p_limit" integer, "p_offset" integer) RETURNS TABLE("code" "text", "pin" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  SELECT m.code, s.pin
  FROM   public.qr_master   m
  JOIN   public.qr_security s ON s.qr_code = m.code
  WHERE  m.batch_id = p_batch_id
  ORDER  BY m.code
  LIMIT  p_limit
  OFFSET p_offset;
$$;


ALTER FUNCTION "public"."get_qr_batch_export_page"("p_batch_id" "uuid", "p_limit" integer, "p_offset" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_referral_invite"("p_code" "text") RETURNS TABLE("valid" boolean, "referrer_first_name" "text", "referrer_phone_masked" "text", "enabled" boolean, "referee_points" integer, "referee_tokens" integer, "referee_tickets" integer, "referee_stamps" integer)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT
    (u.id IS NOT NULL)                                       AS valid,
    COALESCE(u.first_name, split_part(u.full_name, ' ', 1))  AS referrer_first_name,
    public.mask_phone(u.phone)                               AS referrer_phone_masked,
    COALESCE(c.enabled, true)                                AS enabled,
    COALESCE(c.referee_points, 0),
    COALESCE(c.referee_tokens, 0),
    COALESCE(c.referee_tickets, 0),
    COALESCE(c.referee_stamps, 0)
  FROM (SELECT 1) AS dummy
  LEFT JOIN public.users u
    ON u.referral_code = upper(trim(coalesce(p_code, '')))
   AND coalesce(trim(p_code), '') <> ''
  LEFT JOIN public.referral_config c ON c.id = 1;
$$;


ALTER FUNCTION "public"."get_referral_invite"("p_code" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_referral_rewards"() RETURNS TABLE("enabled" boolean, "points" integer, "tokens" integer, "tickets" integer, "stamps" integer)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT enabled, referrer_points, referrer_tokens, referrer_tickets, referrer_stamps
  FROM public.referral_config
  WHERE id = 1;
$$;


ALTER FUNCTION "public"."get_referral_rewards"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_repeat_scan_count"() RETURNS TABLE("repeat_users" bigint, "total_users" bigint, "repeat_rate" numeric)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  WITH user_scan_counts AS (
    SELECT user_id, COUNT(*) AS cnt
    FROM public.scan_history
    WHERE user_id IS NOT NULL
    GROUP BY user_id
  )
  SELECT
    COUNT(*) FILTER (WHERE cnt > 1)  AS repeat_users,
    COUNT(*)                          AS total_users,
    ROUND(
      COUNT(*) FILTER (WHERE cnt > 1) * 100.0 / NULLIF(COUNT(*), 0),
      1
    )                                 AS repeat_rate
  FROM user_scan_counts;
$$;


ALTER FUNCTION "public"."get_repeat_scan_count"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_state_distribution"("p_limit" integer DEFAULT 10) RETURNS TABLE("state" "text", "country" "text", "scan_count" bigint)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT
    state,
    country,
    COUNT(*) AS scan_count
  FROM public.scan_history
  WHERE state IS NOT NULL
  GROUP BY state, country
  ORDER BY scan_count DESC
  LIMIT p_limit;
$$;


ALTER FUNCTION "public"."get_state_distribution"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_streak_status"("p_user_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_row         public.daily_streaks%ROWTYPE;
  v_today       date := current_date;
  v_can_claim   boolean;
  v_next_tokens integer;
  v_schedule    jsonb;
BEGIN
  IF auth.uid() <> p_user_id AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('result', 'unauthorized');
  END IF;

  SELECT * INTO v_row FROM public.daily_streaks WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    -- New user: never claimed
    v_can_claim   := TRUE;
    v_next_tokens := public.streak_day_reward(1);
    RETURN jsonb_build_object(
      'current_streak',     0,
      'longest_streak',     0,
      'last_claim_date',    NULL,
      'can_claim_today',    TRUE,
      'next_reward_tokens', v_next_tokens,
      'total_days',         0
    );
  END IF;

  v_can_claim   := (v_row.last_claim_date IS DISTINCT FROM v_today);
  v_next_tokens := public.streak_day_reward(
    CASE WHEN v_can_claim THEN v_row.current_streak + 1 ELSE v_row.current_streak END
  );

  RETURN jsonb_build_object(
    'current_streak',     v_row.current_streak,
    'longest_streak',     v_row.longest_streak,
    'last_claim_date',    v_row.last_claim_date,
    'can_claim_today',    v_can_claim,
    'next_reward_tokens', v_next_tokens,
    'total_days',         v_row.total_days
  );
END;
$$;


ALTER FUNCTION "public"."get_streak_status"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_system_config_int"("p_key" "text", "p_default" integer) RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE(
    (SELECT value::integer FROM public.system_config WHERE key = p_key),
    p_default
  );
$$;


ALTER FUNCTION "public"."get_system_config_int"("p_key" "text", "p_default" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_tier_for_stamps"("p_stamps" integer) RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE(
    (SELECT slug FROM public.tiers
     WHERE min_stamps <= p_stamps
     ORDER BY min_stamps DESC
     LIMIT 1),
    'rookie'
  );
$$;


ALTER FUNCTION "public"."get_tier_for_stamps"("p_stamps" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_tier_multiplier"("p_user_id" "uuid") RETURNS numeric
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE(t.token_multiplier, 1.0)
  FROM public.users u
  JOIN public.tiers t ON t.slug = u.tier
  WHERE u.id = p_user_id;
$$;


ALTER FUNCTION "public"."get_tier_multiplier"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_redemptions"("p_user_id" "uuid") RETURNS TABLE("id" "uuid", "reward_id" "uuid", "reward_name" "text", "reward_image" "text", "points_spent" integer, "status" "text", "redeemed_at" timestamp with time zone, "expires_at" timestamp with time zone, "used_at" timestamp with time zone, "redemption_code" "text", "reward_description" "text", "reward_category" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
#variable_conflict use_column
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() AND NOT public.is_admin() THEN
    RETURN;
  END IF;

  UPDATE public.reward_redemptions
  SET    status     = 'expired'
  WHERE  user_id    = p_user_id
    AND  status     = 'active'
    AND  expires_at IS NOT NULL
    AND  expires_at < now();

  RETURN QUERY
    SELECT rr.id, rr.reward_id, rc.name, rc.image_url, rr.points_spent,
           rr.status, rr.redeemed_at, rr.expires_at, rr.used_at, rr.redemption_code,
           rc.description, rc.category
    FROM  public.reward_redemptions rr
    JOIN  public.reward_catalog     rc ON rc.id = rr.reward_id
    WHERE rr.user_id = p_user_id
    ORDER BY rr.redeemed_at DESC;
END;
$$;


ALTER FUNCTION "public"."get_user_redemptions"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."import_merchant_mapping"("p_rows" "jsonb", "p_admin_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."import_merchant_mapping"("p_rows" "jsonb", "p_admin_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."increment_mission_progress"("p_user_id" "uuid", "p_action_type" "text", "p_period_key" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_mission          RECORD;
  v_condition        RECORD;
  v_progress_row     RECORD;
  v_cond_done        RECORD;
  v_effective_period text;
  v_all_complete     boolean;
  v_existing_prog    integer;
  v_existing_done    boolean;
BEGIN
  -- ================================================================
  -- PART 1 — Legacy single-condition missions
  -- ================================================================
  FOR v_mission IN
    SELECT id, type, action_count, reward_type, reward_amount,
           is_repeatable, reset_strategy
    FROM public.missions
    WHERE is_active   = TRUE
      AND action_type = p_action_type
      AND (valid_from  IS NULL OR valid_from  <= now())
      AND (valid_until IS NULL OR valid_until >  now())
      AND NOT EXISTS (
        SELECT 1 FROM public.mission_conditions mc
        WHERE mc.mission_id = missions.id
      )
  LOOP
    v_effective_period := CASE v_mission.type
      WHEN 'daily'  THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
      WHEN 'weekly' THEN to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW')
      ELSE p_period_key
    END;

    IF v_effective_period IS NOT NULL THEN
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, period_key)
      VALUES (v_mission.id, p_user_id, 1, v_effective_period)
      ON CONFLICT (mission_id, user_id, period_key)
        WHERE period_key IS NOT NULL
      DO UPDATE SET
        progress = CASE
          WHEN mission_progress.completed THEN mission_progress.progress
          ELSE mission_progress.progress + 1
        END;
    ELSE
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, period_key)
      VALUES (v_mission.id, p_user_id, 1, NULL)
      ON CONFLICT (mission_id, user_id)
        WHERE period_key IS NULL
      DO UPDATE SET
        progress = CASE
          WHEN mission_progress.completed THEN mission_progress.progress
          ELSE mission_progress.progress + 1
        END;
    END IF;

    -- Read back
    IF v_effective_period IS NOT NULL THEN
      SELECT progress, completed INTO v_progress_row
      FROM public.mission_progress
      WHERE mission_id = v_mission.id AND user_id = p_user_id
        AND period_key = v_effective_period;
    ELSE
      SELECT progress, completed INTO v_progress_row
      FROM public.mission_progress
      WHERE mission_id = v_mission.id AND user_id = p_user_id
        AND period_key IS NULL;
    END IF;

    -- Complete check
    IF NOT v_progress_row.completed
       AND v_progress_row.progress >= v_mission.action_count
    THEN
      IF v_effective_period IS NOT NULL THEN
        UPDATE public.mission_progress
        SET completed = TRUE, completed_at = now()
        WHERE mission_id = v_mission.id AND user_id = p_user_id
          AND period_key = v_effective_period;
      ELSE
        UPDATE public.mission_progress
        SET completed = TRUE, completed_at = now()
        WHERE mission_id = v_mission.id AND user_id = p_user_id
          AND period_key IS NULL;
      END IF;

      PERFORM public._credit_wallet(p_user_id, v_mission.reward_type, v_mission.reward_amount);

      INSERT INTO public.analytics (event_type, user_id, metadata)
      VALUES ('mission_complete', p_user_id,
        jsonb_build_object(
          'mission_id',    v_mission.id,
          'mission_type',  v_mission.type,
          'reward_type',   v_mission.reward_type,
          'reward_amount', v_mission.reward_amount,
          'period_key',    v_effective_period,
          'is_repeatable', v_mission.is_repeatable
        )
      );

      IF v_mission.is_repeatable THEN
        IF v_effective_period IS NOT NULL THEN
          DELETE FROM public.mission_progress
          WHERE mission_id = v_mission.id AND user_id = p_user_id
            AND period_key = v_effective_period;
        ELSE
          DELETE FROM public.mission_progress
          WHERE mission_id = v_mission.id AND user_id = p_user_id
            AND period_key IS NULL;
        END IF;
      END IF;
    END IF;
  END LOOP;


  -- ================================================================
  -- PART 2 — Composite multi-condition missions
  --          Uses explicit SELECT + INSERT/UPDATE instead of
  --          ON CONFLICT with partial-index predicate.
  -- ================================================================
  FOR v_condition IN
    SELECT
      mc.id            AS condition_id,
      mc.mission_id,
      mc.action_count  AS cond_action_count,
      m.type           AS mission_type,
      m.reward_type,
      m.reward_amount,
      m.is_repeatable,
      m.campaign_id,
      m.reset_strategy
    FROM public.mission_conditions mc
    JOIN public.missions m ON m.id = mc.mission_id
    WHERE mc.action_type = p_action_type
      AND m.is_active    = TRUE
      AND (m.valid_from  IS NULL OR m.valid_from  <= now())
      AND (m.valid_until IS NULL OR m.valid_until >  now())
  LOOP
    v_effective_period := CASE v_condition.mission_type
      WHEN 'daily'  THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
      WHEN 'weekly' THEN to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW')
      ELSE p_period_key
    END;

    -- ── Step a: explicit SELECT → INSERT or UPDATE (avoids partial-index ON CONFLICT) ──
    IF v_effective_period IS NOT NULL THEN
      SELECT progress, completed
        INTO v_existing_prog, v_existing_done
      FROM public.mission_condition_progress
      WHERE condition_id = v_condition.condition_id
        AND user_id      = p_user_id
        AND period_key   = v_effective_period;
    ELSE
      SELECT progress, completed
        INTO v_existing_prog, v_existing_done
      FROM public.mission_condition_progress
      WHERE condition_id = v_condition.condition_id
        AND user_id      = p_user_id
        AND period_key   IS NULL;
    END IF;

    IF NOT FOUND THEN
      -- First time: insert with progress = 1
      INSERT INTO public.mission_condition_progress
        (mission_id, condition_id, user_id, progress, period_key)
      VALUES (v_condition.mission_id, v_condition.condition_id, p_user_id, 1, v_effective_period);
      v_existing_prog := 1;
      v_existing_done := FALSE;
    ELSIF NOT v_existing_done THEN
      -- Already exists and not yet complete: increment
      IF v_effective_period IS NOT NULL THEN
        UPDATE public.mission_condition_progress
        SET progress = progress + 1, updated_at = now()
        WHERE condition_id = v_condition.condition_id
          AND user_id      = p_user_id
          AND period_key   = v_effective_period;
      ELSE
        UPDATE public.mission_condition_progress
        SET progress = progress + 1, updated_at = now()
        WHERE condition_id = v_condition.condition_id
          AND user_id      = p_user_id
          AND period_key   IS NULL;
      END IF;
      v_existing_prog := v_existing_prog + 1;
    END IF;

    -- ── Step b: mark THIS condition complete if threshold reached ───
    IF NOT v_existing_done AND v_existing_prog >= v_condition.cond_action_count THEN
      IF v_effective_period IS NOT NULL THEN
        UPDATE public.mission_condition_progress
        SET completed = TRUE, updated_at = now()
        WHERE condition_id = v_condition.condition_id
          AND user_id      = p_user_id
          AND period_key   = v_effective_period;
      ELSE
        UPDATE public.mission_condition_progress
        SET completed = TRUE, updated_at = now()
        WHERE condition_id = v_condition.condition_id
          AND user_id      = p_user_id
          AND period_key   IS NULL;
      END IF;
    END IF;

    -- ── Step c: guard against double-credit via mission_progress ────
    IF v_effective_period IS NOT NULL THEN
      IF EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id
          AND user_id    = p_user_id
          AND period_key = v_effective_period
          AND completed  = TRUE
      ) THEN CONTINUE; END IF;
    ELSE
      IF EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id
          AND user_id    = p_user_id
          AND period_key IS NULL
          AND completed  = TRUE
      ) THEN CONTINUE; END IF;
    END IF;

    -- ── Step d: check ALL conditions are complete ───────────────────
    v_all_complete := TRUE;
    FOR v_cond_done IN
      SELECT mc2.id AS cid
      FROM public.mission_conditions mc2
      WHERE mc2.mission_id = v_condition.mission_id
    LOOP
      IF v_effective_period IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.mission_condition_progress mcp
          WHERE mcp.condition_id = v_cond_done.cid
            AND mcp.user_id      = p_user_id
            AND mcp.period_key   = v_effective_period
            AND mcp.completed    = TRUE
        ) THEN
          v_all_complete := FALSE;
          EXIT;
        END IF;
      ELSE
        IF NOT EXISTS (
          SELECT 1 FROM public.mission_condition_progress mcp
          WHERE mcp.condition_id = v_cond_done.cid
            AND mcp.user_id      = p_user_id
            AND mcp.period_key   IS NULL
            AND mcp.completed    = TRUE
        ) THEN
          v_all_complete := FALSE;
          EXIT;
        END IF;
      END IF;
    END LOOP;

    CONTINUE WHEN NOT v_all_complete;

    -- ── Step e: credit reward + record credited flag ────────────────
    PERFORM public._credit_wallet(p_user_id, v_condition.reward_type, v_condition.reward_amount);

    IF v_effective_period IS NOT NULL THEN
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, completed, completed_at, period_key)
      VALUES (v_condition.mission_id, p_user_id, 1, TRUE, now(), v_effective_period)
      ON CONFLICT (mission_id, user_id, period_key)
        WHERE period_key IS NOT NULL
      DO UPDATE SET completed = TRUE, completed_at = now();
    ELSE
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, completed, completed_at, period_key)
      VALUES (v_condition.mission_id, p_user_id, 1, TRUE, now(), NULL)
      ON CONFLICT (mission_id, user_id)
        WHERE period_key IS NULL
      DO UPDATE SET completed = TRUE, completed_at = now();
    END IF;

    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('mission_complete', p_user_id,
      jsonb_build_object(
        'mission_id',    v_condition.mission_id,
        'mission_type',  v_condition.mission_type,
        'reward_type',   v_condition.reward_type,
        'reward_amount', v_condition.reward_amount,
        'period_key',    v_effective_period,
        'is_repeatable', v_condition.is_repeatable,
        'campaign_id',   v_condition.campaign_id
      )
    );

    -- ── Step f: repeatable reset ─────────────────────────────────────
    IF v_condition.is_repeatable THEN
      IF v_effective_period IS NOT NULL THEN
        DELETE FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key = v_effective_period;
        DELETE FROM public.mission_condition_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key = v_effective_period;
      ELSE
        DELETE FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key IS NULL;
        DELETE FROM public.mission_condition_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key IS NULL;
      END IF;
    END IF;

  END LOOP;
END;
$$;


ALTER FUNCTION "public"."increment_mission_progress"("p_user_id" "uuid", "p_action_type" "text", "p_period_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;


ALTER FUNCTION "public"."is_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_weak_pin"("p_pin" "text") RETURNS boolean
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT p_pin = ANY(ARRAY[
    '000000', '111111', '222222', '333333', '444444',
    '555555', '666666', '777777', '888888', '999999',
    '123456', '234567', '345678', '456789', '654321',
    '012345', '987654', '000123', '999000'
  ]);
$$;


ALTER FUNCTION "public"."is_weak_pin"("p_pin" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mask_phone"("p" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT CASE
    WHEN p IS NULL OR length(p) < 9 THEN p
    ELSE left(p, 5) || '***' || right(p, 4)
  END;
$$;


ALTER FUNCTION "public"."mask_phone"("p" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."preview_qr_with_pin"("p_qr_code" "text", "p_pin" "text", "p_user_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("result" "text", "locked_until" timestamp with time zone, "attempts_remaining" integer, "token_reward" numeric, "actual_token_reward" numeric, "stamp_reward" integer, "merchant_id" "uuid", "merchant_name" "text", "campaign_id" "uuid", "campaign_title" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_qr               RECORD;
  v_sec              RECORD;
  v_mapping          RECORD;
  v_campaign_title   text    := NULL;   -- text, NOT RECORD — safe to check IS NULL
  v_merchant_id      uuid    := NULL;
  v_merchant_name    text    := NULL;
  v_campaign_id      uuid    := NULL;
  v_new_count        integer;
  v_max_attempts     integer;
  v_lockout_mins     integer;
  v_base_tokens      numeric := 1.0;
  v_multiplier       numeric := 1.0;
  v_mapping_found    boolean := FALSE;
BEGIN
  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  SELECT id, is_used INTO v_qr
  FROM public.qr_master WHERE code = p_qr_code;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::timestamptz, NULL::integer,
      NULL::numeric, NULL::numeric, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::timestamptz, NULL::integer,
      NULL::numeric, NULL::numeric, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  SELECT pin, failed_attempt_count, locked_until AS lu INTO v_sec
  FROM public.qr_security WHERE qr_code = p_qr_code;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::timestamptz, NULL::integer,
      NULL::numeric, NULL::numeric, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_sec.lu IS NOT NULL AND v_sec.lu > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, v_sec.lu, 0::integer,
      NULL::numeric, NULL::numeric, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text;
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
        NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    ELSE
      UPDATE public.qr_security
      SET failed_attempt_count = v_new_count, last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'invalid_pin'::text, NULL::timestamptz,
        (v_max_attempts - v_new_count)::integer,
        NULL::numeric, NULL::numeric, NULL::integer,
        NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    END IF;
    RETURN;
  END IF;

  -- PIN correct — reset failed attempts
  UPDATE public.qr_security
  SET failed_attempt_count = 0, last_attempt_at = now()
  WHERE qr_code = p_qr_code;

  -- Resolve merchant/campaign binding (campaign is OPTIONAL)
  SELECT m.token_reward, m.merchant_id, m.campaign_id,
         mer.name AS merchant_name
  INTO v_mapping
  FROM public.qr_merchant_mapping m
  LEFT JOIN public.merchants mer ON mer.id = m.merchant_id
  WHERE m.qr_code = p_qr_code;

  IF FOUND THEN
    v_mapping_found := TRUE;
    v_base_tokens   := COALESCE(v_mapping.token_reward, 1.0);
    v_merchant_id   := v_mapping.merchant_id;
    v_merchant_name := v_mapping.merchant_name;
    v_campaign_id   := v_mapping.campaign_id;

    -- Resolve campaign title ONLY when a campaign_id exists
    -- Uses a scalar text variable — never triggers "record not assigned" error
    IF v_campaign_id IS NOT NULL THEN
      SELECT title INTO v_campaign_title
      FROM public.campaigns
      WHERE id = v_campaign_id;
      -- If campaign row not found, v_campaign_title stays NULL (safe)
    END IF;
  END IF;

  -- Apply tier multiplier when caller is authenticated
  IF p_user_id IS NOT NULL THEN
    IF p_user_id = auth.uid() OR auth.uid() IS NULL THEN
      v_multiplier := public.get_tier_multiplier(p_user_id);
    END IF;
  END IF;

  -- Return preview — all variables are scalars, none can be "not assigned"
  RETURN QUERY SELECT
    'valid'::text,
    NULL::timestamptz,
    NULL::integer,
    v_base_tokens,
    GREATEST(0.1::numeric, v_base_tokens * v_multiplier),
    1::integer,
    v_merchant_id,
    v_merchant_name,
    v_campaign_id,
    v_campaign_title;
END;
$$;


ALTER FUNCTION "public"."preview_qr_with_pin"("p_qr_code" "text", "p_pin" "text", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."redeem_reward"("p_user_id" "uuid", "p_reward_id" "uuid", "p_quantity" integer DEFAULT 1) RETURNS TABLE("result" "text", "points_spent" integer, "stock_remaining" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_reward     RECORD;
  v_wallet     RECORD;
  v_total_cost integer;
  v_expires_at timestamptz;
  v_code       text;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  SELECT id, name, points_required, stock_remaining, is_active,
         expiry_type, expiry_days, expiry_fixed_date
  INTO v_reward
  FROM public.reward_catalog
  WHERE id = p_reward_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::integer, NULL::integer; RETURN;
  END IF;
  IF NOT v_reward.is_active THEN
    RETURN QUERY SELECT 'not_active'::text, NULL::integer, v_reward.stock_remaining; RETURN;
  END IF;
  IF v_reward.stock_remaining < p_quantity THEN
    RETURN QUERY SELECT 'out_of_stock'::text, NULL::integer, v_reward.stock_remaining; RETURN;
  END IF;

  v_total_cost := v_reward.points_required * p_quantity;

  SELECT points INTO v_wallet FROM public.wallet WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.points < v_total_cost THEN
    RETURN QUERY SELECT 'insufficient_points'::text, NULL::integer, v_reward.stock_remaining; RETURN;
  END IF;

  UPDATE public.wallet SET points = points - v_total_cost WHERE user_id = p_user_id;
  UPDATE public.reward_catalog SET stock_remaining = stock_remaining - p_quantity WHERE id = p_reward_id;

  -- 'none' → never; fixed_date / fixed_datetime → the stored timestamp;
  -- otherwise → now() + N days.
  v_expires_at := CASE
    WHEN COALESCE(v_reward.expiry_type, 'days_after_redemption') = 'none'
      THEN NULL
    WHEN v_reward.expiry_type IN ('fixed_date', 'fixed_datetime')
      THEN v_reward.expiry_fixed_date
    ELSE now() + (COALESCE(v_reward.expiry_days, 30) || ' days')::interval
  END;

  LOOP
    v_code := 'RDM-' || upper(left(md5(gen_random_uuid()::text), 8));
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.reward_redemptions WHERE redemption_code = v_code
    );
  END LOOP;

  INSERT INTO public.reward_redemptions (user_id, reward_id, points_spent, status, expires_at, redemption_code)
  VALUES (p_user_id, p_reward_id, v_total_cost, 'active', v_expires_at, v_code);

  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('reward_redemption', p_user_id,
      jsonb_build_object('reward_id', p_reward_id, 'reward_name', v_reward.name,
                         'points_spent', v_total_cost, 'quantity', p_quantity,
                         'redemption_code', v_code));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'redeemed'::text, v_total_cost, (v_reward.stock_remaining - p_quantity);
END;
$$;


ALTER FUNCTION "public"."redeem_reward"("p_user_id" "uuid", "p_reward_id" "uuid", "p_quantity" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."regenerate_pin"("p_qr_code" "text") RETURNS TABLE("result" "text", "new_pin" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_is_used   boolean;
  v_candidate text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  SELECT is_used INTO v_is_used
  FROM public.qr_master
  WHERE code = p_qr_code;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::text;
    RETURN;
  END IF;

  IF v_is_used THEN
    RETURN QUERY SELECT 'already_used'::text, NULL::text;
    RETURN;
  END IF;

  -- Generate a new non-weak PIN
  LOOP
    v_candidate := lpad((floor(random() * 1000000))::bigint::text, 6, '0');
    EXIT WHEN NOT public.is_weak_pin(v_candidate);
  END LOOP;

  -- Update security row and reset lock state
  UPDATE public.qr_security
  SET
    pin                  = v_candidate,
    failed_attempt_count = 0,
    last_attempt_at      = NULL,
    locked_until         = NULL
  WHERE qr_code = p_qr_code;

  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'qr_claim',
    auth.uid(),
    jsonb_build_object(
      'admin_action', 'pin_regenerated',
      'qr_code',      p_qr_code
    )
  );

  RETURN QUERY SELECT 'regenerated'::text, v_candidate;
END;
$$;


ALTER FUNCTION "public"."regenerate_pin"("p_qr_code" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."register_new_user"("p_user_id" "uuid", "p_phone" "text", "p_full_name" "text" DEFAULT NULL::"text", "p_email" "text" DEFAULT NULL::"text", "p_referred_by_code" "text" DEFAULT NULL::"text", "p_first_name" "text" DEFAULT NULL::"text", "p_last_name" "text" DEFAULT NULL::"text", "p_date_of_birth" "date" DEFAULT NULL::"date") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_referral_code text;
  v_referred_by   uuid;
  v_first         text := public.title_case(p_first_name);
  v_last          text := public.title_case(p_last_name);
  v_full_name     text;
  v_cfg           public.referral_config%ROWTYPE;
  v_referrer      RECORD;
  v_eligible      boolean := false;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;
  IF EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
    RETURN;
  END IF;

  v_full_name := COALESCE(
    NULLIF(trim(concat_ws(' ', v_first, v_last)), ''),
    public.title_case(p_full_name)
  );
  IF v_full_name IS NULL THEN RAISE EXCEPTION 'name_required'; END IF;
  IF p_phone IS NULL OR trim(p_phone) = '' THEN RAISE EXCEPTION 'phone_required'; END IF;

  LOOP
    v_referral_code := upper(left(md5(gen_random_uuid()::text), 8));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.users WHERE referral_code = v_referral_code);
  END LOOP;

  IF p_referred_by_code IS NOT NULL AND trim(p_referred_by_code) != '' THEN
    SELECT id INTO v_referred_by
    FROM public.users
    WHERE referral_code = upper(trim(p_referred_by_code)) AND id <> p_user_id;
  END IF;

  INSERT INTO public.users (
    id, full_name, first_name, last_name, date_of_birth, phone, email,
    role, tier, referral_code, referred_by, welcome_ticket_claimed
  ) VALUES (
    p_user_id, v_full_name, v_first, v_last, p_date_of_birth, trim(p_phone), p_email,
    'consumer', 'rookie', v_referral_code, v_referred_by, TRUE
  );

  INSERT INTO public.wallet (user_id, tickets) VALUES (p_user_id, 1);

  -- ── Referral rewards (both sides), from config + limits ──────────────────────
  IF v_referred_by IS NOT NULL THEN
    SELECT * INTO v_cfg FROM public.referral_config WHERE id = 1;
    SELECT first_name, full_name, phone INTO v_referrer FROM public.users WHERE id = v_referred_by;

    v_eligible := COALESCE(v_cfg.enabled, true)
      AND (v_cfg.max_referrals_per_user IS NULL
           OR (SELECT count(*) FROM public.referrals WHERE referrer_id = v_referred_by) < v_cfg.max_referrals_per_user)
      AND (v_cfg.daily_referral_limit IS NULL
           OR (SELECT count(*) FROM public.referrals
               WHERE referrer_id = v_referred_by AND created_at >= date_trunc('day', now())) < v_cfg.daily_referral_limit);

    IF v_eligible THEN
      IF v_cfg.referrer_points  > 0 THEN PERFORM public._credit_wallet(v_referred_by, 'points',  v_cfg.referrer_points); END IF;
      IF v_cfg.referrer_tokens  > 0 THEN PERFORM public._credit_wallet(v_referred_by, 'tokens',  v_cfg.referrer_tokens); END IF;
      IF v_cfg.referrer_tickets > 0 THEN PERFORM public._credit_wallet(v_referred_by, 'tickets', v_cfg.referrer_tickets); END IF;
      IF v_cfg.referrer_stamps  > 0 THEN PERFORM public._credit_wallet(v_referred_by, 'stamps',  v_cfg.referrer_stamps); END IF;

      IF v_cfg.referee_points  > 0 THEN PERFORM public._credit_wallet(p_user_id, 'points',  v_cfg.referee_points); END IF;
      IF v_cfg.referee_tokens  > 0 THEN PERFORM public._credit_wallet(p_user_id, 'tokens',  v_cfg.referee_tokens); END IF;
      IF v_cfg.referee_tickets > 0 THEN PERFORM public._credit_wallet(p_user_id, 'tickets', v_cfg.referee_tickets); END IF;
      IF v_cfg.referee_stamps  > 0 THEN PERFORM public._credit_wallet(p_user_id, 'stamps',  v_cfg.referee_stamps); END IF;
    END IF;

    INSERT INTO public.referrals (referrer_id, referred_user_id, referral_code, status, referrer_rewarded, new_user_rewarded)
    VALUES (v_referred_by, p_user_id, upper(trim(p_referred_by_code)),
            CASE WHEN v_eligible THEN 'rewarded' ELSE 'pending' END, v_eligible, v_eligible)
    ON CONFLICT (referred_user_id) DO NOTHING;

    PERFORM public.increment_mission_progress(v_referred_by, 'refer_user', NULL);

    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('referral', v_referred_by, jsonb_build_object(
      'role', 'referrer',
      'referred_user_id', p_user_id,
      'referred_first_name', COALESCE(v_first, split_part(v_full_name, ' ', 1)),
      'referred_phone_masked', public.mask_phone(trim(p_phone)),
      'referral_code', upper(trim(p_referred_by_code)),
      'points',  CASE WHEN v_eligible THEN v_cfg.referrer_points  ELSE 0 END,
      'tokens',  CASE WHEN v_eligible THEN v_cfg.referrer_tokens  ELSE 0 END,
      'tickets', CASE WHEN v_eligible THEN v_cfg.referrer_tickets ELSE 0 END,
      'stamps',  CASE WHEN v_eligible THEN v_cfg.referrer_stamps  ELSE 0 END
    ));

    IF v_eligible AND (COALESCE(v_cfg.referee_points,0) + COALESCE(v_cfg.referee_tokens,0)
                       + COALESCE(v_cfg.referee_tickets,0) + COALESCE(v_cfg.referee_stamps,0)) > 0 THEN
      INSERT INTO public.analytics (event_type, user_id, metadata)
      VALUES ('referral', p_user_id, jsonb_build_object(
        'role', 'referee',
        'referrer_first_name', COALESCE(v_referrer.first_name, split_part(v_referrer.full_name, ' ', 1)),
        'referrer_phone_masked', public.mask_phone(v_referrer.phone),
        'points',  v_cfg.referee_points,
        'tokens',  v_cfg.referee_tokens,
        'tickets', v_cfg.referee_tickets,
        'stamps',  v_cfg.referee_stamps
      ));
    END IF;
  END IF;

  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES ('login', p_user_id, jsonb_build_object('new_user', true, 'referred_by', v_referred_by));
END;
$$;


ALTER FUNCTION "public"."register_new_user"("p_user_id" "uuid", "p_phone" "text", "p_full_name" "text", "p_email" "text", "p_referred_by_code" "text", "p_first_name" "text", "p_last_name" "text", "p_date_of_birth" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reset_consumer_demo"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_user_id uuid;
BEGIN
  SELECT id INTO v_user_id
  FROM public.users
  WHERE phone = '+60139991122';

  -- Demo user has not registered yet — nothing to reset
  IF v_user_id IS NULL THEN
    RETURN;
  END IF;

  -- Reset wallet balances
  UPDATE public.wallet
  SET points = 5000, tokens = 20, tickets = 20, stamps = 30
  WHERE user_id = v_user_id;

  -- Reset tier to Captain
  UPDATE public.users
  SET tier = 'captain'
  WHERE id = v_user_id;

  -- Reset QR codes to unused (allows re-scanning during demos)
  UPDATE public.qr_master
  SET is_used = FALSE, used_by = NULL, used_at = NULL
  WHERE code IN ('DABO-900001', 'DABO-900002');

  -- Clear PIN lockouts
  UPDATE public.qr_security
  SET failed_attempt_count = 0, locked_until = NULL, last_attempt_at = NULL
  WHERE qr_code IN ('DABO-900001', 'DABO-900002');

  -- Clear transactional history for the demo user
  DELETE FROM public.campaign_entries WHERE user_id = v_user_id;
  DELETE FROM public.spin_history      WHERE user_id = v_user_id;
  DELETE FROM public.claim_history     WHERE user_id = v_user_id;
  DELETE FROM public.mission_progress  WHERE user_id = v_user_id;
END;
$$;


ALTER FUNCTION "public"."reset_consumer_demo"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reset_pin_lock"("p_qr_code" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.qr_master WHERE code = p_qr_code) THEN
    RAISE EXCEPTION 'qr_not_found: %', p_qr_code;
  END IF;

  UPDATE public.qr_security
  SET
    failed_attempt_count = 0,
    last_attempt_at      = NULL,
    locked_until         = NULL
  WHERE qr_code = p_qr_code;

  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'qr_claim',        -- closest available event type; metadata distinguishes
    auth.uid(),
    jsonb_build_object(
      'admin_action', 'pin_lock_reset',
      'qr_code',      p_qr_code
    )
  );
END;
$$;


ALTER FUNCTION "public"."reset_pin_lock"("p_qr_code" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."spin_wheel"("p_user_id" "uuid") RETURNS TABLE("result" "text", "reward_type" "text", "reward_amount" integer, "segment_label" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
#variable_conflict use_column
DECLARE
  v_segment     RECORD;
  v_total_wt    integer := 0;
  v_random      integer;
  v_cumulative  integer := 0;
  v_winner_type text;
  v_winner_amt  integer;
  v_winner_lbl  text;
  v_debited     boolean;
BEGIN
  -- Caller must be who they claim
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Debit 1 token (acquires wallet row lock internally)
  v_debited := public._debit_wallet(p_user_id, 'tokens', 1);

  IF NOT v_debited THEN
    RETURN QUERY SELECT
      'insufficient_tokens'::text,
      NULL::text, NULL::integer, NULL::text;
    RETURN;
  END IF;

  -- Compute total weight of active segments
  SELECT COALESCE(SUM(w.weight), 0) INTO v_total_wt
  FROM public.spin_segments w
  WHERE w.is_active = TRUE;

  IF v_total_wt = 0 THEN
    -- No active segments — refund the token and return a proper result row
    PERFORM public._credit_wallet(p_user_id, 'tokens', 1);
    RETURN QUERY SELECT
      'no_active_spin_segments'::text,
      NULL::text, NULL::integer, NULL::text;
    RETURN;
  END IF;

  -- Weighted random selection
  v_random := floor(random() * v_total_wt)::integer;

  FOR v_segment IN
    SELECT ss.label, ss.reward_type AS rtype, ss.reward_amount AS ramount, ss.weight
    FROM public.spin_segments ss
    WHERE ss.is_active = TRUE
    ORDER BY ss.id
  LOOP
    v_cumulative := v_cumulative + v_segment.weight;
    IF v_random < v_cumulative THEN
      v_winner_type := v_segment.rtype;
      v_winner_amt  := v_segment.ramount;
      v_winner_lbl  := v_segment.label;
      EXIT;
    END IF;
  END LOOP;

  -- Credit the winning reward
  PERFORM public._credit_wallet(p_user_id, v_winner_type, v_winner_amt);

  -- Record spin history (non-fatal — FK or constraint failure must not block the reward)
  BEGIN
    INSERT INTO public.spin_history (user_id, tokens_spent, reward_type, reward_amount)
    VALUES (p_user_id, 1, v_winner_type, v_winner_amt);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Log analytics (non-fatal)
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'spin',
      p_user_id,
      jsonb_build_object(
        'reward_type',   v_winner_type,
        'reward_amount', v_winner_amt,
        'segment',       v_winner_lbl
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Advance progress for active spin_wheel missions (non-fatal)
  BEGIN
    PERFORM public.increment_mission_progress(p_user_id, 'spin_wheel', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT
    'spun'::text,
    v_winner_type,
    v_winner_amt,
    v_winner_lbl;
END;
$$;


ALTER FUNCTION "public"."spin_wheel"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."streak_day_reward"("p_streak_day" integer) RETURNS integer
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_config  jsonb;
  v_day_key text;
  v_reward  integer;
BEGIN
  SELECT value::jsonb INTO v_config
  FROM public.system_config
  WHERE key = 'daily_streak_rewards';

  IF v_config IS NULL THEN
    -- Fallback default schedule
    v_config := '{"day_1":1,"day_2":1,"day_3":2,"day_4":1,"day_5":1,"day_6":1,"day_7":3}'::jsonb;
  END IF;

  -- Map to 1–7 cycle
  v_day_key := 'day_' || (((p_streak_day - 1) % 7) + 1)::text;
  v_reward  := coalesce((v_config ->> v_day_key)::integer, 1);

  RETURN v_reward;
END;
$$;


ALTER FUNCTION "public"."streak_day_reward"("p_streak_day" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."title_case"("p" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT NULLIF(
    string_agg(upper(left(w, 1)) || lower(substr(w, 2)), ' ' ORDER BY ord),
    ''
  )
  FROM unnest(
    regexp_split_to_array(trim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), ' ')
  ) WITH ORDINALITY AS t(w, ord)
  WHERE w <> '';
$$;


ALTER FUNCTION "public"."title_case"("p" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."to_dabo_serial"("n" bigint) RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT lpad((n / 10000)::text, 4, '0') || '-' || lpad((n % 10000)::text, 4, '0');
$$;


ALTER FUNCTION "public"."to_dabo_serial"("n" bigint) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."analytics" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "event_type" "text" NOT NULL,
    "user_id" "uuid",
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "analytics_event_type_check" CHECK (("event_type" = ANY (ARRAY['qr_claim'::"text", 'spin'::"text", 'mission_complete'::"text", 'campaign_entry'::"text", 'referral'::"text", 'login'::"text", 'reward_redemption'::"text", 'daily_claim'::"text"])))
);


ALTER TABLE "public"."analytics" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."campaign_entries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "campaign_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "tickets_used" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "campaign_entries_tickets_used_check" CHECK (("tickets_used" > 0))
);


ALTER TABLE "public"."campaign_entries" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."campaign_prizes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "campaign_id" "uuid" NOT NULL,
    "prize_id" "uuid" NOT NULL,
    "rank_label" "text" DEFAULT 'Grand Prize'::"text" NOT NULL,
    "sort_order" integer DEFAULT 1 NOT NULL,
    "quantity" integer DEFAULT 1 NOT NULL,
    "winners_count" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "campaign_prizes_quantity_check" CHECK (("quantity" > 0)),
    CONSTRAINT "campaign_prizes_rank_label_check" CHECK (("rank_label" = ANY (ARRAY['Grand Prize'::"text", '1st Prize'::"text", '2nd Prize'::"text", '3rd Prize'::"text", 'Consolation Prize'::"text", 'Special Prize'::"text"]))),
    CONSTRAINT "campaign_prizes_winners_count_check" CHECK (("winners_count" >= 0))
);


ALTER TABLE "public"."campaign_prizes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."campaigns" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "banner_url" "text",
    "merchant_id" "uuid",
    "prize_id" "uuid",
    "start_date" timestamp with time zone NOT NULL,
    "end_date" timestamp with time zone NOT NULL,
    "draw_date" timestamp with time zone NOT NULL,
    "status" "text" NOT NULL,
    "max_tickets_per_user" integer NOT NULL,
    "winner_user_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "thumbnail_url" "text",
    CONSTRAINT "campaigns_draw_after_end" CHECK (("draw_date" >= "end_date")),
    CONSTRAINT "campaigns_end_after_start" CHECK (("end_date" > "start_date")),
    CONSTRAINT "campaigns_max_tickets_per_user_check" CHECK (("max_tickets_per_user" > 0)),
    CONSTRAINT "campaigns_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'active'::"text", 'completed'::"text", 'cancelled'::"text"])))
);


ALTER TABLE "public"."campaigns" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."claim_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "qr_id" "uuid" NOT NULL,
    "merchant_id" "uuid",
    "location_id" "uuid",
    "campaign_id" "uuid",
    "tokens_earned" numeric(10,2) NOT NULL,
    "stamps_earned" integer DEFAULT 1 NOT NULL,
    "tier_multiplier" numeric DEFAULT 1.0 NOT NULL,
    "claimed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "base_token_reward" numeric(10,2) DEFAULT 1 NOT NULL,
    CONSTRAINT "claim_history_base_token_reward_check" CHECK (("base_token_reward" >= (0)::numeric)),
    CONSTRAINT "claim_history_stamps_earned_check" CHECK (("stamps_earned" = 1)),
    CONSTRAINT "claim_history_tier_multiplier_check" CHECK (("tier_multiplier" > (0)::numeric)),
    CONSTRAINT "claim_history_tokens_earned_check" CHECK (("tokens_earned" >= (0)::numeric))
);


ALTER TABLE "public"."claim_history" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."daily_streaks" (
    "user_id" "uuid" NOT NULL,
    "current_streak" integer DEFAULT 0 NOT NULL,
    "longest_streak" integer DEFAULT 0 NOT NULL,
    "last_claim_date" "date",
    "total_days" integer DEFAULT 0 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "daily_streaks_current_streak_check" CHECK (("current_streak" >= 0)),
    CONSTRAINT "daily_streaks_longest_streak_check" CHECK (("longest_streak" >= 0)),
    CONSTRAINT "daily_streaks_total_days_check" CHECK (("total_days" >= 0))
);


ALTER TABLE "public"."daily_streaks" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."merchants" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "category" "text" NOT NULL,
    "logo_url" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "description" "text",
    "address" "text",
    "phone" "text",
    "website" "text",
    "banner_url" "text"
);


ALTER TABLE "public"."merchants" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."mission_condition_progress" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "mission_id" "uuid" NOT NULL,
    "condition_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "progress" integer DEFAULT 0 NOT NULL,
    "completed" boolean DEFAULT false NOT NULL,
    "period_key" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "mission_condition_progress_progress_check" CHECK (("progress" >= 0))
);


ALTER TABLE "public"."mission_condition_progress" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."mission_conditions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "mission_id" "uuid" NOT NULL,
    "action_type" "text" NOT NULL,
    "action_count" integer NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "mission_conditions_action_count_check" CHECK (("action_count" > 0)),
    CONSTRAINT "mission_conditions_action_type_check" CHECK (("action_type" = ANY (ARRAY['scan_qr'::"text", 'spin_wheel'::"text", 'refer_user'::"text", 'enter_campaign'::"text", 'partner_visit'::"text"])))
);


ALTER TABLE "public"."mission_conditions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."mission_progress" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "mission_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "progress" integer DEFAULT 0 NOT NULL,
    "completed" boolean DEFAULT false NOT NULL,
    "completed_at" timestamp with time zone,
    "period_key" "text",
    CONSTRAINT "mission_progress_completion_consistent" CHECK (((("completed" = false) AND ("completed_at" IS NULL)) OR (("completed" = true) AND ("completed_at" IS NOT NULL)))),
    CONSTRAINT "mission_progress_progress_check" CHECK (("progress" >= 0))
);


ALTER TABLE "public"."mission_progress" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."missions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "type" "text" NOT NULL,
    "action_type" "text" NOT NULL,
    "action_count" integer NOT NULL,
    "reward_type" "text" NOT NULL,
    "reward_amount" integer NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "valid_from" timestamp with time zone,
    "valid_until" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "is_repeatable" boolean DEFAULT false NOT NULL,
    "campaign_id" "uuid",
    "reset_strategy" "text",
    "image_url" "text",
    CONSTRAINT "missions_action_count_check" CHECK (("action_count" > 0)),
    CONSTRAINT "missions_action_type_check" CHECK (("action_type" = ANY (ARRAY['scan_qr'::"text", 'spin_wheel'::"text", 'refer_user'::"text", 'enter_campaign'::"text", 'partner_visit'::"text"]))),
    CONSTRAINT "missions_reset_strategy_check" CHECK (("reset_strategy" = ANY (ARRAY['daily'::"text", 'weekly'::"text", 'campaign'::"text", 'manual'::"text"]))),
    CONSTRAINT "missions_reward_amount_check" CHECK (("reward_amount" > 0)),
    CONSTRAINT "missions_reward_type_check" CHECK (("reward_type" = ANY (ARRAY['points'::"text", 'tokens'::"text", 'tickets'::"text"]))),
    CONSTRAINT "missions_type_check" CHECK (("type" = ANY (ARRAY['daily'::"text", 'weekly'::"text", 'referral'::"text", 'campaign'::"text", 'partner'::"text", 'one_time'::"text", 'campaign_repeatable'::"text"]))),
    CONSTRAINT "missions_valid_until_after_from" CHECK ((("valid_until" IS NULL) OR ("valid_from" IS NULL) OR ("valid_until" > "valid_from")))
);


ALTER TABLE "public"."missions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."outlet_zones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "merchant_id" "uuid" NOT NULL,
    "label" "text" NOT NULL,
    "centroid_lat" double precision,
    "centroid_lng" double precision,
    "radius_m" integer,
    "scan_count" integer DEFAULT 0 NOT NULL,
    "inferred_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."outlet_zones" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."prizes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "image_url" "text",
    "category" "text" NOT NULL,
    "value" numeric NOT NULL,
    "stock_total" integer NOT NULL,
    "stock_remaining" integer NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "prizes_stock_remaining_check" CHECK (("stock_remaining" >= 0)),
    CONSTRAINT "prizes_stock_remaining_leq_total" CHECK (("stock_remaining" <= "stock_total")),
    CONSTRAINT "prizes_stock_total_check" CHECK (("stock_total" >= 0)),
    CONSTRAINT "prizes_value_check" CHECK (("value" >= (0)::numeric))
);


ALTER TABLE "public"."prizes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."qr_batches" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "size" integer NOT NULL,
    "generated_by" "uuid",
    "start_sequence" integer NOT NULL,
    "end_sequence" integer NOT NULL,
    "generation_status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "png_zip_url" "text",
    "svg_zip_url" "text",
    "csv_url" "text",
    "generation_started_at" timestamp with time zone,
    "generation_completed_at" timestamp with time zone,
    "error_message" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "merchant_id" "uuid",
    "excel_url" "text",
    "csv_data" "text",
    CONSTRAINT "qr_batches_end_gte_start" CHECK (("end_sequence" >= "start_sequence")),
    CONSTRAINT "qr_batches_end_sequence_check" CHECK (("end_sequence" > 0)),
    CONSTRAINT "qr_batches_generation_status_check" CHECK (("generation_status" = ANY (ARRAY['pending'::"text", 'generating'::"text", 'complete'::"text", 'failed'::"text"]))),
    CONSTRAINT "qr_batches_size_matches_range" CHECK (((("end_sequence" - "start_sequence") + 1) = "size")),
    CONSTRAINT "qr_batches_start_sequence_check" CHECK (("start_sequence" > 0))
);


ALTER TABLE "public"."qr_batches" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."qr_master" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "code" "text" NOT NULL,
    "batch_id" "uuid",
    "is_used" boolean DEFAULT false NOT NULL,
    "used_by" "uuid",
    "used_at" timestamp with time zone,
    "expires_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "qr_master_code_check" CHECK (("code" ~ '^DABO-([0-9]{6}|[0-9]{4}-[0-9]{4})$'::"text")),
    CONSTRAINT "qr_master_used_fields_consistent" CHECK (((("is_used" = false) AND ("used_by" IS NULL) AND ("used_at" IS NULL)) OR (("is_used" = true) AND ("used_by" IS NOT NULL) AND ("used_at" IS NOT NULL))))
);


ALTER TABLE "public"."qr_master" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."qr_merchant_mapping" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "qr_code" "text" NOT NULL,
    "merchant_id" "uuid" NOT NULL,
    "campaign_id" "uuid",
    "token_reward" numeric(10,2) DEFAULT 1 NOT NULL,
    "stamp_reward" integer DEFAULT 1 NOT NULL,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "imported_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "imported_by" "uuid",
    CONSTRAINT "qr_merchant_mapping_stamp_reward_check" CHECK (("stamp_reward" = 1)),
    CONSTRAINT "qr_merchant_mapping_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'inactive'::"text"]))),
    CONSTRAINT "qr_merchant_mapping_token_reward_check" CHECK (("token_reward" >= (0)::numeric))
);


ALTER TABLE "public"."qr_merchant_mapping" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."qr_security" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "qr_code" "text" NOT NULL,
    "pin" "text" NOT NULL,
    "failed_attempt_count" integer DEFAULT 0 NOT NULL,
    "last_attempt_at" timestamp with time zone,
    "locked_until" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "qr_security_failed_attempt_count_check" CHECK (("failed_attempt_count" >= 0)),
    CONSTRAINT "qr_security_pin_check" CHECK (("pin" ~ '^[0-9]{6}$'::"text"))
);


ALTER TABLE "public"."qr_security" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."referrals" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "referrer_id" "uuid" NOT NULL,
    "referred_user_id" "uuid" NOT NULL,
    "referral_code" "text" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "referrer_rewarded" boolean DEFAULT false NOT NULL,
    "new_user_rewarded" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "referrals_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'rewarded'::"text", 'expired'::"text"])))
);


ALTER TABLE "public"."referrals" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."reports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "report_type" "text" NOT NULL,
    "generated_by" "uuid",
    "file_url" "text",
    "parameters" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "reports_report_type_check" CHECK (("report_type" = ANY (ARRAY['user'::"text", 'scan'::"text", 'campaign'::"text", 'revenue'::"text", 'custom'::"text"])))
);


ALTER TABLE "public"."reports" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."reward_catalog" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "image_url" "text",
    "category" "text" DEFAULT 'voucher'::"text",
    "points_required" integer DEFAULT 500 NOT NULL,
    "stock_total" integer DEFAULT 100 NOT NULL,
    "stock_remaining" integer DEFAULT 100 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expiry_type" "text" DEFAULT 'days_after_redemption'::"text",
    "expiry_days" integer DEFAULT 30,
    "expiry_fixed_date" timestamp with time zone,
    CONSTRAINT "reward_catalog_expiry_days_check" CHECK ((("expiry_days" IS NULL) OR ("expiry_days" > 0))),
    CONSTRAINT "reward_catalog_expiry_type_check" CHECK ((("expiry_type" IS NULL) OR ("expiry_type" = ANY (ARRAY['none'::"text", 'days_after_redemption'::"text", 'fixed_date'::"text", 'fixed_datetime'::"text"]))))
);


ALTER TABLE "public"."reward_catalog" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."reward_redemptions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "reward_id" "uuid" NOT NULL,
    "points_spent" integer NOT NULL,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "redeemed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone,
    "used_at" timestamp with time zone,
    "redemption_code" "text",
    "used_by" "uuid",
    CONSTRAINT "reward_redemptions_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'used'::"text", 'expired'::"text", 'cancelled'::"text"])))
);


ALTER TABLE "public"."reward_redemptions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."scan_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "qr_serial" "text" NOT NULL,
    "merchant_id" "uuid",
    "merchant_name" "text",
    "campaign_id" "uuid",
    "campaign_title" "text",
    "token_reward" numeric(10,2) DEFAULT 0 NOT NULL,
    "stamp_reward" integer DEFAULT 0 NOT NULL,
    "location_source" "text",
    "lat" double precision,
    "lng" double precision,
    "accuracy" double precision,
    "city" "text",
    "state" "text",
    "country" "text",
    "location_captured_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "scan_history_location_source_check" CHECK (("location_source" = ANY (ARRAY['gps'::"text", 'approx'::"text", 'merchant_only'::"text", 'none'::"text"])))
);


ALTER TABLE "public"."scan_history" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."scan_locations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "merchant_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "address" "text" NOT NULL,
    "city" "text" NOT NULL,
    "latitude" numeric,
    "longitude" numeric,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "state" "text",
    "country" "text" DEFAULT 'Malaysia'::"text" NOT NULL,
    "phone" "text",
    "operating_hours" "text"
);


ALTER TABLE "public"."scan_locations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sheet_sync_config" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sheet_id" "text" NOT NULL,
    "sheet_range" "text" DEFAULT 'Sheet1!A:F'::"text" NOT NULL,
    "is_auto_sync" boolean DEFAULT false NOT NULL,
    "auto_sync_interval_minutes" integer DEFAULT 60 NOT NULL,
    "last_sync_at" timestamp with time zone,
    "last_sync_status" "text",
    "last_sync_rows_total" integer,
    "last_sync_rows_inserted" integer,
    "last_sync_rows_updated" integer,
    "last_sync_rows_skipped" integer,
    "last_sync_error_count" integer,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "sheet_sync_config_auto_sync_interval_minutes_check" CHECK (("auto_sync_interval_minutes" >= 5)),
    CONSTRAINT "sheet_sync_config_last_sync_status_check" CHECK (("last_sync_status" = ANY (ARRAY['pending'::"text", 'running'::"text", 'success'::"text", 'partial'::"text", 'failed'::"text"])))
);


ALTER TABLE "public"."sheet_sync_config" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sheet_sync_log" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "config_id" "uuid" NOT NULL,
    "triggered_by" "text" DEFAULT 'manual'::"text" NOT NULL,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "completed_at" timestamp with time zone,
    "status" "text",
    "rows_total" integer DEFAULT 0 NOT NULL,
    "rows_inserted" integer DEFAULT 0 NOT NULL,
    "rows_updated" integer DEFAULT 0 NOT NULL,
    "rows_skipped" integer DEFAULT 0 NOT NULL,
    "error_count" integer DEFAULT 0 NOT NULL,
    "errors" "jsonb",
    CONSTRAINT "sheet_sync_log_status_check" CHECK (("status" = ANY (ARRAY['running'::"text", 'success'::"text", 'partial'::"text", 'failed'::"text"]))),
    CONSTRAINT "sheet_sync_log_triggered_by_check" CHECK (("triggered_by" = ANY (ARRAY['manual'::"text", 'auto'::"text", 'system'::"text"])))
);


ALTER TABLE "public"."sheet_sync_log" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."spin_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "tokens_spent" integer DEFAULT 1 NOT NULL,
    "reward_type" "text" NOT NULL,
    "reward_amount" integer NOT NULL,
    "spun_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "spin_history_reward_amount_check" CHECK (("reward_amount" > 0)),
    CONSTRAINT "spin_history_reward_type_check" CHECK (("reward_type" = ANY (ARRAY['points'::"text", 'tokens'::"text", 'tickets'::"text", 'stamps'::"text"]))),
    CONSTRAINT "spin_history_tokens_spent_check" CHECK (("tokens_spent" > 0))
);


ALTER TABLE "public"."spin_history" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."spin_segments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "label" "text" NOT NULL,
    "reward_type" "text" NOT NULL,
    "reward_amount" integer NOT NULL,
    "weight" integer NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "color" "text" DEFAULT '#9A4EF9'::"text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "spin_segments_reward_amount_check" CHECK (("reward_amount" > 0)),
    CONSTRAINT "spin_segments_reward_type_check" CHECK (("reward_type" = ANY (ARRAY['points'::"text", 'tokens'::"text", 'tickets'::"text", 'stamps'::"text"]))),
    CONSTRAINT "spin_segments_weight_check" CHECK (("weight" > 0))
);


ALTER TABLE "public"."spin_segments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sponsored_ads" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "merchant_id" "uuid",
    "title" "text" NOT NULL,
    "subtitle" "text",
    "banner_url" "text",
    "logo_url" "text",
    "cta_text" "text" DEFAULT 'Visit Now'::"text",
    "cta_url" "text",
    "bg_color_from" "text" DEFAULT '#FEBF46'::"text",
    "bg_color_to" "text" DEFAULT '#F59E0B'::"text",
    "display_order" integer DEFAULT 0,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."sponsored_ads" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."system_config" (
    "key" "text" NOT NULL,
    "value" "text" NOT NULL,
    "description" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."system_config" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tiers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "slug" "text" NOT NULL,
    "min_stamps" integer NOT NULL,
    "token_multiplier" numeric DEFAULT 1.0 NOT NULL,
    "description" "text",
    "benefits" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "icon" "text" DEFAULT '🌱'::"text" NOT NULL,
    "color_hex" "text" DEFAULT '#9A9A9A'::"text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "tiers_min_stamps_check" CHECK (("min_stamps" >= 0)),
    CONSTRAINT "tiers_slug_check" CHECK (("slug" = ANY (ARRAY['rookie'::"text", 'scout'::"text", 'captain'::"text", 'elite'::"text"]))),
    CONSTRAINT "tiers_token_multiplier_check" CHECK (("token_multiplier" > (0)::numeric))
);


ALTER TABLE "public"."tiers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."users" (
    "id" "uuid" NOT NULL,
    "full_name" "text" NOT NULL,
    "phone" "text" NOT NULL,
    "email" "text",
    "avatar_url" "text",
    "role" "text" DEFAULT 'consumer'::"text" NOT NULL,
    "tier" "text" DEFAULT 'rookie'::"text" NOT NULL,
    "total_stamps" integer DEFAULT 0 NOT NULL,
    "current_stamp_progress" integer DEFAULT 0 NOT NULL,
    "referral_code" "text",
    "referred_by" "uuid",
    "welcome_ticket_claimed" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "is_suspended" boolean DEFAULT false NOT NULL,
    "first_name" "text",
    "last_name" "text",
    "date_of_birth" "date",
    "address" "text",
    "address_line1" "text",
    "address_line2" "text",
    "postcode" "text",
    "city" "text",
    "state" "text",
    "country" "text" DEFAULT 'Malaysia'::"text",
    CONSTRAINT "users_current_stamp_progress_check" CHECK (("current_stamp_progress" >= 0)),
    CONSTRAINT "users_role_check" CHECK (("role" = ANY (ARRAY['consumer'::"text", 'admin'::"text"]))),
    CONSTRAINT "users_tier_check" CHECK (("tier" = ANY (ARRAY['rookie'::"text", 'scout'::"text", 'captain'::"text", 'elite'::"text"]))),
    CONSTRAINT "users_total_stamps_check" CHECK (("total_stamps" >= 0))
);


ALTER TABLE "public"."users" OWNER TO "postgres";


COMMENT ON COLUMN "public"."users"."is_suspended" IS 'When TRUE the user cannot authenticate (enforced at application level). Set by admin only.';



CREATE TABLE IF NOT EXISTS "public"."wallet" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "points" integer DEFAULT 0 NOT NULL,
    "tokens" numeric(10,2) DEFAULT 0 NOT NULL,
    "tickets" integer DEFAULT 0 NOT NULL,
    "stamps" integer DEFAULT 0 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "wallet_points_check" CHECK (("points" >= 0)),
    CONSTRAINT "wallet_stamps_check" CHECK (("stamps" >= 0)),
    CONSTRAINT "wallet_tickets_check" CHECK (("tickets" >= 0)),
    CONSTRAINT "wallet_tokens_check" CHECK (("tokens" >= (0)::numeric))
);


ALTER TABLE "public"."wallet" OWNER TO "postgres";


ALTER TABLE ONLY "public"."analytics"
    ADD CONSTRAINT "analytics_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."campaign_entries"
    ADD CONSTRAINT "campaign_entries_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."campaign_prizes"
    ADD CONSTRAINT "campaign_prizes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."campaigns"
    ADD CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."claim_history"
    ADD CONSTRAINT "claim_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."daily_streaks"
    ADD CONSTRAINT "daily_streaks_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."merchants"
    ADD CONSTRAINT "merchants_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."mission_condition_progress"
    ADD CONSTRAINT "mission_condition_progress_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."mission_conditions"
    ADD CONSTRAINT "mission_conditions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."mission_progress"
    ADD CONSTRAINT "mission_progress_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."missions"
    ADD CONSTRAINT "missions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."outlet_zones"
    ADD CONSTRAINT "outlet_zones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."prizes"
    ADD CONSTRAINT "prizes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."qr_batches"
    ADD CONSTRAINT "qr_batches_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."qr_master"
    ADD CONSTRAINT "qr_master_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."qr_master"
    ADD CONSTRAINT "qr_master_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."qr_merchant_mapping"
    ADD CONSTRAINT "qr_merchant_mapping_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."qr_merchant_mapping"
    ADD CONSTRAINT "qr_merchant_mapping_qr_code_key" UNIQUE ("qr_code");



ALTER TABLE ONLY "public"."qr_security"
    ADD CONSTRAINT "qr_security_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."qr_security"
    ADD CONSTRAINT "qr_security_qr_code_key" UNIQUE ("qr_code");



ALTER TABLE ONLY "public"."referral_config"
    ADD CONSTRAINT "referral_config_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."referrals"
    ADD CONSTRAINT "referrals_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."referrals"
    ADD CONSTRAINT "referrals_referred_user_id_key" UNIQUE ("referred_user_id");



ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."reward_catalog"
    ADD CONSTRAINT "reward_catalog_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."reward_redemptions"
    ADD CONSTRAINT "reward_redemptions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."scan_history"
    ADD CONSTRAINT "scan_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."scan_locations"
    ADD CONSTRAINT "scan_locations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sheet_sync_config"
    ADD CONSTRAINT "sheet_sync_config_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sheet_sync_log"
    ADD CONSTRAINT "sheet_sync_log_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."spin_history"
    ADD CONSTRAINT "spin_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."spin_segments"
    ADD CONSTRAINT "spin_segments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sponsored_ads"
    ADD CONSTRAINT "sponsored_ads_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."system_config"
    ADD CONSTRAINT "system_config_pkey" PRIMARY KEY ("key");



ALTER TABLE ONLY "public"."tiers"
    ADD CONSTRAINT "tiers_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."tiers"
    ADD CONSTRAINT "tiers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tiers"
    ADD CONSTRAINT "tiers_slug_key" UNIQUE ("slug");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_referral_code_key" UNIQUE ("referral_code");



ALTER TABLE ONLY "public"."wallet"
    ADD CONSTRAINT "wallet_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."wallet"
    ADD CONSTRAINT "wallet_user_id_key" UNIQUE ("user_id");



CREATE INDEX "idx_analytics_created_at" ON "public"."analytics" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_analytics_event_time" ON "public"."analytics" USING "btree" ("event_type", "created_at" DESC);



CREATE INDEX "idx_analytics_event_type" ON "public"."analytics" USING "btree" ("event_type");



CREATE INDEX "idx_analytics_user_id" ON "public"."analytics" USING "btree" ("user_id");



CREATE INDEX "idx_campaign_entries_campaign_id" ON "public"."campaign_entries" USING "btree" ("campaign_id");



CREATE INDEX "idx_campaign_entries_user_campaign" ON "public"."campaign_entries" USING "btree" ("campaign_id", "user_id");



CREATE INDEX "idx_campaign_entries_user_id" ON "public"."campaign_entries" USING "btree" ("user_id");



CREATE INDEX "idx_campaigns_dates" ON "public"."campaigns" USING "btree" ("start_date", "end_date");



CREATE INDEX "idx_campaigns_draw_date" ON "public"."campaigns" USING "btree" ("draw_date");



CREATE INDEX "idx_campaigns_merchant_id" ON "public"."campaigns" USING "btree" ("merchant_id");



CREATE INDEX "idx_campaigns_prize_id" ON "public"."campaigns" USING "btree" ("prize_id");



CREATE INDEX "idx_campaigns_status" ON "public"."campaigns" USING "btree" ("status");



CREATE INDEX "idx_claim_history_campaign_id" ON "public"."claim_history" USING "btree" ("campaign_id");



CREATE INDEX "idx_claim_history_claimed_at" ON "public"."claim_history" USING "btree" ("claimed_at" DESC);



CREATE INDEX "idx_claim_history_merchant_id" ON "public"."claim_history" USING "btree" ("merchant_id");



CREATE INDEX "idx_claim_history_qr_id" ON "public"."claim_history" USING "btree" ("qr_id");



CREATE INDEX "idx_claim_history_user_id" ON "public"."claim_history" USING "btree" ("user_id");



CREATE INDEX "idx_mcp_user_mission" ON "public"."mission_condition_progress" USING "btree" ("user_id", "mission_id");



CREATE INDEX "idx_merchants_category" ON "public"."merchants" USING "btree" ("category");



CREATE INDEX "idx_merchants_is_active" ON "public"."merchants" USING "btree" ("is_active");



CREATE INDEX "idx_mission_conditions_action_type" ON "public"."mission_conditions" USING "btree" ("action_type");



CREATE INDEX "idx_mission_conditions_mission_id" ON "public"."mission_conditions" USING "btree" ("mission_id");



CREATE INDEX "idx_mission_progress_mission_id" ON "public"."mission_progress" USING "btree" ("mission_id");



CREATE INDEX "idx_mission_progress_user_id" ON "public"."mission_progress" USING "btree" ("user_id");



CREATE INDEX "idx_mission_progress_user_mission_period" ON "public"."mission_progress" USING "btree" ("mission_id", "user_id", "period_key");



CREATE INDEX "idx_missions_dates" ON "public"."missions" USING "btree" ("valid_from", "valid_until");



CREATE INDEX "idx_missions_is_active" ON "public"."missions" USING "btree" ("is_active");



CREATE INDEX "idx_missions_type" ON "public"."missions" USING "btree" ("type");



CREATE INDEX "idx_outlet_zones_merchant_id" ON "public"."outlet_zones" USING "btree" ("merchant_id");



CREATE INDEX "idx_prizes_category" ON "public"."prizes" USING "btree" ("category");



CREATE INDEX "idx_prizes_is_active" ON "public"."prizes" USING "btree" ("is_active");



CREATE INDEX "idx_qr_batches_created_at" ON "public"."qr_batches" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_qr_batches_generated_by" ON "public"."qr_batches" USING "btree" ("generated_by");



CREATE INDEX "idx_qr_batches_status" ON "public"."qr_batches" USING "btree" ("generation_status");



CREATE INDEX "idx_qr_master_batch_id" ON "public"."qr_master" USING "btree" ("batch_id");



CREATE INDEX "idx_qr_master_created_at" ON "public"."qr_master" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_qr_master_is_used" ON "public"."qr_master" USING "btree" ("is_used");



CREATE INDEX "idx_qr_master_used_by" ON "public"."qr_master" USING "btree" ("used_by");



CREATE INDEX "idx_qr_merchant_mapping_campaign_id" ON "public"."qr_merchant_mapping" USING "btree" ("campaign_id");



CREATE INDEX "idx_qr_merchant_mapping_merchant_id" ON "public"."qr_merchant_mapping" USING "btree" ("merchant_id");



CREATE INDEX "idx_qr_merchant_mapping_status" ON "public"."qr_merchant_mapping" USING "btree" ("status");



CREATE INDEX "idx_qr_security_failed_attempts" ON "public"."qr_security" USING "btree" ("failed_attempt_count") WHERE ("failed_attempt_count" > 0);



CREATE INDEX "idx_qr_security_locked" ON "public"."qr_security" USING "btree" ("locked_until") WHERE ("locked_until" IS NOT NULL);



CREATE INDEX "idx_reports_created_at" ON "public"."reports" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_reports_generated_by" ON "public"."reports" USING "btree" ("generated_by");



CREATE INDEX "idx_reports_report_type" ON "public"."reports" USING "btree" ("report_type");



CREATE INDEX "idx_scan_history_campaign_id" ON "public"."scan_history" USING "btree" ("campaign_id");



CREATE INDEX "idx_scan_history_city" ON "public"."scan_history" USING "btree" ("city");



CREATE INDEX "idx_scan_history_created_at" ON "public"."scan_history" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_scan_history_location_src" ON "public"."scan_history" USING "btree" ("location_source");



CREATE INDEX "idx_scan_history_merchant_id" ON "public"."scan_history" USING "btree" ("merchant_id");



CREATE INDEX "idx_scan_history_state" ON "public"."scan_history" USING "btree" ("state");



CREATE INDEX "idx_scan_history_user_id" ON "public"."scan_history" USING "btree" ("user_id");



CREATE INDEX "idx_scan_locations_city" ON "public"."scan_locations" USING "btree" ("city");



CREATE INDEX "idx_scan_locations_merchant_id" ON "public"."scan_locations" USING "btree" ("merchant_id");



CREATE UNIQUE INDEX "idx_sheet_sync_config_singleton" ON "public"."sheet_sync_config" USING "btree" ((true)) WHERE ("is_auto_sync" IS NOT NULL);



CREATE INDEX "idx_sheet_sync_log_config_id" ON "public"."sheet_sync_log" USING "btree" ("config_id");



CREATE INDEX "idx_sheet_sync_log_started_at" ON "public"."sheet_sync_log" USING "btree" ("started_at" DESC);



CREATE INDEX "idx_spin_history_spun_at" ON "public"."spin_history" USING "btree" ("spun_at" DESC);



CREATE INDEX "idx_spin_history_user_id" ON "public"."spin_history" USING "btree" ("user_id");



CREATE INDEX "idx_spin_segments_is_active" ON "public"."spin_segments" USING "btree" ("is_active");



CREATE INDEX "idx_users_phone" ON "public"."users" USING "btree" ("phone");



CREATE INDEX "idx_users_referred_by" ON "public"."users" USING "btree" ("referred_by");



CREATE INDEX "idx_users_role" ON "public"."users" USING "btree" ("role");



CREATE INDEX "idx_users_tier" ON "public"."users" USING "btree" ("tier");



CREATE UNIQUE INDEX "mission_progress_unique_onetime" ON "public"."mission_progress" USING "btree" ("mission_id", "user_id") WHERE ("period_key" IS NULL);



CREATE UNIQUE INDEX "mission_progress_unique_period" ON "public"."mission_progress" USING "btree" ("mission_id", "user_id", "period_key") WHERE ("period_key" IS NOT NULL);



CREATE UNIQUE INDEX "reward_redemptions_redemption_code_key" ON "public"."reward_redemptions" USING "btree" ("redemption_code");



CREATE UNIQUE INDEX "uq_mcp_condition_user" ON "public"."mission_condition_progress" USING "btree" ("condition_id", "user_id") WHERE ("period_key" IS NULL);



CREATE UNIQUE INDEX "uq_mcp_condition_user_period" ON "public"."mission_condition_progress" USING "btree" ("condition_id", "user_id", "period_key") WHERE ("period_key" IS NOT NULL);



CREATE OR REPLACE TRIGGER "consumer_demo_wallet_init" AFTER INSERT ON "public"."wallet" FOR EACH ROW EXECUTE FUNCTION "public"."_consumer_demo_wallet_setup"();



CREATE OR REPLACE TRIGGER "system_config_set_updated_at" BEFORE UPDATE ON "public"."system_config" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "tiers_set_updated_at" BEFORE UPDATE ON "public"."tiers" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_clear_qr_master_before_user_delete" BEFORE DELETE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."clear_qr_master_on_user_delete"();



CREATE OR REPLACE TRIGGER "trg_sheet_sync_config_updated_at" BEFORE UPDATE ON "public"."sheet_sync_config" FOR EACH ROW EXECUTE FUNCTION "public"."_touch_sheet_sync_config"();



CREATE OR REPLACE TRIGGER "users_set_updated_at" BEFORE UPDATE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "wallet_set_updated_at" BEFORE UPDATE ON "public"."wallet" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



ALTER TABLE ONLY "public"."analytics"
    ADD CONSTRAINT "analytics_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."campaign_entries"
    ADD CONSTRAINT "campaign_entries_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."campaign_entries"
    ADD CONSTRAINT "campaign_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."campaign_prizes"
    ADD CONSTRAINT "campaign_prizes_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."campaign_prizes"
    ADD CONSTRAINT "campaign_prizes_prize_id_fkey" FOREIGN KEY ("prize_id") REFERENCES "public"."prizes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."campaigns"
    ADD CONSTRAINT "campaigns_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."campaigns"
    ADD CONSTRAINT "campaigns_prize_id_fkey" FOREIGN KEY ("prize_id") REFERENCES "public"."prizes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."campaigns"
    ADD CONSTRAINT "campaigns_winner_user_id_fkey" FOREIGN KEY ("winner_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."claim_history"
    ADD CONSTRAINT "claim_history_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."claim_history"
    ADD CONSTRAINT "claim_history_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."scan_locations"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."claim_history"
    ADD CONSTRAINT "claim_history_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."claim_history"
    ADD CONSTRAINT "claim_history_qr_id_fkey" FOREIGN KEY ("qr_id") REFERENCES "public"."qr_master"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."claim_history"
    ADD CONSTRAINT "claim_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."daily_streaks"
    ADD CONSTRAINT "daily_streaks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."mission_condition_progress"
    ADD CONSTRAINT "mission_condition_progress_condition_id_fkey" FOREIGN KEY ("condition_id") REFERENCES "public"."mission_conditions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."mission_condition_progress"
    ADD CONSTRAINT "mission_condition_progress_mission_id_fkey" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."mission_condition_progress"
    ADD CONSTRAINT "mission_condition_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."mission_conditions"
    ADD CONSTRAINT "mission_conditions_mission_id_fkey" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."mission_progress"
    ADD CONSTRAINT "mission_progress_mission_id_fkey" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."mission_progress"
    ADD CONSTRAINT "mission_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."missions"
    ADD CONSTRAINT "missions_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."outlet_zones"
    ADD CONSTRAINT "outlet_zones_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."qr_batches"
    ADD CONSTRAINT "qr_batches_generated_by_fkey" FOREIGN KEY ("generated_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."qr_batches"
    ADD CONSTRAINT "qr_batches_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."qr_master"
    ADD CONSTRAINT "qr_master_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "public"."qr_batches"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."qr_master"
    ADD CONSTRAINT "qr_master_used_by_fkey" FOREIGN KEY ("used_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."qr_merchant_mapping"
    ADD CONSTRAINT "qr_merchant_mapping_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."qr_merchant_mapping"
    ADD CONSTRAINT "qr_merchant_mapping_imported_by_fkey" FOREIGN KEY ("imported_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."qr_merchant_mapping"
    ADD CONSTRAINT "qr_merchant_mapping_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."qr_merchant_mapping"
    ADD CONSTRAINT "qr_merchant_mapping_qr_code_fkey" FOREIGN KEY ("qr_code") REFERENCES "public"."qr_master"("code") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."qr_security"
    ADD CONSTRAINT "qr_security_qr_code_fkey" FOREIGN KEY ("qr_code") REFERENCES "public"."qr_master"("code") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."referrals"
    ADD CONSTRAINT "referrals_referred_user_id_fkey" FOREIGN KEY ("referred_user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."referrals"
    ADD CONSTRAINT "referrals_referrer_id_fkey" FOREIGN KEY ("referrer_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_generated_by_fkey" FOREIGN KEY ("generated_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."reward_redemptions"
    ADD CONSTRAINT "reward_redemptions_reward_id_fkey" FOREIGN KEY ("reward_id") REFERENCES "public"."reward_catalog"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."reward_redemptions"
    ADD CONSTRAINT "reward_redemptions_used_by_fkey" FOREIGN KEY ("used_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."reward_redemptions"
    ADD CONSTRAINT "reward_redemptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."wallet"("user_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."scan_history"
    ADD CONSTRAINT "scan_history_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."scan_history"
    ADD CONSTRAINT "scan_history_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."scan_history"
    ADD CONSTRAINT "scan_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."scan_locations"
    ADD CONSTRAINT "scan_locations_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sheet_sync_log"
    ADD CONSTRAINT "sheet_sync_log_config_id_fkey" FOREIGN KEY ("config_id") REFERENCES "public"."sheet_sync_config"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."spin_history"
    ADD CONSTRAINT "spin_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sponsored_ads"
    ADD CONSTRAINT "sponsored_ads_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_referred_by_fkey" FOREIGN KEY ("referred_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."wallet"
    ADD CONSTRAINT "wallet_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE "public"."analytics" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "analytics_admin_all" ON "public"."analytics" USING ("public"."is_admin"());



CREATE POLICY "analytics_consumer_select" ON "public"."analytics" FOR SELECT USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."campaign_entries" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "campaign_entries_admin_all" ON "public"."campaign_entries" USING ("public"."is_admin"());



CREATE POLICY "campaign_entries_consumer_select" ON "public"."campaign_entries" FOR SELECT USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."campaign_prizes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "campaign_prizes_admin_all" ON "public"."campaign_prizes" TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());



CREATE POLICY "campaign_prizes_select_all" ON "public"."campaign_prizes" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."campaigns" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "campaigns_admin_all" ON "public"."campaigns" USING ("public"."is_admin"());



CREATE POLICY "campaigns_consumer_select" ON "public"."campaigns" FOR SELECT USING (("status" = 'active'::"text"));



ALTER TABLE "public"."claim_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "claim_history_admin_all" ON "public"."claim_history" USING ("public"."is_admin"());



CREATE POLICY "claim_history_consumer_select" ON "public"."claim_history" FOR SELECT USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."daily_streaks" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "mc_admin_all" ON "public"."mission_conditions" USING ("public"."is_admin"());



CREATE POLICY "mc_consumer_select" ON "public"."mission_conditions" FOR SELECT USING (true);



CREATE POLICY "mcp_admin_all" ON "public"."mission_condition_progress" USING ("public"."is_admin"());



CREATE POLICY "mcp_consumer_select" ON "public"."mission_condition_progress" FOR SELECT USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."merchants" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "merchants_admin_all" ON "public"."merchants" USING ("public"."is_admin"());



CREATE POLICY "merchants_consumer_select" ON "public"."merchants" FOR SELECT USING (("is_active" = true));



ALTER TABLE "public"."mission_condition_progress" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."mission_conditions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."mission_progress" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "mission_progress_admin_all" ON "public"."mission_progress" USING ("public"."is_admin"());



CREATE POLICY "mission_progress_consumer_select" ON "public"."mission_progress" FOR SELECT USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."missions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "missions_admin_all" ON "public"."missions" USING ("public"."is_admin"());



CREATE POLICY "missions_consumer_select" ON "public"."missions" FOR SELECT USING (("is_active" = true));



ALTER TABLE "public"."outlet_zones" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "outlet_zones_admin_all" ON "public"."outlet_zones" USING ("public"."is_admin"());



CREATE POLICY "outlet_zones_authenticated_select" ON "public"."outlet_zones" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



ALTER TABLE "public"."prizes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "prizes_admin_all" ON "public"."prizes" USING ("public"."is_admin"());



CREATE POLICY "prizes_consumer_select" ON "public"."prizes" FOR SELECT USING (("is_active" = true));



ALTER TABLE "public"."qr_batches" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "qr_batches_admin_all" ON "public"."qr_batches" USING ("public"."is_admin"());



ALTER TABLE "public"."qr_master" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "qr_master_admin_all" ON "public"."qr_master" USING ("public"."is_admin"());



CREATE POLICY "qr_master_consumer_select" ON "public"."qr_master" FOR SELECT USING (true);



ALTER TABLE "public"."qr_merchant_mapping" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "qr_merchant_mapping_admin_all" ON "public"."qr_merchant_mapping" USING ("public"."is_admin"());



CREATE POLICY "qr_merchant_mapping_consumer_select" ON "public"."qr_merchant_mapping" FOR SELECT USING (("status" = 'active'::"text"));



ALTER TABLE "public"."qr_security" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "qr_security_admin_all" ON "public"."qr_security" USING ("public"."is_admin"());



CREATE POLICY "qr_security_admin_read" ON "public"."qr_security" FOR SELECT TO "authenticated" USING ("public"."is_admin"());



ALTER TABLE "public"."referral_config" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "referral_config_admin_all" ON "public"."referral_config" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());



ALTER TABLE "public"."referrals" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "referrals_admin_all" ON "public"."referrals" TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());



CREATE POLICY "referrals_own_read" ON "public"."referrals" FOR SELECT TO "authenticated" USING ((("referrer_id" = "auth"."uid"()) OR ("referred_user_id" = "auth"."uid"())));



ALTER TABLE "public"."reports" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "reports_admin_all" ON "public"."reports" USING ("public"."is_admin"());



ALTER TABLE "public"."reward_catalog" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "reward_catalog_admin_all" ON "public"."reward_catalog" TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());



CREATE POLICY "reward_catalog_public_read" ON "public"."reward_catalog" FOR SELECT USING (("is_active" = true));



ALTER TABLE "public"."reward_redemptions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "reward_redemptions_admin_all" ON "public"."reward_redemptions" TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());



CREATE POLICY "reward_redemptions_user_select" ON "public"."reward_redemptions" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."scan_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "scan_history_admin_all" ON "public"."scan_history" USING ("public"."is_admin"());



CREATE POLICY "scan_history_consumer_insert" ON "public"."scan_history" FOR INSERT WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "scan_history_consumer_select" ON "public"."scan_history" FOR SELECT USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."scan_locations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "scan_locations_admin_all" ON "public"."scan_locations" USING ("public"."is_admin"());



CREATE POLICY "scan_locations_consumer_select" ON "public"."scan_locations" FOR SELECT USING (true);



ALTER TABLE "public"."sheet_sync_config" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sheet_sync_config_admin" ON "public"."sheet_sync_config" USING ("public"."is_admin"());



ALTER TABLE "public"."sheet_sync_log" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sheet_sync_log_admin" ON "public"."sheet_sync_log" USING ("public"."is_admin"());



ALTER TABLE "public"."spin_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "spin_history_admin_select" ON "public"."spin_history" FOR SELECT USING ("public"."is_admin"());



CREATE POLICY "spin_history_consumer_select" ON "public"."spin_history" FOR SELECT USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."spin_segments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "spin_segments_admin_all" ON "public"."spin_segments" USING ("public"."is_admin"());



CREATE POLICY "spin_segments_consumer_select" ON "public"."spin_segments" FOR SELECT USING (("is_active" = true));



ALTER TABLE "public"."sponsored_ads" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sponsored_ads_admin_all" ON "public"."sponsored_ads" TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());



CREATE POLICY "sponsored_ads_public_read" ON "public"."sponsored_ads" FOR SELECT USING (("is_active" = true));



CREATE POLICY "streak_admin_all" ON "public"."daily_streaks" USING ("public"."is_admin"());



CREATE POLICY "streak_consumer_select" ON "public"."daily_streaks" FOR SELECT USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."system_config" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "system_config_admin_all" ON "public"."system_config" USING ("public"."is_admin"());



ALTER TABLE "public"."tiers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tiers_admin_all" ON "public"."tiers" USING ("public"."is_admin"());



CREATE POLICY "tiers_public_read" ON "public"."tiers" FOR SELECT USING (true);



ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "users_admin_all" ON "public"."users" USING ("public"."is_admin"());



CREATE POLICY "users_consumer_select" ON "public"."users" FOR SELECT USING (("id" = "auth"."uid"()));



CREATE POLICY "users_consumer_update" ON "public"."users" FOR UPDATE USING (("id" = "auth"."uid"())) WITH CHECK ((("id" = "auth"."uid"()) AND ("role" = 'consumer'::"text")));



ALTER TABLE "public"."wallet" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "wallet_admin_select" ON "public"."wallet" FOR SELECT USING ("public"."is_admin"());



CREATE POLICY "wallet_consumer_select" ON "public"."wallet" FOR SELECT USING (("user_id" = "auth"."uid"()));





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";





GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";






















































































































































GRANT ALL ON FUNCTION "public"."_consumer_demo_wallet_setup"() TO "anon";
GRANT ALL ON FUNCTION "public"."_consumer_demo_wallet_setup"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."_consumer_demo_wallet_setup"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."_credit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_credit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."_credit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."_credit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."_credit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."_credit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."_credit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."_debit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_debit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."_debit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."_debit_wallet"("p_user_id" "uuid", "p_reward_type" "text", "p_amount" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."_touch_sheet_sync_config"() TO "anon";
GRANT ALL ON FUNCTION "public"."_touch_sheet_sync_config"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."_touch_sheet_sync_config"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_adjust_wallet"("p_user_id" "uuid", "p_points" integer, "p_tokens" integer, "p_tickets" integer, "p_stamps" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_adjust_wallet"("p_user_id" "uuid", "p_points" integer, "p_tokens" integer, "p_tickets" integer, "p_stamps" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."admin_adjust_wallet"("p_user_id" "uuid", "p_points" integer, "p_tokens" integer, "p_tickets" integer, "p_stamps" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_adjust_wallet"("p_user_id" "uuid", "p_points" integer, "p_tokens" integer, "p_tickets" integer, "p_stamps" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_delete_campaign_prize"("p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_delete_campaign_prize"("p_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."admin_delete_campaign_prize"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_delete_campaign_prize"("p_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_delete_user"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_delete_user"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."admin_delete_user"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_delete_user"("p_user_id" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."referral_config" TO "anon";
GRANT ALL ON TABLE "public"."referral_config" TO "authenticated";
GRANT ALL ON TABLE "public"."referral_config" TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_get_referral_config"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_get_referral_config"() TO "anon";
GRANT ALL ON FUNCTION "public"."admin_get_referral_config"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_get_referral_config"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_list_redemptions"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_list_redemptions"("p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."admin_list_redemptions"("p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_list_redemptions"("p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_reset_user"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_reset_user"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."admin_reset_user"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_reset_user"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_reset_wallet"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_reset_wallet"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."admin_reset_wallet"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_reset_wallet"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_update_redemption_status"("p_redemption_id" "uuid", "p_status" "text", "p_used_by" "uuid", "p_refund" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_update_redemption_status"("p_redemption_id" "uuid", "p_status" "text", "p_used_by" "uuid", "p_refund" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."admin_update_redemption_status"("p_redemption_id" "uuid", "p_status" "text", "p_used_by" "uuid", "p_refund" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_update_redemption_status"("p_redemption_id" "uuid", "p_status" "text", "p_used_by" "uuid", "p_refund" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_update_referral_config"("p_enabled" boolean, "p_referrer_points" integer, "p_referrer_tokens" integer, "p_referrer_tickets" integer, "p_referrer_stamps" integer, "p_referee_points" integer, "p_referee_tokens" integer, "p_referee_tickets" integer, "p_referee_stamps" integer, "p_max_referrals_per_user" integer, "p_daily_referral_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_update_referral_config"("p_enabled" boolean, "p_referrer_points" integer, "p_referrer_tokens" integer, "p_referrer_tickets" integer, "p_referrer_stamps" integer, "p_referee_points" integer, "p_referee_tokens" integer, "p_referee_tickets" integer, "p_referee_stamps" integer, "p_max_referrals_per_user" integer, "p_daily_referral_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."admin_update_referral_config"("p_enabled" boolean, "p_referrer_points" integer, "p_referrer_tokens" integer, "p_referrer_tickets" integer, "p_referrer_stamps" integer, "p_referee_points" integer, "p_referee_tokens" integer, "p_referee_tickets" integer, "p_referee_stamps" integer, "p_max_referrals_per_user" integer, "p_daily_referral_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_update_referral_config"("p_enabled" boolean, "p_referrer_points" integer, "p_referrer_tokens" integer, "p_referrer_tickets" integer, "p_referrer_stamps" integer, "p_referee_points" integer, "p_referee_tokens" integer, "p_referee_tickets" integer, "p_referee_stamps" integer, "p_max_referrals_per_user" integer, "p_daily_referral_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_upsert_campaign_prize"("p_campaign_id" "uuid", "p_prize_id" "uuid", "p_rank_label" "text", "p_sort_order" integer, "p_quantity" integer, "p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_upsert_campaign_prize"("p_campaign_id" "uuid", "p_prize_id" "uuid", "p_rank_label" "text", "p_sort_order" integer, "p_quantity" integer, "p_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."admin_upsert_campaign_prize"("p_campaign_id" "uuid", "p_prize_id" "uuid", "p_rank_label" "text", "p_sort_order" integer, "p_quantity" integer, "p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_upsert_campaign_prize"("p_campaign_id" "uuid", "p_prize_id" "uuid", "p_rank_label" "text", "p_sort_order" integer, "p_quantity" integer, "p_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."claim_daily_streak"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."claim_daily_streak"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."claim_daily_streak"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."claim_daily_streak"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."claim_qr"("p_user_id" "uuid", "p_qr_code" "text", "p_pin" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."claim_qr"("p_user_id" "uuid", "p_qr_code" "text", "p_pin" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."claim_qr"("p_user_id" "uuid", "p_qr_code" "text", "p_pin" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."claim_qr"("p_user_id" "uuid", "p_qr_code" "text", "p_pin" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."clear_qr_master_on_user_delete"() TO "anon";
GRANT ALL ON FUNCTION "public"."clear_qr_master_on_user_delete"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."clear_qr_master_on_user_delete"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."complete_mission"("p_user_id" "uuid", "p_mission_id" "uuid", "p_period_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."complete_mission"("p_user_id" "uuid", "p_mission_id" "uuid", "p_period_key" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."complete_mission"("p_user_id" "uuid", "p_mission_id" "uuid", "p_period_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."complete_mission"("p_user_id" "uuid", "p_mission_id" "uuid", "p_period_key" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."draw_campaign_winner"("p_campaign_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."draw_campaign_winner"("p_campaign_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."draw_campaign_winner"("p_campaign_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."draw_campaign_winner"("p_campaign_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."enter_campaign"("p_user_id" "uuid", "p_campaign_id" "uuid", "p_tickets" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enter_campaign"("p_user_id" "uuid", "p_campaign_id" "uuid", "p_tickets" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."enter_campaign"("p_user_id" "uuid", "p_campaign_id" "uuid", "p_tickets" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."enter_campaign"("p_user_id" "uuid", "p_campaign_id" "uuid", "p_tickets" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."generate_qr_batch"("p_size" integer, "p_admin_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."generate_qr_batch"("p_size" integer, "p_admin_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."generate_qr_batch"("p_size" integer, "p_admin_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_qr_batch"("p_size" integer, "p_admin_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_qr_export"("p_batch_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."generate_qr_export"("p_batch_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_qr_export"("p_batch_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_campaign_scan_performance"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_campaign_scan_performance"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_campaign_scan_performance"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_campaign_scan_performance"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_city_distribution"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_city_distribution"("p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_city_distribution"("p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_city_distribution"("p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_daily_scan_data"("p_days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_daily_scan_data"("p_days" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_daily_scan_data"("p_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_daily_scan_data"("p_days" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_hourly_scan_data"("p_days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_hourly_scan_data"("p_days" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_hourly_scan_data"("p_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_hourly_scan_data"("p_days" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_location_consent_stats"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_location_consent_stats"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_location_consent_stats"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_location_consent_stats"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_merchant_scan_leaderboard"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_merchant_scan_leaderboard"("p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_merchant_scan_leaderboard"("p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_merchant_scan_leaderboard"("p_limit" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."get_qr_batch_export_page"("p_batch_id" "uuid", "p_limit" integer, "p_offset" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_qr_batch_export_page"("p_batch_id" "uuid", "p_limit" integer, "p_offset" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_qr_batch_export_page"("p_batch_id" "uuid", "p_limit" integer, "p_offset" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."get_referral_invite"("p_code" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_referral_invite"("p_code" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_referral_invite"("p_code" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_referral_rewards"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_referral_rewards"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_referral_rewards"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_repeat_scan_count"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_repeat_scan_count"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_repeat_scan_count"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_repeat_scan_count"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_state_distribution"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_state_distribution"("p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_state_distribution"("p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_state_distribution"("p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_streak_status"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_streak_status"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_streak_status"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_streak_status"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_system_config_int"("p_key" "text", "p_default" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_system_config_int"("p_key" "text", "p_default" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_system_config_int"("p_key" "text", "p_default" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_system_config_int"("p_key" "text", "p_default" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_tier_for_stamps"("p_stamps" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_tier_for_stamps"("p_stamps" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_tier_for_stamps"("p_stamps" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_tier_for_stamps"("p_stamps" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_tier_multiplier"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_tier_multiplier"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_tier_multiplier"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_tier_multiplier"("p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_user_redemptions"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_redemptions"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_redemptions"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."import_merchant_mapping"("p_rows" "jsonb", "p_admin_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."import_merchant_mapping"("p_rows" "jsonb", "p_admin_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."import_merchant_mapping"("p_rows" "jsonb", "p_admin_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."import_merchant_mapping"("p_rows" "jsonb", "p_admin_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."increment_mission_progress"("p_user_id" "uuid", "p_action_type" "text", "p_period_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."increment_mission_progress"("p_user_id" "uuid", "p_action_type" "text", "p_period_key" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."increment_mission_progress"("p_user_id" "uuid", "p_action_type" "text", "p_period_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."increment_mission_progress"("p_user_id" "uuid", "p_action_type" "text", "p_period_key" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_admin"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_weak_pin"("p_pin" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_weak_pin"("p_pin" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."is_weak_pin"("p_pin" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_weak_pin"("p_pin" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."mask_phone"("p" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."mask_phone"("p" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mask_phone"("p" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."preview_qr_with_pin"("p_qr_code" "text", "p_pin" "text", "p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."preview_qr_with_pin"("p_qr_code" "text", "p_pin" "text", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."preview_qr_with_pin"("p_qr_code" "text", "p_pin" "text", "p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."redeem_reward"("p_user_id" "uuid", "p_reward_id" "uuid", "p_quantity" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."redeem_reward"("p_user_id" "uuid", "p_reward_id" "uuid", "p_quantity" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."redeem_reward"("p_user_id" "uuid", "p_reward_id" "uuid", "p_quantity" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."redeem_reward"("p_user_id" "uuid", "p_reward_id" "uuid", "p_quantity" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."regenerate_pin"("p_qr_code" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."regenerate_pin"("p_qr_code" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."regenerate_pin"("p_qr_code" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."regenerate_pin"("p_qr_code" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."register_new_user"("p_user_id" "uuid", "p_phone" "text", "p_full_name" "text", "p_email" "text", "p_referred_by_code" "text", "p_first_name" "text", "p_last_name" "text", "p_date_of_birth" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."register_new_user"("p_user_id" "uuid", "p_phone" "text", "p_full_name" "text", "p_email" "text", "p_referred_by_code" "text", "p_first_name" "text", "p_last_name" "text", "p_date_of_birth" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."register_new_user"("p_user_id" "uuid", "p_phone" "text", "p_full_name" "text", "p_email" "text", "p_referred_by_code" "text", "p_first_name" "text", "p_last_name" "text", "p_date_of_birth" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."register_new_user"("p_user_id" "uuid", "p_phone" "text", "p_full_name" "text", "p_email" "text", "p_referred_by_code" "text", "p_first_name" "text", "p_last_name" "text", "p_date_of_birth" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."reset_consumer_demo"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reset_consumer_demo"() TO "anon";
GRANT ALL ON FUNCTION "public"."reset_consumer_demo"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."reset_consumer_demo"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."reset_pin_lock"("p_qr_code" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reset_pin_lock"("p_qr_code" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."reset_pin_lock"("p_qr_code" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reset_pin_lock"("p_qr_code" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."spin_wheel"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."spin_wheel"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."spin_wheel"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."spin_wheel"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."streak_day_reward"("p_streak_day" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."streak_day_reward"("p_streak_day" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."streak_day_reward"("p_streak_day" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."streak_day_reward"("p_streak_day" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."title_case"("p" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."title_case"("p" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."title_case"("p" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."to_dabo_serial"("n" bigint) TO "anon";
GRANT ALL ON FUNCTION "public"."to_dabo_serial"("n" bigint) TO "authenticated";
GRANT ALL ON FUNCTION "public"."to_dabo_serial"("n" bigint) TO "service_role";


















GRANT ALL ON TABLE "public"."analytics" TO "anon";
GRANT ALL ON TABLE "public"."analytics" TO "authenticated";
GRANT ALL ON TABLE "public"."analytics" TO "service_role";



GRANT ALL ON TABLE "public"."campaign_entries" TO "anon";
GRANT ALL ON TABLE "public"."campaign_entries" TO "authenticated";
GRANT ALL ON TABLE "public"."campaign_entries" TO "service_role";



GRANT ALL ON TABLE "public"."campaign_prizes" TO "anon";
GRANT ALL ON TABLE "public"."campaign_prizes" TO "authenticated";
GRANT ALL ON TABLE "public"."campaign_prizes" TO "service_role";



GRANT ALL ON TABLE "public"."campaigns" TO "anon";
GRANT ALL ON TABLE "public"."campaigns" TO "authenticated";
GRANT ALL ON TABLE "public"."campaigns" TO "service_role";



GRANT ALL ON TABLE "public"."claim_history" TO "anon";
GRANT ALL ON TABLE "public"."claim_history" TO "authenticated";
GRANT ALL ON TABLE "public"."claim_history" TO "service_role";



GRANT ALL ON TABLE "public"."daily_streaks" TO "anon";
GRANT ALL ON TABLE "public"."daily_streaks" TO "authenticated";
GRANT ALL ON TABLE "public"."daily_streaks" TO "service_role";



GRANT ALL ON TABLE "public"."merchants" TO "anon";
GRANT ALL ON TABLE "public"."merchants" TO "authenticated";
GRANT ALL ON TABLE "public"."merchants" TO "service_role";



GRANT ALL ON TABLE "public"."mission_condition_progress" TO "anon";
GRANT ALL ON TABLE "public"."mission_condition_progress" TO "authenticated";
GRANT ALL ON TABLE "public"."mission_condition_progress" TO "service_role";



GRANT ALL ON TABLE "public"."mission_conditions" TO "anon";
GRANT ALL ON TABLE "public"."mission_conditions" TO "authenticated";
GRANT ALL ON TABLE "public"."mission_conditions" TO "service_role";



GRANT ALL ON TABLE "public"."mission_progress" TO "anon";
GRANT ALL ON TABLE "public"."mission_progress" TO "authenticated";
GRANT ALL ON TABLE "public"."mission_progress" TO "service_role";



GRANT ALL ON TABLE "public"."missions" TO "anon";
GRANT ALL ON TABLE "public"."missions" TO "authenticated";
GRANT ALL ON TABLE "public"."missions" TO "service_role";



GRANT ALL ON TABLE "public"."outlet_zones" TO "anon";
GRANT ALL ON TABLE "public"."outlet_zones" TO "authenticated";
GRANT ALL ON TABLE "public"."outlet_zones" TO "service_role";



GRANT ALL ON TABLE "public"."prizes" TO "anon";
GRANT ALL ON TABLE "public"."prizes" TO "authenticated";
GRANT ALL ON TABLE "public"."prizes" TO "service_role";



GRANT ALL ON TABLE "public"."qr_batches" TO "anon";
GRANT ALL ON TABLE "public"."qr_batches" TO "authenticated";
GRANT ALL ON TABLE "public"."qr_batches" TO "service_role";



GRANT ALL ON TABLE "public"."qr_master" TO "anon";
GRANT ALL ON TABLE "public"."qr_master" TO "authenticated";
GRANT ALL ON TABLE "public"."qr_master" TO "service_role";



GRANT ALL ON TABLE "public"."qr_merchant_mapping" TO "anon";
GRANT ALL ON TABLE "public"."qr_merchant_mapping" TO "authenticated";
GRANT ALL ON TABLE "public"."qr_merchant_mapping" TO "service_role";



GRANT ALL ON TABLE "public"."qr_security" TO "anon";
GRANT ALL ON TABLE "public"."qr_security" TO "authenticated";
GRANT ALL ON TABLE "public"."qr_security" TO "service_role";



GRANT ALL ON TABLE "public"."referrals" TO "anon";
GRANT ALL ON TABLE "public"."referrals" TO "authenticated";
GRANT ALL ON TABLE "public"."referrals" TO "service_role";



GRANT ALL ON TABLE "public"."reports" TO "anon";
GRANT ALL ON TABLE "public"."reports" TO "authenticated";
GRANT ALL ON TABLE "public"."reports" TO "service_role";



GRANT ALL ON TABLE "public"."reward_catalog" TO "anon";
GRANT ALL ON TABLE "public"."reward_catalog" TO "authenticated";
GRANT ALL ON TABLE "public"."reward_catalog" TO "service_role";



GRANT ALL ON TABLE "public"."reward_redemptions" TO "anon";
GRANT ALL ON TABLE "public"."reward_redemptions" TO "authenticated";
GRANT ALL ON TABLE "public"."reward_redemptions" TO "service_role";



GRANT ALL ON TABLE "public"."scan_history" TO "anon";
GRANT ALL ON TABLE "public"."scan_history" TO "authenticated";
GRANT ALL ON TABLE "public"."scan_history" TO "service_role";



GRANT ALL ON TABLE "public"."scan_locations" TO "anon";
GRANT ALL ON TABLE "public"."scan_locations" TO "authenticated";
GRANT ALL ON TABLE "public"."scan_locations" TO "service_role";



GRANT ALL ON TABLE "public"."sheet_sync_config" TO "anon";
GRANT ALL ON TABLE "public"."sheet_sync_config" TO "authenticated";
GRANT ALL ON TABLE "public"."sheet_sync_config" TO "service_role";



GRANT ALL ON TABLE "public"."sheet_sync_log" TO "anon";
GRANT ALL ON TABLE "public"."sheet_sync_log" TO "authenticated";
GRANT ALL ON TABLE "public"."sheet_sync_log" TO "service_role";



GRANT ALL ON TABLE "public"."spin_history" TO "anon";
GRANT ALL ON TABLE "public"."spin_history" TO "authenticated";
GRANT ALL ON TABLE "public"."spin_history" TO "service_role";



GRANT ALL ON TABLE "public"."spin_segments" TO "anon";
GRANT ALL ON TABLE "public"."spin_segments" TO "authenticated";
GRANT ALL ON TABLE "public"."spin_segments" TO "service_role";



GRANT ALL ON TABLE "public"."sponsored_ads" TO "anon";
GRANT ALL ON TABLE "public"."sponsored_ads" TO "authenticated";
GRANT ALL ON TABLE "public"."sponsored_ads" TO "service_role";



GRANT ALL ON TABLE "public"."system_config" TO "anon";
GRANT ALL ON TABLE "public"."system_config" TO "authenticated";
GRANT ALL ON TABLE "public"."system_config" TO "service_role";



GRANT ALL ON TABLE "public"."tiers" TO "anon";
GRANT ALL ON TABLE "public"."tiers" TO "authenticated";
GRANT ALL ON TABLE "public"."tiers" TO "service_role";



GRANT ALL ON TABLE "public"."users" TO "anon";
GRANT ALL ON TABLE "public"."users" TO "authenticated";
GRANT ALL ON TABLE "public"."users" TO "service_role";



GRANT ALL ON TABLE "public"."wallet" TO "anon";
GRANT ALL ON TABLE "public"."wallet" TO "authenticated";
GRANT ALL ON TABLE "public"."wallet" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";
































  drop policy if exists "auth_delete_ads" on "storage"."objects";
  create policy "auth_delete_ads"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using ((bucket_id = 'ads'::text));



  drop policy if exists "auth_delete_campaigns" on "storage"."objects";
  create policy "auth_delete_campaigns"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using ((bucket_id = 'campaigns'::text));



  drop policy if exists "auth_delete_merchant-media" on "storage"."objects";
  create policy "auth_delete_merchant-media"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using ((bucket_id = 'merchant-media'::text));



  drop policy if exists "auth_delete_missions" on "storage"."objects";
  create policy "auth_delete_missions"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using ((bucket_id = 'missions'::text));



  drop policy if exists "auth_delete_prizes" on "storage"."objects";
  create policy "auth_delete_prizes"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using ((bucket_id = 'prizes'::text));



  drop policy if exists "auth_delete_rewards" on "storage"."objects";
  create policy "auth_delete_rewards"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using ((bucket_id = 'rewards'::text));



  drop policy if exists "auth_insert_ads" on "storage"."objects";
  create policy "auth_insert_ads"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check ((bucket_id = 'ads'::text));



  drop policy if exists "auth_insert_campaigns" on "storage"."objects";
  create policy "auth_insert_campaigns"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check ((bucket_id = 'campaigns'::text));



  drop policy if exists "auth_insert_merchant-media" on "storage"."objects";
  create policy "auth_insert_merchant-media"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check ((bucket_id = 'merchant-media'::text));



  drop policy if exists "auth_insert_missions" on "storage"."objects";
  create policy "auth_insert_missions"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check ((bucket_id = 'missions'::text));



  drop policy if exists "auth_insert_prizes" on "storage"."objects";
  create policy "auth_insert_prizes"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check ((bucket_id = 'prizes'::text));



  drop policy if exists "auth_insert_rewards" on "storage"."objects";
  create policy "auth_insert_rewards"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check ((bucket_id = 'rewards'::text));



  drop policy if exists "auth_update_ads" on "storage"."objects";
  create policy "auth_update_ads"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using ((bucket_id = 'ads'::text));



  drop policy if exists "auth_update_campaigns" on "storage"."objects";
  create policy "auth_update_campaigns"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using ((bucket_id = 'campaigns'::text));



  drop policy if exists "auth_update_merchant-media" on "storage"."objects";
  create policy "auth_update_merchant-media"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using ((bucket_id = 'merchant-media'::text));



  drop policy if exists "auth_update_missions" on "storage"."objects";
  create policy "auth_update_missions"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using ((bucket_id = 'missions'::text));



  drop policy if exists "auth_update_prizes" on "storage"."objects";
  create policy "auth_update_prizes"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using ((bucket_id = 'prizes'::text));



  drop policy if exists "auth_update_rewards" on "storage"."objects";
  create policy "auth_update_rewards"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using ((bucket_id = 'rewards'::text));



  drop policy if exists "public_read_ads" on "storage"."objects";
  create policy "public_read_ads"
  on "storage"."objects"
  as permissive
  for select
  to public
using ((bucket_id = 'ads'::text));



  drop policy if exists "public_read_campaigns" on "storage"."objects";
  create policy "public_read_campaigns"
  on "storage"."objects"
  as permissive
  for select
  to public
using ((bucket_id = 'campaigns'::text));



  drop policy if exists "public_read_merchant-media" on "storage"."objects";
  create policy "public_read_merchant-media"
  on "storage"."objects"
  as permissive
  for select
  to public
using ((bucket_id = 'merchant-media'::text));



  drop policy if exists "public_read_missions" on "storage"."objects";
  create policy "public_read_missions"
  on "storage"."objects"
  as permissive
  for select
  to public
using ((bucket_id = 'missions'::text));



  drop policy if exists "public_read_prizes" on "storage"."objects";
  create policy "public_read_prizes"
  on "storage"."objects"
  as permissive
  for select
  to public
using ((bucket_id = 'prizes'::text));



  drop policy if exists "public_read_rewards" on "storage"."objects";
  create policy "public_read_rewards"
  on "storage"."objects"
  as permissive
  for select
  to public
using ((bucket_id = 'rewards'::text));



  drop policy if exists "user_avatars_public_read" on "storage"."objects";
  create policy "user_avatars_public_read"
  on "storage"."objects"
  as permissive
  for select
  to public
using ((bucket_id = 'user-avatars'::text));



  drop policy if exists "user_avatars_self_insert" on "storage"."objects";
  create policy "user_avatars_self_insert"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check (((bucket_id = 'user-avatars'::text) AND ((storage.foldername(name))[1] = 'avatars'::text)));



  drop policy if exists "user_avatars_self_update" on "storage"."objects";
  create policy "user_avatars_self_update"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using (((bucket_id = 'user-avatars'::text) AND ((storage.foldername(name))[1] = 'avatars'::text)));



