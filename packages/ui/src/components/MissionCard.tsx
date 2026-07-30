import { Clock, CheckCircle2, Coins, Ticket, Zap, Target } from 'lucide-react';
import * as Progress from '@radix-ui/react-progress';

interface MissionCardProps {
  title: string;
  description: string;
  progress: number;
  maxProgress: number;
  reward: {
    type: 'points' | 'tokens' | 'tickets';
    amount: number;
  };
  timeLeft?: string;
  completed?: boolean;
  /** Required-action label, e.g. "Scan QR ×3". Shown as a pill so every
   *  mission type tells the user exactly what to do (not just a bare bar). */
  action?: string;
}

const rewardConfig = {
  points: { icon: Coins, color: '#FEBF46' },
  tokens: { icon: Zap, color: '#8215E8' },
  tickets: { icon: Ticket, color: '#FC6868' },
};

export function MissionCard({
  title,
  description,
  progress,
  maxProgress,
  reward,
  timeLeft,
  completed = false,
  action,
}: MissionCardProps) {
  const RewardIcon = rewardConfig[reward.type].icon;
  const progressPercent = (progress / maxProgress) * 100;

  return (
    <div
      className="relative overflow-hidden rounded-3xl bg-white border border-gray-200 p-4 shadow-sm"
    >
      {completed && (
        <div className="absolute top-3 right-3">
          <CheckCircle2 className="w-5 h-5 text-[#4ADE80]" />
        </div>
      )}

      <div className={completed ? 'opacity-60' : ''}>
        <h3 className="text-gray-900 font-semibold text-base pr-7">{title}</h3>
        {description && <p className="text-gray-600 text-sm mt-0.5">{description}</p>}

        {action && (
          <div className="mt-2 inline-flex items-center gap-1.5 bg-[#8215E8]/10 text-[#8215E8] px-2.5 py-1 rounded-full">
            <Target className="w-3.5 h-3.5" />
            <span className="text-xs font-semibold">{action}</span>
          </div>
        )}

        <div className="mt-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-gray-700 text-sm">
              {progress}/{maxProgress}
            </span>
            <span className="text-gray-700 text-sm">{Math.round(progressPercent)}%</span>
          </div>
          <Progress.Root
            className="relative overflow-hidden bg-gray-200 rounded-full h-2"
            value={progressPercent}
          >
            <Progress.Indicator
              className="bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] h-full transition-transform duration-300"
              style={{ transform: `translateX(-${100 - progressPercent}%)` }}
            />
          </Progress.Root>
        </div>

        <div className="mt-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center"
              style={{ backgroundColor: `${rewardConfig[reward.type].color}20` }}
            >
              <RewardIcon className="w-4 h-4" style={{ color: rewardConfig[reward.type].color }} />
            </div>
            <span className="text-gray-900 font-semibold">+{reward.amount}</span>
          </div>

          {timeLeft && (
            <div className="flex items-center gap-1.5 text-gray-600">
              <Clock className="w-4 h-4" />
              <span className="text-sm">{timeLeft}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
