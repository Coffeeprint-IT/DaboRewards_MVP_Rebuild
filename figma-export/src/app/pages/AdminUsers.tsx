import { AdminSidebar } from '../components/AdminSidebar';
import { Users, Search, Filter, MoreVertical, Mail, Phone, MapPin, Coins, Zap, Edit2, Trash2, Eye, X } from 'lucide-react';
import { useState } from 'react';

export function AdminUsers() {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTier, setSelectedTier] = useState<string>('all');
  const [showActionMenu, setShowActionMenu] = useState<string | null>(null);

  const users = [
    { id: 'U-001', name: 'Sarah Johnson', email: 'sarah.johnson@email.com', phone: '+1 234-567-8901', location: 'New York', points: 2450, tokens: 12, scans: 127, joined: '2024-01-15', status: 'active', tier: 'Dabo Captain' },
    { id: 'U-002', name: 'Michael Chen', email: 'michael.chen@email.com', phone: '+1 234-567-8902', location: 'Los Angeles', points: 3200, tokens: 18, scans: 156, joined: '2024-01-20', status: 'active', tier: 'Dabo Elite' },
    { id: 'U-003', name: 'Emily Rodriguez', email: 'emily.r@email.com', phone: '+1 234-567-8903', location: 'Chicago', points: 1850, tokens: 8, scans: 89, joined: '2024-02-01', status: 'active', tier: 'Dabo Scout' },
    { id: 'U-004', name: 'David Kim', email: 'david.kim@email.com', phone: '+1 234-567-8904', location: 'Houston', points: 950, tokens: 5, scans: 45, joined: '2024-02-15', status: 'active', tier: 'Dabo Rookie' },
    { id: 'U-005', name: 'Lisa Anderson', email: 'lisa.a@email.com', phone: '+1 234-567-8905', location: 'New York', points: 4100, tokens: 24, scans: 198, joined: '2023-12-10', status: 'active', tier: 'Dabo Elite' },
    { id: 'U-006', name: 'James Wilson', email: 'james.w@email.com', phone: '+1 234-567-8906', location: 'Miami', points: 650, tokens: 3, scans: 28, joined: '2024-03-01', status: 'inactive', tier: 'Dabo Rookie' },
  ];

  const filteredUsers = users.filter(user => {
    const matchesSearch = user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.location.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesTier = selectedTier === 'all' || user.tier === selectedTier;
    return matchesSearch && matchesTier;
  });

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />

      <div className="ml-64">
        <div className="p-8">
          {/* Header */}
          <div className="mb-8">
            <h1 className="text-gray-900 text-3xl font-bold">User Management</h1>
            <p className="text-gray-600 mt-2">Manage and monitor all platform users</p>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-4 gap-6 mb-8">
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Users className="w-5 h-5 text-[#9A4EF9]" />
                <span className="text-gray-600 text-sm">Total Users</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">18,942</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Users className="w-5 h-5 text-[#4ADE80]" />
                <span className="text-gray-600 text-sm">Active Users</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">16,234</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Users className="w-5 h-5 text-[#FEBF46]" />
                <span className="text-gray-600 text-sm">New This Month</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">1,234</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Users className="w-5 h-5 text-[#FC6868]" />
                <span className="text-gray-600 text-sm">Inactive</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">2,708</div>
            </div>
          </div>

          {/* Search and Filters */}
          <div className="mb-6">
            <div className="flex items-center gap-4">
              <div className="flex-1 relative">
                <Search className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search by name, email, or location..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-12 pr-4 py-3 rounded-2xl bg-white border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                />
              </div>
              <select
                value={selectedTier}
                onChange={(e) => setSelectedTier(e.target.value)}
                className="px-6 py-3 rounded-2xl bg-white border border-gray-200 text-gray-900 font-semibold hover:bg-gray-50 transition-colors focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
              >
                <option value="all">All Tiers</option>
                <option value="Dabo Elite">Dabo Elite</option>
                <option value="Dabo Captain">Dabo Captain</option>
                <option value="Dabo Scout">Dabo Scout</option>
                <option value="Dabo Rookie">Dabo Rookie</option>
              </select>
            </div>
          </div>

          {/* Users Table */}
          <div className="rounded-3xl bg-white border border-gray-200 overflow-hidden">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">User</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Contact</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Location</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Rewards</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Activity</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Status</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user) => (
                  <tr key={user.id} className="border-b border-gray-100 last:border-b-0 hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7] flex items-center justify-center">
                          <span className="text-white font-bold text-sm">{user.name.charAt(0)}</span>
                        </div>
                        <div>
                          <div className="text-gray-900 font-semibold text-sm">{user.name}</div>
                          <div className="text-gray-500 text-xs">ID: {user.id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs text-gray-600">
                          <Mail className="w-3 h-3" />
                          {user.email}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-gray-600">
                          <Phone className="w-3 h-3" />
                          {user.phone}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <MapPin className="w-4 h-4" />
                        {user.location}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs">
                          <Coins className="w-3 h-3 text-[#FEBF46]" />
                          <span className="text-gray-900 font-semibold">{user.points.toLocaleString()}</span>
                          <span className="text-gray-500">pts</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          <Zap className="w-3 h-3 text-[#9A4EF9]" />
                          <span className="text-gray-900 font-semibold">{user.tokens}</span>
                          <span className="text-gray-500">tokens</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-gray-900 font-semibold text-sm">{user.scans} scans</div>
                      <div className="text-gray-500 text-xs">Joined {user.joined}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="space-y-1">
                        <span className={`inline-block px-3 py-1 rounded-full text-xs font-semibold ${
                          user.status === 'active' ? 'bg-[#4ADE80]/20 text-[#4ADE80]' : 'bg-gray-200 text-gray-600'
                        }`}>
                          {user.status.charAt(0).toUpperCase() + user.status.slice(1)}
                        </span>
                        <div className={`text-xs font-semibold ${
                          user.tier === 'Dabo Elite' ? 'text-[#9A4EF9]' :
                          user.tier === 'Dabo Captain' ? 'text-[#FEBF46]' :
                          user.tier === 'Dabo Scout' ? 'text-[#52B4F7]' :
                          'text-gray-600'
                        }`}>
                          {user.tier}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="relative">
                        <button
                          onClick={() => setShowActionMenu(showActionMenu === user.id ? null : user.id)}
                          className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
                        >
                          <MoreVertical className="w-5 h-5 text-gray-600" />
                        </button>
                        {showActionMenu === user.id && (
                          <div className="absolute right-0 top-full mt-2 w-48 rounded-2xl bg-white border border-gray-200 shadow-lg z-10">
                            <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                              <Eye className="w-4 h-4 text-gray-600" />
                              <span className="text-gray-900 text-sm font-semibold">View Profile</span>
                            </button>
                            <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                              <Edit2 className="w-4 h-4 text-gray-600" />
                              <span className="text-gray-900 text-sm font-semibold">Edit User</span>
                            </button>
                            <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left border-t border-gray-100">
                              <Trash2 className="w-4 h-4 text-[#FC6868]" />
                              <span className="text-[#FC6868] text-sm font-semibold">Delete User</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
