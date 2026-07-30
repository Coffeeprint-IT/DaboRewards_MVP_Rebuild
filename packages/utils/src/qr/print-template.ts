// ─── Print Template — 20mm × 40mm Sticker SVG Assembly ───────────────────────
//
// Physical sticker specification:
//   Total:  20mm W × 40mm H
//   Top:    20mm × 20mm  — QR hero + CTA (black background)
//   Bottom: 20mm × 20mm  — Mascot + PIN scratch zone + serial
//   Perforation: at y=20mm (between top and bottom sections)
//
// Safe zone: all important elements ≥ 2mm from any cutline or perforation.
//
// The SVG is in millimetre units (viewBox="0 0 20 40").
// For print output the Edge Function renders to PNG at 300 DPI
// (236 × 472 pixels).
//
// Pure functions — no external dependencies.

// ─── Physical dimensions (mm) ────────────────────────────────────────────────

export const STICKER_W_MM     = 20;
export const STICKER_H_MM     = 40;
export const SAFE_ZONE_MM     = 2;    // min clearance from any cutline/perforation

// Top section
export const TOP_H_MM         = 20;
export const QR_SIZE_MM       = 13;   // fits inside safe zone (3.5mm margin each side)
export const QR_X_MM          = 3.5;  // (20 - 13) / 2
export const QR_Y_MM          = 5.0;  // safe zone from top (≥2mm) + space for CTA text
export const CTA_TEXT_Y_MM    = 3.5;  // "SCAN & WIN!" baseline

// Bottom section
export const PERF_Y_MM        = 20;   // perforation line
export const MASCOT_X_MM      = 1.5;
export const MASCOT_Y_MM      = 21;
export const MASCOT_W_MM      = 9;
export const MASCOT_H_MM      = 7.5;

// Scratch foil zone (print shop aligns foil over this rectangle)
export const FOIL_X_MM        = 3;
export const FOIL_Y_MM        = 30;
export const FOIL_W_MM        = 14;   // 3mm margins each side
export const FOIL_H_MM        = 5;

// Serial text
export const SERIAL_Y_MM      = 37.5; // 2.5mm from bottom cutline (≥2mm ✓)

// Print resolution
export const PRINT_DPI        = 300;
export const PRINT_W_PX       = Math.round((STICKER_W_MM / 25.4) * PRINT_DPI); // 236
export const PRINT_H_PX       = Math.round((STICKER_H_MM / 25.4) * PRINT_DPI); // 472

// ─── Types ───────────────────────────────────────────────────────────────────

