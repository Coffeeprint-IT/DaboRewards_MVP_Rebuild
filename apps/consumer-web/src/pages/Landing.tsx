import { useNavigate } from 'react-router';
import { useEffect, useState } from 'react';
import { QrCode, Zap, Stamp, Ticket, ArrowRight, CheckCircle2, Store, Star, Globe, Check } from 'lucide-react';
import { listMerchants, listActiveCampaigns } from '@dabo/services';
import type { Merchant, Campaign } from '@dabo/services';
import { HOW_IT_WORKS_STEPS } from '../data/howItWorksSteps';
import { useTranslation } from '../i18n/LanguageContext';
import { LOCALES } from '../i18n/translations';

// ─── Static placeholder data ──────────────────────────────────────────────────

const REWARD_TYPES = [
  { icon: Zap,   key: 'tokens',  color: '#8215E8', bg: '#F3ECFF' },
  { icon: Stamp, key: 'stamps',  color: '#52B4F7', bg: '#EFF8FF' },
  { icon: Ticket, key: 'tickets', color: '#FC6868', bg: '#FFF0F0' },
];

// Cycling gradients for campaign cards that have no banner image.
const CAMPAIGN_GRADIENTS = [
  'from-[#8215E8] to-[#5B0EA6]',
  'from-[#FEBF46] to-[#F59E0B]',
  'from-[#FC6868] to-[#DC2626]',
];

const TIERS = [
  { name: 'Rookie',  mult: '×1.0', color: '#6B7280',  active: true },
  { name: 'Scout',   mult: '×1.5', color: '#52B4F7',  active: false },
  { name: 'Captain', mult: '×2.0', color: '#FEBF46',  active: false },
  { name: 'Elite',   mult: '×3.0', color: '#8215E8',  active: false },
];

// ─── Landing page ─────────────────────────────────────────────────────────────

