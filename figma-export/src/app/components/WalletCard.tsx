import { Coins, Ticket, Stamp, Zap } from 'lucide-react';

interface WalletCardProps {
  type: 'points' | 'tokens' | 'tickets' | 'stamps';
  value: number;
  size?: 'default' | 'large';
}

const cardConfig = {
  points: {
    icon: Coins,
    label: 'Points',
    gradient: 'from-[#FEBF46] to-[#F59E0B]',
    bgColor: 'bg-gradient-to-br from-[#FFF7E6] to-[#FFF0D9]',
    textColor: 'text-[#CC9A3C]',
  },
  tokens: {
    icon: Zap,
    label: 'Tokens',
    gradient: 'from-[#9A4EF9] to-[#6B2CC7]',
    bgColor: 'bg-gradient-to-br from-[#F3ECFF] to-[#EDE4FF]',
    textColor: 'text-[#7B3EC8]',
  },
  tickets: {
    icon: Ticket,
    label: 'Tickets',
    gradient: 'from-[#FC6868] to-[#DC2626]',
    bgColor: 'bg-gradient-to-br from-[#FFEBEE] to-[#FFE0E3]',
    textColor: 'text-[#D14545]',
  },
  stamps: {
    icon: Stamp,
    label: 'Stamps',
    gradient: 'from-[#52B4F7] to-[#2563EB]',
    bgColor: 'bg-gradient-to-br from-[#E3F2FD] to-[#D6EAFF]',
    textColor: 'text-[#3D8FC5]',
  },
};

export function WalletCard({ type, value, size = 'default' }: WalletCardProps) {
  const config = cardConfig[type];
  const Icon = config.icon;
  const isLarge = size === 'large';

  return (
    <div
      className={`relative overflow-hidden rounded-3xl ${config.bgColor} ${
        isLarge ? 'p-6' : 'p-5'
      }`}
      style={{
        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.08)',
      }}
    >
      <div className="relative z-10 flex items-center justify-between">
        <div>
          <p className={`text-gray-600 ${isLarge ? 'text-base' : 'text-sm'}`}>{config.label}</p>
          <p className={`${config.textColor} font-bold ${isLarge ? 'text-4xl mt-2' : 'text-3xl mt-1'}`}>
            {value.toLocaleString()}
          </p>
        </div>
        <div
          className={`${isLarge ? 'w-16 h-16' : 'w-14 h-14'} rounded-2xl bg-gradient-to-br ${
            config.gradient
          } flex items-center justify-center`}
          style={{
            boxShadow: `0 4px 12px rgba(154, 78, 249, 0.25)`,
          }}
        >
          <Icon className={`${isLarge ? 'w-8 h-8' : 'w-7 h-7'} text-white`} />
        </div>
      </div>
    </div>
  );
}