export interface StickerParams {
  /** QR code string, e.g. 'DABO-0000-0001'. Used as the QR payload. */
  code:         string;
  /** 6-digit PIN, e.g. '847231'. Printed in the scratch zone under the foil. */
  pin:          string;
  /**
   * The <svg> content extracted from the qrcode library output.
   * Includes the background rect and the module path.
   * Obtain via extractQRContent(qrSvgString).
   */
  qrViewBox:    string;   // e.g. '0 0 29 29'
  qrInnerSVG:   string;   // inner SVG content (rect + path elements)
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Escapes XML special characters for safe embedding in SVG text elements. */
export function xmlEscape(s: string): string {
  return s
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;')
    .replace(/'/g,  '&apos;');
}

/**
 * Extracts the viewBox and inner content from a qrcode-library SVG string.
 * The qrcode library returns a full <svg>…</svg> document; we need to nest
 * it inside our sticker SVG at the correct position.
 */
export function extractQRContent(qrSvgString: string): {
  viewBox:    string;
  innerSVG:   string;
} {
  const viewBoxMatch = qrSvgString.match(/viewBox="([^"]+)"/);
  const viewBox      = viewBoxMatch?.[1] ?? '0 0 29 29';

  // Strip outer <svg ...> and </svg> tags, keep everything in between
  const innerMatch = qrSvgString.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
  const innerSVG   = innerMatch?.[1]?.trim() ?? '';

  return { viewBox, innerSVG };
}

// ─── SVG Assembly ─────────────────────────────────────────────────────────────

/**
 * Assembles a complete 20mm × 40mm sticker SVG string.
 *
 * The SVG uses millimetre units and is structured as follows:
 *
 *   ┌──────────────────────┐  y=0
 *   │   SCAN & WIN!        │  ← CTA text (white on black)
 *   │  ┌────────────────┐  │
 *   │  │  QR CODE (ECL-H)│  │  ← 13×13mm, centred, no overlay
 *   │  └────────────────┘  │
 *   ├══════════════════════╡  y=20mm  ← perforation (dashed)
 *   │  [MASCOT]  Scratch   │
 *   │            Here ↓    │
 *   │  ┌──────────────────┐│  ← scratch-zone layer (foil guide)
 *   │  │  PIN: 847231     ││  ← printed PIN, covered by physical foil
 *   │  └──────────────────┘│
 *   │    DABO-0000-0001    │  ← serial (bottom)
 *   └──────────────────────┘  y=40mm
 *
 * Named layers for print shop:
 *   id="perforation-1.1"  — dashed perforation guide
 *   id="scratch-zone"     — foil placement rectangle
 */
export function assembleStickerSVG(params: StickerParams): string {
  const { code, pin, qrViewBox, qrInnerSVG } = params;

  const safeCode = xmlEscape(code);
  const safePin  = xmlEscape(pin);

  // Foil zone center Y for pin text
  const pinTextY = FOIL_Y_MM + FOIL_H_MM / 2 + 1.1; // vertically centred + half cap-height

  return `<svg xmlns="http://www.w3.org/2000/svg"
     viewBox="0 0 ${STICKER_W_MM} ${STICKER_H_MM}"
     width="${STICKER_W_MM}mm"
     height="${STICKER_H_MM}mm">

  <!-- ── TOP SECTION (20×20mm) ── -->
  <rect x="0" y="0" width="${STICKER_W_MM}" height="${TOP_H_MM}" fill="#000000"/>

  <!-- CTA text -->
  <text
    x="${STICKER_W_MM / 2}" y="${CTA_TEXT_Y_MM}"
    text-anchor="middle"
    fill="#ffffff"
    font-family="Arial,Helvetica,sans-serif"
    font-weight="bold"
    font-size="2.5">SCAN &amp; WIN!</text>

  <!-- QR code (ECL-H) — clean, no overlay, no logo -->
  <svg
    x="${QR_X_MM}" y="${QR_Y_MM}"
    width="${QR_SIZE_MM}" height="${QR_SIZE_MM}"
    viewBox="${qrViewBox}">
    ${qrInnerSVG}
  </svg>

  <!-- ── PERFORATION LINE ── -->
  <!-- id="perforation-1.1" — print shop reference -->
  <line
    id="perforation-1.1"
    x1="0" y1="${PERF_Y_MM}"
    x2="${STICKER_W_MM}" y2="${PERF_Y_MM}"
    stroke="#FF0000"
    stroke-width="0.25"
    stroke-dasharray="1,0.5"/>

  <!-- ── BOTTOM SECTION (20×20mm, y=20 to y=40) ── -->
  <rect x="0" y="${PERF_Y_MM}" width="${STICKER_W_MM}" height="${TOP_H_MM}" fill="#ffffff"/>

  <!-- Mascot artwork placeholder (vendor replaces with bear art) -->
  <rect
    x="${MASCOT_X_MM}" y="${MASCOT_Y_MM}"
    width="${MASCOT_W_MM}" height="${MASCOT_H_MM}"
    fill="#f5f5f5" stroke="#e0e0e0" stroke-width="0.15"/>
  <text
    x="${MASCOT_X_MM + MASCOT_W_MM / 2}" y="${MASCOT_Y_MM + MASCOT_H_MM / 2 + 0.5}"
    text-anchor="middle"
    fill="#aaaaaa"
    font-family="Arial,sans-serif"
    font-size="1.4">MASCOT</text>

  <!-- "Scratch Here" instruction -->
  <text
    x="14.5" y="24"
    text-anchor="middle"
    fill="#333333"
    font-family="Arial,sans-serif"
    font-size="1.6">Scratch</text>
  <text
    x="14.5" y="26"
    text-anchor="middle"
    fill="#333333"
    font-family="Arial,sans-serif"
    font-size="1.6">Here</text>
  <!-- Arrow pointing down-left toward foil zone -->
  <path
    d="M13.5,27 L11,28.5"
    stroke="#555555"
    stroke-width="0.3"
    marker-end="url(#arrow)"/>
  <defs>
    <marker id="arrow" markerWidth="2" markerHeight="2" refX="1" refY="1" orient="auto">
      <path d="M0,0 L2,1 L0,2 Z" fill="#555555"/>
    </marker>
  </defs>

  <!-- PIN label (above scratch zone) -->
  <text
    x="${FOIL_X_MM}" y="${FOIL_Y_MM - 0.8}"
    fill="#333333"
    font-family="Arial,sans-serif"
    font-size="1.8">PIN:</text>

  <!-- Scratch-zone — foil placement guide for print shop -->
  <!-- id="scratch-zone" — used by print shop for foil registration -->
  <g id="scratch-zone">
    <rect
      x="${FOIL_X_MM}" y="${FOIL_Y_MM}"
      width="${FOIL_W_MM}" height="${FOIL_H_MM}"
      fill="#d8d8d8"
      stroke="#cc00cc"
      stroke-width="0.2"
      stroke-dasharray="0.6,0.3"/>
    <!-- PIN text printed under the foil -->
    <text
      x="${FOIL_X_MM + FOIL_W_MM / 2}" y="${pinTextY}"
      text-anchor="middle"
      fill="#000000"
      font-family="Courier New,Courier,monospace"
      font-weight="bold"
      font-size="3">${safePin}</text>
  </g>

  <!-- Serial number -->
  <text
    x="${STICKER_W_MM / 2}" y="${SERIAL_Y_MM}"
    text-anchor="middle"
    fill="#222222"
    font-family="Courier New,Courier,monospace"
    font-size="2">${safeCode}</text>

</svg>`;
}
