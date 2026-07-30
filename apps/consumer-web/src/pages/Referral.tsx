import { PWAWrapper } from '../components/PWAWrapper';
import { ArrowLeft, Copy, Share2, CheckCircle2, Users, Loader2, UserPlus, TrendingUp } from 'lucide-react';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { getReferralRewards, getUserNotifications, formatRewardParts, supabase } from '@dabo/services';
import type { ReferralRewards, NotificationEntry } from '@dabo/services';
import { useTranslation } from '../i18n/LanguageContext';

const CONSUMER_BASE =
  import.meta.env.VITE_PUBLIC_BASE_URL ||
  (typeof window !== 'undefined' ? window.location.origin : '');

interface ReferralMeta {
  role?: 'referrer' | 'referee';
  referred_first_name?: string;
  referred_phone_masked?: string;
  points?: number; tokens?: number; tickets?: number; stamps?: number;
}

export function Referral() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useTranslation();

  const [code, setCode]               = useState<string | null>(null);
  const [rewards, setRewards]         = useState<ReferralRewards | null>(null);
  const [activity, setActivity]       = useState<NotificationEntry[]>([]);
  const [loading, setLoading]         = useState(true);
  const [copied, setCopied]           = useState(false);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      supabase.from('users').select('referral_code').eq('id', user.id).single()
        .then(({ data }) => setCode((data as { referral_code?: string } | null)?.referral_code ?? null)),
      getReferralRewards().then(setRewards).catch(() => null),
      getUserNotifications(user.id, 100)
        .then((entries) => setActivity(entries.filter(
          (e) => e.event_type === 'referral' && (e.metadata as ReferralMeta).role === 'referrer',
        )))
        .catch(() => null),
    ]).finally(() => setLoading(false));
  }, [user]);

  const link = code ? `${CONSUMER_BASE}/register?ref=${code}` : '';

  const copyLink = () => {
    if (!link) return;
    navigator.clipboard?.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const share = async () => {
    if (!link) return;
    const text = t('referral.shareText', { link });
    if (navigator.share) {
      // Don't pass url separately — text already contains the link.
      // Passing both causes WhatsApp (and most mobile targets) to append
      // the URL again, resulting in the link appearing twice.
      try { await navigator.share({ title: 'DaboRewards', text }); } catch { /* cancelled */ }
    } else { copyLink(); }
  };
  const shareWhatsApp = () => link && window.open(`https://wa.me/?text=${encodeURIComponent(t('referral.shareText', { link }))}`, '_blank');
  const shareTelegram = () => link && window.open(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('DaboRewards')}`, '_blank');

  // Stats derived from the referrer's analytics events.
  const totalReferrals = activity.length;
  const rewardPoints   = activity.reduce((n, e) => n + Number((e.metadata as ReferralMeta).points ?? 0), 0);
  const rewardTokens   = activity.reduce((n, e) => n + Number((e.metadata as ReferralMeta).tokens ?? 0), 0);

  const youEarn     = rewards ? formatRewardParts(rewards.points, rewards.tokens, rewards.tickets, rewards.stamps) : '';

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA] pb-10">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-6 pt-12 pb-4">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate(-1)} className="p-2 -ml-2 rounded-full hover:bg-gray-100">
              <ArrowLeft className="w-6 h-6 text-gray-700" />
            </button>
            <div>
              <h1 className="text-gray-900 text-2xl font-bold">{t('referral.title')}</h1>
              <p className="text-gray-500 text-sm mt-0.5">{t('referral.subtitle')}</p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
        ) : (
          <div className="px-6 py-5 space-y-5">

            {/* Section A — Referral code + share */}
            <div className="rounded-3xl bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] p-5 shadow-lg text-white">
              <p className="text-white/80 text-xs font-semibold uppercase tracking-wide">{t('referral.yourCode')}</p>
              <p className="font-mono font-extrabold text-3xl tracking-widest mt-1">{code ?? '—'}</p>
              {link && <p className="text-white/70 text-xs mt-2 break-all">{link}</p>}
              <div className="grid grid-cols-2 gap-2 mt-4">
                <button onClick={copyLink} className="flex items-center justify-center gap-2 bg-white text-[#5B0EA6] rounded-full py-2.5 font-semibold text-sm">
                  {copied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copied ? t('common.copied') : t('common.copy')}
                </button>
                <button onClick={share} className="flex items-center justify-center gap-2 bg-white/15 border border-white/30 text-white rounded-full py-2.5 font-semibold text-sm">
                  <Share2 className="w-4 h-4" /> {t('common.share')}
                </button>
                <button onClick={shareWhatsApp} className="flex items-center justify-center gap-2 bg-[#25D366] text-white rounded-full py-2.5 font-semibold text-sm">
                  {t('common.whatsapp')}
                </button>
                <button onClick={shareTelegram} className="flex items-center justify-center gap-2 bg-[#229ED9] text-white rounded-full py-2.5 font-semibold text-sm">
                  {t('common.telegram')}
                </button>
              </div>
            </div>

            {/* Section B — Referral rewards */}
            <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
              <h2 className="text-gray-900 font-bold text-base mb-1">{t('referral.rewardsTitle')}</h2>
              <p className="text-gray-500 text-sm mb-4">{t('referral.inviteHeadline')}</p>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#8215E8]/10 flex items-center justify-center flex-shrink-0 overflow-hidden">
                  <img src="/mascot/referral.png" alt="" className="w-10 h-10 object-contain" />
                </div>
                <div>
                  <p className="text-gray-500 text-xs">{t('referral.youEarn')}</p>
                  <p className="text-gray-900 font-bold text-lg leading-tight">{youEarn || '—'}</p>
                </div>
              </div>
            </div>

            {/* Section D — Referral progress/stats */}
            <div>
              <h2 className="text-gray-900 font-bold text-base mb-3">{t('referral.statsTitle')}</h2>
              <div className="grid grid-cols-3 gap-2">
                <StatTile icon={Users}      color="#8215E8" value={totalReferrals} label={t('referral.totalReferrals')} />
                <StatTile icon={CheckCircle2} color="#4ADE80" value={totalReferrals} label={t('referral.successful')} />
                <StatTile icon={TrendingUp} color="#FEBF46" value={rewardPoints}   label={t('referral.rewardsEarned')} suffix={rewardTokens ? ` + ${rewardTokens}` : ''} />
              </div>
            </div>

            {/* Section C — Referral activity */}
            <div>
              <h2 className="text-gray-900 font-bold text-base mb-3">{t('referral.activityTitle')}</h2>
              {activity.length === 0 ? (
                <div className="rounded-2xl bg-white border border-gray-200 p-8 text-center">
                  <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-3">
                    <UserPlus className="w-6 h-6 text-gray-300" />
                  </div>
                  <p className="text-gray-500 text-sm">{t('referral.noActivity')}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {activity.map((e) => {
                    const m = e.metadata as ReferralMeta;
                    const name = m.referred_first_name
                      ? `${m.referred_first_name}${m.referred_phone_masked ? ` (${m.referred_phone_masked})` : ''}`
                      : t('referral.friendJoined');
                    const amount = formatRewardParts(m.points, m.tokens, m.tickets, m.stamps);
                    return (
                      <div key={e.id} className="flex items-center gap-3 p-4 rounded-2xl bg-white border border-gray-200 shadow-sm">
                        <div className="w-10 h-10 rounded-full bg-[#FEBF46]/15 flex items-center justify-center flex-shrink-0">
                          <Users className="w-5 h-5 text-[#FEBF46]" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-gray-900 font-semibold text-sm truncate">{name}</p>
                          <p className="text-gray-400 text-xs mt-0.5">{new Date(e.created_at).toLocaleDateString()}</p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          {amount && <p className="text-green-600 font-bold text-sm">{amount}</p>}
                          <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-green-50 text-green-700">{t('referral.credited')}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </PWAWrapper>
  );
}

function StatTile({ icon: Icon, color, value, label, suffix = '' }: {
  icon: React.ElementType; color: string; value: number; label: string; suffix?: string;
}) {
  return (
    <div className="rounded-2xl bg-white border border-gray-200 p-3 text-center shadow-sm">
      <div className="w-8 h-8 rounded-xl flex items-center justify-center mx-auto mb-1.5" style={{ backgroundColor: `${color}20` }}>
        <Icon className="w-4 h-4" style={{ color }} />
      </div>
      <p className="text-gray-900 font-bold text-lg leading-none">{value.toLocaleString()}{suffix}</p>
      <p className="text-gray-500 text-[11px] mt-1 leading-tight">{label}</p>
    </div>
  );
}
