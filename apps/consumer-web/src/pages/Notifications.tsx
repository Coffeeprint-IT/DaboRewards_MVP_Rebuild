import { PWAWrapper } from '../components/PWAWrapper';
import { ArrowLeft, CheckCircle2, Gift, Users, Loader2, Zap, Star, Ticket, Trophy, PartyPopper, Megaphone, ChevronDown, X, MapPin, Sparkles } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { getUserNotifications, getStreakStatus, listActiveCampaigns } from '@dabo/services';
import type { NotificationEntry, Campaign } from '@dabo/services';
import { markScopeSeen, getScopeLastSeen } from '../lib/notificationsSeen';
import { ReferralActivityRow } from '../components/ReferralActivityRow';
import { formatDate, formatTime } from '../lib/datetime';
import { useTranslation } from '../i18n/LanguageContext';
import { RewardChips } from '../components/RewardChips';
import { fmtSigned } from '../lib/amount';

// Events shown in the Recent Activity tab. reward_redemption appears here too
// (it's both an account notification AND a recent activity) so reward claims
// are consistent with the Rewards-page recent-activity feed.
const RECENT_ONLY = new Set(['spin', 'mission_complete', 'mission', 'qr_claim', 'claim', 'daily_claim', 'campaign_entry', 'reward_redemption', 'partner_visit', 'login', 'referral', 'merchant_game_play']);
// Events shown in Notifications tab
const NOTIF_ONLY  = new Set(['referral', 'login', 'reward_redemption']);

// ── Campaign-reminder dismissal (NOTI-3) — collapse + dismiss-for-today ──────
const remindKey = (userId: string) => `dabo:campRemindDismiss:${userId}`;
const todayStr  = () => new Date().toISOString().slice(0, 10);
function isRemindersDismissed(userId: string): boolean {
  try { return localStorage.getItem(remindKey(userId)) === todayStr(); } catch { return false; }
}
function setRemindersDismissedToday(userId: string): void {
  try { localStorage.setItem(remindKey(userId), todayStr()); } catch { /* private mode */ }
}

function fmtReferralRewards(m: Record<string, unknown>, t: TFn): string {
  const n = (v: unknown) => Number(v ?? 0);
  const parts: string[] = [];
  if (n(m.points))  parts.push(fmtSigned(t, 'points', n(m.points)));
  if (n(m.tokens))  parts.push(fmtSigned(t, 'tokens', n(m.tokens)));
  if (n(m.tickets)) parts.push(fmtSigned(t, 'tickets', n(m.tickets)));
  if (n(m.stamps))  parts.push(fmtSigned(t, 'stamps', n(m.stamps)));
  return parts.join(' · ');
}

type TFn = (key: string, vars?: Record<string, string | number>) => string;

