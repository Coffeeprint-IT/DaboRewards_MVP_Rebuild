// ─── QR Code Generator Options ───────────────────────────────────────────────
//
// Defines generation parameters shared between the Edge Function and
// any future client-side QR preview component.
//
// Actual rendering (SVG path, PNG pixels) is done in the Edge Function using
// the qrcode npm library.  This file exports only types and constants.
//
// Error correction level: H (High, 30% damage tolerance).
// Rationale: stickers are physical, scratch foil is applied, and the sticker
// may wear over its lifetime.  ECL-H maximises scan reliability.

export const QR_ERROR_CORRECTION = 'H' as const;
export type QRErrorCorrection     = typeof QR_ERROR_CORRECTION;

/** Options passed to the qrcode library (npm:qrcode in the Edge Function). */
export interface QRGeneratorOptions {
  /** Always 'H' for DaboRewards — never downgrade for visual reasons. */
  errorCorrectionLevel: QRErrorCorrection;
  /**
   * Module margin (in modules, not mm).
   * Set to 0: we control all spacing inside our SVG template.
   */
  margin: 0;
  /** Output type used when calling QRCode.toString(). */
  type: 'svg';
}

export const DABO_QR_OPTIONS: QRGeneratorOptions = {
  errorCorrectionLevel: QR_ERROR_CORRECTION,
  margin: 0,
  type:   'svg',
};

/** Expected module counts per QR version at ECL-H for common data lengths. */
export const QR_MODULE_COUNTS: Record<string, number> = {
  'DABO-0000-0001': 29,  // Version 2, ECL-H → 25 modules + 2 quiet-zone per side = 29
  // All DABO-XXXX-XXXX codes are 14 chars, reliably produce version 2 at ECL-H
};

/** Byte capacity of a version-2 ECL-H QR code. 12 chars fits comfortably. */
export const QR_BYTE_CAPACITY_V2_H = 14;
