/**
 * Localized wallet-amount formatting.
 *
 * Activity feeds and reward summaries used to hardcode the currency word
 * ("+50 points", "+1 Token") inside helper strings, so the unit stayed English
 * after a language switch. These helpers resolve the unit from the shared
 * wallet.* dictionary keys so amounts localize everywhere (Recent Activity,
 * Notifications, Transaction History, Spin & Win, referral summaries).
 */
type TFn = (key: string, vars?: Record<string, string | number>) => string;

const KNOWN = new Set(['points', 'tokens', 'tickets', 'stamps']);

/** Localized unit word for a wallet type (falls back to the raw type). */
export function unitLabel(t: TFn, type: string): string {
  return KNOWN.has(type) ? t(`wallet.${type}`) : type;
}

/** "+50 Points" / "−1 Ticket" with a localized unit. */
export function fmtSigned(t: TFn, type: string, value: number, debit = false): string {
  return `${debit ? '−' : '+'}${value} ${unitLabel(t, type)}`;
}