function notifConfig(entry: NotificationEntry, t: TFn): { icon: React.ElementType; color: string; action: string; detail: string } {
  const meta = entry.metadata as Record<string, unknown>;
  switch (entry.event_type) {

    // ── Notifications tab ──────────────────────────────────────────────────
    case 'login': {
      return {
        icon: PartyPopper,
        color: '#8215E8',
        action: t('activity.welcome'),
        detail: fmtSigned(t, 'tickets', 1),
      };
    }
    case 'reward_redemption': {
      const name   = meta.reward_name  ? String(meta.reward_name)  : t('common.prize');
      const points = meta.points_spent ? Number(meta.points_spent) : 0;
      return {
        icon: Gift,
        color: '#8215E8',
        action: `${t('activity.rewardClaimed')} · ${name}`,
        detail: points > 0 ? fmtSigned(t, 'points', points, true) : '',
      };
    }
    case 'referral': {
      const role   = meta.role as string | undefined;
      const detail = fmtReferralRewards(meta, t);
      if (role === 'referee') {
        const rName   = meta.referrer_first_name  ? String(meta.referrer_first_name)  : null;
        const rMasked = meta.referrer_phone_masked ? ` (${String(meta.referrer_phone_masked)})` : '';
        return {
          icon: Users, color: '#FEBF46',
          action: rName ? `${t('activity.welcomeBonus')} · ${t('activity.joinedVia')} ${rName}${rMasked}` : t('activity.welcomeBonus'),
          detail,
        };
      }
      const fn     = meta.referred_first_name  as string | undefined;
      const masked = meta.referred_phone_masked as string | undefined;
      return {
        icon: Users, color: '#FEBF46',
        action: fn ? `${fn}${masked ? ` (${masked})` : ''} ${t('activity.joined')}` : t('activity.friendJoined'),
        detail,
      };
    }

    // ── Recent tab ─────────────────────────────────────────────────────────
    case 'daily_claim': {
      const tk  = Number(meta.tokens_earned ?? 1);
      const day = meta.streak_day ? ` · ${t('activity.day')} ${meta.streak_day}` : '';
      return { icon: Zap, color: '#FEBF46', action: `${t('activity.dailyTokenClaimed')}${day}`, detail: fmtSigned(t, 'tokens', tk) };
    }
    case 'qr_claim':
    case 'claim': {
      const tk  = Number(meta.tokens_earned ?? 1);
      const s   = Number(meta.stamps_earned ?? 1);
      const pts = Number(meta.points_earned ?? 0);
      const tks = Number(meta.tickets_earned ?? 0);
      const parts = [
        fmtSigned(t, 'tokens', Number.isInteger(tk) ? tk : Number(tk.toFixed(1))),
        fmtSigned(t, 'stamps', s),
      ];
      if (pts > 0) parts.push(fmtSigned(t, 'points', pts));
      if (tks > 0) parts.push(fmtSigned(t, 'tickets', tks));
      return {
        icon: CheckCircle2,
        color: '#4ADE80',
        action: t('activity.qrCodeClaimed'),
        detail: parts.join(' · '),
      };
    }
    case 'campaign_entry': {
      const tickets = Number(meta.tickets_used ?? 1);
      const title   = meta.campaign_title ? String(meta.campaign_title) : t('activity.campaign');
      return {
        icon: Ticket,
        color: '#52B4F7',
        action: `${t('activity.entered')} · ${title}`,
        detail: fmtSigned(t, 'tickets', tickets, true),
      };
    }
    case 'spin': {
      const amt  = Number(meta.reward_amount ?? 0);
      const type = String(meta.reward_type ?? 'tokens');
      return { icon: Star, color: '#FEBF46', action: t('activity.spinWin'), detail: amt > 0 ? fmtSigned(t, type, amt) : t('activity.noReward') };
    }
    case 'mission_complete':
    case 'mission': {
      const amt  = Number(meta.reward_amount ?? 0);
      const type = String(meta.reward_type ?? 'points');
      return { icon: Trophy, color: '#8215E8', action: t('activity.missionCompleted'), detail: amt > 0 ? fmtSigned(t, type, amt) : '' };
    }
    case 'partner_visit': {
      const merchant = meta.merchant_name ? String(meta.merchant_name) : t('activity.campaign');
      return { icon: MapPin, color: '#4ADE80', action: t('activity.checkedInAt', { merchant }), detail: '' };
    }
    case 'merchant_game_play': {
      const title = meta.game_title ? String(meta.game_title) : t('activity.gamePlay');
      const ptype = meta.prize_type ? String(meta.prize_type) : 'none';
      const amt   = Number(meta.prize_amount ?? 0);
      const label = meta.prize_label ? String(meta.prize_label) : '';
      const detail =
        ptype === 'voucher' ? `🎁 ${label || t('activity.voucherWon')}` :
        ptype === 'none'    ? t('activity.noReward') :
        amt > 0             ? fmtSigned(t, ptype, amt) : label;
      return { icon: Sparkles, color: '#FEBF46', action: `${title}${label && ptype !== 'voucher' ? ` · ${label}` : ''}`, detail };
    }

    default:
      return {
        icon: Gift, color: '#52B4F7',
        action: entry.event_type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        detail: '',
      };
  }
}

/** Compact activity row — unified with the Rewards page Recent Activity style (NOTI-2).
 *  Detail is placed on the second line alongside the timestamp so long multi-reward
 *  strings (e.g. referral "+1000 Points · +100 Tokens · ...") never crowd out the
 *  action label on the first line.
 */
function ActivityRow({ entry, t, lastSeen }: { entry: NotificationEntry; t: TFn; lastSeen: number }) {
  // Referral has its own structured, wrapping layout (#1/#2/#3).
  if (entry.event_type === 'referral') return <ReferralActivityRow entry={entry} t={t} lastSeen={lastSeen} />;
  const { icon: Icon, color, action, detail } = notifConfig(entry, t);
  const isUnread = new Date(entry.created_at).getTime() > lastSeen;
  return (
    <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5" style={{ backgroundColor: `${color}15` }}>
        <Icon className="w-5 h-5" style={{ color }} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-gray-900 font-semibold text-sm flex items-center gap-2">
          <span className="truncate">{action}</span>
          {isUnread && <span className="w-2 h-2 rounded-full bg-[#8215E8] flex-shrink-0" title="New" />}
        </p>
        <p className="text-gray-400 text-xs mt-0.5">{formatDate(entry.created_at)} · {formatTime(entry.created_at)}</p>
        {detail && <RewardChips detail={detail} className="mt-1.5" />}
      </div>
    </div>
  );
}

