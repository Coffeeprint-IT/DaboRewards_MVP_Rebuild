import { AdminSidebar } from '../components/AdminSidebar';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from 'recharts';
import {
  TrendingUp, Users, QrCode, Trophy, Loader2,
  MapPin, Building2, Globe, RefreshCw, Zap, Stamp,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import {
  getAdminDashboardStats, getWeeklyScanData,
  getMerchantLeaderboard, getCityDistribution, getStateDistribution,
  getCampaignScanPerformance, getLocationConsentStats,
  getDailyScanData, getRepeatScanStats,
} from '@dabo/services';
import type {
  AdminDashboardStats, MerchantLeaderboardRow, CityScanRow,
  StateScanRow, CampaignPerformanceRow, LocationConsentRow,
  DailyScanRow, RepeatScanStats,
} from '@dabo/services';

// ─── Colour palette ───────────────────────────────────────────────────────────
const CONSENT_COLORS: Record<string, string> = {
  gps:           '#4ADE80',
  approx:        '#FEBF46',
  merchant_only: '#52B4F7',
  none:          '#E5E7EB',
};

const CONSENT_LABELS: Record<string, string> = {
  gps:           'GPS (precise)',
  approx:        'Approximate (IP)',
  merchant_only: 'Merchant only',
  none:          'No location',
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({
  icon: Icon, label, value, color, subtitle,
}: {
  icon: React.ElementType;
  label: string;
  value: number | string;
  color: string;
  subtitle?: string;
}) {
  return (
    <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
      <div className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4" style={{ backgroundColor: `${color}15` }}>
        <Icon className="w-6 h-6" style={{ color }} />
      </div>
      <p className="text-gray-600 text-sm mb-1">{label}</p>
      <p className="text-gray-900 text-3xl font-bold">
        {typeof value === 'number' ? value.toLocaleString() : value}
      </p>
      {subtitle && <p className="text-gray-400 text-xs mt-1">{subtitle}</p>}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="text-gray-900 font-bold text-lg mb-4">{children}</h3>;
}

function TableCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-3xl bg-white border border-gray-200 shadow-sm overflow-hidden">
      {children}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function AdminAnalytics() {
  const [stats,       setStats]       = useState<AdminDashboardStats | null>(null);
  const [scanData,    setScanData]    = useState<{ name: string; scans: number }[]>([]);
  const [leaderboard, setLeaderboard] = useState<MerchantLeaderboardRow[]>([]);
  const [cities,      setCities]      = useState<CityScanRow[]>([]);
  const [states,      setStates]      = useState<StateScanRow[]>([]);
  const [campaigns,   setCampaigns]   = useState<CampaignPerformanceRow[]>([]);
  const [consent,     setConsent]     = useState<LocationConsentRow[]>([]);
  const [daily,       setDaily]       = useState<DailyScanRow[]>([]);
  const [repeatStats, setRepeatStats] = useState<RepeatScanStats | null>(null);
  const [loading,     setLoading]     = useState(true);

  useEffect(() => {
    Promise.all([
      getAdminDashboardStats().then(setStats),
      getWeeklyScanData().then(setScanData),
      getMerchantLeaderboard(10).then(setLeaderboard),
      getCityDistribution(10).then(setCities),
      getStateDistribution(10).then(setStates),
      getCampaignScanPerformance().then(setCampaigns),
      getLocationConsentStats().then(setConsent),
      getDailyScanData(30).then(setDaily),
      getRepeatScanStats().then(setRepeatStats),
    ]).finally(() => setLoading(false));
  }, []);

  // Compute GPS-only percentage for the header KPI
  const gpsRow    = consent.find((r) => r.location_source === 'gps');
  const gpsRate   = gpsRow ? `${gpsRow.percentage}%` : '—';
  const totalConsented = consent
    .filter((r) => r.location_source !== 'none')
    .reduce((s, r) => s + r.scan_count, 0);
  const totalScansHistory = consent.reduce((s, r) => s + r.scan_count, 0);
  const locationConsentRate = totalScansHistory > 0
    ? `${Math.round((totalConsented / totalScansHistory) * 100)}%`
    : '—';

  const dailyChartData = daily.map((r) => ({
    name:  r.scan_date.slice(5),   // MM-DD
    scans: r.scan_count,
  }));

  const consentPieData = consent.map((r) => ({
    name:  CONSENT_LABELS[r.location_source] ?? r.location_source,
    value: r.scan_count,
    color: CONSENT_COLORS[r.location_source] ?? '#8215E8',
  }));

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">

          {/* Header */}
          <div className="mb-8">
            <h1 className="text-gray-900 text-3xl font-bold">Analytics</h1>
            <p className="text-gray-600 mt-2">Location intelligence · scan performance · merchant insights</p>
          </div>

          {loading ? (
            <div className="flex justify-center py-20">
              <Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" />
            </div>
          ) : (
            <>
              {/* ── KPI Row 1: Platform ─────────────────────────────────────── */}
              <div className="grid grid-cols-4 gap-6 mb-6">
                <KpiCard icon={Users}     label="Total Users"      value={stats?.totalUsers     ?? 0} color="#52B4F7" />
                <KpiCard icon={QrCode}    label="Total Scans"      value={stats?.totalScans     ?? 0} color="#8215E8" />
                <KpiCard icon={TrendingUp} label="Active QR Codes" value={stats?.activeQRCodes  ?? 0} color="#FEBF46" />
                <KpiCard icon={Trophy}    label="Active Campaigns" value={stats?.activeCampaigns ?? 0} color="#FC6868" />
              </div>

              {/* ── KPI Row 2: Location ─────────────────────────────────────── */}
              <div className="grid grid-cols-4 gap-6 mb-8">
                <KpiCard
                  icon={MapPin}
                  label="GPS Consent Rate"
                  value={gpsRate}
                  color="#4ADE80"
                  subtitle="Precise location granted"
                />
                <KpiCard
                  icon={Globe}
                  label="Location Consent"
                  value={locationConsentRate}
                  color="#52B4F7"
                  subtitle="GPS + approximate combined"
                />
                <KpiCard
                  icon={RefreshCw}
                  label="Repeat Users"
                  value={repeatStats ? `${repeatStats.repeat_rate}%` : '—'}
                  color="#FC6868"
                  subtitle={`${repeatStats?.repeat_users ?? 0} users scanned more than once`}
                />
                <KpiCard
                  icon={Building2}
                  label="Tracked Merchants"
                  value={leaderboard.length}
                  color="#8215E8"
                  subtitle="With at least one scan"
                />
              </div>

              {/* ── Charts Row: Weekly + Daily ──────────────────────────────── */}
              <div className="grid grid-cols-2 gap-6 mb-8">
                {/* Weekly scan trend */}
                <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
                  <SectionTitle>Weekly Scan Trend</SectionTitle>
                  {scanData.length === 0 ? (
                    <div className="h-48 flex items-center justify-center text-gray-400 text-sm">No data yet</div>
                  ) : (
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={scanData}>
                        <defs>
                          <linearGradient id="grad1" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#8215E8" />
                            <stop offset="100%" stopColor="#5B0EA6" />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                        <XAxis dataKey="name" stroke="#6B7280" tick={{ fontSize: 11 }} />
                        <YAxis stroke="#6B7280" tick={{ fontSize: 11 }} />
                        <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #E5E7EB', borderRadius: '12px' }} />
                        <Bar dataKey="scans" name="Scans" fill="url(#grad1)" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>

                {/* Daily 30-day trend */}
                <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
                  <SectionTitle>Daily Scans (30 days)</SectionTitle>
                  {dailyChartData.length === 0 ? (
                    <div className="h-48 flex items-center justify-center text-gray-400 text-sm">No data yet</div>
                  ) : (
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={dailyChartData}>
                        <defs>
                          <linearGradient id="grad2" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#52B4F7" />
                            <stop offset="100%" stopColor="#2563EB" />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                        <XAxis dataKey="name" stroke="#6B7280" tick={{ fontSize: 10 }} interval={4} />
                        <YAxis stroke="#6B7280" tick={{ fontSize: 11 }} />
                        <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #E5E7EB', borderRadius: '12px' }} />
                        <Bar dataKey="scans" name="Scans" fill="url(#grad2)" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              {/* ── Location Consent Pie + Merchant Leaderboard ─────────────── */}
              <div className="grid grid-cols-2 gap-6 mb-8">
                {/* Consent breakdown */}
                <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
                  <SectionTitle>Location Source Breakdown</SectionTitle>
                  {consentPieData.length === 0 ? (
                    <div className="h-48 flex items-center justify-center text-gray-400 text-sm">No scan data yet</div>
                  ) : (
                    <>
                      <ResponsiveContainer width="100%" height={200}>
                        <PieChart>
                          <Pie
                            data={consentPieData}
                            cx="50%"
                            cy="50%"
                            innerRadius={55}
                            outerRadius={85}
                            paddingAngle={3}
                            dataKey="value"
                          >
                            {consentPieData.map((entry, i) => (
                              <Cell key={i} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(val: number, name: string) => [`${val} scans`, name]}
                            contentStyle={{ backgroundColor: '#fff', border: '1px solid #E5E7EB', borderRadius: '12px' }}
                          />
                          <Legend iconType="circle" iconSize={10} />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="mt-2 space-y-1.5">
                        {consent.map((r) => (
                          <div key={r.location_source} className="flex items-center justify-between text-sm">
                            <div className="flex items-center gap-2">
                              <div
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: CONSENT_COLORS[r.location_source] ?? '#8215E8' }}
                              />
                              <span className="text-gray-700">{CONSENT_LABELS[r.location_source] ?? r.location_source}</span>
                            </div>
                            <span className="text-gray-900 font-semibold">{r.percentage}%</span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {/* Merchant leaderboard */}
                <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
                  <SectionTitle>Top Merchants by Scans</SectionTitle>
                  {leaderboard.length === 0 ? (
                    <div className="h-48 flex items-center justify-center text-gray-400 text-sm">No scan data yet</div>
                  ) : (
                    <div className="space-y-2">
                      {leaderboard.map((row, i) => (
                        <div key={row.merchant_id ?? i} className="flex items-center gap-3 p-3 rounded-2xl bg-gray-50 hover:bg-gray-100 transition-colors">
                          <div className="w-6 h-6 rounded-full bg-[#8215E8]/10 flex items-center justify-center text-[#8215E8] font-bold text-xs flex-shrink-0">
                            {i + 1}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-gray-900 font-semibold text-sm truncate">
                              {row.merchant_name ?? 'Unknown'}
                            </p>
                            {row.last_scan_at && (
                              <p className="text-gray-400 text-xs">Last scan: {new Date(row.last_scan_at).toLocaleDateString()}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1 text-[#8215E8] font-bold text-sm flex-shrink-0">
                            <QrCode className="w-3.5 h-3.5" />
                            {row.scan_count.toLocaleString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* ── City + State Distribution ──────────────────────────────── */}
              <div className="grid grid-cols-2 gap-6 mb-8">
                {/* City */}
                <TableCard>
                  <div className="px-6 py-4 border-b border-gray-100">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-[#FC6868]" />
                      <SectionTitle>Top Cities</SectionTitle>
                    </div>
                  </div>
                  {cities.length === 0 ? (
                    <div className="p-6 text-center text-gray-400 text-sm">No city data yet (requires GPS or approximate location)</div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-3 text-left text-gray-500 font-semibold">City</th>
                          <th className="px-6 py-3 text-left text-gray-500 font-semibold">State</th>
                          <th className="px-6 py-3 text-right text-gray-500 font-semibold">Scans</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cities.map((r, i) => (
                          <tr key={i} className="border-t border-gray-50 hover:bg-gray-50/50">
                            <td className="px-6 py-3 text-gray-900 font-medium">{r.city ?? '—'}</td>
                            <td className="px-6 py-3 text-gray-500">{r.state ?? '—'}</td>
                            <td className="px-6 py-3 text-right text-[#8215E8] font-bold">{r.scan_count.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </TableCard>

                {/* State */}
                <TableCard>
                  <div className="px-6 py-4 border-b border-gray-100">
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-[#52B4F7]" />
                      <SectionTitle>Top States / Regions</SectionTitle>
                    </div>
                  </div>
                  {states.length === 0 ? (
                    <div className="p-6 text-center text-gray-400 text-sm">No state data yet (requires approximate or GPS location)</div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-3 text-left text-gray-500 font-semibold">State / Region</th>
                          <th className="px-6 py-3 text-left text-gray-500 font-semibold">Country</th>
                          <th className="px-6 py-3 text-right text-gray-500 font-semibold">Scans</th>
                        </tr>
                      </thead>
                      <tbody>
                        {states.map((r, i) => (
                          <tr key={i} className="border-t border-gray-50 hover:bg-gray-50/50">
                            <td className="px-6 py-3 text-gray-900 font-medium">{r.state ?? '—'}</td>
                            <td className="px-6 py-3 text-gray-500">{r.country ?? '—'}</td>
                            <td className="px-6 py-3 text-right text-[#8215E8] font-bold">{r.scan_count.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </TableCard>
              </div>

              {/* ── Campaign Performance ───────────────────────────────────── */}
              <div className="mb-8">
                <TableCard>
                  <div className="px-6 py-4 border-b border-gray-100">
                    <div className="flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-[#FEBF46]" />
                      <SectionTitle>Campaign Scan Performance</SectionTitle>
                    </div>
                  </div>
                  {campaigns.length === 0 ? (
                    <div className="p-6 text-center text-gray-400 text-sm">No campaign scan data yet</div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-3 text-left text-gray-500 font-semibold">Campaign</th>
                          <th className="px-6 py-3 text-right text-gray-500 font-semibold">Scans</th>
                          <th className="px-6 py-3 text-right text-gray-500 font-semibold">Tokens Awarded</th>
                          <th className="px-6 py-3 text-right text-gray-500 font-semibold">Stamps Awarded</th>
                        </tr>
                      </thead>
                      <tbody>
                        {campaigns.map((r, i) => (
                          <tr key={i} className="border-t border-gray-50 hover:bg-gray-50/50">
                            <td className="px-6 py-3 text-gray-900 font-semibold">{r.campaign_title ?? '—'}</td>
                            <td className="px-6 py-3 text-right text-[#8215E8] font-bold">{r.scan_count.toLocaleString()}</td>
                            <td className="px-6 py-3 text-right">
                              <span className="inline-flex items-center gap-1 text-[#8215E8] font-semibold">
                                <Zap className="w-3.5 h-3.5" />
                                {r.total_tokens.toLocaleString()}
                              </span>
                            </td>
                            <td className="px-6 py-3 text-right">
                              <span className="inline-flex items-center gap-1 text-[#52B4F7] font-semibold">
                                <Stamp className="w-3.5 h-3.5" />
                                {r.total_stamps.toLocaleString()}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </TableCard>
              </div>

              {/* ── Summary Stats ──────────────────────────────────────────── */}
              <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
                <SectionTitle>Platform Summary</SectionTitle>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: 'Total Users Registered',   value: stats?.totalUsers      ?? 0 },
                    { label: 'Total QR Scans (analytics)', value: stats?.totalScans    ?? 0 },
                    { label: 'Active QR Codes',            value: stats?.activeQRCodes ?? 0 },
                    { label: 'Total QR Batches',           value: stats?.totalBatches  ?? 0 },
                    { label: 'Active Campaigns',           value: stats?.activeCampaigns ?? 0 },
                    { label: 'Repeat Scan Users',          value: repeatStats?.repeat_users ?? 0 },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between p-3 rounded-xl bg-gray-50">
                      <span className="text-gray-700 text-sm">{row.label}</span>
                      <span className="text-gray-900 font-bold">{row.value.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>

            </>
          )}
        </div>
      </div>
    </div>
  );
}
