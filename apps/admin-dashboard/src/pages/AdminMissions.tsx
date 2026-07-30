import { AdminSidebar } from '../components/AdminSidebar';
import { Target, Search, Plus, Edit2, Power, RotateCcw, Loader2, X, Check, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import {
  listAdminMissions, createAdminMission, updateAdminMission,
  toggleAdminMission, resetAdminMissionProgress, deleteAdminMission,
  listAdminCampaigns, listMissionActionTypes, uploadMediaFile,
} from '@dabo/services';
import type { AdminMission, AdminCampaign, MissionUpsertParams, MissionConditionParam, MissionActionType } from '@dabo/services';

// ─── Constants ────────────────────────────────────────────────────────────────
const PERIOD_TYPES = [
  { value: 'daily',                label: 'Daily' },
  { value: 'weekly',               label: 'Weekly' },
  { value: 'one_time',             label: 'One-Time' },
  { value: 'campaign_repeatable',  label: 'Campaign Repeatable' },
  { value: 'referral',             label: 'Referral' },
  { value: 'campaign',             label: 'Campaign (legacy)' },
  { value: 'partner',              label: 'Partner' },
];
// Fallback shown while DB action types load
const FALLBACK_ACTION_TYPES: MissionActionType[] = [
  { slug: 'scan_qr',        label: 'Scan QR Code',   description: null, is_active: true },
  { slug: 'spin_wheel',     label: 'Spin Wheel',     description: null, is_active: true },
  { slug: 'refer_user',     label: 'Refer a Friend', description: null, is_active: true },
  { slug: 'enter_campaign', label: 'Enter Campaign', description: null, is_active: true },
  { slug: 'partner_visit',  label: 'Partner Visit',  description: null, is_active: true },
];
const REWARD_TYPES = ['points', 'tokens', 'tickets'];
const RESET_STRATEGIES = [
  { value: 'campaign', label: 'After campaign ends' },
  { value: 'daily',    label: 'Daily reset' },
  { value: 'weekly',   label: 'Weekly reset' },
  { value: 'manual',   label: 'Manual reset only' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function periodBadge(period: string) {
  switch (period) {
    case 'daily':               return 'bg-yellow-50 text-yellow-700 border-yellow-200';
    case 'weekly':              return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'one_time':            return 'bg-purple-50 text-purple-700 border-purple-200';
    case 'campaign_repeatable': return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'referral':            return 'bg-pink-50 text-pink-700 border-pink-200';
    case 'campaign':            return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    case 'partner':             return 'bg-teal-50 text-teal-700 border-teal-200';
    default:                    return 'bg-gray-100 text-gray-600 border-gray-200';
  }
}
function rewardColor(type: string) {
  if (type === 'tokens')  return '#8215E8';
  if (type === 'tickets') return '#FC6868';
  return '#FEBF46';
}

// ─── Form state ───────────────────────────────────────────────────────────────
interface FormState extends MissionUpsertParams {
  conditions: MissionConditionParam[];
  image_url: string;
}

const EMPTY_FORM: FormState = {
  title: '', description: '', type: 'daily', action_type: 'scan_qr',
  action_count: 1, reward_type: 'tokens', reward_amount: 1,
  is_repeatable: false, campaign_id: '', reset_strategy: 'campaign',
  valid_from: '', valid_until: '', image_url: '', conditions: [],
};

interface ModalState { open: boolean; mode: 'create' | 'edit'; mission: AdminMission | null; }

// ─── Component ────────────────────────────────────────────────────────────────
export function AdminMissions() {
  const [missions, setMissions]         = useState<AdminMission[]>([]);
  const [campaigns, setCampaigns]       = useState<AdminCampaign[]>([]);
  const [actionTypes, setActionTypes]   = useState<MissionActionType[]>(FALLBACK_ACTION_TYPES);
  const [search, setSearch]             = useState('');
  const [loading, setLoading]           = useState(true);
  const [modal, setModal]               = useState<ModalState>({ open: false, mode: 'create', mission: null });
  const [form, setForm]                 = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving]             = useState(false);
  const [saveError, setSaveError]       = useState('');
  const [togglingId, setTogglingId]     = useState<string | null>(null);
  const [resettingId, setResettingId]   = useState<string | null>(null);
  const [deletingId, setDeletingId]     = useState<string | null>(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadErr, setUploadErr]       = useState('');
  const imgInputRef = useRef<HTMLInputElement>(null);
  const [resetMsg, setResetMsg]         = useState<{ id: string; msg: string } | null>(null);

  const reload = () => Promise.all([
    listAdminMissions().then(setMissions),
    listAdminCampaigns().then(setCampaigns),
    listMissionActionTypes().then((types) => {
      if (types.length > 0) setActionTypes(types);
    }).catch(() => {}),
  ]).finally(() => setLoading(false));

  useEffect(() => { reload(); }, []);

  const filtered = missions.filter((m) =>
    m.title.toLowerCase().includes(search.toLowerCase()) ||
    m.action_type.toLowerCase().includes(search.toLowerCase()) ||
    m.period_type.toLowerCase().includes(search.toLowerCase())
  );

  // ── Modal helpers ─────────────────────────────────────────────────────
  const openCreate = () => {
    setForm(EMPTY_FORM);
    setSaveError(''); setUploadErr('');
    setModal({ open: true, mode: 'create', mission: null });
  };

  const openEdit = (m: AdminMission) => {
    setForm({
      title:          m.title,
      description:    m.description ?? '',
      type:           m.period_type,
      action_type:    m.action_type,
      action_count:   m.action_count,
      reward_type:    m.reward_type,
      reward_amount:  m.reward_amount,
      is_repeatable:  m.is_repeatable,
      campaign_id:    m.campaign_id ?? '',
      reset_strategy: m.reset_strategy ?? 'campaign',
      valid_from:     m.valid_from  ? m.valid_from.slice(0, 16)  : '',
      valid_until:    m.valid_until ? m.valid_until.slice(0, 16) : '',
      image_url:      m.image_url ?? '',
      conditions:     m.conditions.map((c) => ({
        action_type: c.action_type, action_count: c.action_count, sort_order: c.sort_order,
      })),
    });
    setSaveError(''); setUploadErr('');
    setModal({ open: true, mode: 'edit', mission: m });
  };

  const handleMissionImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setUploadingImg(true); setUploadErr('');
    try {
      const path = `missions/${Date.now()}-${file.name.replace(/\s+/g, '_')}`;
      const url = await uploadMediaFile('missions', path, file);
      setForm((f) => ({ ...f, image_url: url }));
    } catch (err: unknown) { setUploadErr((err as { message?: string })?.message ?? 'Upload failed'); }
    finally { setUploadingImg(false); e.target.value = ''; }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError('');
    try {
      const isComposite = form.type === 'campaign_repeatable';
      const params: MissionUpsertParams = {
        title:          form.title,
        description:    form.description     || undefined,
        type:           form.type,
        action_type:    isComposite ? 'scan_qr' : form.action_type, // sentinel for composite
        action_count:   isComposite ? 1        : form.action_count,
        reward_type:    form.reward_type,
        reward_amount:  form.reward_amount,
        is_repeatable:  form.is_repeatable,
        campaign_id:    form.campaign_id     || undefined,
        reset_strategy: form.is_repeatable ? (form.reset_strategy || 'campaign') : undefined,
        valid_from:     form.valid_from      || undefined,
        valid_until:    form.valid_until     || undefined,
        image_url:      form.image_url       || undefined,
        conditions:     isComposite ? form.conditions : [],
      };

      if (modal.mode === 'create') {
        await createAdminMission(params);
      } else if (modal.mission) {
        await updateAdminMission(modal.mission.id, params);
      }
      setModal({ open: false, mode: 'create', mission: null });
      setLoading(true);
      reload();
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (m: AdminMission) => {
    setTogglingId(m.id);
    try {
      await toggleAdminMission(m.id, !m.is_active);
      setMissions((prev) => prev.map((x) => x.id === m.id ? { ...x, is_active: !m.is_active } : x));
    } finally { setTogglingId(null); }
  };

  const handleReset = async (m: AdminMission) => {
    setResettingId(m.id);
    try {
      const count = await resetAdminMissionProgress(m.id);
      setResetMsg({ id: m.id, msg: `Reset ${count} progress rows` });
      setTimeout(() => setResetMsg(null), 3000);
    } catch (err: unknown) {
      setResetMsg({ id: m.id, msg: err instanceof Error ? err.message : 'Reset failed' });
      setTimeout(() => setResetMsg(null), 3000);
    } finally { setResettingId(null); }
  };

  const handleDelete = async (m: AdminMission) => {
    if (!confirm(`Delete mission "${m.title}"?\n\nThis will permanently remove all user progress for this mission (same effect as Reset All Progress) and cannot be undone.`)) return;
    setDeletingId(m.id);
    try {
      await deleteAdminMission(m.id);
      setMissions((prev) => prev.filter((x) => x.id !== m.id));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Delete failed');
    } finally { setDeletingId(null); }
  };

  // ── Condition builder helpers ─────────────────────────────────────────
  const addCondition = () =>
    setForm((f) => ({
      ...f,
      conditions: [...f.conditions, { action_type: actionTypes[0]?.slug ?? 'scan_qr', action_count: 1, sort_order: f.conditions.length }],
    }));

  const removeCondition = (idx: number) =>
    setForm((f) => ({ ...f, conditions: f.conditions.filter((_, i) => i !== idx) }));

  const updateCondition = (idx: number, key: 'action_type' | 'action_count', val: string | number) =>
    setForm((f) => ({
      ...f,
      conditions: f.conditions.map((c, i) => i === idx ? { ...c, [key]: val } : c),
    }));

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const isComposite = form.type === 'campaign_repeatable';

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">
          {/* Header */}
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-gray-900 text-3xl font-bold">Mission Management</h1>
              <p className="text-gray-600 mt-2">Create, edit, and manage reward missions</p>
            </div>
            <button
              onClick={openCreate}
              className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold shadow-lg"
            >
              <Plus className="w-5 h-5" /> New Mission
            </button>
          </div>

          {/* Search */}
          <div className="relative mb-6 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search missions…"
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
            />
          </div>

          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-gray-400">
              {missions.length === 0
                ? <><Target className="w-12 h-12 mx-auto mb-3 opacity-30" /><p>No missions yet.</p></>
                : 'No missions match your search.'}
            </div>
          ) : (
            <div className="rounded-3xl bg-white border border-gray-200 shadow-sm overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="text-left px-6 py-4 text-gray-600 font-semibold">Mission</th>
                    <th className="text-left px-6 py-4 text-gray-600 font-semibold">Type</th>
                    <th className="text-left px-6 py-4 text-gray-600 font-semibold">Conditions</th>
                    <th className="text-left px-6 py-4 text-gray-600 font-semibold">Reward</th>
                    <th className="text-left px-6 py-4 text-gray-600 font-semibold">Status</th>
                    <th className="text-right px-6 py-4 text-gray-600 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((m) => (
                    <tr key={m.id} className="border-b border-gray-50 hover:bg-gray-50/50">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-gray-900">{m.title}</span>
                          {m.is_repeatable && <RefreshCw className="w-3.5 h-3.5 text-[#8215E8]" aria-label="Repeatable" />}
                        </div>
                        {m.description && <div className="text-gray-400 text-xs mt-0.5 truncate max-w-[220px]">{m.description}</div>}
                        {resetMsg?.id === m.id && (
                          <div className="text-xs mt-1 text-green-600 font-semibold">{resetMsg.msg}</div>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border capitalize ${periodBadge(m.period_type)}`}>
                          {m.period_type.replace('_', '-')}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        {m.conditions.length > 0 ? (
                          <div className="space-y-0.5">
                            {m.conditions.map((c, i) => (
                              <div key={i} className="text-xs text-gray-600">
                                <span className="font-mono text-gray-400">{c.action_type}</span>
                                <span className="text-gray-900 font-semibold ml-1">×{c.action_count}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-xs text-gray-600">
                            <span className="font-mono text-gray-400">{m.action_type}</span>
                            <span className="text-gray-900 font-semibold ml-1">×{m.action_count}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-bold" style={{ color: rewardColor(m.reward_type) }}>
                          {m.reward_amount} {m.reward_type}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${m.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                          {m.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button onClick={() => openEdit(m)} className="p-2 rounded-xl hover:bg-gray-100 text-gray-500 hover:text-gray-900" title="Edit">
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleToggle(m)}
                            disabled={togglingId === m.id}
                            className={`p-2 rounded-xl transition-colors ${m.is_active ? 'hover:bg-red-50 text-gray-400 hover:text-red-600' : 'hover:bg-green-50 text-gray-400 hover:text-green-600'}`}
                            title={m.is_active ? 'Deactivate' : 'Activate'}
                          >
                            {togglingId === m.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Power className="w-4 h-4" />}
                          </button>
                          <button
                            onClick={() => handleReset(m)}
                            disabled={resettingId === m.id}
                            className="p-2 rounded-xl hover:bg-orange-50 text-gray-400 hover:text-orange-600 transition-colors"
                            title="Reset all user progress"
                          >
                            {resettingId === m.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                          </button>
                          <button
                            onClick={() => handleDelete(m)}
                            disabled={deletingId === m.id}
                            className="p-2 rounded-xl hover:bg-red-50 text-gray-400 hover:text-red-600 hover:border-red-200 transition-colors"
                            title="Delete mission (wipes all user progress)"
                          >
                            {deletingId === m.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ── Modal ─────────────────────────────────────────────────────────── */}
      {modal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-100 sticky top-0 bg-white z-10 rounded-t-3xl">
              <h2 className="text-gray-900 font-bold text-xl">
                {modal.mode === 'create' ? 'New Mission' : 'Edit Mission'}
              </h2>
              <button onClick={() => setModal({ ...modal, open: false })} className="p-2 rounded-xl hover:bg-gray-100">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-5">
              <input ref={imgInputRef} type="file" accept="image/*" className="hidden" onChange={handleMissionImageUpload} />

              {/* Title */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Title *</label>
                <input
                  value={form.title}
                  onChange={(e) => setField('title', e.target.value)}
                  placeholder="e.g. Merdeka Campaign Mission"
                  required
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Description</label>
                <input
                  value={form.description ?? ''}
                  onChange={(e) => setField('description', e.target.value)}
                  placeholder="Shown to users"
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                />
              </div>

              {/* Mission Type */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Mission Type *</label>
                <select
                  value={form.type}
                  onChange={(e) => {
                    const t = e.target.value;
                    setForm((f) => ({
                      ...f,
                      type:         t,
                      is_repeatable: t === 'campaign_repeatable' ? true : f.is_repeatable,
                    }));
                  }}
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white"
                >
                  {PERIOD_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>

              {/* Repeatable toggle + reset strategy */}
              <div className="rounded-2xl border border-gray-200 p-4 space-y-4 bg-gray-50">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-gray-900">Repeatable</p>
                    <p className="text-xs text-gray-500 mt-0.5">Mission resets after each completion</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setField('is_repeatable', !form.is_repeatable)}
                    className={`relative w-12 h-6 rounded-full transition-colors ${form.is_repeatable ? 'bg-[#8215E8]' : 'bg-gray-200'}`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${form.is_repeatable ? 'translate-x-6' : 'translate-x-0'}`} />
                  </button>
                </div>

                {form.is_repeatable && (
                  <>
                    <div>
                      <label className="block text-sm font-semibold text-gray-700 mb-1">Reset Strategy</label>
                      <select
                        value={form.reset_strategy ?? 'campaign'}
                        onChange={(e) => setField('reset_strategy', e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white"
                      >
                        {RESET_STRATEGIES.map((s) => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-gray-700 mb-1">Linked Campaign</label>
                      <select
                        value={form.campaign_id ?? ''}
                        onChange={(e) => setField('campaign_id', e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white"
                      >
                        <option value="">— None —</option>
                        {campaigns.filter((c) => c.status === 'active').map((c) => (
                          <option key={c.id} value={c.id}>{c.title}</option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>

              {/* Single-condition fields (hidden for composite) */}
              {!isComposite && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">Action *</label>
                    <select
                      value={form.action_type}
                      onChange={(e) => setField('action_type', e.target.value)}
                      className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white"
                    >
                      {actionTypes.map((t) => (
                        <option key={t.slug} value={t.slug}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">Count *</label>
                    <input
                      type="number"
                      min={1}
                      value={form.action_count}
                      onChange={(e) => setField('action_count', Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                    />
                  </div>
                </div>
              )}

              {/* Composite conditions builder */}
              {isComposite && (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <label className="text-sm font-semibold text-gray-700">AND Conditions *</label>
                    <button
                      type="button"
                      onClick={addCondition}
                      className="flex items-center gap-1 text-[#8215E8] text-sm font-semibold hover:underline"
                    >
                      <Plus className="w-4 h-4" /> Add
                    </button>
                  </div>
                  {form.conditions.length === 0 && (
                    <p className="text-gray-400 text-sm text-center py-3 border border-dashed border-gray-200 rounded-2xl">
                      Add at least one condition
                    </p>
                  )}
                  <div className="space-y-3">
                    {form.conditions.map((cond, idx) => (
                      <div key={idx} className="flex items-center gap-3 p-3 bg-gray-50 rounded-2xl border border-gray-200">
                        <div className="flex-shrink-0 w-6 h-6 bg-[#8215E8]/10 rounded-full flex items-center justify-center">
                          <span className="text-[#8215E8] text-xs font-bold">{idx + 1}</span>
                        </div>
                        <select
                          value={cond.action_type}
                          onChange={(e) => updateCondition(idx, 'action_type', e.target.value)}
                          className="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-gray-900 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
                        >
                          {actionTypes.map((t) => (
                            <option key={t.slug} value={t.slug}>{t.label}</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          value={cond.action_count}
                          onChange={(e) => updateCondition(idx, 'action_count', Math.max(1, parseInt(e.target.value) || 1))}
                          className="w-20 px-3 py-2 rounded-xl border border-gray-200 text-gray-900 text-sm text-center focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
                          title="Required count"
                        />
                        <span className="text-gray-400 text-xs">times</span>
                        <button
                          type="button"
                          onClick={() => removeCondition(idx)}
                          className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                  {form.conditions.length > 1 && (
                    <p className="text-xs text-gray-500 mt-2 text-center">All conditions must be met (AND logic)</p>
                  )}
                </div>
              )}

              {/* Reward */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Reward Type *</label>
                  <select
                    value={form.reward_type}
                    onChange={(e) => setField('reward_type', e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white"
                  >
                    {REWARD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Reward Amount *</label>
                  <input
                    type="number"
                    min={1}
                    value={form.reward_amount}
                    onChange={(e) => setField('reward_amount', Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                  />
                </div>
              </div>

              {/* Valid window */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Valid From</label>
                  <input
                    type="datetime-local"
                    value={form.valid_from ?? ''}
                    onChange={(e) => setField('valid_from', e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Valid Until</label>
                  <input
                    type="datetime-local"
                    value={form.valid_until ?? ''}
                    onChange={(e) => setField('valid_until', e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                  />
                </div>
              </div>

              {/* Mission Image */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Mission Image</label>
                <div className="flex gap-2">
                  <input
                    value={form.image_url ?? ''}
                    onChange={(e) => setField('image_url', e.target.value)}
                    placeholder="https://… or upload"
                    className="flex-1 px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    disabled={uploadingImg}
                    className="px-4 py-3 rounded-2xl bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors flex items-center gap-1.5 text-sm font-semibold"
                  >
                    {uploadingImg ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Upload
                  </button>
                </div>
                {uploadErr && <p className="text-red-500 text-xs mt-1">{uploadErr}</p>}
                {form.image_url && <img src={form.image_url} alt="" className="mt-2 h-16 w-16 rounded-xl object-cover" />}
              </div>

              {saveError && <p className="text-red-600 text-sm font-semibold">{saveError}</p>}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModal({ ...modal, open: false })}
                  className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || (isComposite && form.conditions.length === 0)}
                  className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {modal.mode === 'create' ? 'Create Mission' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
