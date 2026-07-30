import { CampaignCard } from '../components/CampaignCard';
import { PWAWrapper } from '../components/PWAWrapper';
import { ArrowLeft, Ticket, Trophy, Users, Calendar, TrendingUp } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import * as Progress from '@radix-ui/react-progress';

export function Campaigns() {
  const navigate = useNavigate();
  const { id } = useParams();

  if (id) {
    return <CampaignDetail campaignId={id} onBack={() => navigate('/campaigns')} />;
  }

  return (
    <PWAWrapper>
    <div className="min-h-screen bg-[#F8F9FA] pb-24">
      {/* Header */}
      <div className="px-6 pt-12 pb-6">
        <h1 className="text-gray-900 text-3xl font-bold">Campaigns</h1>
        <p className="text-gray-600 mt-2">Join and win amazing prizes</p>
      </div>

      {/* Active Campaigns */}
      <div className="px-6 mb-8">
        <h2 className="text-gray-900 text-lg font-bold mb-4">Active Now</h2>
        <div className="space-y-4">
          <CampaignCard
            title="Summer Mega Draw"
            banner=""
            prize="$10,000 Cash"
            daysRemaining={15}
            ticketsRequired={1}
            progress={45}
            maxProgress={100}
            onClick={() => navigate('/campaigns/1')}
          />
          <CampaignCard
            title="Holiday Giveaway"
            banner=""
            prize="iPhone 16 Pro"
            daysRemaining={8}
            ticketsRequired={2}
            onClick={() => navigate('/campaigns/2')}
          />
          <CampaignCard
            title="Gaming Setup Draw"
            banner=""
            prize="RTX 5090 GPU"
            daysRemaining={22}
            ticketsRequired={1}
            progress={12}
            maxProgress={100}
            onClick={() => navigate('/campaigns/3')}
          />
        </div>
      </div>

      {/* Upcoming */}
      <div className="px-6 pb-8">
        <h2 className="text-gray-900 text-lg font-bold mb-4">Coming Soon</h2>
        <div className="space-y-3">
          {[
            { name: 'Black Friday Bonanza', prize: 'Tesla Model 3', days: 30 },
            { name: 'New Year Grand Prize', prize: '$50,000 Cash', days: 45 },
          ].map((campaign, i) => (
            <div
              key={i}
              className="p-5 rounded-2xl bg-white border border-gray-200 opacity-60"
            >
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-gray-900 font-bold">{campaign.name}</h3>
                <div className="bg-gray-100 text-gray-600 px-3 py-1 rounded-full text-xs font-semibold">
                  Starts in {campaign.days}d
                </div>
              </div>
              <p className="text-[#FEBF46] font-semibold">{campaign.prize}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
    </PWAWrapper>
  );
}

function CampaignDetail({ campaignId, onBack }: { campaignId: string; onBack: () => void }) {
  const progressSteps = [
    { label: 'Join Campaign', completed: true },
    { label: 'Collect 5 Stamps', completed: true },
    { label: 'Refer 2 Friends', completed: false },
    { label: 'Earn 1000 Points', completed: false },
    { label: 'Enter Draw', completed: false },
  ];

  return (
    <PWAWrapper>
    <div className="min-h-screen bg-[#F8F9FA] pb-24">
      {/* Header with Back Button */}
      <div className="px-6 pt-12 pb-6">
        <button onClick={onBack} className="flex items-center gap-2 text-gray-600 mb-4">
          <ArrowLeft className="w-5 h-5" />
          <span>Back</span>
        </button>
      </div>

      {/* Campaign Banner */}
      <div className="px-6 mb-6">
        <div
          className="relative h-48 rounded-3xl overflow-hidden"
          style={{
            // shadow-sm,
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7]" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#F8F9FA] to-transparent" />
          <div className="absolute bottom-6 left-6 right-6">
            <h1 className="text-gray-900 text-2xl font-bold">Summer Mega Draw</h1>
            <div className="flex items-center gap-2 mt-2">
              <Calendar className="w-4 h-4 text-[#FC6868]" />
              <span className="text-[#FC6868] font-semibold">15 days remaining</span>
            </div>
          </div>
        </div>
      </div>

      {/* Prize Pool */}
      <div className="px-6 mb-6">
        <div
          className="rounded-3xl bg-gradient-to-br from-[#FEBF46]/20 to-[#F59E0B]/10 border-2 border-[#FEBF46] p-6"
          style={{
            boxShadow: '0 8px 32px rgba(254, 191, 70, 0.3)',
          }}
        >
          <div className="flex items-center gap-3 mb-3">
            <Trophy className="w-6 h-6 text-[#FEBF46]" />
            <h2 className="text-gray-900 text-lg font-bold">Grand Prize</h2>
          </div>
          <div className="text-[#FEBF46] text-4xl font-bold mb-2">$10,000 Cash</div>
          <p className="text-gray-600 text-sm">Plus 10 consolation prizes worth $500 each</p>
        </div>
      </div>

      {/* Entry Requirement */}
      <div className="px-6 mb-6">
        <div className="rounded-2xl bg-white border border-gray-200 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-600 text-sm mb-1">Entry Requirement</p>
              <div className="flex items-center gap-2">
                <Ticket className="w-5 h-5 text-[#9A4EF9]" />
                <span className="text-gray-900 font-bold text-lg">1 Ticket</span>
              </div>
            </div>
            <div className="text-right">
              <p className="text-gray-600 text-sm mb-1">Your Tickets</p>
              <span className="text-[#52B4F7] font-bold text-lg">5</span>
            </div>
          </div>
        </div>
      </div>

      {/* Participants */}
      <div className="px-6 mb-6">
        <div className="rounded-2xl bg-white border border-gray-200 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Users className="w-5 h-5 text-[#52B4F7]" />
              <div>
                <p className="text-gray-600 text-sm">Total Participants</p>
                <span className="text-gray-900 font-bold text-lg">12,458</span>
              </div>
            </div>
            <div className="text-right">
              <TrendingUp className="w-5 h-5 text-[#4ADE80] inline mr-1" />
              <span className="text-[#4ADE80] text-sm font-semibold">+234 today</span>
            </div>
          </div>
        </div>
      </div>

      {/* Progress Path */}
      <div className="px-6 mb-6">
        <h2 className="text-gray-900 text-lg font-bold mb-4">Your Progress</h2>
        <div className="space-y-4">
          {progressSteps.map((step, i) => (
            <div key={i} className="flex items-start gap-4">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                  step.completed
                    ? 'bg-gradient-to-br from-[#4ADE80] to-[#22C55E]'
                    : 'bg-gray-100 border-2 border-gray-300'
                }`}
              >
                {step.completed ? (
                  <svg className="w-5 h-5 text-gray-900" fill="currentColor" viewBox="0 0 20 20">
                    <path
                      fillRule="evenodd"
                      d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                      clipRule="evenodd"
                    />
                  </svg>
                ) : (
                  <span className="text-gray-400 font-bold">{i + 1}</span>
                )}
              </div>
              <div className="flex-1 pb-4">
                <h3
                  className={`font-semibold mb-1 ${
                    step.completed ? 'text-white' : 'text-gray-600'
                  }`}
                >
                  {step.label}
                </h3>
                {step.completed && (
                  <p className="text-[#4ADE80] text-sm font-semibold">Completed</p>
                )}
                {!step.completed && i < progressSteps.length - 1 && (
                  <div className="mt-2">
                    <Progress.Root
                      className="relative overflow-hidden bg-gray-100 rounded-full h-2 w-32"
                      value={0}
                    >
                      <Progress.Indicator className="bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] h-full" />
                    </Progress.Root>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Rules */}
      <div className="px-6 mb-8">
        <h2 className="text-gray-900 text-lg font-bold mb-4">Rules</h2>
        <div className="rounded-2xl bg-white border border-gray-200 p-5 space-y-3">
          <p className="text-gray-700 text-sm">• One entry per ticket</p>
          <p className="text-gray-700 text-sm">• Draw date: June 30, 2026</p>
          <p className="text-gray-700 text-sm">• Winners will be notified via email</p>
          <p className="text-gray-700 text-sm">• Complete progress path for bonus entries</p>
          <p className="text-gray-700 text-sm">• Must be 18+ to participate</p>
        </div>
      </div>

      {/* Join Button */}
      <div className="fixed bottom-20 left-0 right-0 px-6 pb-6">
        <button
          className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-[#F8F9FA] py-5 rounded-full font-bold text-lg"
          style={{
            boxShadow: '0 8px 24px rgba(254, 191, 70, 0.4)',
          }}
        >
          Enter Campaign (1 Ticket)
        </button>
      </div>
    </div>
    </PWAWrapper>
  );
}
