/**
 * Absolute date+time formatting for activity feeds, notifications, and
 * transaction history. Replaces relative "1h ago" strings with a consistent
 * two-line stamp, e.g.:
 *
 *   07 Jun 2026
 *   10:15 PM
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "07 Jun 2026" */
export function formatDate(input: string | number | Date): string {
  const d = new Date(input);
  if (isNaN(d.getTime())) return '';
  const day = d.getDate().toString().padStart(2, '0');
  return `${day} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "10:15 PM" */
export function formatTime(input: string | number | Date): string {
  const d = new Date(input);
  if (isNaN(d.getTime())) return '';
  let h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

/** "07 Jun 2026 · 10:15 PM" (single line) */
export function formatDateTime(input: string | number | Date): string {
  const date = formatDate(input);
  const time = formatTime(input);
  return date && time ? `${date} · ${time}` : date || time;
}
