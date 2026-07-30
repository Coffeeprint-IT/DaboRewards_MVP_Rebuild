import { useState, useEffect, useMemo } from 'react';
import { Loader2, Link2, CheckCircle2, AlertTriangle, Ban, Play, Package, Pencil } from 'lucide-react';
import {
  listAllAdminMerchants, listAdminCampaigns, assignQrRange,
  listQrAssignments, setAssignmentStatus, getBatchInventory, updateAssignment,
} from '@dabo/services';
import type { QrAssignmentRow, BatchInventoryRow, AssignRangeResult } from '@dabo/services';
import { formatQRCode, extractSequence, normalizeQRCode } from '@dabo/utils';

type Merchant = { id: string; name: string; is_active: boolean };
type Campaign = { id: string; title: string; status: string };

function fmtDate(str: string) {
  const d = new Date(str);
  return d.toLocaleString('en-MY', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Accepts a sequence number ("1"), an 8-digit serial, or a full DABO code. */
function parseSeq(input: string): number | null {
  const t = input.trim();
  if (!t) return null;
  const norm = normalizeQRCode(t);
  if (norm) { const s = extractSequence(norm); if (s != null) return s; }
  const n = parseInt(t.replace(/\D/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Simple page-number pager (Prev · 1 2 3 … · Next). Hidden when ≤1 page. */
function Pager({ page, total, pageSize, onChange }: { page: number; total: number; pageSize: number; onChange: (p: number) => void }) {
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;
  const cur = Math.min(page, pages);
  return (
    <div className="flex items-center justify-center flex-wrap gap-1 mt-3 text-sm">
      <button disabled={cur <= 1} onClick={() => onChange(cur - 1)} className="px-3 py-1 rounded-lg border border-gray-200 text-gray-600 disabled:opacity-40 hover:bg-gray-50">Prev</button>
      {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
        <button key={p} onClick={() => onChange(p)} className={`px-3 py-1 rounded-lg border ${p === cur ? 'bg-[#8215E8] text-white border-[#8215E8]' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>{p}</button>
      ))}
      <button disabled={cur >= pages} onClick={() => onChange(cur + 1)} className="px-3 py-1 rounded-lg border border-gray-200 text-gray-600 disabled:opacity-40 hover:bg-gray-50">Next</button>
    </div>
  );
}

export function MerchantAssignmentTab({ adminId }: { adminId: string }) {
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [assignments, setAssignments] = useState<QrAssignmentRow[]>([]);
  const [inventory, setInventory] = useState<BatchInventoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const PAGE_SIZE = 10;
  const [invPage, setInvPage] = useState(1);
  const [asgPage, setAsgPage] = useState(1);

  // Form state
  const [merchantId, setMerchantId] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [startInput, setStartInput] = useState('');
  const [qtyInput, setQtyInput] = useState('');
  const [tokenReward, setTokenReward] = useState(1);
  const [pointsReward, setPointsReward] = useState(0);
  const [ticketReward, setTicketReward] = useState(0);
  const [status, setStatus] = useState<'active' | 'suspended' | 'completed'>('active');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Edit-assignment modal state
  const [editing, setEditing] = useState<QrAssignmentRow | null>(null);
  const [editForm, setEditForm] = useState({ token: 1, points: 0, ticket: 0, notes: '', status: 'active' as 'active' | 'suspended' | 'completed', campaign: '' });
  const [editSaving, setEditSaving] = useState(false);

  function openEdit(a: QrAssignmentRow) {
    setEditing(a);
    setEditForm({ token: Number(a.token_reward), points: a.points_reward, ticket: a.ticket_reward, notes: a.notes ?? '', status: a.status, campaign: a.campaign_id ?? '' });
  }
  async function saveEdit() {
    if (!editing) return;
    setEditSaving(true);
    try {
      await updateAssignment(editing.id, {
        token_reward: editForm.token, points_reward: editForm.points, ticket_reward: editForm.ticket,
        notes: editForm.notes || null, status: editForm.status,
        campaign_id: editForm.campaign || null,
      });
      setEditing(null);
      await loadAll();
    } catch (e) {
      setFeedback({ ok: false, msg: e instanceof Error ? e.message : 'Update failed.' });
    } finally { setEditSaving(false); }
  }

  const seqStart = useMemo(() => parseSeq(startInput), [startInput]);
  const quantity = useMemo(() => {
    const n = parseInt(qtyInput.replace(/\D/g, ''), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [qtyInput]);
  // End QR is auto-calculated from Start + Quantity (no manual end entry).
  const seqEnd = useMemo(
    () => (seqStart != null && quantity != null ? seqStart + quantity - 1 : null),
    [seqStart, quantity],
  );

  useEffect(() => { loadAll(); }, []);

  async function loadAll() {
    setLoading(true);
    const [m, c, a, inv] = await Promise.all([
      listAllAdminMerchants().catch(() => []),
      listAdminCampaigns().catch(() => []),
      listQrAssignments(100).catch(() => []),
      getBatchInventory().catch(() => []),
    ]);
    setMerchants((m as Merchant[]).filter((x) => x.is_active));
    setCampaigns((c as Campaign[]));
    setAssignments(a as QrAssignmentRow[]);
    setInventory(inv as BatchInventoryRow[]);
    setLoading(false);
  }

  function describeConflict(r: AssignRangeResult): string {
    switch (r.reason) {
      case 'range_conflict': {
        const parts: string[] = [];
        if (r.used_count) parts.push(`${r.used_count} already redeemed (e.g. ${(r.used_samples ?? []).slice(0, 3).join(', ')})`);
        if (r.already_assigned) parts.push(`${r.already_assigned} already assigned (e.g. ${(r.assigned_samples ?? []).slice(0, 3).join(', ')})`);
        return `Range conflict — nothing was assigned. ${parts.join('; ')}.`;
      }
      case 'codes_missing_in_range':
        return `This range includes ${r.missing} code(s) that don't exist yet (requested ${r.requested}, found ${r.found}). Generate them first or narrow the range.`;
      case 'merchant_not_found_or_inactive': return 'Selected merchant is missing or inactive.';
      case 'campaign_not_found': return 'Selected campaign no longer exists.';
      case 'invalid_range': return 'Invalid range. Check the start and end codes.';
      case 'not_authorized': return 'You are not authorized to assign QR codes.';
      default: return r.reason ?? 'Assignment failed.';
    }
  }

  async function handleAssign() {
    setFeedback(null);
    if (!merchantId) { setFeedback({ ok: false, msg: 'Please select a merchant.' }); return; }
    if (seqStart == null) { setFeedback({ ok: false, msg: 'Enter a valid Start QR.' }); return; }
    if (quantity == null) { setFeedback({ ok: false, msg: 'Enter a valid quantity (1 or more).' }); return; }
    if (seqEnd == null)   { setFeedback({ ok: false, msg: 'Enter a valid range.' }); return; }

    setSubmitting(true);
    try {
      const res = await assignQrRange(adminId, {
        merchantId,
        campaignId: campaignId || null,
        seqStart, seqEnd,
        tokenReward, pointsReward, ticketReward,
        notes: notes || null,
        status,
      });
      if (res.ok) {
        setFeedback({ ok: true, msg: `Assigned ${res.assigned} codes (${res.code_start} → ${res.code_end}).` });
        setStartInput(''); setQtyInput(''); setNotes('');
        await loadAll();
      } else {
        setFeedback({ ok: false, msg: describeConflict(res) });
      }
    } catch (e) {
      setFeedback({ ok: false, msg: e instanceof Error ? e.message : 'Assignment failed.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function changeStatus(id: string, next: 'active' | 'suspended' | 'completed') {
    try { await setAssignmentStatus(id, next); await loadAll(); }
    catch (e) { setFeedback({ ok: false, msg: e instanceof Error ? e.message : 'Status update failed.' }); }
  }

  const statusBadge = (s: string) =>
    s === 'active' ? 'bg-green-50 text-green-700'
    : s === 'suspended' ? 'bg-red-50 text-red-600'
    : 'bg-gray-100 text-gray-600';

  return (
    <div className="space-y-8">
      {/* ── ASSIGN FORM ── */}
      <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
        <h2 className="text-gray-900 font-bold text-lg mb-4 flex items-center gap-2">
          <Link2 className="w-5 h-5 text-[#8215E8]" /> Assign QR Range
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-gray-600 text-sm mb-1">Merchant *</label>
            <select value={merchantId} onChange={(e) => setMerchantId(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50">
              <option value="">Select merchant…</option>
              {merchants.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-gray-600 text-sm mb-1">Campaign (optional)</label>
            <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50">
              <option value="">— None —</option>
              {campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-gray-600 text-sm mb-1">Start QR *</label>
            <input value={startInput} onChange={(e) => setStartInput(e.target.value)} placeholder="DABO-0000-0001 or 1"
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 font-mono focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
            {seqStart != null && <p className="text-xs text-gray-400 mt-1">→ {formatQRCode(seqStart)}</p>}
          </div>
          <div>
            <label className="block text-gray-600 text-sm mb-1">Quantity *</label>
            <input type="number" min={1} value={qtyInput} onChange={(e) => setQtyInput(e.target.value)} placeholder="e.g. 55"
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
            <p className="text-xs text-gray-400 mt-1">End QR is calculated automatically</p>
          </div>
        </div>

        <div className="mt-3 text-sm font-semibold">
          {seqStart != null && seqEnd != null && quantity != null
            ? <span className="text-[#8215E8]">{formatQRCode(seqStart)} → {formatQRCode(seqEnd)} ({quantity.toLocaleString()} units)</span>
            : <span className="text-gray-400">Enter Start QR and Quantity to see the range</span>}
        </div>

        {/* Rewards */}
        <div className="mt-5">
          <label className="block text-gray-600 text-sm mb-2 font-semibold">Rewards Configuration</label>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-gray-500 text-xs mb-1">Stamp (locked)</label>
              <input value={1} disabled
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-gray-500 font-semibold" />
            </div>
            <div>
              <label className="block text-gray-500 text-xs mb-1">Token</label>
              <input type="number" min={0} step="0.5" value={tokenReward}
                onChange={(e) => setTokenReward(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
            </div>
            <div>
              <label className="block text-gray-500 text-xs mb-1">Points (future)</label>
              <input type="number" min={0} value={pointsReward}
                onChange={(e) => setPointsReward(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
            </div>
            <div>
              <label className="block text-gray-500 text-xs mb-1">Ticket (future)</label>
              <input type="number" min={0} value={ticketReward}
                onChange={(e) => setTicketReward(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
            </div>
          </div>
          <p className="text-xs text-gray-400 mt-1">Stamp is fixed at 1 per scan. On claim: Token (×tier) + Stamp + Points credited; Tickets enter the linked merchant campaign (or the generic ticket pool if no campaign is set).</p>
        </div>

        {/* Notes + status */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div>
            <label className="block text-gray-600 text-sm mb-1">Notes (optional)</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Coffee Bean Launch — KL outlets"
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
          </div>
          <div>
            <label className="block text-gray-600 text-sm mb-1">Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50">
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        </div>

        {feedback && (
          <div className={`mt-4 flex items-start gap-2 rounded-xl p-3 text-sm font-medium ${feedback.ok ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
            {feedback.ok ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />}
            <span>{feedback.msg}</span>
          </div>
        )}

        <div className="mt-5 flex justify-end">
          <button onClick={handleAssign} disabled={submitting}
            className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold hover:opacity-90 transition-opacity disabled:opacity-60">
            {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Link2 className="w-5 h-5" />}
            {submitting ? 'Assigning…' : 'Assign Range'}
          </button>
        </div>
      </div>

      {/* ── INVENTORY ── */}
      <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
        <h2 className="text-gray-900 font-bold text-lg mb-4 flex items-center gap-2">
          <Package className="w-5 h-5 text-[#8215E8]" /> Inventory by Batch
        </h2>
        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="w-7 h-7 text-[#8215E8] animate-spin" /></div>
        ) : inventory.length === 0 ? (
          <p className="text-gray-400 text-sm text-center py-8">No batches yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left px-4 py-3 text-gray-600 font-semibold">Batch</th>
                  <th className="text-right px-4 py-3 text-gray-600 font-semibold">Generated</th>
                  <th className="text-right px-4 py-3 text-gray-600 font-semibold">Assigned</th>
                  <th className="text-right px-4 py-3 text-gray-600 font-semibold">Redeemed</th>
                  <th className="text-right px-4 py-3 text-gray-600 font-semibold">Available</th>
                </tr>
              </thead>
              <tbody>
                {inventory.slice((invPage - 1) * PAGE_SIZE, invPage * PAGE_SIZE).map((b) => (
                  <tr key={b.batch_id} className="border-b border-gray-50">
                    <td className="px-4 py-3 font-mono text-xs text-gray-500">{b.batch_id.slice(0, 8)}…<span className="block text-gray-400">{fmtDate(b.created_at)}</span></td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-900">{b.generated.toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-[#52B4F7] font-semibold">{b.assigned.toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-[#8215E8] font-semibold">{b.redeemed.toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-green-600 font-semibold">{b.available.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager page={invPage} total={inventory.length} pageSize={PAGE_SIZE} onChange={setInvPage} />
          </div>
        )}
      </div>

      {/* ── HISTORY ── */}
      <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
        <h2 className="text-gray-900 font-bold text-lg mb-4">Assignment History</h2>
        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="w-7 h-7 text-[#8215E8] animate-spin" /></div>
        ) : assignments.length === 0 ? (
          <p className="text-gray-400 text-sm text-center py-8">No assignments yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left px-3 py-3 text-gray-600 font-semibold">Merchant</th>
                  <th className="text-left px-3 py-3 text-gray-600 font-semibold">Campaign</th>
                  <th className="text-left px-3 py-3 text-gray-600 font-semibold">Range</th>
                  <th className="text-right px-3 py-3 text-gray-600 font-semibold">Qty</th>
                  <th className="text-center px-3 py-3 text-gray-600 font-semibold">S / T / P / Tk</th>
                  <th className="text-left px-3 py-3 text-gray-600 font-semibold">Assigned</th>
                  <th className="text-left px-3 py-3 text-gray-600 font-semibold">Status</th>
                  <th className="text-left px-3 py-3 text-gray-600 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {assignments.slice((asgPage - 1) * PAGE_SIZE, asgPage * PAGE_SIZE).map((a) => (
                  <tr key={a.id} className="border-b border-gray-50 align-top">
                    <td className="px-3 py-3 font-semibold text-gray-900">{a.merchants?.name ?? '—'}</td>
                    <td className="px-3 py-3 text-gray-600">{a.campaigns?.title ?? '—'}</td>
                    <td className="px-3 py-3 font-mono text-xs text-gray-700">{a.code_start}<br />→ {a.code_end}</td>
                    <td className="px-3 py-3 text-right font-semibold">{a.quantity.toLocaleString()}</td>
                    <td className="px-3 py-3 text-center text-xs text-gray-600">{a.stamp_reward} / {a.token_reward} / {a.points_reward} / {a.ticket_reward}</td>
                    <td className="px-3 py-3 text-xs text-gray-500">{fmtDate(a.assigned_at)}{a.notes && <span className="block text-gray-400 italic mt-0.5">{a.notes}</span>}</td>
                    <td className="px-3 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusBadge(a.status)}`}>{a.status}</span></td>
                    <td className="px-3 py-3">
                      <div className="flex gap-1">
                        <button onClick={() => openEdit(a)} title="Edit"
                          className="p-1.5 rounded-lg text-[#8215E8] hover:bg-purple-50"><Pencil className="w-4 h-4" /></button>
                        {a.status !== 'suspended' && (
                          <button onClick={() => changeStatus(a.id, 'suspended')} title="Suspend"
                            className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"><Ban className="w-4 h-4" /></button>
                        )}
                        {a.status !== 'active' && (
                          <button onClick={() => changeStatus(a.id, 'active')} title="Activate"
                            className="p-1.5 rounded-lg text-green-600 hover:bg-green-50"><Play className="w-4 h-4" /></button>
                        )}
                        {a.status !== 'completed' && (
                          <button onClick={() => changeStatus(a.id, 'completed')} title="Mark completed"
                            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"><CheckCircle2 className="w-4 h-4" /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager page={asgPage} total={assignments.length} pageSize={PAGE_SIZE} onChange={setAsgPage} />
          </div>
        )}
      </div>

      {/* ── EDIT ASSIGNMENT MODAL ── */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setEditing(null)}>
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-gray-900 font-bold text-lg mb-1">Edit Assignment</h3>
            <p className="text-gray-500 text-xs mb-4">{editing.merchants?.name} · {editing.code_start} → {editing.code_end}</p>
            <div className="grid grid-cols-3 gap-3 mb-3">
              <div>
                <label className="block text-gray-500 text-xs mb-1">Stamp (locked)</label>
                <input value={1} disabled className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-gray-500 font-semibold" />
              </div>
              <div>
                <label className="block text-gray-500 text-xs mb-1">Token</label>
                <input type="number" min={0} step="0.5" value={editForm.token}
                  onChange={(e) => setEditForm({ ...editForm, token: Math.max(0, Number(e.target.value)) })}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
              </div>
              <div>
                <label className="block text-gray-500 text-xs mb-1">Points</label>
                <input type="number" min={0} value={editForm.points}
                  onChange={(e) => setEditForm({ ...editForm, points: Math.max(0, Number(e.target.value)) })}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-gray-500 text-xs mb-1">Ticket</label>
                <input type="number" min={0} value={editForm.ticket}
                  onChange={(e) => setEditForm({ ...editForm, ticket: Math.max(0, Number(e.target.value)) })}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
              </div>
              <div>
                <label className="block text-gray-500 text-xs mb-1">Status</label>
                <select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value as typeof editForm.status })}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50">
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
            </div>
            {/* Campaign link — choose a campaign or "No campaign" to unlink */}
            <label className="block text-gray-500 text-xs mb-1">Campaign</label>
            <select value={editForm.campaign} onChange={(e) => setEditForm({ ...editForm, campaign: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white mb-3 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50">
              <option value="">No campaign</option>
              {campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
            <label className="block text-gray-500 text-xs mb-1">Notes</label>
            <input value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 mb-2 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
            <p className="text-xs text-gray-400 mb-4">Token, Points, Ticket, status &amp; campaign apply to this assignment's codes on claim. Tickets enter the linked merchant campaign (or the generic pool if none). Stamp stays 1.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setEditing(null)} className="px-4 py-2 rounded-full border border-gray-200 text-gray-700 font-semibold">Cancel</button>
              <button onClick={saveEdit} disabled={editSaving}
                className="px-5 py-2 rounded-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold disabled:opacity-60 flex items-center gap-2">
                {editSaving && <Loader2 className="w-4 h-4 animate-spin" />} Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
