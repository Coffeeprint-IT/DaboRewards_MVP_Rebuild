import { AdminSidebar } from '../components/AdminSidebar';
import { Loader2, Save, AlertCircle, CheckCircle2, Upload, Trash2 } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { listAdminTiers, updateAdminTier, uploadMediaFile } from '@dabo/services';
import type { AdminTierRow, TierUpsertParams } from '@dabo/services';

// Matches the consumer tier palette (tierStyles.tsx): scout = burgundy, elite = black.
const TIER_COLORS: Record<string, string> = {
  rookie:  '#9A9A9A',
  scout:   '#7B1E3B',
  captain: '#FEBF46',
  elite:   '#1C1C24',
};

/** A tier `icon` value is an image badge when it's a URL; otherwise it's an emoji. */
const isBadgeImage = (v: unknown): v is string => typeof v === 'string' && /^(https?:\/\/|\/)/.test(v.trim());

/** Format a token amount: whole numbers without decimals, fractional kept (matches the numeric wallet). */
const fmtTok = (n: number): string => (Number.isInteger(n) ? String(n) : String(parseFloat(n.toFixed(2))));

export function AdminTiers() {
  const [tiers, setTiers]     = useState<AdminTierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState<string | null>(null);
  const [saved, setSaved]     = useState<string | null>(null);
  const [error, setError]     = useState('');
  const [uploading, setUploading] = useState<string | null>(null);

  // Per-tier form edits
  const [edits, setEdits]     = useState<Record<string, Partial<AdminTierRow>>>({});
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    listAdminTiers().then(setTiers).finally(() => setLoading(false));
  }, []);

  const getField = (tier: AdminTierRow, field: keyof AdminTierRow) =>
    (edits[tier.id]?.[field] ?? tier[field]);

  const setField = (tierId: string, field: keyof AdminTierRow, value: unknown) =>
    setEdits((prev) => ({ ...prev, [tierId]: { ...prev[tierId], [field as string]: value } }));

  const handleSave = async (tier: AdminTierRow) => {
    const patch = edits[tier.id];
    if (!patch || Object.keys(patch).length === 0) return;
    setSaving(tier.id);
    setError('');
    try {
      // AdminTierRow allows null for nullable columns; the upsert params use undefined.
      const updated = await updateAdminTier(tier.id, patch as Partial<TierUpsertParams>);
      setTiers((prev) => prev.map((t) => t.id === tier.id ? updated : t));
      setEdits((prev) => { const next = { ...prev }; delete next[tier.id]; return next; });
      setSaved(tier.id);
      setTimeout(() => setSaved(null), 2000);
    } catch {
      setError('Failed to save tier. Please try again.');
    } finally {
      setSaving(null);
    }
  };

  const hasDirty = (tierId: string) => !!(edits[tierId] && Object.keys(edits[tierId]).length > 0);

  // Upload a badge asset and stage its URL in the tier's `icon` field. Uses the
  // existing public `rewards` bucket (provisioned + working) under a tier-badges/
  // folder, so no new bucket/migration is required. Admin clicks Save to persist.
  const handleBadgeUpload = async (tier: AdminTierRow, file: File) => {
    setUploading(tier.id);
    setError('');
    try {
      const ext  = (file.name.split('.').pop() || 'png').toLowerCase();
      const path = `tier-badges/${tier.slug}-${Date.now()}.${ext}`;
      const url  = await uploadMediaFile('rewards', path, file);
      setField(tier.id, 'icon', url);
    } catch (e) {
      setError(`Failed to upload badge image: ${(e as { message?: string })?.message ?? 'unknown error'}`);
    } finally {
      setUploading(null);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />

      <div className="flex-1 md:ml-64 pt-0 md:pt-0">
        <div className="p-6 md:p-8 pt-16 md:pt-8">
          {/* Header */}
          <div className="mb-8">
            <h1 className="text-gray-900 text-2xl font-bold">Tier Management</h1>
            <p className="text-gray-500 mt-1">Configure tier thresholds, multipliers, and benefits displayed to users.</p>
          </div>

          {error && (
            <div className="mb-6 flex items-center gap-3 p-4 rounded-2xl bg-red-50 border border-red-200">
              <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
              <p className="text-red-700 text-sm font-semibold">{error}</p>
            </div>
          )}

          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : (
            <div className="space-y-6">
              {tiers.map((tier) => {
                const color = TIER_COLORS[tier.slug] ?? '#9A9A9A';
                const dirty = hasDirty(tier.id);
                return (
                  <div
                    key={tier.id}
                    className="bg-white rounded-3xl border border-gray-200 overflow-hidden shadow-sm"
                  >
                    {/* Tier header */}
                    <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100"
                      style={{ borderLeftWidth: 4, borderLeftColor: color, borderLeftStyle: 'solid' }}>
                      <div className="flex items-center gap-3">
                        {isBadgeImage(getField(tier, 'icon'))
                          ? <img src={String(getField(tier, 'icon'))} alt={`${tier.name} badge`} className="w-9 h-9 object-contain" />
                          : <span className="text-2xl">{String(getField(tier, 'icon'))}</span>}
                        <div>
                          <h3 className="text-gray-900 font-bold text-lg" style={{ color }}>{tier.name}</h3>
                          <p className="text-gray-500 text-xs">Slug: <code className="bg-gray-100 px-1 rounded">{tier.slug}</code></p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {saved === tier.id && (
                          <div className="flex items-center gap-1.5 text-green-600 text-sm font-semibold">
                            <CheckCircle2 className="w-4 h-4" />
                            Saved
                          </div>
                        )}
                        <button
                          onClick={() => handleSave(tier)}
                          disabled={!dirty || saving === tier.id}
                          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                            dirty && saving !== tier.id
                              ? 'bg-[#8215E8] text-white hover:bg-[#5B0EA6]'
                              : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                          }`}
                        >
                          {saving === tier.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                          Save
                        </button>
                      </div>
                    </div>

                    {/* Fields */}
                    <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {/* Min Stamps */}
                      <div>
                        <label className="block text-gray-600 text-sm font-medium mb-2">
                          Required Stamps
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={String(getField(tier, 'min_stamps'))}
                          onChange={(e) => setField(tier.id, 'min_stamps', parseInt(e.target.value) || 0)}
                          className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
                        />
                      </div>

                      {/* Token Multiplier */}
                      <div>
                        <label className="block text-gray-600 text-sm font-medium mb-2">
                          Token Multiplier
                        </label>
                        <input
                          type="number"
                          min={0.1}
                          step={0.1}
                          value={String(getField(tier, 'token_multiplier'))}
                          onChange={(e) => setField(tier.id, 'token_multiplier', parseFloat(e.target.value) || 1.0)}
                          className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
                        />
                        <p className="text-gray-400 text-xs mt-1">
                          A base-1 QR scan earns this tier{' '}
                          <strong>{fmtTok(Number(getField(tier, 'token_multiplier')) || 1)}</strong>{' '}
                          token(s) — base reward × multiplier (no rounding).
                        </p>
                      </div>

                      {/* Tier Badge — emoji OR uploaded image, stored in `icon` */}
                      <div className="md:col-span-2 lg:col-span-3">
                        <label className="block text-gray-600 text-sm font-medium mb-2">Tier Badge</label>
                        <div className="flex items-center gap-4">
                          {/* Preview */}
                          <div className="w-16 h-16 rounded-2xl border border-gray-200 bg-gray-50 flex items-center justify-center overflow-hidden flex-shrink-0">
                            {isBadgeImage(getField(tier, 'icon'))
                              ? <img src={String(getField(tier, 'icon'))} alt="" className="w-full h-full object-contain" />
                              : <span className="text-3xl">{String(getField(tier, 'icon')) || '🏅'}</span>}
                          </div>

                          <div className="flex-1 min-w-0">
                            <input
                              ref={(el) => { fileInputs.current[tier.id] = el; }}
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/svg+xml"
                              className="hidden"
                              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleBadgeUpload(tier, f); e.target.value = ''; }}
                            />
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => fileInputs.current[tier.id]?.click()}
                                disabled={uploading === tier.id}
                                className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold bg-[#8215E8]/10 text-[#8215E8] hover:bg-[#8215E8]/20 disabled:opacity-50"
                              >
                                {uploading === tier.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                                {isBadgeImage(getField(tier, 'icon')) ? 'Replace badge' : 'Upload badge'}
                              </button>
                              {isBadgeImage(getField(tier, 'icon')) && (
                                <button
                                  type="button"
                                  onClick={() => setField(tier.id, 'icon', '🌱')}
                                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-red-500 hover:bg-red-50"
                                >
                                  <Trash2 className="w-4 h-4" /> Remove
                                </button>
                              )}
                            </div>
                            {/* One field: an emoji (e.g. 🌱) or a badge image URL */}
                            <input
                              type="text"
                              value={String(getField(tier, 'icon') ?? '')}
                              onChange={(e) => setField(tier.id, 'icon', e.target.value)}
                              placeholder="Emoji (e.g. 🌱) or paste a badge image URL"
                              className="mt-2 w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
                            />
                            <p className="text-gray-400 text-xs mt-1">Upload an image for a premium badge, or enter an emoji as a lightweight fallback.</p>
                          </div>
                        </div>
                      </div>

                      {/* Description */}
                      <div className="md:col-span-2 lg:col-span-3">
                        <label className="block text-gray-600 text-sm font-medium mb-2">Description</label>
                        <input
                          type="text"
                          value={String(getField(tier, 'description') ?? '')}
                          onChange={(e) => setField(tier.id, 'description', e.target.value)}
                          className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
                        />
                      </div>

                      {/* Benefits */}
                      <div className="md:col-span-2 lg:col-span-3">
                        <label className="block text-gray-600 text-sm font-medium mb-2">
                          Benefits (one per line)
                        </label>
                        <textarea
                          rows={4}
                          value={(getField(tier, 'benefits') as string[]).join('\n')}
                          onChange={(e) =>
                            setField(tier.id, 'benefits', e.target.value.split('\n').filter((b) => b.trim()))
                          }
                          className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-gray-50 text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 resize-none"
                          placeholder="Enter each benefit on a new line"
                        />
                        <p className="text-gray-400 text-xs mt-1">
                          {(getField(tier, 'benefits') as string[]).length} benefits configured
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Preview */}
          {!loading && (
            <div className="mt-8 p-5 bg-blue-50 border border-blue-200 rounded-2xl">
              <p className="text-blue-700 text-sm font-semibold mb-2">ℹ️ How tier multipliers work</p>
              <p className="text-blue-600 text-sm">
                When a user scans a QR code with a base reward of 1 token:<br/>
                {[...tiers]
                  .sort((a, b) => (Number(getField(a, 'min_stamps')) || 0) - (Number(getField(b, 'min_stamps')) || 0))
                  .map((tier, i) => {
                    const mult = Number(getField(tier, 'token_multiplier')) || 1;
                    return (
                      <span key={tier.id}>
                        {i > 0 ? ' · ' : ''}
                        <strong>{tier.name}</strong> ({fmtTok(mult)}×) = {fmtTok(1 * mult)} token{1 * mult === 1 ? '' : 's'}
                      </span>
                    );
                  })}
              </p>
              <p className="text-blue-600 text-sm mt-1">
                Tokens are credited as <strong>base reward × multiplier</strong> and stored exactly (fractional tokens are kept — no rounding).
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
