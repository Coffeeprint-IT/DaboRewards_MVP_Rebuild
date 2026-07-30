import type { SMSProvider } from './interface';
import { SupabasePhoneProvider } from './supabase';

/**
 * Returns the configured SMS provider.
 * Controlled by VITE_SMS_PROVIDER in the app's .env file.
 *
 * | Value         | Provider                      | Status   |
 * |---------------|-------------------------------|----------|
 * | 'supabase'    | Supabase Phone Auth (default) | Active   |
 * | 'twilio'      | Twilio direct                 | Future   |
 * | 'messagebird' | MessageBird                   | Future   |
 * | 'firebase'    | Firebase Auth                 | Future   |
 * | 'local'       | Local SMS gateway             | Future   |
 */
export function getSMSProvider(): SMSProvider {
  const provider = (import.meta.env.VITE_SMS_PROVIDER as string | undefined) ?? 'supabase';

  switch (provider) {
    case 'supabase':
      return SupabasePhoneProvider;

    // Future implementations wired here when added:
    // case 'twilio':
    //   return TwilioProvider;
    // case 'messagebird':
    //   return MessageBirdProvider;
    // case 'firebase':
    //   return FirebaseProvider;
    // case 'local':
    //   return LocalSMSProvider;

    default:
      console.warn(`[DaboRewards] Unknown SMS_PROVIDER "${provider}", falling back to supabase.`);
      return SupabasePhoneProvider;
  }
}

export type { SMSProvider } from './interface';
