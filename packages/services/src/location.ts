// ─── Types ────────────────────────────────────────────────────────────────────

export type LocationSource = 'gps' | 'approx' | 'merchant_only' | 'none';

export interface LocationResult {
  source:       LocationSource;
  lat?:         number;
  lng?:         number;
  accuracy?:    number;    // metres (GPS only)
  city?:        string;
  state?:       string;
  country?:     string;
  captured_at:  string;   // ISO 8601
}

// ─── Location capture ─────────────────────────────────────────────────────────

// ─── Merchant-outlet refinement ───────────────────────────────────────────────

import { getMerchantWithOutlets } from './merchants';

/**
 * Improve a non-GPS location using the scanned merchant's outlet.
 *
 * IP geolocation resolves the mobile carrier's gateway (in Malaysia this is
 * almost always Kuala Lumpur), so it misreports where the user physically is.
 * When GPS is unavailable but we know the merchant, the outlet they're standing
 * in is a far better signal. If the merchant has exactly one outlet we adopt its
 * city/state/coords; with multiple outlets we keep the existing value (we can't
 * tell which branch). GPS results are always left untouched.
 */
export async function refineLocationWithMerchant(
  base: LocationResult,
  merchantId: string | null | undefined,
): Promise<LocationResult> {
  if (base.source === 'gps' || !merchantId) return base;
  try {
    const m = await getMerchantWithOutlets(merchantId);
    const outlets = m?.outlets ?? [];
    if (outlets.length === 1) {
      const o = outlets[0];
      return {
        ...base,
        source:  'merchant_only',
        city:    o.city  ?? base.city,
        state:   o.state ?? base.state,
        country: o.country ?? base.country,
        lat:     o.latitude  ?? base.lat,
        lng:     o.longitude ?? base.lng,
      };
    }
  } catch { /* non-fatal — keep the original location */ }
  return base;
}

/**
 * Attempt to capture the user's location at claim time.
 *
 * Priority:
 *   1. GPS via navigator.geolocation (requires browser consent)
 *   2. Approximate via IP geolocation (city / state / country, no consent needed)
 *   3. Returns source = 'none' — caller can upgrade to 'merchant_only' if
 *      the merchant is known from the QR preview context.
 *
 * This function is intentionally non-throwing. All failures are swallowed
 * so that the claim flow is never blocked by location unavailability.
 * Compliant with PDPA: location is purely optional and supplementary.
 */
export async function captureLocation(): Promise<LocationResult> {
  const captured_at = new Date().toISOString();

  // ── 1. GPS ────────────────────────────────────────────────────────────────
  if ('geolocation' in navigator) {
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout:            5000,   // 5 s — don't block the UX
          maximumAge:         60000,  // accept a cached fix up to 1 min old
        });
      });
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;

      // Reverse-geocode GPS coordinates → city/state/country
      // Uses OpenStreetMap Nominatim (free, no API key required).
      // Non-fatal: if it fails we still return the GPS coordinates.
      let city: string | undefined;
      let state: string | undefined;
      let country: string | undefined;
      try {
        const gc = new AbortController();
        const gcTimer = setTimeout(() => gc.abort(), 3000);
        const gcRes = await fetch(
          `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&zoom=10`,
          { signal: gc.signal, headers: { 'Accept-Language': 'en' } }
        );
        clearTimeout(gcTimer);
        if (gcRes.ok) {
          const gcData = await gcRes.json() as {
            address?: {
              city?: string; town?: string; village?: string;
              suburb?: string; county?: string;
              state?: string; country?: string;
            }
          };
          const addr = gcData.address ?? {};
          city    = addr.city ?? addr.town ?? addr.village ?? addr.suburb ?? addr.county;
          state   = addr.state;
          country = addr.country;
        }
      } catch { /* reverse-geocode failed — coordinates still recorded */ }

      return {
        source:   'gps',
        lat,
        lng,
        accuracy: pos.coords.accuracy,
        city,
        state,
        country,
        captured_at,
      };
    } catch {
      // GPS denied or timed out — fall through to IP approximation
    }
  }

  // ── 2. IP-based approximate (city / state / country) ─────────────────────
  try {
    // ipapi.co is free up to 1 000 req/day; returns JSON with city, region,
    // country_name fields. The request is intentionally short-timeout.
    const controller = new AbortController();
    const timer      = setTimeout(() => controller.abort(), 3000);

    const response = await fetch('https://ipapi.co/json/', {
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (response.ok) {
      const data = await response.json() as {
        city?: string;
        region?: string;
        country_name?: string;
        error?: boolean;
      };

      if (!data.error && (data.city || data.region)) {
        return {
          source:   'approx',
          city:     data.city    || undefined,
          state:    data.region  || undefined,
          country:  data.country_name || undefined,
          captured_at,
        };
      }
    }
  } catch {
    // IP geo failed — fall through to 'none'
  }

  // ── 3. No location available ──────────────────────────────────────────────
  return { source: 'none', captured_at };
}
