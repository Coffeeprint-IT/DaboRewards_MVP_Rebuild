/**
 * Canonical name capitaliser — mirrors the server-side public.title_case().
 * Capitalises the first letter of every word, lowercases the rest, and
 * collapses repeated whitespace.
 *   "adam bin"        -> "Adam Bin"
 *   "  NUR  farah "   -> "Nur Farah"
 *   "siti nur aisyah" -> "Siti Nur Aisyah"
 */
export function toTitleCase(input: string): string {
  return input
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(' ');
}

/** Build a full name from first + last, title-cased. */
export function buildFullName(first: string, last: string): string {
  return toTitleCase(`${first} ${last}`.trim());
}
