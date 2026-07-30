import { ChevronRight } from 'lucide-react';

/**
 * SponsoredAdCard — the single source of truth for how a sponsored ad looks.
 *
 * Used by BOTH the consumer Home carousel and the admin Sponsored Ads page
 * (grid cards + live preview), so "Admin Preview = Consumer Display".
 *
 * Layout (image-first, compact + consistent height):
 *   ┌────────────────────────┐
 *   │        IMAGE           │  ← 16:9, object-contain so nothing the advertiser
 *   │      • ● •            │     embedded is cropped. Carousel dots (optional)
 *   ├────────────────────────┤     overlay the bottom-centre of the image.
 *   │  TITLE …        [ CTA ]│  ← title (1 line, truncates) and CTA share a row,
 *   │  short blurb (1 line)  │     CTA aligned right; one-line blurb below. Keeps
 *   └────────────────────────┘     the card short, like an IG/FB sponsored card.
 *
 * Keys are snake_case so both the services `SponsoredAd` and the admin
 * `SponsoredAdUpsertParams` objects can be passed straight through.
 */
export interface SponsoredAdCardData {
  title:          string;
  subtitle?:      string | null;
  cta_text?:      string | null;
  cta_url?:       string | null;
  banner_url?:    string | null;
  bg_color_from?: string | null;
  bg_color_to?:   string | null;
}

export interface SponsoredAdCardProps {
  ad: SponsoredAdCardData;
  /** When true and a cta_url is set, the CTA renders as a real link. */
  interactive?: boolean;
  /** Outer rounding/shape classes. Defaults to the consumer's rounded-3xl;
   *  pass e.g. "rounded-none" when embedding flush in another card. */
  className?: string;
  /** Carousel position indicators overlaid on the image. Omit (or count ≤ 1)
   *  to hide them — the admin single-ad preview passes nothing. */
  dotCount?:   number;
  activeDot?:  number;
  onDotClick?: (index: number) => void;
  /** 'card' (default) = image + copy region. 'banner' = bigger image only with a
   *  "Find Out More" CTA — the title/blurb live in the detail sheet instead. */
  variant?:   'card' | 'banner';
  /** Banner variant: called when the "Find Out More" CTA is tapped. */
  onMore?:    () => void;
  /** Banner variant: label for the CTA (localised by the caller). */
  moreLabel?: string;
}

export function SponsoredAdCard({
  ad, interactive = false, className = 'rounded-3xl',
  dotCount = 0, activeDot = 0, onDotClick,
  variant = 'card', onMore, moreLabel = 'Find Out More',
}: SponsoredAdCardProps) {
  const hasBanner = !!ad.banner_url;
  const from = ad.bg_color_from || '#FEBF46';
  const to   = ad.bg_color_to   || '#F59E0B';
  const gradient = `linear-gradient(135deg, ${from}, ${to})`;

  const dots = dotCount > 1 ? (
    <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 rounded-full bg-black/35 backdrop-blur-sm px-2 py-1">
      {Array.from({ length: dotCount }).map((_, i) => (
        <button
          key={i}
          type="button"
          aria-label={`Go to ad ${i + 1}`}
          onClick={(e) => { e.stopPropagation(); onDotClick?.(i); }}
          className={`rounded-full transition-all ${i === activeDot ? 'bg-white w-4 h-1.5' : 'bg-white/60 w-1.5 h-1.5'}`}
        />
      ))}
    </div>
  ) : null;

  // ── Banner variant — bigger image, no copy region; CTA opens the detail sheet.
  if (variant === 'banner') {
    return (
      <div className={`relative overflow-hidden bg-white ${className}`} style={{ boxShadow: '0 6px 20px rgba(0,0,0,0.12)' }}>
        <div className="relative w-full aspect-[16/10]" style={{ background: gradient }}>
          {hasBanner ? (
            <img src={ad.banner_url!} alt={ad.title} loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center px-6 text-center">
              <span className="text-white text-2xl font-extrabold drop-shadow">{ad.title || 'Sponsored'}</span>
            </div>
          )}
          {/* bottom scrim so the CTA stays readable over any artwork */}
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/45 to-transparent pointer-events-none" />
          {onMore && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onMore(); }}
              className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-1 bg-white text-gray-900 text-[13px] font-bold px-4 py-2 rounded-full shadow-md active:scale-95 transition"
            >
              {moreLabel} <ChevronRight className="w-4 h-4" />
            </button>
          )}
          {dots}
        </div>
      </div>
    );
  }

  const cta = ad.cta_text ? (
    interactive && ad.cta_url ? (
      <a
        href={ad.cta_url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="flex-shrink-0 bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white px-4 py-1.5 rounded-full font-semibold text-[13px] shadow whitespace-nowrap"
      >
        {ad.cta_text}
      </a>
    ) : (
      <span className="flex-shrink-0 bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white px-4 py-1.5 rounded-full font-semibold text-[13px] shadow whitespace-nowrap">
        {ad.cta_text}
      </span>
    )
  ) : null;

  return (
    <div
      className={`relative overflow-hidden bg-white ${className}`}
      style={{ boxShadow: '0 4px 16px rgba(0,0,0,0.1)' }}
    >
      {/* Image region — standard horizontal banner (~3:1), image fills the frame
          edge-to-edge (object-cover) so any uploaded picture sits nicely with no
          letterbox bars. */}
      <div className="relative w-full aspect-[3/1]" style={{ background: gradient }}>
        {hasBanner ? (
          <img
            src={ad.banner_url!}
            alt={ad.title}
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center px-6 text-center">
            <span className="text-white text-2xl font-extrabold drop-shadow">{ad.title || 'Sponsored'}</span>
          </div>
        )}

        {/* Carousel dots — centred near the bottom of the image. */}
        {dots}
      </div>

      {/* Copy region — compact: title + CTA on one row, one-line blurb below */}
      <div className="p-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="flex-1 min-w-0 text-gray-900 text-[15px] font-bold leading-snug line-clamp-1">{ad.title || 'Untitled ad'}</h3>
          {cta}
        </div>
        {ad.subtitle && (
          <p className="text-gray-500 text-[13px] mt-1 leading-snug line-clamp-1">{ad.subtitle}</p>
        )}
      </div>
    </div>
  );
}
