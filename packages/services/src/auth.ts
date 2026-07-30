import type { Session, User, AuthChangeEvent } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { getSMSProvider } from './sms';
import type { OTPSendResult, OTPVerifyResult } from './sms/interface';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface AuthResult {
  user:  User    | null;
  error: Error   | null;
}

export interface SessionResult {
  session: Session | null;
  error:   Error   | null;
}

export interface RegisterParams {
  userId:         string;
  phone:          string;
  /** Preferred: registration now collects first + last separately.
   *  full_name is derived server-side from first + ' ' + last. */
  firstName?:     string;
  lastName?:      string;
  dateOfBirth?:   string;   // ISO 'YYYY-MM-DD'
  gender?:        'male' | 'female' | 'prefer_not_to_say';
  /** Legacy fallback — only used when first/last are not supplied. */
  fullName?:      string;
  email?:         string;
  referredByCode?: string;
}

// ─── Malaysia phone normaliser (E.164) ───────────────────────────────────────

/**
 * Converts any Malaysian phone input to E.164 format (+60…).
 * Handles all common formats:
 *   0123456789  → +60123456789
 *   123456789   → +60123456789
 *   60123456789 → +60123456789
 *   +60123456789 → +60123456789
 */
export function normalizeMYPhone(raw: string): string {
  let d = raw.replace(/\D/g, '');           // strip non-digits
  if (d.startsWith('60')) d = d.slice(2);   // 60xxx → xxx
  if (d.startsWith('0'))  d = d.slice(1);   // 0xxx  → xxx
  return `+60${d}`;
}

// ─── Consumer auth (Phone OTP) ────────────────────────────────────────────────

/**
 * Step 1 of consumer login: request an OTP for the given phone number.
 * Automatically normalises to Malaysian E.164 format before sending.
 * Accepts: 0123456789 | 123456789 | 60123456789 | +60123456789
 */
export async function sendOTP(phone: string): Promise<OTPSendResult> {
  return getSMSProvider().sendOTP(normalizeMYPhone(phone));
}

/**
 * Step 2 of consumer login: verify the 6-digit OTP entered by the user.
 * Phone is normalised to E.164 before verification (must match what was used for sendOTP).
 */
export async function verifyOTP(phone: string, token: string): Promise<OTPVerifyResult> {
  return getSMSProvider().verifyOTP(normalizeMYPhone(phone), token);
}

/**
 * Checks whether the currently authenticated user has a public.users row.
 * Returns true  → new user (register_new_user RPC must be called next).
 * Returns false → returning user (skip registration, proceed normally).
 */
export async function isNewUser(userId: string): Promise<boolean> {
  const { data } = await supabase
    .from('users')
    .select('id')
    .eq('id', userId)
    .maybeSingle();
  return data === null;
}

/**
 * Whether this account still needs to see the first-run onboarding.
 *
 * Account-tied (not device-tied): reads users.onboarded_at. Returns true only
 * when the row exists, the profile is complete (first/full name set — so it
 * never fires mid-registration), and onboarding has not been completed yet.
 * Existing users were backfilled as onboarded, so they never see it again.
 */
export async function needsOnboarding(userId: string): Promise<boolean> {
  const { data } = await supabase
    .from('users')
    .select('onboarded_at, first_name, full_name')
    .eq('id', userId)
    .maybeSingle();
  if (!data) return false;
  const profileComplete = !!(data.first_name || data.full_name);
  return profileComplete && data.onboarded_at == null;
}

/** Marks the current account as onboarded (idempotent, server-side via RPC). */
export async function completeOnboarding(): Promise<void> {
  await supabase.rpc('mark_onboarded');
}

/**
 * Creates the public.users row, wallet, and welcome ticket for a new consumer.
 * Idempotent: safe to call even if the row already exists.
 *
 * Wires the referral flow:
 *   - Passes referredByCode to the RPC.
 *   - The RPC resolves the referrer and calls increment_mission_progress('refer_user')
 *     for the referrer on the server side (migration 012).
 */
export async function registerUser(params: RegisterParams): Promise<{ error: Error | null }> {
  const { error } = await supabase.rpc('register_new_user', {
    p_user_id:          params.userId,
    p_phone:            params.phone,
    p_first_name:       params.firstName        ?? null,
    p_last_name:        params.lastName         ?? null,
    p_date_of_birth:    params.dateOfBirth      ?? null,
    p_gender:           params.gender           ?? null,
    p_full_name:        params.fullName         ?? null,
    p_email:            params.email            ?? null,
    p_referred_by_code: params.referredByCode   ?? null,
  });
  return { error };
}

// ─── Admin auth (Email + Password) ───────────────────────────────────────────

/**
 * Signs in with email + password, then verifies the user has role = 'admin'.
 * If the role check fails, the Supabase session is immediately revoked.
 *
 * The admin dashboard calls this on the login page submit.
 * On success, the Supabase session is persisted (same mechanism as consumers).
 */
export async function signInAdmin(
  email: string,
  password: string
): Promise<AuthResult> {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    return { user: null, error: error ?? new Error('sign_in_failed') };
  }

  // Verify admin role from public.users
  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('role')
    .eq('id', data.user.id)
    .maybeSingle();

  if (profileError) {
    await supabase.auth.signOut();
    return { user: null, error: profileError };
  }

  if (!profile || profile.role !== 'admin') {
    // Revoke the session — no admin access for non-admin accounts
    await supabase.auth.signOut();
    return { user: null, error: new Error('access_denied') };
  }

  return { user: data.user, error: null };
}

// ─── Shared ───────────────────────────────────────────────────────────────────

/**
 * Signs out the current user (consumer or admin).
 * Clears the Supabase session from storage.
 */
export async function signOut(): Promise<{ error: Error | null }> {
  const { error } = await supabase.auth.signOut();
  return { error };
}

/**
 * Returns the current session (null if not authenticated).
 * Use onAuthChange for reactive updates.
 */
export async function getSession(): Promise<SessionResult> {
  const { data, error } = await supabase.auth.getSession();
  return { session: data.session, error };
}

/**
 * Subscribes to auth state changes.
 * Returns the unsubscribe function — call it in useEffect cleanup.
 *
 * Events:
 *   SIGNED_IN       — user authenticated (OTP verify or email+password)
 *   SIGNED_OUT      — explicit sign-out or token expiry
 *   TOKEN_REFRESHED — Supabase refreshed the access token automatically
 *   USER_UPDATED    — user metadata changed
 */
export function onAuthChange(
  callback: (event: AuthChangeEvent, session: Session | null) => void
): () => void {
  const { data } = supabase.auth.onAuthStateChange(callback);
  return () => data.subscription.unsubscribe();
}
