import { useState } from 'react';
import { WalletCard } from '../components/WalletCard';
import { CampaignCard } from '../components/CampaignCard';
import { PWAWrapper } from '../components/PWAWrapper';
import { MapPin, Users, ChevronLeft, ChevronRight, Bell } from 'lucide-react';
import { useNavigate } from 'react-router';

export function Home() {
  const navigate = useNavigate();
  const [sponsoredIndex, setSponsoredIndex] = useState(0);

  const sponsoredAds = [
    {
      id: 'ad1',
      merchant: 'StarBucks Coffee',
      offer: 'Buy any drink, get 2x points today!',
      color: 'from-[#FEBF46] to-[#F59E0B]',
    },
    {
      id: 'ad2',
      merchant: 'Pizza Hut',
      offer: 'Get 1 free stamp with every large pizza!',
      color: 'from-[#FC6868] to-[#DC2626]',
    },
    {
      id: 'ad3',
      merchant: 'KFC',
      offer: 'Earn 50 bonus points on orders above $20',
      color: 'from-[#9A4EF9] to-[#6B2CC7]',
    },
  ];

  const partners = [
    {
      id: 'p1',
      name: 'Coffee Bean & Tea',
      location: '123 Main St, Downtown',
      distance: '0.2 km',
      outlets: 5,
    },
    {
      id: 'p2',
      name: 'Pizza Hut',
      location: '456 Oak Ave, Midtown',
      distance: '0.5 km',
      outlets: 8,
    },
    {
      id: 'p3',
      name: 'KFC',
      location: '789 Pine Rd, Uptown',
      distance: '0.8 km',
      outlets: 12,
    },
    {
      id: 'p4',
      name: 'StarBucks Coffee',
      location: '321 Elm St, Central',
      distance: '1.2 km',
      outlets: 15,
    },
  ];

  const nextAd = () => {
    setSponsoredIndex((prev) => (prev + 1) % sponsoredAds.length);
  };

  const prevAd = () => {
    setSponsoredIndex((prev) => (prev - 1 + sponsoredAds.length) % sponsoredAds.length);
  };

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA] pb-24">
        {/* Header with Notification */}
        <div className="relative overflow-hidden px-6 pt-12 pb-8 bg-gradient-to-br from-[#F3ECFF] to-[#FEFEFE]">
          <div className="absolute top-4 right-4">
            <button
              onClick={() => navigate('/notifications')}
              className="relative p-2 rounded-full bg-white shadow-sm"
            >
              <Bell className="w-6 h-6 text-gray-700" />
              <span className="absolute top-0 right-0 w-2 h-2 bg-red-500 rounded-full"></span>
            </button>
          </div>

          <div className="relative z-10">
            <h1 className="text-gray-900 text-3xl font-bold">Good Evening,</h1>
            <p className="text-gray-600 text-lg mt-1">Ready to earn rewards?</p>
          </div>
        </div>

        {/* Wallet Cards */}
        <div className="px-6 -mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <WalletCard type="points" value={2450} />
            <WalletCard type="tokens" value={12} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <WalletCard type="tickets" value={5} />
            <WalletCard type="stamps" value={18} />
          </div>
        </div>

        {/* Campaign Carousel */}
        <div className="mt-8">
          <div className="px-6 mb-4 flex items-center justify-between">
            <h2 className="text-gray-900 text-xl font-bold">Active Campaigns</h2>
            <button className="text-[#9A4EF9] text-sm font-semibold">View All</button>
          </div>
          <div className="flex gap-4 px-6 overflow-x-auto scrollbar-hide">
            <div className="min-w-[280px]">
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
            </div>
            <div className="min-w-[280px]">
              <CampaignCard
                title="Holiday Giveaway"
                banner=""
                prize="iPhone 16 Pro"
                daysRemaining={8}
                ticketsRequired={2}
                onClick={() => navigate('/campaigns/2')}
              />
            </div>
          </div>
        </div>

        {/* Sponsored Ads Carousel */}
        <div className="mt-8 px-6">
          <div className="relative">
            <div
              className={`relative overflow-hidden rounded-3xl bg-gradient-to-r ${sponsoredAds[sponsoredIndex].color} p-6`}
              style={{
                boxShadow: '0 4px 16px rgba(0, 0, 0, 0.1)',
              }}
            >
              <div className="relative z-10">
                <div className="inline-block bg-white/90 text-gray-900 px-3 py-1 rounded-full text-xs font-semibold mb-3">
                  SPONSORED
                </div>
                <h3 className="text-white text-xl font-bold">{sponsoredAds[sponsoredIndex].merchant}</h3>
                <p className="text-white/95 mt-1">{sponsoredAds[sponsoredIndex].offer}</p>
                <button className="mt-4 bg-white text-gray-900 px-6 py-2.5 rounded-full font-semibold text-sm shadow-sm">
                  Visit Now
                </button>
              </div>

              {/* Navigation Arrows */}
              {sponsoredAds.length > 1 && (
                <>
                  <button
                    onClick={prevAd}
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 flex items-center justify-center shadow-md"
                  >
                    <ChevronLeft className="w-5 h-5 text-gray-700" />
                  </button>
                  <button
                    onClick={nextAd}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 flex items-center justify-center shadow-md"
                  >
                    <ChevronRight className="w-5 h-5 text-gray-700" />
                  </button>
                </>
              )}

              {/* Dots Indicator */}
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2">
                {sponsoredAds.map((ad, i) => (
                  <button
                    key={ad.id}
                    onClick={() => setSponsoredIndex(i)}
                    className={`w-2 h-2 rounded-full transition-all ${
                      i === sponsoredIndex ? 'bg-white w-4' : 'bg-white/50'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Partners List */}
        <div className="mt-8">
          <div className="px-6 mb-4 flex items-center justify-between">
            <h2 className="text-gray-900 text-xl font-bold">Our Partners</h2>
            <button className="text-[#9A4EF9] text-sm font-semibold" onClick={() => navigate('/partners')}>
              View All
            </button>
          </div>
          <div className="px-6 space-y-3">
            {partners.map((partner) => (
              <div
                key={partner.id}
                className="flex items-start justify-between p-4 rounded-2xl bg-white border border-gray-200 shadow-sm"
              >
                <div className="flex items-start gap-3 flex-1">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7] flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <h4 className="text-gray-900 font-semibold">{partner.name}</h4>
                    <div className="flex items-center gap-1 text-gray-500 text-sm mt-0.5">
                      <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="truncate">{partner.location}</span>
                    </div>
                    <div className="flex items-center gap-3 mt-2">
                      <span className="text-[#52B4F7] text-sm font-semibold">{partner.distance}</span>
                      <span className="text-gray-400 text-sm">• {partner.outlets} outlets</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Referral Card */}
        <div className="mt-8 px-6 pb-8">
          <div
            className="relative overflow-hidden rounded-3xl bg-white border border-gray-200 p-6 shadow-sm"
          >
            <div className="relative z-10 flex items-center justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <Users className="w-5 h-5 text-[#52B4F7]" />
                  <span className="text-[#52B4F7] font-semibold">Refer & Earn</span>
                </div>
                <h3 className="text-gray-900 font-bold text-lg">Invite your friends</h3>
                <p className="text-gray-600 text-sm mt-1">Get 100 points for each friend!</p>
              </div>
              <button className="bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white px-6 py-2.5 rounded-full font-semibold shadow-md">
                Invite
              </button>
            </div>
          </div>
        </div>
      </div>
    </PWAWrapper>
  );
}
