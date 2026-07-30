import { AdminSidebar } from '../components/AdminSidebar';
import { Gamepad2, Flame, Loader2, Save, Check, Plus, X, Pencil, Trash2, ToggleLeft, ToggleRight, ArrowUp, ArrowDown } from 'lucide-react';
import { useState, useEffect } from 'react';
import {
  listSpinSegments, getStreakSchedule, supabase,
  upsertSpinSegment, toggleSpinSegment, deleteSpinSegment, updateSpinSegmentOrder,
} from '@dabo/services';
import type { SpinSegmentRow, SpinSegmentUpsertParams } from '@dabo/services';

const DEFAULT_SCHEDULE = { day_1: 1, day_2: 1, day_3: 2, day_4: 1, day_5: 1, day_6: 1, day_7: 3 };

const REWARD_TYPES = ['points', 'tokens', 'tickets'] as const;
const PRESET_COLORS = ['#8215E8', '#FEBF46', '#FC6868', '#52B4F7', '#4ADE80', '#F59E0B', '#5B0EA6', '#22C55E'];

const EMPTY_SEG: SpinSegmentUpsertParams = {
  label: '',
  reward_type: 'tokens',
  reward_amount: 1,
  weight: 10,
  color: '#8215E8',
  is_active: true,
};

interface SegModal { open: boolean; mode: 'create' | 'edit'; seg: SpinSegmentRow | null; }

