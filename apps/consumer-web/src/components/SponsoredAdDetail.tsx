import { createPortal } from 'react-dom';
import { X, ExternalLink } from 'lucide-react';
import type { SponsoredAd } from '@dabo/services';
import { useTranslation } from '../i18n/LanguageContext';

/**
 * SponsoredAdDetail — full detail sheet for a sponsored ad (ZUS-style).
 *
 * Tapping a sponsored ad on Home opens this bottom sheet: large banner, the
 * advertiser logo + title, the full description, and the ad's call-to-action.
 * Portaled to <body> so it sits above all page content.
 */
export function SponsoredAdDetail({ ad, onClose }: { ad: SponsoredAd | null; onClose: () => void }) {
  const { t } = useTranslation();
  if (!ad) return null;

  return createPortal((
    <div className="fixed inset-0 z-[70] flex items-end justify-center" role="dialog" aria-modal="true">
      <button aria-label={t('common.close')} onClick={onClose} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

      <div className="relative w-full md:max-w-[430px] max-h-[90vh] overflow-y-auto scrollbar-hide bg-white rounded-t-3xl shadow-2xl animate-[slideUp_0.25s_ease-out]">
        {/* Banner */}
        <div className="relative">
          {ad.banner_url ? (
            <img src={ad.banner_url} alt={ad.title} className="w-full aspect-[16/10] object-cover" />
          ) : (
            <div className="w-full aspect-[16/10] flex items-center justify-center px-6 text-center"
                 style={{ background: `linear-gradient(135deg, ${ad.bg_color_from}, ${ad.bg_color_to})` }}>
              <span className="text-white text-2xl font-extrabold drop-shadow">{ad.title}</span>
            </div>
          )}
          <button onClick={onClose} className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center active:scale-95 transition">
            <X className="w-5 h-5 text-white" />
          </button>
        </div>

        <div className="px-6 py-5">
          <div className="flex items-center gap-2 mb-2">
            {ad.logo_url && <img src={ad.logo_url} alt="" className="w-7 h-7 rounded-full object-cover" />}
            <span className="text-gray-400 text-xs font-bold uppercase tracking-wide">{t('home.sponsored')}</span>
          </div>
          <h2 className="text-gray-900 text-xl font-extrabold leading-tight">{ad.title}</h2>
          {ad.subtitle && <p className="text-gray-600 text-sm mt-2 leading-relaxed whitespace-pre-line">{ad.subtitle}</p>}

          {ad.cta_url ? (
            <a
              href={ad.cta_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white rounded-full py-3.5 font-semibold shadow-lg shadow-[#8215E8]/25"
            >
              {ad.cta_text} <ExternalLink className="w-4 h-4" />
            </a>
          ) : (
            <button onClick={onClose} className="mt-5 w-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white rounded-full py-3.5 font-semibold shadow-lg shadow-[#8215E8]/25">
              {ad.cta_text}
            </button>
          )}
        </div>
      </div>
    </div>
  ), document.body);
}
