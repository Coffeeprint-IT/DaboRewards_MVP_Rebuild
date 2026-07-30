/**
 * Localized, title-cased reward category labels.
 *
 * Reward categories are free-text values stored on reward_catalog.category
 * (e.g. "voucher", "cash", "Gift Card"). They were rendered raw, so they showed
 * in English/lowercase regardless of language. This maps the known categories to
 * the category.* dictionary keys (case-insensitive) and title-cases any unknown
 * value as a graceful fallback — no data migration required.
 */
type TFn = (key: string, vars?: Record<string, string | number>) => string;

function titleCase(s: string): string {
  return s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

export function categoryLabel(t: TFn, raw: string | null | undefined): string {
  const key = (raw ?? 'Other').trim();
  if (!key) return t('category.other');
  const localized = t(`category.${key.toLowerCase()}`);
  // t() returns the key itself when missing → fall back to a title-cased raw value.
  return localized === `category.${key.toLowerCase()}` ? titleCase(key) : localized;
}
