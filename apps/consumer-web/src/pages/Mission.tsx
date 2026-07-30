import { CampaignCard } from '@dabo/ui';
import { PWAWrapper } from '../components/PWAWrapper';
import {
  Trophy, Loader2, Megaphone, ChevronRight, Target, Flame, CalendarDays, Star,
  Play, Gamepad2, Zap, Ticket,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { listActiveMissions, getUserMissionProgress, getUserConditionProgress, listActiveCampaigns, getWallet, getMissionCompletedToday, backfillMissionProgress } from '@dabo/services';
import type { Mission as MissionT, MissionProgress, MissionConditionProgress, Campaign, Wallet } from '@dabo/services';
import { useSectionScroll } from '../lib/useSectionScroll';
import { walletNavigate } from '../lib/walletNav';
import { useTranslation } from '../i18n/LanguageContext';
import { ActivityTicker, type ActivityItem } from '../components/ActivityTicker';
import { getRecentWins, type RecentWin } from '@dabo/services';
import { useMemo } from 'react';
import { CompositeMissionCard, LegacyMissionCard } from '../components/MissionCards';
import { bucketMissions, CATEGORY_ORDER, CATEGORY_META, type MissionCategory } from '../lib/missionBuckets';
import { RewardGuideButton } from '../components/RewardEcosystemSheet';
import { CHECKIN_ENABLED, isPartnerVisitMission } from '../config/features';
import { DailyStreakCard } from '../components/DailyStreakCard';

function daysUntil(dateStr: string | null): number {
  if (!dateStr) return 0;
  return Math.max(0, Math.ceil((new Date(dateStr).getTime() - Date.now()) / 86400000));
}

const CATEGORY_ICON: Record<MissionCategory, React.ElementType> = {
  campaign: Target,
  daily:    Flame,
  weekly:   CalendarDays,
  special:  Star,
};

/** Horizontal carousel wrapper — identical alignment everywhere (UAT-3). */
function HCarousel({ children }: { children: React.ReactNode }) {
  // scroll-pl-6 makes snap-start respect the px-6 gutter so the first card lines
  // up with the section header instead of hugging the screen edge (UAT-1).
  return (
    <div className="flex gap-4 px-6 scroll-pl-6 overflow-x-auto scrollbar-hide snap-x snap-mandatory pb-1">
      {children}
    </div>
  );
}

/** Premium section header: icon + title + count + View All. */
function SectionHeader({ icon: Icon, color, title, count, onViewAll }: {
  icon: React.ElementType; color: string; title: string; count: number; onViewAll?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="px-6 flex items-center justify-between mb-3">
      <h2 className="text-gray-900 text-lg font-bold flex items-center gap-2">
        <span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${color}1F` }}>
          <Icon className="w-4 h-4" style={{ color }} />
        </span>
        {title}
        <span className="text-gray-400 text-sm font-semibold">({count})</span>
      </h2>
      {onViewAll && (
        <button onClick={onViewAll} className="text-[#8215E8] text-sm font-semibold flex items-center gap-1">
          {t('common.viewAll')} <ChevronRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}


/** Smooth-scroll to a section id, accounting for the desktop phone-frame container. */
function scrollToSection(id: string) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}


export function Mission() {
  const navigate = useNavigate();
  const { user }  = useAuth();
  const { t }     = useTranslation();
  const [wallet,        setWallet]        = useState<Wallet | null>(null);
  const [missions,      setMissions]      = useState<MissionT[]>([]);
  const [progress,      setProgress]      = useState<MissionProgress[]>([]);
  const [condProgress,  setCondProgress]  = useState<MissionConditionProgress[]>([]);
  const [campaigns,     setCampaigns]     = useState<Campaign[]>([]);
  const [completedToday, setCompletedToday] = useState(0);
  const [recentWins,    setRecentWins]    = useState<RecentWin[]>([]);
  const [loading,       setLoading]       = useState(true);

  useEffect(() => { getRecentWins(12).then(setRecentWins).catch(() => {}); }, []);
  const winItems: ActivityItem[] = useMemo(
    () => recentWins.map((w) => ({ type: 'win' as const, user_mask: w.mask, message: t('ticker.justWon', { mask: w.mask, prize: w.label }) })),
    [recentWins, t],
  );

  const loadData = useCallback(() => {
    if (!user) return;
    // Phase 1: fetch everything in parallel, show UI
    Promise.all([
      getWallet(user.id).then(setWallet),
      listActiveMissions().then((ms) =>
        setMissions(CHECKIN_ENABLED ? ms : ms.filter((m) => !isPartnerVisitMission(m)))),
      getUserMissionProgress(user.id).then(setProgress),
      getUserConditionProgress(user.id).then(setCondProgress),
      listActiveCampaigns().then(setCampaigns),
      getMissionCompletedToday(user.id).then(setCompletedToday),
    ]).then(() => {
      // Phase 2: backfill progress for any newly-created missions the user
      // already qualifies for, then refresh progress + stats silently.
      backfillMissionProgress(user.id).then(() =>
        Promise.all([
          getUserMissionProgress(user.id).then(setProgress),
          getUserConditionProgress(user.id).then(setCondProgress),
          getMissionCompletedToday(user.id).then(setCompletedToday),
        ])
      );
    }).finally(() => setLoading(false));
  }, [user]);

  useEffect(() => { loadData(); }, [loadData]);

  // Tokens tile deep-links here with ?section=games → smooth scroll to the hub.
  useSectionScroll([loading]);

  // Refresh whenever the tab becomes visible again (e.g. after spinning in Game page)
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') loadData(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [loadData]);

  const progressOf = (missionId: string) => progress.find((p) => p.mission_id === missionId);
  const condOf     = (missionId: string) => condProgress.filter((cp) => cp.mission_id === missionId);

  const buckets = bucketMissions(missions);

  // ── Progress summary stats (UAT-5) ──────────────────────────────────────
  // completedToday comes from analytics (mission_complete events) so it
  // correctly counts repeatable missions whose progress row is deleted on reset.
  const dailyDone      = completedToday;
  const dailyTotal     = missions.length;
  const activeCount    = missions.length;
  const campaignCount  = buckets.campaign.length;
  const completedCount = completedToday;

  /** Render a single mission as a fixed-width carousel item. */
  const missionItem = (m: MissionT, showTime?: boolean) => (
    <div key={m.id} className="snap-start shrink-0 w-[280px]">
      {m.conditions.length > 0
        ? <CompositeMissionCard mission={m} condProgress={condOf(m.id)} />
        : <LegacyMissionCard mission={m} progress={progressOf(m.id)} showTime={showTime} />}
    </div>
  );

  const hasAnything = missions.length > 0 || campaigns.length > 0;

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA] pb-24">
        {/* Header — branded gradient hero (consistent with Home / Account) */}
        <div className="relative overflow-hidden rounded-b-[28px] px-6 pt-12 pb-16 bg-gradient-to-br from-[#A24EF2] via-[#8215E8] to-[#5B0EA6]">
          <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(120% 85% at 8% -12%, rgba(255,255,255,0.28), rgba(255,255,255,0) 50%)' }} />
          <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(90% 70% at 100% 0%, rgba(206,110,244,0.35), rgba(206,110,244,0) 55%)' }} />
          <div className="absolute -top-12 -right-12 w-56 h-56 rounded-full bg-white/10 pointer-events-none" />
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-white text-3xl font-extrabold drop-shadow-sm leading-tight">{t('mission.title')}</h1>
              <p className="text-white/85 text-sm mt-1">{t('mission.subtitle')}</p>
            </div>
            <RewardGuideButton variant="chipLight" className="flex-shrink-0" />
          </div>
        </div>

        {/* Tokens (for games) + Tickets (for campaigns) — overlaps the hero */}
        <div className="relative z-20 px-6 -mt-9">
          <div className="rounded-3xl bg-white p-3.5 grid grid-cols-2 divide-x divide-gray-100" style={{ boxShadow: '0 10px 28px rgba(91,14,166,0.12)' }}>
            <button onClick={() => walletNavigate(navigate, 'tokens')} className="flex items-center gap-3 pr-3 text-left active:opacity-70 transition-opacity">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center flex-shrink-0" style={{ boxShadow: '0 4px 12px rgba(130,21,232,0.30)' }}>
                <Zap className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-gray-900 font-extrabold text-2xl leading-none">{Number.isInteger(wallet?.tokens ?? 0) ? (wallet?.tokens ?? 0).toLocaleString() : (wallet?.tokens ?? 0).toFixed(1)}</p>
                <p className="text-gray-500 text-xs mt-1.5">{t('wallet.tokens')}</p>
              </div>
            </button>
            <button onClick={() => walletNavigate(navigate, 'tickets')} className="flex items-center gap-3 pl-4 text-left active:opacity-70 transition-opacity">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FC6868] to-[#DC2626] flex items-center justify-center flex-shrink-0" style={{ boxShadow: '0 4px 12px rgba(220,38,38,0.25)' }}>
                <Ticket className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-gray-900 font-extrabold text-2xl leading-none">{(wallet?.tickets ?? 0).toLocaleString()}</p>
                <p className="text-gray-500 text-xs mt-1.5">{t('wallet.tickets')}</p>
              </div>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
        ) : (
          <>
            {/* Live Activity — full-bleed marquee at the very top of the feed */}
            <div className="mt-5">
              <ActivityTicker activities={winItems.length ? winItems : undefined} />
            </div>

            {/* Daily streak — surfaced near the top alongside Games */}
            <div id="daily-streak" className="scroll-mt-4"><DailyStreakCard className="px-6 mt-5" /></div>

            {/* Games hub — lightweight daily engagement, surfaced early (UAT-1 r4).
                Keeps id=games as the Tokens-tile deep-link target. */}
            <div id="games" className="px-6 mt-6 scroll-mt-4">
              <h2 className="text-gray-900 text-lg font-bold mb-3 flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-[#8215E8]/15 flex items-center justify-center">
                  <Trophy className="w-4 h-4 text-[#8215E8]" />
                </span>
                {t('mission.games')}
              </h2>
              {/* #4: reads unmistakably as a playable game — GAME badge, energetic
                  gradient, animated PLAY NOW CTA, game icon. */}
              <div
                onClick={() => navigate('/game')}
                className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#8215E8] via-[#6E14C4] to-[#5B0EA6] p-4 cursor-pointer shadow-lg active:scale-[0.99] transition-transform"
              >
                {/* decorative glow */}
                <div className="absolute -top-10 -right-8 w-40 h-40 rounded-full bg-white/10 pointer-events-none" />
                <div className="absolute -bottom-12 -left-6 w-36 h-36 rounded-full bg-[#FEBF46]/15 pointer-events-none" />
                {/* GAME badge */}
                <span className="absolute top-3 right-3 bg-[#FEBF46] text-[#5B0EA6] text-[10px] font-extrabold px-2 py-0.5 rounded-full tracking-widest">
                  {t('mission.gameTag')}
                </span>
                <div className="relative flex items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <h3 className="text-white font-extrabold text-xl">{t('mission.spinWin')}</h3>
                    <p className="text-white/85 text-sm mt-0.5">{t('mission.tryLuck')}</p>
                    <div className="mt-3 flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 bg-white text-[#5B0EA6] font-extrabold text-sm px-4 py-2 rounded-full shadow-md animate-pulse">
                        <Play className="w-4 h-4" fill="currentColor" /> {t('mission.playNow')}
                      </span>
                      <span className="text-white/80 text-xs font-semibold">{t('mission.cost')}</span>
                    </div>
                  </div>
                  <div className="w-16 h-16 rounded-2xl bg-white/15 flex items-center justify-center flex-shrink-0 rotate-6">
                    <Gamepad2 className="w-9 h-9 text-[#FEBF46]" />
                  </div>
                </div>
              </div>
            </div>

            {/* Today's progress — one focused card (primary metric + a thin bar). */}
            <div className="px-6 mt-5">
              {(() => {
                const pct = dailyTotal > 0 ? Math.min(100, Math.round((dailyDone / dailyTotal) * 100)) : 0;
                return (
                  <div className="rounded-3xl bg-white border border-gray-100 p-4 shadow-sm">
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-gray-900 font-bold text-sm">{t('mission.completedToday')}</span>
                      <span className="text-gray-900 font-extrabold text-sm">{dailyDone}<span className="text-gray-400"> / {dailyTotal}</span></span>
                    </div>
                    <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] transition-all duration-500" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-3 flex items-center gap-4 text-xs text-gray-500">
                      <button onClick={() => scrollToSection('sec-campaign')} className="active:scale-95 transition-transform">
                        <span className="font-extrabold text-gray-900">{activeCount}</span> {t('mission.activeMissions')}
                      </button>
                      <span className="text-gray-200">|</span>
                      <button onClick={() => scrollToSection('sec-campaign')} className="active:scale-95 transition-transform">
                        <span className="font-extrabold text-gray-900">{campaignCount}</span> {t('mission.campaignMissions')}
                      </button>
                      <span className="text-gray-200">|</span>
                      <button onClick={() => scrollToSection('sec-daily')} className="active:scale-95 transition-transform">
                        <span className="font-extrabold text-gray-900">{completedCount}</span> {t('mission.missionsFinished')}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Featured: Active Campaigns carousel (drives ticket spend) */}
            {campaigns.length > 0 && (
              <div className="mt-6">
                <SectionHeader
                  icon={Megaphone} color="#52B4F7"
                  title={t('mission.activeCampaigns')} count={campaigns.length}
                  onViewAll={() => navigate('/campaigns')}
                />
                <HCarousel>
                  {campaigns.slice(0, 8).map((c) => (
                    <div key={c.id} className="snap-start shrink-0 w-[280px]">
                      <CampaignCard
                        compact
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
                </HCarousel>
              </div>
            )}

            {/* Mission categories — Campaign → Daily → Weekly → Special (UAT-4/7) */}
            {CATEGORY_ORDER.map((cat) => {
              const list = buckets[cat];
              if (list.length === 0) return null;
              const meta = CATEGORY_META[cat];
              const showTime = cat === 'daily' || cat === 'weekly';
              return (
                <div key={cat} id={`sec-${cat}`} className="mt-6 scroll-mt-4">
                  <SectionHeader
                    icon={CATEGORY_ICON[cat]} color={meta.color}
                    title={t(meta.labelKey)} count={list.length}
                    onViewAll={list.length > 1 ? () => navigate(`/missions/${cat}`) : undefined}
                  />
                  <HCarousel>
                    {list.slice(0, 8).map((m) => missionItem(m, showTime))}
                  </HCarousel>
                </div>
              );
            })}

            {!hasAnything && (
              <div className="px-6 py-12 text-center text-gray-500">{t('mission.noMissions')}</div>
            )}

            <div className="pb-4" />
          </>
        )}
      </div>
    </PWAWrapper>
  );
}
