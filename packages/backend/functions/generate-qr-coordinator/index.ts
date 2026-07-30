/**
 * Supabase Edge Function: generate-qr-coordinator
 * Runtime: Deno (Supabase Edge Runtime)
 *
 * Entry point called by the generate_qr_batch Postgres RPC via pg_net.
 * Orchestrates QR image generation for any batch size without exceeding
 * the 512 MB Edge Function memory limit.
 *
 * Strategy:
 *   ≤ 10,000 codes  — single generate-qr-images invocation
 *   > 10,000 codes  — splits into 10k-code chunks, calls generate-qr-images
 *                     for each chunk, then marks the batch complete with all URLs.
 *
 * Input:  { batch_id: string }
 * Output: { ok: true, batch_id, total_codes, chunks } on success.
 *
 * Environment variables:
 *   SUPABASE_URL              — project URL
 *   SUPABASE_SERVICE_ROLE_KEY — service role key
 *   QR_IMAGES_FUNCTION_URL    — full URL to generate-qr-images function
 *                               Defaults to same-project URL derived from SUPABASE_URL.
 *
 * Deploy:
 *   supabase functions deploy generate-qr-coordinator --no-verify-jwt
 */

import { createClient } from 'npm:@supabase/supabase-js@2';

const CHUNK_SIZE          = 10_000;
const STORAGE_BUCKET      = Deno.env.get('QR_STORAGE_BUCKET') ?? 'qr-exports';
const SERVICE_ROLE_KEY    = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

function getImagesUrl(): string {
  const explicit = Deno.env.get('QR_IMAGES_FUNCTION_URL');
  if (explicit) return explicit;
  const base = Deno.env.get('SUPABASE_URL') ?? '';
  // Convert https://<ref>.supabase.co → https://<ref>.supabase.co/functions/v1/generate-qr-images
  return `${base}/functions/v1/generate-qr-images`;
}

// ─── Main handler ─────────────────────────────────────────────────────────────

Deno.serve(async (req: Request): Promise<Response> => {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  }

  let batch_id: string;
  try {
    ({ batch_id } = await req.json());
    if (!batch_id) throw new Error('batch_id required');
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 400 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    SERVICE_ROLE_KEY,
    { auth: { persistSession: false } }
  );

  // ── Fetch batch record ──────────────────────────────────────────────────────
  const { data: batch, error: batchErr } = await supabase
    .from('qr_batches')
    .select('id, size, generation_status')
    .eq('id', batch_id)
    .single();

  if (batchErr || !batch) {
    return new Response(
      JSON.stringify({ error: batchErr?.message ?? 'batch_not_found' }),
      { status: 404 }
    );
  }

  if (batch.generation_status === 'complete') {
    return new Response(JSON.stringify({ ok: true, skipped: 'already_complete' }));
  }

  // Ensure status is 'generating'
  await supabase
    .from('qr_batches')
    .update({ generation_status: 'generating', generation_started_at: new Date().toISOString() })
    .eq('id', batch_id);

  const totalCodes  = batch.size as number;
  const numChunks   = Math.ceil(totalCodes / CHUNK_SIZE);
  const imagesUrl   = getImagesUrl();
  const bearerToken = `Bearer ${SERVICE_ROLE_KEY}`;

  // ── Dispatch chunks ──────────────────────────────────────────────────────────
  // Chunks are called sequentially to keep peak memory bounded.
  const chunkResults: Array<{
    chunk_index:  number;
    svg_zip_url:  string;
    png_zip_url:  string | null;
    csv_url:      string;
  }> = [];

  try {
    for (let i = 0; i < numChunks; i++) {
      const chunkOffset = i * CHUNK_SIZE;
      const chunkSize   = Math.min(CHUNK_SIZE, totalCodes - chunkOffset);

      const resp = await fetch(imagesUrl, {
        method: 'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': bearerToken,
        },
        body: JSON.stringify({
          batch_id,
          chunk_offset: chunkOffset,
          chunk_size:   chunkSize,
          chunk_index:  i,
        }),
      });

      if (!resp.ok) {
        const errBody = await resp.text();
        throw new Error(`chunk ${i} failed (HTTP ${resp.status}): ${errBody}`);
      }

      const chunkData = await resp.json();
      if (!chunkData.ok) {
        throw new Error(`chunk ${i} error: ${chunkData.error ?? 'unknown'}`);
      }

      chunkResults.push({
        chunk_index:  i,
        svg_zip_url:  chunkData.svg_zip_url,
        png_zip_url:  chunkData.png_zip_url ?? null,
        csv_url:      chunkData.csv_url,
      });
    }
  } catch (genErr) {
    await supabase
      .from('qr_batches')
      .update({ generation_status: 'failed', error_message: String(genErr).slice(0, 500) })
      .eq('id', batch_id);
    return new Response(JSON.stringify({ error: String(genErr) }), { status: 500 });
  }

  // ── Mark batch complete ─────────────────────────────────────────────────────
  // For a single-chunk batch, populate the primary URL columns for backward compat.
  // For multi-chunk, store chunk array in metadata; primary URL columns stay null.
  const singleChunk = numChunks === 1;

  const updatePayload: Record<string, unknown> = {
    generation_status:       'complete',
    generation_completed_at: new Date().toISOString(),
  };

  if (singleChunk) {
    updatePayload.svg_zip_url = chunkResults[0].svg_zip_url;
    updatePayload.png_zip_url = chunkResults[0].png_zip_url ?? null;
    updatePayload.csv_url     = chunkResults[0].csv_url;
  } else {
    updatePayload.metadata = {
      chunks:      numChunks,
      chunk_urls:  chunkResults,
    };
  }

  await supabase.from('qr_batches').update(updatePayload).eq('id', batch_id);

  return new Response(
    JSON.stringify({ ok: true, batch_id, total_codes: totalCodes, chunks: numChunks }),
    { headers: { 'Content-Type': 'application/json' } }
  );
});
