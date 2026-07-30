import { AdminSidebar } from '../components/AdminSidebar';
import { QrCode, Users, Package, Trophy, Loader2 } from 'lucide-react';
import { useState, useEffect } from 'react';
import { getAdminDashboardStats, getWeeklyScanData, listAdminRedemptions } from '@dabo/services';
import type { AdminDashboardStats } from '@dabo/services';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';

export function AdminDashboard() {
  const [stats, setStats]     = useState<AdminDashboardStats | null>(null);
  const [scanData, setScanData] = useState<{ name: string; scans: number }[]>([]);
  const [redemptions, setRedemptions] = useState({ active: 0, used: 0, expired: 0 });
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    Promise.all([
      getAdminDashboardStats().then(setStats),
      getWeeklyScanData().then(setScanData),
      listAdminRedemptions(1000).then((rows) => setRedemptions({
        active:  rows.filter((r) => r.status === 'active').length,
        used:    rows.filter((r) => r.status === 'used').length,
        expired: rows.filter((r) => r.status === 'expired').length,
      })).catch(() => null),
    ]).finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">
          <div className="mb-8">
            <h1 className="text-gray-900 text-3xl font-bold">Dashboard</h1>
            <p className="text-gray-600 mt-2">Overview of your platform performance</p>
          </div>

          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : (
            <>
              {/* Stats Grid */}
              <div className="grid grid-cols-4 gap-6 mb-8">
                <StatCard icon={Users}   label="Total Users"     value={stats?.totalUsers    ?? 0} color="#52B4F7" />
                <StatCard icon={QrCode}  label="Total Scans"     value={stats?.totalScans    ?? 0} color="#8215E8" />
                <StatCard icon={Package} label="Active QR Codes" value={stats?.activeQRCodes ?? 0} color="#FEBF46" />
                <StatCard icon={Trophy}  label="Active Campaigns" value={stats?.activeCampaigns ?? 0} color="#FC6868" />
              </div>

              {/* Charts */}
              <div className="grid grid-cols-2 gap-6">
                {/* Weekly scans */}
                <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
                  <h3 className="text-gray-900 font-bold text-lg mb-4">Weekly Scan Activity</h3>
                  {scanData.length === 0 ? (
                    <div className="h-64 flex items-center justify-center text-gray-400">No scan data yet</div>
                  ) : (
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart data={scanData}>
                        <defs>
                          <linearGradient id="scanGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#8215E8" />
                            <stop offset="100%" stopColor="#5B0EA6" />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                        <XAxis dataKey="name" stroke="#6B7280" />
                        <YAxis stroke="#6B7280" />
                        <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #E5E7EB', borderRadius: '12px' }} />
                        <Bar dataKey="scans" fill="url(#scanGrad)" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>

                {/* Batch stats */}
                <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
                  <h3 className="text-gray-900 font-bold text-lg mb-4">QR Batch Summary</h3>
                  <div className="space-y-4">
                    <SummaryRow label="Total Batches Generated" value={stats?.totalBatches ?? 0} color="#8215E8" />
                    <SummaryRow label="Active QR Codes" value={stats?.activeQRCodes ?? 0} color="#4ADE80" />
                    <SummaryRow label="Total Users" value={stats?.totalUsers ?? 0} color="#52B4F7" />
                    <SummaryRow label="Total Scans" value={stats?.totalScans ?? 0} color="#FEBF46" />
                  </div>
                </div>
              </div>

              {/* Reward redemptions summary */}
              <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm mt-6">
                <h3 className="text-gray-900 font-bold text-lg mb-4">Reward Redemptions</h3>
                <div className="grid grid-cols-3 gap-4">
                  <SummaryRow label="Active" value={redemptions.active} color="#4ADE80" />
                  <SummaryRow label="Used" value={redemptions.used} color="#8215E8" />
                  <SummaryRow label="Expired" value={redemptions.expired} color="#FC6868" />
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, color }: { icon: React.ElementType; label: string; value: number; color: string }) {
  return (
    <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
      <div className="flex items-start justify-between mb-4">
        <div className="w-12 h-12 rounded-2xl flex items-center justify-center" style={{ backgroundColor: `${color}15` }}>
          <Icon className="w-6 h-6" style={{ color }} />
        </div>
      </div>
      <p className="text-gray-600 text-sm mb-1">{label}</p>
      <p className="text-gray-900 text-3xl font-bold">{value.toLocaleString()}</p>
    </div>
  );
}

function SummaryRow({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50">
      <span className="text-gray-700 text-sm font-medium">{label}</span>
      <span className="font-bold text-lg" style={{ color }}>{value.toLocaleString()}</span>
    </div>
  );
}
