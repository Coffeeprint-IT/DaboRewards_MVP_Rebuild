-- ============================================================================
--  Home gamification hooks (read-only, anonymized):
--   1. get_recent_wins(limit)     — community "just won" feed for the Home ticker
--      (merchant scratch wins + spin wins), phone masked to last 4 digits.
--   2. get_winnable_prizes(limit) — prizes currently winnable across live
--      merchant games, for the Home "jackpot" teaser carousel.
--  Both are SECURITY DEFINER so they can read across users safely while only
--  ever returning anonymized / public-safe fields.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_recent_wins(p_limit integer DEFAULT 12)
 RETURNS TABLE(mask text, label text, source text, won_at timestamptz)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH wins AS (
    -- Merchant scratch / instant-win prizes (skip no-win results)
    SELECT a.user_id,
           COALESCE(a.metadata->>'prize_label', 'a prize') AS label,
           COALESCE(a.metadata->>'game_title', 'Scratch & Win') AS source,
           a.created_at
    FROM public.analytics a
    WHERE a.event_type = 'merchant_game_play'
      AND COALESCE(a.metadata->>'prize_type', 'none') <> 'none'
    UNION ALL
    -- Spin & Win wins (reward_amount > 0)
    SELECT a.user_id,
           COALESCE(a.metadata->>'segment', 'a prize') AS label,
           'Spin & Win' AS source,
           a.created_at
    FROM public.analytics a
    WHERE a.event_type = 'spin'
      AND COALESCE((a.metadata->>'reward_amount')::numeric, 0) > 0
  )
  SELECT
    CASE
      WHEN u.phone IS NULL THEN '****'
      ELSE '****' || right(regexp_replace(u.phone, '\D', '', 'g'), 4)
    END AS mask,
    w.label,
    w.source,
    w.created_at AS won_at
  FROM wins w
  LEFT JOIN public.users u ON u.id = w.user_id
  ORDER BY w.created_at DESC
  LIMIT GREATEST(p_limit, 1);
$function$;

GRANT EXECUTE ON FUNCTION public.get_recent_wins(integer) TO anon, authenticated;


CREATE OR REPLACE FUNCTION public.get_winnable_prizes(p_limit integer DEFAULT 12)
 RETURNS TABLE(
   prize_id uuid, label text, label_ms text, label_zh text, image_url text,
   prize_type text, merchant_id uuid, merchant_name text, merchant_logo text
 )
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT p.id, p.label, p.label_ms, p.label_zh, p.image_url, p.prize_type,
         m.id, m.name, m.logo_url
  FROM public.merchant_game_prizes p
  JOIN public.merchant_games g ON g.id = p.game_id
  JOIN public.merchants m      ON m.id = g.merchant_id
  WHERE p.is_active = TRUE
    AND p.prize_type <> 'none'
    AND g.is_active = TRUE
    AND (g.starts_at IS NULL OR g.starts_at <= now())
    AND (g.ends_at   IS NULL OR g.ends_at   >= now())
    AND (p.stock_remaining IS NULL OR p.stock_remaining > 0)
  ORDER BY p.weight DESC, p.sort_order
  LIMIT GREATEST(p_limit, 1);
$function$;

GRANT EXECUTE ON FUNCTION public.get_winnable_prizes(integer) TO anon, authenticated;
