// PIN security utilities
export { isWeakPIN, generateSecurePIN } from './pin';

// QR format utilities
export {
  QR_PREFIX, QR_CODE_REGEX, QR_CODE_REGEX_LEGACY,
  formatQRCode, isValidQRFormat, extractSequence, generateSequence, normalizeQRCode,
} from './qr/format';

// QR generator options (rendering done in Edge Function)
export {
  QR_ERROR_CORRECTION, DABO_QR_OPTIONS,
} from './qr/generator';
export type { QRGeneratorOptions, QRErrorCorrection } from './qr/generator';

// Sticker SVG assembly
export {
  // Layout constants
  STICKER_W_MM, STICKER_H_MM, SAFE_ZONE_MM,
  TOP_H_MM, QR_SIZE_MM, QR_X_MM, QR_Y_MM,
  PERF_Y_MM, FOIL_X_MM, FOIL_Y_MM, FOIL_W_MM, FOIL_H_MM,
  SERIAL_Y_MM, PRINT_DPI, PRINT_W_PX, PRINT_H_PX,
  // Functions
  xmlEscape, extractQRContent, assembleStickerSVG,
} from './qr/print-template';
export type { StickerParams } from './qr/print-template';

// Other utilities — stubs for Phase 3+
// export * from './raffle';
// export * from './formatting';
// export * from './wallet';
