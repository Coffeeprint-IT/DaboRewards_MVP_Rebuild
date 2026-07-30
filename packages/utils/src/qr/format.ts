// ─── QR Code Format Utilities ────────────────────────────────────────────────
// Pure functions — no external dependencies.
// Shared between browser apps, the Edge Function, and server scripts.
//
// Format: DABO-XXXX-XXXX  (8 decimal digits split into two 4-digit groups)
// Examples:
//   Sequence 1        → DABO-0000-0001
//   Sequence 9999     → DABO-0000-9999
//   Sequence 10000    → DABO-0001-0000
//   Sequence 99999999 → DABO-9999-9999
//
// Backward-compatible: old 6-digit codes (DABO-000001) are still accepted
// by normalizeQRCode and isValidQRFormat for existing stickers in the field.

export const QR_PREFIX = 'DABO-' as const;

// New format: XXXX-XXXX (8 digits, split with a dash after 4)
export const QR_CODE_REGEX        = /^DABO-[0-9]{4}-[0-9]{4}$/;
// Legacy format: 6 contiguous digits (for existing codes in the field)
export const QR_CODE_REGEX_LEGACY = /^DABO-[0-9]{6}$/;

/**
 * Formats a sequence integer into the canonical DABO-XXXX-XXXX serial.
 * formatQRCode(1)        → 'DABO-0000-0001'
 * formatQRCode(9999)     → 'DABO-0000-9999'
 * formatQRCode(10000)    → 'DABO-0001-0000'
 * formatQRCode(99999999) → 'DABO-9999-9999'
 */
export function formatQRCode(sequence: number): string {
  const n    = Math.floor(sequence);
  const high = Math.floor(n / 10000).toString().padStart(4, '0');
  const low  = (n % 10000).toString().padStart(4, '0');
  return `${QR_PREFIX}${high}-${low}`;
}

/**
 * Returns true if the code matches the current DABO-XXXX-XXXX format
 * OR the legacy DABO-XXXXXX format (for backward compatibility).
 */
export function isValidQRFormat(code: string): boolean {
  return QR_CODE_REGEX.test(code) || QR_CODE_REGEX_LEGACY.test(code);
}

/**
 * Extracts the integer sequence number from a QR code string.
 * Works for both new (DABO-XXXX-XXXX) and legacy (DABO-XXXXXX) formats.
 * Returns null if the format is invalid.
 *
 * extractSequence('DABO-0001-0000') → 10000
 * extractSequence('DABO-000001')    → 1  (legacy)
 */
export function extractSequence(code: string): number | null {
  const newMatch = code.match(/^DABO-([0-9]{4})-([0-9]{4})$/);
  if (newMatch) {
    return parseInt(newMatch[1], 10) * 10000 + parseInt(newMatch[2], 10);
  }
  const legacyMatch = code.match(/^DABO-([0-9]{6})$/);
  if (legacyMatch) {
    return parseInt(legacyMatch[1], 10);
  }
  return null;
}

/**
 * Generates an array of `count` sequential QR code strings starting at `start`.
 * generateSequence(1, 3) → ['DABO-0000-0001', 'DABO-0000-0002', 'DABO-0000-0003']
 */
export function generateSequence(start: number, count: number): string[] {
  return Array.from({ length: count }, (_, i) => formatQRCode(start + i));
}

/**
 * Normalises any user input or scanned QR value into a canonical serial.
 * Handles the following input forms:
 *
 *   1. New serial          'DABO-0001-0000'          → 'DABO-0001-0000'
 *   2. Legacy serial       'DABO-000001'              → 'DABO-000001'
 *   3. 8-digit numeric     '00010000'                 → 'DABO-0001-0000'
 *   4. 6-digit numeric     '900001'                   → 'DABO-000001' (legacy)
 *   5. Deep-link path      '/q/DABO-0001-0000'        → 'DABO-0001-0000'
 *   6. Full deep-link URL  'https://…/q/DABO-0001-0000' → 'DABO-0001-0000'
 *   7. Split input         '0001-0000'                → 'DABO-0001-0000'
 *
 * Returns null if the input cannot be resolved to a valid serial.
 */
export function normalizeQRCode(input: string): string | null {
  const s = input.trim().toUpperCase();
  if (!s) return null;

  // 1. Already a valid new-format serial
  if (QR_CODE_REGEX.test(s)) return s;

  // 2. Legacy serial
  if (QR_CODE_REGEX_LEGACY.test(s)) return s;

  // 3. URL form — extract /q/<serial> path segment
  const urlMatch = s.match(/\/Q\/([A-Z0-9-]+)/);
  if (urlMatch) {
    const candidate = urlMatch[1];
    if (QR_CODE_REGEX.test(candidate) || QR_CODE_REGEX_LEGACY.test(candidate)) {
      return candidate;
    }
  }

  // 4. Bare numeric (digits only)
  if (/^[0-9]+$/.test(s)) {
    const n = parseInt(s, 10);
    if (s.length <= 6) {
      // Legacy range — keep as 6-digit
      const legacy = QR_PREFIX + s.padStart(6, '0');
      if (QR_CODE_REGEX_LEGACY.test(legacy)) return legacy;
    } else if (s.length <= 8 && n > 0) {
      const formatted = formatQRCode(n);
      if (QR_CODE_REGEX.test(formatted)) return formatted;
    }
  }

  // 5. XXXX-XXXX without the DABO- prefix (user typed split form)
  if (/^[0-9]{4}-[0-9]{4}$/.test(s)) {
    const candidate = QR_PREFIX + s;
    if (QR_CODE_REGEX.test(candidate)) return candidate;
  }

  return null;
}
