import { AdminSidebar } from '../components/AdminSidebar';
import { TrendingUp, TrendingDown, QrCode, Users, Coins, Zap, Trophy, Target } from 'lucide-react';
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

const scanData = [
  { id: 'mon', name: 'Mon', scans: 245 },
  { id: 'tue', name: 'Tue', scans: 312 },
  { id: 'wed', name: 'Wed', scans: 289 },
  { id: 'thu', name: 'Thu', scans: 398 },
  { id: 'fri', name: 'Fri', scans: 456 },
  { id: 'sat', name: 'Sat', scans: 523 },
  { id: 'sun', name: 'Sun', scans: 412 },
];

const campaignData = [
  { id: 'summer', name: 'Summer Draw', participants: 12458 },
  { id: 'holiday', name: 'Holiday Give', participants: 8234 },
  { id: 'gaming', name: 'Gaming Setup', participants: 5621 },
  { id: 'black', name: 'Black Friday', participants: 3456 },
];

const locationData = [
  { id: 'ny', name: 'New York', value: 3245, color: '#9A4EF9' },
  { id: 'la', name: 'Los Angeles', value: 2834, color: '#FEBF46' },
  { id: 'chi', name: 'Chicago', value: 2156, color: '#52B4F7' },
  { id: 'hou', name: 'Houston', value: 1876, color: '#FC6868' },
  { id: 'oth', name: 'Others', value: 4521, color: '#B794F6' },
];

