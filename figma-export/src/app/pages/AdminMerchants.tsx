import { AdminSidebar } from '../components/AdminSidebar';
import { Store, Search, Plus, MoreVertical, MapPin, Phone, Mail, TrendingUp, X, Edit2, Trash2, Eye } from 'lucide-react';
import { useState } from 'react';

export function AdminMerchants() {
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showActionMenu, setShowActionMenu] = useState<string | null>(null);

  const merchants = [
    { id: 'M-001', name: 'StarBucks Coffee', category: 'Cafe', outlets: 5, totalScans: 12458, activeQRs: 5, email: 'partnership@starbucks.com', phone: '+1 234-567-8901', address: '123 Main St, New York', status: 'active', joined: '2023-11-15' },
    { id: 'M-002', name: 'Coffee Bean & Tea', category: 'Cafe', outlets: 3, totalScans: 8234, activeQRs: 3, email: 'info@coffeebean.com', phone: '+1 234-567-8902', address: '456 Park Ave, New York', status: 'active', joined: '2023-12-01' },
    { id: 'M-003', name: 'Pizza Hut', category: 'Restaurant', outlets: 7, totalScans: 15621, activeQRs: 7, email: 'partner@pizzahut.com', phone: '+1 234-567-8903', address: '789 Broadway, New York', status: 'active', joined: '2023-10-20' },
    { id: 'M-004', name: 'KFC', category: 'Fast Food', outlets: 4, totalScans: 9876, activeQRs: 4, email: 'business@kfc.com', phone: '+1 234-567-8904', address: '321 5th Ave, New York', status: 'active', joined: '2024-01-05' },
    { id: 'M-005', name: "McDonald's", category: 'Fast Food', outlets: 8, totalScans: 18543, activeQRs: 8, email: 'partners@mcdonalds.com', phone: '+1 234-567-8905', address: '654 Madison Ave, New York', status: 'active', joined: '2023-09-10' },
    { id: 'M-006', name: 'Dunkin Donuts', category: 'Cafe', outlets: 2, totalScans: 4532, activeQRs: 1, email: 'info@dunkin.com', phone: '+1 234-567-8906', address: '987 Lexington Ave, New York', status: 'pending', joined: '2024-02-01' },
  ];

  const filteredMerchants = merchants.filter(merchant =>
    merchant.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    merchant.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
    merchant.address.toLowerCase().includes(searchTerm.toLowerCase())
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
                <h1 className="text-gray-900 text-3xl font-bold">Merchant Management</h1>
                <p className="text-gray-600 mt-2">Manage partner merchants and outlets</p>
              </div>
              <button
                onClick={() => setShowCreateModal(true)}
                className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white font-semibold hover:opacity-90 transition-opacity"
              >
                <Plus className="w-5 h-5" />
                Add Merchant
              </button>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-4 gap-6 mb-8">
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Store className="w-5 h-5 text-[#9A4EF9]" />
                <span className="text-gray-600 text-sm">Total Merchants</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">156</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <MapPin className="w-5 h-5 text-[#52B4F7]" />
                <span className="text-gray-600 text-sm">Total Outlets</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">487</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <TrendingUp className="w-5 h-5 text-[#4ADE80]" />
                <span className="text-gray-600 text-sm">Active Merchants</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">142</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Store className="w-5 h-5 text-[#FEBF46]" />
                <span className="text-gray-600 text-sm">Pending Review</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">14</div>
            </div>
          </div>

          {/* Search */}
          <div className="mb-6">
            <div className="relative">
              <Search className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by merchant name, category, or location..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-12 pr-4 py-3 rounded-2xl bg-white border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
              />
            </div>
          </div>

          {/* Merchants Grid */}
          <div className="grid grid-cols-2 gap-6">
            {filteredMerchants.map((merchant) => (
              <div key={merchant.id} className="rounded-3xl bg-white border border-gray-200 p-6 hover:shadow-lg transition-shadow">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7] flex items-center justify-center">
                      <Store className="w-8 h-8 text-white" />
                    </div>
                    <div>
                      <h3 className="text-gray-900 font-bold text-lg">{merchant.name}</h3>
                      <p className="text-gray-600 text-sm">{merchant.category}</p>
                      <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                        merchant.status === 'active' ? 'bg-[#4ADE80]/20 text-[#4ADE80]' : 'bg-[#FEBF46]/20 text-[#FEBF46]'
                      }`}>
                        {merchant.status.charAt(0).toUpperCase() + merchant.status.slice(1)}
                      </span>
                    </div>
                  </div>
                  <div className="relative">
                    <button
                      onClick={() => setShowActionMenu(showActionMenu === merchant.id ? null : merchant.id)}
                      className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
                    >
                      <MoreVertical className="w-5 h-5 text-gray-600" />
                    </button>
                    {showActionMenu === merchant.id && (
                      <div className="absolute right-0 top-full mt-2 w-48 rounded-2xl bg-white border border-gray-200 shadow-lg z-10">
                        <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                          <Eye className="w-4 h-4 text-gray-600" />
                          <span className="text-gray-900 text-sm font-semibold">View Details</span>
                        </button>
                        <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                          <Edit2 className="w-4 h-4 text-gray-600" />
                          <span className="text-gray-900 text-sm font-semibold">Edit Merchant</span>
                        </button>
                        <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left border-t border-gray-100">
                          <Trash2 className="w-4 h-4 text-[#FC6868]" />
                          <span className="text-[#FC6868] text-sm font-semibold">Delete</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2 mb-4">
                  <div className="flex items-center gap-2 text-sm text-gray-600">
                    <MapPin className="w-4 h-4" />
                    {merchant.address}
                  </div>
                  <div className="flex items-center gap-2 text-sm text-gray-600">
                    <Phone className="w-4 h-4" />
                    {merchant.phone}
                  </div>
                  <div className="flex items-center gap-2 text-sm text-gray-600">
                    <Mail className="w-4 h-4" />
                    {merchant.email}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-4 border-t border-gray-100">
                  <div>
                    <div className="text-gray-600 text-xs mb-1">Outlets</div>
                    <div className="text-gray-900 font-bold">{merchant.outlets}</div>
                  </div>
                  <div>
                    <div className="text-gray-600 text-xs mb-1">Total Scans</div>
                    <div className="text-gray-900 font-bold">{merchant.totalScans.toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-gray-600 text-xs mb-1">Active QRs</div>
                    <div className="text-gray-900 font-bold">{merchant.activeQRs}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Create Merchant Modal */}
          {showCreateModal && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 px-6">
              <div className="bg-white rounded-3xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-gray-900 text-xl font-bold">Add New Merchant</h2>
                  <button
                    onClick={() => setShowCreateModal(false)}
                    className="p-2 rounded-full hover:bg-gray-100 transition-colors"
                  >
                    <X className="w-5 h-5 text-gray-600" />
                  </button>
                </div>

                <div className="space-y-4 mb-6">
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Merchant Name</label>
                    <input
                      type="text"
                      placeholder="e.g., StarBucks Coffee"
                      className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Category</label>
                    <select className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50">
                      <option>Select Category</option>
                      <option>Cafe</option>
                      <option>Restaurant</option>
                      <option>Fast Food</option>
                      <option>Retail</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Email</label>
                    <input
                      type="email"
                      placeholder="merchant@example.com"
                      className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Phone</label>
                    <input
                      type="tel"
                      placeholder="+1 234-567-8900"
                      className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Address</label>
                    <input
                      type="text"
                      placeholder="123 Main St, New York"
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
                      // In real app, would create merchant here
                    }}
                    className="flex-1 py-3 rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white font-semibold hover:opacity-90 transition-opacity"
                  >
                    Add Merchant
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
