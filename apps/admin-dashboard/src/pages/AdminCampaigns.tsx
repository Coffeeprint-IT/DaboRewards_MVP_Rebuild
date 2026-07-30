import { AdminSidebar } from '../components/AdminSidebar';
import { CampaignCard } from '@dabo/ui';
import { Trophy, Search, Calendar, Loader2, Star, Plus, X, Check, Trash2, Archive, Upload, Gift, ArrowUp, ArrowDown, Store } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import {
  listAdminCampaigns, listCampaignTypes, drawCampaignWinner,
  createAdminCampaign, updateAdminCampaign,
  deleteAdminCampaign, archiveAdminCampaign,
  listAllAdminMerchants, listPrizes, uploadMediaFile,
  listCampaignPrizes, upsertCampaignPrize, deleteCampaignPrize,
} from '@dabo/services';
import type { AdminCampaign, AdminCampaignUpsertParams, AdminPrize, CampaignPrize, CampaignType } from '@dabo/services';

type Merchant = { id: string; name: string };
type FilterTab = 'all' | 'active' | 'expired' | 'draft';

function statusBadge(status: string) {
  switch (status) {
    case 'active':    return 'bg-green-50 text-green-700';
    case 'completed': return 'bg-gray-100 text-gray-600';
    case 'scheduled': return 'bg-blue-50 text-blue-700';
    case 'draft':     return 'bg-yellow-50 text-yellow-700';
    case 'cancelled': return 'bg-red-50 text-red-600';
    default:          return 'bg-gray-100 text-gray-500';
  }
}

function fmtDate(s: string | null) {
  return s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
}

function localToISO(local: string): string {
  if (!local) return '';
  return new Date(local).toISOString();
}

