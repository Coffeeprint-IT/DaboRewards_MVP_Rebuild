import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ScanLine, ArrowRight, Info, HelpCircle } from 'lucide-react';
import { CURRENCIES } from '../data/rewardGuide';
import { useTranslation } from '../i18n/LanguageContext';

/**
 * RewardEcosystemSheet — the one reusable explainer for the whole reward model.
 *
 * Answers the blind-test confusion ("I don't know what points/tokens/tickets/
 * stamps are, or what the app is for") in a single bottom sheet that:
 *   1. states the app's purpose in one line (scan → earn → spend),
 *   2. defines each of the 4 currencies (what it is, how to earn, how to use),
 *   3. is fully localized (EN/MS/ZH) via the `guide.*` namespace.
 *
 * It is intentionally presentational: pass `open` / `onClose`. For a drop-in
 * trigger that manages its own state, use <RewardGuideButton/> below.
 */
export function RewardEcosystemSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  if (!open) return null;

  // Portal to <body> so the sheet escapes any parent stacking context (e.g. the
  // z-10 gradient hero) and always renders above page content like the wallet.
  return createPortal((
    <div className="fixed inset-0 z-[60] flex items-end justify-center" role="dialog" aria-modal="true">
      {/* Scrim */}
      <button aria-label={t('common.close')} onClick={onClose} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />

      {/* Sheet */}
      <div className="relative w-full md:max-w-[430px] max-h-[88vh] overflow-y-auto scrollbar-hide bg-white rounded-t-3xl shadow-2xl animate-[slideUp_0.25s_ease-out]">
        {/* Grab handle + close */}
        <div className="sticky top-0 bg-white pt-3 pb-3 px-6 z-10 border-b border-gray-100">
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-gray-200" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-gray-900 text-xl font-extrabold">{t('guide.title')}</h2>
              <p className="text-gray-500 text-sm mt-0.5">{t('guide.subtitle')}</p>
            </div>
            <button onClick={onClose} className="p-2 -mr-2 rounded-full hover:bg-gray-100 flex-shrink-0">
              <X className="w-5 h-5 text-gray-500" />
            </button>
          </div>
        </div>

        <div className="px-6 py-5 space-y-5">
          {/* The flow in one glance */}
          <div className="rounded-2xl bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] p-4 text-white">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span className="inline-flex items-center gap-1.5 bg-white/15 rounded-full px-3 py-1">
                <ScanLine className="w-4 h-4" /> {t('guide.flowScan')}
              </span>
              <ArrowRight className="w-4 h-4 opacity-80 flex-shrink-0" />
              <span className="inline-flex items-center gap-1.5 bg-white/15 rounded-full px-3 py-1">{t('guide.flowEarn')}</span>
              <ArrowRight className="w-4 h-4 opacity-80 flex-shrink-0" />
              <span className="inline-flex items-center gap-1.5 bg-white/15 rounded-full px-3 py-1">{t('guide.flowSpend')}</span>
            </div>
            <p className="text-white/85 text-sm mt-3 leading-relaxed">{t('guide.flowBody')}</p>
          </div>

          {/* QR discovery — where codes come from (kept honest: not only takeaway) */}
          <div className="rounded-2xl border border-gray-200 p-4 flex gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EFF8FF] flex items-center justify-center flex-shrink-0">
              <ScanLine className="w-5 h-5 text-[#52B4F7]" />
            </div>
            <div>
              <p className="text-gray-900 font-bold text-sm">{t('guide.qrTitle')}</p>
              <p className="text-gray-500 text-[13px] mt-0.5 leading-relaxed">{t('guide.qrBody')}</p>
            </div>
          </div>

          {/* The 4 currencies */}
          <div>
            <p className="text-gray-700 text-xs font-bold uppercase tracking-wide mb-2">{t('guide.currenciesTitle')}</p>
            <div className="space-y-3">
              {CURRENCIES.map(({ key, icon: Icon, color, bg }) => (
                <div key={key} className="rounded-2xl border border-gray-200 p-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: bg }}>
                      <Icon className="w-5 h-5" style={{ color }} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-gray-900 font-bold text-[15px] leading-tight">{t(`guide.${key}.name`)}</p>
                      <p className="text-gray-500 text-[13px] leading-tight">{t(`guide.${key}.tagline`)}</p>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-1.5">
                    <Line label={t('guide.earnLabel')} value={t(`guide.${key}.earn`)} />
                    <Line label={t('guide.useLabel')}  value={t(`guide.${key}.use`)} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button onClick={onClose} className="w-full bg-[#8215E8] text-white rounded-full py-3.5 font-semibold text-[15px] shadow-lg shadow-[#8215E8]/20">
            {t('guide.gotIt')}
          </button>
        </div>
      </div>
    </div>
  ), document.body);
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 text-[13px]">
      <span className="text-gray-400 font-semibold w-12 flex-shrink-0">{label}</span>
      <span className="text-gray-700 leading-snug">{value}</span>
    </div>
  );
}

/**
 * RewardGuideButton — drop-in trigger that opens the sheet. Two looks:
 *   • variant="icon"  → a small (i) circle (use beside a tile/header)
 *   • variant="chip"  → a "How it works" pill (use under a section title)
 */
export function RewardGuideButton({ variant = 'icon', className = '' }: { variant?: 'icon' | 'chip' | 'chipLight'; className?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      {variant === 'icon' ? (
        <button
          type="button"
          aria-label={t('guide.title')}
          onClick={(e) => { e.stopPropagation(); setOpen(true); }}
          className={`inline-flex items-center justify-center w-7 h-7 rounded-full bg-[#8215E8]/10 text-[#8215E8] active:scale-95 transition ${className}`}
        >
          <Info className="w-4 h-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setOpen(true); }}
          className={`inline-flex items-center gap-1.5 rounded-full text-[13px] font-semibold px-3 py-1.5 active:scale-95 transition ${
            variant === 'chipLight'
              ? 'bg-white/20 backdrop-blur-sm text-white'
              : 'bg-[#8215E8]/10 text-[#8215E8]'
          } ${className}`}
        >
          <HelpCircle className="w-4 h-4" /> {t('guide.howItWorks')}
        </button>
      )}
      <RewardEcosystemSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
