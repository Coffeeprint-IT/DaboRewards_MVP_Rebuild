import { AdminSidebar } from '../components/AdminSidebar';
import { Gift, ShoppingBag, Search, Loader2, Plus, X, Check, Pencil, Trash2, Upload, Archive, ArchiveRestore, Sparkles, Package } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import {
  listPrizes, createAdminPrize, updateAdminPrize, deleteAdminPrize,
  listAdminRewardCatalog, createAdminRewardCatalogItem, updateAdminRewardCatalogItem, deleteAdminRewardCatalogItem,
  uploadMediaFile, listAllAdminMerchants,
} from '@dabo/services';
import type { AdminPrize, PrizeUpsertParams, AdminRewardCatalogItem, RewardCatalogUpsertParams } from '@dabo/services';

// Convert a stored UTC ISO timestamp to the YYYY-MM-DDTHH:mm value a
// <input type="datetime-local"> expects (in the admin's local timezone), so
// editing round-trips correctly instead of drifting by the UTC offset.
function toLocalDatetimeValue(iso: string): string {
  const d = new Date(iso);
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  // include seconds (…THH:mm:ss) so a step="1" datetime-local round-trips exactly
  return local.toISOString().slice(0, 19);
}

// ─── Prize constants ──────────────────────────────────────────────────────────
const PRIZE_CATEGORIES = ['Electronics', 'Voucher', 'Cash', 'Travel', 'Lifestyle', 'Food & Beverage', 'Health & Beauty', 'Other'];

const EMPTY_PRIZE_FORM: PrizeUpsertParams = {
  name: '',
  description: '',
  category: 'Electronics',
  value: 0,
  stock_total: 1,
  stock_remaining: 1,
  is_active: true,
  image_url: '',
};

// ─── Catalog constants ────────────────────────────────────────────────────────
const CATALOG_CATEGORIES = ['Voucher', 'Gift Card', 'Food & Beverage', 'Health & Beauty', 'Lifestyle', 'Electronics', 'Other'];

const EMPTY_CATALOG_FORM: RewardCatalogUpsertParams = {
  name: '',
  description: '',
  category: 'Voucher',
  points_required: 500,
  stock_total: 100,
  stock_remaining: 100,
  is_active: true,
  image_url: '',
  expiry_type: 'days_after_redemption',
  expiry_days: 30,
  expiry_fixed_date: null,
  merchant_id: null,
  max_per_user: null,
  requires_partner_visit: false,
};

// ─── Types ────────────────────────────────────────────────────────────────────
type TabKey = 'prizes' | 'catalog';
interface PrizeModalState { open: boolean; mode: 'create' | 'edit'; prize: AdminPrize | null; }
interface CatalogModalState { open: boolean; mode: 'create' | 'edit'; item: AdminRewardCatalogItem | null; }