export function Landing() {
  const navigate = useNavigate();
  const { t, locale, setLocale } = useTranslation();
  const [langOpen, setLangOpen] = useState(false);

  // Live data — single source of truth is public.merchants / public.campaigns.
  // Reuses the same services consumed by Partners.tsx and Campaigns.tsx, so
  // activating/deactivating in the Admin Dashboard is reflected automatically.
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);

  useEffect(() => {
    // listMerchants() already filters is_active = true and orders by name.
    listMerchants().then((m) => setMerchants(m.slice(0, 6))).catch(() => setMerchants([]));
    // listActiveCampaigns() already filters status = 'active' and orders by created_at desc.
    listActiveCampaigns().then((c) => setCampaigns(c.slice(0, 3))).catch(() => setCampaigns([]));
  }, []);

  return (
    <div className="min-h-screen bg-white font-sans">

      {/* ── Navbar ─────────────────────────────────────────────────────────── */}
      <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur border-b border-gray-100">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/daborewards-logo.svg" alt="DaboRewards" className="h-9 w-auto" />
          </div>
          <div className="flex items-center gap-2">
            {/* Language switcher — lets users pick before entering the app */}
            <div className="relative">
              <button
                onClick={() => setLangOpen((v) => !v)}
                aria-label={t('landing.language')}
                className="flex items-center gap-1 text-gray-700 font-semibold text-sm px-3 py-2 rounded-xl hover:bg-gray-50 transition-colors"
              >
                <Globe className="w-4 h-4" />
                <span className="hidden sm:inline">{LOCALES.find((l) => l.code === locale)?.native}</span>
              </button>
              {langOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setLangOpen(false)} />
                  <div className="absolute right-0 mt-2 w-44 bg-white rounded-2xl shadow-xl border border-gray-100 p-1.5 z-50">
                    {LOCALES.map((l) => (
                      <button
                        key={l.code}
                        onClick={() => { setLocale(l.code); setLangOpen(false); }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-semibold ${locale === l.code ? 'bg-[#8215E8]/10 text-[#8215E8]' : 'text-gray-700 hover:bg-gray-50'}`}
                      >
                        {l.native}
                        {locale === l.code && <Check className="w-4 h-4" />}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            {/* UAT-8: single primary CTA (login & register share one OTP flow) */}
            <button
              onClick={() => navigate('/register')}
              className="bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold text-sm px-4 py-2.5 rounded-xl shadow-md whitespace-nowrap"
            >
              {t('landing.getStarted')}
            </button>
          </div>
        </div>
      </nav>

      {/* ── Hero ───────────────────────────────────────────────────────────── */}
      {/* Single-column mobile layout at every width: the whole app renders inside
          a phone-width frame on desktop, so responsive md:/lg: upscaling (which
          keys off the window, not the frame) is intentionally avoided here. */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#8215E8] via-[#7A12DC] to-[#5B0EA6] pt-8 pb-12 px-6">
        {/* Brand supergraphic + confetti backdrop */}
        <div className="absolute inset-0 opacity-25 pointer-events-none" style={{ backgroundImage: 'url(/supergraphic-2.svg)', backgroundSize: '280px' }} />
        <div className="absolute inset-0 opacity-60 pointer-events-none bg-no-repeat bg-cover" style={{ backgroundImage: 'url(/landing/confetti.svg)' }} />
        <div className="absolute -top-10 right-0 w-72 h-72 bg-white/10 rounded-full blur-3xl" />

        <div className="relative text-center">
          <div className="inline-flex items-center gap-2 bg-white/15 text-white rounded-full px-4 py-1.5 text-sm font-semibold mb-4 backdrop-blur-sm">
            <Star className="w-3.5 h-3.5 text-[#FEBF46]" />
            {t('landing.badge')}
          </div>

          {/* Speech bubble — narrow, left-aligned chat bubble from Dabo; the right
              area is intentionally outside it and filled by the floating token. */}
          <div className="relative mb-3 max-w-[17.5rem] mx-auto bg-white rounded-2xl px-5 py-3.5 shadow-lg text-left">
            <p className="text-[#8215E8] font-extrabold text-lg font-heading">{t('landing.daboHi')}</p>
            <p className="text-gray-600 text-[15px] mt-1 leading-snug">{t('landing.daboIntro')}</p>
            {/* Centred tail → points straight down at Dabo */}
            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-white rotate-45" />
          </div>

          {/* Hero — Dabo opening a reward box, with a glow + floating currencies */}
          <div className="relative w-[96%] max-w-[24rem] mx-auto -mb-3 -mt-1">
            {/* Soft glow so Dabo pops off the purple */}
            <div className="absolute left-1/2 top-[52%] -translate-x-1/2 -translate-y-1/2 w-[82%] h-[78%] rounded-full blur-[42px] pointer-events-none"
                 style={{ background: 'radial-gradient(circle, rgba(255,236,179,0.5), rgba(255,255,255,0.18) 48%, rgba(255,255,255,0) 72%)' }} />
            <img
              src="/landing/hero-bear-box.png"
              alt="Dabo opening a reward box"
              className="relative w-full select-none drop-shadow-[0_18px_30px_rgba(0,0,0,0.25)]"
              draggable={false}
            />
            {/* Floating currency icons — balanced both sides, varied heights + sizes */}
            <img src="/landing/coin.png" alt="" draggable={false}
              className="absolute top-[10%] -left-4 w-20 select-none animate-[gameBob_2.6s_ease-in-out_infinite] drop-shadow-[0_8px_14px_rgba(245,158,11,0.45)]" />
            <img src="/landing/stamp.png" alt="" draggable={false}
              className="absolute top-[52%] -left-5 w-16 select-none animate-[gameBob_2.9s_ease-in-out_infinite] drop-shadow-[0_8px_14px_rgba(130,21,232,0.45)]" />
            <img src="/landing/token.png" alt="" draggable={false}
              className="absolute -top-12 right-2 w-24 select-none animate-[gameBob_3.2s_ease-in-out_infinite] drop-shadow-[0_8px_14px_rgba(59,130,246,0.40)]" />
            <img src="/landing/ticket.png" alt="" draggable={false}
              className="absolute bottom-[14%] -right-5 w-[84px] select-none animate-[gameBob_2.3s_ease-in-out_infinite] drop-shadow-[0_8px_14px_rgba(245,80,30,0.40)]" />
          </div>

          <h1 className="text-5xl font-extrabold text-white leading-tight mb-3 drop-shadow">
            Scan. <span className="text-[#FEBF46]">Earn.</span> Win.
          </h1>

          <p className="text-base text-white/85 mb-7 leading-relaxed max-w-xs mx-auto">
            {t('landing.heroSub')}
          </p>

          <button
            onClick={() => navigate('/register')}
            className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-[#5B0EA6] font-extrabold text-lg px-8 py-4 rounded-full shadow-xl"
            style={{ boxShadow: '0 12px 36px rgba(254,191,70,0.45)' }}
          >
            <QrCode className="w-5 h-5" />
            {t('landing.getStarted')}
          </button>

          {/* Trust badges */}
          <div className="flex items-center justify-center gap-4 mt-6 text-xs text-white/80">
            {[t('landing.trustFree'), t('landing.trustNoCard'), t('landing.trustEarn')].map((label) => (
              <div key={label} className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#4ADE80] flex-shrink-0" />
                {label}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Meet Dabo — the storyline ───────────────────────────────────────── */}
      <section className="py-14 px-6 bg-white">
        <div className="text-center mb-8">
          <h2 className="text-3xl font-extrabold text-gray-900 mb-2">{t('landing.storyTitle')}</h2>
          <p className="text-gray-500 text-base max-w-xs mx-auto">{t('landing.storySub')}</p>
        </div>
        <div className="space-y-5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="flex items-center gap-4">
              <div className="w-28 h-28 flex-shrink-0 flex items-center justify-center overflow-hidden">
                <img src={`/landing/story-${n}.png`} alt="" className="w-full h-full object-contain" draggable={false} />
              </div>
              <div className="flex-1">
                <div className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#8215E8] text-white text-xs font-bold mb-1">{n}</div>
                <h3 className="text-gray-900 font-bold text-base leading-tight">{t(`landing.story${n}Title`)}</h3>
                <p className="text-gray-500 text-sm mt-0.5 leading-snug">{t(`landing.story${n}Body`)}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── How It Works ──────────────────────────────────────────────────── */}
      <section className="py-14 px-6 bg-white">
        <div>
          <div className="text-center mb-8">
            <h2 className="text-3xl font-extrabold text-gray-900 mb-3">{t('landing.howItWorks')}</h2>
            <p className="text-gray-600 text-base">{t('landing.howItWorksSub')}</p>
          </div>

          {/* Compact 5-step flow — same content/icons as the /how-it-works page,
              from the shared HOW_IT_WORKS_STEPS source (no duplicate logic). */}
          <div className="grid grid-cols-1 gap-3">
            {HOW_IT_WORKS_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.n}
                  className="relative rounded-3xl border border-gray-100 p-6 text-center hover:border-[#8215E8]/20 hover:shadow-lg transition-all"
                >
                  <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4 mx-auto"
                    style={{ backgroundColor: step.bg }}
                  >
                    <Icon className="w-7 h-7" style={{ color: step.color }} />
                  </div>
                  <div className="text-xs font-bold tracking-widest mb-1.5" style={{ color: step.color }}>STEP {step.n}</div>
                  <h3 className="text-gray-900 font-bold text-base leading-tight">{t(`landing.step${step.n}`)}</h3>
                </div>
              );
            })}
          </div>

          <div className="text-center mt-10">
            <button
              onClick={() => navigate('/how-it-works')}
              className="inline-flex items-center justify-center gap-2 bg-white text-gray-900 font-bold px-7 py-3.5 rounded-full border border-gray-200 shadow-sm hover:border-[#8215E8]/30 transition-colors"
            >
              {t('landing.learnMore')}
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </section>

      {/* ── Rewards ───────────────────────────────────────────────────────── */}
      <section className="py-14 px-6 bg-[#FAFAFA]">
        <div>
          <div className="text-center mb-8">
            <h2 className="text-3xl font-extrabold text-gray-900 mb-3">{t('landing.yourRewards')}</h2>
            <p className="text-gray-600 text-base">{t('landing.yourRewardsSub')}</p>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {REWARD_TYPES.map((r) => {
              const Icon = r.icon;
              return (
                <div
                  key={r.key}
                  className="rounded-3xl bg-white border border-gray-100 p-6 text-center hover:shadow-lg transition-all"
                >
                  <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4"
                    style={{ backgroundColor: r.bg }}
                  >
                    <Icon className="w-7 h-7" style={{ color: r.color }} />
                  </div>
                  <h3 className="text-gray-900 font-bold text-lg mb-2">{t(`landing.${r.key}Name`)}</h3>
                  <p className="text-gray-600 text-sm leading-relaxed">{t(`landing.${r.key}Desc`)}</p>
                </div>
              );
            })}
          </div>

          {/* Tier table */}
          <div className="mt-8 rounded-3xl bg-white border border-gray-100 p-5">
            <h3 className="text-gray-900 font-bold text-lg mb-5 text-center">{t('landing.tierTable')}</h3>
            <div className="grid grid-cols-4 gap-3">
              {TIERS.map((tier) => (
                <div
                  key={tier.name}
                  className={`rounded-2xl p-4 text-center ${tier.active ? 'border-2' : 'border border-gray-100 opacity-60'}`}
                  style={tier.active ? { borderColor: tier.color, backgroundColor: `${tier.color}0D` } : {}}
                >
                  <div className="text-2xl font-extrabold mb-1" style={{ color: tier.color }}>{tier.mult}</div>
                  <div className="text-gray-700 font-semibold text-sm">{tier.name}</div>
                  {tier.active && <div className="text-xs font-semibold mt-1" style={{ color: tier.color }}>{t('landing.tierActive')}</div>}
                </div>
              ))}
            </div>
            <p className="text-gray-400 text-xs text-center mt-3">{t('landing.tierNote')}</p>
          </div>
        </div>
      </section>

      {/* ── Partners ──────────────────────────────────────────────────────── */}
      <section className="py-14 px-6 bg-white">
        <div>
          <div className="text-center mb-8">
            <h2 className="text-3xl font-extrabold text-gray-900 mb-3">{t('landing.ourPartners')}</h2>
            <p className="text-gray-600 text-base">{t('landing.ourPartnersSub')}</p>
          </div>

          {/* Always render a balanced 6-card grid: real active merchants first,
              then generic "Partner" placeholders to fill any remaining slots. */}
          <div className="grid grid-cols-3 gap-3">
            {merchants.map((m) => (
              <button
                key={m.id}
                onClick={() => navigate(`/partners/${m.id}`)}
                className="rounded-2xl border border-gray-100 bg-gray-50 p-5 flex flex-col items-center justify-center gap-2 hover:border-[#8215E8]/20 hover:bg-[#F3ECFF]/30 transition-all"
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center overflow-hidden ${m.logo_url ? 'bg-white' : 'bg-gradient-to-br from-[#8215E8]/20 to-[#5B0EA6]/10'}`}>
                  {m.logo_url
                    ? <img
                        src={m.logo_url}
                        alt={m.name}
                        className="w-full h-full object-cover"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                    : <Store className="w-5 h-5 text-[#8215E8]" />}
                </div>
                <span className="text-gray-700 font-semibold text-xs text-center leading-tight">{m.name}</span>
              </button>
            ))}
            {Array.from({ length: Math.max(0, 6 - merchants.length) }).map((_, i) => (
              <div
                key={`partner-placeholder-${i}`}
                className="rounded-2xl border border-gray-100 bg-gray-50 p-5 flex flex-col items-center justify-center gap-2 cursor-default select-none"
              >
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8215E8]/20 to-[#5B0EA6]/10 flex items-center justify-center">
                  <Store className="w-5 h-5 text-[#8215E8]" />
                </div>
                <span className="text-gray-400 font-semibold text-xs text-center leading-tight">Partner</span>
              </div>
            ))}
          </div>

          <p className="text-center text-gray-400 text-sm mt-6">{t('landing.andMore')}</p>
        </div>
      </section>

      {/* ── Campaigns ─────────────────────────────────────────────────────── */}
      <section className="py-14 px-6 bg-gradient-to-br from-[#F3ECFF] to-[#EDE4FF]">
        <div>
          <div className="text-center mb-8">
            <h2 className="text-3xl font-extrabold text-gray-900 mb-3">{t('landing.activeCampaigns')}</h2>
            <p className="text-gray-600 text-base">{t('landing.activeCampaignsSub')}</p>
          </div>

          {/* Always render a balanced 3-card grid: real active campaigns first,
              then disabled "Campaign Coming Soon" placeholders to fill the row. */}
          <div className="grid grid-cols-1 gap-4">
            {campaigns.map((c, i) => {
              const gradient = CAMPAIGN_GRADIENTS[i % CAMPAIGN_GRADIENTS.length];
              return (
                <button
                  key={c.id}
                  onClick={() => navigate(`/campaigns/${c.id}`)}
                  className="text-left rounded-3xl p-6 text-white relative overflow-hidden min-h-[208px] flex flex-col justify-end hover:shadow-xl transition-shadow"
                >
                  {/* Coloured gradient is the base (used when there's no banner,
                      and as a fallback if the banner image fails to load). */}
                  <div className={`absolute inset-0 bg-gradient-to-br ${gradient}`} />
                  {c.banner_url && (
                    <>
                      {/* Banner artwork is the primary visual — shown clearly. */}
                      <img
                        src={c.banner_url}
                        alt=""
                        className="absolute inset-0 w-full h-full object-cover"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                      {/* Subtle bottom-only gradient just for text contrast. */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
                    </>
                  )}
                  <div className="relative">
                    <Ticket className="w-8 h-8 mb-3 opacity-90 drop-shadow" />
                    <h3 className="font-bold text-xl mb-1 drop-shadow">{c.title}</h3>
                    <p className="text-white/90 text-sm mb-4 drop-shadow">{t('landing.win')} {c.prize?.name ?? t('common.prize')}</p>
                    <div className="flex items-center justify-end">
                      <span className="bg-white/25 hover:bg-white/35 text-white text-xs font-semibold px-3 py-1.5 rounded-full transition-colors">
                        {t('landing.enterNow')}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
            {Array.from({ length: Math.max(0, 3 - campaigns.length) }).map((_, i) => (
              <div
                key={`campaign-placeholder-${i}`}
                className="rounded-3xl p-6 relative overflow-hidden min-h-[208px] flex flex-col justify-end bg-gray-100 border border-gray-200 cursor-default select-none"
              >
                <Ticket className="w-8 h-8 mb-3 text-gray-300" />
                <h3 className="font-bold text-xl mb-1 text-gray-400">{t('landing.comingSoonTitle')}</h3>
                <p className="text-gray-400 text-sm mb-4">{t('landing.comingSoonSub')}</p>
                <div className="flex items-center justify-end">
                  <span className="bg-gray-200 text-gray-400 text-xs font-semibold px-3 py-1.5 rounded-full" aria-disabled="true">
                    {t('landing.comingSoon')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Scan CTA ──────────────────────────────────────────────────────── */}
      <section className="py-16 px-6 bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] relative overflow-hidden">
        {/* Brand supergraphic backdrop */}
        <div className="absolute inset-0 opacity-25 pointer-events-none" style={{ backgroundImage: 'url(/supergraphic-2.svg)', backgroundSize: '260px' }} />
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-8 left-8 w-48 h-48 rounded-full bg-white blur-2xl" />
          <div className="absolute bottom-8 right-8 w-64 h-64 rounded-full bg-[#FEBF46] blur-2xl" />
        </div>
        <div className="relative text-center text-white">
          <div className="w-20 h-20 rounded-3xl bg-white/20 flex items-center justify-center mx-auto mb-6">
            <QrCode className="w-10 h-10 text-white" />
          </div>
          <h2 className="text-3xl font-extrabold mb-4">{t('landing.readyTitle')}</h2>
          <p className="text-white/80 text-base mb-8">
{t('landing.readySub')}
          </p>
          <div className="flex flex-col items-center justify-center gap-3">
            {/* UAT-8: one primary CTA */}
            <button
              onClick={() => navigate('/register')}
              className="w-full flex items-center justify-center gap-2 bg-[#FEBF46] text-gray-900 font-bold text-lg px-10 py-4 rounded-full shadow-xl"
              style={{ boxShadow: '0 12px 36px rgba(254,191,70,0.5)' }}
            >
              {t('landing.getStarted')}
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </section>

      {/* ── Footer ────────────────────────────────────────────────────────── */}
      <footer className="bg-gray-900 text-gray-400 py-10 px-6 text-center">
        {/* Brand */}
        <img src="/daborewards-logo-white.svg" alt="DaboRewards" className="h-9 w-auto mx-auto mb-3" />
        <p className="text-sm leading-relaxed max-w-xs mx-auto">{t('landing.footerTag')}</p>

        {/* Links */}
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm mt-6">
          {[
            [t('landing.login'),      '/login'],
            [t('landing.register'),   '/register'],
            [t('landing.howItWorks'), '/how-it-works'],
            [t('landing.partners'),   '/partners'],
          ].map(([label, href]) => (
            <button key={href} onClick={() => navigate(href)} className="hover:text-white transition-colors font-medium">
              {label}
            </button>
          ))}
        </div>

        <div className="border-t border-gray-800 mt-8 pt-6 space-y-1 text-xs text-gray-500">
          <p>{t('landing.poweredBy')}</p>
          <p>© {new Date().getFullYear()} {t('landing.company')}. {t('landing.rights')}</p>
        </div>
      </footer>

    </div>
  );
}
