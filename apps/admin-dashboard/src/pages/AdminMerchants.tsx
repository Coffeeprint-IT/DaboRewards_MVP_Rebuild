import { AdminSidebar } from '../components/AdminSidebar';
import { Search, MapPin, Phone, Globe, Loader2, Plus, Edit2, Power, X, Check, Upload, Store, Trash2, ChevronDown, ChevronUp, Link2, RefreshCw, ArrowUpDown, AlertTriangle } from 'lucide-react';
import { useState, useEffect, useRef, useMemo } from 'react';
import {
  listAllAdminMerchants, createAdminMerchant, updateAdminMerchant,
  toggleAdminMerchantStatus, uploadMediaFile,
  listOutlets, createOutlet, updateOutlet, deleteOutlet,
  deleteAdminMerchant, getOutletCountsByMerchant,
} from '@dabo/services';
import type { MerchantUpsertParams, OutletRow, OutletUpsertParams } from '@dabo/services';
import { useAdminAuth } from '../context/AdminAuthContext';

type AdminMerchantRow = {
  id: string; name: string; description: string | null; category: string;
  logo_url: string | null; address: string | null; phone: string | null;
  website: string | null; is_active: boolean; created_at: string;
};

const EMPTY_FORM: MerchantUpsertParams = {
  name: '', category: 'retail', description: '',
  logo_url: '', address: '', phone: '', website: '',
};

const CATEGORIES = ['retail', 'food', 'beverage', 'services', 'entertainment', 'health', 'fashion', 'other'];

interface ModalState { open: boolean; mode: 'create' | 'edit'; merchant: AdminMerchantRow | null; }

const EMPTY_OUTLET: OutletUpsertParams = {
  merchant_id: '', name: '', address: '', city: '', state: null,
  country: 'Malaysia', latitude: null, longitude: null, phone: null, operating_hours: null,
};

