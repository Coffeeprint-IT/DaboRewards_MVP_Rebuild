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
  /** Compact preview variant (MISSION-3) — shorter banner, tighter spacing. */
  compact?: boolean;
  /** Campaign provider (merchant) — shown as a chip on the banner. */
  providerName?: string | null;
  providerLogo?: string | null;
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
  compact = false,
  providerName,
  providerLogo,
}: CampaignCardProps) {
  return (
    <div
      onClick={onClick}
      className="relative overflow-hidden rounded-3xl bg-white border border-gray-200 cursor-pointer transition-transform hover:scale-[1.02] shadow-sm"
    >
      <div className={`relative ${compact ? 'h-24' : 'h-36'} overflow-hidden`}>
        <div
          className="absolute inset-0 bg-gradient-to-br from-[#8215E8] to-[#5B0EA6]"
          style={{
            backgroundImage: banner ? `url(${banner})` : undefined,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />

        <div className={`absolute top-2 right-2 bg-[#FC6868] text-white rounded-full font-semibold flex items-center shadow-md ${compact ? 'px-2 py-0.5 text-[10px] gap-1' : 'top-3 right-3 px-3 py-1 text-xs gap-1.5'}`}>
          <Calendar className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
          {daysRemaining}d left
        </div>

      </div>

      <div className={compact ? 'p-2.5' : 'p-3.5'}>
        <h3 className={`text-gray-900 font-bold leading-snug line-clamp-1 ${compact ? 'text-sm' : 'text-base'}`}>{title}</h3>

        {/* Provider — who's running this campaign (below the title so it's clear at scale) */}
        {providerName && (
          <div className={`flex items-center gap-1.5 ${compact ? 'mt-1' : 'mt-1.5'}`}>
            <span className={`rounded-full overflow-hidden bg-white ring-1 ring-gray-200 flex items-center justify-center flex-shrink-0 ${compact ? 'w-4 h-4' : 'w-5 h-5'}`}>
              {providerLogo
                ? <img src={providerLogo} alt="" className="w-full h-full object-contain" />
                : <span className="text-[#8215E8] font-bold text-[9px]">{providerName.charAt(0)}</span>}
            </span>
            <span className={`text-gray-500 font-semibold truncate ${compact ? 'text-[10px]' : 'text-xs'}`}>{providerName}</span>
          </div>
        )}

        <div className={`flex items-center gap-2 ${compact ? 'mt-1.5' : 'mt-2.5'}`}>
          <div className={`flex-1 min-w-0 bg-gradient-to-br from-[#FFF7E6] to-[#FFF0D9] border border-yellow-200 rounded-xl ${compact ? 'px-2.5 py-1' : 'px-3 py-1.5'}`}>
            <p className={`text-yellow-700 leading-none ${compact ? 'text-[10px]' : 'text-[11px]'}`}>Grand Prize</p>
            <p className={`text-yellow-800 font-bold leading-snug truncate ${compact ? 'text-xs mt-0.5' : 'text-sm mt-0.5'}`}>{prize}</p>
          </div>

          <div className={`flex-shrink-0 bg-gradient-to-br from-[#F3ECFF] to-[#EDE4FF] border border-purple-200 rounded-xl flex items-center gap-1.5 ${compact ? 'px-2.5 py-1.5' : 'px-3 py-2'}`}>
            <Ticket className={compact ? 'w-3.5 h-3.5 text-[#8215E8]' : 'w-4 h-4 text-[#8215E8]'} />
            <span className={`text-gray-900 font-bold ${compact ? 'text-xs' : 'text-sm'}`}>{ticketsRequired}</span>
          </div>
        </div>

        {progress !== undefined && maxProgress !== undefined && (
          <div className={`flex items-center gap-2 ${compact ? 'mt-1.5 text-xs' : 'mt-2.5 text-sm'}`}>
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
