import { MissionCard } from '../components/MissionCard';
import { PWAWrapper } from '../components/PWAWrapper';
import { Calendar, Trophy, Users } from 'lucide-react';
import { useNavigate } from 'react-router';

export function Mission() {
  const navigate = useNavigate();

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA] pb-24">
        {/* Header */}
        <div className="px-6 pt-12 pb-6 bg-gradient-to-br from-[#F3ECFF] to-[#FEFEFE]">
          <h1 className="text-gray-900 text-3xl font-bold">Missions</h1>
          <p className="text-gray-600 mt-2">Complete tasks to earn rewards</p>
        </div>

        {/* Daily Check-in */}
        <div className="px-6 mb-8 -mt-4">
          <h2 className="text-gray-900 text-lg font-bold mb-4 flex items-center gap-2">
            <Calendar className="w-5 h-5 text-[#FEBF46]" />
            Daily Check-in
          </h2>
          <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-gray-900 font-bold text-xl">Day 5 Streak!</h3>
              <div className="bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white px-3 py-1 rounded-full text-sm font-bold">
                +1 Token
              </div>
            </div>
            <div className="grid grid-cols-7 gap-2">
              {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                <div
                  key={day}
                  className={`aspect-square rounded-xl flex items-center justify-center font-bold ${
                    day <= 5
                      ? 'bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7] text-white shadow-md'
                      : 'bg-gray-100 text-gray-400'
                  }`}
                >
                  {day}
                </div>
              ))}
            </div>
            <button className="w-full mt-4 bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-3 rounded-full font-bold shadow-md">
              Check In Now
            </button>
          </div>
        </div>

        {/* Games */}
        <div className="px-6 mb-8">
          <h2 className="text-gray-900 text-lg font-bold mb-4 flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#9A4EF9]" />
            Games
          </h2>
          <div
            onClick={() => navigate('/game')}
            className="rounded-3xl bg-gradient-to-br from-[#F3ECFF] to-[#EDE4FF] border border-purple-200 p-6 cursor-pointer shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-gray-900 font-bold text-xl">Spin & Win</h3>
                <p className="text-gray-600 mt-1">Try your luck today!</p>
                <div className="flex items-center gap-2 mt-3">
                  <div className="bg-purple-100 text-purple-700 px-3 py-1 rounded-full text-sm font-semibold">
                    Cost: 1 Token
                  </div>
                  <div className="text-gray-600 text-sm">3 spins left</div>
                </div>
              </div>
              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#FEBF46] to-[#F59E0B] flex items-center justify-center shadow-lg">
                <Trophy className="w-8 h-8 text-white" />
              </div>
            </div>
          </div>
        </div>

        {/* Daily Missions */}
        <div className="px-6 mb-8">
          <h2 className="text-gray-900 text-lg font-bold mb-4">Daily Missions</h2>
          <div className="space-y-3">
            <MissionCard
              title="Scan 3 QR Codes"
              description="Visit any merchant and scan QR codes"
              progress={2}
              maxProgress={3}
              reward={{ type: 'points', amount: 100 }}
              timeLeft="6h left"
            />
            <MissionCard
              title="Visit 2 Different Merchants"
              description="Explore new places today"
              progress={1}
              maxProgress={2}
              reward={{ type: 'tokens', amount: 1 }}
              timeLeft="6h left"
            />
          </div>
        </div>

        {/* Weekly Missions */}
        <div className="px-6 mb-8">
          <h2 className="text-gray-900 text-lg font-bold mb-4">Weekly Missions</h2>
          <div className="space-y-3">
            <MissionCard
              title="Collect 8 Stamps"
              description="Earn stamps from any merchant"
              progress={5}
              maxProgress={8}
              reward={{ type: 'tickets', amount: 1 }}
              timeLeft="3d left"
            />
            <MissionCard
              title="Earn 1000 Points"
              description="Complete missions and scan QR codes"
              progress={650}
              maxProgress={1000}
              reward={{ type: 'tokens', amount: 5 }}
              timeLeft="3d left"
            />
          </div>
        </div>

        {/* Campaign Missions */}
        <div className="px-6 mb-8">
          <h2 className="text-gray-900 text-lg font-bold mb-4">Campaign Missions</h2>
          <div className="space-y-3">
            <MissionCard
              title="Summer Challenge"
              description="Complete all summer tasks"
              progress={3}
              maxProgress={5}
              reward={{ type: 'tickets', amount: 3 }}
              timeLeft="15d left"
            />
          </div>
        </div>

        {/* Referral Missions */}
        <div className="px-6 pb-8">
          <h2 className="text-gray-900 text-lg font-bold mb-4 flex items-center gap-2">
            <Users className="w-5 h-5 text-[#52B4F7]" />
            Referral Missions
          </h2>
          <div className="space-y-3">
            <MissionCard
              title="Invite 3 Friends"
              description="Share your referral code"
              progress={1}
              maxProgress={3}
              reward={{ type: 'points', amount: 300 }}
            />
            <MissionCard
              title="5 Friends Join Campaign"
              description="Get your friends to join any active campaign"
              progress={0}
              maxProgress={5}
              reward={{ type: 'tickets', amount: 2 }}
            />
          </div>
        </div>
      </div>
    </PWAWrapper>
  );
}
