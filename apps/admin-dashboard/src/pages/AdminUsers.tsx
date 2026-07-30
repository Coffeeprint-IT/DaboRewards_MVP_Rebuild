import { AdminSidebar } from '../components/AdminSidebar';
import {
  Users, Search, Loader2, UserCheck, UserX, UserPlus, RotateCcw, Trash2,
  ChevronDown, ChevronUp, Edit2, Wallet, Ban, X, Check, Coins, Zap, Ticket, Stamp, Download, ScanLine,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import {
  listAdminUsers, resetUserWallet, deleteAdminUser,
  suspendAdminUser, updateAdminUserProfile, adjustUserWallet, simulateScans,
} from '@dabo/services';
import type { AdminUser } from '@dabo/services';

function tierColor(tier: string) {
  // Matches the consumer tier palette (tierStyles.tsx): scout = burgundy, elite = black.
  if (tier === 'elite')   return 'bg-zinc-800 text-white';
  if (tier === 'captain') return 'bg-yellow-50 text-yellow-700';
  if (tier === 'scout')   return 'bg-rose-50 text-rose-800';
  return 'bg-gray-100 text-gray-600';
}

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function isNewUser(createdAt: string) {
  return Date.now() - new Date(createdAt).getTime() < 7 * 86400000;
}

// Best-effort split of a legacy full_name on the first space (fallback preload).
function splitFullName(full: string | null | undefined): { first: string; last: string } {
  const name = (full ?? '').trim();
  if (!name) return { first: '', last: '' };
  const idx = name.indexOf(' ');
  if (idx === -1) return { first: name, last: '' };
  return { first: name.slice(0, idx), last: name.slice(idx + 1).trim() };
}

// Display name: prefer first + last, fall back to full_name for legacy users.
function userDisplayName(u: AdminUser): string {
  const combined = [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
  return combined || u.full_name || '—';
}

// Join structured address parts into a single human-readable line.
function formatAddress(u: AdminUser): string {
  const parts = [u.address_line1, u.address_line2, u.postcode, u.city, u.state, u.country]
    .map((p) => (p ?? '').trim())
    .filter(Boolean);
  return parts.join(', ');
}

// ─── Edit Profile Modal ───────────────────────────────────────────────────────
interface EditModalProps {
  user: AdminUser;
  onClose: () => void;
  onSaved: (u: AdminUser) => void;
}
function EditModal({ user, onClose, onSaved }: EditModalProps) {
  const fallback = splitFullName(user.full_name);
  const [first, setFirst]     = useState(user.first_name ?? fallback.first);
  const [last, setLast]       = useState(user.last_name ?? fallback.last);
  const [dob, setDob]         = useState(user.date_of_birth ?? '');
  const [email, setEmail]     = useState(user.email ?? '');
  const [line1, setLine1]     = useState(user.address_line1 ?? '');
  const [line2, setLine2]     = useState(user.address_line2 ?? '');
  const [postcode, setPostcode] = useState(user.postcode ?? '');
  const [city, setCity]       = useState(user.city ?? '');
  const [stateField, setStateField] = useState(user.state ?? '');
  const [country, setCountry] = useState(user.country ?? 'Malaysia');
  const [saving, setSaving] = useState(false);
  const [err, setErr]     = useState('');

  const firstErr = first.trim() ? '' : 'First name is required';
  const lastErr  = last.trim()  ? '' : 'Last name is required';
  const dobErr   = dob          ? '' : 'Date of birth is required';
  const valid    = !firstErr && !lastErr && !dobErr;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) { setErr('Please fill in all required fields.'); return; }
    setSaving(true); setErr('');
    try {
      const addr = {
        address_line1: line1.trim() || null,
        address_line2: line2.trim() || null,
        postcode:      postcode.trim() || null,
        city:          city.trim() || null,
        state:         stateField.trim() || null,
        country:       country.trim() || null,
      };
      await updateAdminUserProfile(user.id, {
        first_name:    first.trim(),
        last_name:     last.trim(),
        date_of_birth: dob || null,
        email:         email.trim() || null,
        ...addr,
      });
      onSaved({
        ...user,
        first_name:    first.trim(),
        last_name:     last.trim(),
        full_name:     `${first.trim()} ${last.trim()}`.trim(),
        date_of_birth: dob || null,
        email:         email.trim() || null,
        ...addr,
      });
    } catch (ex) { setErr((ex as Error)?.message ?? 'Save failed'); }
    finally { setSaving(false); }
  };

  const fieldCls = (hasErr: boolean) =>
    `w-full px-4 py-3 rounded-2xl border focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 text-gray-900 ${hasErr ? 'border-red-400' : 'border-gray-200'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-6 border-b border-gray-100">
          <h2 className="text-gray-900 font-bold text-lg">Edit User Profile</h2>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-gray-100"><X className="w-5 h-5 text-gray-500" /></button>
        </div>
        <form onSubmit={handleSave} className="p-6 space-y-4 overflow-y-auto">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">First Name <span className="text-red-500">*</span></label>
            <input value={first} onChange={(e) => setFirst(e.target.value)} className={fieldCls(!!err && !!firstErr)} />
            {err && firstErr && <p className="text-red-600 text-xs mt-1">{firstErr}</p>}
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Last Name <span className="text-red-500">*</span></label>
            <input value={last} onChange={(e) => setLast(e.target.value)} className={fieldCls(!!err && !!lastErr)} />
            {err && lastErr && <p className="text-red-600 text-xs mt-1">{lastErr}</p>}
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Full Name <span className="font-normal text-gray-400">(auto-generated)</span></label>
            <input
              value={`${first.trim()} ${last.trim()}`.trim()}
              readOnly
              tabIndex={-1}
              placeholder="First + Last name"
              className="w-full px-4 py-3 rounded-2xl border border-gray-200 bg-gray-100 text-gray-500 cursor-not-allowed focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Date of Birth <span className="text-red-500">*</span></label>
            <input type="date" value={dob} max={new Date().toISOString().split('T')[0]} onChange={(e) => setDob(e.target.value)} className={fieldCls(!!err && !!dobErr)} />
            {err && dobErr && <p className="text-red-600 text-xs mt-1">{dobErr}</p>}
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="optional" className={fieldCls(false)} />
          </div>
          <div className="pt-1 border-t border-gray-100">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mt-3 mb-2">Correspondence Address <span className="font-normal normal-case">(optional)</span></label>
            <div className="space-y-2">
              <input value={line1} onChange={(e) => setLine1(e.target.value)} placeholder="Address Line 1" className={fieldCls(false)} />
              <input value={line2} onChange={(e) => setLine2(e.target.value)} placeholder="Address Line 2" className={fieldCls(false)} />
              <div className="grid grid-cols-2 gap-2">
                <input value={postcode} onChange={(e) => setPostcode(e.target.value)} placeholder="Postcode" className={fieldCls(false)} />
                <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" className={fieldCls(false)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input value={stateField} onChange={(e) => setStateField(e.target.value)} placeholder="State" className={fieldCls(false)} />
                <input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Country" className={fieldCls(false)} />
              </div>
            </div>
          </div>
          <div className="bg-gray-50 rounded-2xl p-3 text-sm text-gray-500">
            <p>Phone: <span className="font-mono text-gray-700">{user.phone}</span> (read-only)</p>
          </div>
          {err && !firstErr && !lastErr && !dobErr && <p className="text-red-600 text-sm font-semibold">{err}</p>}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-700 font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Wallet Adjust Modal ──────────────────────────────────────────────────────
interface WalletModalProps {
  user: AdminUser;
  onClose: () => void;
  onSaved: (u: AdminUser) => void;
  onUpdate: (u: AdminUser) => void;   // update row without closing (for simulate)
}
function WalletModal({ user, onClose, onSaved, onUpdate }: WalletModalProps) {
  const [points,  setPoints]  = useState(0);
  const [tokens,  setTokens]  = useState(0);
  const [tickets, setTickets] = useState(0);
  const [stamps,  setStamps]  = useState(0);
  const [saving, setSaving]   = useState(false);
  const [err, setErr]         = useState('');
  // Simulate scans (testing): drive the rolling 90-day tier without scanning.
  const [simCount, setSimCount] = useState(15);
  const [simBusy, setSimBusy]   = useState(false);
  const [simMsg, setSimMsg]     = useState('');

  const handleSimulate = async () => {
    if (simBusy || !simCount) return;
    setSimBusy(true); setSimMsg('');
    try {
      const r = await simulateScans(user.id, simCount);
      setSimMsg(`✓ ${r.qualifying_stamps} scans in last 90 days → ${r.tier.toUpperCase()}`);
      onUpdate({
        ...user,
        tier: r.tier,
        qualifying_stamps: r.qualifying_stamps,
        total_stamps: Math.max(0, (user.total_stamps ?? 0) + simCount),
        wallet: {
          points:  user.wallet?.points  ?? 0,
          tokens:  user.wallet?.tokens  ?? 0,
          tickets: user.wallet?.tickets ?? 0,
          stamps:  Math.max(0, (user.wallet?.stamps ?? 0) + simCount),
        },
      });
    } catch (ex) { setSimMsg((ex as Error)?.message ?? 'Failed'); }
    finally { setSimBusy(false); }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setErr('');
    try {
      await adjustUserWallet(user.id, {
        points:  points  || undefined,
        tokens:  tokens  || undefined,
        tickets: tickets || undefined,
        stamps:  stamps  || undefined,
      });
      onSaved({
        ...user,
        wallet: {
          points:  (user.wallet?.points  ?? 0) + points,
          tokens:  (user.wallet?.tokens  ?? 0) + tokens,
          tickets: (user.wallet?.tickets ?? 0) + tickets,
          stamps:  (user.wallet?.stamps  ?? 0) + stamps,
        },
      });
    } catch (ex) { setErr((ex as Error)?.message ?? 'Adjustment failed'); }
    finally { setSaving(false); }
  };

  const adj = (
    icon: React.ElementType, label: string, color: string,
    value: number, setter: (n: number) => void,
    current: number,
  ) => {
    const Icon = icon;
    return (
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${color}20` }}>
          <Icon className="w-4 h-4" style={{ color }} />
        </div>
        <div className="flex-1">
          <p className="text-gray-700 text-sm font-semibold">{label}</p>
          <p className="text-gray-400 text-xs">Current: {current}</p>
        </div>
        <input
          type="number"
          value={value}
          onChange={(e) => setter(Number(e.target.value))}
          className="w-24 px-3 py-2 rounded-xl border border-gray-200 text-gray-900 text-sm text-right focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
          placeholder="±0"
        />
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm">
        <div className="flex items-center justify-between p-6 border-b border-gray-100">
          <h2 className="text-gray-900 font-bold text-lg">Adjust Wallet — {userDisplayName(user)}</h2>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-gray-100"><X className="w-5 h-5 text-gray-500" /></button>
        </div>
        <form onSubmit={handleSave} className="p-6 space-y-4">
          <p className="text-gray-500 text-sm">Enter positive or negative delta amounts. Zero = no change.</p>
          {adj(Coins,  'Points',  '#FEBF46', points,  setPoints,  user.wallet?.points  ?? 0)}
          {adj(Zap,    'Tokens',  '#8215E8', tokens,  setTokens,  user.wallet?.tokens  ?? 0)}
          {adj(Ticket, 'Tickets', '#FC6868', tickets, setTickets, user.wallet?.tickets ?? 0)}
          {adj(Stamp,  'Stamps',  '#52B4F7', stamps,  setStamps,  user.wallet?.stamps  ?? 0)}
          {err && <p className="text-red-600 text-sm font-semibold">{err}</p>}

          {/* Simulate scans (testing) — drives the rolling 90-day tier via the real
              scan ledger, so tier + multiplier update without scanning by hand. */}
          <div className="pt-4 mt-2 border-t border-dashed border-gray-200">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 bg-[#8215E8]/10">
                <ScanLine className="w-4 h-4 text-[#8215E8]" />
              </div>
              <div className="flex-1">
                <p className="text-gray-700 text-sm font-semibold">Simulate scans <span className="text-gray-400 font-normal">(testing)</span></p>
                <p className="text-gray-400 text-xs">Adds/removes real 90-day scans → sets tier. Now: {user.qualifying_stamps ?? 0}/90d · {user.tier}</p>
              </div>
              <input
                type="number" min={-500} max={500}
                value={simCount}
                onChange={(e) => setSimCount(Number(e.target.value))}
                className="w-20 px-3 py-2 rounded-xl border border-gray-200 text-gray-900 text-sm text-right focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
              />
              <button
                type="button" onClick={handleSimulate} disabled={simBusy || !simCount}
                className="px-3 py-2 rounded-xl bg-[#8215E8] text-white text-sm font-semibold disabled:opacity-60 flex items-center gap-1.5 min-w-[84px] justify-center"
              >
                {simBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : (simCount < 0 ? '− Remove' : '+ Add')}
              </button>
            </div>
            {simMsg && <p className="text-[#8215E8] text-xs font-semibold mt-2">{simMsg}</p>}
            <p className="text-gray-400 text-[11px] mt-1">Tip: 15 / 45 / 90 = Scout / Captain / Elite. Use a negative number to drop tiers; “Reset user” clears everything.</p>
          </div>
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-700 font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Apply
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
type ModalType = 'edit' | 'wallet' | null;
type TierFilter = 'all' | 'rookie' | 'scout' | 'captain' | 'elite';
type DateFilter = 'all' | 'today' | '7days' | '30days';

const DATE_FILTER_LABELS: Record<DateFilter, string> = {
  all:     'All Time',
  today:   'Today',
  '7days':  '7 Days',
  '30days': '30 Days',
};

export function AdminUsers() {
  const [users, setUsers]       = useState<AdminUser[]>([]);
  const [search, setSearch]     = useState('');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [loading, setLoading]   = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [modalType, setModalType] = useState<ModalType>(null);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);

  const reload = () => listAdminUsers().then(setUsers).finally(() => setLoading(false));
  useEffect(() => { reload(); }, []);

  const handleResetWallet = async (u: AdminUser) => {
    if (!confirm(`Reset ${u.full_name} to a newly-registered account?\n\nThis returns the wallet to the welcome state (1 ticket, everything else 0), tier to Rookie, and clears ALL activity: redemptions, campaign entries, spins, scans, missions, and streaks. The account, phone, and referral code are kept. This cannot be undone.`)) return;
    setActionInProgress(`reset-${u.id}`);
    try {
      await resetUserWallet(u.id);
      setUsers((prev) => prev.map((x) => x.id === u.id
        ? { ...x, wallet: { points: 0, tokens: 0, tickets: 1, stamps: 0 } } : x));
    } catch (err) {
      alert((err as Error)?.message ?? 'Reset failed');
    } finally { setActionInProgress(null); }
  };

  const handleDelete = async (u: AdminUser) => {
    if (!confirm(`Permanently delete user ${u.full_name} (${u.phone})? This cannot be undone.`)) return;
    setActionInProgress(`delete-${u.id}`);
    try {
      await deleteAdminUser(u.id);
      setUsers((prev) => prev.filter((x) => x.id !== u.id));
    } catch (err) {
      alert((err as Error)?.message ?? 'Delete failed');
    } finally { setActionInProgress(null); }
  };

  const handleSuspend = async (u: AdminUser) => {
    const action = u.is_suspended ? 'unsuspend' : 'suspend';
    if (!confirm(`${action.charAt(0).toUpperCase() + action.slice(1)} ${u.full_name}?`)) return;
    setActionInProgress(`suspend-${u.id}`);
    try {
      await suspendAdminUser(u.id, !u.is_suspended);
      setUsers((prev) => prev.map((x) => x.id === u.id ? { ...x, is_suspended: !u.is_suspended } : x));
    } catch (err) {
      alert((err as Error)?.message ?? 'Action failed');
    } finally { setActionInProgress(null); }
  };

  const exportUsersCSV = (rows: AdminUser[]) => {
    const cols = [
      'First Name', 'Last Name', 'Date of Birth', 'Email',
      'Address Line 1', 'Address Line 2', 'Postcode', 'City', 'State', 'Country',
      'Phone', 'Tier', 'Points', 'Tokens', 'Tickets', 'Stamps (90d)', 'Stamps (all-time)', 'Status', 'Joined',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const fb = (u: AdminUser) => splitFullName(u.full_name);
    const lines = rows.map((u) => [
      u.first_name ?? fb(u).first,
      u.last_name ?? fb(u).last,
      u.date_of_birth ?? '',
      u.email ?? '',
      u.address_line1 ?? '',
      u.address_line2 ?? '',
      u.postcode ?? '',
      u.city ?? '',
      u.state ?? '',
      u.country ?? '',
      u.phone,
      u.tier,
      u.wallet?.points ?? 0,
      u.wallet?.tokens ?? 0,
      u.wallet?.tickets ?? 0,
      u.qualifying_stamps ?? 0,
      u.total_stamps ?? u.wallet?.stamps ?? 0,
      u.is_suspended ? 'Suspended' : 'Active',
      fmtDate(u.created_at),
    ].map(esc).join(','));
    const csv = [cols.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `users-export-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openModal = (type: ModalType, u: AdminUser) => {
    setSelectedUser(u);
    setModalType(type);
  };
  const closeModal = () => { setModalType(null); setSelectedUser(null); };

  const filtered = users.filter((u) => {
    const q = search.toLowerCase();
    const matchesSearch =
      userDisplayName(u).toLowerCase().includes(q) ||
      (u.first_name ?? '').toLowerCase().includes(q) ||
      (u.last_name ?? '').toLowerCase().includes(q) ||
      formatAddress(u).toLowerCase().includes(q) ||
      u.phone.includes(search) ||
      (u.email ?? '').toLowerCase().includes(q);
    const matchesTier = tierFilter === 'all' || u.tier === tierFilter;
    const matchesDate = (() => {
      if (dateFilter === 'all') return true;
      const joined = new Date(u.created_at).getTime();
      const now    = Date.now();
      if (dateFilter === 'today') {
        const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
        return joined >= startOfDay.getTime();
      }
      if (dateFilter === '7days')  return now - joined <= 7  * 86400000;
      if (dateFilter === '30days') return now - joined <= 30 * 86400000;
      return true;
    })();
    return matchesSearch && matchesTier && matchesDate;
  });

  const totalUsers    = users.length;
  const activeUsers   = users.filter((u) => (u.wallet?.points ?? 0) > 0 || (u.wallet?.stamps ?? 0) > 0).length;
  const newUsers      = users.filter((u) => isNewUser(u.created_at)).length;
  const suspendedUsers = users.filter((u) => u.is_suspended).length;

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">
          <div className="mb-8">
            <h1 className="text-gray-900 text-3xl font-bold">User Management</h1>
            <p className="text-gray-600 mt-2">{users.length.toLocaleString()} registered users</p>
          </div>

          {/* Summary cards */}
          <div className="grid grid-cols-4 gap-4 mb-8">
            <SummaryCard icon={Users}    label="Total Users"   value={totalUsers}    color="#8215E8" />
            <SummaryCard icon={UserCheck} label="Active"       value={activeUsers}   color="#4ADE80" />
            <SummaryCard icon={UserPlus} label="New (7 days)"  value={newUsers}      color="#52B4F7" />
            <SummaryCard icon={Ban}      label="Suspended"     value={suspendedUsers} color="#FC6868" />
          </div>

          <div className="flex items-center gap-4 mb-6 flex-wrap">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, phone, or email…"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50"
              />
            </div>
            {/* Tier filter */}
            <div className="flex gap-1 bg-gray-100 rounded-xl p-1">
              {(['all', 'rookie', 'scout', 'captain', 'elite'] as TierFilter[]).map((t) => (
                <button
                  key={t}
                  onClick={() => setTierFilter(t)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all capitalize ${tierFilter === t ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  {t === 'all' ? 'All Tiers' : t}
                </button>
              ))}
            </div>

            {/* Joined date filter */}
            <div className="flex gap-1 bg-gray-100 rounded-xl p-1">
              {(Object.keys(DATE_FILTER_LABELS) as DateFilter[]).map((v) => (
                <button
                  key={v}
                  onClick={() => setDateFilter(v)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all ${dateFilter === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  {DATE_FILTER_LABELS[v]}
                </button>
              ))}
            </div>

            {/* Export filtered users to CSV */}
            <button
              onClick={() => exportUsersCSV(filtered)}
              disabled={filtered.length === 0}
              className="flex items-center gap-2 px-4 py-3 rounded-xl bg-[#8215E8] text-white text-sm font-semibold hover:bg-[#8A3EE9] transition-colors disabled:opacity-50"
              title="Export the currently filtered users to CSV"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          </div>

          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-gray-400">No users found.</div>
          ) : (
            <div className="rounded-3xl bg-white border border-gray-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[900px]">
                  <thead>
                    <tr className="border-b border-gray-100 bg-gray-50">
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">User</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Contact</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Tier</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">
                        <span className="text-[#FEBF46]">Pts</span>
                      </th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">
                        <span className="text-[#8215E8]">Tok</span>
                      </th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">
                        <span className="text-[#FC6868]">Tkt</span>
                      </th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">
                        <span className="text-[#52B4F7]">Stmp</span>
                      </th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Status</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Joined</th>
                      <th className="text-left px-5 py-4 text-gray-600 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((u) => {
                      const active   = (u.wallet?.points ?? 0) > 0 || (u.wallet?.stamps ?? 0) > 0;
                      const isNew    = isNewUser(u.created_at);
                      const expanded = expandedId === u.id;
                      return (
                        <>
                          <tr key={u.id} className={`border-b border-gray-50 hover:bg-gray-50/50 ${u.is_suspended ? 'opacity-60' : ''}`}>
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center flex-shrink-0">
                                  <span className="text-white font-bold text-xs">{userDisplayName(u).charAt(0).toUpperCase()}</span>
                                </div>
                                <div>
                                  <div className="font-semibold text-gray-900 flex items-center gap-1.5 flex-wrap">
                                    {userDisplayName(u)}
                                    {isNew && <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-blue-50 text-blue-600">NEW</span>}
                                    {u.is_suspended && <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-red-50 text-red-600">SUSPENDED</span>}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-5 py-4">
                              <div className="text-gray-600 font-mono text-xs">{u.phone}</div>
                              {u.email && <div className="text-gray-400 text-xs mt-0.5">{u.email}</div>}
                            </td>
                            <td className="px-5 py-4">
                              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${tierColor(u.tier)}`}>{u.tier}</span>
                            </td>
                            <td className="px-5 py-4 font-semibold text-[#FEBF46] text-sm">{(u.wallet?.points ?? 0).toLocaleString()}</td>
                            <td className="px-5 py-4 font-semibold text-[#8215E8] text-sm">{u.wallet?.tokens ?? 0}</td>
                            <td className="px-5 py-4 font-semibold text-[#FC6868] text-sm">{u.wallet?.tickets ?? 0}</td>
                            <td className="px-5 py-4 text-gray-600 text-sm" title={`All-time stamps: ${u.total_stamps ?? u.wallet?.stamps ?? 0}`}>
                              {u.qualifying_stamps ?? 0}<span className="text-gray-400 text-xs"> /90d</span>
                            </td>
                            <td className="px-5 py-4">
                              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                u.is_suspended
                                  ? 'bg-red-50 text-red-600'
                                  : active
                                  ? 'bg-green-50 text-green-700'
                                  : 'bg-gray-100 text-gray-500'
                              }`}>
                                {u.is_suspended ? 'Suspended' : active ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td className="px-5 py-4 text-gray-500 text-xs">{fmtDate(u.created_at)}</td>
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-1">
                                {/* Expand detail */}
                                <button
                                  onClick={() => setExpandedId(expanded ? null : u.id)}
                                  className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-[#8215E8] transition-colors"
                                  title="View detail"
                                >
                                  {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </button>
                                {/* Edit profile */}
                                <button
                                  onClick={() => openModal('edit', u)}
                                  className="p-1.5 rounded-lg hover:bg-[#8215E8]/10 text-gray-400 hover:text-[#8215E8] transition-colors"
                                  title="Edit profile"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                {/* Adjust wallet */}
                                <button
                                  onClick={() => openModal('wallet', u)}
                                  className="p-1.5 rounded-lg hover:bg-yellow-50 text-gray-400 hover:text-yellow-600 transition-colors"
                                  title="Adjust wallet"
                                >
                                  <Wallet className="w-3.5 h-3.5" />
                                </button>
                                {/* Suspend / Unsuspend */}
                                <button
                                  onClick={() => handleSuspend(u)}
                                  disabled={actionInProgress === `suspend-${u.id}`}
                                  className={`p-1.5 rounded-lg transition-colors ${
                                    u.is_suspended
                                      ? 'hover:bg-green-50 text-orange-400 hover:text-green-600'
                                      : 'hover:bg-orange-50 text-gray-400 hover:text-orange-500'
                                  }`}
                                  title={u.is_suspended ? 'Unsuspend user' : 'Suspend user'}
                                >
                                  {actionInProgress === `suspend-${u.id}`
                                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    : <Ban className="w-3.5 h-3.5" />
                                  }
                                </button>
                                {/* Reset wallet */}
                                <button
                                  onClick={() => handleResetWallet(u)}
                                  disabled={actionInProgress === `reset-${u.id}`}
                                  className="p-1.5 rounded-lg hover:bg-yellow-50 text-gray-400 hover:text-yellow-600 transition-colors"
                                  title="Reset user (factory reset)"
                                >
                                  {actionInProgress === `reset-${u.id}`
                                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    : <RotateCcw className="w-3.5 h-3.5" />
                                  }
                                </button>
                                {/* Delete user */}
                                <button
                                  onClick={() => handleDelete(u)}
                                  disabled={actionInProgress === `delete-${u.id}`}
                                  className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors"
                                  title="Delete user"
                                >
                                  {actionInProgress === `delete-${u.id}`
                                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    : <Trash2 className="w-3.5 h-3.5" />
                                  }
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* Expanded detail row */}
                          {expanded && (
                            <tr key={`${u.id}-detail`} className="bg-purple-50/30">
                              <td colSpan={10} className="px-8 py-3">
                                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                                  <span className="text-gray-500">First Name: <span className="font-semibold text-gray-800">{u.first_name ?? '—'}</span></span>
                                  <span className="text-gray-500">Last Name: <span className="font-semibold text-gray-800">{u.last_name ?? '—'}</span></span>
                                  <span className="text-gray-500">Date of Birth: <span className="font-semibold text-gray-800">{u.date_of_birth ?? '—'}</span></span>
                                  <span className="text-gray-500">Email: <span className="font-semibold text-gray-800">{u.email ?? '—'}</span></span>
                                  <span className="text-gray-500">Address: <span className="font-semibold text-gray-800">{formatAddress(u) || '—'}</span></span>
                                  <span className="text-gray-500">ID: <span className="font-mono text-xs text-gray-700">{u.id}</span></span>
                                  <span className="text-gray-500">Referral: <span className="font-mono font-bold text-[#8215E8]">{u.referral_code ?? '—'}</span></span>
                                  <span className="text-gray-500">Acquisition: <span className="font-semibold text-gray-800">{
                                    u.referred_by
                                      ? `Referral${u.referrer ? ` · by ${u.referrer.full_name ?? '—'} (${u.referrer.phone ?? '—'})` : ''}`
                                      : 'Direct'
                                  }</span></span>
                                  <span className="text-gray-500">Points: <span className="font-bold text-[#FEBF46]">{(u.wallet?.points ?? 0).toLocaleString()}</span></span>
                                  <span className="text-gray-500">Tokens: <span className="font-bold text-[#8215E8]">{u.wallet?.tokens ?? 0}</span></span>
                                  <span className="text-gray-500">Tickets: <span className="font-bold text-[#FC6868]">{u.wallet?.tickets ?? 0}</span></span>
                                  <span className="text-gray-500">Stamps: <span className="font-bold text-[#52B4F7]">{u.wallet?.stamps ?? 0}</span></span>
                                </div>
                              </td>
                            </tr>
                          )}
                        </>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Edit Profile Modal */}
      {modalType === 'edit' && selectedUser && (
        <EditModal
          user={selectedUser}
          onClose={closeModal}
          onSaved={(updated) => {
            setUsers((prev) => prev.map((x) => x.id === updated.id ? updated : x));
            closeModal();
          }}
        />
      )}

      {/* Wallet Adjust Modal */}
      {modalType === 'wallet' && selectedUser && (
        <WalletModal
          user={selectedUser}
          onClose={closeModal}
          onSaved={(updated) => {
            setUsers((prev) => prev.map((x) => x.id === updated.id ? updated : x));
            closeModal();
          }}
          onUpdate={(updated) => {
            setUsers((prev) => prev.map((x) => x.id === updated.id ? updated : x));
            setSelectedUser(updated);
          }}
        />
      )}
    </div>
  );
}

function SummaryCard({ icon: Icon, label, value, color }: { icon: React.ElementType; label: string; value: number; color: string }) {
  return (
    <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: `${color}15` }}>
          <Icon className="w-5 h-5" style={{ color }} />
        </div>
        <span className="text-gray-500 text-sm">{label}</span>
      </div>
      <div className="text-gray-900 text-2xl font-bold">{value.toLocaleString()}</div>
    </div>
  );
}
