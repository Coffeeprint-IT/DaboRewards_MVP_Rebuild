import { Clock, CheckCircle2, Coins, Ticket, Zap } from 'lucide-react';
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
}

const rewardConfig = {
  points: { icon: Coins, color: '#FEBF46' },
  tokens: { icon: Zap, color: '#9A4EF9' },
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
}: MissionCardProps) {
  const RewardIcon = rewardConfig[reward.type].icon;
  const progressPercent = (progress / maxProgress) * 100;

  return (
    <div
      className="relative overflow-hidden rounded-3xl bg-white border border-gray-200 p-5 shadow-sm"
    >
      {completed && (
        <div className="absolute top-4 right-4">
          <CheckCircle2 className="w-6 h-6 text-[#4ADE80]" />
        </div>
      )}

      <div className={completed ? 'opacity-60' : ''}>
        <h3 className="text-gray-900 font-semibold text-lg">{title}</h3>
        <p className="text-gray-600 text-sm mt-1">{description}</p>

        <div className="mt-4">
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
              className="bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] h-full transition-transform duration-300"
              style={{ transform: `translateX(-${100 - progressPercent}%)` }}
            />
          </Progress.Root>
        </div>

        <div className="mt-4 flex items-center justify-between">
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
