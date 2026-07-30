import { PWAWrapper } from '../components/PWAWrapper';
import { Gift, Lock, Loader2, ChevronRight, X, CheckCircle2, RefreshCw, Coins } from 'lucide-react';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { getWallet, getUserNotifications, listRewardCatalog, getUserRedemptions, getTiers } from '@dabo/services';
import { RewardDetailSheet, RewardProviderChip } from '../components/RewardDetailSheet';
import { UseRewardSheet } from '../components/UseRewardSheet';
import type { Wallet, NotificationEntry, RewardCatalogItem, RedemptionEntry, TierConfig } from '@dabo/services';
import { walletNavigate } from '../lib/walletNav';
import { formatDate, formatTime } from '../lib/datetime';
import { isBadgeImage } from '../components/TierBadge';
import { metalSurface, MetalLayers, TIER_TEXT_SHADOW } from '../lib/tierStyles';
import { ReferralActivityRow } from '../components/ReferralActivityRow';
import { RewardGuideButton } from '../components/RewardEcosystemSheet';


/** Highest tier whose min_stamps threshold the user has reached. */
function currentTierOf(stamps: number, tiers: TierConfig[]): TierConfig | null {
  if (!tiers.length) return null;
  for (let i = tiers.length - 1; i >= 0; i--) if (stamps >= tiers[i].min_stamps) return tiers[i];
  return tiers[0];
}

/** Lowest tier the user has NOT yet reached (null if already at the top tier). */
function nextTierOf(stamps: number, tiers: TierConfig[]): TierConfig | null {
  for (const tier of tiers) if (stamps < tier.min_stamps) return tier;
  return null;
}
import { useSectionScroll } from '../lib/useSectionScroll';
import { useTranslation } from '../i18n/LanguageContext';
import { RewardChips } from '../components/RewardChips';
import { fmtSigned, unitLabel } from '../lib/amount';
import { categoryLabel } from '../lib/category';

type TFn = (key: string, vars?: Record<string, string | number>) => string;

