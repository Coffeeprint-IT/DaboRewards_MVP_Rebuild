/**
 * Referral persistence across the onboarding flow.
 *
 * The referral code arrives via "?ref=CODE" on the landing route. It must
 * survive the OTP step, route changes, page refresh and the browser back
 * button — so we stash it in sessionStorage the moment the user lands, and
 * read it back from there (never relying on the URL param alone). It is
 * cleared only after a successful account creation.
 */
const KEY = 'dabo_referral_code';

/** Persist a referral code (uppercased, trimmed). No-op for blank input. */
export function captureReferral(code: string | null | undefined): void {
  const clean = (code ?? '').trim().toUpperCase();
  if (!clean) return;
  try { sessionStorage.setItem(KEY, clean); } catch { /* private mode */ }
}

/** Read the persisted referral code, or null if none. */
export function getStoredReferral(): string | null {
  try { return sessionStorage.getItem(KEY); } catch { return null; }
}

/** Clear the persisted referral code (call after successful registration). */
export function clearReferral(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
}
