import { AdminSidebar } from '../components/AdminSidebar';
import { Gamepad2, TrendingUp, Users, Coins, Edit2, Power, Settings } from 'lucide-react';
import { useState } from 'react';

export function AdminGames() {
  const [showActionMenu, setShowActionMenu] = useState<string | null>(null);
  const games = [
    { id: 'G-001', name: 'Spin & Win', type: 'Lucky Draw', plays: 45231, cost: '1 Token', status: 'active', winRate: 68, topPrize: '500 Points' },
    { id: 'G-002', name: 'Scratch Card', type: 'Instant Win', plays: 23456, cost: '2 Tokens', status: 'active', winRate: 45, topPrize: '1000 Points' },
    { id: 'G-003', name: 'Trivia Challenge', type: 'Quiz', plays: 12789, cost: '1 Token', status: 'active', winRate: 35, topPrize: '5 Tokens' },
    { id: 'G-004', name: 'Daily Lottery', type: 'Raffle', plays: 34567, cost: 'Free', status: 'active', winRate: 10, topPrize: 'iPhone 15' },
  ];

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />

      <div className="ml-64">
        <div className="p-8">
          {/* Header */}
          <div className="mb-8">
            <h1 className="text-gray-900 text-3xl font-bold">Game Control</h1>
            <p className="text-gray-600 mt-2">Manage gamification features</p>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-4 gap-6 mb-8">
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Gamepad2 className="w-5 h-5 text-[#9A4EF9]" />
                <span className="text-gray-600 text-sm">Total Games</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">8</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Users className="w-5 h-5 text-[#52B4F7]" />
                <span className="text-gray-600 text-sm">Total Plays</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">116K</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <TrendingUp className="w-5 h-5 text-[#4ADE80]" />
                <span className="text-gray-600 text-sm">Avg Win Rate</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">40%</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Coins className="w-5 h-5 text-[#FEBF46]" />
                <span className="text-gray-600 text-sm">Rewards Given</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">2.3M</div>
            </div>
          </div>

          {/* Games List */}
          <div className="space-y-4">
            {games.map((game) => (
              <div key={game.id} className="rounded-3xl bg-white border border-gray-200 p-6 hover:shadow-lg transition-shadow">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4 flex-1">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7] flex items-center justify-center">
                      <Gamepad2 className="w-8 h-8 text-white" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-gray-900 font-bold text-lg mb-1">{game.name}</h3>
                      <p className="text-gray-600 text-sm">{game.type}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-6">
                    <div className="text-center">
                      <div className="text-gray-600 text-xs mb-1">Total Plays</div>
                      <div className="text-gray-900 font-bold text-lg">{game.plays.toLocaleString()}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-gray-600 text-xs mb-1">Cost</div>
                      <div className="text-gray-900 font-bold text-lg">{game.cost}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-gray-600 text-xs mb-1">Win Rate</div>
                      <div className="text-gray-900 font-bold text-lg">{game.winRate}%</div>
                    </div>
                    <div className="text-center">
                      <div className="text-gray-600 text-xs mb-1">Top Prize</div>
                      <div className="text-gray-900 font-bold text-lg">{game.topPrize}</div>
                    </div>
                  </div>

                  <div className="ml-6 flex items-center gap-3">
                    <span className="px-4 py-2 rounded-full text-sm font-semibold bg-[#4ADE80]/20 text-[#4ADE80]">
                      {game.status.charAt(0).toUpperCase() + game.status.slice(1)}
                    </span>
                    <div className="flex gap-2">
                      <button className="px-4 py-2 rounded-xl bg-white border border-gray-200 text-gray-900 text-sm font-semibold hover:bg-gray-50 transition-colors flex items-center gap-2">
                        <Edit2 className="w-4 h-4" />
                        Edit
                      </button>
                      <button className="px-4 py-2 rounded-xl bg-white border border-gray-200 text-gray-900 text-sm font-semibold hover:bg-gray-50 transition-colors flex items-center gap-2">
                        <Settings className="w-4 h-4" />
                        Settings
                      </button>
                      <button className="px-4 py-2 rounded-xl bg-white border border-gray-200 text-[#FC6868] text-sm font-semibold hover:bg-gray-50 transition-colors flex items-center gap-2">
                        <Power className="w-4 h-4" />
                        Deactivate
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