function isoToLocal(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const EMPTY_FORM: AdminCampaignUpsertParams = {
  title: '',
  description: '',
  merchant_id: '',
  prize_id: '',
  banner_url: '',
  campaign_type: 'raffle',
  start_date: isoToLocal(new Date().toISOString()),
  end_date: isoToLocal(new Date(Date.now() + 90 * 86400000).toISOString()),
  draw_date: '',
  status: 'active',
  max_tickets_per_user: 5,
};

interface ModalState { open: boolean; mode: 'create' | 'edit'; campaign: AdminCampaign | null; }

const RANK_LABELS: CampaignPrize['rank_label'][] = [
  'Grand Prize', '1st Prize', '2nd Prize', '3rd Prize', 'Consolation Prize', 'Special Prize',
];

export function AdminCampaigns() {
  const [campaigns, setCampaigns]     = useState<AdminCampaign[]>([]);
  const [campaignTypes, setCampaignTypes] = useState<CampaignType[]>([]);
  const [search, setSearch]           = useState('');
  const [filter, setFilter]           = useState<FilterTab>('all');
  const [providerFilter, setProviderFilter] = useState<string>('all'); // 'all' | 'dabo' | merchant_id
  const [loading, setLoading]         = useState(true);
  const [drawingId, setDrawingId]     = useState<string | null>(null);
  const [drawResult, setDrawResult]   = useState<Record<string, string>>({});
  const [merchants, setMerchants]     = useState<Merchant[]>([]);
  const [prizes, setPrizes]           = useState<AdminPrize[]>([]);
  const [deletingId, setDeletingId]   = useState<string | null>(null);

  const [modal, setModal]             = useState<ModalState>({ open: false, mode: 'create', campaign: null });
  const [form, setForm]               = useState<AdminCampaignUpsertParams>(EMPTY_FORM);
  const [saving, setSaving]           = useState(false);
  const [saveError, setSaveError]     = useState('');
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [bannerUploadErr, setBannerUploadErr] = useState('');
  const bannerInputRef = useRef<HTMLInputElement>(null);

  // ── Campaign prizes state ────────────────────────────────────────────────────
  const [campaignPrizes, setCampaignPrizes]       = useState<CampaignPrize[]>([]);
  const [loadingPrizes, setLoadingPrizes]         = useState(false);
  const [addPrizeMode, setAddPrizeMode]           = useState(false);
  const [editingPrize, setEditingPrize]           = useState<CampaignPrize | null>(null);
  const [prizeForm, setPrizeForm]                 = useState({ prize_id: '', rank_label: 'Grand Prize' as CampaignPrize['rank_label'], quantity: 1 });
  const [savingPrize, setSavingPrize]             = useState(false);
  const [prizeError, setPrizeError]               = useState('');

  useEffect(() => {
    listAdminCampaigns().then(setCampaigns).finally(() => setLoading(false));
    listAllAdminMerchants().then(setMerchants).catch(() => {});
    listPrizes().then(setPrizes).catch(() => {});
    listCampaignTypes().then(setCampaignTypes).catch(() => {});
  }, []);

  const reload = () => listAdminCampaigns().then(setCampaigns);

  // Count summaries
  const now = new Date();
  const counts = {
    all:     campaigns.length,
    active:  campaigns.filter((c) => c.status === 'active' && (!c.end_date || new Date(c.end_date) > now)).length,
    expired: campaigns.filter((c) => c.end_date && new Date(c.end_date) <= now && c.status !== 'cancelled').length,
    draft:   campaigns.filter((c) => c.status === 'draft').length,
  };

  const filtered = campaigns.filter((c) => {
    const matchesSearch = c.title.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch) return false;
    if (providerFilter !== 'all') {
      if (providerFilter === 'dabo' ? !!c.merchant_id : c.merchant_id !== providerFilter) return false;
    }
    if (filter === 'active')  return c.status === 'active' && (!c.end_date || new Date(c.end_date) > now);
    if (filter === 'expired') return !!c.end_date && new Date(c.end_date) <= now && c.status !== 'cancelled';
    if (filter === 'draft')   return c.status === 'draft';
    return true;
  });

  const handleDraw = async (campaignId: string) => {
    setDrawingId(campaignId);
    try {
      const result = await drawCampaignWinner(campaignId);
      setDrawResult((prev) => ({ ...prev, [campaignId]: result?.winner_user_id ?? 'No eligible entries' }));
      setCampaigns((prev) => prev.map((c) => c.id === campaignId ? { ...c, winner_user_id: result?.winner_user_id ?? null, status: 'completed' } : c));
    } catch (e: unknown) {
      setDrawResult((prev) => ({ ...prev, [campaignId]: (e as { message?: string })?.message ?? 'Failed' }));
    } finally {
      setDrawingId(null);
    }
  };

  const handleDelete = async (c: AdminCampaign) => {
    if (!confirm(`Delete campaign "${c.title}"? This cannot be undone.`)) return;
    setDeletingId(c.id);
    try {
      await deleteAdminCampaign(c.id);
      setCampaigns((prev) => prev.filter((x) => x.id !== c.id));
    } catch (e: unknown) {
      alert((e as { message?: string })?.message ?? 'Delete failed');
    } finally {
      setDeletingId(null);
    }
  };

  const handleArchive = async (c: AdminCampaign) => {
    if (!confirm(`Archive (cancel) campaign "${c.title}"?`)) return;
    try {
      await archiveAdminCampaign(c.id);
      setCampaigns((prev) => prev.map((x) => x.id === c.id ? { ...x, status: 'cancelled' } : x));
    } catch (e: unknown) {
      alert((e as { message?: string })?.message ?? 'Archive failed');
    }
  };

  const openCreate = () => {
    setForm({ ...EMPTY_FORM });
    setCampaignPrizes([]);
    setAddPrizeMode(false);
    setEditingPrize(null);
    setSaveError(''); setBannerUploadErr('');
    setModal({ open: true, mode: 'create', campaign: null });
  };

  const openEdit = (c: AdminCampaign) => {
    setForm({
      title:                c.title,
      description:          c.description ?? '',
      merchant_id:          c.merchant_id  ?? '',
      prize_id:             c.prize_id     ?? '',
      banner_url:           c.banner_url   ?? '',
      campaign_type:        c.campaign_type ?? 'raffle',
      start_date:           isoToLocal(c.start_date),
      end_date:             isoToLocal(c.end_date),
      draw_date:            isoToLocal(c.draw_date),
      status:               c.status as AdminCampaignUpsertParams['status'],
      max_tickets_per_user: c.max_tickets_per_user ?? 5,
    });
    setSaveError(''); setBannerUploadErr('');
    setAddPrizeMode(false);
    setEditingPrize(null);
    setModal({ open: true, mode: 'edit', campaign: c });
    // Load this campaign's prizes
    setLoadingPrizes(true);
    listCampaignPrizes(c.id)
      .then(setCampaignPrizes)
      .catch(() => setCampaignPrizes([]))
      .finally(() => setLoadingPrizes(false));
  };

  // ── Prize CRUD handlers ────────────────────────────────────────────────────

  const startAddPrize = () => {
    setPrizeForm({ prize_id: prizes[0]?.id ?? '', rank_label: 'Grand Prize', quantity: 1 });
    setEditingPrize(null);
    setPrizeError('');
    setAddPrizeMode(true);
  };

  const startEditPrize = (cp: CampaignPrize) => {
    setPrizeForm({ prize_id: cp.prize_id, rank_label: cp.rank_label, quantity: cp.quantity });
    setEditingPrize(cp);
    setPrizeError('');
    setAddPrizeMode(true);
  };

  const handleSavePrize = async () => {
    if (!prizeForm.prize_id) { setPrizeError('Select a prize'); return; }
    const campaignId = modal.campaign?.id;
    if (!campaignId) { setPrizeError('Save the campaign first'); return; }
    setSavingPrize(true); setPrizeError('');
    try {
      const saved = await upsertCampaignPrize(
        campaignId,
        { prize_id: prizeForm.prize_id, rank_label: prizeForm.rank_label, sort_order: editingPrize?.sort_order ?? campaignPrizes.length + 1, quantity: prizeForm.quantity },
        editingPrize?.id,
      );
      if (editingPrize) {
        setCampaignPrizes((prev) => prev.map((p) => p.id === saved.id ? saved : p));
      } else {
        setCampaignPrizes((prev) => [...prev, saved]);
      }
      setAddPrizeMode(false);
      setEditingPrize(null);
    } catch (e: unknown) {
      setPrizeError((e as { message?: string })?.message ?? 'Save failed');
    } finally {
      setSavingPrize(false);
    }
  };

  const handleDeletePrize = async (cp: CampaignPrize) => {
    if (!confirm(`Remove "${cp.prize?.name ?? cp.prize_id}" from this campaign?`)) return;
    try {
      await deleteCampaignPrize(cp.id);
      setCampaignPrizes((prev) => prev.filter((p) => p.id !== cp.id));
    } catch (e: unknown) {
      alert((e as { message?: string })?.message ?? 'Delete failed');
    }
  };

  const handleMovePrize = async (cp: CampaignPrize, direction: 'up' | 'down') => {
    const sorted = [...campaignPrizes].sort((a, b) => a.sort_order - b.sort_order);
    const idx = sorted.findIndex((p) => p.id === cp.id);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    const swap = sorted[swapIdx];
    const campaignId = modal.campaign?.id;
    if (!campaignId) return;
    try {
      await Promise.all([
        upsertCampaignPrize(campaignId, { prize_id: cp.prize_id, rank_label: cp.rank_label, sort_order: swap.sort_order, quantity: cp.quantity }, cp.id),
        upsertCampaignPrize(campaignId, { prize_id: swap.prize_id, rank_label: swap.rank_label, sort_order: cp.sort_order, quantity: swap.quantity }, swap.id),
      ]);
      setCampaignPrizes((prev) => prev.map((p) => {
        if (p.id === cp.id)   return { ...p, sort_order: swap.sort_order };
        if (p.id === swap.id) return { ...p, sort_order: cp.sort_order };
        return p;
      }));
    } catch (e: unknown) {
      alert((e as { message?: string })?.message ?? 'Reorder failed');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError('');
    try {
      const params: AdminCampaignUpsertParams = {
        ...form,
        campaign_type: form.campaign_type || 'raffle',
        start_date:  localToISO(form.start_date),
        end_date:    localToISO(form.end_date),
        draw_date:   form.draw_date ? localToISO(form.draw_date) : undefined,
        merchant_id: form.merchant_id || undefined,
        prize_id:    form.prize_id    || undefined,
        banner_url:  form.banner_url  || undefined,
        description: form.description || undefined,
      };

      if (modal.mode === 'create') {
        await createAdminCampaign(params);
      } else if (modal.campaign) {
        await updateAdminCampaign(modal.campaign.id, params);
      }

      setModal({ open: false, mode: 'create', campaign: null });
      reload();
    } catch (err: unknown) {
      setSaveError((err as { message?: string })?.message ?? 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true); setBannerUploadErr('');
    try {
      const path = `banners/${Date.now()}-${file.name.replace(/\s+/g, '_')}`;
      const url = await uploadMediaFile('campaigns', path, file);
      setForm((f) => ({ ...f, banner_url: url }));
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message ?? 'Upload failed';
      setBannerUploadErr(msg);
      console.error('Banner upload failed:', err);
    }
    finally { setUploadingBanner(false); e.target.value = ''; }
  };

  const field = <K extends keyof AdminCampaignUpsertParams>(key: K, value: AdminCampaignUpsertParams[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const TABS: { key: FilterTab; label: string }[] = [
    { key: 'all',     label: 'All' },
    { key: 'active',  label: 'Active' },
    { key: 'expired', label: 'Expired' },
    { key: 'draft',   label: 'Draft' },
  ];

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">

          {/* ── FROZEN HEADER (CAM-1): title + Create + filter tabs + search stay visible while list scrolls ── */}
          <div className="sticky top-0 z-20 bg-[#F8F9FA] -mx-8 px-8 pt-1 pb-3 mb-4 border-b border-gray-100">
            {/* Header */}
            <div className="flex items-center justify-between mb-3">
              <div>
                <h1 className="text-gray-900 text-2xl font-bold leading-tight">Campaign Management</h1>
                <p className="text-gray-500 text-xs">Manage reward campaigns and draw winners</p>
              </div>
              <button
                onClick={openCreate}
                className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold text-sm shadow-lg hover:opacity-90 transition-opacity"
              >
                <Plus className="w-5 h-5" /> Create Campaign
              </button>
            </div>

            {/* Filter tabs + Search */}
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex gap-1 bg-gray-100 rounded-xl p-1">
                {TABS.map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setFilter(t.key)}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${filter === t.key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                  >
                    {t.label}
                    <span className="ml-1.5 text-xs opacity-60">({counts[t.key]})</span>
                  </button>
                ))}
              </div>
              <select
                value={providerFilter}
                onChange={(e) => setProviderFilter(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 max-w-[180px]"
              >
                <option value="all">All Providers</option>
                <option value="dabo">DaboRewards</option>
                {merchants.filter((m) => m.is_active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <div className="relative flex-1 max-w-xs">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search campaigns…"
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-sm"
                />
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-gray-400 mb-4">No campaigns found.</p>
              <button onClick={openCreate} className="px-6 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold text-sm">
                Create your first campaign
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map((c) => {
                const isExpired = !!c.end_date && new Date(c.end_date) <= now;
                return (
                  <div key={c.id} className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        {/* Provider — own line above the title for quick scanning */}
                        <div className="inline-flex items-center gap-1.5 pr-2.5 pl-1 py-0.5 rounded-full bg-[#8215E8]/8 text-xs font-bold text-[#8215E8] mb-2">
                          <span className="w-5 h-5 rounded-full overflow-hidden bg-white ring-1 ring-gray-200 flex items-center justify-center flex-shrink-0">
                            {c.merchant?.logo_url ? <img src={c.merchant.logo_url} alt="" className="w-full h-full object-contain" /> : <Store className="w-3 h-3 text-[#8215E8]" />}
                          </span>
                          {c.merchant?.name ?? 'DaboRewards'}
                        </div>
                        <div className="flex items-center gap-3 mb-2 flex-wrap">
                          <h3 className="text-gray-900 font-bold text-lg">{c.title}</h3>
                          <span className={`px-3 py-0.5 rounded-full text-xs font-semibold capitalize ${statusBadge(c.status)}`}>{c.status}</span>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200 capitalize">
                            {(campaignTypes.find((t) => t.slug === c.campaign_type)?.label) ?? c.campaign_type}
                          </span>
                          {isExpired && c.status !== 'completed' && c.status !== 'cancelled' && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-50 text-orange-600">Past End Date</span>
                          )}
                        </div>
                        {c.description && <p className="text-gray-600 text-sm mb-3">{c.description}</p>}
                        <div className="flex items-center gap-6 text-sm text-gray-500 flex-wrap">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-4 h-4" />
                            {fmtDate(c.start_date)} – {fmtDate(c.end_date)}
                          </div>
                          {c.max_tickets_per_user && (
                            <span>Max {c.max_tickets_per_user} tickets/user</span>
                          )}
                        </div>
                        {c.winner_user_id && (
                          <div className="mt-3 flex items-center gap-2 text-[#FEBF46]">
                            <Star className="w-4 h-4" />
                            <span className="text-sm font-semibold">Winner: {c.winner_user_id}</span>
                          </div>
                        )}
                        {drawResult[c.id] && !c.winner_user_id && (
                          <div className="mt-2 text-sm text-green-600 font-semibold">Draw result: {drawResult[c.id]}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <button
                          onClick={() => openEdit(c)}
                          className="px-3 py-2 rounded-xl border border-gray-200 text-gray-600 text-sm font-semibold hover:bg-gray-50 transition-colors"
                        >
                          Edit
                        </button>
                        {c.status !== 'cancelled' && c.status !== 'completed' && (
                          <button
                            onClick={() => handleArchive(c)}
                            title="Archive (cancel)"
                            className="p-2 rounded-xl border border-gray-200 text-gray-500 hover:bg-orange-50 hover:text-orange-600 hover:border-orange-200 transition-colors"
                          >
                            <Archive className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(c)}
                          disabled={deletingId === c.id}
                          title="Delete"
                          className="p-2 rounded-xl border border-gray-200 text-gray-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors disabled:opacity-40"
                        >
                          {deletingId === c.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                        </button>
                        {c.status === 'active' && !c.winner_user_id && c.campaign_type === 'raffle' && (
                          <button
                            onClick={() => handleDraw(c.id)}
                            disabled={drawingId === c.id}
                            className="flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white font-semibold text-sm hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
                          >
                            {drawingId === c.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trophy className="w-4 h-4" />}
                            Draw Winner
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h2 className="text-gray-900 font-bold text-xl">
                {modal.mode === 'create' ? 'Create Campaign' : 'Edit Campaign'}
              </h2>
              <button onClick={() => setModal({ ...modal, open: false })} className="p-2 rounded-xl hover:bg-gray-100">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Title *</label>
                <input
                  value={form.title}
                  onChange={(e) => field('title', e.target.value)}
                  placeholder="e.g. Mega Lucky Draw Q2 2026"
                  required
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                />
              </div>
              {/* Campaign Type */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Campaign Type *</label>
                <select
                  value={form.campaign_type ?? 'raffle'}
                  onChange={(e) => field('campaign_type', e.target.value)}
                  disabled={modal.mode === 'edit'}
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white disabled:opacity-60"
                >
                  {campaignTypes.length > 0
                    ? campaignTypes.map((t) => (
                        <option key={t.slug} value={t.slug}>{t.label}</option>
                      ))
                    : <option value="raffle">Ticket Raffle</option>
                  }
                </select>
                {modal.mode === 'edit' && (
                  <p className="text-xs text-gray-400 mt-1">Campaign type cannot be changed after creation.</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Description</label>
                <textarea
                  value={form.description ?? ''}
                  onChange={(e) => field('description', e.target.value)}
                  placeholder="Describe the campaign…"
                  rows={2}
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 resize-none"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Merchant (optional)</label>
                <select
                  value={form.merchant_id ?? ''}
                  onChange={(e) => field('merchant_id', e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white"
                >
                  <option value="">— All partners —</option>
                  {merchants.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Prize (optional)</label>
                <select
                  value={form.prize_id ?? ''}
                  onChange={(e) => field('prize_id', e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white"
                >
                  <option value="">— No specific prize —</option>
                  {prizes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Start Date *</label>
                  <input type="datetime-local" value={form.start_date} onChange={(e) => field('start_date', e.target.value)} required className="w-full px-3 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">End Date *</label>
                  <input type="datetime-local" value={form.end_date} onChange={(e) => field('end_date', e.target.value)} required className="w-full px-3 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Status</label>
                  <select value={form.status} onChange={(e) => field('status', e.target.value as AdminCampaignUpsertParams['status'])} className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white">
                    <option value="draft">Draft</option>
                    <option value="active">Active</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Max Tickets / User</label>
                  <input type="number" min={1} max={100} value={form.max_tickets_per_user} onChange={(e) => field('max_tickets_per_user', Number(e.target.value))} className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                </div>
              </div>
              {/* ── Campaign Prizes (multi-prize) ── */}
              <div className="border-t border-gray-100 pt-4">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <p className="text-sm font-semibold text-gray-700">Campaign Prizes</p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {modal.mode === 'create'
                        ? 'Save the campaign first, then add prizes.'
                        : `${campaignPrizes.length} prize${campaignPrizes.length !== 1 ? 's' : ''} configured`}
                    </p>
                  </div>
                  {modal.mode === 'edit' && !addPrizeMode && (
                    <button
                      type="button"
                      onClick={startAddPrize}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#8215E8]/10 text-[#8215E8] text-xs font-semibold hover:bg-[#8215E8]/20 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Prize
                    </button>
                  )}
                </div>

                {loadingPrizes ? (
                  <div className="flex justify-center py-3"><Loader2 className="w-5 h-5 text-[#8215E8] animate-spin" /></div>
                ) : (
                  <>
                    {/* Existing prizes list */}
                    {campaignPrizes.length > 0 && (
                      <div className="space-y-2 mb-3">
                        {[...campaignPrizes].sort((a, b) => a.sort_order - b.sort_order).map((cp, idx, arr) => (
                          <div key={cp.id} className="flex items-center gap-2 p-3 rounded-xl bg-gray-50 border border-gray-200">
                            <div className="flex flex-col gap-0.5">
                              <button type="button" onClick={() => handleMovePrize(cp, 'up')} disabled={idx === 0} className="p-0.5 rounded hover:bg-gray-200 disabled:opacity-20"><ArrowUp className="w-3 h-3 text-gray-500" /></button>
                              <button type="button" onClick={() => handleMovePrize(cp, 'down')} disabled={idx === arr.length - 1} className="p-0.5 rounded hover:bg-gray-200 disabled:opacity-20"><ArrowDown className="w-3 h-3 text-gray-500" /></button>
                            </div>
                            <div className="w-7 h-7 rounded-lg bg-[#8215E8]/10 flex items-center justify-center flex-shrink-0">
                              <Gift className="w-3.5 h-3.5 text-[#8215E8]" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-gray-900 font-semibold text-xs truncate">{cp.prize?.name ?? prizes.find(p => p.id === cp.prize_id)?.name ?? '—'}</p>
                              <p className="text-gray-400 text-xs">{cp.rank_label} · qty {cp.quantity}</p>
                            </div>
                            <button type="button" onClick={() => startEditPrize(cp)} className="p-1 rounded-lg hover:bg-gray-200 text-gray-400 hover:text-[#8215E8]"><Check className="w-3.5 h-3.5" /></button>
                            <button type="button" onClick={() => handleDeletePrize(cp)} className="p-1 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Add / Edit prize inline form */}
                    {addPrizeMode && (
                      <div className="p-3 rounded-xl bg-[#8215E8]/5 border border-[#8215E8]/20 space-y-3">
                        <p className="text-xs font-semibold text-[#8215E8]">{editingPrize ? 'Edit Prize' : 'Add Prize'}</p>
                        <div>
                          <label className="block text-xs font-semibold text-gray-600 mb-1">Prize *</label>
                          <select
                            value={prizeForm.prize_id}
                            onChange={(e) => setPrizeForm((f) => ({ ...f, prize_id: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#8215E8]/40"
                          >
                            <option value="">— Select prize —</option>
                            {prizes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-xs font-semibold text-gray-600 mb-1">Rank</label>
                            <select
                              value={prizeForm.rank_label}
                              onChange={(e) => setPrizeForm((f) => ({ ...f, rank_label: e.target.value as CampaignPrize['rank_label'] }))}
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#8215E8]/40"
                            >
                              {RANK_LABELS.map((r) => <option key={r} value={r}>{r}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-gray-600 mb-1">Qty</label>
                            <input
                              type="number" min={1} max={1000}
                              value={prizeForm.quantity}
                              onChange={(e) => setPrizeForm((f) => ({ ...f, quantity: Number(e.target.value) }))}
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/40"
                            />
                          </div>
                        </div>
                        {prizeError && <p className="text-red-500 text-xs">{prizeError}</p>}
                        <div className="flex gap-2">
                          <button type="button" onClick={() => { setAddPrizeMode(false); setEditingPrize(null); }} className="flex-1 py-2 rounded-xl border border-gray-200 text-gray-600 text-xs font-semibold">Cancel</button>
                          <button type="button" onClick={handleSavePrize} disabled={savingPrize} className="flex-1 py-2 rounded-xl bg-[#8215E8] text-white text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-60">
                            {savingPrize ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            {editingPrize ? 'Save' : 'Add'}
                          </button>
                        </div>
                      </div>
                    )}

                    {modal.mode === 'edit' && campaignPrizes.length === 0 && !addPrizeMode && (
                      <p className="text-gray-400 text-xs text-center py-2">No prizes yet — click "Add Prize" to add one.</p>
                    )}
                  </>
                )}
              </div>

              {/* Banner image upload */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Banner Image (optional)</label>
                <input ref={bannerInputRef} type="file" accept="image/*" className="hidden" onChange={handleBannerUpload} />
                <div className="flex gap-2">
                  <input
                    value={form.banner_url ?? ''}
                    onChange={(e) => field('banner_url', e.target.value)}
                    placeholder="https://… or upload"
                    className="flex-1 px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 text-sm"
                  />
                  <button type="button" onClick={() => bannerInputRef.current?.click()} disabled={uploadingBanner}
                    className="px-4 py-3 rounded-2xl bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors flex items-center gap-1.5 text-sm font-semibold">
                    {uploadingBanner ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Upload
                  </button>
                </div>
                {bannerUploadErr && <p className="text-red-500 text-xs mt-1">{bannerUploadErr}</p>}
                {form.banner_url && (
                  <img src={form.banner_url} alt="" className="mt-2 h-20 w-full rounded-xl object-cover" />
                )}
              </div>

              {/* ── Consumer preview — same CampaignCard the app renders ── */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Consumer Preview</label>
                <div className="rounded-3xl bg-[#F8F9FA] border border-gray-200 p-4 flex justify-center">
                  <div className="w-[280px]">
                    {(() => {
                      const sorted = [...campaignPrizes].sort((a, b) => a.sort_order - b.sort_order);
                      const gp = sorted.find((cp) => cp.rank_label === 'Grand Prize') ?? sorted[0];
                      const prizeName = gp ? (prizes.find((p) => p.id === gp.prize_id)?.name ?? 'Prize') : 'Prize';
                      const daysLeft = form.end_date
                        ? Math.max(0, Math.ceil((new Date(localToISO(form.end_date)).getTime() - Date.now()) / 86400000))
                        : 0;
                      return (
                        <CampaignCard
                          title={form.title || 'Campaign title'}
                          banner={form.banner_url ?? ''}
                          prize={prizeName}
                          daysRemaining={daysLeft}
                          ticketsRequired={1}
                        />
                      );
                    })()}
                  </div>
                </div>
                <p className="text-gray-400 text-xs mt-1.5">This is how the campaign appears on the consumer Home & Campaigns pages.</p>
              </div>

              {saveError && <p className="text-red-600 text-sm font-semibold">{saveError}</p>}

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setModal({ ...modal, open: false })} className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-700 font-semibold">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {modal.mode === 'create' ? 'Create' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
