import { PWAWrapper } from '../components/PWAWrapper';
import { ArrowLeft, Lock, Star, ChevronRight, Loader2, QrCode, Clock, TrendingDown, History } from 'lucide-react';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { getWallet, getTiers } from '@dabo/services';
import type { TierConfig } from '@dabo/services';
import { isBadgeImage } from '../components/TierBadge';
import { useTranslation } from '../i18n/LanguageContext';
import { metalSurface, MetalLayers, TIER_TEXT_SHADOW } from '../lib/tierStyles';

function getCurrentTier(stamps: number, tiers: TierConfig[]): TierConfig | null {
  if (!tiers.length) return null;
  for (let i = tiers.length - 1; i >= 0; i--) {
    if (stamps >= tiers[i].min_stamps) return tiers[i];
  }
  return tiers[0];
}

function getNextTier(stamps: number, tiers: TierConfig[]): TierConfig | null {
  for (const t of tiers) {
    if (stamps < t.min_stamps) return t;
  }
  return null;
}

export function TierDetail() {
  const navigate    = useNavigate();
  const { user }   = useAuth();
  const { t }      = useTranslation();
  const [stamps, setStamps]     = useState(0);   // rolling 90-day (drives tier)
  const [lifetime, setLifetime] = useState(0);   // all-time
  const [tiers, setTiers]     = useState<TierConfig[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      getWallet(user.id).then((w) => { setStamps(w?.qualifyingStamps ?? 0); setLifetime(w?.stamps ?? 0); }).catch(() => null),
      getTiers().then(setTiers).catch(() => null),
    ]).finally(() => setLoading(false));
  }, [user]);

  const currentTier = getCurrentTier(stamps, tiers);
  const nextTier    = getNextTier(stamps, tiers);
  const progress    = currentTier && nextTier
    ? Math.min(100, ((stamps - currentTier.min_stamps) / (nextTier.min_stamps - currentTier.min_stamps)) * 100)
    : 100;

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA] pb-24">
        {/* Header */}
        <div className="px-6 pt-12 pb-6">
          <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-gray-600 mb-4">
            <ArrowLeft className="w-5 h-5" />
            <span>Back</span>
          </button>
          <h1 className="text-gray-900 text-3xl font-bold">{t('tier.title')}</h1>
          <p className="text-gray-600 mt-1">{t('tier.subtitle')}</p>
          <p className="text-gray-400 text-xs mt-1">{t('tier.windowNote')}</p>
        </div>

        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
        ) : (
          <>
            {/* Current tier hero */}
            {currentTier && (
              <div className="px-6 mb-6">
                <div className="relative overflow-hidden rounded-3xl p-6" style={{ ...metalSurface(currentTier.slug), ...TIER_TEXT_SHADOW }}>
                  <MetalLayers />
                  <div className="relative flex items-center gap-4 mb-4">
                    {isBadgeImage(currentTier.icon)
                      ? <img src={currentTier.icon} alt={`${currentTier.name} badge`} loading="lazy" className="w-16 h-16 object-contain drop-shadow-md" />
                      : <div className="text-4xl">{currentTier.icon}</div>}
                    <div>
                      <p className="text-white/80 text-sm font-semibold uppercase tracking-wide">{t('tier.yourTier')}</p>
                      <h2 className="text-white text-3xl font-bold">{currentTier.name}</h2>
                    </div>
                    <div className="ml-auto text-right">
                      <p className="text-white/80 text-sm">{t('tier.stamps')}</p>
                      <p className="text-white text-2xl font-bold">{stamps}</p>
                      <p className="text-white/70 text-[11px] mt-0.5">{t('tier.allTime', { n: lifetime })}</p>
                    </div>
                  </div>

                  <div className="relative">
                  {nextTier ? (
                    <>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-white/80 text-xs">{currentTier.name}</span>
                        <span className="text-white/80 text-xs">{nextTier.name} ({nextTier.min_stamps} stamps)</span>
                      </div>
                      <div className="w-full h-2.5 bg-black/20 rounded-full overflow-hidden">
                        <div className="h-full rounded-full bg-white transition-all duration-700" style={{ width: `${progress}%`, boxShadow: '0 0 6px rgba(255,255,255,0.6)' }} />
                      </div>
                      <p className="text-white/80 text-xs mt-1.5 text-right">
                        {t('tier.moreStamps', { n: nextTier.min_stamps - stamps, tier: nextTier.name })}
                      </p>
                    </>
                  ) : (
                    <div className="flex items-center gap-2 text-white/90">
                      <Star className="w-4 h-4" />
                      <span className="text-sm font-semibold">{t('tier.maxReached')}</span>
                    </div>
                  )}
                  </div>
                </div>
              </div>
            )}

            {/* All tier cards — data from DB */}
            <div className="px-6 space-y-4">
              {tiers.map((tier) => {
                const isCurrentTier = currentTier?.slug === tier.slug;
                const isReached     = stamps >= tier.min_stamps;
                const isLocked      = !isReached;

                return (
                  <div
                    key={tier.id}
                    className={`rounded-3xl border-2 overflow-hidden ${
                      isCurrentTier ? 'shadow-lg' : isReached ? 'border-gray-200 bg-white' : 'border-gray-100 bg-gray-50'
                    }`}
                    style={isCurrentTier ? { borderColor: tier.color_hex, boxShadow: `0 8px 24px ${tier.color_hex}30` } : {}}
                  >
                    {/* Tier header — metallic when current (shared system) */}
                    <div
                      className={`relative overflow-hidden p-5 ${isCurrentTier ? '' : isLocked ? 'bg-gray-50' : 'bg-white'}`}
                      style={isCurrentTier ? { ...metalSurface(tier.slug), ...TIER_TEXT_SHADOW } : undefined}
                    >
                      {isCurrentTier && <MetalLayers />}
                      <div className="relative flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          {isBadgeImage(tier.icon)
                            ? <img src={tier.icon} alt={`${tier.name} badge`} loading="lazy" className={`w-11 h-11 object-contain ${isLocked ? 'opacity-40 grayscale' : ''}`} />
                            : <span className="text-3xl">{tier.icon}</span>}
                          <div>
                            <h3 className={`text-xl font-bold ${isCurrentTier ? 'text-white' : isLocked ? 'text-gray-400' : 'text-gray-900'}`}>
                              {tier.name}
                            </h3>
                            <p className={`text-sm ${isCurrentTier ? 'text-white/80' : isLocked ? 'text-gray-300' : 'text-gray-500'}`}>
                              {tier.min_stamps === 0 ? t('tier.startingTier') : t('tier.stampsRequired', { n: tier.min_stamps })}
                              {tier.token_multiplier !== 1 && ` · ${t('tier.tokensMultiplier', { n: tier.token_multiplier })}`}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          {isCurrentTier && <span className="bg-white/20 text-white text-xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap">{t('tier.current')}</span>}
                          {isReached && !isCurrentTier && <span className="bg-green-100 text-green-700 text-xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap">{t('tier.reached')}</span>}
                          {isLocked && (
                            <div className="flex items-center gap-1 text-gray-300">
                              <Lock className="w-4 h-4" />
                              <span className="text-xs font-semibold">{tier.min_stamps - stamps} more</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Benefits */}
                    <div className={`px-5 pb-5 pt-4 ${isLocked ? 'bg-gray-50' : 'bg-white'}`}>
                      <p className={`text-xs font-bold uppercase tracking-wide mb-3 ${isLocked ? 'text-gray-300' : 'text-gray-500'}`}>
                        Benefits
                      </p>
                      <ul className="space-y-2">
                        {tier.benefits.map((benefit, idx) => (
                          <li key={idx} className="flex items-start gap-2.5">
                            <ChevronRight className={`w-4 h-4 flex-shrink-0 mt-0.5 ${isLocked ? 'text-gray-200' : 'text-[#8215E8]'}`} />
                            <span className={`text-sm ${isLocked ? 'text-gray-300' : 'text-gray-700'}`}>{benefit}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* How tiers work — plain-language explainer of the rolling 90-day window */}
            <div className="px-6 mt-8">
              <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
                <h2 className="text-gray-900 font-bold text-lg mb-4">{t('tier.howTitle')}</h2>
                <ul className="space-y-3.5">
                  {[
                    { Icon: QrCode,      color: '#8215E8', text: t('tier.how1') },
                    { Icon: Clock,       color: '#52B4F7', text: t('tier.how2') },
                    { Icon: TrendingDown,color: '#FC6868', text: t('tier.how3') },
                    { Icon: History,     color: '#4ADE80', text: t('tier.how4') },
                  ].map(({ Icon, color, text }, i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${color}1A` }}>
                        <Icon className="w-4 h-4" style={{ color }} />
                      </span>
                      <p className="text-gray-600 text-sm leading-snug pt-1">{text}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="px-6 mt-6 pb-4">
              <p className="text-gray-400 text-xs text-center">{t('tier.earnNote')}</p>
            </div>
          </>
        )}
      </div>
    </PWAWrapper>
  );
}
