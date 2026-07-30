import { AdminSidebar } from '../components/AdminSidebar';
import { FileText, Download, Loader2 } from 'lucide-react';
import { useState, useEffect } from 'react';
import { getAdminDashboardStats, getWeeklyScanData, listQRBatches } from '@dabo/services';
import type { AdminDashboardStats, QRBatch } from '@dabo/services';

export function AdminReports() {
  const [stats, setStats]     = useState<AdminDashboardStats | null>(null);
  const [batches, setBatches] = useState<QRBatch[]>([]);
  const [scanData, setScanData] = useState<{ name: string; scans: number }[]>([]);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    Promise.all([
      getAdminDashboardStats().then(setStats),
      getWeeklyScanData().then(setScanData),
      listQRBatches(100).then(setBatches),
    ]).finally(() => setLoading(false));
  }, []);

  const exportCSV = (rows: string[][], filename: string) => {
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportScanReport = () => {
    const rows = [
      ['Day', 'Scans'],
      ...scanData.map((d) => [d.name, String(d.scans)]),
    ];
    exportCSV(rows, 'scan_report.csv');
  };

  const exportBatchReport = () => {
    const rows = [
      ['Batch ID', 'Size', 'Start Seq', 'End Seq', 'Status', 'Created'],
      ...batches.map((b) => [
        b.id,
        String(b.size),
        String(b.start_sequence ?? ''),
        String(b.end_sequence ?? ''),
        b.generation_status,
        new Date(b.created_at).toLocaleDateString(),
      ]),
    ];
    exportCSV(rows, 'batch_report.csv');
  };

  const exportSummaryReport = () => {
    if (!stats) return;
    const rows = [
      ['Metric', 'Value'],
      ['Total Users', String(stats.totalUsers)],
      ['Total Scans', String(stats.totalScans)],
      ['Active QR Codes', String(stats.activeQRCodes)],
      ['Total Batches', String(stats.totalBatches)],
      ['Active Campaigns', String(stats.activeCampaigns)],
    ];
    exportCSV(rows, 'platform_summary.csv');
  };

  const reportCards = [
    {
      title: 'Platform Summary',
      description: 'Total users, scans, active QR codes, batches, and campaigns',
      action: exportSummaryReport,
      disabled: !stats,
    },
    {
      title: 'Weekly Scan Activity',
      description: 'Daily scan counts for the last 7 days',
      action: exportScanReport,
      disabled: scanData.length === 0,
    },
    {
      title: 'QR Batch Report',
      description: 'All batches with size, serial range, and generation status',
      action: exportBatchReport,
      disabled: batches.length === 0,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">
          <div className="mb-8">
            <h1 className="text-gray-900 text-3xl font-bold">Reports</h1>
            <p className="text-gray-600 mt-2">Export platform data as CSV</p>
          </div>

          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : (
            <div className="grid grid-cols-3 gap-6">
              {reportCards.map((r) => (
                <div key={r.title} className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm flex flex-col">
                  <div className="w-12 h-12 rounded-xl bg-[#8215E8]/10 flex items-center justify-center mb-4">
                    <FileText className="w-6 h-6 text-[#8215E8]" />
                  </div>
                  <h3 className="text-gray-900 font-bold text-lg mb-2">{r.title}</h3>
                  <p className="text-gray-500 text-sm flex-1 mb-6">{r.description}</p>
                  <button
                    onClick={r.action}
                    disabled={r.disabled}
                    className="flex items-center justify-center gap-2 w-full py-3 rounded-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold hover:opacity-90 disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    Export CSV
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