export function AdminDashboard() {
  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />

      <div className="ml-64">
        <div className="p-8">
          {/* Header */}
          <div className="mb-8">
            <h1 className="text-gray-900 text-3xl font-bold">Dashboard</h1>
            <p className="text-gray-600 mt-2">Overview of your platform performance</p>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-4 gap-6 mb-8">
            <StatCard
              icon={QrCode}
              label="Total Scans"
              value="45,231"
              change="+12.5%"
              trending="up"
              color="#9A4EF9"
            />
            <StatCard
              icon={Users}
              label="Active Users"
              value="18,942"
              change="+8.2%"
              trending="up"
              color="#52B4F7"
            />
            <StatCard
              icon={Coins}
              label="Points Issued"
              value="2.4M"
              change="+15.3%"
              trending="up"
              color="#FEBF46"
            />
            <StatCard
              icon={Zap}
              label="Token Usage"
              value="12,458"
              change="-3.1%"
              trending="down"
              color="#FC6868"
            />
          </div>

          {/* Charts Row 1 */}
          <div className="grid grid-cols-2 gap-6 mb-6">
            {/* Scan Activity Chart */}
            <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
              <h3 className="text-gray-900 font-bold text-lg mb-4">Weekly Scan Activity</h3>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={scanData}>
                  <defs>
                    <linearGradient id="adminDashboardScanGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#9A4EF9" stopOpacity={1} />
                      <stop offset="100%" stopColor="#6B2CC7" stopOpacity={1} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="name" stroke="#6B7280" />
                  <YAxis stroke="#6B7280" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E5E7EB',
                      borderRadius: '12px',
                      color: '#1F2937',
                    }}
                  />
                  <Bar dataKey="scans" name="Scans" fill="url(#adminDashboardScanGradient)" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Location Analytics */}
            <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
              <h3 className="text-gray-900 font-bold text-lg mb-4">User Distribution by Location</h3>
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={locationData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                    outerRadius={100}
                    fill="#8884d8"
                    dataKey="value"
                    nameKey="name"
                  >
                    {locationData.map((entry) => (
                      <Cell key={`location-cell-${entry.id}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E5E7EB',
                      borderRadius: '12px',
                      color: '#1F2937',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Charts Row 2 */}
          <div className="grid grid-cols-2 gap-6 mb-6">
            {/* Campaign Performance */}
            <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
              <h3 className="text-gray-900 font-bold text-lg mb-4">Campaign Performance</h3>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={campaignData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis type="number" stroke="#6B7280" />
                  <YAxis dataKey="name" type="category" stroke="#6B7280" width={100} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E5E7EB',
                      borderRadius: '12px',
                      color: '#1F2937',
                    }}
                  />
                  <Bar dataKey="participants" name="Participants" fill="#FEBF46" radius={[0, 8, 8, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Merchant Ranking */}
            <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
              <h3 className="text-gray-900 font-bold text-lg mb-4">Top Merchants</h3>
              <div className="space-y-3">
                {[
                  { id: 'm1', name: 'StarBucks Coffee', scans: 2456, change: '+15%' },
                  { id: 'm2', name: 'Coffee Bean & Tea', scans: 1834, change: '+12%' },
                  { id: 'm3', name: 'Pizza Hut', scans: 1623, change: '+8%' },
                  { id: 'm4', name: 'KFC', scans: 1445, change: '+5%' },
                  { id: 'm5', name: "McDonald's", scans: 1289, change: '+3%' },
                ].map((merchant, i) => (
                  <div
                    key={merchant.id}
                    className="flex items-center justify-between p-4 rounded-2xl bg-gray-50 border border-gray-100"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7] flex items-center justify-center">
                        <span className="text-white font-bold">{i + 1}</span>
                      </div>
                      <div>
                        <h4 className="text-gray-900 font-semibold text-sm">{merchant.name}</h4>
                        <p className="text-gray-500 text-xs">{merchant.scans.toLocaleString()} scans</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 text-[#4ADE80] text-sm font-semibold">
                      <TrendingUp className="w-4 h-4" />
                      {merchant.change}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Mission Completion Stats */}
          <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
            <h3 className="text-gray-900 font-bold text-lg mb-4">Mission Completion Rate</h3>
            <div className="grid grid-cols-4 gap-4">
              {[
                { id: 'daily', type: 'Daily Missions', completed: 8945, total: 12000, color: '#9A4EF9' },
                { id: 'weekly', type: 'Weekly Missions', completed: 3456, total: 5000, color: '#FEBF46' },
                { id: 'campaign', type: 'Campaign Missions', completed: 2134, total: 3500, color: '#52B4F7' },
                { id: 'referral', type: 'Referral Missions', completed: 1678, total: 2500, color: '#FC6868' },
              ].map((mission) => {
                const percentage = (mission.completed / mission.total) * 100;
                return (
                  <div key={mission.id} className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
                    <div className="flex items-center gap-2 mb-2">
                      <Target className="w-4 h-4" style={{ color: mission.color }} />
                      <h4 className="text-gray-700 text-sm font-semibold">{mission.type}</h4>
                    </div>
                    <div className="mb-2">
                      <div className="text-gray-900 text-2xl font-bold">{percentage.toFixed(0)}%</div>
                      <div className="text-gray-500 text-xs">
                        {mission.completed.toLocaleString()} / {mission.total.toLocaleString()}
                      </div>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${percentage}%`,
                          backgroundColor: mission.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  change,
  trending,
  color,
}: {
  icon: any;
  label: string;
  value: string;
  change: string;
  trending: 'up' | 'down';
  color: string;
}) {
  return (
    <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
      <div className="flex items-start justify-between mb-4">
        <div className="w-12 h-12 rounded-2xl flex items-center justify-center" style={{ backgroundColor: `${color}15` }}>
          <Icon className="w-6 h-6" style={{ color }} />
        </div>
        <div className={`flex items-center gap-1 text-sm font-semibold ${trending === 'up' ? 'text-[#4ADE80]' : 'text-[#FC6868]'}`}>
          {trending === 'up' ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
          {change}
        </div>
      </div>
      <div>
        <p className="text-gray-600 text-sm mb-1">{label}</p>
        <p className="text-gray-900 text-3xl font-bold">{value}</p>
      </div>
    </div>
  );
}
