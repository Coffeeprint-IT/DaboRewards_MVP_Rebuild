import { AdminSidebar } from '../components/AdminSidebar';
import {
  QrCode, Plus, Download, Search, RefreshCw, Loader2,
  CheckCircle2, Clock, XCircle, ChevronDown, Truck, Archive, Eye, X,
} from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { useAdminAuth } from '../context/AdminAuthContext';
import { generateQRBatch, listQRBatches, searchQRCodes, previewBatchCsv, supabase } from '@dabo/services';
import type { QRBatch, QRCodeRow, CsvPreviewRow } from '@dabo/services';
import { MerchantAssignmentTab } from '../components/MerchantAssignmentTab';

// ── Types ─────────────────────────────────────────────────────────────────

type ExportStatus = 'generated' | 'downloaded' | 'sent_vendor' | 'received' | 'applied';

// ── Constants ──────────────────────────────────────────────────────────────

const EXPORT_STATUS_LABELS: Record<ExportStatus, string> = {
  generated:   'Generated',
  downloaded:  'Downloaded',
  sent_vendor: 'Sent to Vendor',
  received:    'Received',
  applied:     'Applied',
};

const EXPORT_STATUS_COLORS: Record<ExportStatus, string> = {
  generated:   'bg-gray-100 text-gray-700',
  downloaded:  'bg-blue-50 text-blue-700',
  sent_vendor: 'bg-yellow-50 text-yellow-700',
  received:    'bg-purple-50 text-purple-700',
  applied:     'bg-green-50 text-green-700',
};

// ── Helpers ────────────────────────────────────────────────────────────────

function statusBadge(status: QRBatch['generation_status']) {
  switch (status) {
    case 'complete':   return { icon: CheckCircle2, className: 'text-green-600 bg-green-50',  label: 'Complete' };
    case 'generating': return { icon: Loader2,      className: 'text-blue-600 bg-blue-50',    label: 'Generating' };
    case 'failed':     return { icon: XCircle,      className: 'text-red-600 bg-red-50',      label: 'Failed' };
    default:           return { icon: Clock,         className: 'text-gray-600 bg-gray-100',  label: 'Pending' };
  }
}