function notifLabel(entry: NotificationEntry, t: TFn): { action: string; amount: string } {
  switch (entry.event_type) {
    case 'qr_claim':
    case 'claim': {
      const meta = entry.metadata as { tokens_earned?: number; stamps_earned?: number; points_earned?: number; tickets_earned?: number };
      const tk = Number(meta.tokens_earned ?? 1);
      const s = Number(meta.stamps_earned ?? 1);
      const pts = Number(meta.points_earned ?? 0);
      const tks = Number(meta.tickets_earned ?? 0);
      const parts = [
        fmtSigned(t, 'tokens', Number.isInteger(tk) ? tk : Number(tk.toFixed(1))),
        fmtSigned(t, 'stamps', s),
      ];
      if (pts > 0) parts.push(fmtSigned(t, 'points', pts));
      if (tks > 0) parts.push(fmtSigned(t, 'tickets', tks));
      return { action: t('activity.qrScanned'), amount: parts.join(' · ') };
    }
    case 'daily_claim': {
      const meta = entry.metadata as { tokens_earned?: number; streak_day?: number };
      const tk = meta.tokens_earned ?? 1;
      const day = meta.streak_day ? ` · ${t('activity.day')} ${meta.streak_day}` : '';
      return { action: `${t('activity.dailyTokenClaimed')}${day}`, amount: fmtSigned(t, 'tokens', tk) };
    }
    case 'spin': {
      const meta = entry.metadata as { reward_type?: string; reward_amount?: number; segment?: string };
      const label = meta.segment ?? meta.reward_type ?? t('activity.prize');
      const amt = meta.reward_amount != null ? fmtSigned(t, meta.reward_type ?? 'tokens', meta.reward_amount) : label;
      return { action: t('activity.spinWin'), amount: amt };
    }
    case 'campaign_entry': {
      const meta = entry.metadata as { tickets_used?: number; campaign_title?: string };
      const tickets = meta.tickets_used ?? 1;
      const label = meta.campaign_title ? `${t('activity.campaign')} · ${meta.campaign_title}` : t('activity.campaignEntered');
      return { action: label, amount: fmtSigned(t, 'tickets', tickets, true) };
    }
    case 'mission_complete':
    case 'mission': {
      const meta = entry.metadata as { reward_amount?: number; reward_type?: string };
      const amt  = meta.reward_amount ?? '?';
      const type = meta.reward_type ?? 'points';
      return { action: t('activity.missionCompleted'), amount: typeof amt === 'number' ? fmtSigned(t, type, amt) : `+${amt} ${unitLabel(t, type)}` };
    }
    case 'reward_redemption': {
      const meta = entry.metadata as { reward_name?: string; points_spent?: number };
      const name   = meta.reward_name ?? t('common.prize');
      const points = meta.points_spent ?? 0;
      return { action: `${t('activity.redeemed')} · ${name}`, amount: points > 0 ? fmtSigned(t, 'points', points, true) : '' };
    }
    case 'referral': {
      const m = entry.metadata as ReferralMeta;
      const amount = fmtReferralRewards(m, t);
      if (m.role === 'referee') {
        return { action: m.referrer_first_name ? `${t('activity.welcomeBonus')} · ${t('activity.joinedVia')} ${m.referrer_first_name}` : t('activity.welcomeBonus'), amount };
      }
      const who = m.referred_first_name
        ? `${m.referred_first_name}${m.referred_phone_masked ? ` (${m.referred_phone_masked})` : ''} ${t('activity.joined')}`
        : t('activity.friendJoined');
      return { action: who, amount };
    }
    case 'partner_visit': {
      const meta = entry.metadata as { merchant_name?: string };
      const merchant = meta.merchant_name ? String(meta.merchant_name) : t('activity.campaign');
      return { action: t('activity.checkedInAt', { merchant }), amount: '' };
    }
    case 'merchant_game_play': {
      const meta = entry.metadata as { game_title?: string; prize_type?: string; prize_amount?: number; prize_label?: string };
      const title = meta.game_title ? String(meta.game_title) : t('activity.gamePlay');
      const ptype = meta.prize_type ?? 'none';
      const amt   = Number(meta.prize_amount ?? 0);
      const label = meta.prize_label ?? '';
      const amount =
        ptype === 'voucher' ? `🎁 ${label || t('activity.voucherWon')}` :
        ptype === 'none'    ? t('activity.noReward') :
        amt > 0             ? fmtSigned(t, ptype, amt) : label;
      return { action: `${title}${label && ptype !== 'voucher' ? ` · ${label}` : ''}`, amount };
    }
    default:         return { action: entry.event_type,    amount: '' };
  }
}

interface ReferralMeta {
  role?: 'referrer' | 'referee';
  referred_first_name?: string;
  referred_phone_masked?: string;
  referrer_first_name?: string;
  referrer_phone_masked?: string;
  points?: number; tokens?: number; tickets?: number; stamps?: number;
}

// Build a "+100 Points · +1 Ticket" style summary from actual reward amounts.
export function fmtReferralRewards(m: ReferralMeta, t: TFn): string {
  const parts: string[] = [];
  if (m.points)  parts.push(fmtSigned(t, 'points', m.points));
  if (m.tokens)  parts.push(fmtSigned(t, 'tokens', m.tokens));
  if (m.tickets) parts.push(fmtSigned(t, 'tickets', m.tickets));
  if (m.stamps)  parts.push(fmtSigned(t, 'stamps', m.stamps));
  return parts.join(' · ');
}

const CATEGORY_COLORS: Record<string, string> = {
  voucher:    'from-[#FEBF46] to-[#F59E0B]',
  cash:       'from-[#4ADE80] to-[#16A34A]',
  gift:       'from-[#8215E8] to-[#5B0EA6]',
  experience: 'from-[#FC6868] to-[#DC2626]',
};

type RewardsTab    = 'active' | 'used' | 'expired';
type MainTab       = 'rewards' | 'my-rewards';

