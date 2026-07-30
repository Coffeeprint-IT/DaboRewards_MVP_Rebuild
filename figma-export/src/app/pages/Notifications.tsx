import { PWAWrapper } from '../components/PWAWrapper';
import { ArrowLeft, Clock, CheckCircle2, Gift, Trophy, Users } from 'lucide-react';
import { useNavigate } from 'react-router';

export function Notifications() {
  const navigate = useNavigate();

  const activities = [
    {
      type: 'scan',
      icon: CheckCircle2,
      action: 'QR Scanned',
      merchant: 'StarBucks',
      reward: '+50 Points',
      time: '2h ago',
      color: '#4ADE80',
    },
    {
      type: 'mission',
      icon: Trophy,
      action: 'Mission Completed',
      merchant: 'Daily Check-in',
      reward: '+1 Token',
      time: '5h ago',
      color: '#9A4EF9',
    },
    {
      type: 'reward',
      icon: Gift,
      action: 'Reward Claimed',
      merchant: 'Coffee Bean',
      reward: '+1 Stamp',
      time: '1d ago',
      color: '#52B4F7',
    },
    {
      type: 'referral',
      icon: Users,
      action: 'Friend Joined',
      merchant: 'Referral Bonus',
      reward: '+100 Points',
      time: '2d ago',
      color: '#FEBF46',
    },
    {
      type: 'scan',
      icon: CheckCircle2,
      action: 'QR Scanned',
      merchant: 'Pizza Hut',
      reward: '+2 Stamps',
      time: '3d ago',
      color: '#4ADE80',
    },
  ];

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA]">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-6 pt-12 pb-4">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate(-1)} className="p-2 -ml-2 rounded-full hover:bg-gray-100">
              <ArrowLeft className="w-6 h-6 text-gray-700" />
            </button>
            <div>
              <h1 className="text-gray-900 text-2xl font-bold">Notifications</h1>
              <p className="text-gray-600 text-sm mt-0.5">Your recent activities</p>
            </div>
          </div>
        </div>

        {/* Activity List */}
        <div className="px-6 py-6 space-y-3">
          {activities.map((activity, i) => {
            const Icon = activity.icon;
            return (
              <div
                key={i}
                className="flex items-start gap-4 p-4 rounded-2xl bg-white border border-gray-200 shadow-sm"
              >
                <div
                  className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0"
                  style={{ backgroundColor: `${activity.color}15` }}
                >
                  <Icon className="w-6 h-6" style={{ color: activity.color }} />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="text-gray-900 font-semibold">{activity.action}</h4>
                  <p className="text-gray-600 text-sm mt-0.5">{activity.merchant}</p>
                  <div className="flex items-center gap-2 mt-2">
                    <span className="text-green-600 font-semibold text-sm">{activity.reward}</span>
                    <span className="text-gray-400 text-xs">•</span>
                    <div className="flex items-center gap-1 text-gray-400 text-xs">
                      <Clock className="w-3 h-3" />
                      {activity.time}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Clear All */}
        <div className="px-6 pb-8">
          <button className="w-full py-3 rounded-full bg-gray-100 text-gray-700 font-semibold">
            Clear All Notifications
          </button>
        </div>
      </div>
    </PWAWrapper>
  );
}
