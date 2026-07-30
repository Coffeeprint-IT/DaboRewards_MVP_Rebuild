import { useNavigate } from 'react-router';
import { Gift, Coins, Ticket, Star, ChevronRight } from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext';
import type { WinnablePrize } from '@dabo/services';

/**
 * "Up for grabs" teaser — a horizontal carousel of prizes currently winnable
 * across live merchant games. Builds FOMO on the Home page and routes the user
 * to where they actually play (Mission). Games themselves stay in Mission.
 */
export function JackpotTeaser({ prizes }: { prizes: WinnablePrize[] }) {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  if (!prizes.length) return null;

  const label = (p: WinnablePrize) =>
    locale === 'ms' ? (p.label_ms || p.label) : locale === 'zh' ? (p.label_zh || p.label) : p.label;

  const icon = (typ: string) =>
    typ === 'tokens' ? <Coins className="w-7 h-7 text-white" /> :
    typ === 'tickets' ? <Ticket className="w-7 h-7 text-white" /> :
    typ === 'points' ? <Star className="w-7 h-7 text-white" /> :
    <Gift className="w-7 h-7 text-white" />;

  return (
    <div className="mt-6">
      <div className="flex items-center justify-between px-6 mb-3">
        <h2 className="text-gray-900 font-bold text-lg flex items-center gap-2">
          <img src="/mascot/up-for-grabs.svg" alt="" className="w-7 h-7 object-contain" /> {t('home.jackpotTitle')}
        </h2>
        <button onClick={() => navigate('/mission?section=games')} className="text-[#8215E8] text-sm font-semibold flex items-center gap-0.5">
          {t('home.playNow')} <ChevronRight className="w-4 h-4" />
        </button>
      </div>
      <div className="flex gap-3 overflow-x-auto px-6 pb-2 no-scrollbar" style={{ scrollSnapType: 'x mandatory' }}>
        {prizes.map((p) => (
          <button
            key={p.prize_id}
            onClick={() => navigate('/mission?section=games')}
            style={{ scrollSnapAlign: 'start' }}
            className="flex-shrink-0 w-32 rounded-2xl bg-white border border-gray-200 shadow-sm overflow-hidden text-left active:scale-[0.98] transition-transform"
          >
            <div className="relative h-24 bg-gradient-to-br from-[#FEBF46] to-[#F59E0B] flex items-center justify-center">
              {p.image_url
                ? <img src={p.image_url} alt="" className="absolute inset-0 w-full h-full object-cover" />
                : icon(p.prize_type)}
            </div>
            <div className="p-2.5">
              <p className="text-gray-900 text-sm font-bold leading-tight line-clamp-2">{label(p)}</p>
              {p.merchant_name && (
                <div className="flex items-center gap-1 mt-1.5">
                  {p.merchant_logo && <img src={p.merchant_logo} alt="" className="w-4 h-4 rounded-full object-contain bg-white ring-1 ring-gray-100" />}
                  <span className="text-gray-400 text-[11px] font-semibold truncate">{p.merchant_name}</span>
                </div>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