export function Notifications() {
  const navigate = useNavigate();
  const { user }  = useAuth();
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();

  // Deep-link: /notifications?tab=recent opens the Recent Activity tab directly.
  const [tab, setTab]         = useState<'notifications' | 'recent'>(
    searchParams.get('tab') === 'recent' ? 'recent' : 'notifications',
  );
  const [allEntries, setAllEntries]   = useState<NotificationEntry[]>([]);
  // Per-tab last-seen markers captured at open — drive per-item unread dots (NOTI-1).
  const [seenNotif, setSeenNotif]     = useState(0);
  const [seenRecent, setSeenRecent]   = useState(0);
  const [campaigns, setCampaigns]     = useState<Campaign[]>([]);
  const [enteredIds, setEnteredIds]   = useState<Set<string>>(new Set());
  const [showDailyReminder, setShowDailyReminder] = useState(false);
  const [loading, setLoading] = useState(true);
  // Collapsed campaign-reminder card (NOTI-3)
  const [remindersExpanded, setRemindersExpanded]   = useState(false);
  const [remindersDismissed, setRemindersDismissed] = useState(() => user ? isRemindersDismissed(user.id) : false);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      getUserNotifications(user.id, 100),
      getStreakStatus(user.id),
      listActiveCampaigns(),
    ]).then(([entries, streak, activeCampaigns]) => {
      setAllEntries(entries);

      const today = new Date().toISOString().slice(0, 10);
      setShowDailyReminder(streak.last_claim_date !== today);

      // Find which campaigns user has already entered
      const joined = new Set(
        entries
          .filter((e) => e.event_type === 'campaign_entry')
          .map((e) => (e.metadata as Record<string, unknown>).campaign_id as string)
          .filter(Boolean)
      );
      setEnteredIds(joined);
      setCampaigns(activeCampaigns);
    }).finally(() => setLoading(false));

    // Capture BOTH tabs' markers BEFORE advancing (drives per-item dots).
    setSeenNotif(getScopeLastSeen(user.id, 'notif'));
    setSeenRecent(getScopeLastSeen(user.id, 'recent'));
    setRemindersDismissed(isRemindersDismissed(user.id));
  }, [user]);

  // Mark the currently-shown tab as seen (NOTI-1: per-tab clearing). Runs on
  // open and on every tab switch. Captured seen* state above is unaffected, so
  // per-item dots remain visible while the user reads the tab.
  useEffect(() => {
    if (!user) return;
    markScopeSeen(user.id, tab === 'recent' ? 'recent' : 'notif');
  }, [tab, user]);

  const notifEntries  = allEntries.filter((e) => NOTIF_ONLY.has(e.event_type));
  const recentEntries = allEntries.filter((e) => RECENT_ONLY.has(e.event_type));
  const unjoined      = campaigns.filter((c) => !enteredIds.has(c.id));
  const showReminders = unjoined.length > 0 && !remindersDismissed;

  const notifHasContent  = showDailyReminder || notifEntries.length > 0 || showReminders;
  const recentHasContent = recentEntries.length > 0;

  // NOTI-4: per-tab unread counts. Computed vs the captured per-tab markers so
  // they match the per-item dots, sum to the Home bell total, and clear
  // independently once a tab has been viewed (marker advances on next open).
  const notifUnread  = notifEntries.filter((e) => new Date(e.created_at).getTime() > seenNotif).length;
  const recentUnread = recentEntries.filter((e) => new Date(e.created_at).getTime() > seenRecent).length;

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA]">

        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-6 pt-12 pb-0">
          <div className="flex items-center gap-4 pb-4">
            <button onClick={() => navigate(-1)} className="p-2 -ml-2 rounded-full hover:bg-gray-100">
              <ArrowLeft className="w-6 h-6 text-gray-700" />
            </button>
            <div>
              <h1 className="text-gray-900 text-2xl font-bold">{t('notifications.title')}</h1>
              <p className="text-gray-600 text-sm mt-0.5">{t('notifications.subtitle')}</p>
            </div>
          </div>

          {/* Tabs (NOTI-4: per-tab unread count badge) */}
          <div className="flex gap-1">
            {(['notifications', 'recent'] as const).map((tabKey) => {
              const count = tabKey === 'notifications' ? notifUnread : recentUnread;
              return (
                <button
                  key={tabKey}
                  onClick={() => setTab(tabKey)}
                  className={`px-5 py-2.5 text-sm font-semibold rounded-t-xl transition-colors flex items-center gap-1.5 ${
                    tab === tabKey
                      ? 'bg-[#F8F9FA] text-[#8215E8] border-t border-x border-gray-200'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {tabKey === 'notifications' ? t('notifications.tabNotifications') : t('notifications.tabRecent')}
                  {count > 0 && (
                    <span className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold leading-none ${
                      tab === tabKey ? 'bg-[#8215E8] text-white' : 'bg-gray-200 text-gray-600'
                    }`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
        ) : tab === 'notifications' ? (

          /* ── NOTIFICATIONS TAB ─────────────────────────────────────────── */
          !notifHasContent ? (
            <div className="px-6 py-16 text-center text-gray-500">{t('notifications.none')}</div>
          ) : (
            <div className="px-6 py-6 space-y-3">

              {/* Daily streak reminder */}
              {showDailyReminder && (
                <button
                  onClick={() => navigate('/mission?section=daily-streak')}
                  className="w-full flex items-start gap-4 p-4 rounded-2xl bg-gradient-to-r from-[#FFFBEB] to-[#FEF3C7] border border-[#FEBF46]/40 shadow-sm text-left"
                >
                  <div className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 bg-[#FEBF46]/20">
                    <Zap className="w-6 h-6 text-[#FEBF46]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-gray-900 font-semibold">{t('notifications.claimDaily')}</h4>
                    <p className="text-gray-500 text-sm mt-0.5">{t('notifications.claimDailySub')}</p>
                  </div>
                </button>
              )}

              {/* Active campaign reminders — single collapsed, dismissible card (NOTI-3) */}
              {showReminders && (
                <div className="rounded-2xl bg-gradient-to-r from-[#F0F9FF] to-[#E0F2FE] border border-[#52B4F7]/40 shadow-sm overflow-hidden">
                  <div className="flex items-center gap-3 p-4">
                    <div className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 bg-[#52B4F7]/20">
                      <Megaphone className="w-5 h-5 text-[#52B4F7]" />
                    </div>
                    <button
                      onClick={() => setRemindersExpanded((v) => !v)}
                      className="flex-1 min-w-0 text-left"
                      aria-expanded={remindersExpanded}
                    >
                      <h4 className="text-gray-900 font-semibold">
                        {t('notifications.campaignsAvailable', { count: unjoined.length })}
                      </h4>
                      <p className="text-gray-500 text-sm mt-0.5">
                        {remindersExpanded ? t('notifications.tapToCollapse') : t('notifications.tapToExpand')}
                      </p>
                    </button>
                    <button
                      onClick={() => setRemindersExpanded((v) => !v)}
                      className="p-1.5 rounded-full hover:bg-white/50 flex-shrink-0"
                      aria-label={remindersExpanded ? t('notifications.tapToCollapse') : t('notifications.tapToExpand')}
                    >
                      <ChevronDown className={`w-5 h-5 text-[#52B4F7] transition-transform ${remindersExpanded ? 'rotate-180' : ''}`} />
                    </button>
                    <button
                      onClick={() => { if (user) setRemindersDismissedToday(user.id); setRemindersDismissed(true); }}
                      className="p-1.5 rounded-full hover:bg-white/50 flex-shrink-0"
                      aria-label={t('notifications.dismiss')}
                    >
                      <X className="w-5 h-5 text-gray-400" />
                    </button>
                  </div>

                  {/* Expanded list of unjoined campaigns */}
                  {remindersExpanded && (
                    <div className="px-3 pb-3 space-y-2">
                      {unjoined.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => navigate(`/campaigns/${c.id}`)}
                          className="w-full flex items-center gap-3 p-3 rounded-xl bg-white/70 hover:bg-white text-left transition-colors"
                        >
                          <Megaphone className="w-4 h-4 text-[#52B4F7] flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-gray-900 font-medium text-sm truncate">{c.title}</p>
                            <p className="text-gray-500 text-xs">{t('notifications.campaignReminder')}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Account events: welcome, referral, reward redemption — grouped card (NOTI-2) */}
              {notifEntries.length > 0 && (
                <div className="rounded-3xl bg-white border border-gray-200 p-5">
                  <div className="divide-y divide-gray-100">
                    {notifEntries.map((entry) => (
                      <ActivityRow key={entry.id} entry={entry} t={t} lastSeen={seenNotif} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )

        ) : (

          /* ── RECENT ACTIVITY TAB ───────────────────────────────────────── */
          !recentHasContent ? (
            <div className="px-6 py-16 text-center text-gray-500">{t('notifications.noRecent')}</div>
          ) : (
            <div className="px-6 py-6">
              {/* Grouped card with bordered rows — unified with Rewards style (NOTI-2) */}
              <div className="rounded-3xl bg-white border border-gray-200 p-5">
                <div className="divide-y divide-gray-100">
                  {recentEntries.map((entry) => (
                    <ActivityRow key={entry.id} entry={entry} t={t} lastSeen={seenRecent} />
                  ))}
                </div>
              </div>
            </div>
          )
        )}
      </div>
    </PWAWrapper>
  );
}