export function AdminMerchants() {
  const { user } = useAdminAuth();
  const [merchants, setMerchants]         = useState<AdminMerchantRow[]>([]);
  const [search, setSearch]               = useState('');
  const [loading, setLoading]             = useState(true);
  const [modal, setModal]                 = useState<ModalState>({ open: false, mode: 'create', merchant: null });
  const [form, setForm]                   = useState<MerchantUpsertParams>(EMPTY_FORM);
  const [saving, setSaving]               = useState(false);
  const [saveError, setSaveError]         = useState('');
  const [togglingId, setTogglingId]       = useState<string | null>(null);
  const [deletingId, setDeletingId]       = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<AdminMerchantRow | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [statusFilter, setStatusFilter]   = useState<'all' | 'active' | 'inactive'>('all');
  const [sortBy, setSortBy]               = useState<'name-asc' | 'name-desc' | 'newest' | 'most-outlets'>('name-asc');
  const [outletCounts, setOutletCounts]   = useState<Record<string, number>>({});

  // Outlet management state
  const [expandedMerchant, setExpandedMerchant] = useState<string | null>(null);
  const [outlets, setOutlets]                   = useState<Record<string, OutletRow[]>>({});
  const [loadingOutlets, setLoadingOutlets]     = useState<string | null>(null);
  const [outletModal, setOutletModal]           = useState<{ open: boolean; mode: 'create'|'edit'; merchantId: string; outlet: OutletRow|null }>({ open: false, mode: 'create', merchantId: '', outlet: null });
  const [outletForm, setOutletForm]             = useState<OutletUpsertParams>(EMPTY_OUTLET);
  const [savingOutlet, setSavingOutlet]         = useState(false);
  const [outletError, setOutletError]           = useState('');
  const [mapsUrl, setMapsUrl]                   = useState('');
  const [parsingMaps, setParsingMaps]           = useState(false);
  const [mapsParseError, setMapsParseError]     = useState('');

  const reload = () => {
    setLoading(true);
    Promise.all([
      listAllAdminMerchants().then(setMerchants),
      getOutletCountsByMerchant().then(setOutletCounts).catch(() => {}),
    ]).finally(() => setLoading(false));
  };

  useEffect(() => { reload(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    let list = merchants.filter((m) =>
      (statusFilter === 'all' || (statusFilter === 'active' ? m.is_active : !m.is_active)) &&
      (m.name.toLowerCase().includes(search.toLowerCase()) ||
       m.category.toLowerCase().includes(search.toLowerCase()) ||
       (m.address ?? '').toLowerCase().includes(search.toLowerCase()))
    );
    switch (sortBy) {
      case 'name-desc': list = [...list].sort((a, b) => b.name.localeCompare(a.name)); break;
      case 'newest':    list = [...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()); break;
      case 'most-outlets': list = [...list].sort((a, b) => (outletCounts[b.id] ?? 0) - (outletCounts[a.id] ?? 0)); break;
      default:          list = [...list].sort((a, b) => a.name.localeCompare(b.name)); break;
    }
    return list;
  }, [merchants, search, statusFilter, sortBy, outletCounts]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setSaveError('');
    setModal({ open: true, mode: 'create', merchant: null });
  };

  const openEdit = (m: AdminMerchantRow) => {
    setForm({
      name:        m.name,
      category:    m.category,
      description: m.description ?? '',
      logo_url:    m.logo_url ?? '',
      address:     m.address ?? '',
      phone:       m.phone ?? '',
      website:     m.website ?? '',
    });
    setSaveError('');
    setModal({ open: true, mode: 'edit', merchant: m });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError('');
    try {
      const params: MerchantUpsertParams = {
        ...form,
        description: form.description || undefined,
        logo_url:    form.logo_url    || undefined,
        address:     form.address     || undefined,
        phone:       form.phone       || undefined,
        website:     form.website     || undefined,
      };
      if (modal.mode === 'create') {
        await createAdminMerchant(params);
      } else if (modal.merchant) {
        await updateAdminMerchant(modal.merchant.id, params);
      }
      setModal({ open: false, mode: 'create', merchant: null });
      setLoading(true);
      reload();
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (m: AdminMerchantRow) => {
    setTogglingId(m.id);
    try {
      await toggleAdminMerchantStatus(m.id, !m.is_active);
      setMerchants((prev) => prev.map((x) => x.id === m.id ? { ...x, is_active: !m.is_active } : x));
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (m: AdminMerchantRow) => {
    setDeletingId(m.id);
    try {
      await deleteAdminMerchant(m.id);
      setMerchants((prev) => prev.filter((x) => x.id !== m.id));
      setDeleteConfirm(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeletingId(null);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const path = `logos/${Date.now()}-${file.name.replace(/\s+/g, '_')}`;
      const url = await uploadMediaFile('merchant-media', path, file);
      setForm((f) => ({ ...f, logo_url: url }));
    } catch (err) { console.error('Logo upload failed:', err); }
    finally { setUploadingLogo(false); }
  };

  const field = (key: keyof MerchantUpsertParams, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  // ── Outlet handlers ──────────────────────────────────────────────────────────
  const toggleOutlets = async (merchantId: string) => {
    if (expandedMerchant === merchantId) {
      setExpandedMerchant(null);
      return;
    }
    setExpandedMerchant(merchantId);
    if (!outlets[merchantId]) {
      setLoadingOutlets(merchantId);
      try {
        const data = await listOutlets(merchantId);
        setOutlets((prev) => ({ ...prev, [merchantId]: data }));
      } finally {
        setLoadingOutlets(null);
      }
    }
  };

  const openCreateOutlet = (merchantId: string) => {
    setOutletForm({ ...EMPTY_OUTLET, merchant_id: merchantId });
    setOutletError('');
    setOutletModal({ open: true, mode: 'create', merchantId, outlet: null });
  };

  const openEditOutlet = (merchantId: string, outlet: OutletRow) => {
    setOutletForm({
      merchant_id:     outlet.merchant_id,
      name:            outlet.name,
      address:         outlet.address,
      city:            outlet.city,
      state:           outlet.state,
      country:         outlet.country,
      latitude:        outlet.latitude,
      longitude:       outlet.longitude,
      phone:           outlet.phone,
      operating_hours: outlet.operating_hours,
    });
    setOutletError('');
    setOutletModal({ open: true, mode: 'edit', merchantId, outlet });
  };

  const handleSaveOutlet = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOutlet(true);
    setOutletError('');
    try {
      if (outletModal.mode === 'create') {
        const created = await createOutlet(outletForm);
        setOutlets((prev) => ({
          ...prev,
          [outletModal.merchantId]: [...(prev[outletModal.merchantId] ?? []), created],
        }));
      } else if (outletModal.outlet) {
        const updated = await updateOutlet(outletModal.outlet.id, outletForm);
        setOutlets((prev) => ({
          ...prev,
          [outletModal.merchantId]: (prev[outletModal.merchantId] ?? []).map(
            (o) => o.id === updated.id ? updated : o
          ),
        }));
      }
      setOutletModal({ open: false, mode: 'create', merchantId: '', outlet: null });
    } catch (err) {
      setOutletError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingOutlet(false);
    }
  };

  const handleDeleteOutlet = async (merchantId: string, outletId: string) => {
    if (!confirm('Delete this outlet?')) return;
    try {
      await deleteOutlet(outletId);
      setOutlets((prev) => ({
        ...prev,
        [merchantId]: (prev[merchantId] ?? []).filter((o) => o.id !== outletId),
      }));
    } catch { /* ignore */ }
  };

  const oField = (key: keyof OutletUpsertParams, value: string | number | null) =>
    setOutletForm((f) => ({ ...f, [key]: value }));

  // ── Google Maps URL → auto-fill form ─────────────────────────────────────────
  // Extracts lat/lng from URL, then calls Nominatim for address details.
  // Patterns: /@lat,lng,...  or  ?q=lat,lng  or  /place/.../@lat,lng
  const handleMapsUrl = async () => {
    if (!mapsUrl.trim()) return;
    setParsingMaps(true);
    setMapsParseError('');
    try {
      let lat: number | null = null;
      let lng: number | null = null;

      // Pattern 1: /@lat,lng,zoom  (most common)
      const atMatch = mapsUrl.match(/@(-?\d+\.?\d*),(-?\d+\.?\d*)/);
      if (atMatch) { lat = parseFloat(atMatch[1]); lng = parseFloat(atMatch[2]); }

      // Pattern 2: ?q=lat,lng
      if (!lat) {
        const qMatch = mapsUrl.match(/[?&]q=(-?\d+\.?\d*),(-?\d+\.?\d*)/);
        if (qMatch) { lat = parseFloat(qMatch[1]); lng = parseFloat(qMatch[2]); }
      }

      // Pattern 3: /place/Name/@lat,lng  — already covered by Pattern 1
      // Pattern 4: ?ll=lat,lng
      if (!lat) {
        const llMatch = mapsUrl.match(/[?&]ll=(-?\d+\.?\d*),(-?\d+\.?\d*)/);
        if (llMatch) { lat = parseFloat(llMatch[1]); lng = parseFloat(llMatch[2]); }
      }

      if (!lat || !lng) {
        setMapsParseError('Could not find coordinates in this URL. Try a full Google Maps link (copy from the address bar).');
        return;
      }

      // Reverse geocode with Nominatim (OpenStreetMap — free, no API key)
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1`,
        { headers: { 'Accept-Language': 'en', 'User-Agent': 'DaboRewards-Admin/1.0' } }
      );
      if (!resp.ok) throw new Error('Geocoding request failed');
      const geo = await resp.json();

      const addr = geo.address ?? {};
      const road   = addr.road ?? addr.pedestrian ?? addr.street ?? '';
      const number = addr.house_number ?? '';
      const city   = addr.city ?? addr.town ?? addr.village ?? addr.county ?? '';
      const state  = addr.state ?? addr.state_district ?? '';
      const country = addr.country ?? 'Malaysia';
      const fullAddress = [number, road].filter(Boolean).join(' ').trim() ||
                          (geo.display_name ?? '').split(',').slice(0, 3).join(',').trim();

      setOutletForm((f) => ({
        ...f,
        latitude:  lat,
        longitude: lng,
        address:   fullAddress  || f.address,
        city:      city         || f.city,
        state:     state        || f.state,
        country:   country      || f.country,
      }));
      setMapsUrl('');
    } catch (e) {
      setMapsParseError(e instanceof Error ? e.message : 'Auto-fill failed. Fill in manually.');
    } finally {
      setParsingMaps(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-gray-900 text-3xl font-bold">Partner Management</h1>
              <p className="text-gray-600 mt-1">Manage partners and their outlets</p>
            </div>
            <button
              onClick={openCreate}
              className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold shadow-lg"
            >
              <Plus className="w-5 h-5" /> Add Partner
            </button>
          </div>

          {/* Stats cards */}
          {!loading && (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
              {[
                { label: 'Total Partners',   value: merchants.length,                          color: '#8215E8' },
                { label: 'Active',           value: merchants.filter(m => m.is_active).length, color: '#4ADE80' },
                { label: 'Inactive',         value: merchants.filter(m => !m.is_active).length, color: '#FC6868' },
                { label: 'Total Outlets',    value: Object.values(outletCounts).reduce((s, c) => s + c, 0), color: '#52B4F7' },
                { label: 'No Outlets',       value: merchants.filter(m => !outletCounts[m.id]).length, color: '#FEBF46' },
              ].map((s) => (
                <div key={s.label} className="rounded-2xl bg-white border border-gray-200 p-4 text-center shadow-sm">
                  <div className="text-2xl font-bold" style={{ color: s.color }}>{s.value}</div>
                  <div className="text-gray-500 text-xs mt-1">{s.label}</div>
                </div>
              ))}
            </div>
          )}

          {/* Search + Filter + Sort row */}
          <div className="flex flex-col md:flex-row gap-3 mb-6">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search partners…"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
              />
            </div>
            <div className="flex gap-2 flex-wrap">
              {(['all', 'active', 'inactive'] as const).map((f) => (
                <button key={f} onClick={() => setStatusFilter(f)}
                  className={`px-4 py-2.5 rounded-xl text-sm font-semibold capitalize transition-all ${
                    statusFilter === f ? 'bg-[#8215E8] text-white shadow' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                  }`}>
                  {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)}
                </button>
              ))}
              <div className="relative">
                <ArrowUpDown className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 appearance-none cursor-pointer">
                  <option value="name-asc">A → Z</option>
                  <option value="name-desc">Z → A</option>
                  <option value="newest">Newest First</option>
                  <option value="most-outlets">Most Outlets</option>
                </select>
              </div>
            </div>
          </div>

          {/* Search */}
          <div className="relative mb-6 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchants…"
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
            />
          </div>

          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              {merchants.length === 0 ? 'No partners yet. Add your first partner.' : 'No partners match your filters.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filtered.map((m) => (
                <div key={m.id} className={`rounded-3xl bg-white border border-gray-200 shadow-sm overflow-hidden ${!m.is_active ? 'opacity-70' : ''}`}>
                  {/* Partner card header */}
                  <div className="flex items-start gap-4 p-5">
                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 overflow-hidden ${m.logo_url ? 'bg-white' : 'bg-gradient-to-br from-[#8215E8] to-[#5B0EA6]'}`}>
                      {m.logo_url
                        ? <img src={m.logo_url} alt={m.name} className="w-full h-full object-cover" />
                        : <span className="text-white font-bold">{m.name.charAt(0)}</span>}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-gray-900 font-bold">{m.name}</h3>
                      <span className="inline-block text-xs px-2 py-0.5 bg-gray-100 text-gray-500 rounded-full capitalize mb-1">{m.category}</span>
                      {m.address && (
                        <div className="flex items-center gap-1 text-gray-500 text-xs mt-1"><MapPin className="w-3 h-3 flex-shrink-0" /><span className="truncate">{m.address}</span></div>
                      )}
                      {m.phone && (
                        <div className="flex items-center gap-1 text-gray-500 text-xs mt-0.5"><Phone className="w-3 h-3 flex-shrink-0" />{m.phone}</div>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-2 flex-shrink-0">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${m.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                        {m.is_active ? 'Active' : 'Inactive'}
                      </span>
                      <div className="flex gap-1">
                        <button onClick={() => openEdit(m)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors" title="Edit Partner">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleToggle(m)}
                          disabled={togglingId === m.id}
                          className={`p-1.5 rounded-lg transition-colors ${m.is_active ? 'hover:bg-orange-50 text-gray-400 hover:text-orange-500' : 'hover:bg-green-50 text-gray-400 hover:text-green-600'}`}
                          title={m.is_active ? 'Deactivate' : 'Activate'}
                        >
                          {togglingId === m.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => setDeleteConfirm(m)}
                          className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors"
                          title="Delete Partner"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Outlets toggle button */}
                  <div className="border-t border-gray-100">
                    <button
                      onClick={() => toggleOutlets(m.id)}
                      className="w-full flex items-center justify-between px-5 py-3 text-sm text-gray-600 hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Store className="w-4 h-4 text-[#8215E8]" />
                        <span className="font-medium text-[#8215E8]">
                          Outlets ({outlets[m.id]?.length ?? outletCounts[m.id] ?? 0})
                        </span>
                      </div>
                      {expandedMerchant === m.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>

                    {expandedMerchant === m.id && (
                      <div className="border-t border-gray-100 bg-gray-50 p-4">
                        {loadingOutlets === m.id ? (
                          <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 text-[#8215E8] animate-spin" /></div>
                        ) : (
                          <>
                            {(outlets[m.id] ?? []).length === 0 ? (
                              <p className="text-gray-400 text-sm text-center py-2">No outlets yet.</p>
                            ) : (
                              <div className="space-y-2 mb-3">
                                {(outlets[m.id] ?? []).map((o) => (
                                  <div key={o.id} className="flex items-start justify-between gap-2 bg-white rounded-xl px-3 py-2 border border-gray-200">
                                    <div className="flex-1 min-w-0">
                                      <p className="text-gray-900 font-semibold text-sm">{o.name}</p>
                                      <p className="text-gray-500 text-xs truncate">{o.address}{o.city ? `, ${o.city}` : ''}{o.state ? `, ${o.state}` : ''}</p>
                                      {o.phone && <p className="text-gray-400 text-xs">{o.phone}</p>}
                                      {o.operating_hours && <p className="text-gray-400 text-xs">{o.operating_hours}</p>}
                                    </div>
                                    <div className="flex gap-1 flex-shrink-0">
                                      <button onClick={() => openEditOutlet(m.id, o)} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-700">
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button onClick={() => handleDeleteOutlet(m.id, o.id)} className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-600">
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                            <button
                              onClick={() => openCreateOutlet(m.id)}
                              className="w-full flex items-center justify-center gap-2 py-2 rounded-xl border-2 border-dashed border-[#8215E8]/40 text-[#8215E8] text-sm font-semibold hover:bg-[#8215E8]/5 transition-colors"
                            >
                              <Plus className="w-4 h-4" /> Add Outlet
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h2 className="text-gray-900 font-bold text-xl">
                {modal.mode === 'create' ? 'Add Partner' : 'Edit Partner'}
              </h2>
              <button onClick={() => setModal({ ...modal, open: false })} className="p-2 rounded-xl hover:bg-gray-100">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Name *</label>
                <input
                  value={form.name}
                  onChange={(e) => field('name', e.target.value)}
                  placeholder="Partner name"
                  required
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Category *</label>
                <select
                  value={form.category}
                  onChange={(e) => field('category', e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white capitalize"
                >
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Description</label>
                <input
                  value={form.description ?? ''}
                  onChange={(e) => field('description', e.target.value)}
                  placeholder="Short description"
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Logo Image</label>
                <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                <div className="flex gap-2">
                  <input
                    value={form.logo_url ?? ''}
                    onChange={(e) => field('logo_url', e.target.value)}
                    placeholder="https://… or upload"
                    className="flex-1 px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 text-sm"
                  />
                  <button type="button" onClick={() => logoInputRef.current?.click()} disabled={uploadingLogo}
                    className="px-4 py-3 rounded-2xl bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors flex items-center gap-1.5 text-sm font-semibold">
                    {uploadingLogo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Upload
                  </button>
                </div>
                {form.logo_url && (
                  <img src={form.logo_url} alt="" className="mt-2 h-10 w-10 rounded-full object-cover" />
                )}
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Address</label>
                <input
                  value={form.address ?? ''}
                  onChange={(e) => field('address', e.target.value)}
                  placeholder="Street, City"
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Phone</label>
                  <input
                    value={form.phone ?? ''}
                    onChange={(e) => field('phone', e.target.value)}
                    placeholder="+60 …"
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Website</label>
                  <input
                    value={form.website ?? ''}
                    onChange={(e) => field('website', e.target.value)}
                    placeholder="https://…"
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                  />
                </div>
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
                  disabled={saving}
                  className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {modal.mode === 'create' ? 'Add Partner' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Outlet Create/Edit Modal ───────────────────────────────────────── */}
      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-6 h-6 text-red-500" />
              </div>
              <div>
                <h2 className="text-gray-900 font-bold text-lg">Delete Partner?</h2>
                <p className="text-gray-500 text-sm">This action cannot be undone.</p>
              </div>
            </div>
            <p className="text-gray-700 text-sm mb-6">
              You are about to permanently delete <strong>{deleteConfirm.name}</strong> and all its outlets.
              QR codes mapped to this partner will lose their merchant association.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteConfirm(null)}
                className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-700 font-semibold">
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deleteConfirm)}
                disabled={deletingId === deleteConfirm.id}
                className="flex-1 py-3 rounded-2xl bg-red-500 text-white font-semibold flex items-center justify-center gap-2 hover:bg-red-600 disabled:opacity-60"
              >
                {deletingId === deleteConfirm.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {outletModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h2 className="text-gray-900 font-bold text-xl">
                {outletModal.mode === 'create' ? 'Add Outlet' : 'Edit Outlet'}
              </h2>
              <button onClick={() => setOutletModal({ open: false, mode: 'create', merchantId: '', outlet: null })} className="p-2 rounded-xl hover:bg-gray-100">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <form onSubmit={handleSaveOutlet} className="p-6 space-y-4">
              {/* Google Maps URL auto-fill */}
              <div className="p-4 rounded-2xl bg-[#8215E8]/5 border border-[#8215E8]/20">
                <p className="text-[#8215E8] text-sm font-semibold mb-2 flex items-center gap-1.5">
                  <Link2 className="w-4 h-4" />
                  Auto-fill from Google Maps URL
                </p>
                <div className="flex gap-2">
                  <input
                    value={mapsUrl}
                    onChange={(e) => { setMapsUrl(e.target.value); setMapsParseError(''); }}
                    placeholder="Paste Google Maps URL here…"
                    className="flex-1 px-3 py-2 rounded-xl border border-[#8215E8]/30 bg-white text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
                  />
                  <button
                    type="button"
                    onClick={handleMapsUrl}
                    disabled={!mapsUrl.trim() || parsingMaps}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#8215E8] text-white text-sm font-semibold disabled:opacity-50 flex-shrink-0"
                  >
                    {parsingMaps ? <RefreshCw className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
                    Fill
                  </button>
                </div>
                {mapsParseError && <p className="text-red-500 text-xs mt-1.5">{mapsParseError}</p>}
                <p className="text-gray-400 text-xs mt-1.5">Coordinates and address auto-filled from Nominatim. You can edit any field after.</p>
              </div>

              {/* Name */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Outlet Name *</label>
                <input value={outletForm.name} onChange={(e) => oField('name', e.target.value)} required placeholder="e.g. Pavilion Branch"
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
              </div>
              {/* Address */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Address *</label>
                <input value={outletForm.address} onChange={(e) => oField('address', e.target.value)} required placeholder="Street address"
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
              </div>
              {/* City / State */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">City *</label>
                  <input value={outletForm.city} onChange={(e) => oField('city', e.target.value)} required placeholder="Kuala Lumpur"
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">State</label>
                  <input value={outletForm.state ?? ''} onChange={(e) => oField('state', e.target.value || null)} placeholder="Selangor"
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                </div>
              </div>
              {/* Country */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Country</label>
                <input value={outletForm.country} onChange={(e) => oField('country', e.target.value)} placeholder="Malaysia"
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
              </div>
              {/* Phone */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Contact Number</label>
                <input value={outletForm.phone ?? ''} onChange={(e) => oField('phone', e.target.value || null)} placeholder="+603-XXXX XXXX"
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
              </div>
              {/* Operating Hours */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Operating Hours</label>
                <input value={outletForm.operating_hours ?? ''} onChange={(e) => oField('operating_hours', e.target.value || null)} placeholder="Mon–Fri 9am–10pm, Sat–Sun 10am–11pm"
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
              </div>
              {/* Lat/Lng */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Latitude</label>
                  <input type="number" step="any" value={outletForm.latitude ?? ''} onChange={(e) => oField('latitude', e.target.value ? parseFloat(e.target.value) : null)} placeholder="3.1478"
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Longitude</label>
                  <input type="number" step="any" value={outletForm.longitude ?? ''} onChange={(e) => oField('longitude', e.target.value ? parseFloat(e.target.value) : null)} placeholder="101.6953"
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
                </div>
              </div>
              {outletError && <p className="text-red-500 text-sm font-semibold">{outletError}</p>}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setOutletModal({ open: false, mode: 'create', merchantId: '', outlet: null })}
                  className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-700 font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={savingOutlet}
                  className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
                  {savingOutlet ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {outletModal.mode === 'create' ? 'Add Outlet' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