function fmtDate(str: string) {
  return new Date(str).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function exportStatusOf(batch: QRBatch): ExportStatus {
  return (batch.metadata?.export_status as ExportStatus | undefined) ?? 'generated';
}

// ── Component ──────────────────────────────────────────────────────────────

async function downloadSignedUrl(csvUrl: string) {
  // csv_url is stored as a full public URL — extract just the file path
  // e.g. https://xxx.supabase.co/storage/v1/object/public/qr-exports/batches/UUID/Batch_xxx.csv
  //   → batches/UUID/Batch_xxx.csv
  const match = csvUrl.match(/qr-exports\/(.+)$/);
  if (!match) { alert('Invalid export URL'); return; }
  const filePath = match[1];

  const { data, error } = await supabase.storage
    .from('qr-exports')
    .createSignedUrl(filePath, 300); // 5-minute signed URL

  if (error || !data?.signedUrl) {
    alert('Failed to generate download link: ' + (error?.message ?? 'unknown error'));
    return;
  }

  // Trigger browser download
  const a = document.createElement('a');
  a.href = data.signedUrl;
  a.download = filePath.split('/').pop() ?? 'export.csv';
  a.click();
}

export function AdminQR() {
  const { user } = useAdminAuth();

  const [tab, setTab] = useState<'batches' | 'search' | 'assignment'>('batches');

  // Batch generation
  const [quantity, setQuantity]     = useState<number>(500);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError]     = useState('');

  // Batch list
  const [batches, setBatches]               = useState<QRBatch[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(true);
  const [refreshing, setRefreshing]         = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // QR search
  const [searchCode, setSearchCode]       = useState('');
  const [searchResults, setSearchResults] = useState<QRCodeRow[]>([]);
  const [searching, setSearching]         = useState(false);

  // CSV preview modal (null = closed)
  const [previewRows, setPreviewRows]     = useState<CsvPreviewRow[] | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  async function openPreview(batchId: string) {
    setPreviewRows([]);
    setPreviewLoading(true);
    try { setPreviewRows(await previewBatchCsv(batchId, 10)); }
    catch { setPreviewRows([]); }
    finally { setPreviewLoading(false); }
  }

  useEffect(() => {
    loadBatches();
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, []);

  useEffect(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    const hasPending = batches.some((b) => b.generation_status === 'pending' || b.generation_status === 'generating');
    if (hasPending) {
      pollRef.current = setInterval(loadBatches, 4000);
    }
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [batches]);

  async function loadBatches(isRefresh = false) {
    if (isRefresh) setRefreshing(true);
    const data = await listQRBatches(50).catch(() => [] as QRBatch[]);
    setBatches(data);
    setLoadingBatches(false);
    if (isRefresh) setRefreshing(false);
  }

  async function handleGenerate() {
    if (!user) return;
    if (quantity < 1 || quantity > 500000) {
      setGenError('Quantity must be between 1 and 500,000.');
      return;
    }
    setGenerating(true);
    setGenError('');
    try {
      await generateQRBatch(user.id, quantity);
      await loadBatches();
    } catch (e: unknown) {
      setGenError(e instanceof Error ? e.message : 'Failed to generate batch.');
    } finally {
      setGenerating(false);
    }
  }

  async function updateExportStatus(batchId: string, status: ExportStatus) {
    const batch = batches.find((b) => b.id === batchId);
    if (!batch) return;
    const newMeta = { ...(batch.metadata ?? {}), export_status: status };
    await supabase.from('qr_batches').update({ metadata: newMeta }).eq('id', batchId);
    setBatches((prev) => prev.map((b) => b.id === batchId ? { ...b, metadata: newMeta } : b));
  }

  async function handleSearch() {
    if (!searchCode.trim()) return;
    setSearching(true);
    const rows = await searchQRCodes({ code: searchCode.trim(), limit: 50 }).catch(() => [] as QRCodeRow[]);
    setSearchResults(rows);
    setSearching(false);
  }

  const totalGenerated = batches.reduce((s, b) => s + (b.size ?? 0), 0);
  const pendingPrint   = batches.filter((b) => exportStatusOf(b) === 'generated' && b.generation_status === 'complete').reduce((s, b) => s + b.size, 0);
  const sentVendor     = batches.filter((b) => exportStatusOf(b) === 'sent_vendor').reduce((s, b) => s + b.size, 0);
  const received       = batches.filter((b) => exportStatusOf(b) === 'received').reduce((s, b) => s + b.size, 0);

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">

          {/* ── FROZEN HEADER (QR-3/QR-7): compact, stays visible while content scrolls ── */}
          <div className="sticky top-0 z-20 bg-[#F8F9FA] -mx-8 px-8 pt-1 pb-3 mb-3 border-b border-gray-100">
            {/* Header */}
            <div className="flex items-center justify-between mb-3">
              <div>
                <h1 className="text-gray-900 text-2xl font-bold leading-tight">QR Management</h1>
                <p className="text-gray-500 text-xs">Generate neutral QR code batches for printing</p>
              </div>
              <button
                onClick={() => loadBatches(true)}
                disabled={refreshing}
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-gray-200 text-gray-600 text-sm hover:bg-gray-50 transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                {refreshing ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>

            {/* Dashboard cards (compact) */}
            <div className="grid grid-cols-4 gap-3 mb-3">
              <DashCard icon={QrCode}  label="Total Generated" value={totalGenerated.toLocaleString()} color="#8215E8" />
              <DashCard icon={Clock}   label="Pending Print"   value={pendingPrint.toLocaleString()}   color="#FEBF46" />
              <DashCard icon={Truck}   label="Sent to Vendor"  value={sentVendor.toLocaleString()}     color="#52B4F7" />
              <DashCard icon={Archive} label="Received"        value={received.toLocaleString()}       color="#4ADE80" />
            </div>

            {/* Tabs (QR-1 order: Batch List → Merchant Assignment → Search Codes) */}
            <div className="flex gap-1 bg-gray-100 rounded-xl p-1 w-fit">
              {(['batches', 'assignment', 'search'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`px-5 py-2 rounded-lg text-sm font-semibold transition-all ${tab === t ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  {t === 'batches' ? 'Batch List' : t === 'assignment' ? 'Merchant Assignment' : 'Search Codes'}
                </button>
              ))}
            </div>
          </div>

          {/* Generate panel — QR-1: only on the Batch List tab */}
          {tab === 'batches' && (
            <div className="rounded-3xl bg-white border border-gray-200 p-6 mb-6 shadow-sm">
              <h2 className="text-gray-900 font-bold text-lg mb-4 flex items-center gap-2">
                <Plus className="w-5 h-5 text-[#8215E8]" />
                Generate New Batch
              </h2>
              <div className="flex items-end gap-4 flex-wrap">
                <div>
                  <label className="block text-gray-600 text-sm mb-1">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    max={500000}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Math.min(500000, Number(e.target.value))))}
                    className="px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 w-40"
                  />
                </div>
                <div className="flex-1" />
                <button
                  onClick={handleGenerate}
                  disabled={generating}
                  className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold hover:opacity-90 transition-opacity disabled:opacity-60"
                >
                  {generating ? <Loader2 className="w-5 h-5 animate-spin" /> : <Plus className="w-5 h-5" />}
                  {generating ? 'Generating...' : 'Generate Batch'}
                </button>
              </div>
              {genError && <p className="mt-3 text-red-600 text-sm font-semibold">{genError}</p>}
              <p className="mt-3 text-gray-400 text-xs">
                Generates neutral QR codes (Serial + QR URL + PIN).
              </p>
            </div>
          )}

          {/* ── BATCH LIST ── */}
          {tab === 'batches' && (
            <div className="rounded-3xl bg-white border border-gray-200 shadow-sm overflow-visible">
              {loadingBatches ? (
                <div className="flex justify-center py-16">
                  <Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" />
                </div>
              ) : batches.length === 0 ? (
                <div className="py-16 text-center text-gray-400">No batches yet. Generate your first batch above.</div>
              ) : (
                <div className="overflow-x-auto rounded-3xl">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-100 bg-gray-50">
                        <th className="text-left px-6 py-4 text-gray-600 font-semibold">Batch ID</th>
                        <th className="text-left px-6 py-4 text-gray-600 font-semibold">Size</th>
                        <th className="text-left px-6 py-4 text-gray-600 font-semibold">Serial Range</th>
                        <th className="text-left px-6 py-4 text-gray-600 font-semibold">Created</th>
                        <th className="text-left px-6 py-4 text-gray-600 font-semibold">Gen Status</th>
                        <th className="text-left px-6 py-4 text-gray-600 font-semibold">Export Status</th>
                        <th className="text-left px-6 py-4 text-gray-600 font-semibold">Download</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batches.map((batch) => {
                        const { icon: StatusIcon, className: sClass, label: sLabel } = statusBadge(batch.generation_status);
                        const expStatus = exportStatusOf(batch);
                        return (
                          <tr key={batch.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                            <td className="px-6 py-4">
                              <span className="font-mono text-xs text-gray-600">{batch.id.slice(0, 8)}…</span>
                            </td>
                            <td className="px-6 py-4 font-semibold text-gray-900">{(batch.size ?? 0).toLocaleString()}</td>
                            <td className="px-6 py-4 text-gray-600 text-xs font-mono">
                              {batch.start_sequence != null && batch.end_sequence != null
                                ? `${batch.start_sequence.toLocaleString()} – ${batch.end_sequence.toLocaleString()}`
                                : '—'}
                            </td>
                            <td className="px-6 py-4 text-gray-500 text-xs">{fmtDate(batch.created_at)}</td>
                            <td className="px-6 py-4">
                              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${sClass}`}>
                                <StatusIcon className={`w-3 h-3 ${batch.generation_status === 'generating' ? 'animate-spin' : ''}`} />
                                {sLabel}
                              </span>
                            </td>
                            <td className="px-6 py-4 relative">
                              <ExportStatusDropdown
                                value={expStatus}
                                onChange={(s) => updateExportStatus(batch.id, s)}
                                disabled={batch.generation_status !== 'complete'}
                              />
                            </td>
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-3">
                                {batch.generation_status === 'complete' && (
                                  <button
                                    onClick={() => openPreview(batch.id)}
                                    className="flex items-center gap-1 text-xs text-gray-600 font-semibold hover:underline"
                                  >
                                    <Eye className="w-3 h-3" />Preview
                                  </button>
                                )}
                                {batch.generation_status === 'complete' && (
                                  (batch.csv_url || batch.excel_url)
                                    ? <button
                                        onClick={() => downloadSignedUrl(batch.csv_url ?? batch.excel_url!)}
                                        className="flex items-center gap-1.5 text-xs text-[#8215E8] font-semibold hover:underline"
                                      >
                                        <Download className="w-3 h-3" />CSV
                                      </button>
                                    : <span className="text-xs text-gray-400 italic">Pending…</span>
                                )}
                              </div>
                              {batch.generation_status === 'failed' && (
                                <span className="text-red-500 text-xs">{batch.error_message ?? 'Failed'}</span>
                              )}
                              {(batch.generation_status === 'pending' || batch.generation_status === 'generating') && (
                                <span className="text-gray-400 text-xs">Processing…</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── SEARCH ── */}
          {tab === 'search' && (
            <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
              <h2 className="text-gray-900 font-bold text-lg mb-4">Search QR Codes</h2>
              <div className="flex gap-3 mb-6">
                <div className="relative flex-1">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    value={searchCode}
                    onChange={(e) => setSearchCode(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                    placeholder="Search by code (e.g. DABO-0001-0000)"
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
                  />
                </div>
                <button
                  onClick={handleSearch}
                  disabled={searching}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-[#8215E8] text-white font-semibold hover:opacity-90 disabled:opacity-60"
                >
                  {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  Search
                </button>
              </div>
              {searchResults.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-100 bg-gray-50">
                        <th className="text-left px-4 py-3 text-gray-600 font-semibold">Code</th>
                        <th className="text-left px-4 py-3 text-gray-600 font-semibold">PIN</th>
                        <th className="text-left px-4 py-3 text-gray-600 font-semibold">Batch ID</th>
                        <th className="text-left px-4 py-3 text-gray-600 font-semibold">Status</th>
                        <th className="text-left px-4 py-3 text-gray-600 font-semibold">Used At</th>
                      </tr>
                    </thead>
                    <tbody>
                      {searchResults.map((row) => (
                        <tr key={row.code} className="border-b border-gray-50">
                          <td className="px-4 py-3 font-mono text-sm font-bold text-gray-900">{row.code}</td>
                          <td className="px-4 py-3 font-mono text-sm text-[#8215E8] font-bold">
                            {row.pin ?? <span className="text-gray-400 text-xs italic">no pin</span>}
                          </td>
                          <td className="px-4 py-3 text-xs text-gray-500 font-mono">{row.batch_id?.slice(0, 8)}…</td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${row.is_used ? 'bg-gray-100 text-gray-600' : 'bg-green-50 text-green-700'}`}>
                              {row.is_used ? 'Used' : 'Active'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-gray-500 text-xs">
                            {row.used_at ? fmtDate(row.used_at) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {searchResults.length === 0 && searchCode && !searching && (
                <p className="text-gray-400 text-sm text-center py-8">No codes found.</p>
              )}
            </div>
          )}

          {/* ── MERCHANT ASSIGNMENT ── */}
          {tab === 'assignment' && user && (
            <MerchantAssignmentTab adminId={user.id} />
          )}

        </div>
      </div>

      {/* ── CSV PREVIEW MODAL ── */}
      {previewRows !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setPreviewRows(null)}>
          <div className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-gray-900 font-bold text-lg">CSV Preview</h3>
              <button onClick={() => setPreviewRows(null)} className="p-1.5 rounded-lg hover:bg-gray-100"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <p className="text-gray-500 text-xs mb-4">First {previewRows.length} rows · column order: URL, PIN, Serial</p>
            {previewLoading ? (
              <div className="flex justify-center py-10"><Loader2 className="w-7 h-7 text-[#8215E8] animate-spin" /></div>
            ) : previewRows.length === 0 ? (
              <p className="text-gray-400 text-sm text-center py-8">No rows to preview.</p>
            ) : (
              <div className="overflow-x-auto max-h-[60vh]">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-gray-100 bg-gray-50">
                    <th className="text-left px-3 py-2 text-gray-600 font-semibold">QR URL</th>
                    <th className="text-left px-3 py-2 text-gray-600 font-semibold">PIN</th>
                    <th className="text-left px-3 py-2 text-gray-600 font-semibold">Serial</th>
                  </tr></thead>
                  <tbody>
                    {previewRows.map((r) => (
                      <tr key={r.serial} className="border-b border-gray-50">
                        <td className="px-3 py-2 text-xs text-[#8215E8] font-mono break-all">{r.url}</td>
                        <td className="px-3 py-2 font-mono text-gray-700">{r.pin}</td>
                        <td className="px-3 py-2 font-mono text-gray-900">{r.serial}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────

function DashCard({ icon: Icon, label, value, color }: { icon: React.ElementType; label: string; value: string; color: string }) {
  return (
    <div className="rounded-2xl bg-white border border-gray-200 px-3.5 py-2.5 shadow-sm">
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${color}15` }}>
          <Icon className="w-4 h-4" style={{ color }} />
        </div>
        <span className="text-gray-500 text-xs leading-tight">{label}</span>
      </div>
      <div className="text-gray-900 text-xl font-bold mt-1.5">{value}</div>
    </div>
  );
}

function ExportStatusDropdown({ value, onChange, disabled }: { value: ExportStatus; onChange: (s: ExportStatus) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const handleOpen = () => {
    if (disabled) return;
    if (!open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      const MENU_W = 180;
      const MENU_H = Object.keys(EXPORT_STATUS_LABELS).length * 38 + 8;
      const spaceBelow = window.innerHeight - r.bottom;
      // Flip up when there isn't room below (e.g. last row near the viewport bottom)
      const top  = spaceBelow < MENU_H + 12 ? Math.max(8, r.top - MENU_H - 4) : r.bottom + 4;
      // Right-align to the button + clamp inside the viewport
      const left = Math.max(8, Math.min(r.right - MENU_W, window.innerWidth - MENU_W - 8));
      setPos({ top, left });
    }
    setOpen((v) => !v);
  };

  return (
    <>
      <button
        ref={btnRef}
        onClick={handleOpen}
        disabled={disabled}
        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${EXPORT_STATUS_COLORS[value]} ${disabled ? 'opacity-50 cursor-default' : 'cursor-pointer hover:opacity-80'}`}
      >
        {EXPORT_STATUS_LABELS[value]}
        {!disabled && <ChevronDown className="w-3 h-3" />}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="fixed z-50 bg-white border border-gray-200 rounded-xl shadow-lg overflow-auto w-[180px] max-h-[70vh]" style={{ top: pos.top, left: pos.left }}>
            {(Object.keys(EXPORT_STATUS_LABELS) as ExportStatus[]).map((s) => (
              <button
                key={s}
                onClick={() => { onChange(s); setOpen(false); }}
                className={`w-full text-left px-4 py-2 text-xs font-semibold hover:bg-gray-50 ${EXPORT_STATUS_COLORS[s]}`}
              >
                {EXPORT_STATUS_LABELS[s]}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
