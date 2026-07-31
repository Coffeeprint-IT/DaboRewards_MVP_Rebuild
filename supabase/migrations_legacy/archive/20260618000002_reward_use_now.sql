-- ============================================================================
--  Feature #3 — consumer "Use Now" reward-used flow.
--
--  Backend already had reward_redemptions.status / used_at / used_by and the
--  admin mark-used RPC. This adds:
--   1. get_user_redemptions returns the provider (merchant) name + logo, so the
--      consumer "Use Now" confirmation screen can show merchant branding.
--   2. use_my_reward(): the consumer marks THEIR OWN active reward as used
--      (slide-to-confirm). Sets status='used', used_at, used_by=self. Guarded.
-- ============================================================================

-- 1. Extend get_user_redemptions with merchant branding (return type changes) ----
DROP FUNCTION IF EXISTS public.get_user_redemptions(uuid);
CREATE FUNCTION public.get_user_redemptions(p_user_id uuid)
 RETURNS TABLE(
   id uuid, reward_id uuid, reward_name text, reward_image text, points_spent integer,
   status text, redeemed_at timestamptz, expires_at timestamptz, used_at timestamptz,
   redemption_code text, reward_description text, reward_category text,
   merchant_name text, merchant_logo text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
           rc.description, rc.category, m.name, m.logo_url
    FROM  public.reward_redemptions rr
    JOIN  public.reward_catalog     rc ON rc.id = rr.reward_id
    LEFT JOIN public.merchants      m  ON m.id  = rc.merchant_id
    WHERE rr.user_id = p_user_id
    ORDER BY rr.redeemed_at DESC;
END;
$function$;
GRANT EXECUTE ON FUNCTION public.get_user_redemptions(uuid) TO anon, authenticated;

-- 2. Consumer self-service "use my reward" --------------------------------------
CREATE OR REPLACE FUNCTION public.use_my_reward(p_redemption_id uuid)
 RETURNS TABLE(result text, used_at timestamptz)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_row public.reward_redemptions%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.reward_redemptions
   WHERE id = p_redemption_id FOR UPDATE;

  IF NOT FOUND OR v_row.user_id IS DISTINCT FROM auth.uid() THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::timestamptz; RETURN;
  END IF;
  IF v_row.status = 'used' THEN
    RETURN QUERY SELECT 'already_used'::text, v_row.used_at; RETURN;
  END IF;
  IF v_row.status = 'expired'
     OR (v_row.expires_at IS NOT NULL AND v_row.expires_at < now()) THEN
    UPDATE public.reward_redemptions SET status = 'expired'
     WHERE id = p_redemption_id AND status <> 'expired';
    RETURN QUERY SELECT 'expired'::text, NULL::timestamptz; RETURN;
  END IF;
  IF v_row.status <> 'active' THEN
    RETURN QUERY SELECT v_row.status, NULL::timestamptz; RETURN;
  END IF;

  UPDATE public.reward_redemptions
     SET status = 'used', used_at = now(), used_by = auth.uid()
   WHERE id = p_redemption_id;

  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('reward_redeem', auth.uid(), jsonb_build_object(
      'redemption_id', p_redemption_id, 'reward_id', v_row.reward_id,
      'redemption_code', v_row.redemption_code, 'self_used', true));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'used'::text, now();
END;
$function$;
GRANT EXECUTE ON FUNCTION public.use_my_reward(uuid) TO authenticated;
