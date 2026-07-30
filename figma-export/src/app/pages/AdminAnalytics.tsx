import { AdminSidebar } from '../components/AdminSidebar';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { TrendingUp, Users, QrCode, Coins } from 'lucide-react';

export function AdminAnalytics() {
  const userGrowthData = [
    { month: 'Jan', users: 1200 },
    { month: 'Feb', users: 1850 },
    { month: 'Mar', users: 2400 },
    { month: 'Apr', users: 3200 },
    { month: 'May', users: 4100 },
    { month: 'Jun', users: 5300 },
  ];

  const engagementData = [
    { day: 'Mon', scans: 245, missions: 189, games: 156 },
    { day: 'Tue', scans: 312, missions: 234, games: 198 },
    { day: 'Wed', scans: 289, missions: 198, games: 167 },
    { day: 'Thu', scans: 398, missions: 289, games: 234 },
    { day: 'Fri', scans: 456, missions: 345, games: 298 },
    { day: 'Sat', scans: 523, missions: 412, games: 356 },
    { day: 'Sun', scans: 412, missions: 334, games: 289 },
  ];

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />

      <div className="ml-64">
        <div className="p-8">
          {/* Header */}
          <div className="mb-8">
            <h1 className="text-gray-900 text-3xl font-bold">Analytics</h1>
            <p className="text-gray-600 mt-2">Deep dive into platform metrics</p>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-4 gap-6 mb-8">
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Users className="w-5 h-5 text-[#9A4EF9]" />
                <span className="text-gray-600 text-sm">MAU</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold mb-1">18.9K</div>
              <div className="flex items-center gap-1 text-[#4ADE80] text-sm font-semibold">
                <TrendingUp className="w-4 h-4" />
                +23.5%
              </div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <QrCode className="w-5 h-5 text-[#52B4F7]" />
                <span className="text-gray-600 text-sm">Avg Daily Scans</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold mb-1">2,635</div>
              <div className="flex items-center gap-1 text-[#4ADE80] text-sm font-semibold">
                <TrendingUp className="w-4 h-4" />
                +18.2%
              </div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Coins className="w-5 h-5 text-[#FEBF46]" />
                <span className="text-gray-600 text-sm">Engagement Rate</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold mb-1">64%</div>
              <div className="flex items-center gap-1 text-[#4ADE80] text-sm font-semibold">
                <TrendingUp className="w-4 h-4" />
                +5.3%
              </div>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-2">
                <Users className="w-5 h-5 text-[#FC6868]" />
                <span className="text-gray-600 text-sm">Retention (30d)</span>
              </div>
              <div className="text-gray-900 text-3xl font-bold mb-1">72%</div>
              <div className="flex items-center gap-1 text-[#4ADE80] text-sm font-semibold">
                <TrendingUp className="w-4 h-4" />
                +3.1%
              </div>
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-2 gap-6 mb-6">
            {/* User Growth */}
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <h3 className="text-gray-900 font-bold text-lg mb-4">User Growth (6 Months)</h3>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={userGrowthData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="month" stroke="#6B7280" />
                  <YAxis stroke="#6B7280" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E5E7EB',
                      borderRadius: '12px',
                      color: '#1F2937',
                    }}
                  />
                  <Line type="monotone" dataKey="users" name="Users" stroke="#9A4EF9" strokeWidth={3} dot={{ fill: '#9A4EF9', r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Engagement */}
            <div className="rounded-3xl bg-white border border-gray-200 p-6">
              <h3 className="text-gray-900 font-bold text-lg mb-4">Weekly Engagement</h3>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={engagementData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="day" stroke="#6B7280" />
                  <YAxis stroke="#6B7280" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E5E7EB',
                      borderRadius: '12px',
                      color: '#1F2937',
                    }}
                  />
                  <Bar dataKey="scans" name="Scans" fill="#9A4EF9" radius={[8, 8, 0, 0]} />
                  <Bar dataKey="missions" name="Missions" fill="#FEBF46" radius={[8, 8, 0, 0]} />
                  <Bar dataKey="games" name="Games" fill="#52B4F7" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Insights */}
          <div className="rounded-3xl bg-white border border-gray-200 p-6">
            <h3 className="text-gray-900 font-bold text-lg mb-4">Key Insights</h3>
            <div className="space-y-3">
              <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#9A4EF9]/10">
                <div className="w-2 h-2 rounded-full bg-[#9A4EF9] mt-2"></div>
                <div>
                  <h4 className="text-gray-900 font-semibold mb-1">Peak Activity on Weekends</h4>
                  <p className="text-gray-600 text-sm">Saturday shows 28% higher scan activity compared to weekdays. Consider running special weekend campaigns.</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#FEBF46]/10">
                <div className="w-2 h-2 rounded-full bg-[#FEBF46] mt-2"></div>
                <div>
                  <h4 className="text-gray-900 font-semibold mb-1">Mission Completion Rate Improving</h4>
                  <p className="text-gray-600 text-sm">Daily mission completion up 15% this month. Users responding well to gamification features.</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#52B4F7]/10">
                <div className="w-2 h-2 rounded-full bg-[#52B4F7] mt-2"></div>
                <div>
                  <h4 className="text-gray-900 font-semibold mb-1">High Retention in Urban Areas</h4>
                  <p className="text-gray-600 text-sm">Users in New York and Los Angeles show 82% 30-day retention vs. 72% platform average.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
