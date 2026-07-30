import { PWAWrapper } from '../components/PWAWrapper';
import { ArrowLeft, Loader2, Star, Ticket, Coins, Stamp, CheckCircle2, Trophy, Gift, PartyPopper } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { getUserNotifications } from '@dabo/services';
import type { NotificationEntry } from '@dabo/services';
import { useTranslation } from '../i18n/LanguageContext';
import { txClassByDebit } from '../lib/txAmount';
import { formatDate, formatTime } from '../lib/datetime';

// Which events affect wallet balance and what they change
interface TxRow {
  id:       string;
  label:    string;
  type:     'earn' | 'spend';
  currency: 'points' | 'tokens' | 'tickets' | 'stamps';
  amount:   number;
  date:     string;
}

// Returns 1 or 2 rows per analytics entry (QR claim = tokens row + stamps row)
function toTxRows(entry: NotificationEntry): TxRow[] {
  const meta = entry.metadata as Record<string, unknown>;
  switch (entry.event_type) {
    case 'qr_claim':
    case 'claim': {
      const tokens = Number(meta.tokens_earned ?? 1);
      const stamps = Number(meta.stamps_earned ?? 1);  // always 1 per claim
      const rows: TxRow[] = [
        { id: `${entry.id}-t`, label: 'QR Code Claim', type: 'earn', currency: 'tokens', amount: tokens, date: entry.created_at },
        { id: `${entry.id}-s`, label: 'QR Code Claim', type: 'earn', currency: 'stamps', amount: stamps, date: entry.created_at },
      ];
      return rows;
    }
    case 'daily_claim': {
      const tokens = Number(meta.tokens_earned ?? 1);
      const day    = meta.streak_day ? ` · Day ${meta.streak_day}` : '';
      return [{ id: entry.id, label: `Daily Claim${day}`, type: 'earn', currency: 'tokens', amount: tokens, date: entry.created_at }];
    }
    case 'spin': {
      const amt   = Number(meta.reward_amount ?? 0);
      const curr  = (meta.reward_type as 'points' | 'tokens' | 'tickets') ?? 'tokens';
      if (amt <= 0) return [];
      return [{ id: entry.id, label: 'Spin & Win', type: 'earn', currency: curr, amount: amt, date: entry.created_at }];
    }
    case 'campaign_entry': {
      const tickets = Number(meta.tickets_used ?? 1);
      return [{ id: entry.id, label: 'Campaign Entry', type: 'spend', currency: 'tickets', amount: tickets, date: entry.created_at }];
    }
    case 'mission_complete': {
      const amt  = Number(meta.reward_amount ?? 0);
      const curr = (meta.reward_type as 'points' | 'tokens' | 'tickets') ?? 'points';
      if (amt <= 0) return [];
      return [{ id: entry.id, label: 'Mission Reward', type: 'earn', currency: curr, amount: amt, date: entry.created_at }];
    }
    case 'reward_redemption': {
      const points = Number(meta.points_spent ?? 0);
      const name   = (meta.reward_name as string) ?? 'Reward';
      if (points <= 0) return [];
      return [{ id: entry.id, label: `Redeemed · ${name}`, type: 'spend', currency: 'points', amount: points, date: entry.created_at }];
    }
    case 'login': {
      // Welcome ticket credited on registration
      const isNew = (meta as Record<string, unknown>).new_user;
      if (!isNew) return [];
      return [{ id: entry.id, label: 'Welcome Ticket', type: 'earn', currency: 'tickets', amount: 1, date: entry.created_at }];
    }
    case 'referral': {
      const rows: TxRow[] = [];
      const points  = Number(meta.points  ?? 0);
      const tokens  = Number(meta.tokens  ?? 0);
      const tickets = Number(meta.tickets ?? 0);
      const stamps  = Number(meta.stamps  ?? 0);
      const label = meta.role === 'referee' ? 'Welcome Bonus' : 'Referral Reward';
      if (points)  rows.push({ id: `${entry.id}-p`, label, type: 'earn', currency: 'points',  amount: points,  date: entry.created_at });
      if (tokens)  rows.push({ id: `${entry.id}-t`, label, type: 'earn', currency: 'tokens',  amount: tokens,  date: entry.created_at });
      if (tickets) rows.push({ id: `${entry.id}-tk`, label, type: 'earn', currency: 'tickets', amount: tickets, date: entry.created_at });
      if (stamps)  rows.push({ id: `${entry.id}-s`, label, type: 'earn', currency: 'stamps',  amount: stamps,  date: entry.created_at });
      return rows;
    }
    default:
      return [];
  }
}