export function AdminGames() {
  const [segments, setSegments]     = useState<SpinSegmentRow[]>([]);
  const [loading, setLoading]       = useState(true);
  const [schedule, setSchedule]     = useState<Record<string, number>>(DEFAULT_SCHEDULE);
  const [scheduleLoading, setScheduleLoading] = useState(true);
  const [savingSchedule, setSavingSchedule]   = useState(false);
  const [savedSchedule, setSavedSchedule]     = useState(false);
  const [scheduleError, setScheduleError]     = useState('');

  const [segModal, setSegModal]     = useState<SegModal>({ open: false, mode: 'create', seg: null });
  const [segForm, setSegForm]       = useState<SpinSegmentUpsertParams>(EMPTY_SEG);
  const [savingSeg, setSavingSeg]   = useState(false);
  const [segError, setSegError]     = useState('');

  useEffect(() => {
    listSpinSegments().then(setSegments).finally(() => setLoading(false));
    getStreakSchedule().then(setSchedule).finally(() => setScheduleLoading(false));
  }, []);

  const totalWeight = segments.reduce((s, seg) => s + seg.weight, 0);

  // ── Streak ────────────────────────────────────────────────────────────────────

  const handleSaveSchedule = async () => {
    setSavingSchedule(true);
    setScheduleError('');
    setSavedSchedule(false);
    try {
      const { error } = await supabase
        .from('system_config')
        .update({ value: JSON.stringify(schedule) })
        .eq('key', 'daily_streak_rewards');
      if (error) throw error;
      setSavedSchedule(true);
      setTimeout(() => setSavedSchedule(false), 3000);
    } catch (e: unknown) {
      setScheduleError((e as { message?: string })?.message ?? 'Save failed');
    } finally {
      setSavingSchedule(false);
    }
  };

  // ── Spin Segments ─────────────────────────────────────────────────────────────

  const openCreateSeg = () => {
    setSegForm({ ...EMPTY_SEG });
    setSegError('');
    setSegModal({ open: true, mode: 'create', seg: null });
  };

  const openEditSeg = (seg: SpinSegmentRow) => {
    setSegForm({
      label:         seg.label,
      reward_type:   seg.reward_type as SpinSegmentUpsertParams['reward_type'],
      reward_amount: seg.reward_amount,
      weight:        seg.weight,
      color:         seg.color ?? '#8215E8',
      is_active:     seg.is_active,
    });
    setSegError('');
    setSegModal({ open: true, mode: 'edit', seg });
  };

  const handleSaveSeg = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSeg(true);
    setSegError('');
    try {
      const saved = await upsertSpinSegment(segForm, segModal.seg?.id);
      if (segModal.mode === 'create') {
        setSegments((prev) => [...prev, saved]);
      } else {
        setSegments((prev) => prev.map((s) => s.id === saved.id ? saved : s));
      }
      setSegModal({ open: false, mode: 'create', seg: null });
    } catch (err: unknown) {
      setSegError((err as { message?: string })?.message ?? 'Save failed');
    } finally {
      setSavingSeg(false);
    }
  };

  const handleToggleSeg = async (seg: SpinSegmentRow) => {
    try {
      await toggleSpinSegment(seg.id, !seg.is_active);
      setSegments((prev) => prev.map((s) => s.id === seg.id ? { ...s, is_active: !s.is_active } : s));
    } catch (e: unknown) {
      alert((e as { message?: string })?.message ?? 'Toggle failed');
    }
  };

  const handleDeleteSeg = async (seg: SpinSegmentRow) => {
    if (!confirm(`Delete segment "${seg.label}"?`)) return;
    try {
      await deleteSpinSegment(seg.id);
      setSegments((prev) => prev.filter((s) => s.id !== seg.id));
    } catch (e: unknown) {
      alert((e as { message?: string })?.message ?? 'Delete failed');
    }
  };

  const handleMoveSegment = async (seg: SpinSegmentRow, direction: 'up' | 'down') => {
    const sorted = [...segments].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));
    const idx = sorted.findIndex((s) => s.id === seg.id);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;

    const current = sorted[idx];
    const swap    = sorted[swapIdx];
    const newCurrentOrder = swap.sort_order;
    const newSwapOrder    = current.sort_order;

    try {
      await Promise.all([
        updateSpinSegmentOrder(current.id, newCurrentOrder),
        updateSpinSegmentOrder(swap.id, newSwapOrder),
      ]);
      setSegments((prev) => prev.map((s) => {
        if (s.id === current.id) return { ...s, sort_order: newCurrentOrder };
        if (s.id === swap.id)    return { ...s, sort_order: newSwapOrder };
        return s;
      }));
    } catch (e: unknown) {
      alert((e as { message?: string })?.message ?? 'Reorder failed');
    }
  };

  const sf = <K extends keyof SpinSegmentUpsertParams>(k: K, v: SpinSegmentUpsertParams[K]) =>
    setSegForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">
          <div className="mb-8">
            <h1 className="text-gray-900 text-3xl font-bold">Game Control</h1>
            <p className="text-gray-600 mt-2">Manage spin wheel segments and daily streak rewards</p>
          </div>

          {/* ── Daily Streak Schedule ─────────────────────────────────────────── */}
          <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm mb-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-orange-100 flex items-center justify-center">
                <Flame className="w-5 h-5 text-orange-500" />
              </div>
              <div>
                <h2 className="text-gray-900 font-bold text-lg">Daily Streak Rewards</h2>
                <p className="text-gray-500 text-sm">Tokens awarded per day in the 7-day cycle. Day 7 resets the cycle.</p>
              </div>
            </div>

            {scheduleLoading ? (
              <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 text-[#8215E8] animate-spin" /></div>
            ) : (
              <>
                <div className="grid grid-cols-7 gap-3 mb-6">
                  {[1,2,3,4,5,6,7].map((day) => {
                    const key = `day_${day}`;
                    const isBig = day === 3 || day === 7;
                    return (
                      <div key={day} className={`rounded-2xl border-2 p-3 text-center ${isBig ? 'border-orange-300 bg-orange-50' : 'border-gray-200 bg-gray-50'}`}>
                        <div className="text-xs font-semibold text-gray-500 mb-2">Day {day}{day === 7 ? ' 🎉' : ''}</div>
                        <input
                          type="number"
                          min={1}
                          max={99}
                          value={schedule[key] ?? 1}
                          onChange={(e) => setSchedule((s) => ({ ...s, [key]: Math.max(1, Number(e.target.value)) }))}
                          className={`w-full text-center text-2xl font-bold rounded-xl border-0 bg-transparent focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 ${isBig ? 'text-orange-600' : 'text-gray-900'}`}
                        />
                        <div className="text-xs text-gray-400 mt-1">token{(schedule[key] ?? 1) !== 1 ? 's' : ''}</div>
                      </div>
                    );
                  })}
                </div>

                {scheduleError && <p className="text-red-600 text-sm mb-3">{scheduleError}</p>}

                <button
                  onClick={handleSaveSchedule}
                  disabled={savingSchedule}
                  className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-orange-500 to-[#F59E0B] text-white font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity"
                >
                  {savingSchedule ? <Loader2 className="w-4 h-4 animate-spin" /> : savedSchedule ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                  {savedSchedule ? 'Saved!' : 'Save Schedule'}
                </button>
              </>
            )}
          </div>

          {/* ── Spin Wheel ───────────────────────────────────────────────────── */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center">
                <Gamepad2 className="w-5 h-5 text-[#8215E8]" />
              </div>
              <div>
                <h2 className="text-gray-900 font-bold text-lg">Spin Wheel Segments</h2>
                <p className="text-gray-500 text-sm">
                  Total weight: <span className="font-bold text-[#8215E8]">{totalWeight}</span>
                  {totalWeight !== 100 && totalWeight > 0 && <span className="text-orange-500 ml-2">(weights should sum to 100)</span>}
                </p>
              </div>
            </div>
            <button
              onClick={openCreateSeg}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold hover:opacity-90 transition-opacity text-sm"
            >
              <Plus className="w-4 h-4" /> Add Segment
            </button>
          </div>

          <div className="grid grid-cols-3 gap-4 mb-6">
            <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
              <p className="text-gray-500 text-sm mb-1">Total Segments</p>
              <p className="text-gray-900 text-3xl font-bold">{segments.length}</p>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
              <p className="text-gray-500 text-sm mb-1">Active Segments</p>
              <p className="text-[#4ADE80] text-3xl font-bold">{segments.filter((s) => s.is_active).length}</p>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
              <p className="text-gray-500 text-sm mb-1">Total Weight</p>
              <p className="text-[#8215E8] text-3xl font-bold">{totalWeight}</p>
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : segments.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-gray-400 mb-4">No spin segments configured.</p>
              <button onClick={openCreateSeg} className="px-6 py-3 rounded-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold text-sm">Add First Segment</button>
            </div>
          ) : (
            <div className="rounded-3xl bg-white border border-gray-200 shadow-sm overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="text-left px-4 py-4 text-gray-600 font-semibold w-16">Order</th>
                    <th className="text-left px-6 py-4 text-gray-600 font-semibold">Segment</th>
                    <th className="text-left px-6 py-4 text-gray-600 font-semibold">Reward</th>
                    <th className="text-left px-6 py-4 text-gray-600 font-semibold">Weight</th>
                    <th className="text-left px-6 py-4 text-gray-600 font-semibold">Probability</th>
                    <th className="text-left px-6 py-4 text-gray-600 font-semibold">Color</th>
                    <th className="text-left px-6 py-4 text-gray-600 font-semibold">Status</th>
                    <th className="text-left px-6 py-4 text-gray-600 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {[...segments].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id)).map((seg, rowIdx, sorted) => {
                    const prob = totalWeight > 0 ? ((seg.weight / totalWeight) * 100).toFixed(1) : '0';
                    const isFirst = rowIdx === 0;
                    const isLast  = rowIdx === sorted.length - 1;
                    return (
                      <tr key={seg.id} className="border-b border-gray-50 hover:bg-gray-50/50">
                        <td className="px-4 py-4">
                          <div className="flex flex-col gap-0.5">
                            <button
                              onClick={() => handleMoveSegment(seg, 'up')}
                              disabled={isFirst}
                              title="Move up"
                              className="p-1 rounded hover:bg-gray-100 disabled:opacity-20 disabled:cursor-not-allowed text-gray-500 hover:text-[#8215E8]"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-center text-xs text-gray-400 font-mono">{seg.sort_order}</span>
                            <button
                              onClick={() => handleMoveSegment(seg, 'down')}
                              disabled={isLast}
                              title="Move down"
                              className="p-1 rounded hover:bg-gray-100 disabled:opacity-20 disabled:cursor-not-allowed text-gray-500 hover:text-[#8215E8]"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="px-6 py-4 font-semibold text-gray-900">{seg.label}</td>
                        <td className="px-6 py-4">
                          <span className="font-bold text-[#FEBF46]">{seg.reward_amount}</span>
                          <span className="text-gray-500 ml-1">{seg.reward_type}</span>
                        </td>
                        <td className="px-6 py-4 text-gray-700">{seg.weight}</td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 bg-gray-100 rounded-full h-2 overflow-hidden max-w-[80px]">
                              <div className="h-full rounded-full bg-[#8215E8]" style={{ width: `${prob}%` }} />
                            </div>
                            <span className="text-gray-700 text-xs">{prob}%</span>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          {seg.color && (
                            <div className="flex items-center gap-2">
                              <div className="w-5 h-5 rounded-full border border-gray-200" style={{ backgroundColor: seg.color }} />
                              <span className="text-gray-500 text-xs font-mono">{seg.color}</span>
                            </div>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${seg.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                            {seg.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-1.5">
                            <button onClick={() => openEditSeg(seg)} title="Edit" className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-[#8215E8] transition-colors">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => handleToggleSeg(seg)} title={seg.is_active ? 'Deactivate' : 'Activate'} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-[#52B4F7] transition-colors">
                              {seg.is_active ? <ToggleRight className="w-4 h-4 text-green-600" /> : <ToggleLeft className="w-4 h-4 text-gray-400" />}
                            </button>
                            <button onClick={() => handleDeleteSeg(seg)} title="Delete" className="p-1.5 rounded-lg hover:bg-red-50 text-gray-500 hover:text-red-600 transition-colors">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Segment Create/Edit Modal */}
      {segModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h2 className="text-gray-900 font-bold text-xl">
                {segModal.mode === 'create' ? 'Add Segment' : 'Edit Segment'}
              </h2>
              <button onClick={() => setSegModal({ ...segModal, open: false })} className="p-2 rounded-xl hover:bg-gray-100">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <form onSubmit={handleSaveSeg} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Label *</label>
                <input value={segForm.label} onChange={(e) => sf('label', e.target.value)} placeholder="e.g. 5 Tokens" required className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Reward Type *</label>
                  <select value={segForm.reward_type} onChange={(e) => sf('reward_type', e.target.value as SpinSegmentUpsertParams['reward_type'])} className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white capitalize">
                    {REWARD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Reward Amount *</label>
                  <input type="number" min={1} value={segForm.reward_amount} onChange={(e) => sf('reward_amount', Number(e.target.value))} required className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Weight (higher = more likely)</label>
                <input type="number" min={1} max={1000} value={segForm.weight} onChange={(e) => sf('weight', Number(e.target.value))} className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                <p className="text-xs text-gray-400 mt-1">Total weight of all segments should equal 100 for clean percentages</p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Color</label>
                <div className="flex gap-2 flex-wrap mb-2">
                  {PRESET_COLORS.map((c) => (
                    <button key={c} type="button" onClick={() => sf('color', c)}
                      className={`w-8 h-8 rounded-full border-2 transition-all ${segForm.color === c ? 'border-gray-900 scale-110' : 'border-transparent'}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <input type="color" value={segForm.color ?? '#8215E8'} onChange={(e) => sf('color', e.target.value)} className="w-full h-10 rounded-xl border border-gray-200 cursor-pointer p-1" />
              </div>

              <div className="flex items-center gap-3">
                <input type="checkbox" id="seg_active" checked={segForm.is_active} onChange={(e) => sf('is_active', e.target.checked)} className="w-4 h-4 rounded accent-[#8215E8]" />
                <label htmlFor="seg_active" className="text-sm font-semibold text-gray-700">Active (included in spin)</label>
              </div>

              {segError && <p className="text-red-600 text-sm font-semibold">{segError}</p>}

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setSegModal({ ...segModal, open: false })} className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-700 font-semibold">Cancel</button>
                <button type="submit" disabled={savingSeg} className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
                  {savingSeg ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {segModal.mode === 'create' ? 'Add' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
