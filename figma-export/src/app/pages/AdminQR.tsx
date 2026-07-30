import { AdminSidebar } from '../components/AdminSidebar';
import { QrCode, Search, Plus, Download, MoreVertical, CheckCircle2, XCircle, Clock, X, Edit2, Trash2 } from 'lucide-react';
import { useState } from 'react';

export function AdminQR() {
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showActionMenu, setShowActionMenu] = useState<string | null>(null);

  const qrCodes = [
    { id: 'QR-001', code: 'DABO-STAR-001', merchant: 'StarBucks Coffee', location: 'Times Square', scans: 1245, status: 'active', created: '2024-01-15', lastScan: '2 mins ago' },
    { id: 'QR-002', code: 'DABO-COFFEE-002', merchant: 'Coffee Bean & Tea', location: 'Central Park', scans: 892, status: 'active', created: '2024-01-16', lastScan: '15 mins ago' },
    { id: 'QR-003', code: 'DABO-PIZZA-003', merchant: 'Pizza Hut', location: 'Brooklyn', scans: 654, status: 'active', created: '2024-01-18', lastScan: '1 hour ago' },
    { id: 'QR-004', code: 'DABO-KFC-004', merchant: 'KFC', location: 'Manhattan', scans: 423, status: 'inactive', created: '2024-01-20', lastScan: '2 days ago' },
    { id: 'QR-005', code: 'DABO-BURGER-005', merchant: "McDonald's", location: 'Queens', scans: 1567, status: 'active', created: '2024-01-22', lastScan: '5 mins ago' },
    { id: 'QR-006', code: 'DABO-DONUT-006', merchant: 'Dunkin Donuts', location: 'Bronx', scans: 234, status: 'expired', created: '2023-12-10', lastScan: '1 week ago' },
  ];

  const filteredQRCodes = qrCodes.filter(qr =>
    qr.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
    qr.merchant.toLowerCase().includes(searchTerm.toLowerCase()) ||
    qr.location.toLowerCase().includes(searchTerm.toLowerCase())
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
                <h1 className="text-gray-900 text-3xl font-bold">QR Management</h1>
                <p className="text-gray-600 mt-2">Manage and monitor all QR codes</p>
              </div>
              <button
                onClick={() => setShowCreateModal(true)}
                className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white font-semibold hover:opacity-90 transition-opacity"
              >
                <Plus className="w-5 h-5" />
                Generate New QR
              </button>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-4 gap-6 mb-8">
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <QrCode className="w-5 h-5 text-[#9A4EF9]" />
                <span className="text-gray-600 text-sm">Total QR Codes</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">2,456</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <CheckCircle2 className="w-5 h-5 text-[#4ADE80]" />
                <span className="text-gray-600 text-sm">Active</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">2,103</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Clock className="w-5 h-5 text-[#FEBF46]" />
                <span className="text-gray-600 text-sm">Inactive</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">245</div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <XCircle className="w-5 h-5 text-[#FC6868]" />
                <span className="text-gray-600 text-sm">Expired</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold">108</div>
            </div>
          </div>

          {/* Search and Filters */}
          <div className="mb-6">
            <div className="flex items-center gap-4">
              <div className="flex-1 relative">
                <Search className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search by QR code, merchant, or location..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-12 pr-4 py-3 rounded-2xl bg-white border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                />
              </div>
              <button className="px-6 py-3 rounded-2xl bg-white border border-gray-200 text-gray-900 font-semibold hover:bg-gray-50 transition-colors flex items-center gap-2">
                <Download className="w-5 h-5" />
                Export
              </button>
            </div>
          </div>

          {/* QR Codes Table */}
          <div className="rounded-3xl bg-white border border-gray-200 overflow-hidden">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">QR Code</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Merchant</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Location</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Scans</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Status</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Last Scan</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredQRCodes.map((qr, i) => (
                  <tr key={qr.id} className="border-b border-gray-100 last:border-b-0 hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7] flex items-center justify-center">
                          <QrCode className="w-5 h-5 text-white" />
                        </div>
                        <div>
                          <div className="text-gray-900 font-semibold text-sm">{qr.code}</div>
                          <div className="text-gray-500 text-xs">ID: {qr.id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-gray-900 text-sm">{qr.merchant}</td>
                    <td className="px-6 py-4 text-gray-600 text-sm">{qr.location}</td>
                    <td className="px-6 py-4">
                      <div className="text-gray-900 font-semibold text-sm">{qr.scans.toLocaleString()}</div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                        qr.status === 'active' ? 'bg-[#4ADE80]/20 text-[#4ADE80]' :
                        qr.status === 'inactive' ? 'bg-[#FEBF46]/20 text-[#FEBF46]' :
                        'bg-[#FC6868]/20 text-[#FC6868]'
                      }`}>
                        {qr.status.charAt(0).toUpperCase() + qr.status.slice(1)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-gray-600 text-sm">{qr.lastScan}</td>
                    <td className="px-6 py-4">
                      <div className="relative">
                        <button
                          onClick={() => setShowActionMenu(showActionMenu === qr.id ? null : qr.id)}
                          className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
                        >
                          <MoreVertical className="w-5 h-5 text-gray-600" />
                        </button>
                        {showActionMenu === qr.id && (
                          <div className="absolute right-0 top-full mt-2 w-48 rounded-2xl bg-white border border-gray-200 shadow-lg z-10">
                            <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                              <Edit2 className="w-4 h-4 text-gray-600" />
                              <span className="text-gray-900 text-sm font-semibold">Edit QR</span>
                            </button>
                            <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
                              <Download className="w-4 h-4 text-gray-600" />
                              <span className="text-gray-900 text-sm font-semibold">Download QR</span>
                            </button>
                            <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left border-t border-gray-100">
                              <Trash2 className="w-4 h-4 text-[#FC6868]" />
                              <span className="text-[#FC6868] text-sm font-semibold">Delete</span>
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

          {/* Create QR Modal */}
          {showCreateModal && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 px-6">
              <div className="bg-white rounded-3xl p-6 w-full max-w-md">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-gray-900 text-xl font-bold">Generate New QR Code</h2>
                  <button
                    onClick={() => setShowCreateModal(false)}
                    className="p-2 rounded-full hover:bg-gray-100 transition-colors"
                  >
                    <X className="w-5 h-5 text-gray-600" />
                  </button>
                </div>

                <div className="space-y-4 mb-6">
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Merchant</label>
                    <select className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50">
                      <option>Select Merchant</option>
                      <option>StarBucks Coffee</option>
                      <option>Coffee Bean & Tea</option>
                      <option>Pizza Hut</option>
                      <option>KFC</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">Location</label>
                    <input
                      type="text"
                      placeholder="e.g., Times Square"
                      className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-600 text-sm mb-2">QR Code Type</label>
                    <select className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#9A4EF9]/50">
                      <option>Single Use</option>
                      <option>Multi Use</option>
                      <option>Campaign Specific</option>
                    </select>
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
                      // In real app, would generate QR code here
                    }}
                    className="flex-1 py-3 rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white font-semibold hover:opacity-90 transition-opacity"
                  >
                    Generate QR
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
