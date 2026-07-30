import { AdminSidebar } from '../components/AdminSidebar';
import { Trophy, Search, Plus, MoreVertical, Calendar, Users, Target, X, Edit2, Trash2, Eye } from 'lucide-react';
import { useState } from 'react';

export function AdminCampaigns() {
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showActionMenu, setShowActionMenu] = useState<string | null>(null);

  const campaigns = [
    { id: 'C-001', title: 'Summer Grand Draw 2024', merchant: 'All Partners', prize: 'iPhone 15 Pro', participants: 12458, target: 15000, startDate: '2024-06-01', endDate: '2024-08-31', status: 'active', progress: 83 },
    { id: 'C-002', title: 'Holiday Giveaway', merchant: 'StarBucks Coffee', prize: '$500 Gift Card', participants: 8234, target: 10000, startDate: '2024-12-01', endDate: '2024-12-25', status: 'active', progress: 82 },
    { id: 'C-003', title: 'Gaming Setup Raffle', merchant: 'Pizza Hut', prize: 'PS5 Bundle', participants: 5621, target: 8000, startDate: '2024-03-15', endDate: '2024-04-30', status: 'active', progress: 70 },
    { id: 'C-004', title: 'Black Friday Bonanza', merchant: 'All Partners', prize: 'MacBook Air', participants: 3456, target: 20000, startDate: '2024-11-25', endDate: '2024-11-29', status: 'scheduled', progress: 17 },
    { id: 'C-005', title: 'Coffee Lover Challenge', merchant: 'Coffee Bean & Tea', prize: 'Free Coffee - 1 Year', participants: 2134, target: 5000, startDate: '2024-01-01', endDate: '2024-03-31', status: 'completed', progress: 100 },
    { id: 'C-006', title: 'Pizza Party Week', merchant: 'Pizza Hut', prize: '$100 Voucher', participants: 1876, target: 3000, startDate: '2024-02-14', endDate: '2024-02-21', status: 'completed', progress: 100 },
  ];

  const filteredCampaigns = campaigns.filter(campaign =>
    campaign.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    campaign.merchant.toLowerCase().includes(searchTerm.toLowerCase()) ||
    campaign.prize.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />

      <div className="ml-64">
        <div className="p-8">
          {/* Header */}
          <div className="mb-8">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-gray-900 text-3xl font-bold">Campaign Management</h1>
                <p className="text-gray-600 mt-2">Create and manage reward campaigns</p>
              </div>
              <button
                onClick={() => setShowCreateModal(true)}
                className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white font-semibold hover:opacity-90 transition-opacity"
              >
                <Plus className="w-5 h-5" />
                Create Campaign
              </button>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-4 gap-6 mb-8">
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Trophy className="w-5 h-5 text-[#9A4EF9]" />
                <span className="text-gray-600 text-sm">Total Campaigns</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">48</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Target className="w-5 h-5 text-[#4ADE80]" />
                <span className="text-gray-600 text-sm">Active</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">12</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Calendar className="w-5 h-5 text-[#FEBF46]" />
                <span className="text-gray-600 text-sm">Scheduled</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">8</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Users className="w-5 h-5 text-[#52B4F7]" />
                <span className="text-gray-600 text-sm">Total Participants</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">45.2K</div>
            </div>
          </div>

          {/* Search */}
          <div className="mb-6">
            <div className="relative">
              <Search className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search campaigns by name, merchant, or prize..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-12 pr-4 py-3 rounded-2xl bg-white border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
              />
            </div>
          </div>

          {/* Campaigns List */}
          <div className="space-y-4">
            {filteredCampaigns.map((campaign) => (
              <div key={campaign.id} className="rounded-3xl bg-white border border-gray-200 p-6 hover:shadow-lg transition-shadow">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-4 flex-1">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#FEBF46] to-[#F59E0B] flex items-center justify-center">
                      <Trophy className="w-8 h-8 text-white" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-1">
                        <h3 className="text-gray-900 font-bold text-lg">{campaign.title}</h3>
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                          campaign.status === 'active' ? 'bg-[#4ADE80]/20 text-[#4ADE80]' :
                          campaign.status === 'scheduled' ? 'bg-[#FEBF46]/20 text-[#FEBF46]' :
                          'bg-gray-200 text-gray-600'
                        }`}>
                          {campaign.status.charAt(0).toUpperCase() + campaign.status.slice(1)}
                        </span>
                      </div>
                      <p className="text-gray-600 text-sm mb-2">{campaign.merchant}</p>
                      <div className="flex items-center gap-4 text-sm text-gray-600">
                        <div className="flex items-center gap-1">
                          <Trophy className="w-4 h-4" />
                          Prize: {campaign.prize}
                        </div>
                        <div className="flex items-center gap-1">
                          <Calendar className="w-4 h-4" />
                          {campaign.startDate} - {campaign.endDate}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="relative">
                    <button
                      onClick={() => setShowActionMenu(showActionMenu === campaign.id ? null : campaign.id)}
                      className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
                    >
                      <MoreVertical className="w-5 h-5 text-gray-600" />
                    </button>
                    {showActionMenu === campaign.id && (
                      <div className="absolute right-0 top-full mt-2 w-48 rounded-2xl bg-white border border-gray-200 shadow-lg z-10">
                        <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                          <Eye className="w-4 h-4 text-gray-600" />
                          <span className="text-gray-900 text-sm font-semibold">View Details</span>
                        </button>
                        <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                          <Edit2 className="w-4 h-4 text-gray-600" />
                          <span className="text-gray-900 text-sm font-semibold">Edit Campaign</span>
                        </button>
                        <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left border-t border-gray-100">
                          <Trash2 className="w-4 h-4 text-[#FC6868]" />
                          <span className="text-[#FC6868] text-sm font-semibold">Delete</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-4 mb-4">
                  <div className="p-3 rounded-xl bg-gray-50">
                    <div className="text-gray-600 text-xs mb-1">Participants</div>
                    <div className="text-gray-900 font-bold text-lg">{campaign.participants.toLocaleString()}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-gray-50">
                    <div className="text-gray-600 text-xs mb-1">Target</div>
                    <div className="text-gray-900 font-bold text-lg">{campaign.target.toLocaleString()}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-gray-50">
                    <div className="text-gray-600 text-xs mb-1">Progress</div>
                    <div className="text-gray-900 font-bold text-lg">{campaign.progress}%</div>
                  </div>
                  <div className="p-3 rounded-xl bg-gray-50">
                    <div className="text-gray-600 text-xs mb-1">Remaining</div>
                    <div className="text-gray-900 font-bold text-lg">{(campaign.target - campaign.participants).toLocaleString()}</div>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] transition-all"
                    style={{ width: `${campaign.progress}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Create Campaign Modal */}
          {showCreateModal && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 px-6">
              <div className="bg-white rounded-3xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-gray-900 text-xl font-bold">Create New Campaign</h2>
                  <button
                    onClick={() => setShowCreateModal(false)}
                    className="p-2 rounded-full hover:bg-gray-100 transition-colors"
                  >
                    <X className="w-5 h-5 text-gray-600" />
                  </button>
                </div>

                <div className="space-y-4 mb-6">
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Campaign Title</label>
                    <input
                      type="text"
                      placeholder="e.g., Summer Grand Draw 2024"
                      className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Merchant</label>
                    <select className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50">
                      <option>All Partners</option>
                      <option>StarBucks Coffee</option>
                      <option>Pizza Hut</option>
                      <option>KFC</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Prize</label>
                    <input
                      type="text"
                      placeholder="e.g., iPhone 15 Pro"
                      className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-gray-600 text-sm mb-2">Start Date</label>
                      <input
                        type="date"
                        className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                      />
                    </div>
                    <div>
                      <label className="block text-gray-600 text-sm mb-2">End Date</label>
                      <input
                        type="date"
                        className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Target Participants</label>
                    <input
                      type="number"
                      placeholder="10000"
                      className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                    />
                  </div>
                </div>

                <div className="flex gap-3">
                  <button
                    onClick={() => setShowCreateModal(false)}
                    className="flex-1 py-3 rounded-full bg-gray-100 text-gray-900 font-semibold hover:bg-gray-200 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      setShowCreateModal(false);
                      // In real app, would create campaign here
                    }}
                    className="flex-1 py-3 rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white font-semibold hover:opacity-90 transition-opacity"
                  >
                    Create Campaign
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