export function Rewards() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useTranslation();
  const statusLabel = (st: string) => t(st === 'active' ? 'rewards.statusActive' : st === 'used' ? 'rewards.statusUsed' : 'rewards.statusExpired');
  const [wallet, setWallet]         = useState<Wallet | null>(null);
  const [tiers, setTiers]           = useState<TierConfig[]>([]);
  const [activity, setActivity]     = useState<NotificationEntry[]>([]);
  const [catalog, setCatalog]               = useState<RewardCatalogItem[]>([]);
  const [redemptions, setRedemptions]       = useState<RedemptionEntry[]>([]);
  const [mainTab, setMainTab]               = useState<MainTab>('rewards');
  const [rewardsTab, setRewardsTab]         = useState<RewardsTab>('active');
  const [loading, setLoading]               = useState(true);
  const [redemptionsError, setRedemptionsError] = useState<string | null>(null);
  const [refreshingRedemptions, setRefreshingRedemptions] = useState(false);

  // Selected reward → opens the shared RewardDetailSheet
  const [redeemModal, setRedeemModal]   = useState<RewardCatalogItem | null>(null);

  // Redeemed-reward detail modal (tap a My Rewards card)
  const [detailRedemption, setDetailRedemption] = useState<RedemptionEntry | null>(null);
  const [useNowFor, setUseNowFor] = useState<RedemptionEntry | null>(null);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      getWallet(user.id).then(setWallet),
      getTiers().then(setTiers).catch(() => null),
      getUserNotifications(user.id, 5).then(setActivity),
      listRewardCatalog().then(setCatalog),
      getUserRedemptions(user.id)
        .then((data) => { setRedemptions(data); setRedemptionsError(null); })
        .catch((err) => {
          console.error('getUserRedemptions failed:', err);
          setRedemptionsError(err?.message ?? 'Could not load rewards history.');
        }),
    ]).finally(() => setLoading(false));
  }, [user]);

  // Points tile deep-links here with ?section=reward-catalog → smooth scroll.
  useSectionScroll([!loading, mainTab]);

  // Refresh wallet + catalog + redemptions after a successful redeem (the sheet
  // handles the redeem call + result UI itself).
  const onRedeemed = () => {
    if (!user) return;
    getWallet(user.id).then(setWallet).catch(() => null);
    listRewardCatalog().then(setCatalog).catch(() => null);
    getUserRedemptions(user.id).then(setRedemptions).catch((err) => console.warn('getUserRedemptions failed:', err));
  };

  const filteredRedemptions = redemptions.filter((r) => r.status === rewardsTab);

  const refreshRedemptions = async () => {
    if (!user) return;
    setRefreshingRedemptions(true);
    setRedemptionsError(null);
    try {
      const data = await getUserRedemptions(user.id);
      setRedemptions(data);
    } catch (err) {
      console.error('refreshRedemptions failed:', err);
      setRedemptionsError((err as { message?: string })?.message ?? 'Could not load rewards history.');
    } finally {
      setRefreshingRedemptions(false);
    }
  };

  return (
    <PWAWrapper>
    <div className="min-h-screen bg-[#F8F9FA] pb-24">
      {/* Header */}
      <div className="px-6 pt-12 pb-2 flex items-center justify-between gap-3">
        <h1 className="text-gray-900 text-3xl font-bold">{t('rewards.title')}</h1>
        <RewardGuideButton variant="chip" />
      </div>

      {/* Top-level tabs */}
      <div className="px-6 pt-3 pb-0">
        <div className="flex bg-gray-100 rounded-2xl p-1">
          {(['rewards', 'my-rewards'] as MainTab[]).map((tab) => (
            <button
              key={tab}
              onClick={() => setMainTab(tab)}
              className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all capitalize ${
                mainTab === tab ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
              }`}
            >
              {tab === 'rewards' ? t('rewards.tabRewards') : t('rewards.tabMyRewards')}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
      ) : (
        <>
          {mainTab === 'rewards' ? (
            <div className="mt-4">
              {/* ── Stats row (REWARD-2): large Tier Progress tile + Points tile ── */}
              <div className="px-6 mb-6">
                <div className="grid grid-cols-3 gap-3 items-stretch">
                  {/* Tier Progress tile — horizontal: prominent badge + tier name, stamps, progress, remaining */}
                  {(() => {
                    const stamps = wallet?.qualifyingStamps ?? 0;  // rolling 90-day stamps drive the tier
                    const tier   = currentTierOf(stamps, tiers);
                    const next   = nextTierOf(stamps, tiers);
                    const start  = tier?.min_stamps ?? 0;
                    const goal   = next?.min_stamps ?? start;
                    const pct    = next && goal > start ? Math.min(100, Math.round(((stamps - start) / (goal - start)) * 100)) : 100;
                    const remaining = next ? Math.max(0, goal - stamps) : 0;
                    return (
                      <button onClick={() => navigate('/tier')} className="col-span-2 text-left">
                        {/* Premium metallic finish — shared tier system (no dark overlay) */}
                        <div className="relative h-full rounded-2xl overflow-hidden p-3.5 flex items-center gap-3" style={metalSurface(tier?.slug)}>
                          <MetalLayers />
                          {/* LEFT: prominent Dabo tier badge */}
                          <div className="relative flex-shrink-0">
                            {tier && (isBadgeImage(tier.icon)
                              ? <img src={tier.icon} alt="" className="w-16 h-16 object-contain drop-shadow-lg" />
                              : <span className="text-5xl leading-none drop-shadow">{tier?.icon}</span>)}
                          </div>
                          {/* RIGHT: tier name + stamp count + progress + remaining */}
                          <div className="relative flex-1 min-w-0" style={TIER_TEXT_SHADOW}>
                            <p className="text-white text-lg font-bold leading-tight truncate">{tier?.name ?? '—'}</p>
                            <p className="text-white/90 text-xs font-medium mt-0.5">
                              {next ? `${stamps} / ${goal} ${t('wallet.stamps')}` : `${stamps} ${t('wallet.stamps')}`}
                            </p>
                            <div className="mt-2 h-2 w-full rounded-full bg-black/20 overflow-hidden">
                              <div className="h-full rounded-full bg-white transition-all duration-500" style={{ width: `${pct}%`, boxShadow: '0 0 6px rgba(255,255,255,0.6)' }} />
                            </div>
                            <p className="text-white/90 text-[11px] mt-1.5 truncate">
                              {next ? t('tier.moreStamps', { n: remaining, tier: next.name }) : t('tier.maxReached')}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })()}

                  {/* Points tile (kept; stretched to align with the tier tile) */}
                  <button onClick={() => walletNavigate(navigate, 'points')} className="text-left">
                    <div
                      className="h-full rounded-2xl bg-gradient-to-br from-[#FFF7E6] to-[#FFF0D9] p-3 flex flex-col items-center justify-center text-center gap-1.5"
                      style={{ boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)' }}
                    >
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#FEBF46] to-[#F59E0B] flex items-center justify-center">
                        <Coins className="w-5 h-5 text-white" />
                      </div>
                      <p className="text-[#CC9A3C] font-bold text-xl leading-none">{(wallet?.points ?? 0).toLocaleString()}</p>
                      <p className="text-gray-600 text-[11px] leading-none">{t('wallet.points')}</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* ── Reward Catalog — the page's highlight, surfaced first ── */}
              <div id="reward-catalog" className="px-6 pb-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-gray-900 text-lg font-bold">{t('rewards.rewardCatalog')}</h2>
                  {catalog.length > 4 && (
                    <button
                      onClick={() => navigate('/rewards/catalog')}
                      className="text-[#8215E8] text-sm font-semibold flex items-center gap-1"
                    >
                      {t('common.viewAll')}
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {catalog.length === 0 ? (
                  <div className="text-center py-8 text-gray-400">{t('rewards.noRewards')}</div>
                ) : (
                  <div className="grid grid-cols-2 gap-3.5">
                    {catalog.slice(0, 4).map((reward) => {
                      const canAfford = (wallet?.points ?? 0) >= reward.points_required;
                      const inStock   = reward.stock_remaining > 0;
                      const gradientClass = CATEGORY_COLORS[reward.category] ?? 'from-[#FEBF46] to-[#F59E0B]';
                      return (
                        <button key={reward.id}
                          onClick={() => setRedeemModal(reward)}
                          disabled={!inStock}
                          className={`group relative rounded-3xl overflow-hidden bg-white border border-gray-200/80 text-left w-full shadow-sm transition-all ${inStock ? 'hover:shadow-lg hover:border-[#8215E8]/30 active:scale-[0.98]' : 'opacity-70 cursor-not-allowed'}`}
                        >
                          {/* HERO IMAGE (~62% of card) */}
                          <div className={`relative w-full aspect-[4/3] bg-gradient-to-br ${gradientClass} flex items-center justify-center`}>
                            {reward.image_url
                              ? <img src={reward.image_url} alt={reward.name} loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                              : <Gift className="w-10 h-10 text-white/90" />}
                            {!inStock
                              ? <span className="absolute top-2 right-2 bg-black/70 text-white text-[10px] px-2 py-0.5 rounded-full font-bold">{t('rewards.out')}</span>
                              : !canAfford && <span className="absolute top-2 right-2 bg-white/90 text-gray-500 rounded-full p-1"><Lock className="w-3 h-3" /></span>}
                          </div>
                          {/* BODY (no description — shown in the detail view) */}
                          <div className="p-3">
                            <h3 className="text-gray-900 font-bold text-sm leading-tight line-clamp-1">{reward.name}</h3>
                            <div className="flex items-center justify-between mt-2">
                              {reward.points_required > 0 ? (
                                <span className="inline-flex items-baseline gap-1">
                                  <span className={`text-base font-extrabold ${canAfford ? 'text-[#F59E0B]' : 'text-gray-400'}`}>{reward.points_required.toLocaleString()}</span>
                                  <span className="text-gray-400 text-[10px] font-semibold">pts</span>
                                </span>
                              ) : (
                                <span className="text-base font-extrabold text-[#16A34A]">{t('rewards.free')}</span>
                              )}
                              {inStock && <span className="text-gray-400 text-[10px]">{reward.stock_remaining} {t('rewards.left')}</span>}
                            </div>
                            <div className="mt-2 pt-2 border-t border-gray-100">
                              <RewardProviderChip provider={reward.provider} />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="mt-6 text-center">
                  <p className="text-gray-400 text-sm">{t('rewards.earnByScanning')}</p>
                </div>
              </div>

              {/* ── Recent Activity (compact, secondary — below the catalog) ── */}
              {activity.length > 0 && (
                <div className="px-6 pb-8">
                  <div className="rounded-3xl bg-white border border-gray-200 p-5">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-gray-900 font-bold text-base">{t('rewards.recentActivity')}</h3>
                      <button onClick={() => navigate('/notifications?tab=recent')} className="text-[#8215E8] text-sm font-semibold flex items-center gap-1">
                        {t('common.viewAll')} <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="space-y-2">
                      {activity.slice(0, 2).map((item) => {
                        if (item.event_type === 'referral') {
                          return <ReferralActivityRow key={item.id} entry={item} t={t} />;
                        }
                        const { action, amount } = notifLabel(item, t);
                        return (
                          <div key={item.id} className="py-2 border-b border-gray-100 last:border-b-0">
                            <p className="text-gray-900 font-semibold text-sm">{action}</p>
                            <p className="text-gray-400 text-xs mt-0.5">{formatDate(item.created_at)} · {formatTime(item.created_at)}</p>
                            {amount && <RewardChips detail={amount} className="mt-1.5" />}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* ── My Rewards tab ── */
            <div className="mt-4 px-6">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-gray-900 text-lg font-bold">{t('rewards.myRewards')}</h2>
                <button
                  onClick={refreshRedemptions}
                  disabled={refreshingRedemptions}
                  className="flex items-center gap-1.5 text-[#8215E8] text-sm font-semibold hover:opacity-80 transition-opacity disabled:opacity-40"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingRedemptions ? 'animate-spin' : ''}`} />
                  {refreshingRedemptions ? t('common.loading') : t('rewards.refresh')}
                </button>
              </div>
              {redemptionsError && (
                <div className="mb-3 p-3 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between gap-2">
                  <p className="text-red-600 text-xs font-medium flex-1">{redemptionsError}</p>
                  <button onClick={refreshRedemptions} className="text-red-600 text-xs font-bold underline flex-shrink-0">
                    Retry
                  </button>
                </div>
              )}
              {/* Status tabs */}
              <div className="flex bg-gray-100 rounded-2xl p-1 mb-3">
                {(['active', 'used', 'expired'] as RewardsTab[]).map((tab) => {
                  const count = redemptions.filter((r) => r.status === tab).length;
                  return (
                    <button key={tab} onClick={() => setRewardsTab(tab)}
                      className={`flex-1 py-2 rounded-xl text-sm font-semibold transition-all ${
                        rewardsTab === tab ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
                      }`}
                    >
                      {t(tab === 'active' ? 'rewards.statusActive' : tab === 'used' ? 'rewards.statusUsed' : 'rewards.statusExpired')}{count > 0 && <span className={`ml-1 text-xs font-bold ${rewardsTab === tab ? 'text-[#8215E8]' : 'text-gray-400'}`}>{count}</span>}
                    </button>
                  );
                })}
              </div>
              {/* Redemption list */}
              {filteredRedemptions.length === 0 ? (
                <div className="rounded-2xl bg-white border border-gray-200 p-8 text-center mb-6">
                  <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-3">
                    <Gift className="w-6 h-6 text-gray-300" />
                  </div>
                  <p className="text-gray-500 font-semibold text-sm">
                    {rewardsTab === 'active' ? t('rewards.noActive') :
                     rewardsTab === 'used'   ? t('rewards.noUsed') : t('rewards.noExpired')}
                  </p>
                  {rewardsTab === 'active' && (
                    <button
                      onClick={() => setMainTab('rewards')}
                      className="text-[#8215E8] text-xs font-semibold mt-2 hover:underline"
                    >
                      {t('rewards.browseCatalog')}
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2 pb-6">
                  {filteredRedemptions.map((r) => {
                    const statusColor =
                      r.status === 'active'  ? 'bg-green-50 text-green-700' :
                      r.status === 'used'    ? 'bg-gray-100 text-gray-500'  :
                      r.status === 'expired' ? 'bg-red-50 text-red-500'     : 'bg-gray-100 text-gray-400';
                    const expiresLabel = r.expires_at ? `Expires ${new Date(r.expires_at).toLocaleDateString()}` : null;
                    return (
                      <button
                        key={r.id}
                        onClick={() => setDetailRedemption(r)}
                        className="w-full text-left flex items-center gap-4 p-4 rounded-2xl bg-white border border-gray-200 shadow-sm hover:border-[#8215E8]/30 active:scale-[0.99] transition-all"
                      >
                        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center flex-shrink-0 overflow-hidden">
                          {r.reward_image ? <img src={r.reward_image} alt={r.reward_name} className="w-full h-full object-cover" /> : <Gift className="w-6 h-6 text-white" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-gray-900 font-semibold text-sm truncate">{r.reward_name}</p>
                          <p className="text-gray-400 text-xs mt-0.5">{r.points_spent.toLocaleString()} pts · {new Date(r.redeemed_at).toLocaleDateString()}</p>
                          {expiresLabel && r.status === 'active' && <p className="text-orange-500 text-xs mt-0.5 font-medium">{expiresLabel}</p>}
                        </div>
                        <span className={`px-2.5 py-1 rounded-full text-xs font-semibold flex-shrink-0 ${statusColor}`}>{statusLabel(r.status)}</span>
                        <ChevronRight className="w-4 h-4 text-gray-300 flex-shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>

    {/* ── Reward detail / redemption — shared rich sheet ── */}
    {redeemModal && (
      <RewardDetailSheet
        reward={redeemModal}
        wallet={wallet}
        onClose={() => setRedeemModal(null)}
        onRedeemed={onRedeemed}
        onViewRewards={() => { setRedemptionsError(null); setMainTab('my-rewards'); setRewardsTab('active'); }}
      />
    )}

    {/* ── Redeemed Reward Detail Modal ── */}
    {detailRedemption && (() => {
      const r = detailRedemption;
      const statusColor =
        r.status === 'active'  ? 'bg-green-50 text-green-700' :
        r.status === 'used'    ? 'bg-gray-100 text-gray-500'  :
        r.status === 'expired' ? 'bg-red-50 text-red-500'     : 'bg-gray-100 text-gray-400';
      return (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 72px)' }}
        >
          <div className="w-full max-w-lg bg-white rounded-t-3xl p-6 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-gray-900 text-lg font-bold">{t('rewards.rewardDetail')}</h3>
              <button onClick={() => setDetailRedemption(null)} className="p-2 rounded-full hover:bg-gray-100">
                <X className="w-5 h-5 text-gray-600" />
              </button>
            </div>

            <div className="flex items-center gap-4 mb-5">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center flex-shrink-0 overflow-hidden">
                {r.reward_image ? <img src={r.reward_image} alt={r.reward_name} className="w-full h-full object-cover" /> : <Gift className="w-8 h-8 text-white" />}
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-gray-900 font-bold text-lg leading-tight">{r.reward_name}</h4>
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold ${statusColor}`}>{statusLabel(r.status)}</span>
                  {r.reward_category && (
                    <span className="inline-block px-2.5 py-1 rounded-full text-xs font-semibold bg-[#8215E8]/10 text-[#8215E8]">{categoryLabel(t, r.reward_category)}</span>
                  )}
                </div>
              </div>
            </div>

            {/* About this reward — description / instructions / terms (from catalog) */}
            {r.reward_description && (
              <div className="mb-5">
                <p className="text-gray-500 text-xs font-semibold uppercase tracking-wide mb-1.5">{t('rewards.aboutReward')}</p>
                <p className="text-gray-600 text-sm leading-relaxed whitespace-pre-line">{r.reward_description}</p>
              </div>
            )}

            {/* Redemption code — present this to staff to redeem in-store */}
            <div className="rounded-2xl border-2 border-dashed border-[#8215E8]/30 bg-[#8215E8]/5 p-5 text-center mb-5">
              <p className="text-gray-500 text-xs font-semibold uppercase tracking-wide mb-2">{t('rewards.redemptionCode')}</p>
              <p className="text-gray-900 font-mono font-extrabold text-2xl tracking-widest mb-1">{r.redemption_code ?? '—'}</p>
              {r.status === 'active' ? (
                <>
                  <p className="text-gray-400 text-xs mb-3">{t('rewards.showStaff')}</p>
                  <button
                    onClick={() => setUseNowFor(r)}
                    disabled={!r.redemption_code}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white text-sm font-bold shadow disabled:opacity-50"
                  >
                    {t('rewards.useNow')}
                  </button>
                </>
              ) : (
                <p className="text-gray-400 text-xs">
                  {r.status === 'used' ? t('rewards.usedMsg') :
                   r.status === 'expired' ? t('rewards.expiredMsg') : t('rewards.invalidMsg')}
                </p>
              )}
            </div>

            {/* Details */}
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between"><span className="text-gray-500">{t('rewards.pointsSpent')}</span><span className="text-gray-900 font-semibold">{r.points_spent.toLocaleString()} pts</span></div>
              <div className="flex items-center justify-between"><span className="text-gray-500">{t('rewards.redeemedOn')}</span><span className="text-gray-900 font-semibold">{formatDate(r.redeemed_at)} · {formatTime(r.redeemed_at)}</span></div>
              {r.expires_at && <div className="flex items-center justify-between"><span className="text-gray-500">{t('rewards.expires')}</span><span className="text-gray-900 font-semibold">{formatDate(r.expires_at)} · {formatTime(r.expires_at)}</span></div>}
              {r.used_at && <div className="flex items-center justify-between"><span className="text-gray-700 font-semibold">{t('rewards.usedOn')}</span><span className="text-gray-900 font-bold">{formatDate(r.used_at)} · {formatTime(r.used_at)}</span></div>}
            </div>

            <button
              onClick={() => setDetailRedemption(null)}
              className="w-full mt-6 py-3.5 rounded-full bg-gray-100 text-gray-900 font-semibold"
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      );
    })()}

    {useNowFor && (
      <UseRewardSheet
        redemption={useNowFor}
        onClose={() => setUseNowFor(null)}
        onUsed={() => {
          refreshRedemptions();
          setDetailRedemption((prev) =>
            prev && prev.id === useNowFor.id
              ? { ...prev, status: 'used', used_at: new Date().toISOString() }
              : prev,
          );
        }}
      />
    )}
    </PWAWrapper>
  );
}
