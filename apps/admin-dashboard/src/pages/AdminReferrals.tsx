import { AdminSidebar } from '../components/AdminSidebar';
import { Users, Loader2, Check, Coins, Zap, Ticket, Stamp } from 'lucide-react';
import { useState, useEffect } from 'react';
import { getReferralConfig, updateReferralConfig } from '@dabo/services';
import type { ReferralConfig } from '@dabo/services';

const CURRENCIES = [
  { key: 'points',  label: 'Points',  icon: Coins,  color: '#FEBF46' },
  { key: 'tokens',  label: 'Tokens',  icon: Zap,    color: '#8215E8' },
  { key: 'tickets', label: 'Tickets', icon: Ticket, color: '#FC6868' },
  { key: 'stamps',  label: 'Stamps',  icon: Stamp,  color: '#52B4F7' },
] as const;

export function AdminReferrals() {
  const [cfg, setCfg]       = useState<ReferralConfig | null>(null);
  const [loading, setLoad]  = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved]   = useState(false);

  useEffect(() => {
    getReferralConfig().then(setCfg).catch((e) => alert((e as Error)?.message ?? 'Failed to load')).finally(() => setLoad(false));
  }, []);

  const set = <K extends keyof ReferralConfig>(k: K, v: ReferralConfig[K]) =>
    setCfg((c) => c ? { ...c, [k]: v } : c);

  const num = (v: string) => Math.max(0, Number(v) || 0);

  const save = async () => {
    if (!cfg) return;
    setSaving(true); setSaved(false);
    try { await updateReferralConfig(cfg); setSaved(true); setTimeout(() => setSaved(false), 2500); }
    catch (e) { alert((e as Error)?.message ?? 'Save failed'); }
    finally { setSaving(false); }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8 max-w-3xl">
          <div className="mb-8">
            <h1 className="text-gray-900 text-3xl font-bold">Referral Management</h1>
            <p className="text-gray-600 mt-2">Configure referral rewards for both the referrer and the new friend. Changes apply to new sign-ups immediately — no code changes needed.</p>
          </div>

          {loading || !cfg ? (
            <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : (
            <div className="space-y-6">
              {/* Enable toggle */}
              <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm flex items-center justify-between">
                <div>
                  <h2 className="text-gray-900 font-bold text-lg flex items-center gap-2"><Users className="w-5 h-5 text-[#8215E8]" /> Referral Program</h2>
                  <p className="text-gray-500 text-sm mt-1">When off, sign-ups via referral code grant no rewards.</p>
                </div>
                <button
                  onClick={() => set('enabled', !cfg.enabled)}
                  className={`relative w-14 h-8 rounded-full transition-colors ${cfg.enabled ? 'bg-[#4ADE80]' : 'bg-gray-300'}`}
                >
                  <span className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow transition-all ${cfg.enabled ? 'left-7' : 'left-1'}`} />
                </button>
              </div>

              {/* Reward sets */}
              <RewardSet title="Referrer Reward" subtitle="What the existing user earns when their friend joins" cfg={cfg} prefix="referrer" set={set} num={num} />
              <RewardSet title="New Friend (Referee) Reward" subtitle="Welcome bonus for the new user who signed up with a code" cfg={cfg} prefix="referee" set={set} num={num} />

              {/* Limits */}
              <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
                <h2 className="text-gray-900 font-bold text-lg mb-1">Limits &amp; Abuse Protection</h2>
                <p className="text-gray-500 text-sm mb-4">Each new user can only be referred once (enforced automatically). Leave blank for unlimited.</p>
                <div className="grid grid-cols-2 gap-4">
                  <LimitField label="Max referrals per user" value={cfg.max_referrals_per_user} onChange={(v) => set('max_referrals_per_user', v)} />
                  <LimitField label="Daily referral limit (per user)" value={cfg.daily_referral_limit} onChange={(v) => set('daily_referral_limit', v)} />
                </div>
              </div>

              <div className="flex items-center gap-4">
                <button onClick={save} disabled={saving}
                  className="inline-flex items-center gap-2 px-8 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold shadow-lg disabled:opacity-60">
                  {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />} Save Changes
                </button>
                {saved && <span className="text-green-600 font-semibold text-sm">Saved ✓</span>}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function RewardSet({ title, subtitle, cfg, prefix, set, num }: {
  title: string; subtitle: string; cfg: ReferralConfig; prefix: 'referrer' | 'referee';
  set: <K extends keyof ReferralConfig>(k: K, v: ReferralConfig[K]) => void; num: (v: string) => number;
}) {
  return (
    <div className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm">
      <h2 className="text-gray-900 font-bold text-lg">{title}</h2>
      <p className="text-gray-500 text-sm mb-4">{subtitle}</p>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {CURRENCIES.map(({ key, label, icon: Icon, color }) => {
          const field = `${prefix}_${key}` as keyof ReferralConfig;
          return (
            <div key={key}>
              <label className="flex items-center gap-1.5 text-sm font-semibold text-gray-600 mb-1">
                <Icon className="w-4 h-4" style={{ color }} /> {label}
              </label>
              <input type="number" min={0} value={Number(cfg[field] ?? 0)}
                onChange={(e) => set(field, num(e.target.value) as ReferralConfig[typeof field])}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function LimitField({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div>
      <label className="block text-sm font-semibold text-gray-600 mb-1">{label}</label>
      <input type="number" min={1} value={value ?? ''} placeholder="Unlimited"
        onChange={(e) => onChange(e.target.value === '' ? null : Math.max(1, Number(e.target.value) || 1))}
        className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900" />
    </div>
  );
}
