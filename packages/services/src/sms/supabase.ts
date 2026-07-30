import { supabase } from '../supabase';
import type { SMSProvider, OTPSendResult, OTPVerifyResult } from './interface';

/**
 * Default SMS provider: delegates to Supabase Phone Auth.
 * Supabase handles OTP delivery via the configured SMS gateway
 * in the Supabase project settings (Twilio, MessageBird, etc.).
 * No additional env vars needed beyond VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
 */
export const SupabasePhoneProvider: SMSProvider = {
  async sendOTP(phone: string): Promise<OTPSendResult> {
    const { error } = await supabase.auth.signInWithOtp({
      phone,
      options: {
        // Supabase will resend if called again within the rate-limit window
        shouldCreateUser: true,
      },
    });
    return { error };
  },

  async verifyOTP(phone: string, token: string): Promise<OTPVerifyResult> {
    const { data, error } = await supabase.auth.verifyOtp({
      phone,
      token,
      type: 'sms',
    });
    return {
      user:    data.user    ?? null,
      session: data.session ?? null,
      error,
    };
  },
};
