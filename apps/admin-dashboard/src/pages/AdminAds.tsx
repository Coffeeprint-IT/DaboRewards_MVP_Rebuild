import { AdminSidebar } from '../components/AdminSidebar';
import { Megaphone, Search, Loader2, Plus, X, Check, Pencil, Trash2, Upload, Image } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import {
  listAdminSponsoredAds, createAdminSponsoredAd, updateAdminSponsoredAd,
  deleteAdminSponsoredAd, uploadMediaFile, listAllAdminMerchants,
} from '@dabo/services';
import type { AdminSponsoredAd, SponsoredAdUpsertParams } from '@dabo/services';
import { SponsoredAdCard } from '@dabo/ui';

const EMPTY_FORM: SponsoredAdUpsertParams = {
  title:         '',
  subtitle:      '',
  cta_text:      'Visit Now',
  cta_url:       '',
  bg_color_from: '#FEBF46',
  bg_color_to:   '#F59E0B',
  display_order: 0,
  is_active:     true,
};

interface ModalState { open: boolean; mode: 'create' | 'edit'; ad: AdminSponsoredAd | null; }

export function AdminAds() {
  const [ads, setAds]               = useState<AdminSponsoredAd[]>([]);
  const [search, setSearch]         = useState('');
  const [loading, setLoading]       = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [modal, setModal]           = useState<ModalState>({ open: false, mode: 'create', ad: null });
  const [form, setForm]             = useState<SponsoredAdUpsertParams>(EMPTY_FORM);
  const [saving, setSaving]         = useState(false);
  const [saveError, setSaveError]   = useState('');
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadingLogo, setUploadingLogo]     = useState(false);
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef   = useRef<HTMLInputElement>(null);

  // Active partners for the "Sponsored By" dropdown (single source of truth).
  const [partners, setPartners] = useState<{ id: string; name: string; logo_url: string | null }[]>([]);

  const reload = () => listAdminSponsoredAds().then(setAds).finally(() => setLoading(false));
  useEffect(() => { reload(); }, []);
  useEffect(() => { listAllAdminMerchants().then((m) => setPartners(m.filter((x) => x.is_active).map((x) => ({ id: x.id, name: x.name, logo_url: x.logo_url })))).catch(() => {}); }, []);

  // Pick a sponsor → store merchant_id + auto-fill the logo from Partner Management.
  const selectSponsor = (id: string) => {
    const p = partners.find((x) => x.id === id);
    setForm((f) => ({ ...f, merchant_id: id || undefined, logo_url: p?.logo_url ?? f.logo_url }));
  };

  const filtered = ads.filter((a) =>
    a.title.toLowerCase().includes(search.toLowerCase()) ||
    (a.subtitle ?? '').toLowerCase().includes(search.toLowerCase())
  );

  const openCreate = () => {
    setForm({ ...EMPTY_FORM });
    setSaveError('');
    setModal({ open: true, mode: 'create', ad: null });
  };

  const openEdit = (a: AdminSponsoredAd) => {
    setForm({
      title:         a.title,
      subtitle:      a.subtitle      ?? '',
      banner_url:    a.banner_url    ?? '',
      logo_url:      a.logo_url      ?? '',
      cta_text:      a.cta_text,
      cta_url:       a.cta_url       ?? '',
      bg_color_from: a.bg_color_from,
      bg_color_to:   a.bg_color_to,
      display_order: a.display_order,
      is_active:     a.is_active,
      merchant_id:   a.merchant_id   ?? undefined,
    });
    setSaveError('');
    setModal({ open: true, mode: 'edit', ad: a });
  };

  const field = <K extends keyof SponsoredAdUpsertParams>(key: K, val: SponsoredAdUpsertParams[K]) =>
    setForm((f) => ({ ...f, [key]: val }));

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    try {
      const path = `banners/${Date.now()}-${file.name.replace(/\s+/g, '_')}`;
      const url = await uploadMediaFile('ads', path, file);
      field('banner_url', url);
    } catch (err) {
      console.error('Banner upload failed:', err);
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const path = `logos/${Date.now()}-${file.name.replace(/\s+/g, '_')}`;
      const url = await uploadMediaFile('ads', path, file);
      field('logo_url', url);
    } catch (err) {
      console.error('Logo upload failed:', err);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError('');
    try {
      if (modal.mode === 'create') {
        await createAdminSponsoredAd(form);
      } else if (modal.ad) {
        await updateAdminSponsoredAd(modal.ad.id, form);
      }
      setModal({ open: false, mode: 'create', ad: null });
      reload();
    } catch (err: unknown) {
      setSaveError((err as { message?: string })?.message ?? 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (a: AdminSponsoredAd) => {
    if (!confirm(`Delete ad "${a.title}"?`)) return;
    setDeletingId(a.id);
    try {
      await deleteAdminSponsoredAd(a.id);
      setAds((prev) => prev.filter((x) => x.id !== a.id));
    } catch (e: unknown) {
      alert((e as { message?: string })?.message ?? 'Delete failed');
    } finally {
      setDeletingId(null);
    }
  };

  const activeCount = ads.filter((a) => a.is_active).length;

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">
          {/* Header */}
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-gray-900 text-3xl font-bold">Sponsored Ads</h1>
              <p className="text-gray-600 mt-2">Manage carousel ads shown on the consumer home screen</p>
            </div>
            <button
              onClick={openCreate}
              className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white font-semibold shadow-lg hover:opacity-90 transition-opacity"
            >
              <Plus className="w-5 h-5" /> Add Ad
            </button>
          </div>

          {/* Summary */}
          <div className="grid grid-cols-3 gap-4 mb-8">
            <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
              <p className="text-gray-500 text-sm mb-1">Total Ads</p>
              <p className="text-gray-900 text-3xl font-bold">{ads.length}</p>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
              <p className="text-gray-500 text-sm mb-1">Active</p>
              <p className="text-[#4ADE80] text-3xl font-bold">{activeCount}</p>
            </div>
            <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
              <p className="text-gray-500 text-sm mb-1">Inactive</p>
              <p className="text-[#FC6868] text-3xl font-bold">{ads.length - activeCount}</p>
            </div>
          </div>

          {/* Search */}
          <div className="relative mb-6 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ads…"
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
            />
          </div>

          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-gray-400 mb-4">No ads found.</p>
              <button onClick={openCreate} className="px-6 py-3 rounded-2xl bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white font-semibold text-sm">Create first ad</button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              {filtered.map((a) => (
                <div key={a.id} className="rounded-3xl bg-white border border-gray-200 shadow-sm overflow-hidden group relative">
                  {/* Preview — identical rendering to the consumer Home carousel */}
                  <div className="relative">
                    <SponsoredAdCard ad={a} className="rounded-none" />
                    {/* Actions overlay */}
                    <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-30">
                      <button onClick={() => openEdit(a)} className="p-1.5 rounded-lg bg-white/90 text-gray-700 hover:text-[#8215E8] shadow">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => handleDelete(a)} disabled={deletingId === a.id} className="p-1.5 rounded-lg bg-white/90 text-gray-700 hover:text-red-600 shadow">
                        {deletingId === a.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-gray-500 text-xs">Order: {a.display_order}</p>
                        <p className="text-gray-500 text-xs mt-0.5">{a.cta_text}</p>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${a.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                        {a.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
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
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h2 className="text-gray-900 font-bold text-xl flex items-center gap-2">
                <Megaphone className="w-5 h-5 text-[#FEBF46]" />
                {modal.mode === 'create' ? 'Add Ad' : 'Edit Ad'}
              </h2>
              <button onClick={() => setModal({ ...modal, open: false })} className="p-2 rounded-xl hover:bg-gray-100">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              {/* Sponsored By — pulls the logo from Partner Management */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Sponsored By</label>
                <select value={form.merchant_id ?? ''} onChange={(e) => selectSponsor(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 bg-white">
                  <option value="">DaboRewards (platform)</option>
                  {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <p className="text-gray-400 text-xs mt-1">Selecting a partner auto-fills the logo below from Partner Management — no re-upload needed.</p>
              </div>

              {/* Title */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Title *</label>
                <input
                  value={form.title}
                  onChange={(e) => field('title', e.target.value)}
                  placeholder="e.g. StarBucks Coffee"
                  required
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                />
              </div>
              {/* Subtitle */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Subtitle</label>
                <input
                  value={form.subtitle ?? ''}
                  onChange={(e) => field('subtitle', e.target.value)}
                  placeholder="Offer description"
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                />
              </div>
              {/* CTA */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">CTA Text</label>
                  <input
                    value={form.cta_text ?? ''}
                    onChange={(e) => field('cta_text', e.target.value)}
                    placeholder="Visit Now"
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                  />
                  <p className="text-xs text-gray-400 mt-1">Prefer "View Offer" / "Learn More" / "Visit Now". Avoid checkout words like "Order Now" — DaboRewards is a rewards app, not a delivery/ordering service.</p>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">CTA URL</label>
                  <input
                    value={form.cta_url ?? ''}
                    onChange={(e) => field('cta_url', e.target.value)}
                    placeholder="https://…"
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                  />
                </div>
              </div>
              {/* Colors */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Gradient From</label>
                  <div className="flex gap-2 items-center">
                    <input type="color" value={form.bg_color_from ?? '#FEBF46'} onChange={(e) => field('bg_color_from', e.target.value)} className="w-10 h-10 rounded-xl border border-gray-200 cursor-pointer" />
                    <input value={form.bg_color_from ?? ''} onChange={(e) => field('bg_color_from', e.target.value)} placeholder="#FEBF46" className="flex-1 px-3 py-2 rounded-xl border border-gray-200 focus:outline-none text-sm font-mono" />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Gradient To</label>
                  <div className="flex gap-2 items-center">
                    <input type="color" value={form.bg_color_to ?? '#F59E0B'} onChange={(e) => field('bg_color_to', e.target.value)} className="w-10 h-10 rounded-xl border border-gray-200 cursor-pointer" />
                    <input value={form.bg_color_to ?? ''} onChange={(e) => field('bg_color_to', e.target.value)} placeholder="#F59E0B" className="flex-1 px-3 py-2 rounded-xl border border-gray-200 focus:outline-none text-sm font-mono" />
                  </div>
                </div>
              </div>
              {/* Banner image */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Banner Image</label>
                <input ref={bannerInputRef} type="file" accept="image/*" className="hidden" onChange={handleBannerUpload} />
                <div className="flex gap-2">
                  <input
                    value={form.banner_url ?? ''}
                    onChange={(e) => field('banner_url', e.target.value)}
                    placeholder="https://… or upload below"
                    className="flex-1 px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 text-sm"
                  />
                  <button type="button" onClick={() => bannerInputRef.current?.click()} disabled={uploadingBanner} className="px-4 py-3 rounded-2xl bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors flex items-center gap-1.5 text-sm font-semibold">
                    {uploadingBanner ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Upload
                  </button>
                </div>
                {form.banner_url && (
                  <img src={form.banner_url} alt="" className="mt-2 h-16 w-full object-cover rounded-xl" />
                )}
              </div>
              {/* Logo image */}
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
                  <button type="button" onClick={() => logoInputRef.current?.click()} disabled={uploadingLogo} className="px-4 py-3 rounded-2xl bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors flex items-center gap-1.5 text-sm font-semibold">
                    {uploadingLogo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Image className="w-4 h-4" />}
                    Upload
                  </button>
                </div>
                {form.logo_url && (
                  <img src={form.logo_url} alt="" className="mt-2 h-10 w-10 rounded-full object-cover" />
                )}
              </div>
              {/* Display order + active */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Display Order</label>
                  <input
                    type="number"
                    value={form.display_order ?? 0}
                    onChange={(e) => field('display_order', Number(e.target.value))}
                    min={0}
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900"
                  />
                </div>
                <div className="flex items-end pb-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={form.is_active} onChange={(e) => field('is_active', e.target.checked)} className="w-4 h-4 accent-[#8215E8]" />
                    <span className="text-sm font-semibold text-gray-700">Active</span>
                  </label>
                </div>
              </div>

              {/* Live preview — exactly what consumers see on the Home carousel */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Preview <span className="font-normal text-gray-400">(as shown to consumers)</span></label>
                <div className="rounded-3xl bg-[#F8F9FA] border border-gray-200 p-4">
                  {/* Sponsored eyebrow — mirrors the consumer layout */}
                  <div className="flex items-center gap-2 mb-3">
                    {form.logo_url && <img src={form.logo_url} alt="" className="w-5 h-5 rounded-full object-cover" />}
                    <span className="text-gray-500 text-xs font-semibold uppercase tracking-wide">Sponsored</span>
                  </div>
                  {/* Banner variant — matches the consumer Home: bigger image +
                      "Find Out More" (opens a detail sheet for the user). */}
                  <SponsoredAdCard ad={form} variant="banner" onMore={() => {}} moreLabel="Find Out More" />
                </div>
              </div>

              {saveError && <p className="text-red-600 text-sm font-semibold">{saveError}</p>}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setModal({ ...modal, open: false })} className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-700 font-semibold">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {modal.mode === 'create' ? 'Add Ad' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