// ─── Component ────────────────────────────────────────────────────────────────
export function AdminPrizes() {
  const [tab, setTab] = useState<TabKey>('catalog');

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">
          {/* Header */}
          <div className="mb-6">
            <h1 className="text-gray-900 text-3xl font-bold">Reward Control</h1>
            <p className="text-gray-600 mt-2">Manage campaign prizes and the points redemption catalog</p>
          </div>

          {/* Tab switcher */}
          <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-8 max-w-xs">
            <button
              onClick={() => setTab('catalog')}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${tab === 'catalog' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            >
              <ShoppingBag className="w-4 h-4" /> Reward Catalog
            </button>
            <button
              onClick={() => setTab('prizes')}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${tab === 'prizes' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            >
              <Gift className="w-4 h-4" /> Campaign Prizes
            </button>
          </div>

          {tab === 'prizes' ? <PrizesPanel /> : <CatalogPanel />}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PRIZES PANEL — campaign draw prizes
// ══════════════════════════════════════════════════════════════════════════════
function PrizesPanel() {
  const [prizes, setPrizes]         = useState<AdminPrize[]>([]);
  const [search, setSearch]         = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [loading, setLoading]       = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);

  const [modal, setModal]           = useState<PrizeModalState>({ open: false, mode: 'create', prize: null });
  const [form, setForm]             = useState<PrizeUpsertParams>(EMPTY_PRIZE_FORM);
  const [saving, setSaving]         = useState(false);
  const [saveError, setSaveError]   = useState('');
  const [uploadErr, setUploadErr]   = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const imgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { listPrizes().then(setPrizes).finally(() => setLoading(false)); }, []);
  const reload = () => listPrizes().then(setPrizes);

  const categoryOptions = Array.from(
    new Set(prizes.map((p) => (p.category ?? '').trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  const filtered = prizes.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase()) &&
    (categoryFilter === 'all' || (p.category ?? '') === categoryFilter) &&
    (statusFilter === 'all' || (statusFilter === 'active' ? p.is_active : !p.is_active)),
  );

  const openCreate = () => { setForm({ ...EMPTY_PRIZE_FORM }); setSaveError(''); setUploadErr(''); setModal({ open: true, mode: 'create', prize: null }); };
  const openEdit = (p: AdminPrize) => {
    setForm({
      name:            p.name,
      description:     p.description ?? '',
      category:        p.category,
      value:           p.value,
      stock_total:     p.stock_total,
      stock_remaining: p.stock_remaining,
      is_active:       p.is_active,
      image_url:       p.image_url ?? '',
    });
    setSaveError(''); setUploadErr('');
    setModal({ open: true, mode: 'edit', prize: p });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setSaveError('');
    try {
      if (modal.mode === 'create') {
        await createAdminPrize({ ...form, description: form.description || undefined, image_url: form.image_url || undefined });
      } else if (modal.prize) {
        await updateAdminPrize(modal.prize.id, { ...form, description: form.description || undefined, image_url: form.image_url || undefined });
      }
      setModal({ open: false, mode: 'create', prize: null });
      reload();
    } catch (err: unknown) { setSaveError((err as { message?: string })?.message ?? 'Save failed'); }
    finally { setSaving(false); }
  };

  const handleArchiveToggle = async (p: AdminPrize) => {
    const archiving = p.is_active;
    setArchivingId(p.id);
    try {
      await updateAdminPrize(p.id, { is_active: !p.is_active });
      setPrizes((prev) => prev.map((x) => x.id === p.id ? { ...x, is_active: !p.is_active } : x));
    } catch (e: unknown) {
      alert((e as { message?: string })?.message ?? `${archiving ? 'Archive' : 'Unarchive'} failed`);
    } finally { setArchivingId(null); }
  };

  const handleDelete = async (p: AdminPrize) => {
    if (!confirm(`Permanently delete prize "${p.name}"? Only possible if it's not used by any campaign.`)) return;
    setDeletingId(p.id);
    try {
      await deleteAdminPrize(p.id);
      setPrizes((prev) => prev.filter((x) => x.id !== p.id));
    } catch (e: unknown) {
      const err = e as { code?: string; message?: string };
      const isFk = err?.code === '23503' || /foreign key|prize_id|still referenced/i.test(err?.message ?? '');
      if (isFk) {
        if (confirm(`"${p.name}" is used by one or more campaigns, so it can't be deleted (that would break those campaigns/draws). Archive it instead? Archiving hides it from new campaigns but keeps all history.`)) {
          await handleArchiveToggle({ ...p, is_active: true });
        }
      } else {
        alert(err?.message ?? 'Delete failed');
      }
    } finally { setDeletingId(null); }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setUploadingImg(true); setUploadErr('');
    try {
      const path = `prizes/${Date.now()}-${file.name.replace(/\s+/g, '_')}`;
      const url = await uploadMediaFile('prizes', path, file);
      setForm((f) => ({ ...f, image_url: url }));
    } catch (err: unknown) { setUploadErr((err as { message?: string })?.message ?? 'Upload failed'); }
    finally { setUploadingImg(false); e.target.value = ''; }
  };

  const field = <K extends keyof PrizeUpsertParams>(key: K, value: PrizeUpsertParams[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const activeCount = prizes.filter((p) => p.is_active).length;
  const totalStock  = prizes.reduce((s, p) => s + p.stock_remaining, 0);

  return (
    <>
      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
          <p className="text-gray-500 text-sm mb-1">Total Prizes</p>
          <p className="text-gray-900 text-3xl font-bold">{prizes.length}</p>
        </div>
        <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
          <p className="text-gray-500 text-sm mb-1">Active</p>
          <p className="text-[#4ADE80] text-3xl font-bold">{activeCount}</p>
        </div>
        <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
          <p className="text-gray-500 text-sm mb-1">Total Stock</p>
          <p className="text-[#8215E8] text-3xl font-bold">{totalStock.toLocaleString()}</p>
        </div>
      </div>

      {/* Search + Category + Status + Add */}
      <div className="flex items-center gap-4 mb-6 flex-wrap">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search prizes…"
            className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
        </div>
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-4 py-3 rounded-xl border border-gray-200 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50">
          <option value="all">All Categories</option>
          {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'archived')}
          className="px-4 py-3 rounded-xl border border-gray-200 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50">
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="archived">Archived</option>
        </select>
        <button onClick={openCreate}
          className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white font-semibold shadow-lg hover:opacity-90 transition-opacity">
          <Plus className="w-5 h-5" /> Add Prize
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-gray-400 mb-4">No prizes found.</p>
          <button onClick={openCreate} className="px-6 py-3 rounded-2xl bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white font-semibold text-sm">Add your first prize</button>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-4">
          {filtered.map((p) => (
            <div key={p.id} className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm relative group">
              <div className="absolute top-3 right-3 flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <button onClick={() => openEdit(p)} title="Edit" className="p-1.5 rounded-lg bg-gray-100 hover:bg-[#8215E8]/10 text-gray-500 hover:text-[#8215E8] transition-colors"><Pencil className="w-3.5 h-3.5" /></button>
                <button onClick={() => handleArchiveToggle(p)} disabled={archivingId === p.id} title={p.is_active ? 'Archive (hide from campaigns)' : 'Unarchive'} className="p-1.5 rounded-lg bg-gray-100 hover:bg-amber-50 text-gray-500 hover:text-amber-600 transition-colors">
                  {archivingId === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : p.is_active ? <Archive className="w-3.5 h-3.5" /> : <ArchiveRestore className="w-3.5 h-3.5" />}
                </button>
                <button onClick={() => handleDelete(p)} disabled={deletingId === p.id} title="Delete (only if unused)" className="p-1.5 rounded-lg bg-gray-100 hover:bg-red-50 text-gray-500 hover:text-red-600 transition-colors">
                  {deletingId === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#FEBF46] to-[#F59E0B] flex items-center justify-center mb-3 overflow-hidden">
                {p.image_url ? <img src={p.image_url} alt={p.name} className="w-full h-full object-cover" /> : <Gift className="w-6 h-6 text-white" />}
              </div>
              <h3 className="text-gray-900 font-bold mb-1 pr-14">{p.name}</h3>
              <p className="text-gray-400 text-xs mb-1">{p.category} · RM {Number(p.value).toLocaleString()}</p>
              {p.description && <p className="text-gray-500 text-xs mb-3 line-clamp-2">{p.description}</p>}
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-gray-500 text-xs">Stock</span>
                  <div className="text-gray-900 font-bold text-lg">{p.stock_remaining.toLocaleString()} / {p.stock_total.toLocaleString()}</div>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${p.is_active ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>
                  {p.is_active ? 'Active' : 'Archived'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Prize Modal */}
      {modal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-100 sticky top-0 bg-white rounded-t-3xl">
              <h2 className="text-gray-900 font-bold text-xl">{modal.mode === 'create' ? 'Add Prize' : 'Edit Prize'}</h2>
              <button onClick={() => setModal({ ...modal, open: false })} className="p-2 rounded-xl hover:bg-gray-100"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <input ref={imgInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Prize Name *</label>
                <input value={form.name} onChange={(e) => field('name', e.target.value)} placeholder="e.g. iPhone 15 Pro Max" required
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Description</label>
                <textarea value={form.description ?? ''} onChange={(e) => field('description', e.target.value)} placeholder="Describe the prize…" rows={2}
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 resize-none" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Category *</label>
                  <select value={form.category} onChange={(e) => field('category', e.target.value)} required
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white">
                    {PRIZE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Value (RM) *</label>
                  <input type="number" min={0} step="0.01" value={form.value} onChange={(e) => field('value', Number(e.target.value))} required
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Total Stock *</label>
                  <input type="number" min={0} value={form.stock_total} onChange={(e) => { const v = Number(e.target.value); field('stock_total', v); if (form.stock_remaining > v) field('stock_remaining', v); }} required
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Stock Remaining *</label>
                  <input type="number" min={0} max={form.stock_total} value={form.stock_remaining} onChange={(e) => field('stock_remaining', Number(e.target.value))} required
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Prize Image</label>
                <div className="flex gap-2">
                  <input value={form.image_url ?? ''} onChange={(e) => field('image_url', e.target.value)} placeholder="https://… or upload"
                    className="flex-1 px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 text-sm" />
                  <button type="button" onClick={() => imgInputRef.current?.click()} disabled={uploadingImg}
                    className="px-4 py-3 rounded-2xl bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors flex items-center gap-1.5 text-sm font-semibold">
                    {uploadingImg ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Upload
                  </button>
                </div>
                {uploadErr && <p className="text-red-500 text-xs mt-1">{uploadErr}</p>}
                {form.image_url && <img src={form.image_url} alt="" className="mt-2 h-16 w-16 rounded-xl object-cover" />}
              </div>

              <div className="flex items-center gap-3">
                <input type="checkbox" id="prize_active" checked={form.is_active} onChange={(e) => field('is_active', e.target.checked)} className="w-4 h-4 rounded accent-[#8215E8]" />
                <label htmlFor="prize_active" className="text-sm font-semibold text-gray-700">Active (visible in campaigns)</label>
              </div>

              {saveError && <p className="text-red-600 text-sm font-semibold">{saveError}</p>}

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setModal({ ...modal, open: false })} className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-700 font-semibold">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {modal.mode === 'create' ? 'Add Prize' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// CATALOG PANEL — points-redemption reward catalog
// ══════════════════════════════════════════════════════════════════════════════
function CatalogPanel() {
  const [items, setItems]           = useState<AdminRewardCatalogItem[]>([]);
  const [search, setSearch]         = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [providerFilter, setProviderFilter] = useState<string>('all'); // 'all' | 'dabo' | merchant_id
  const [loading, setLoading]       = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);

  const [modal, setModal]           = useState<CatalogModalState>({ open: false, mode: 'create', item: null });
  const [form, setForm]             = useState<RewardCatalogUpsertParams>(EMPTY_CATALOG_FORM);
  const [saving, setSaving]         = useState(false);
  const [saveError, setSaveError]   = useState('');
  const [uploadErr, setUploadErr]   = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const imgInputRef = useRef<HTMLInputElement>(null);
  // Active partners for the "Reward Provider" dropdown (single source of truth).
  const [partners, setPartners] = useState<{ id: string; name: string; logo_url: string | null }[]>([]);

  useEffect(() => { listAdminRewardCatalog().then(setItems).finally(() => setLoading(false)); }, []);
  useEffect(() => { listAllAdminMerchants().then((m) => setPartners(m.filter((x) => x.is_active).map((x) => ({ id: x.id, name: x.name, logo_url: x.logo_url })))).catch(() => {}); }, []);
  const reload = () => listAdminRewardCatalog().then(setItems);
  const selectedPartner = partners.find((p) => p.id === form.merchant_id) ?? null;

  // Category options derived from actual catalog data (no hardcoding).
  const categoryOptions = Array.from(
    new Set(items.map((i) => (i.category ?? '').trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  const filtered = items.filter((i) =>
    i.name.toLowerCase().includes(search.toLowerCase()) &&
    (categoryFilter === 'all' || (i.category ?? '') === categoryFilter) &&
    (statusFilter === 'all' || (statusFilter === 'active' ? i.is_active : !i.is_active)) &&
    (providerFilter === 'all'
      || (providerFilter === 'dabo' ? !i.merchant_id : i.merchant_id === providerFilter)),
  );

  const openCreate = () => { setForm({ ...EMPTY_CATALOG_FORM }); setSaveError(''); setUploadErr(''); setModal({ open: true, mode: 'create', item: null }); };
  const openEdit = (item: AdminRewardCatalogItem) => {
    setForm({
      name:            item.name,
      description:     item.description ?? '',
      image_url:       item.image_url ?? '',
      category:        item.category ?? 'Voucher',
      points_required:   item.points_required,
      stock_total:       item.stock_total,
      stock_remaining:   item.stock_remaining,
      is_active:         item.is_active,
      expiry_type:       item.expiry_type ?? 'days_after_redemption',
      expiry_days:       item.expiry_days ?? 30,
      expiry_fixed_date: item.expiry_fixed_date ?? null,
      merchant_id:       item.merchant_id ?? null,
      max_per_user:      item.max_per_user ?? null,
      requires_partner_visit: item.requires_partner_visit ?? false,
    });
    setSaveError(''); setUploadErr('');
    setModal({ open: true, mode: 'edit', item });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setSaveError('');
    try {
      if (modal.mode === 'create') {
        await createAdminRewardCatalogItem({ ...form, description: form.description || undefined, image_url: form.image_url || undefined });
      } else if (modal.item) {
        await updateAdminRewardCatalogItem(modal.item.id, { ...form, description: form.description || undefined, image_url: form.image_url || undefined });
      }
      setModal({ open: false, mode: 'create', item: null });
      reload();
    } catch (err: unknown) { setSaveError((err as { message?: string })?.message ?? 'Save failed'); }
    finally { setSaving(false); }
  };

  // Archive (deactivate) / unarchive — toggles is_active. Preserves all
  // redemption history; just hides the reward from the consumer catalog.
  const handleArchiveToggle = async (item: AdminRewardCatalogItem) => {
    const archiving = item.is_active;
    setArchivingId(item.id);
    try {
      await updateAdminRewardCatalogItem(item.id, { is_active: !item.is_active });
      setItems((prev) => prev.map((x) => x.id === item.id ? { ...x, is_active: !item.is_active } : x));
    } catch (e: unknown) {
      alert((e as { message?: string })?.message ?? `${archiving ? 'Archive' : 'Unarchive'} failed`);
    } finally { setArchivingId(null); }
  };

  const handleDelete = async (item: AdminRewardCatalogItem) => {
    if (!confirm(`Permanently delete "${item.name}" from the catalog? This is only possible if it has never been redeemed.`)) return;
    setDeletingId(item.id);
    try {
      await deleteAdminRewardCatalogItem(item.id);
      setItems((prev) => prev.filter((x) => x.id !== item.id));
    } catch (e: unknown) {
      const err = e as { code?: string; message?: string };
      // Postgres 23503 = FK violation: the reward has redemptions and can't be deleted.
      const isFk = err?.code === '23503' || /foreign key|reward_redemptions_reward_id_fkey|still referenced/i.test(err?.message ?? '');
      if (isFk) {
        if (confirm(`"${item.name}" has already been redeemed by customers, so it can't be deleted (that would erase their redemption history). Archive it instead? Archiving hides it from the catalog but keeps all records.`)) {
          await handleArchiveToggle({ ...item, is_active: true });
        }
      } else {
        alert(err?.message ?? 'Delete failed');
      }
    } finally { setDeletingId(null); }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setUploadingImg(true); setUploadErr('');
    try {
      const path = `rewards/${Date.now()}-${file.name.replace(/\s+/g, '_')}`;
      const url = await uploadMediaFile('rewards', path, file);
      setForm((f) => ({ ...f, image_url: url }));
    } catch (err: unknown) { setUploadErr((err as { message?: string })?.message ?? 'Upload failed'); }
    finally { setUploadingImg(false); e.target.value = ''; }
  };

  const field = <K extends keyof RewardCatalogUpsertParams>(key: K, value: RewardCatalogUpsertParams[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const activeCount = items.filter((i) => i.is_active).length;
  const totalStock  = items.reduce((s, i) => s + i.stock_remaining, 0);

  return (
    <>
      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
          <p className="text-gray-500 text-sm mb-1">Total Items</p>
          <p className="text-gray-900 text-3xl font-bold">{items.length}</p>
        </div>
        <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
          <p className="text-gray-500 text-sm mb-1">Active</p>
          <p className="text-[#4ADE80] text-3xl font-bold">{activeCount}</p>
        </div>
        <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
          <p className="text-gray-500 text-sm mb-1">Total Stock</p>
          <p className="text-[#8215E8] text-3xl font-bold">{totalStock.toLocaleString()}</p>
        </div>
      </div>

      {/* Search + Category filter + Add */}
      <div className="flex items-center gap-4 mb-6 flex-wrap">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search catalog…"
            className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
        </div>
        <select
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value)}
          className="px-4 py-3 rounded-xl border border-gray-200 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 max-w-[200px]"
        >
          <option value="all">All Providers</option>
          <option value="dabo">DaboRewards Exclusive</option>
          {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-4 py-3 rounded-xl border border-gray-200 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
        >
          <option value="all">All Categories</option>
          {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'archived')}
          className="px-4 py-3 rounded-xl border border-gray-200 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="archived">Archived</option>
        </select>
        <button onClick={openCreate}
          className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold shadow-lg hover:opacity-90 transition-opacity">
          <Plus className="w-5 h-5" /> Add Item
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-gray-400 mb-4">No catalog items found.</p>
          <button onClick={openCreate} className="px-6 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold text-sm">Add your first item</button>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-4">
          {filtered.map((item) => (
            <div key={item.id} className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm relative group">
              <div className="absolute top-3 right-3 flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <button onClick={() => openEdit(item)} title="Edit" className="p-1.5 rounded-lg bg-gray-100 hover:bg-[#8215E8]/10 text-gray-500 hover:text-[#8215E8] transition-colors"><Pencil className="w-3.5 h-3.5" /></button>
                <button onClick={() => handleArchiveToggle(item)} disabled={archivingId === item.id} title={item.is_active ? 'Archive (hide from catalog)' : 'Unarchive'} className="p-1.5 rounded-lg bg-gray-100 hover:bg-amber-50 text-gray-500 hover:text-amber-600 transition-colors">
                  {archivingId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : item.is_active ? <Archive className="w-3.5 h-3.5" /> : <ArchiveRestore className="w-3.5 h-3.5" />}
                </button>
                <button onClick={() => handleDelete(item)} disabled={deletingId === item.id} title="Delete (only if never redeemed)" className="p-1.5 rounded-lg bg-gray-100 hover:bg-red-50 text-gray-500 hover:text-red-600 transition-colors">
                  {deletingId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center mb-3 overflow-hidden">
                {item.image_url ? <img src={item.image_url} alt={item.name} className="w-full h-full object-cover" /> : <ShoppingBag className="w-6 h-6 text-white" />}
              </div>
              <h3 className="text-gray-900 font-bold mb-1 pr-14">{item.name}</h3>
              <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${item.merchant_id ? 'bg-[#8215E8]/10 text-[#8215E8]' : 'bg-amber-50 text-amber-600'}`}>
                  {item.merchant_id ? (item.provider_name ?? 'Partner') : '✦ DaboRewards'}
                </span>
                <span className="text-gray-400 text-xs">{item.category ?? 'Voucher'}</span>
              </div>
              {item.description && <p className="text-gray-500 text-xs mb-3 line-clamp-2">{item.description}</p>}
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-gray-500 text-xs">Points</span>
                  <div className="text-[#FEBF46] font-bold text-lg">{item.points_required.toLocaleString()}</div>
                </div>
                <div className="text-right">
                  <span className="text-gray-500 text-xs">Stock</span>
                  <div className="text-gray-900 font-bold">{item.stock_remaining} / {item.stock_total}</div>
                </div>
              </div>
              <div className="mt-2">
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${item.is_active ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>
                  {item.is_active ? 'Active' : 'Archived'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Catalog Modal */}
      {modal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-100 sticky top-0 bg-white rounded-t-3xl">
              <h2 className="text-gray-900 font-bold text-xl">{modal.mode === 'create' ? 'Add Catalog Item' : 'Edit Catalog Item'}</h2>
              <button onClick={() => setModal({ ...modal, open: false })} className="p-2 rounded-xl hover:bg-gray-100"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <input ref={imgInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />

              {/* Live consumer preview — how this reward card will look in the app */}
              <div className="rounded-2xl border border-gray-200 bg-gray-50 p-3">
                <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-2">Consumer preview</p>
                <div className="w-44 mx-auto rounded-3xl overflow-hidden bg-white border border-gray-200/80 shadow-sm">
                  <div className="relative w-full aspect-[4/3] bg-gradient-to-br from-[#FEBF46] to-[#F59E0B] flex items-center justify-center">
                    {form.image_url
                      ? <img src={form.image_url} alt="" className="absolute inset-0 w-full h-full object-cover" />
                      : <Gift className="w-9 h-9 text-white/90" />}
                  </div>
                  <div className="p-2.5">
                    <h3 className="text-gray-900 font-bold text-sm leading-tight line-clamp-1">{form.name || 'Reward name'}</h3>
                    <div className="flex items-center justify-between mt-1.5">
                      <span className="inline-flex items-baseline gap-1">
                        {form.points_required > 0 ? (
                          <>
                            <span className="text-base font-extrabold text-[#F59E0B]">{form.points_required.toLocaleString()}</span>
                            <span className="text-gray-400 text-[10px] font-semibold">pts</span>
                          </>
                        ) : (
                          <span className="text-base font-extrabold text-[#16A34A]">FREE</span>
                        )}
                      </span>
                      <span className="text-gray-400 text-[10px]">{form.stock_remaining} left</span>
                    </div>
                    <div className="mt-1.5 pt-1.5 border-t border-gray-100">
                      {selectedPartner ? (
                        <span className="inline-flex items-center gap-1.5 max-w-full text-gray-500">
                          {selectedPartner.logo_url
                            ? <img src={selectedPartner.logo_url} alt="" className="w-4 h-4 rounded-full object-cover bg-white flex-shrink-0" />
                            : <Package className="w-3.5 h-3.5 flex-shrink-0" />}
                          <span className="text-[11px] font-semibold truncate">Provided by {selectedPartner.name}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#8215E8]">
                          <Sparkles className="w-3.5 h-3.5 flex-shrink-0" />
                          <span className="text-[11px] font-bold truncate">DaboRewards Exclusive</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Item Name *</label>
                <input value={form.name} onChange={(e) => field('name', e.target.value)} placeholder="e.g. RM50 Grab Voucher" required
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Description</label>
                <textarea value={form.description ?? ''} onChange={(e) => field('description', e.target.value)} placeholder="Describe the reward…" rows={2}
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 resize-none" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Reward Provider</label>
                <select value={form.merchant_id ?? ''} onChange={(e) => field('merchant_id', e.target.value || null)}
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white">
                  <option value="">DaboRewards Exclusive (platform-owned)</option>
                  {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <p className="text-gray-400 text-xs mt-1">Logo &amp; name come from Partner Management — no separate upload. The reward image stays separate.</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Category *</label>
                  <select value={form.category ?? 'Voucher'} onChange={(e) => field('category', e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white">
                    {CATALOG_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Points Required *</label>
                  <input type="number" min={0} value={form.points_required} onChange={(e) => field('points_required', Number(e.target.value))} required
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Total Stock *</label>
                  <input type="number" min={0} value={form.stock_total} onChange={(e) => { const v = Number(e.target.value); field('stock_total', v); if (form.stock_remaining > v) field('stock_remaining', v); }} required
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Stock Remaining *</label>
                  <input type="number" min={0} max={form.stock_total} value={form.stock_remaining} onChange={(e) => field('stock_remaining', Number(e.target.value))} required
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                </div>
              </div>

              {/* Redemption rules */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Max redemptions per user</label>
                <input type="number" min={1} placeholder="Unlimited"
                  value={form.max_per_user ?? ''}
                  onChange={(e) => field('max_per_user', e.target.value === '' ? null : Math.max(1, Number(e.target.value)))}
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                <p className="text-gray-400 text-xs mt-1">Leave blank for unlimited. Set 1 so each customer can claim it only once. Points can be 0 for free rewards.</p>
              </div>

              <label className={`flex items-start gap-3 p-3 rounded-2xl border ${form.merchant_id ? 'border-gray-200' : 'border-gray-100 opacity-60'}`}>
                <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[#8215E8]"
                  checked={!!form.requires_partner_visit} disabled={!form.merchant_id}
                  onChange={(e) => field('requires_partner_visit', e.target.checked)} />
                <span>
                  <span className="block text-sm font-semibold text-gray-700">Requires a visit to the provider</span>
                  <span className="block text-gray-400 text-xs">Only customers who have scanned this provider's QR before can redeem. {form.merchant_id ? '' : 'Select a Reward Provider above to enable.'}</span>
                </span>
              </label>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Item Image</label>
                <div className="flex gap-2">
                  <input value={form.image_url ?? ''} onChange={(e) => field('image_url', e.target.value)} placeholder="https://… or upload"
                    className="flex-1 px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 text-sm" />
                  <button type="button" onClick={() => imgInputRef.current?.click()} disabled={uploadingImg}
                    className="px-4 py-3 rounded-2xl bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors flex items-center gap-1.5 text-sm font-semibold">
                    {uploadingImg ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Upload
                  </button>
                </div>
                {uploadErr && <p className="text-red-500 text-xs mt-1">{uploadErr}</p>}
                {form.image_url && <img src={form.image_url} alt="" className="mt-2 h-16 w-16 rounded-xl object-cover" />}
              </div>

              {/* Expiry Configuration */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Reward Expiry</label>
                <div className="space-y-2">
                  <select
                    value={form.expiry_type ?? 'days_after_redemption'}
                    onChange={(e) => field('expiry_type', e.target.value as 'none' | 'days_after_redemption' | 'fixed_date' | 'fixed_datetime')}
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white"
                  >
                    <option value="days_after_redemption">Expires X days after redemption</option>
                    <option value="none">Never Expires</option>
                    <option value="fixed_date">Fixed expiry date</option>
                    <option value="fixed_datetime">Fixed expiry date &amp; time</option>
                  </select>
                  {form.expiry_type === 'days_after_redemption' && (
                    <div className="flex items-center gap-3">
                      <input type="number" min={1} value={form.expiry_days ?? 30}
                        onChange={(e) => field('expiry_days', Number(e.target.value))}
                        className="w-32 px-4 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                      <span className="text-gray-600 text-sm">days after redemption</span>
                    </div>
                  )}
                  {form.expiry_type === 'fixed_date' && (
                    /* Date-only — store as end of the chosen day (local). */
                    <input type="date" value={form.expiry_fixed_date ? form.expiry_fixed_date.slice(0, 10) : ''}
                      onChange={(e) => field('expiry_fixed_date', e.target.value ? new Date(`${e.target.value}T23:59:59`).toISOString() : null)}
                      className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                  )}
                  {form.expiry_type === 'fixed_datetime' && (
                    /* step=1 → the picker captures seconds, so it tallies with the
                       consumer's full timestamp (which shows seconds). */
                    <input type="datetime-local" step="1" value={form.expiry_fixed_date ? toLocalDatetimeValue(form.expiry_fixed_date) : ''}
                      onChange={(e) => field('expiry_fixed_date', e.target.value ? new Date(e.target.value).toISOString() : null)}
                      className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <input type="checkbox" id="catalog_active" checked={form.is_active} onChange={(e) => field('is_active', e.target.checked)} className="w-4 h-4 rounded accent-[#8215E8]" />
                <label htmlFor="catalog_active" className="text-sm font-semibold text-gray-700">Active (visible in rewards catalog)</label>
              </div>

              {saveError && <p className="text-red-600 text-sm font-semibold">{saveError}</p>}

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setModal({ ...modal, open: false })} className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-700 font-semibold">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {modal.mode === 'create' ? 'Add Item' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
