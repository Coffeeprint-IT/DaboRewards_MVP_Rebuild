import { User, Coins, History, Users, Globe, FileText, LogOut, ChevronRight, Edit2, X } from 'lucide-react';
import { PWAWrapper } from '../components/PWAWrapper';
import { WalletCard } from '../components/WalletCard';
import { useState } from 'react';

export function Account() {
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [name, setName] = useState('Sarah Johnson');
  const [email, setEmail] = useState('sarah.johnson@email.com');

  const handleSave = () => {
    setIsEditModalOpen(false);
    // In a real app, this would save to backend
  };

  return (
    <PWAWrapper>
    <div className="min-h-screen bg-[#F8F9FA] pb-24">
      {/* Header */}
      <div className="px-6 pt-12 pb-6">
        <h1 className="text-gray-900 text-3xl font-bold">Account</h1>
        <p className="text-gray-600 mt-2">Manage your profile & settings</p>
      </div>

      {/* Profile Card */}
      <div className="px-6 mb-8">
        <div
          className="relative overflow-hidden rounded-3xl bg-white backdrop-blur-sm border border-gray-200 p-6"
          style={{
            // shadow-sm,
          }}
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-[#9A4EF9]/20 to-transparent rounded-full blur-3xl" />

          <div className="relative z-10 flex items-center gap-4">
            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7] flex items-center justify-center">
              <User className="w-10 h-10 text-white" />
            </div>
            <div className="flex-1">
              <h2 className="text-gray-900 text-xl font-bold">{name}</h2>
              <p className="text-gray-600 mt-1">{email}</p>
              <div className="flex items-center gap-2 mt-2">
                <div className="bg-[#FEBF46]/20 text-[#FEBF46] px-3 py-1 rounded-full text-xs font-semibold">
                  Gold Member
                </div>
              </div>
            </div>
            <button
              onClick={() => setIsEditModalOpen(true)}
              className="p-3 rounded-full bg-[#9A4EF9]/10 hover:bg-[#9A4EF9]/20 transition-colors"
            >
              <Edit2 className="w-5 h-5 text-[#9A4EF9]" />
            </button>
          </div>
        </div>
      </div>

      {/* Edit Profile Modal */}
      {isEditModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 px-6">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-gray-900 text-xl font-bold">Edit Profile</h2>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="p-2 rounded-full hover:bg-gray-100 transition-colors"
              >
                <X className="w-5 h-5 text-gray-600" />
              </button>
            </div>

            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-gray-600 text-sm mb-2">Full Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                />
              </div>
              <div>
                <label className="block text-gray-600 text-sm mb-2">Email Address</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                />
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="flex-1 py-3 rounded-full bg-gray-100 text-gray-900 font-semibold hover:bg-gray-200 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                className="flex-1 py-3 rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white font-semibold hover:opacity-90 transition-opacity"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Balances Summary */}
      <div className="px-6 mb-8">
        <h2 className="text-gray-900 text-lg font-bold mb-4">Your Balances</h2>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white border border-gray-200 p-4">
            <div className="flex items-center gap-2 mb-2">
              <Coins className="w-4 h-4 text-[#FEBF46]" />
              <span className="text-gray-600 text-sm">Points</span>
            </div>
            <span className="text-gray-900 text-2xl font-bold">2,450</span>
          </div>
          <div className="rounded-2xl bg-white border border-gray-200 p-4">
            <div className="flex items-center gap-2 mb-2">
              <svg className="w-4 h-4 text-[#9A4EF9]" fill="currentColor" viewBox="0 0 20 20">
                <path d="M11 3a1 1 0 10-2 0v1a1 1 0 102 0V3zM15.657 5.757a1 1 0 00-1.414-1.414l-.707.707a1 1 0 001.414 1.414l.707-.707zM18 10a1 1 0 01-1 1h-1a1 1 0 110-2h1a1 1 0 011 1zM5.05 6.464A1 1 0 106.464 5.05l-.707-.707a1 1 0 00-1.414 1.414l.707.707zM5 10a1 1 0 01-1 1H3a1 1 0 110-2h1a1 1 0 011 1zM8 16v-1h4v1a2 2 0 11-4 0zM12 14c.015-.34.208-.646.477-.859a4 4 0 10-4.954 0c.27.213.462.519.476.859h4.002z" />
              </svg>
              <span className="text-gray-600 text-sm">Tokens</span>
            </div>
            <span className="text-gray-900 text-2xl font-bold">12</span>
          </div>
          <div className="rounded-2xl bg-white border border-gray-200 p-4">
            <div className="flex items-center gap-2 mb-2">
              <svg className="w-4 h-4 text-[#FC6868]" fill="currentColor" viewBox="0 0 20 20">
                <path d="M2 6a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 100 4v2a2 2 0 01-2 2H4a2 2 0 01-2-2v-2a2 2 0 100-4V6z" />
              </svg>
              <span className="text-gray-600 text-sm">Tickets</span>
            </div>
            <span className="text-gray-900 text-2xl font-bold">5</span>
          </div>
          <div className="rounded-2xl bg-white border border-gray-200 p-4">
            <div className="flex items-center gap-2 mb-2">
              <svg className="w-4 h-4 text-[#52B4F7]" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                  clipRule="evenodd"
                />
              </svg>
              <span className="text-gray-600 text-sm">Stamps</span>
            </div>
            <span className="text-gray-900 text-2xl font-bold">18</span>
          </div>
        </div>
      </div>

      {/* Menu Items */}
      <div className="px-6 mb-8">
        <div className="rounded-2xl bg-white border border-gray-200 overflow-hidden">
          <MenuItem icon={History} label="Transaction History" />
          <MenuItem icon={Users} label="Invite Friends" badge="Earn 100 pts" />
          <MenuItem icon={Globe} label="Language" value="English" />
          <MenuItem icon={FileText} label="Terms & Conditions" />
        </div>
      </div>

      {/* Stats */}
      <div className="px-6 mb-8">
        <h2 className="text-gray-900 text-lg font-bold mb-4">Your Stats</h2>
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl bg-white border border-gray-200 p-4 text-center">
            <div className="text-[#52B4F7] text-2xl font-bold">127</div>
            <div className="text-gray-600 text-xs mt-1">QR Scans</div>
          </div>
          <div className="rounded-2xl bg-white border border-gray-200 p-4 text-center">
            <div className="text-[#FEBF46] text-2xl font-bold">45</div>
            <div className="text-gray-600 text-xs mt-1">Missions</div>
          </div>
          <div className="rounded-2xl bg-white border border-gray-200 p-4 text-center">
            <div className="text-[#9A4EF9] text-2xl font-bold">8</div>
            <div className="text-gray-600 text-xs mt-1">Referrals</div>
          </div>
        </div>
      </div>

      {/* Logout */}
      <div className="px-6 pb-8">
        <button className="w-full flex items-center justify-center gap-2 py-4 rounded-full bg-[#FC6868]/10 border border-[#FC6868]/30 text-[#FC6868] font-semibold">
          <LogOut className="w-5 h-5" />
          Logout
        </button>
      </div>
    </div>
    </PWAWrapper>
  );
}

function MenuItem({
  icon: Icon,
  label,
  value,
  badge,
}: {
  icon: any;
  label: string;
  value?: string;
  badge?: string;
}) {
  return (
    <button className="w-full flex items-center justify-between p-4 border-b border-gray-100 last:border-b-0 hover:bg-gray-50 transition-colors">
      <div className="flex items-center gap-3">
        <Icon className="w-5 h-5 text-gray-600" />
        <span className="text-gray-900 font-semibold">{label}</span>
        {badge && (
          <span className="bg-[#4ADE80]/20 text-[#4ADE80] px-2 py-0.5 rounded-full text-xs font-semibold">
            {badge}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        {value && <span className="text-gray-600 text-sm">{value}</span>}
        <ChevronRight className="w-5 h-5 text-gray-400" />
      </div>
    </button>
  );
}
