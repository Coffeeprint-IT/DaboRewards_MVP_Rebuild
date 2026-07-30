/**
 * Shared loyalty-tier visual system (UAT-4/5).
 *
 * ONE source of truth for tier colours + the premium metallic finish, used by
 * the Rewards tier tile, the Loyalty Tier page, and the Account tier card so
 * every screen looks like the same loyalty programme.
 *
 * Design notes (UAT-1/3):
 *  - Colour IDENTITY is preserved: rookie=graphite/gray, scout=sapphire blue,
 *    captain=gold, elite=royal purple.
 *  - The metallic look is built from a bright dark→light→dark gradient within
 *    each colour family + a reflective diagonal sheen + faint brushed lines +
 *    a top light-edge. NO full-card dark overlay (that made it look muddy).
 *  - White text stays readable via a subtle text-shadow instead of a dark scrim.
 *  - CSS-only (no images) for mobile performance.
 */

/** Solid Tailwind gradient classes per slug — small elements / fallbacks. */
export const TIER_SOLID: Record<string, string> = {
  rookie:  'from-gray-400 to-gray-500',
  scout:   'from-[#7B1E3B] to-[#3E0A16]',
  captain: 'from-[#FEBF46] to-[#F59E0B]',
  elite:   'from-[#2A2A33] to-[#0C0C11]',
};
export const TIER_SOLID_FALLBACK = 'from-gray-400 to-gray-500';

/** Metallic base gradient + edge ring per tier (colour identity preserved). */
const TIER_METAL: Record<string, { base: string; ring: string }> = {
  rookie:  { base: 'linear-gradient(135deg,#474C52 0%,#7E868F 28%,#B4BBC3 50%,#7E868F 72%,#474C52 100%)', ring: 'rgba(180,187,195,0.6)' },
  scout:   { base: 'linear-gradient(135deg,#3E0A16 0%,#6E1228 28%,#A8475C 50%,#6E1228 72%,#3E0A16 100%)', ring: 'rgba(168,71,92,0.6)' },
  captain: { base: 'linear-gradient(135deg,#8A6A18 0%,#CFA235 28%,#F4DB8E 50%,#CFA235 72%,#8A6A18 100%)', ring: 'rgba(244,219,142,0.6)' },
  elite:   { base: 'linear-gradient(135deg,#0C0C11 0%,#2A2A33 30%,#50505D 50%,#2A2A33 70%,#0C0C11 100%)', ring: 'rgba(120,120,138,0.55)' },
};
const DEFAULT_METAL = { base: 'linear-gradient(135deg,#43258A 0%,#8215E8 50%,#5B0EA6 100%)', ring: 'rgba(130, 21, 232,0.6)' };

/** Inline style for a metallic tier surface (apply to a relative, overflow-hidden box). */
export function metalSurface(slug?: string | null): React.CSSProperties {
  const m = TIER_METAL[slug ?? ''] ?? DEFAULT_METAL;
  return {
    backgroundImage: m.base,
    border: `1px solid ${m.ring}`,
    // Light top inner-edge + thin bottom edge for depth + soft outer shadow.
    // No dark tint across the surface.
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -1px 0 rgba(0,0,0,0.10), 0 8px 22px rgba(0,0,0,0.16)',
  };
}

/** Subtle text shadow that keeps white text legible on the bright metal (no scrim). */
export const TIER_TEXT_SHADOW: React.CSSProperties = { textShadow: '0 1px 2px rgba(0,0,0,0.35)' };

/** Progress-bar fill (Tailwind gradient classes) that stays high-contrast on
 *  each tier's metallic surface. Captain's GOLD card needs a hotter, brighter
 *  fill (a deep gold blends in) — a vivid amber→orange glows against it; the
 *  other tiers read well with the standard gold. Pair with tierProgressGlow(). */
export function tierProgressClass(slug?: string | null): string {
  return slug === 'captain'
    ? 'from-[#B16CF8] to-[#8215E8]'   // glowing brand purple — pops on gold
    : 'from-[#FFE08A] to-[#F59E0B]';  // gold — reads on graphite / blue / purple
}

/** Soft glow (boxShadow) for the progress fill so it looks lit, like the
 *  reference. Purple glow on the gold Captain card; gold glow elsewhere. */
export function tierProgressGlow(slug?: string | null): string {
  return slug === 'captain'
    ? '0 0 10px rgba(149,57,242,0.95), 0 0 3px rgba(255,255,255,0.6) inset'
    : '0 0 8px rgba(245,158,11,0.65), 0 0 3px rgba(255,255,255,0.5) inset';
}

/**
 * Reflective overlay layers for a metallic surface. Render INSIDE the metal box,
 * before the (relative) content. Pure highlights — nothing that dims the card.
 */
export function MetalLayers() {
  return (
    <>
      {/* faint brushed-metal lines */}
      <div className="absolute inset-0 pointer-events-none opacity-[0.10]"
           style={{ backgroundImage: 'repeating-linear-gradient(90deg, rgba(255,255,255,0.65) 0 1px, transparent 1px 3px)' }} />
      {/* diagonal reflective sheen */}
      <div className="absolute inset-0 pointer-events-none"
           style={{ backgroundImage: 'linear-gradient(115deg, transparent 34%, rgba(255,255,255,0.55) 50%, transparent 66%)' }} />
      {/* top light edge for a glossy membership-card feel */}
      <div className="absolute inset-0 pointer-events-none"
           style={{ backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.22), rgba(255,255,255,0) 42%)' }} />
    </>
  );
}
