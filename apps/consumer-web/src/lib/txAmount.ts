/**
 * Single source of truth for transaction (wallet activity) amount colours.
 *
 * Credit (positive, e.g. "+50 points") → GREEN.
 * Debit  (negative, e.g. "-1 Ticket" / "−1 Ticket") → RED.
 *
 * The activity feeds historically built debit strings with mixed minus glyphs —
 * an ASCII hyphen "-" (U+002D) in some places and a Unicode minus "−" (U+2212)
 * in others — while the colour check only matched one of them, so some debits
 * rendered green. This helper detects BOTH, so every activity/transaction view
 * (Recent Activity widget, Notifications, Transaction History) shares one rule.
 */
export const TX_CREDIT_CLASS = 'text-[#16A34A]'; // green-600
export const TX_DEBIT_CLASS  = 'text-[#EF4444]'; // red-500

/** True when a displayed amount string represents a debit (leading − or -). */
export function isDebitAmount(amount: string): boolean {
  return /^\s*[-−]/.test(amount);
}

/** Tailwind colour class for an amount STRING (e.g. "+50 points", "-1 Ticket"). */
export function txAmountClass(amount: string): string {
  return isDebitAmount(amount) ? TX_DEBIT_CLASS : TX_CREDIT_CLASS;
}

/** Tailwind colour class from a structured debit flag (e.g. row.type === 'spend'). */
export function txClassByDebit(isDebit: boolean): string {
  return isDebit ? TX_DEBIT_CLASS : TX_CREDIT_CLASS;
}
