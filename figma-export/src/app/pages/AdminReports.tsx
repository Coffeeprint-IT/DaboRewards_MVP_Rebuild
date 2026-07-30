import { AdminSidebar } from '../components/AdminSidebar';
import { FileText, Download, Calendar, Filter } from 'lucide-react';

export function AdminReports() {
  const reports = [
    { id: 'R-001', name: 'Monthly User Activity Report', type: 'User Analytics', date: '2024-05-01', size: '2.4 MB', format: 'PDF' },
    { id: 'R-002', name: 'QR Scan Performance', type: 'Scan Analytics', date: '2024-05-15', size: '1.8 MB', format: 'CSV' },
    { id: 'R-003', name: 'Campaign ROI Analysis', type: 'Campaign Analytics', date: '2024-05-10', size: '3.2 MB', format: 'PDF' },
    { id: 'R-004', name: 'Merchant Performance Report', type: 'Merchant Analytics', date: '2024-05-08', size: '2.1 MB', format: 'XLSX' },
    { id: 'R-005', name: 'Rewards Redemption Summary', type: 'Rewards Analytics', date: '2024-05-05', size: '1.5 MB', format: 'PDF' },
    { id: 'R-006', name: 'Mission Completion Trends', type: 'Mission Analytics', date: '2024-05-03', size: '2.8 MB', format: 'CSV' },
  ];

  const scheduledReports = [
    { name: 'Weekly Activity Summary', frequency: 'Weekly', nextRun: '2024-05-27', recipients: 3 },
    { name: 'Monthly Revenue Report', frequency: 'Monthly', nextRun: '2024-06-01', recipients: 5 },
    { name: 'Daily Scan Metrics', frequency: 'Daily', nextRun: '2024-05-24', recipients: 2 },
  ];

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />

      <div className="ml-64">
        <div className="p-8">
          {/* Header */}
          <div className="mb-8">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-gray-900 text-3xl font-bold">Reports</h1>
                <p className="text-gray-600 mt-2">Generate and download analytics reports</p>
              </div>
              <button className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white font-semibold hover:opacity-90 transition-opacity">
                <FileText className="w-5 h-5" />
                Generate Report
              </button>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-4 gap-6 mb-8">
            <button className="rounded-3xl bg-white border border-gray-200 p-6 hover:shadow-lg transition-shadow text-left">
              <div className="w-12 h-12 rounded-2xl bg-[#9A4EF9]/10 flex items-center justify-center mb-3">
                <FileText className="w-6 h-6 text-[#9A4EF9]" />
              </div>
              <h3 className="text-gray-900 font-bold mb-1">User Report</h3>
              <p className="text-gray-600 text-sm">User activity & metrics</p>
            </button>
            <button className="rounded-3xl bg-white border border-gray-200 p-6 hover:shadow-lg transition-shadow text-left">
              <div className="w-12 h-12 rounded-2xl bg-[#52B4F7]/10 flex items-center justify-center mb-3">
                <FileText className="w-6 h-6 text-[#52B4F7]" />
              </div>
              <h3 className="text-gray-900 font-bold mb-1">Scan Report</h3>
              <p className="text-gray-600 text-sm">QR scan analytics</p>
            </button>
            <button className="rounded-3xl bg-white border border-gray-200 p-6 hover:shadow-lg transition-shadow text-left">
              <div className="w-12 h-12 rounded-2xl bg-[#FEBF46]/10 flex items-center justify-center mb-3">
                <FileText className="w-6 h-6 text-[#FEBF46]" />
              </div>
              <h3 className="text-gray-900 font-bold mb-1">Revenue Report</h3>
              <p className="text-gray-600 text-sm">Financial overview</p>
            </button>
            <button className="rounded-3xl bg-white border border-gray-200 p-6 hover:shadow-lg transition-shadow text-left">
              <div className="w-12 h-12 rounded-2xl bg-[#FC6868]/10 flex items-center justify-center mb-3">
                <FileText className="w-6 h-6 text-[#FC6868]" />
              </div>
              <h3 className="text-gray-900 font-bold mb-1">Custom Report</h3>
              <p className="text-gray-600 text-sm">Build your own</p>
            </button>
          </div>

          {/* Recent Reports */}
          <div className="mb-8">
            <h2 className="text-gray-900 text-xl font-bold mb-4">Recent Reports</h2>
            <div className="rounded-3xl bg-white border border-gray-200 overflow-hidden">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Report Name</th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Type</th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Date Generated</th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Size</th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Format</th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((report) => (
                    <tr key={report.id} className="border-b border-gray-100 last:border-b-0 hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <FileText className="w-5 h-5 text-[#9A4EF9]" />
                          <span className="text-gray-900 font-semibold text-sm">{report.name}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-gray-600 text-sm">{report.type}</td>
                      <td className="px-6 py-4 text-gray-600 text-sm">{report.date}</td>
                      <td className="px-6 py-4 text-gray-600 text-sm">{report.size}</td>
                      <td className="px-6 py-4">
                        <span className="px-3 py-1 rounded-full text-xs font-semibold bg-gray-200 text-gray-700">
                          {report.format}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <button className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white text-sm font-semibold hover:opacity-90 transition-opacity">
                          <Download className="w-4 h-4" />
                          Download
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Scheduled Reports */}
          <div>
            <h2 className="text-gray-900 text-xl font-bold mb-4">Scheduled Reports</h2>
            <div className="grid grid-cols-3 gap-6">
              {scheduledReports.map((report, i) => (
                <div key={i} className="rounded-3xl bg-white border border-gray-200 p-6">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#52B4F7] to-[#3B9FE8] flex items-center justify-center">
                      <Calendar className="w-6 h-6 text-white" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-gray-900 font-bold text-base">{report.name}</h3>
                      <p className="text-gray-600 text-sm">{report.frequency}</p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-600">Next Run</span>
                      <span className="text-gray-900 font-semibold">{report.nextRun}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-600">Recipients</span>
                      <span className="text-gray-900 font-semibold">{report.recipients} users</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
