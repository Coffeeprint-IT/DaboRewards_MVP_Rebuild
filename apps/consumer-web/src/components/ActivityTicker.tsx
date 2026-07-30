import { useMemo } from 'react';
import { Coins, CheckCircle2, Ticket, Trophy, Star } from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext';

/**
 * Real-time activity ticker (UAT-6).
 *
 * A lightweight, continuously-scrolling marquee of recent community activity.
 * Designed for future backend integration: pass real `items` (see ActivityItem)
 * and they render as-is; with no items it falls back to a localized mock feed so
 * the component is useful immediately.
 *
 * - Infinite seamless loop (track renders two copies; CSS translates by -50%).
 * - Pauses on hover (desktop), auto-resumes.
 * - Respects prefers-reduced-motion (animation disabled in CSS).
 * - Phone numbers are always masked — never expose the full number.
 */
export interface ActivityItem {
  type:       'earn' | 'mission' | 'campaign' | 'win' | 'tier';
  user_mask:  string;
  message:    string;
  timestamp?: string;
}

const TYPE_VISUAL: Record<ActivityItem['type'], { icon: React.ElementType; color: string }> = {
  earn:     { icon: Coins,        color: '#FEBF46' },
  mission:  { icon: CheckCircle2, color: '#4ADE80' },
  campaign: { icon: Ticket,       color: '#52B4F7' },
  win:      { icon: Trophy,       color: '#8215E8' },
  tier:     { icon: Star,         color: '#FC6868' },
};

/** Mask a Malaysian number keeping its real shape, e.g. 60123456789 → 012****89. */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  // Normalise to a local 0-prefixed number (strip the 60 country code).
  const local = digits.startsWith('60') ? '0' + digits.slice(2) : digits;
  if (local.length <= 5) return local;
  return local.slice(0, 3) + '*'.repeat(local.length - 5) + local.slice(-2);
}

type TFn = (key: string, vars?: Record<string, string | number>) => string;

/** Localized mock feed (used when no real `items` are supplied). */
function mockFeed(t: TFn): ActivityItem[] {
  return [
    { type: 'earn',     user_mask: maskPhone('60123451234'), message: t('ticker.earnedTokens', { mask: maskPhone('60123451234'), n: 20 }) },
    { type: 'mission',  user_mask: maskPhone('60145675678'), message: t('ticker.completedMission', { mask: maskPhone('60145675678') }) },
    { type: 'campaign', user_mask: maskPhone('60127787788'), message: t('ticker.enteredCampaign', { mask: maskPhone('60127787788') }) },
    { type: 'win',      user_mask: maskPhone('60199129912'), message: t('ticker.wonVoucher', { mask: maskPhone('60199129912'), n: 20 }) },
    { type: 'tier',     user_mask: maskPhone('60188218821'), message: t('ticker.reachedTier', { mask: maskPhone('60188218821') }) },
    { type: 'earn',     user_mask: maskPhone('60163344556'), message: t('ticker.earnedTokens', { mask: maskPhone('60163344556'), n: 5 }) },
  ];
}

export function ActivityTicker({ activities, variant = 'plain' }: { activities?: ActivityItem[]; variant?: 'plain' | 'hot' }) {
  const { t } = useTranslation();
  // Injectable data source (backend-ready); falls back to a localized mock feed.
  const feed = useMemo(() => (activities && activities.length ? activities : mockFeed(t)), [activities, t]);
  if (!feed.length) return null;

  const hot = variant === 'hot';

  // Repeat the feed so the track is always WIDER than the screen even when there
  // are only a couple of real items — otherwise the -50% loop reveals blank space
  // on phones (the "sometimes no text" glitch). Then duplicate the whole block so
  // the translate(-50%) loop stays seamless.
  const base = feed.length >= 8 ? feed : Array.from({ length: Math.ceil(8 / feed.length) }).flatMap(() => feed);
  const track = [...base, ...base];

  return (
    // Full-bleed band. 'hot' uses a vibrant gradient + white text to grab attention.
    <div
      className={hot ? 'w-full py-2.5 shadow-sm' : 'w-full border-y border-gray-100 bg-white/60 py-2'}
      style={hot ? { background: 'linear-gradient(90deg, #8215E8 0%, #B23BEE 45%, #F59E0B 100%)' } : undefined}
    >
      {/* Heading (padded) */}
      <div className="flex items-center gap-2 px-6 mb-1.5">
        <span className="relative flex h-2 w-2">
          <span className={`absolute inline-flex h-full w-full rounded-full opacity-70 animate-ping ${hot ? 'bg-white' : 'bg-[#FC6868]'}`} />
          <span className={`relative inline-flex rounded-full h-2 w-2 ${hot ? 'bg-white' : 'bg-[#FC6868]'}`} />
        </span>
        <span className={`text-xs font-extrabold tracking-wide uppercase ${hot ? 'text-white' : 'text-gray-700'}`}>{t('ticker.title')}</span>
      </div>

      {/* Marquee — edge fades via overlay divs (iOS Safari flickers with
          mask-image over a transform-animated child). */}
      <div className="relative overflow-hidden">
        <div className="flex w-max animate-ticker">
          {track.map((it, i) => {
            const v = TYPE_VISUAL[it.type] ?? TYPE_VISUAL.earn;
            const Icon = v.icon;
            return (
              <span key={i} className="flex items-center gap-2 px-4 shrink-0" aria-hidden={i >= base.length}>
                <span className="w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0" style={{ backgroundColor: hot ? 'rgba(255,255,255,0.25)' : `${v.color}1F` }}>
                  <Icon className="w-3 h-3" style={{ color: hot ? '#ffffff' : v.color }} />
                </span>
                <span className={`text-sm whitespace-nowrap ${hot ? 'text-white font-semibold' : 'text-gray-700'}`}>{it.message}</span>
                <span className={hot ? 'text-white/50' : 'text-gray-300'}>•</span>
              </span>
            );
          })}
        </div>
        {/* Edge fades */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-8" style={{ background: `linear-gradient(to right, ${hot ? '#8215E8' : 'rgba(255,255,255,0.85)'}, transparent)` }} />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-8" style={{ background: `linear-gradient(to left, ${hot ? '#F59E0B' : 'rgba(255,255,255,0.85)'}, transparent)` }} />
      </div>
    </div>
  );
}
