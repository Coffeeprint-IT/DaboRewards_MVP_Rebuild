import { MissionCard } from '@dabo/ui';
import { RefreshCw, Coins, Zap, Ticket, CheckCircle2 } from 'lucide-react';
import type { Mission, MissionProgress, MissionConditionProgress } from '@dabo/services';
import { useTranslation } from '../i18n/LanguageContext';

type TFn = (key: string, vars?: Record<string, string | number>) => string;

const REWARD_ICONS: Record<string, React.ElementType> = { points: Coins, tokens: Zap, tickets: Ticket };
const REWARD_COLORS: Record<string, string> = { points: '#FEBF46', tokens: '#8215E8', tickets: '#FC6868' };

const ACTION_LABELS: Record<string, string> = {
  scan_qr:        'Scan QR',
  spin_wheel:     'Spin Wheel',
  refer_user:     'Refer Friend',
  enter_campaign: 'Enter Campaign',
  partner_visit:  'Partner Visit',
};

/** Localised "Scan QR ×3"-style label for a single action. */
export function actionLabel(t: TFn, actionType: string, count: number): string {
  const key = `action.${actionType}`;
  const translated = t(key);
  const label = translated === key ? (ACTION_LABELS[actionType] ?? actionType.replace(/_/g, ' ')) : translated;
  return `${label} ×${count}`;
}

/** Time-remaining label for daily/weekly missions. */
export function timeLeftLabel(period: string | null | undefined): string {
  if (!period) return '';
  const now = new Date();
  if (period === 'daily') {
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const hrs = Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 3600000));
    return `${hrs}h left`;
  }
  if (period === 'weekly') {
    const day = now.getDay();
    const daysLeft = (7 - day) % 7 || 7;
    return `${daysLeft}d left`;
  }
  return '';
}

function condActionLabel(t: TFn, actionType: string, count: number): string {
  const k = `action.${actionType}`;
  const tr = t(k);
  const label = tr === k ? (ACTION_LABELS[actionType] ?? actionType) : tr;
  return `${label} ×${count}`;
}

function ConditionBar({ label, progress, max, completed }: { label: string; progress: number; max: number; completed: boolean }) {
  const { t } = useTranslation();
  const pct = Math.min(100, (progress / max) * 100);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className={completed ? 'text-[#4ADE80] font-semibold' : 'text-gray-600'}>{label}</span>
        <span className={completed ? 'text-[#4ADE80] font-semibold' : 'text-gray-500'}>
          {completed ? `✓ ${t('mission.done')}` : `${progress} / ${max}`}
        </span>
      </div>
      <div className="relative h-1.5 rounded-full bg-gray-200 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${completed ? 'bg-[#4ADE80]' : 'bg-gradient-to-r from-[#8215E8] to-[#5B0EA6]'}`}
          style={{ width: `${completed ? 100 : pct}%` }}
        />
      </div>
    </div>
  );
}

/** Composite (multi-condition / repeatable) mission card. */
export function CompositeMissionCard({ mission, condProgress }: { mission: Mission; condProgress: MissionConditionProgress[] }) {
  const { t } = useTranslation();
  const RewardIcon = REWARD_ICONS[mission.reward_type] ?? Coins;
  const rewardColor = REWARD_COLORS[mission.reward_type] ?? '#FEBF46';
  const allDone = mission.conditions.every((c) => condProgress.find((p) => p.condition_id === c.id)?.completed);

  return (
    <div className={`relative h-full rounded-3xl bg-white border p-4 shadow-sm overflow-hidden ${allDone ? 'border-[#4ADE80]/50' : 'border-gray-200'}`}>
      <div className="absolute top-3 right-3 flex items-center gap-1 bg-[#8215E8]/10 px-2.5 py-0.5 rounded-full">
        <RefreshCw className="w-3 h-3 text-[#8215E8]" />
        <span className="text-[#8215E8] text-xs font-semibold">{t('mission.repeatable')}</span>
      </div>

      <h3 className="text-gray-900 font-semibold text-base pr-24">{mission.title}</h3>
      {mission.description && <p className="text-gray-500 text-sm mt-0.5 line-clamp-2">{mission.description}</p>}

      <div className="mt-3 space-y-2.5">
        {mission.conditions
          .slice()
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((cond) => {
            const cp = condProgress.find((p) => p.condition_id === cond.id);
            return (
              <ConditionBar
                key={cond.id}
                label={condActionLabel(t, cond.action_type, cond.action_count)}
                progress={cp?.progress ?? 0}
                max={cond.action_count}
                completed={cp?.completed ?? false}
              />
            );
          })}
      </div>

      <div className="mt-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${rewardColor}20` }}>
            <RewardIcon className="w-4 h-4" style={{ color: rewardColor }} />
          </div>
          <span className="text-gray-900 font-semibold">+{mission.reward_amount} {mission.reward_type}</span>
        </div>
        {allDone && (
          <div className="flex items-center gap-1 text-[#4ADE80] font-semibold text-sm">
            <CheckCircle2 className="w-4 h-4" /> {t('mission.claimed')}
          </div>
        )}
      </div>
    </div>
  );
}

/** Legacy single-condition mission card (wraps the shared @dabo/ui MissionCard). */
export function LegacyMissionCard({ mission, progress, showTime }: {
  mission: Mission; progress: MissionProgress | undefined; showTime?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="h-full">
      <MissionCard
        title={mission.title}
        description={mission.description ?? ''}
        progress={progress?.progress ?? 0}
        maxProgress={mission.action_count}
        reward={{ type: mission.reward_type as 'points' | 'tokens' | 'tickets', amount: mission.reward_amount }}
        action={actionLabel(t, mission.action_type, mission.action_count)}
        timeLeft={showTime ? timeLeftLabel(mission.period_type) : undefined}
        completed={progress?.completed ?? false}
      />
    </div>
  );
}
