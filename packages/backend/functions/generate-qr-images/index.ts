/**
 * Supabase Edge Function: generate-qr-images
 * Runtime: Deno (Supabase Edge Runtime)
 *
 * Called by generate-qr-coordinator (or directly for single-chunk batches).
 *
 * Input:
 *   { batch_id: string, chunk_offset?: number, chunk_size?: number, chunk_index?: number }
 *
 * Responsibilities:
 *   1. Fetch codes + PINs for the batch (optionally paginated by chunk_offset/chunk_size).
 *   2. Generate ECL-H QR SVG for every code.
 *   3. Assemble the 20mm×40mm sticker SVG via assembleStickerSVG.
 *   4. Convert each sticker SVG to a 300 DPI PNG using @resvg/resvg-wasm.
 *   5. Bundle SVGs and PNGs into ZIP archives (fflate).
 *   6. Generate a CSV manifest.
 *   7. Upload all three files to Supabase Storage (bucket: qr-exports).
 *   8. Return URLs — does NOT mark batch complete (coordinator handles that).
 *
 * Environment variables:
 *   SUPABASE_URL              — project URL
 *   SUPABASE_SERVICE_ROLE_KEY — service role key
 *   QR_STORAGE_BUCKET         — defaults to 'qr-exports'
 *   WASM_ASSET_URL            — Supabase Storage URL for resvg-wasm binary
 *                               Falls back to unpkg if not set (dev only).
 *
 * Deploy:
 *   supabase functions deploy generate-qr-images --no-verify-jwt
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
// @ts-ignore
import QRCode from 'npm:qrcode@1';
// @ts-ignore
import { Resvg, initWasm } from 'npm:@resvg/resvg-wasm@2';
// @ts-ignore
import { zipSync, strToU8 } from 'npm:fflate@0';

import {
  assembleStickerSVG,
  extractQRContent,
  PRINT_W_PX,
} from '../../../utils/src/qr/print-template.ts';
import { DABO_QR_OPTIONS } from '../../../utils/src/qr/generator.ts';

// ─── Constants ───────────────────────────────────────────────────────────────

const CHUNK_SIZE    = 1_000;
const STORAGE_BUCKET = Deno.env.get('QR_STORAGE_BUCKET') ?? 'qr-exports';

const FALLBACK_WASM_URL =
  'https://unpkg.com/@resvg/resvg-wasm@2.4.1/index_bg.wasm';

// ─── WASM initialisation (once per warm instance) ────────────────────────────

let wasmReady = false;

async function ensureWasm(): Promise<void> {
  if (wasmReady) return;
  // Prefer internal Supabase Storage URL (set via WASM_ASSET_URL env var).
  // Falls back to unpkg for local dev when the env var is not configured.
  const wasmUrl = Deno.env.get('WASM_ASSET_URL') ?? FALLBACK_WASM_URL;
  const wasm = await fetch(wasmUrl).then((r) => r.arrayBuffer());
  await initWasm(wasm);
  wasmReady = true;
}

// ─── Core helpers ─────────────────────────────────────────────────────────────

async function buildStickerSVG(code: string, pin: string): Promise<string> {
  const qrSvgRaw: string = await QRCode.toString(code, {
    ...DABO_QR_OPTIONS,
    type: 'svg',
  });
  const { viewBox, innerSVG } = extractQRContent(qrSvgRaw);
  return assembleStickerSVG({ code, pin, qrViewBox: viewBox, qrInnerSVG: innerSVG });
}

function svgToPng(svgString: string): Uint8Array {
  const resvg = new Resvg(svgString, {
    fitTo: { mode: 'width', value: PRINT_W_PX },
    font: { loadSystemFonts: false },
  });
  return resvg.render().asPng();
}

// ─── Main handler ─────────────────────────────────────────────────────────────

Deno.serve(async (req: Request): Promise<Response> => {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  }

  let batch_id: string;
  let chunk_offset: number | undefined;
  let chunk_size:   number | undefined;
  let chunk_index:  number | undefined;

  try {
    const body = await req.json();
    batch_id = body.batch_id;
    if (!batch_id) throw new Error('batch_id required');
    chunk_offset = typeof body.chunk_offset === 'number' ? body.chunk_offset : undefined;
    chunk_size   = typeof body.chunk_size   === 'number' ? body.chunk_size   : undefined;
    chunk_index  = typeof body.chunk_index  === 'number' ? body.chunk_index  : undefined;
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 400 });
  }

  const isChunked = chunk_offset !== undefined;

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } }
  );

  try { await ensureWasm(); } catch (e) {
    console.error('[generate-qr-images] WASM init failed:', e);
  }

  // ── Fetch codes + PINs ──────────────────────────────────────────────────────
  let query = supabase
    .from('qr_master')
    .select('code, qr_security!inner(pin)')
    .eq('batch_id', batch_id)
    .order('code', { ascending: true });

  if (isChunked && chunk_offset !== undefined && chunk_size !== undefined) {
    query = query.range(chunk_offset, chunk_offset + chunk_size - 1);
  }

  const { data: rows, error: rowsErr } = await query;

  if (rowsErr || !rows?.length) {
    return new Response(
      JSON.stringify({ error: rowsErr?.message ?? 'no_codes_found' }),
      { status: 500 }
    );
  }

  // ── Generate SVG / PNG / CSV ────────────────────────────────────────────────
  const svgFiles: Record<string, Uint8Array> = {};
  const pngFiles: Record<string, Uint8Array> = {};
  const csvLines: string[] = ['qr_code,serial,pin,batch_id,status'];

  for (let offset = 0; offset < rows.length; offset += CHUNK_SIZE) {
    const slice = rows.slice(offset, offset + CHUNK_SIZE);
    for (const row of slice) {
      const code   = row.code as string;
      const secArr = row.qr_security as Array<{ pin: string }>;
      const pin    = Array.isArray(secArr) ? secArr[0]?.pin : (secArr as unknown as { pin: string })?.pin;
      if (!pin) { console.warn(`[generate-qr-images] no PIN for ${code}`); continue; }

      const svg = await buildStickerSVG(code, pin);
      svgFiles[`${code}.svg`] = strToU8(svg);

      if (wasmReady) {
        try { pngFiles[`${code}.png`] = svgToPng(svg); }
        catch (e) { console.warn(`[generate-qr-images] PNG fail ${code}:`, e); }
      }

      csvLines.push(`${code},${code},${pin},${batch_id},active`);
    }
  }

  // ── Build file-name suffix for chunks ────────────────────────────────────────
  // Single invocation (no chunk params) → no suffix → backward-compatible names.
  // Coordinator-driven chunk → suffix `_c{chunk_index}`.
  const suffix = isChunked && chunk_index !== undefined ? `_c${chunk_index}` : '';

  const svgZip     = zipSync(svgFiles, { level: 1 });
  const pngZip     = Object.keys(pngFiles).length > 0 ? zipSync(pngFiles, { level: 0 }) : null;
  const csvContent = csvLines.join('\n');
  const storageDir = `batches/${batch_id}`;

  const [svgUpload, pngUpload, csvUpload] = await Promise.all([
    supabase.storage.from(STORAGE_BUCKET).upload(
      `${storageDir}/svgs${suffix}.zip`, svgZip,
      { contentType: 'application/zip', upsert: true }
    ),
    pngZip
      ? supabase.storage.from(STORAGE_BUCKET).upload(
          `${storageDir}/pngs${suffix}.zip`, pngZip,
          { contentType: 'application/zip', upsert: true }
        )
      : Promise.resolve({ data: null, error: null }),
    supabase.storage.from(STORAGE_BUCKET).upload(
      `${storageDir}/manifest${suffix}.csv`, strToU8(csvContent),
      { contentType: 'text/csv', upsert: true }
    ),
  ]);

  if (svgUpload.error || csvUpload.error) {
    const msg = svgUpload.error?.message ?? csvUpload.error?.message ?? 'upload_failed';
    return new Response(JSON.stringify({ error: msg }), { status: 500 });
  }

  const makeUrl = (path: string) =>
    supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path).data.publicUrl;

  return new Response(
    JSON.stringify({
      ok:          true,
      batch_id,
      chunk_index,
      chunk_offset,
      codes_total: rows.length,
      svg_zip_url: makeUrl(`${storageDir}/svgs${suffix}.zip`),
      png_zip_url: pngZip ? makeUrl(`${storageDir}/pngs${suffix}.zip`) : null,
      csv_url:     makeUrl(`${storageDir}/manifest${suffix}.csv`),
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );
});
