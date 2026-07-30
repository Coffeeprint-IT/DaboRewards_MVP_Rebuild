/**
 * generate-qr-images — Supabase Edge Function
 *
 * Two modes depending on request body:
 *
 *   { batch_id }            — Initial trigger from generate_qr_batch() pg_net call.
 *                             Calls generate_qr_export() RPC (builds CSV in Postgres,
 *                             stores in qr_batches.csv_data, then calls us back).
 *
 *   { batch_id, action: "upload" } — Upload trigger from generate_qr_export() RPC.
 *                             Reads csv_data from DB, uploads to Storage,
 *                             clears csv_data, marks batch complete.
 *
 * All heavy work (SQL + string_agg) happens inside Postgres. This function
 * only handles the storage upload step which is fast (< 60s for any batch size).
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const STORAGE_BUCKET = 'qr-exports'

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin':  '*',
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'authorization, content-type',
      },
    })
  }

  let batchId: string
  let action:  string | undefined
  try {
    const body = await req.json()
    batchId    = body?.batch_id
    action     = body?.action
    if (!batchId) throw new Error('missing batch_id')
  } catch (e) {
    return json({ error: String(e) }, 400)
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } }
  )

  // ── Mode 1: upload — read csv_data from DB + push to Storage ───────────
  if (action === 'upload') {
    // @ts-ignore
    EdgeRuntime.waitUntil(handleUpload(supabase, batchId))
    return json({ ok: true, message: 'Upload started', batch_id: batchId })
  }

  // ── Mode 2: initial trigger — call generate_qr_export RPC ──────────────
  const { data: batch } = await supabase
    .from('qr_batches')
    .select('generation_status')
    .eq('id', batchId)
    .single()

  if (batch?.generation_status === 'complete') {
    return json({ ok: true, skipped: 'already complete' })
  }

  // @ts-ignore
  EdgeRuntime.waitUntil(
    supabase.rpc('generate_qr_export', { p_batch_id: batchId })
      .then(({ error }) => {
        if (error) console.error('[generate-qr-images] RPC error:', error.message)
      })
  )

  return json({ ok: true, message: 'Export started', batch_id: batchId })
})

// ── Upload handler ─────────────────────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function handleUpload(supabase: any, batchId: string) {
  try {
    // Read csv_data + batch range info (single row — not subject to max_rows)
    const { data: batch, error: fetchErr } = await supabase
      .from('qr_batches')
      .select('csv_data, start_sequence, end_sequence')
      .eq('id', batchId)
      .single()

    if (fetchErr || !batch?.csv_data) {
      await markFailed(supabase, batchId, `Failed to read csv_data: ${fetchErr?.message ?? 'null'}`)
      return
    }

    // Build file path from batch range
    const fmt = (n: number) =>
      `${Math.floor(n / 10000).toString().padStart(4, '0')}-${(n % 10000).toString().padStart(4, '0')}`
    const range    = `${fmt(batch.start_sequence)}_to_${fmt(batch.end_sequence)}`
    const filePath = `batches/${batchId}/Batch_${range}.csv`

    // Ensure bucket exists
    await supabase.storage.createBucket(STORAGE_BUCKET, {
      public: true,
      fileSizeLimit: 1024 * 1024 * 1024,
    }).catch(() => {})

    // Upload CSV to Storage
    const fileBytes = new TextEncoder().encode(batch.csv_data)
    const { error: uploadErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, fileBytes, { contentType: 'text/csv', upsert: true })

    if (uploadErr) {
      await markFailed(supabase, batchId, `Upload failed: ${uploadErr.message}`)
      return
    }

    const fileUrl = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(filePath).data.publicUrl

    // Mark complete + clear csv_data (free up DB space)
    await supabase
      .from('qr_batches')
      .update({
        generation_status:       'complete',
        csv_url:                 fileUrl,
        csv_data:                null,
        generation_completed_at: new Date().toISOString(),
        error_message:           null,
      })
      .eq('id', batchId)

    console.log(`[generate-qr-images] Done: ${filePath}`)
  } catch (err) {
    await markFailed(supabase, batchId, `Unexpected error: ${String(err)}`)
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function markFailed(supabase: any, batchId: string, message: string) {
  console.error('[generate-qr-images] FAILED:', message)
  await supabase
    .from('qr_batches')
    .update({ generation_status: 'failed', error_message: message, csv_data: null })
    .eq('id', batchId)
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
  })
}
