import type { User, Session } from '@supabase/supabase-js';

export interface OTPSendResult {
  error: Error | null;
}

export interface OTPVerifyResult {
  user:    User    | null;
  session: Session | null;
  error:   Error   | null;
}

/**
 * Abstraction over any SMS OTP provider.
 * Swap implementations by setting VITE_SMS_PROVIDER in the app's .env file.
 * Supported values: 'supabase' (default) | 'twilio' | 'messagebird' | 'firebase' | 'local'
 */
export interface SMSProvider {
  /**
   * Sends a one-time passcode to the given phone number.
   * The phone number must be in E.164 format (e.g. +60123456789).
   */
  sendOTP(phone: string): Promise<OTPSendResult>;

  /**
   * Verifies the OTP token entered by the user.
   * Returns the authenticated Supabase user and session on success.
   */
  verifyOTP(phone: string, token: string): Promise<OTPVerifyResult>;
}
