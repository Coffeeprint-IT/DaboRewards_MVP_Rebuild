import { PWAWrapper } from '../components/PWAWrapper';
import { ArrowLeft, UserPlus, ScanLine, Zap, Ticket, Gift } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from '../i18n/LanguageContext';

/**
 * Lightweight in-app "How It Works" guide (reached from Account).
 *
 * Unlike the public /how-it-works landing page (marketing navbar, hero,
 * sign-up CTA), this is a plain step-by-step explainer for logged-in users:
 * no hero, no marketing copy, no sign-up CTA, no landing navigation.
 *
 * UAT-1: always opens at the top / Step 1 (resets window + container scroll).
 * UAT-2: ALL user-facing text comes from i18n (howitworks.*). Only the visual
 * tokens (icon/colour) live here — never the copy.
 */
const STEP_VISUALS: { icon: LucideIcon; color: string; bg: string }[] = [
  { icon: UserPlus, color: '#8215E8', bg: '#F3ECFF' },
  { icon: ScanLine, color: '#52B4F7', bg: '#EFF8FF' },
  { icon: Zap,      color: '#FEBF46', bg: '#FFF9EC' },
  { icon: Ticket,   color: '#FC6868', bg: '#FFF0F0' },
  { icon: Gift,     color: '#4ADE80', bg: '#ECFDF3' },
];

export function HowItWorksGuide() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);

  // UAT-1/UAT-6: ALWAYS open at the top hero, regardless of entry path
  // (fresh nav, back navigation, browser scroll restoration, desktop phone-frame,
  // PWA resume). Reset the window AND every scrollable ancestor of this page,
  // before paint (useLayoutEffect) and again on the next frame to beat any
  // late layout/scroll-restoration.
  useLayoutEffect(() => {
    const reset = () => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      let el: HTMLElement | null = scrollRef.current;
      while (el) { el.scrollTop = 0; el = el.parentElement; }
    };
    reset();
    const raf = requestAnimationFrame(reset);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <PWAWrapper>
      <div ref={scrollRef} className="min-h-screen bg-[#F8F9FA]">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-6 pt-12 pb-4">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate(-1)} className="p-2 -ml-2 rounded-full hover:bg-gray-100" aria-label={t('common.back')}>
              <ArrowLeft className="w-6 h-6 text-gray-700" />
            </button>
            <div>
              <h1 className="text-gray-900 text-2xl font-bold">{t('howitworks.title')}</h1>
              <p className="text-gray-600 text-sm mt-0.5">{t('howitworks.subtitle')}</p>
            </div>
          </div>
        </div>

        {/* Steps — all copy from i18n (howitworks.s{n}t / s{n}d) */}
        <div className="px-6 py-6 space-y-3">
          {STEP_VISUALS.map((v, i) => {
            const n = i + 1;
            const Icon = v.icon;
            return (
              <div key={n} className="flex items-start gap-4 p-4 rounded-2xl bg-white border border-gray-200 shadow-sm">
                <div className="flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center" style={{ backgroundColor: v.bg }}>
                  <Icon className="w-6 h-6" style={{ color: v.color }} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] font-bold tracking-widest mb-0.5" style={{ color: v.color }}>
                    {t('howitworks.step')} {String(n).padStart(2, '0')}
                  </div>
                  <h3 className="text-gray-900 font-bold text-base mb-1">{t(`howitworks.s${n}t`)}</h3>
                  <p className="text-gray-600 text-sm leading-relaxed">{t(`howitworks.s${n}d`)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </PWAWrapper>
  );
}
