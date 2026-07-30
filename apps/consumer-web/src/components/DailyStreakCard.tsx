import { useState, useEffect } from 'react';
import { Flame, CheckCircle2, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getStreakStatus, claimDailyStreak, getStreakSchedule } from '@dabo/services';
import type { StreakStatus } from '@dabo/services';
import { useTranslation } from '../i18n/LanguageContext';

/**
 * DailyStreakCard — self-contained daily check-in widget (fetches its own streak
 * status + handles the claim). Lives on the Mission page (daily engagement sits
 * with missions). Render anywhere; pass a wrapper className for spacing.
 */
export function DailyStreakCard({ className = '' }: { className?: string }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [streak, setStreak]     = useState<StreakStatus | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [msg, setMsg]           = useState('');
  // 7-day reward schedule from system_config (admin-editable), not hardcoded.
  const [rewards, setRewards]   = useState<number[]>([1, 1, 2, 1, 1, 1, 3]);

  useEffect(() => {
    if (!user) return;
    getStreakStatus(user.id).then(setStreak).catch(() => {});
  }, [user]);

  useEffect(() => {
    getStreakSchedule()
      .then((s) => setRewards([1, 2, 3, 4, 5, 6, 7].map((d) => Number(s[`day_${d}`]) || 1)))
      .catch(() => {});
  }, []);

  const handleClaim = async () => {
    if (!user || claiming) return;
    setClaiming(true); setMsg('');
    try {
      const r = await claimDailyStreak(user.id);
      if (r.result === 'claimed') {
        setMsg(`+${r.tokens_earned} ${r.tokens_earned !== 1 ? t('home.tokens') : t('home.token')} ${t('home.tokenEarned')}`);
        setStreak(await getStreakStatus(user.id));
      } else if (r.result === 'already_claimed') {
        setMsg(t('home.alreadyClaimed'));
      }
    } catch { setMsg(t('home.claimFailed')); }
    finally { setClaiming(false); }
  };

  if (!user) return null;

  return (
    <div id="daily-streak" className={`scroll-mt-4 ${className}`}>
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#FF6B35] to-[#F59E0B] p-4 shadow-lg">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-white" />
            <span className="text-white font-bold text-base">{t('home.dailyStreak')}</span>
          </div>
          <div className="bg-white/20 rounded-full px-3 py-0.5">
            <span className="text-white font-bold text-sm">
              {streak?.current_streak ?? 0} {(streak?.current_streak ?? 0) !== 1 ? t('home.days') : t('home.day')}
            </span>
          </div>
        </div>

        {/* 7-day progress dots */}
        <div className="flex gap-1.5 mb-3">
          {[1, 2, 3, 4, 5, 6, 7].map((day) => {
            const streakDay = (streak?.current_streak ?? 0) % 7 || 7;
            const completed = day < streakDay || (!streak?.can_claim_today && day === streakDay);
            const isToday   = day === streakDay && streak?.can_claim_today;
            const isBig     = day === 3 || day === 7;
            return (
              <div key={day} className="flex-1 flex flex-col items-center gap-0.5">
                <div className={`w-full aspect-square rounded-lg flex items-center justify-center border-2 transition-all ${
                  completed ? 'bg-white border-white' : isToday ? 'bg-white/30 border-white animate-pulse' : 'bg-white/10 border-white/30'
                }`}>
                  {completed
                    ? <CheckCircle2 className="w-3.5 h-3.5 text-[#F59E0B]" />
                    : <Zap className={`w-3 h-3 ${isToday ? 'text-white' : 'text-white/50'}`} />}
                </div>
                <span className={`text-[11px] font-bold ${isBig ? 'text-white' : 'text-white/80'}`}>{rewards[day - 1]}</span>
              </div>
            );
          })}
        </div>

        {msg ? <div className="text-center text-white font-bold text-sm mb-2">{msg}</div> : null}

        <button
          onClick={handleClaim}
          disabled={claiming || streak?.can_claim_today === false}
          className={`w-full py-2.5 rounded-2xl font-bold text-sm transition-all ${
            streak?.can_claim_today === false ? 'bg-white/20 text-white/60 cursor-default' : 'bg-white text-[#F59E0B] hover:bg-white/90 shadow-lg'
          }`}
        >
          {claiming
            ? t('home.claiming')
            : streak?.can_claim_today === false
            ? `${t('home.comeBack')} · +${streak?.next_reward_tokens ?? 1} ${(streak?.next_reward_tokens ?? 1) !== 1 ? t('home.tokens') : t('home.token')}`
            : `${t('home.claimToday')} · +${streak?.next_reward_tokens ?? 1} ${(streak?.next_reward_tokens ?? 1) !== 1 ? t('home.tokens') : t('home.token')}`}
        </button>
      </div>
    </div>
  );
}
