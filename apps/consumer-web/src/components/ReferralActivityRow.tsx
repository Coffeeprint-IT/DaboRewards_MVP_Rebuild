import { Users } from 'lucide-react';
import type { NotificationEntry } from '@dabo/services';
import { fmtSigned } from '../lib/amount';
import { txAmountClass } from '../lib/txAmount';
import { formatDate, formatTime } from '../lib/datetime';

type TFn = (key: string, vars?: Record<string, string | number>) => string;

/**
 * Structured display parts for a referral reward event (#1/#2/#3).
 * One source of truth for Rewards Recent Activity + both Notification tabs.
 */
export function referralParts(meta: Record<string, unknown>, t: TFn): {
  title: string; body: string; masked: string | null; rewards: string[];
} {
  const n = (v: unknown) => Number(v ?? 0);
  const rewards: string[] = [];
  if (n(meta.points))  rewards.push(fmtSigned(t, 'points',  n(meta.points)));
  if (n(meta.tokens))  rewards.push(fmtSigned(t, 'tokens',  n(meta.tokens)));
  if (n(meta.tickets)) rewards.push(fmtSigned(t, 'tickets', n(meta.tickets)));
  if (n(meta.stamps))  rewards.push(fmtSigned(t, 'stamps',  n(meta.stamps)));

  if (meta.role === 'referee') {
    // The newly-joined user's welcome bonus.
    const who    = meta.referrer_first_name  ? String(meta.referrer_first_name)  : null;
    const masked = meta.referrer_phone_masked ? String(meta.referrer_phone_masked) : null;
    return {
      title:  t('referralAct.welcomeTitle'),
      body:   who ? t('referralAct.youJoinedVia', { name: who }) : t('referralAct.welcomeBody'),
      masked,
      rewards,
    };
  }
  // The referrer earning a reward because a friend joined.
  const who    = meta.referred_first_name  ? String(meta.referred_first_name)  : null;
  const masked = meta.referred_phone_masked ? String(meta.referred_phone_masked) : null;
  return {
    title:  t('referralAct.earnedTitle'),
    body:   who ? t('referralAct.friendNamedJoined', { name: who }) : t('referralAct.friendJoined'),
    masked,
    rewards,
  };
}

/**
 * Referral activity row — title + body + masked referrer/referee + a wrapping
 * grid of reward chips (never overflows). Shared across Rewards & Notifications.
 */
export function ReferralActivityRow({ entry, t, lastSeen }: {
  entry: NotificationEntry; t: TFn; lastSeen?: number;
}) {
  const meta = entry.metadata as Record<string, unknown>;
  const { title, body, masked, rewards } = referralParts(meta, t);
  const isUnread = lastSeen !== undefined && new Date(entry.created_at).getTime() > lastSeen;

  return (
    <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 bg-[#FEBF46]/15">
        <Users className="w-5 h-5 text-[#FEBF46]" />
      </div>

      {/* LEFT — activity details */}
      <div className="flex-1 min-w-0">
        <p className="text-gray-900 font-semibold text-sm flex items-center gap-2">
          <span className="truncate">{title}</span>
          {isUnread && <span className="w-2 h-2 rounded-full bg-[#8215E8] flex-shrink-0" title="New" />}
        </p>
        <p className="text-gray-500 text-xs mt-0.5">{body}</p>
        {masked && <p className="text-gray-400 text-xs mt-0.5">{t('referralAct.fromMasked', { masked })}</p>}
        <p className="text-gray-400 text-[11px] mt-1">{formatDate(entry.created_at)} · {formatTime(entry.created_at)}</p>
      </div>

      {/* RIGHT — credited rewards (stacked, like a transaction amount) */}
      {rewards.length > 0 && (
        <div className="flex flex-col items-end gap-1 flex-shrink-0">
          {rewards.map((r, i) => (
            <span key={i} className={`text-xs font-bold px-2 py-0.5 rounded-full bg-gray-100 whitespace-nowrap ${txAmountClass(r)}`}>{r}</span>
          ))}
        </div>
      )}
    </div>
  );
}
