-- RPC for paginated QR batch export
-- Uses a direct SQL function to bypass PostgREST's 1000-row max-rows cap,
-- which cannot be overridden via .range() on the hosted Supabase platform.
-- Called by the generate-qr-images Edge Function instead of a direct table query.

CREATE OR REPLACE FUNCTION public.get_qr_batch_export_page(
  p_batch_id uuid,
  p_limit    integer,
  p_offset   integer
)
RETURNS TABLE (code text, pin text)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT m.code, s.pin
  FROM   public.qr_master   m
  JOIN   public.qr_security s ON s.qr_code = m.code
  WHERE  m.batch_id = p_batch_id
  ORDER  BY m.code
  LIMIT  p_limit
  OFFSET p_offset;
$$;

GRANT EXECUTE ON FUNCTION public.get_qr_batch_export_page(uuid, integer, integer)
  TO service_role;
