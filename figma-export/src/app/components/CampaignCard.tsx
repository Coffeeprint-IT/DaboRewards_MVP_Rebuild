import { Calendar, Ticket, TrendingUp } from 'lucide-react';

interface CampaignCardProps {
  title: string;
  banner: string;
  prize: string;
  daysRemaining: number;
  ticketsRequired: number;
  progress?: number;
  maxProgress?: number;
  onClick?: () => void;
}

export function CampaignCard({
  title,
  banner,
  prize,
  daysRemaining,
  ticketsRequired,
  progress,
  maxProgress,
  onClick,
}: CampaignCardProps) {
  return (
    <div
      onClick={onClick}
      className="relative overflow-hidden rounded-3xl bg-white border border-gray-200 cursor-pointer transition-transform hover:scale-[1.02] shadow-sm"
    >
      <div className="relative h-40 overflow-hidden">
        <div
          className="absolute inset-0 bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7]"
          style={{
            backgroundImage: banner ? `url(${banner})` : undefined,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />

        <div className="absolute top-3 right-3 bg-[#FC6868] text-white px-3 py-1.5 rounded-full text-sm font-semibold flex items-center gap-1.5 shadow-md">
          <Calendar className="w-4 h-4" />
          {daysRemaining}d left
        </div>
      </div>

      <div className="p-5">
        <h3 className="text-gray-900 font-bold text-lg">{title}</h3>

        <div className="mt-3 flex items-center gap-2">
          <div className="flex-1 bg-gradient-to-br from-[#FFF7E6] to-[#FFF0D9] border border-yellow-200 rounded-2xl px-4 py-2">
            <p className="text-yellow-700 text-xs">Grand Prize</p>
            <p className="text-yellow-800 font-bold text-sm mt-0.5">{prize}</p>
          </div>

          <div className="bg-gradient-to-br from-[#F3ECFF] to-[#EDE4FF] border border-purple-200 rounded-2xl px-4 py-2">
            <div className="flex items-center gap-1.5">
              <Ticket className="w-4 h-4 text-[#9A4EF9]" />
              <span className="text-gray-900 font-bold">{ticketsRequired}</span>
            </div>
          </div>
        </div>

        {progress !== undefined && maxProgress !== undefined && (
          <div className="mt-3 flex items-center gap-2 text-sm">
            <TrendingUp className="w-4 h-4 text-[#52B4F7]" />
            <span className="text-gray-700">
              Progress: {progress}/{maxProgress}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
