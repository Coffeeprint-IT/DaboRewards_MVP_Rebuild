import { AdminSidebar } from '../components/AdminSidebar';
import { Gift, Search, Loader2, CheckCircle2, Ticket, Clock, XCircle, RotateCcw } from 'lucide-react';
import { useState, useEffect } from 'react';
import { listAdminRedemptions, updateRedemptionStatus } from '@dabo/services';
import type { AdminRedemption } from '@dabo/services';

type StatusFilter = 'all' | 'active' | 'used' | 'expired' | 'cancelled';

function fmtDateTime(s: string | null) {
  return s ? new Date(s).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
}
function fmtDate(s: string | null) {
  return s ? new Date(s).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
}
function statusBadge(status: string) {
  if (status === 'active')  return 'bg-green-50 text-green-700';
  if (status === 'used')    return 'bg-gray-100 text-gray-500';
  if (status === 'expired') return 'bg-red-50 text-red-500';
  return 'bg-gray-100 text-gray-400';
}

export function AdminRedemptions() {
  const [rows, setRows]         = useState<AdminRedemption[]>([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [filter, setFilter]     = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [acting, setActing]     = useState<string | null>(null);

  const reload = () => {
    setLoading(true);
    listAdminRedemptions().then(setRows).catch((e) => alert((e as Error)?.message ?? 'Failed to load redemptions')).finally(() => setLoading(false));
  };
  useEffect(() => { reload(); }, []);

  const runAction = async (
    r: AdminRedemption,
    status: 'active' | 'used' | 'cancelled',
    confirmMsg: string,
    opts: { refund?: boolean } = {},
  ) => {
    if (!confirm(confirmMsg)) return;
    setActing(r.id);
    try {
      await updateRedemptionStatus(r.id, status, opts);
      reload();
    } catch (e) {
      alert((e as Error)?.message ?? 'Action failed');
    } finally {
      setActing(null);
    }
  };

  const code = (r: AdminRedemption) => r.redemption_code ?? r.id;
  const markUsed     = (r: AdminRedemption) => runAction(r, 'used', `Mark ${code(r)} (${r.reward_name}) as USED? This consumes the reward.`);
  const cancelRefund = (r: AdminRedemption) => runAction(r, 'cancelled', `Cancel ${code(r)} (${r.reward_name}) and REFUND ${r.points_spent} points to ${r.user_name ?? 'the customer'} + restore 1 stock? This cannot be undone.`, { refund: true });
  const reverseUsed  = (r: AdminRedemption) => runAction(r, 'active', `Reverse ${code(r)} back to ACTIVE? Use this only if it was marked used by mistake.`);
  const reactivate   = (r: AdminRedemption) => runAction(r, 'active', `Reactivate expired reward ${code(r)}? It will become active again with a fresh 30-day expiry.`);

  // Category options derived from actual redemption data (no hardcoding).
  const categoryOptions = Array.from(
    new Set(rows.map((r) => (r.reward_category ?? '').trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  const q = search.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    const matchesStatus   = filter === 'all' || r.status === filter;
    const matchesCategory = categoryFilter === 'all' || (r.reward_category ?? '') === categoryFilter;
    const matchesSearch = !q ||
      (r.redemption_code ?? '').toLowerCase().includes(q) ||
      (r.user_name ?? '').toLowerCase().includes(q) ||
      (r.user_phone ?? '').includes(search.trim()) ||
      (r.reward_name ?? '').toLowerCase().includes(q);
    return matchesStatus && matchesCategory && matchesSearch;
  });

  const counts = {
    active:  rows.filter((r) => r.status === 'active').length,
    used:    rows.filter((r) => r.status === 'used').length,
    expired: rows.filter((r) => r.status === 'expired').length,
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">
          <div className="mb-8">
            <h1 className="text-gray-900 text-3xl font-bold">Reward Redemptions</h1>
            <p className="text-gray-600 mt-2">Validate and consume customer-redeemed rewards.</p>
          </div>

          {/* Summary */}
          <div className="grid grid-cols-3 gap-4 mb-8">
            <SummaryCard icon={Ticket} label="Active" value={counts.active} color="#4ADE80" />
            <SummaryCard icon={CheckCircle2} label="Used" value={counts.used} color="#8215E8" />
            <SummaryCard icon={Clock} label="Expired" value={counts.expired} color="#FC6868" />
          </div>

          {/* Controls */}
          <div className="flex items-center gap-4 mb-6 flex-wrap">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by code, customer, or reward…"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
              />
            </div>
            <div className="flex gap-1 bg-gray-100 rounded-xl p-1">
              {(['all', 'active', 'used', 'expired', 'cancelled'] as StatusFilter[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setFilter(s)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all capitalize ${filter === s ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  {s === 'all' ? 'All' : s}
                </button>
              ))}
            </div>
            {/* Category filter — combines with the status filter above */}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-4 py-3 rounded-xl border border-gray-200 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
            >
              <option value="all">All Categories</option>
              {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-gray-400">
              <XCircle className="w-10 h-10 mx-auto mb-2 text-gray-300" />
              No redemptions found.
            </div>
          ) : (
            <div className="rounded-3xl bg-white border border-gray-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[960px]">
                  <thead>
                    <tr className="border-b border-gray-100 bg-gray-50">
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Reward</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Customer</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Code</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Pts</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Redeemed</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Expires</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Status</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Used</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => (
                      <tr key={r.id} className="border-b border-gray-50 hover:bg-gray-50/50">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center flex-shrink-0 overflow-hidden">
                              {r.reward_image ? <img src={r.reward_image} alt="" className="w-full h-full object-cover" /> : <Gift className="w-4 h-4 text-white" />}
                            </div>
                            <span className="font-semibold text-gray-900">{r.reward_name ?? '—'}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="text-gray-900">{r.user_name ?? '—'}</div>
                          <div className="text-gray-400 text-xs font-mono">{r.user_phone ?? ''}</div>
                        </td>
                        <td className="px-5 py-4 font-mono font-bold text-[#8215E8]">{r.redemption_code ?? '—'}</td>
                        <td className="px-5 py-4 text-[#FEBF46] font-semibold">{r.points_spent.toLocaleString()}</td>
                        <td className="px-5 py-4 text-gray-500 text-xs">{fmtDate(r.redeemed_at)}</td>
                        <td className="px-5 py-4 text-gray-500 text-xs">{fmtDate(r.expires_at)}</td>
                        <td className="px-5 py-4">
                          <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${statusBadge(r.status)}`}>{r.status}</span>
                        </td>
                        <td className="px-5 py-4 text-gray-500 text-xs">
                          {r.used_at ? (
                            <>
                              <div>{fmtDateTime(r.used_at)}</div>
                              {r.used_by_name && <div className="text-gray-400">by {r.used_by_name}</div>}
                            </>
                          ) : '—'}
                        </td>
                        <td className="px-5 py-4">
                          {acting === r.id ? (
                            <Loader2 className="w-4 h-4 animate-spin text-[#8215E8]" />
                          ) : r.status === 'active' ? (
                            <div className="flex flex-col gap-1.5">
                              <button onClick={() => markUsed(r)} className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8215E8] text-white text-xs font-semibold hover:bg-[#8A3EE9] transition-colors">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Mark as Used
                              </button>
                              <button onClick={() => cancelRefund(r)} className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-semibold hover:bg-red-100 transition-colors">
                                <XCircle className="w-3.5 h-3.5" /> Cancel &amp; Refund
                              </button>
                            </div>
                          ) : r.status === 'used' ? (
                            <button onClick={() => reverseUsed(r)} className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-xs font-semibold hover:bg-gray-200 transition-colors">
                              <RotateCcw className="w-3.5 h-3.5" /> Reverse to Active
                            </button>
                          ) : r.status === 'expired' ? (
                            <button onClick={() => reactivate(r)} className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 text-xs font-semibold hover:bg-amber-100 transition-colors">
                              <Clock className="w-3.5 h-3.5" /> Reactivate
                            </button>
                          ) : (
                            <span className="text-gray-300 text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SummaryCard({ icon: Icon, label, value, color }: { icon: React.ElementType; label: string; value: number; color: string }) {
  return (
    <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: `${color}15` }}>
          <Icon className="w-5 h-5" style={{ color }} />
        </div>
        <span className="text-gray-500 text-sm">{label}</span>
      </div>
      <div className="text-gray-900 text-2xl font-bold">{value.toLocaleString()}</div>
    </div>
  );
}
