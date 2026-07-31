-- ============================================================================
--  In-app feedback: consumers submit feedback; admins read it + see an unread
--  badge (the "notification"). Stored in a dedicated table so it's easy to view
--  and triage from the admin dashboard.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.feedback (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES public.users(id) ON DELETE SET NULL,
  rating     integer CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  category   text,
  message    text NOT NULL,
  is_read    boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_feedback_created ON public.feedback(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_unread  ON public.feedback(is_read) WHERE is_read = false;

ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS feedback_user_insert ON public.feedback;
DROP POLICY IF EXISTS feedback_user_select ON public.feedback;
DROP POLICY IF EXISTS feedback_admin_all   ON public.feedback;
CREATE POLICY feedback_user_insert ON public.feedback FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY feedback_user_select ON public.feedback FOR SELECT USING (user_id = auth.uid());
CREATE POLICY feedback_admin_all   ON public.feedback FOR ALL USING (public.is_admin());

-- Allow 'feedback' analytics events (so it can surface in admin activity too).
ALTER TABLE public.analytics DROP CONSTRAINT IF EXISTS analytics_event_type_check;
ALTER TABLE public.analytics ADD CONSTRAINT analytics_event_type_check CHECK (
  event_type = ANY (ARRAY[
    'qr_claim'::text, 'spin'::text, 'mission_complete'::text, 'campaign_entry'::text,
    'referral'::text, 'login'::text, 'reward_redemption'::text, 'daily_claim'::text,
    'partner_visit'::text, 'reward_redeem'::text, 'merchant_game_play'::text, 'feedback'::text
  ])
);

-- submit_feedback: insert the caller's feedback (guards user_id to auth.uid()).
CREATE OR REPLACE FUNCTION public.submit_feedback(p_message text, p_rating integer DEFAULT NULL, p_category text DEFAULT NULL)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_id  uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF p_message IS NULL OR length(btrim(p_message)) = 0 THEN RAISE EXCEPTION 'empty_message'; END IF;

  INSERT INTO public.feedback (user_id, rating, category, message)
  VALUES (v_uid, p_rating, NULLIF(btrim(p_category), ''), btrim(p_message))
  RETURNING id INTO v_id;

  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('feedback', v_uid, jsonb_build_object('feedback_id', v_id, 'rating', p_rating, 'category', p_category));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN v_id;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.submit_feedback(text, integer, text) TO authenticated;

-- get_unread_feedback_count: cheap badge source for the admin sidebar.
CREATE OR REPLACE FUNCTION public.get_unread_feedback_count()
 RETURNS integer
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT count(*)::integer FROM public.feedback WHERE is_read = false;
$function$;

GRANT EXECUTE ON FUNCTION public.get_unread_feedback_count() TO authenticated;
