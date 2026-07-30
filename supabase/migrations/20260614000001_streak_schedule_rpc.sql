-- ============================================================================
--  Expose the daily-streak reward schedule to the consumer app.
--
--  Bug: DailyStreakCard hardcoded the 7-day reward dots ([1,1,2,1,1,1,3]).
--  The real schedule lives in system_config.daily_streak_rewards, but that
--  table's only RLS policy is is_admin(), so the consumer cannot read it — a
--  table read would silently fall back to the default and never reflect admin
--  edits. This SECURITY DEFINER function exposes ONLY the schedule (not the
--  whole config table) to authenticated/anon callers.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_streak_schedule()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (SELECT value::jsonb FROM public.system_config WHERE key = 'daily_streak_rewards'),
    '{"day_1":1,"day_2":1,"day_3":2,"day_4":1,"day_5":1,"day_6":1,"day_7":3}'::jsonb);
$function$;

GRANT EXECUTE ON FUNCTION public.get_streak_schedule() TO anon, authenticated;
