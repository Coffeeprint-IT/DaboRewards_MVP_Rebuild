import { AdminSidebar } from '../components/AdminSidebar';
import { Gift, Search, Plus, MoreVertical, TrendingUp, Package, X, Edit2, Trash2 } from 'lucide-react';
import { useState } from 'react';

export function AdminPrizes() {
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showActionMenu, setShowActionMenu] = useState<string | null>(null);

  const prizes = [
    { id: 'P-001', name: 'iPhone 15 Pro', category: 'Electronics', value: '$999', stock: 5, claimed: 2, available: 3, image: '📱', status: 'available' },
    { id: 'P-002', name: 'Free Coffee', category: 'F&B', value: '$5', stock: 500, claimed: 234, available: 266, image: '☕', status: 'available' },
    { id: 'P-003', name: '$100 Voucher', category: 'Voucher', value: '$100', stock: 100, claimed: 45, available: 55, image: '🎫', status: 'available' },
    { id: 'P-004', name: 'PlayStation 5', category: 'Electronics', value: '$499', stock: 3, claimed: 3, available: 0, image: '🎮', status: 'out_of_stock' },
    { id: 'P-005', name: 'MacBook Air', category: 'Electronics', value: '$1299', stock: 2, claimed: 0, available: 2, image: '💻', status: 'available' },
    { id: 'P-006', name: '$50 Gift Card', category: 'Voucher', value: '$50', stock: 200, claimed: 78, available: 122, image: '💳', status: 'available' },
    { id: 'P-007', name: 'Wireless Earbuds', category: 'Electronics', value: '$149', stock: 20, claimed: 12, available: 8, image: '🎧', status: 'available' },
    { id: 'P-008', name: 'Pizza Voucher', category: 'F&B', value: '$25', stock: 150, claimed: 89, available: 61, image: '🍕', status: 'available' },
  ];

  const filteredPrizes = prizes.filter(prize =>
    prize.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    prize.category.toLowerCase().includes(searchTerm.toLowerCase())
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
                <h1 className="text-gray-900 text-3xl font-bold">Prize Control</h1>
                <p className="text-gray-600 mt-2">Manage rewards and prize inventory</p>
              </div>
              <button
                onClick={() => setShowCreateModal(true)}
                className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white font-semibold hover:opacity-90 transition-opacity"
              >
                <Plus className="w-5 h-5" />
                Add Prize
              </button>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-4 gap-6 mb-8">
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Gift className="w-5 h-5 text-[#9A4EF9]" />
                <span className="text-gray-600 text-sm">Total Prizes</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">42</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Package className="w-5 h-5 text-[#52B4F7]" />
                <span className="text-gray-600 text-sm">Total Stock</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">980</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <TrendingUp className="w-5 h-5 text-[#4ADE80]" />
                <span className="text-gray-600 text-sm">Claimed</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">463</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Gift className="w-5 h-5 text-[#FEBF46]" />
                <span className="text-gray-600 text-sm">Available</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">517</div>
            </div>
          </div>

          {/* Search */}
          <div className="mb-6">
            <div className="relative">
              <Search className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search prizes by name or category..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-12 pr-4 py-3 rounded-2xl bg-white border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
              />
            </div>
          </div>

          {/* Prizes Grid */}
          <div className="grid grid-cols-3 gap-6">
            {filteredPrizes.map((prize) => (
              <div key={prize.id} className="rounded-3xl bg-white border border-gray-200 p-6 hover:shadow-lg transition-shadow">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3 flex-1">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#FEBF46] to-[#F59E0B] flex items-center justify-center text-3xl">
                      {prize.image}
                    </div>
                    <div className="flex-1">
                      <h3 className="text-gray-900 font-bold text-base mb-1">{prize.name}</h3>
                      <p className="text-gray-600 text-sm">{prize.category}</p>
                    </div>
                  </div>
                  <div className="relative">
                    <button
                      onClick={() => setShowActionMenu(showActionMenu === prize.id ? null : prize.id)}
                      className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
                    >
                      <MoreVertical className="w-5 h-5 text-gray-600" />
                    </button>
                    {showActionMenu === prize.id && (
                      <div className="absolute right-0 top-full mt-2 w-48 rounded-2xl bg-white border border-gray-200 shadow-lg z-10">
                        <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                          <Edit2 className="w-4 h-4 text-gray-600" />
                          <span className="text-gray-900 text-sm font-semibold">Edit Prize</span>
                        </button>
                        <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                          <Package className="w-4 h-4 text-gray-600" />
                          <span className="text-gray-900 text-sm font-semibold">Restock</span>
                        </button>
                        <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left border-t border-gray-100">
                          <Trash2 className="w-4 h-4 text-[#FC6868]" />
                          <span className="text-[#FC6868] text-sm font-semibold">Delete</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mb-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-gray-600 text-sm">Value</span>
                    <span className="text-gray-900 font-bold">{prize.value}</span>
                  </div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-gray-600 text-sm">Total Stock</span>
                    <span className="text-gray-900 font-bold">{prize.stock}</span>
                  </div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-gray-600 text-sm">Claimed</span>
                    <span className="text-[#FC6868] font-bold">{prize.claimed}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-600 text-sm">Available</span>
                    <span className="text-[#4ADE80] font-bold">{prize.available}</span>
                  </div>
                </div>

                {/* Stock Progress */}
                <div className="mb-4">
                  <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        prize.available === 0 ? 'bg-[#FC6868]' : prize.available < prize.stock * 0.2 ? 'bg-[#FEBF46]' : 'bg-[#4ADE80]'
                      }`}
                      style={{ width: `${(prize.available / prize.stock) * 100}%` }}
                    />
                  </div>
                </div>

                <span className={`inline-block w-full text-center px-3 py-2 rounded-xl text-sm font-semibold ${
                  prize.status === 'available' ? 'bg-[#4ADE80]/20 text-[#4ADE80]' : 'bg-[#FC6868]/20 text-[#FC6868]'
                }`}>
                  {prize.status === 'available' ? 'In Stock' : 'Out of Stock'}
                </span>
              </div>
            ))}
          </div>

          {/* Create Prize Modal */}
          {showCreateModal && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 px-6">
              <div className="bg-white rounded-3xl p-6 w-full max-w-md">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-gray-900 text-xl font-bold">Add New Prize</h2>
                  <button
                    onClick={() => setShowCreateModal(false)}
                    className="p-2 rounded-full hover:bg-gray-100 transition-colors"
                  >
                    <X className="w-5 h-5 text-gray-600" />
                  </button>
                </div>

                <div className="space-y-4 mb-6">
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Prize Name</label>
                    <input
                      type="text"
                      placeholder="e.g., iPhone 15 Pro"
                      className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Category</label>
                    <select className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50">
                      <option>Electronics</option>
                      <option>F&B</option>
                      <option>Voucher</option>
                      <option>Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Value ($)</label>
                    <input
                      type="number"
                      placeholder="999"
                      className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Initial Stock</label>
                    <input
                      type="number"
                      placeholder="100"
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
                      // In real app, would create prize here
                    }}
                    className="flex-1 py-3 rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white font-semibold hover:opacity-90 transition-opacity"
                  >
                    Add Prize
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
