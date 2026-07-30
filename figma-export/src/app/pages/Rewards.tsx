import { WalletCard } from '../components/WalletCard';
import { PWAWrapper } from '../components/PWAWrapper';
import { CampaignCard } from '../components/CampaignCard';
import { Gift, Lock } from 'lucide-react';

export function Rewards() {
  const activeCampaigns = [
    {
      id: 1,
      title: 'Coffee Lover Challenge',
      merchant: 'Coffee Bean',
      description: 'Scan 5 times to win',
      prize: 'Free Coffee',
      progress: 60,
      daysLeft: 5,
    },
    {
      id: 2,
      title: 'Pizza Party Week',
      merchant: 'Pizza Hut',
      description: 'Visit 3 times',
      prize: '$10 Voucher',
      progress: 33,
      daysLeft: 3,
    },
  ];

  return (
    <PWAWrapper>
    <div className="min-h-screen bg-[#F8F9FA] pb-24">
      {/* Header */}
      <div className="px-6 pt-12 pb-6">
        <h1 className="text-gray-900 text-3xl font-bold">Rewards</h1>
        <p className="text-gray-600 mt-2">Your wallet & reward catalog</p>
      </div>

      {/* Wallet View */}
      <div className="px-6 mb-8">
        <h2 className="text-gray-900 text-lg font-bold mb-4">Your Wallet</h2>
        <div className="space-y-4">
          <WalletCard type="points" value={2450} size="large" />
          <div className="grid grid-cols-2 gap-3">
            <WalletCard type="tokens" value={12} />
            <WalletCard type="tickets" value={5} />
          </div>
          <WalletCard type="stamps" value={18} />
        </div>
      </div>

      {/* Active Campaigns */}
      <div className="px-6 mb-8">
        <h2 className="text-gray-900 text-lg font-bold mb-4">Active Campaigns</h2>
        <div className="space-y-3">
          {activeCampaigns.map((campaign) => (
            <CampaignCard key={campaign.id} {...campaign} />
          ))}
        </div>
      </div>

      {/* Points Balance Detail */}
      <div className="px-6 mb-8">
        <div
          className="rounded-3xl bg-white backdrop-blur-sm border border-gray-200 p-6"
          style={{
            // shadow-sm,
          }}
        >
          <h3 className="text-gray-900 font-bold text-lg mb-4">Points Activity</h3>
          <div className="space-y-3">
            {[
              { action: 'QR Scan', amount: '+50', date: 'Today' },
              { action: 'Daily Check-in', amount: '+10', date: 'Today' },
              { action: 'Mission Completed', amount: '+100', date: 'Yesterday' },
              { action: 'Referral Bonus', amount: '+200', date: '2 days ago' },
            ].map((item, i) => (
              <div key={i} className="flex items-center justify-between py-2 border-b border-white/5">
                <div>
                  <p className="text-gray-900 font-semibold text-sm">{item.action}</p>
                  <p className="text-gray-400 text-xs mt-0.5">{item.date}</p>
                </div>
                <span className="text-[#4ADE80] font-bold">{item.amount}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Reward Catalog Placeholder */}
      <div className="px-6 pb-8">
        <h2 className="text-gray-900 text-lg font-bold mb-4">Reward Catalog</h2>
        <div className="grid grid-cols-2 gap-4">
          {[
            { name: 'Free Coffee', points: 500, available: true },
            { name: '$5 Voucher', points: 1000, available: true },
            { name: '$10 Voucher', points: 2000, available: true },
            { name: 'Premium Gift', points: 5000, available: false },
          ].map((reward, i) => (
            <div
              key={i}
              className={`relative rounded-2xl p-5 border ${
                reward.available
                  ? 'bg-white border-gray-200'
                  : 'bg-white border-white/5 opacity-50'
              }`}
              style={{
                boxShadow: reward.available ? '0 4px 16px rgba(0, 0, 0, 0.2)' : 'none',
              }}
            >
              {!reward.available && (
                <div className="absolute top-3 right-3">
                  <Lock className="w-4 h-4 text-gray-400" />
                </div>
              )}
              <div
                className={`w-12 h-12 rounded-xl mb-3 flex items-center justify-center ${
                  reward.available
                    ? 'bg-gradient-to-br from-[#FEBF46] to-[#F59E0B]'
                    : 'bg-gray-100'
                }`}
              >
                <Gift className={`w-6 h-6 ${reward.available ? 'text-[#F8F9FA]' : 'text-gray-400'}`} />
              </div>
              <h3 className="text-gray-900 font-semibold text-sm mb-1">{reward.name}</h3>
              <div className="flex items-center gap-1">
                <span className={reward.available ? 'text-[#FEBF46]' : 'text-gray-400'}>
                  {reward.points}
                </span>
                <span className="text-gray-400 text-xs">pts</span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 text-center">
          <p className="text-gray-400 text-sm">More rewards coming soon!</p>
        </div>
      </div>
    </div>
    </PWAWrapper>
  );
}
