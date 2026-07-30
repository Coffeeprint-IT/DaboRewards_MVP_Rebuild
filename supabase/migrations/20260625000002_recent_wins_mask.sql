-- ============================================================================
--  get_recent_wins: mask phones with their real Malaysian shape instead of
--  '****1234'. Strip the 60 country code → local 0-prefixed number, then keep
--  the first 3 + last 2 digits, e.g. 60123456789 → 012*****89.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_recent_wins(p_limit integer DEFAULT 12)
 RETURNS TABLE(mask text, label text, source text, won_at timestamptz)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH wins AS (
    SELECT a.user_id,
           COALESCE(a.metadata->>'prize_label', 'a prize') AS label,
           COALESCE(a.metadata->>'game_title', 'Scratch & Win') AS source,
           a.created_at
    FROM public.analytics a
    WHERE a.event_type = 'merchant_game_play'
      AND COALESCE(a.metadata->>'prize_type', 'none') <> 'none'
    UNION ALL
    SELECT a.user_id,
           COALESCE(a.metadata->>'segment', 'a prize') AS label,
           'Spin & Win' AS source,
           a.created_at
    FROM public.analytics a
    WHERE a.event_type = 'spin'
      AND COALESCE((a.metadata->>'reward_amount')::numeric, 0) > 0
  ),
  normalized AS (
    SELECT w.label, w.source, w.created_at,
           CASE
             WHEN left(regexp_replace(COALESCE(u.phone,''), '\D', '', 'g'), 2) = '60'
               THEN '0' || substr(regexp_replace(u.phone, '\D', '', 'g'), 3)
             ELSE regexp_replace(COALESCE(u.phone,''), '\D', '', 'g')
           END AS local_no
    FROM wins w
    LEFT JOIN public.users u ON u.id = w.user_id
  )
  SELECT
    CASE
      WHEN length(local_no) <= 5 THEN '01*****'
      ELSE left(local_no, 3) || repeat('*', length(local_no) - 5) || right(local_no, 2)
    END AS mask,
    label, source, created_at AS won_at
  FROM normalized
  ORDER BY created_at DESC
  LIMIT GREATEST(p_limit, 1);
$function$;

GRANT EXECUTE ON FUNCTION public.get_recent_wins(integer) TO anon, authenticated;
