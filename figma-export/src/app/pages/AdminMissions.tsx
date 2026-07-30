import { AdminSidebar } from '../components/AdminSidebar';
import { Target, Search, Plus, MoreVertical, CheckCircle2, Coins, Zap, Calendar, X, Edit2, Trash2, Power } from 'lucide-react';
import { useState } from 'react';

export function AdminMissions() {
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showActionMenu, setShowActionMenu] = useState<string | null>(null);

  const missions = [
    { id: 'MS-001', title: 'Daily Check-In', type: 'Daily', reward: '1 Token', rewardType: 'tokens', completions: 8945, active: true, created: '2024-01-01', icon: '🎯' },
    { id: 'MS-002', title: 'Scan 5 QR Codes', type: 'Daily', reward: '50 Points', rewardType: 'points', completions: 6234, active: true, created: '2024-01-01', icon: '📱' },
    { id: 'MS-003', title: 'Visit 3 Different Merchants', type: 'Weekly', reward: '100 Points', rewardType: 'points', completions: 3456, active: true, created: '2024-01-15', icon: '🏪' },
    { id: 'MS-004', title: 'Complete 10 Scans', type: 'Weekly', reward: '2 Tokens', rewardType: 'tokens', completions: 2134, active: true, created: '2024-01-20', icon: '⚡' },
    { id: 'MS-005', title: 'Refer a Friend', type: 'Special', reward: '200 Points', rewardType: 'points', completions: 1678, active: true, created: '2024-02-01', icon: '👥' },
    { id: 'MS-006', title: 'Birthday Bonus', type: 'Special', reward: '5 Tokens', rewardType: 'tokens', completions: 234, active: true, created: '2024-01-01', icon: '🎂' },
    { id: 'MS-007', title: 'First Time Scanner', type: 'One-Time', reward: '25 Points', rewardType: 'points', completions: 5621, active: false, created: '2023-12-01', icon: '🌟' },
  ];

  const filteredMissions = missions.filter(mission =>
    mission.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    mission.type.toLowerCase().includes(searchTerm.toLowerCase())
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
                <h1 className="text-gray-900 text-3xl font-bold">Mission Management</h1>
                <p className="text-gray-600 mt-2">Create and manage user missions</p>
              </div>
              <button
                onClick={() => setShowCreateModal(true)}
                className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white font-semibold hover:opacity-90 transition-opacity"
              >
                <Plus className="w-5 h-5" />
                Create Mission
              </button>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-4 gap-6 mb-8">
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Target className="w-5 h-5 text-[#9A4EF9]" />
                <span className="text-gray-600 text-sm">Total Missions</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">24</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <CheckCircle2 className="w-5 h-5 text-[#4ADE80]" />
                <span className="text-gray-600 text-sm">Active Missions</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">18</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <CheckCircle2 className="w-5 h-5 text-[#52B4F7]" />
                <span className="text-gray-600 text-sm">Total Completions</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">28.3K</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Coins className="w-5 h-5 text-[#FEBF46]" />
                <span className="text-gray-600 text-sm">Rewards Issued</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">1.2M</div>
            </div>
          </div>

          {/* Search */}
          <div className="mb-6">
            <div className="relative">
              <Search className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search missions by name or type..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-12 pr-4 py-3 rounded-2xl bg-white border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
              />
            </div>
          </div>

          {/* Missions Grid */}
          <div className="grid grid-cols-2 gap-6">
            {filteredMissions.map((mission) => (
              <div key={mission.id} className="rounded-3xl bg-white border border-gray-200 p-6 hover:shadow-lg transition-shadow">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-4 flex-1">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7] flex items-center justify-center text-3xl">
                      {mission.icon}
                    </div>
                    <div className="flex-1">
                      <h3 className="text-gray-900 font-bold text-lg mb-1">{mission.title}</h3>
                      <div className="flex items-center gap-2">
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                          mission.type === 'Daily' ? 'bg-[#52B4F7]/20 text-[#52B4F7]' :
                          mission.type === 'Weekly' ? 'bg-[#9A4EF9]/20 text-[#9A4EF9]' :
                          mission.type === 'Special' ? 'bg-[#FEBF46]/20 text-[#FEBF46]' :
                          'bg-gray-200 text-gray-600'
                        }`}>
                          {mission.type}
                        </span>
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                          mission.active ? 'bg-[#4ADE80]/20 text-[#4ADE80]' : 'bg-gray-200 text-gray-600'
                        }`}>
                          {mission.active ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="relative">
                    <button
                      onClick={() => setShowActionMenu(showActionMenu === mission.id ? null : mission.id)}
                      className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
                    >
                      <MoreVertical className="w-5 h-5 text-gray-600" />
                    </button>
                    {showActionMenu === mission.id && (
                      <div className="absolute right-0 top-full mt-2 w-48 rounded-2xl bg-white border border-gray-200 shadow-lg z-10">
                        <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                          <Edit2 className="w-4 h-4 text-gray-600" />
                          <span className="text-gray-900 text-sm font-semibold">Edit Mission</span>
                        </button>
                        <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                          <Power className="w-4 h-4 text-gray-600" />
                          <span className="text-gray-900 text-sm font-semibold">
                            {mission.active ? 'Deactivate' : 'Activate'}
                          </span>
                        </button>
                        <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left border-t border-gray-100">
                          <Trash2 className="w-4 h-4 text-[#FC6868]" />
                          <span className="text-[#FC6868] text-sm font-semibold">Delete</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 mb-4">
                  <div className="p-3 rounded-xl bg-gray-50">
                    <div className="flex items-center gap-1 mb-1">
                      {mission.rewardType === 'tokens' ? (
                        <Zap className="w-4 h-4 text-[#9A4EF9]" />
                      ) : (
                        <Coins className="w-4 h-4 text-[#FEBF46]" />
                      )}
                      <span className="text-gray-600 text-xs">Reward</span>
                    </div>
                    <div className="text-gray-900 font-bold text-sm">{mission.reward}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-gray-50">
                    <div className="flex items-center gap-1 mb-1">
                      <CheckCircle2 className="w-4 h-4 text-[#4ADE80]" />
                      <span className="text-gray-600 text-xs">Completions</span>
                    </div>
                    <div className="text-gray-900 font-bold text-sm">{mission.completions.toLocaleString()}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-gray-50">
                    <div className="flex items-center gap-1 mb-1">
                      <Calendar className="w-4 h-4 text-[#52B4F7]" />
                      <span className="text-gray-600 text-xs">Created</span>
                    </div>
                    <div className="text-gray-900 font-bold text-sm">{mission.created}</div>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      // In real app, would open edit modal
                      console.log('Edit mission:', mission.id);
                    }}
                    className="flex-1 py-2 rounded-xl bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
                  >
                    Edit Mission
                  </button>
                  <button
                    onClick={() => {
                      // In real app, would toggle active status
                      console.log('Toggle mission:', mission.id, mission.active);
                    }}
                    className="px-4 py-2 rounded-xl bg-gray-100 text-gray-900 text-sm font-semibold hover:bg-gray-200 transition-colors"
                  >
                    {mission.active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Create Mission Modal */}
          {showCreateModal && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 px-6">
              <div className="bg-white rounded-3xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-gray-900 text-xl font-bold">Create New Mission</h2>
                  <button
                    onClick={() => setShowCreateModal(false)}
                    className="p-2 rounded-full hover:bg-gray-100 transition-colors"
                  >
                    <X className="w-5 h-5 text-gray-600" />
                  </button>
                </div>

                <div className="space-y-4 mb-6">
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Mission Title</label>
                    <input
                      type="text"
                      placeholder="e.g., Daily Check-In"
                      className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Mission Type</label>
                    <select className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50">
                      <option>Daily</option>
                      <option>Weekly</option>
                      <option>Special</option>
                      <option>One-Time</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Reward Type</label>
                    <select className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50">
                      <option>Points</option>
                      <option>Tokens</option>
                      <option>Tickets</option>
                      <option>Stamps</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Reward Amount</label>
                    <input
                      type="number"
                      placeholder="50"
                      className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Description</label>
                    <textarea
                      placeholder="Describe the mission requirements..."
                      rows={3}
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
                      // In real app, would create mission here
                    }}
                    className="flex-1 py-3 rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white font-semibold hover:opacity-90 transition-opacity"
                  >
                    Create Mission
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
