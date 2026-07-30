import { CampaignCard, SponsoredAdCard } from '@dabo/ui';
import { useState, useEffect, useRef, useMemo } from 'react';
import { PWAWrapper } from '../components/PWAWrapper';
import { MapPin, ChevronRight, Bell, Flame, Zap, Coins } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { getWallet, listActiveCampaigns, listMerchants, getStreakStatus, listSponsoredAds, getReferralRewards, formatReferralReward, getUserNotifications, getTiers, getRecentWins, getWinnablePrizes, supabase } from '@dabo/services';
import type { Wallet, StreakStatus, SponsoredAd, ReferralRewards, NotificationEntry, TierConfig, RecentWin, WinnablePrize } from '@dabo/services';
import { ActivityTicker, type ActivityItem } from '../components/ActivityTicker';
import { JackpotTeaser } from '../components/JackpotTeaser';
import { FloatingGameButton } from '../components/FloatingGameButton';
import type { Campaign } from '@dabo/services';
import type { Merchant } from '@dabo/services';
import { countUnread } from '../lib/notificationsSeen';
import { walletNavigate } from '../lib/walletNav';
import { useSectionScroll } from '../lib/useSectionScroll';
import { useTranslation } from '../i18n/LanguageContext';
import { currentTierOf, nextTierOf } from '../lib/tiers';
import { SponsoredAdDetail } from '../components/SponsoredAdDetail';
import { metalSurface, MetalLayers, TIER_TEXT_SHADOW, tierProgressClass, tierProgressGlow } from '../lib/tierStyles';
import { isBadgeImage } from '../components/TierBadge';

/** Format a token balance: integers plain, decimals to one place (e.g. 1.5). */
function fmtTokens(v: number): string {
  return Number.isInteger(v) ? v.toLocaleString() : v.toFixed(1);
}

function daysUntil(dateStr: string | null): number {
  if (!dateStr) return 0;
  return Math.max(0, Math.ceil((new Date(dateStr).getTime() - Date.now()) / 86400000));
}