const CURRENCY_META: Record<string, { icon: React.ElementType; color: string; label: string }> = {
  points:  { icon: Coins,         color: '#8215E8', label: 'Points'  },
  tokens:  { icon: Star,          color: '#FEBF46', label: 'Tokens'  },
  tickets: { icon: Ticket,        color: '#52B4F7', label: 'Tickets' },
  stamps:  { icon: Stamp,         color: '#4ADE80', label: 'Stamps'  },
};

const EVENT_ICON: Record<string, React.ElementType> = {
  'QR Code Claim':  CheckCircle2,
  'Spin & Win':     Star,
  'Campaign Entry': Ticket,
  'Mission Reward': Trophy,
  'Welcome Ticket': PartyPopper,
  'Welcome Bonus':  PartyPopper,
  'Referral Reward': Star,
  'Redeemed':       Gift,  // prefix-matched below
};

export function TransactionHistory() {
  const { t } = useTranslation();
  // Static event labels → i18n keys (dynamic suffixes like "· Day 3" kept as-is).
  const txLabel = (label: string): string => {
    const map: Record<string, string> = {
      'QR Code Claim': 'txhistory.qrClaim', 'Spin & Win': 'txhistory.spinWin',
      'Campaign Entry': 'txhistory.campaignEntry', 'Mission Reward': 'txhistory.missionReward',
      'Welcome Ticket': 'txhistory.welcomeTicket', 'Welcome Bonus': 'txhistory.welcomeBonus',
      'Referral Reward': 'txhistory.referralReward',
    };
    if (map[label]) return t(map[label]);
    if (label.startsWith('Redeemed')) return label.replace('Redeemed', t('txhistory.redeemed'));
    return label;
  };
  const navigate  = useNavigate();
  const { user }  = useAuth();
  const [rows, setRows]       = useState<TxRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    getUserNotifications(user.id, 100)
      .then((entries) => {
        // toTxRows returns 0–2 rows per entry (QR claim returns tokens + stamps)
        const txns = entries.flatMap((e) => toTxRows(e));
        setRows(txns);
      })
      .finally(() => setLoading(false));
  }, [user]);

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA]">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-6 pt-12 pb-4">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate(-1)} className="p-2 -ml-2 rounded-full hover:bg-gray-100">
              <ArrowLeft className="w-6 h-6 text-gray-700" />
            </button>
            <div>
              <h1 className="text-gray-900 text-2xl font-bold">{t('txhistory.title')}</h1>
              <p className="text-gray-600 text-sm mt-0.5">{t('txhistory.subtitle')}</p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" />
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <Coins className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500 font-semibold">{t('txhistory.none')}</p>
            <p className="text-gray-400 text-sm mt-1">{t('txhistory.noneSub')}</p>
          </div>
        ) : (
          <div className="px-6 py-6">
            {/* Grouped card with bordered rows — unified with Rewards / Recent Activity style (NOTI-2) */}
            <div className="rounded-3xl bg-white border border-gray-200 p-5">
              <div className="divide-y divide-gray-100">
                {rows.map((row) => {
                  const currMeta = CURRENCY_META[row.currency] ?? CURRENCY_META.points;
                  const Icon = EVENT_ICON[row.label] ?? (row.label.startsWith('Redeemed') ? Gift : Coins);
                  return (
                    <div key={row.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                      {/* Event icon */}
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{ backgroundColor: `${currMeta.color}18` }}
                      >
                        <Icon className="w-5 h-5" style={{ color: currMeta.color }} />
                      </div>

                      {/* Label + time */}
                      <div className="flex-1 min-w-0">
                        <p className="text-gray-900 font-semibold text-sm truncate">{txLabel(row.label)}</p>
                        <p className="text-gray-400 text-xs mt-0.5">{formatDate(row.date)} · {formatTime(row.date)}</p>
                      </div>

                      {/* Amount */}
                      <div className="text-right flex-shrink-0">
                        <span className={`text-sm font-bold ${txClassByDebit(row.type === 'spend')}`}>
                          {row.type === 'earn' ? '+' : '−'}{row.amount}
                        </span>
                        <p className="text-gray-500 text-xs mt-0.5">{t(`wallet.${row.currency}`)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </PWAWrapper>
  );
}