export function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useTranslation();
  const [sponsoredIndex, setSponsoredIndex] = useState(0);
  const [wallet, setWallet]           = useState<Wallet | null>(null);
  const [tiers, setTiers]             = useState<TierConfig[]>([]);
  const [campaigns, setCampaigns]     = useState<Campaign[]>([]);
  const [merchants, setMerchants]     = useState<Merchant[]>([]);
  const [streak, setStreak]           = useState<StreakStatus | null>(null);
  const [sponsoredAds, setSponsoredAds] = useState<SponsoredAd[]>([]);
  const [referralRewards, setReferralRewards] = useState<ReferralRewards | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [firstName, setFirstName] = useState('');
  const [detailAd, setDetailAd] = useState<SponsoredAd | null>(null);
  const [recentWins, setRecentWins] = useState<RecentWin[]>([]);
  const [winnablePrizes, setWinnablePrizes] = useState<WinnablePrize[]>([]);

  useEffect(() => {
    if (!user) return;
    getWallet(user.id).then(setWallet).catch(console.error);
    getTiers().then(setTiers).catch(console.error);
    void (async () => {
      try {
        const { data } = await supabase.from('users').select('first_name').eq('id', user.id).single();
        setFirstName((data as { first_name?: string } | null)?.first_name?.trim() ?? '');
      } catch { /* greeting falls back to no name */ }
    })();
    listActiveCampaigns().then(setCampaigns).catch(console.error);
    listMerchants().then(setMerchants).catch(console.error);
    getStreakStatus(user.id).then(setStreak).catch(console.error);
    listSponsoredAds().then(setSponsoredAds).catch(console.error);
    getReferralRewards().then(setReferralRewards).catch(console.error);
    getRecentWins(12).then(setRecentWins).catch(() => {});
    getWinnablePrizes(12).then(setWinnablePrizes).catch(() => {});
    // Unread notifications drive the animated bell (see lib/notificationsSeen).
    getUserNotifications(user.id, 50)
      .then((entries: NotificationEntry[]) => setUnreadCount(countUnread(entries, user.id)))
      .catch(console.error);
  }, [user]);

  const goToNotifications = () => {
    // Don't clear here — each tab clears its own unread when shown (NOTI-1).
    // The badge recomputes (per-tab sum) when Home re-mounts on return.
    setUnreadCount(0); // immediate visual feedback; recomputed on return
    navigate('/notifications');
  };

  const referralSummary = formatReferralReward(referralRewards) || '100 points';

  // Community "just won" feed for the activity ticker (anonymized, masked phone).
  const winItems: ActivityItem[] = useMemo(
    () => recentWins.map((w) => ({
      type: 'win' as const,
      user_mask: w.mask,
      message: t('ticker.justWon', { mask: w.mask, prize: w.label }),
    })),
    [recentWins, t],
  );

  // Deep-link scroll (e.g. ?section=daily-streak from the Notifications reminder).
  // Re-runs once the streak/ads have loaded so the target exists in the DOM.
  useSectionScroll([!!streak, sponsoredAds.length]);


  const greetingHour = new Date().getHours();
  const greeting = greetingHour < 12 ? t('home.greetingMorning') : greetingHour < 18 ? t('home.greetingAfternoon') : t('home.greetingEvening');

  // ── Sponsored ads carousel: auto-rotate + manual swipe/drag ─────────────────
  // Auto-advances every 5s. Pausing is gated by a ref (not state) so hovering,
  // touching or dragging the ad never re-creates the timer or triggers
  // re-renders — cheap on low-end devices. Manual swipe uses pointer events
  // (one API for mouse + touch) and moves the slide via a direct DOM transform
  // during the drag, again avoiding per-move React renders.
  const adCount = sponsoredAds.length;
  const adPausedRef   = useRef(false);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragStartXRef = useRef<number | null>(null);
  const slideRef      = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (adCount <= 1) return;
    const id = setInterval(() => {
      if (!adPausedRef.current) setSponsoredIndex((i) => (i + 1) % adCount);
    }, 5000);
    return () => clearInterval(id);
  }, [adCount]);

  // Clear any pending resume timer on unmount.
  useEffect(() => () => { if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current); }, []);

  const pauseAuto = () => {
    adPausedRef.current = true;
    if (resumeTimerRef.current) { clearTimeout(resumeTimerRef.current); resumeTimerRef.current = null; }
  };
  // Resume after a short delay so the carousel never "fights" the user.
  const scheduleResume = () => {
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => { adPausedRef.current = false; }, 2500);
  };
  const goToAd = (i: number) => setSponsoredIndex(((i % adCount) + adCount) % adCount);

  const onAdPointerDown = (e: React.PointerEvent) => {
    pauseAuto();
    dragStartXRef.current = e.clientX; // record for both swipe (multi) and tap-to-open
    if (adCount > 1 && slideRef.current) slideRef.current.style.transition = 'none';
  };
  const onAdPointerMove = (e: React.PointerEvent) => {
    if (dragStartXRef.current === null || !slideRef.current) return;
    const dx = e.clientX - dragStartXRef.current;
    slideRef.current.style.transform = `translateX(${dx * 0.5}px)`;
  };
  const endAdDrag = (e: React.PointerEvent) => {
    if (dragStartXRef.current === null) { scheduleResume(); return; }
    const dx = e.clientX - dragStartXRef.current;
    dragStartXRef.current = null;
    if (slideRef.current) {
      slideRef.current.style.transition = 'transform 200ms ease-out';
      slideRef.current.style.transform = 'translateX(0)';
    }
    if (dx <= -40) goToAd(sponsoredIndex + 1);
    else if (dx >= 40) goToAd(sponsoredIndex - 1);
    else if (Math.abs(dx) < 6) setDetailAd(sponsoredAds[sponsoredIndex % adCount] ?? null); // a tap → open detail
    scheduleResume();
  };

  const displayMerchants = merchants.length > 0 ? merchants.slice(0, 3) : [];

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA] pb-24">
        {/* Header — vibrant gradient hero with a soft glow, streak pill and an
            embedded premium tier card (matches the reference). Rounded bottom
            corners so it reads as a card, not a rigid band. */}
        <div className="relative overflow-hidden rounded-b-[28px] px-6 pt-8 pb-12 bg-gradient-to-br from-[#A24EF2] via-[#8215E8] to-[#5B0EA6]">
          {/* depth: layered radial glows + translucent orbs for a glossy finish */}
          <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(120% 85% at 8% -12%, rgba(255,255,255,0.28), rgba(255,255,255,0) 50%)' }} />
          <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(90% 70% at 100% 0%, rgba(206,110,244,0.35), rgba(206,110,244,0) 55%)' }} />
          <div className="absolute -top-12 -right-12 w-56 h-56 rounded-full bg-white/10 pointer-events-none" />
          <div className="absolute top-20 -left-12 w-40 h-40 rounded-full bg-[#FEBF46]/15 blur-2xl pointer-events-none" />

          {/* greeting + streak pill + bell */}
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-white text-[26px] font-extrabold drop-shadow-sm leading-tight">{greeting}{firstName ? `, ${firstName}` : ''}</h1>
              <p className="text-white/85 text-sm mt-1">{t('home.ready')}</p>
              {streak && (streak.current_streak ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1.5 bg-white/15 backdrop-blur-sm rounded-full px-3 py-1 mt-2.5">
                  <Flame className="w-3.5 h-3.5 text-[#FFC033]" />
                  <span className="text-white text-xs font-bold">{t('home.streakDays', { n: streak.current_streak })}</span>
                </span>
              )}
            </div>
            <button
              onClick={goToNotifications}
              aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
              className="relative flex-shrink-0 p-2.5 rounded-full bg-white shadow-sm active:scale-95 transition-transform"
            >
              <Bell className={`w-6 h-6 text-gray-700 ${unreadCount > 0 ? 'animate-bell' : ''}`} />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold leading-none ring-2 ring-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
          </div>

          {/* Embedded tier card — metallic surface, gold progress + multiplier */}
          {(() => {
            const stamps = wallet?.qualifyingStamps ?? 0;  // rolling 90-day stamps drive the tier
            const tier   = currentTierOf(stamps, tiers);
            const next   = nextTierOf(stamps, tiers);
            const start  = tier?.min_stamps ?? 0;
            const goal   = next?.min_stamps ?? start;
            const pct    = next && goal > start ? Math.min(100, Math.round(((stamps - start) / (goal - start)) * 100)) : 100;
            const remaining = next ? Math.max(0, goal - stamps) : 0;
            return (
              <button onClick={() => navigate('/tier')} className="relative z-10 block w-full text-left mt-3.5">
                <div className="relative rounded-3xl overflow-hidden p-3.5" style={metalSurface(tier?.slug)}>
                  <MetalLayers />
                  <div className="relative flex items-center gap-3.5" style={TIER_TEXT_SHADOW}>
                    <div className="flex-shrink-0 -my-1">
                      {tier && (isBadgeImage(tier.icon)
                        ? <img src={tier.icon} alt="" className="w-[60px] h-[60px] object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.35)]" />
                        : <span className="text-4xl leading-none drop-shadow">{tier?.icon}</span>)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-white/75 text-[10px] font-bold uppercase tracking-wider">{t('account.currentTier')}</p>
                          <p className="text-white text-lg font-extrabold leading-tight truncate">{tier?.name ?? '—'}</p>
                        </div>
                        {tier && (
                          <span className="flex items-center gap-1 bg-black/25 text-[#FFE08A] text-[11px] font-bold px-2.5 py-1 rounded-full flex-shrink-0">
                            <Zap className="w-3 h-3" /> ×{tier.token_multiplier} {t('wallet.tokens').toLowerCase()}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between mt-2.5 mb-1.5">
                        <span className="text-white/85 text-xs font-semibold">{t('wallet.stamps')}</span>
                        <span className="text-white text-xs font-bold">{next ? `${stamps} / ${goal}` : `${stamps}`}</span>
                      </div>
                      <div className="h-2 rounded-full bg-black/25 overflow-hidden">
                        <div className={`h-full rounded-full bg-gradient-to-r ${tierProgressClass(tier?.slug)} transition-all duration-500`} style={{ width: `${pct}%`, boxShadow: tierProgressGlow(tier?.slug) }} />
                      </div>
                      <p className="text-white/80 text-[11px] mt-1.5 truncate">
                        {next ? t('tier.moreStamps', { n: remaining, tier: next.name }) : t('tier.maxReached')}
                      </p>
                    </div>
                  </div>
                </div>
              </button>
            );
          })()}
        </div>

        {/* Wallet — compact balance card (Points = redeem, Tokens = play),
            overlapping the hero. z-20 so it paints above the relative hero. */}
        <div className="relative z-20 px-6 -mt-9">
          <div className="rounded-3xl bg-white p-3.5 grid grid-cols-2 divide-x divide-gray-100" style={{ boxShadow: '0 10px 28px rgba(91,14,166,0.12)' }}>
            <button onClick={() => walletNavigate(navigate, 'points')} className="flex items-center gap-3 pr-3 text-left active:opacity-70 transition-opacity">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FEBF46] to-[#F59E0B] flex items-center justify-center flex-shrink-0" style={{ boxShadow: '0 4px 12px rgba(245,158,11,0.30)' }}>
                <Coins className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-gray-900 font-extrabold text-2xl leading-none">{(wallet?.points ?? 0).toLocaleString()}</p>
                <p className="text-gray-500 text-xs mt-1.5">{t('wallet.points')}</p>
              </div>
            </button>
            <button onClick={() => walletNavigate(navigate, 'tokens')} className="flex items-center gap-3 pl-4 text-left active:opacity-70 transition-opacity">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center flex-shrink-0" style={{ boxShadow: '0 4px 12px rgba(130,21,232,0.30)' }}>
                <Zap className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-gray-900 font-extrabold text-2xl leading-none">{fmtTokens(wallet?.tokens ?? 0)}</p>
                <p className="text-gray-500 text-xs mt-1.5">{t('wallet.tokens')}</p>
              </div>
            </button>
          </div>
        </div>

        {/* Live win ticker — high up + vibrant so it actually hooks attention */}
        <div className="mt-4">
          <ActivityTicker activities={winItems.length ? winItems : undefined} variant="hot" />
        </div>

        {/* Sponsored Ads — featured placement directly under the wallet */}
        {sponsoredAds.length > 0 && (
          <div className="mt-6 px-6">
            {/* Sponsored label sits ABOVE the card. Position dots now live ON the
                image (industry-standard), so the header only carries the label. */}
            <div className="flex items-center gap-2 mb-3">
              {sponsoredAds[sponsoredIndex % sponsoredAds.length]?.logo_url && (
                <img
                  src={sponsoredAds[sponsoredIndex % sponsoredAds.length].logo_url!}
                  alt=""
                  className="w-6 h-6 rounded-full object-cover"
                />
              )}
              <span className="text-gray-500 text-xs font-semibold uppercase tracking-wide">{t('home.sponsored')}</span>
            </div>

            {/* Auto-rotating banner with manual swipe/drag. No overlay arrows so
                nothing covers the ad. Hover (desktop) and touch/drag pause the
                auto-rotate; it resumes a couple of seconds after interaction. */}
            <div
              className="relative select-none"
              style={{ touchAction: 'pan-y' }}
              onMouseEnter={pauseAuto}
              onMouseLeave={scheduleResume}
              onPointerDown={onAdPointerDown}
              onPointerMove={onAdPointerMove}
              onPointerUp={endAdDrag}
              onPointerCancel={endAdDrag}
            >
              <div ref={slideRef} key={sponsoredIndex} className="animate-in fade-in duration-500">
                {/* Shared SponsoredAdCard — identical rendering to the admin preview.
                    Tapping the card opens the detail sheet (handled by endAdDrag),
                    so the card's own CTA is non-interactive here. */}
                <SponsoredAdCard
                  ad={sponsoredAds[sponsoredIndex % sponsoredAds.length]}
                  variant="banner"
                  moreLabel={t('home.findOutMore')}
                  onMore={() => setDetailAd(sponsoredAds[sponsoredIndex % adCount] ?? null)}
                  dotCount={adCount}
                  activeDot={sponsoredIndex % adCount}
                  onDotClick={goToAd}
                />
              </div>
            </div>
          </div>
        )}

        {/* Sponsored ad detail sheet — opens when a sponsored ad is tapped */}
        <SponsoredAdDetail ad={detailAd} onClose={() => setDetailAd(null)} />

        {/* Gamification hook — games live in Mission; this teases + pulls. */}
        <JackpotTeaser prizes={winnablePrizes} />

        {/* Campaign Carousel */}
        {campaigns.length > 0 && (
          <div className="mt-6">
            <div className="px-6 mb-4 flex items-center justify-between">
              <h2 className="text-gray-900 text-xl font-bold">{t('home.activeCampaigns')}</h2>
              <button onClick={() => navigate('/campaigns')} className="text-[#8215E8] text-sm font-semibold">{t('common.viewAll')}</button>
            </div>
            <div className="flex gap-4 px-6 overflow-x-auto scrollbar-hide">
              {campaigns.slice(0, 4).map((c) => (
                <div key={c.id} className="min-w-[280px]">
                  <CampaignCard
                    title={c.title}
                    banner={c.banner_url ?? ''}
                    prize={c.prize?.name ?? 'Prize'}
                    daysRemaining={daysUntil(c.end_date)}
                    ticketsRequired={1}
                    providerName={c.merchant?.name ?? null}
                    providerLogo={c.merchant?.logo_url ?? null}
                    onClick={() => navigate(`/campaigns/${c.id}`)}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Partners */}
        <div className="mt-8">
          <div className="px-6 mb-4 flex items-center justify-between">
            <h2 className="text-gray-900 text-xl font-bold">{t('home.ourPartners')}</h2>
            <button className="text-[#8215E8] text-sm font-semibold" onClick={() => navigate('/partners')}>{t('common.viewAll')}</button>
          </div>
          <div className="px-6 space-y-3">
            {(displayMerchants.length > 0 ? displayMerchants : [
              { id: 'p1', name: 'Coffee Bean & Tea', address: '123 Main St, Downtown', phone: null, logo_url: null, description: null, website: null, is_active: true },
              { id: 'p2', name: 'Pizza Hut',         address: '456 Oak Ave, Midtown',  phone: null, logo_url: null, description: null, website: null, is_active: true },
            ]).map((partner) => (
              <button
                key={partner.id}
                onClick={() => navigate(`/partners/${partner.id}`)}
                className="w-full flex items-center gap-3 p-4 rounded-2xl bg-white border border-gray-200 shadow-sm text-left hover:border-[#8215E8]/40 hover:shadow-md active:scale-[0.99] transition-all"
              >
                {partner.logo_url ? (
                  <img src={partner.logo_url} alt={partner.name} className="w-12 h-12 rounded-xl object-cover flex-shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center flex-shrink-0">
                    <span className="text-white font-bold text-lg">{partner.name.charAt(0)}</span>
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <h4 className="text-gray-900 font-semibold truncate">{partner.name}</h4>
                  {partner.address && (
                    <div className="flex items-center gap-1 text-gray-500 text-xs mt-0.5">
                      <MapPin className="w-3 h-3 flex-shrink-0" />
                      <span className="truncate">{partner.address}</span>
                    </div>
                  )}
                </div>
                <ChevronRight className="w-4 h-4 text-gray-400 flex-shrink-0" />
              </button>
            ))}
          </div>
        </div>

        {/* Refer & Earn — distinctive vibrant card so it stands out from the
            white partner rows (people were missing it before). */}
        <div className="mt-7 px-6 pb-8">
          <button
            onClick={() => navigate('/referral')}
            className="relative w-full overflow-hidden rounded-3xl p-5 text-left active:scale-[0.99] transition-transform"
            style={{ background: 'linear-gradient(120deg, #8215E8 0%, #6E14C4 55%, #CE6EF4 130%)', boxShadow: '0 12px 28px rgba(130,21,232,0.30)' }}
          >
            {/* decorative gift glow */}
            <div className="absolute -top-8 -right-6 w-32 h-32 rounded-full bg-[#FFC033]/25 blur-2xl pointer-events-none" />
            <div className="absolute -bottom-10 -left-4 w-28 h-28 rounded-full bg-white/10 pointer-events-none" />
            <div className="relative flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center flex-shrink-0 ring-1 ring-white/30 overflow-hidden">
                <img src="/mascot/referral.png" alt="" className="w-10 h-10 object-contain" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white font-extrabold text-base leading-tight">{t('home.inviteFriends')}</p>
                <p className="text-white/85 text-xs mt-0.5 truncate">{t('home.inviteSub', { reward: referralSummary })}</p>
              </div>
              <span className="bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white text-sm font-extrabold px-5 py-2.5 rounded-full flex-shrink-0 shadow-md">{t('home.invite')}</span>
            </div>
          </button>
        </div>
      </div>
      <FloatingGameButton />
    </PWAWrapper>
  );
}
