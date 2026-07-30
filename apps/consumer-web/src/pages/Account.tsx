import { WalletCard } from '@dabo/ui';
import { User, History, Users, Globe, FileText, LogOut, ChevronRight, Edit2, X, Loader2, CheckCircle2, Camera, Lock, Star, HelpCircle, Zap } from 'lucide-react';
import { PWAWrapper } from '../components/PWAWrapper';
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { getWallet, getTiers, getReferralRewards, formatReferralReward, supabase } from '@dabo/services';
import type { Wallet, TierConfig, ReferralRewards } from '@dabo/services';
import { toTitleCase, buildFullName } from '../lib/name';
import { walletNavigate } from '../lib/walletNav';
import { useSectionScroll } from '../lib/useSectionScroll';
import { TIER_SOLID, metalSurface, MetalLayers, TIER_TEXT_SHADOW, tierProgressClass, tierProgressGlow } from '../lib/tierStyles';
import { isBadgeImage } from '../components/TierBadge';
import { FloatingGameButton } from '../components/FloatingGameButton';
import { FeedbackSheet } from '../components/FeedbackSheet';
import { MessageSquare } from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext';
import { LOCALES } from '../i18n/translations';

// Tier colour map + metallic finish come from the shared loyalty-tier system.
const TIER_BG = TIER_SOLID;
const TIER_RING: Record<string, string> = {
  rookie: 'border-gray-300', scout: 'border-[#7B1E3B]', captain: 'border-[#FEBF46]', elite: 'border-[#2A2A33]',
};
// Per-tier gradients for the profile badge pill. Each tier keeps its identity:
// rookie=gold, scout=coral/maroon, captain=gold, elite=premium black.
const TIER_PILL: Record<string, string> = {
  rookie:  'from-[#FFD89B] to-[#FCB045]', // soft warm cream → gold
  scout:   'from-[#7B1E3B] to-[#3E0A16]', // burgundy → deep maroon
  captain: 'from-[#FEC75A] to-[#F59E0B]', // warm gold
  elite:   'from-[#3A3A44] to-[#0C0C11]', // premium black
};
function findTier(stamps: number, tiers: TierConfig[]): TierConfig | null {
  if (!tiers.length) return null;
  for (let i = tiers.length - 1; i >= 0; i--) {
    if (stamps >= tiers[i].min_stamps) return tiers[i];
  }
  return tiers[0];
}
function findNextTier(stamps: number, tiers: TierConfig[]): TierConfig | null {
  for (const t of tiers) { if (stamps < t.min_stamps) return t; }
  return null;
}

interface UserProfile {
  full_name:     string;
  first_name:    string | null;
  last_name:     string | null;
  date_of_birth: string | null;
  address_line1: string | null;
  address_line2: string | null;
  postcode:      string | null;
  city:          string | null;
  state:         string | null;
  country:       string | null;
  phone:         string;
  email:         string | null;
  referral_code: string;
}

// Best-effort split of a legacy full_name into first / last on the first space.
// Used only as a fallback to preload the form for users registered before the
// profile fields existed (first_name / last_name still NULL in the DB).
function splitFullName(full: string | null | undefined): { first: string; last: string } {
  const name = (full ?? '').trim();
  if (!name) return { first: '', last: '' };
  const idx = name.indexOf(' ');
  if (idx === -1) return { first: name, last: '' };
  return { first: name.slice(0, idx), last: name.slice(idx + 1).trim() };
}

// Display name: prefer first + last, fall back to full_name for legacy users.
function displayName(p: UserProfile | null): string {
  if (!p) return '—';
  const combined = [p.first_name, p.last_name].filter(Boolean).join(' ').trim();
  return combined || p.full_name || '—';
}

export function Account() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { t, locale, setLocale } = useTranslation();
  const [profile, setProfile]   = useState<UserProfile | null>(null);
  const [wallet, setWallet]     = useState<Wallet | null>(null);
  const [tierList, setTierList] = useState<TierConfig[]>([]);
  const [isEditOpen, setEditOpen] = useState(false);
  const [editFirst, setEditFirst]   = useState('');
  const [editLast, setEditLast]     = useState('');
  const [editDob, setEditDob]       = useState('');
  const [editGender, setEditGender] = useState<'male' | 'female' | 'prefer_not_to_say' | ''>('');
  const [editEmail, setEditEmail]   = useState('');
  const [editLine1, setEditLine1]   = useState('');
  const [editLine2, setEditLine2]   = useState('');
  const [editPostcode, setEditPostcode] = useState('');
  const [editCity, setEditCity]     = useState('');
  const [editState, setEditState]   = useState('');
  const [editCountry, setEditCountry] = useState('Malaysia');
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving]     = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [referralRewards, setReferralRewards] = useState<ReferralRewards | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Deep-link scroll: /account?section=wallet focuses the Wallet Card section
  // (used by the post-QR-claim "View My Wallet" button). Re-runs once wallet loads.
  useSectionScroll([wallet]);

  useEffect(() => {
    if (!user) return;
    supabase.from('users')
      .select('full_name, first_name, last_name, date_of_birth, gender, address_line1, address_line2, postcode, city, state, country, phone, email, referral_code, avatar_url')
      .eq('id', user.id).single()
      .then(({ data }) => {
        if (data) {
          setProfile(data as UserProfile);
          // Preload form: prefer the dedicated columns, fall back to splitting
          // full_name for legacy users whose first/last are still NULL.
          const fallback = splitFullName(data.full_name);
          setEditFirst(data.first_name ?? fallback.first);
          setEditLast(data.last_name ?? fallback.last);
          setEditDob(data.date_of_birth ?? '');
          setEditGender((data as { gender?: string }).gender as typeof editGender ?? '');
          setEditEmail(data.email ?? '');
          setEditLine1(data.address_line1 ?? '');
          setEditLine2(data.address_line2 ?? '');
          setEditPostcode(data.postcode ?? '');
          setEditCity(data.city ?? '');
          setEditState(data.state ?? '');
          setEditCountry(data.country ?? 'Malaysia');
          setAvatarUrl((data as UserProfile & { avatar_url?: string }).avatar_url ?? null);
        }
      });
    getWallet(user.id).then(setWallet).catch(console.error);
    getTiers().then(setTierList).catch(() => null);
    getReferralRewards().then(setReferralRewards).catch(() => null);
  }, [user]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingAvatar(true);
    try {
      const ext  = file.name.split('.').pop() ?? 'jpg';
      const path = `avatars/${user.id}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from('user-avatars')
        .upload(path, file, { upsert: true, contentType: file.type });
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from('user-avatars').getPublicUrl(path);
      await supabase.from('users').update({ avatar_url: publicUrl }).eq('id', user.id);
      setAvatarUrl(publicUrl + '?t=' + Date.now()); // cache bust
      setAvatarPickerOpen(false);
    } catch (err) {
      console.error('Avatar upload failed:', err);
    } finally {
      setUploadingAvatar(false);
    }
  };

  // Bundled Dabo expression avatars (no upload needed).
  const EXPRESSION_AVATARS = ['/mascot/expr-1.png', '/mascot/expr-2.png', '/mascot/expr-3.png', '/mascot/expr-4.png', '/mascot/expr-5.png', '/mascot/expr-6.png'];

  const selectExpressionAvatar = async (path: string) => {
    if (!user) return;
    setAvatarUrl(path);
    setAvatarPickerOpen(false);
    try {
      await supabase.from('users').update({ avatar_url: path }).eq('id', user.id);
    } catch (err) {
      console.error('Avatar selection failed:', err);
    }
  };

  // ── Edit Profile validation ──────────────────────────────────────────────────
  const firstErr  = editFirst.trim() ? '' : 'First name is required';
  const lastErr   = editLast.trim()  ? '' : 'Last name is required';
  const dobErr    = editDob          ? '' : 'Date of birth is required';
  const genderErr = editGender       ? '' : 'Please select your gender';
  const isFormValid = !firstErr && !lastErr && !dobErr && !genderErr;

  const openEdit = () => { setShowErrors(false); setEditOpen(true); };

  const handleSave = async () => {
    if (!user || !profile) return;
    if (!isFormValid) { setShowErrors(true); return; }
    setSaving(true);
    // Normalise capitalisation so the DB stores canonical case ("Adam Bin Ali"),
    // keeping names consistent across admin, notifications, referrals, exports.
    const first = toTitleCase(editFirst);
    const last  = toTitleCase(editLast);
    // Keep full_name in sync for backwards compatibility with legacy code.
    const fullName = buildFullName(first, last);
    const update = {
      first_name:    first,
      last_name:     last,
      date_of_birth: editDob || null,
      gender:        editGender || null,
      address_line1: editLine1.trim() || null,
      address_line2: editLine2.trim() || null,
      postcode:      editPostcode.trim() || null,
      city:          editCity.trim() || null,
      state:         editState.trim() || null,
      country:       editCountry.trim() || null,
      email:         editEmail.trim() || null,
      full_name:     fullName,
    };
    const { error } = await supabase.from('users').update(update).eq('id', user.id);
    if (!error) {
      setProfile((p) => p ? { ...p, ...update } : p);
      setEditOpen(false);
    }
    setSaving(false);
  };

  const handleLogout = async () => { await signOut(); navigate('/login'); };

  // ── Tier derived from rolling 90-day qualifying stamps; lifetime shown separately ──
  const stamps         = wallet?.qualifyingStamps ?? 0;  // drives tier (last 90 days)
  const lifetimeStamps = wallet?.stamps ?? 0;            // all-time
  const currentTier = findTier(stamps, tierList);
  const nextTier    = findNextTier(stamps, tierList);
  const tierProgress = currentTier && nextTier
    ? Math.min(100, ((stamps - currentTier.min_stamps) / (nextTier.min_stamps - currentTier.min_stamps)) * 100)
    : 100;
  const tierLabel   = currentTier?.name ?? 'Rookie';
  const tierPill    = currentTier ? (TIER_PILL[currentTier.slug] ?? TIER_PILL.rookie) : TIER_PILL.rookie;

  // Show demo badge when VITE_DEMO_MODE=true (consumer-demo Vercel project)
  // or when the logged-in user is the demo account (+60139991122).
  const isDemoMode =
    import.meta.env.VITE_DEMO_MODE === 'true' ||
    profile?.phone === '+60139991122';
  const [showTnC, setShowTnC] = useState(false);
  const [showLang, setShowLang] = useState(false);

  return (
    <PWAWrapper>
    <div className="min-h-screen bg-[#F8F9FA] pb-24">
      {/* Header — branded gradient hero with the profile, consistent with Home.
          Rounded bottom corners + layered glows for a glossy, non-rigid look. */}
      <div className="relative overflow-hidden rounded-b-[28px] px-6 pt-12 pb-16 bg-gradient-to-br from-[#A24EF2] via-[#8215E8] to-[#5B0EA6]">
        <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(120% 85% at 8% -12%, rgba(255,255,255,0.28), rgba(255,255,255,0) 50%)' }} />
        <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(90% 70% at 100% 0%, rgba(206,110,244,0.35), rgba(206,110,244,0) 55%)' }} />
        <div className="absolute -top-12 -right-12 w-56 h-56 rounded-full bg-white/10 pointer-events-none" />
        <div className="absolute top-20 -left-12 w-40 h-40 rounded-full bg-[#FEBF46]/15 blur-2xl pointer-events-none" />
        {/* Hidden file input for avatar upload */}
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
        <div className="relative z-10 flex items-center gap-4">
          <div className="relative flex-shrink-0">
            <div className="w-20 h-20 rounded-full bg-white/15 ring-2 ring-white/50 flex items-center justify-center overflow-hidden">
              {avatarUrl
                ? <img src={avatarUrl} alt="avatar" className={`w-full h-full ${avatarUrl.includes('/mascot/expr-') ? 'object-contain p-1' : 'object-cover'}`} />
                : <User className="w-10 h-10 text-white" />
              }
            </div>
            <button
              onClick={() => setAvatarPickerOpen(true)}
              disabled={uploadingAvatar}
              className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-white border border-gray-200 flex items-center justify-center shadow-sm"
            >
              {uploadingAvatar ? <Loader2 className="w-3.5 h-3.5 text-[#8215E8] animate-spin" /> : <Camera className="w-3.5 h-3.5 text-gray-600" />}
            </button>
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-white text-2xl font-extrabold truncate drop-shadow-sm">{displayName(profile)}</h1>
            <p className="text-white/80 text-sm mt-0.5 truncate">{profile?.phone ?? user?.phone ?? ''}</p>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <button onClick={() => navigate('/tier')} className="bg-white/20 text-white px-3 py-1 rounded-full text-xs font-bold active:scale-95 transition-transform backdrop-blur-sm">
                {tierLabel}
              </button>
              {isDemoMode && (
                <span className="bg-[#FEBF46] text-[#5B0EA6] px-3 py-1 rounded-full text-xs font-bold tracking-wide">
                  {t('editProfile.demoAccount')}
                </span>
              )}
            </div>
          </div>
          <button onClick={openEdit} aria-label={t('editProfile.title')} className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-[#8215E8] font-semibold text-xs shadow-md hover:bg-white/90 active:scale-95 transition flex-shrink-0">
            <Edit2 className="w-4 h-4" />
            {t('editProfile.edit')}
          </button>
        </div>
      </div>

      {/* Referral strip — overlaps the hero (consistent with the Home wallet card) */}
      <div className="relative z-20 px-6 -mt-9 mb-6">
        <button
          onClick={() => navigate('/referral')}
          className="w-full flex items-center gap-3 rounded-3xl bg-white p-4 text-left active:opacity-80 transition-opacity"
          style={{ boxShadow: '0 10px 28px rgba(91,14,166,0.12)' }}
        >
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center flex-shrink-0">
            <Users className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-gray-900 font-bold text-sm">{t('account.referral')}</p>
            <p className="text-gray-500 text-xs mt-0.5 truncate">{t('home.inviteSub', { reward: formatReferralReward(referralRewards) || '100 points' })}</p>
          </div>
          <ChevronRight className="w-5 h-5 text-[#8215E8] flex-shrink-0" />
        </button>
      </div>

      {/* Edit Modal */}
      {isEditOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 px-6">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-gray-900 text-xl font-bold">{t('editProfile.title')}</h2>
              <button onClick={() => setEditOpen(false)} className="p-2 rounded-full hover:bg-gray-100"><X className="w-5 h-5 text-gray-600" /></button>
            </div>
            <div className="space-y-4 mb-6 max-h-[60vh] overflow-y-auto">
              <div>
                <label className="block text-gray-600 text-sm mb-2">{t('editProfile.firstName')} <span className="text-[#FC6868]">*</span></label>
                <input
                  value={editFirst}
                  onChange={(e) => setEditFirst(e.target.value)}
                  onBlur={() => setEditFirst((v) => toTitleCase(v))}
                  placeholder="Adam Bin"
                  className={`w-full px-4 py-3 rounded-2xl bg-gray-50 border text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 ${showErrors && firstErr ? 'border-[#FC6868]' : 'border-gray-200'}`}
                />
                {showErrors && firstErr && <p className="text-[#FC6868] text-xs mt-1">{firstErr}</p>}
              </div>
              <div>
                <label className="block text-gray-600 text-sm mb-2">{t('editProfile.lastName')} <span className="text-[#FC6868]">*</span></label>
                <input
                  value={editLast}
                  onChange={(e) => setEditLast(e.target.value)}
                  onBlur={() => setEditLast((v) => toTitleCase(v))}
                  placeholder="Ali"
                  className={`w-full px-4 py-3 rounded-2xl bg-gray-50 border text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 ${showErrors && lastErr ? 'border-[#FC6868]' : 'border-gray-200'}`}
                />
                {showErrors && lastErr && <p className="text-[#FC6868] text-xs mt-1">{lastErr}</p>}
              </div>
              <div>
                <label className="block text-gray-600 text-sm mb-2">{t('editProfile.fullName')} <span className="font-normal text-gray-400">({t('editProfile.autoGenerated')})</span></label>
                <input
                  value={buildFullName(editFirst, editLast)}
                  readOnly
                  tabIndex={-1}
                  placeholder="Adam Bin Ali"
                  className="w-full px-4 py-3 rounded-2xl bg-gray-100 border border-gray-200 text-gray-500 cursor-not-allowed focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-gray-600 text-sm mb-2">{t('editProfile.dob')} <span className="text-[#FC6868]">*</span></label>
                <input
                  type="date"
                  value={editDob}
                  max={new Date().toISOString().split('T')[0]}
                  onChange={(e) => setEditDob(e.target.value)}
                  className={`w-full px-4 py-3 rounded-2xl bg-gray-50 border text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 ${showErrors && dobErr ? 'border-[#FC6868]' : 'border-gray-200'}`}
                />
                {showErrors && dobErr && <p className="text-[#FC6868] text-xs mt-1">{dobErr}</p>}
              </div>
              <div>
                <label className="block text-gray-600 text-sm mb-2">{t('editProfile.gender')} <span className="text-[#FC6868]">*</span></label>
                <div className="grid grid-cols-3 gap-2">
                  {([['male', t('editProfile.male')], ['female', t('editProfile.female')], ['prefer_not_to_say', t('editProfile.preferNotToSay')]] as const).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setEditGender(value)}
                      className={`py-3 px-2 rounded-2xl border text-sm font-semibold transition-all ${editGender === value ? 'border-[#8215E8] bg-[#8215E8]/10 text-[#8215E8]' : showErrors && genderErr ? 'border-[#FC6868] text-gray-700' : 'border-gray-200 text-gray-700'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {showErrors && genderErr && <p className="text-[#FC6868] text-xs mt-1">{genderErr}</p>}
              </div>
              <div>
                <label className="block text-gray-600 text-sm mb-2">{t('editProfile.email')}</label>
                <input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} placeholder={t('editProfile.optional')} className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
              </div>
              <div className="pt-2 border-t border-gray-100">
                <p className="text-gray-500 text-xs font-semibold uppercase tracking-wide mb-3">{t('editProfile.address')} <span className="font-normal normal-case">({t('editProfile.optional').toLowerCase()})</span></p>
                <div className="space-y-3">
                  <input value={editLine1} onChange={(e) => setEditLine1(e.target.value)} placeholder={t('editProfile.line1')} className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
                  <input value={editLine2} onChange={(e) => setEditLine2(e.target.value)} placeholder={t('editProfile.line2')} className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
                  <div className="grid grid-cols-2 gap-3">
                    <input value={editPostcode} onChange={(e) => setEditPostcode(e.target.value)} placeholder={t('editProfile.postcode')} className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
                    <input value={editCity} onChange={(e) => setEditCity(e.target.value)} placeholder={t('editProfile.city')} className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input value={editState} onChange={(e) => setEditState(e.target.value)} placeholder={t('editProfile.state')} className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
                    <input value={editCountry} onChange={(e) => setEditCountry(e.target.value)} placeholder={t('editProfile.country')} className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50" />
                  </div>
                </div>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setEditOpen(false)} className="flex-1 py-3 rounded-full bg-gray-100 text-gray-900 font-semibold">{t('editProfile.cancel')}</button>
              <button onClick={handleSave} disabled={saving || (showErrors && !isFormValid)} className="flex-1 py-3 rounded-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : t('editProfile.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Balances — shared WalletCard (matches Home). id=wallet is the scroll
          target for the post-QR-claim "View My Wallet" deep link. */}
      <div id="wallet" className="px-6 mb-6 scroll-mt-4">
        <h2 className="text-gray-900 text-lg font-bold mb-3">{t('account.yourBalances')}</h2>
        <div className="grid grid-cols-4 gap-2">
          <button onClick={() => walletNavigate(navigate, 'points')} className="text-left w-full">
            <WalletCard type="points"  value={wallet?.points  ?? 0} size="compact" label={t('wallet.points')} />
          </button>
          <button onClick={() => walletNavigate(navigate, 'tokens')} className="text-left w-full">
            <WalletCard type="tokens"  value={wallet?.tokens  ?? 0} size="compact" label={t('wallet.tokens')} />
          </button>
          <button onClick={() => walletNavigate(navigate, 'tickets')} className="text-left w-full">
            <WalletCard type="tickets" value={wallet?.tickets ?? 0} size="compact" label={t('wallet.tickets')} />
          </button>
          <button onClick={() => walletNavigate(navigate, 'stamps')} className="text-left w-full">
            <WalletCard type="stamps"  value={wallet?.stamps  ?? 0} size="compact" label={t('wallet.stamps')} />
          </button>
        </div>
      </div>

      {/* Loyalty Tier (Your Stats removed — tier card already shows this) */}
      <div className="px-6 mb-8">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-gray-900 text-lg font-bold">{t('account.loyaltyTier')}</h2>
          <button onClick={() => navigate('/tier')} className="text-[#8215E8] text-sm font-semibold flex items-center gap-1">
            {t('account.details')} <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        {/* Premium metallic tier card (matches the Home hero tier card) */}
        <button onClick={() => navigate('/tier')} className="block w-full text-left">
          <div className="relative rounded-3xl overflow-hidden p-5" style={metalSurface(currentTier?.slug)}>
            <MetalLayers />
            <div className="relative" style={TIER_TEXT_SHADOW}>
              <div className="flex items-center gap-4">
                <div className="flex-shrink-0 -my-1">
                  {currentTier && (isBadgeImage(currentTier.icon)
                    ? <img src={currentTier.icon} alt="" loading="lazy" className="w-[88px] h-[88px] object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.4)]" />
                    : <span className="text-6xl drop-shadow">{currentTier?.icon}</span>)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-white/75 text-[10px] font-bold uppercase tracking-wider">{t('account.currentTier')}</p>
                      <p className="text-white text-3xl font-extrabold leading-tight truncate">{tierLabel}</p>
                    </div>
                    {currentTier && (
                      <span className="flex items-center gap-1 bg-black/25 text-[#FFE08A] text-[11px] font-bold px-2.5 py-1 rounded-full flex-shrink-0">
                        <Zap className="w-3 h-3" /> ×{currentTier.token_multiplier} {t('wallet.tokens').toLowerCase()}
                      </span>
                    )}
                  </div>
                  <p className="text-white/85 text-xs font-medium mt-1">{stamps} {stamps !== 1 ? t('account.stamps') : t('account.stamp')}</p>
                </div>
              </div>

              {currentTier && nextTier ? (
                <div className="mt-4">
                  <div className="flex items-center justify-between text-white/85 text-[11px] font-semibold mb-1.5">
                    <span>{currentTier.name}</span>
                    <span>{nextTier.name} · {nextTier.min_stamps}</span>
                  </div>
                  <div className="h-2 rounded-full bg-black/25 overflow-hidden">
                    <div className={`h-full rounded-full bg-gradient-to-r ${tierProgressClass(currentTier?.slug)} transition-all duration-700`} style={{ width: `${tierProgress}%`, boxShadow: tierProgressGlow(currentTier?.slug) }} />
                  </div>
                  <p className="text-white/80 text-[11px] mt-1.5 text-right">
                    {nextTier.min_stamps - stamps} more stamp{nextTier.min_stamps - stamps !== 1 ? 's' : ''} to {nextTier.name}
                  </p>
                </div>
              ) : currentTier && !nextTier ? (
                <div className="flex items-center gap-2 text-[#FFE08A] mt-4">
                  <Star className="w-4 h-4" />
                  <span className="text-sm font-semibold">{t('tier.maxReached')}</span>
                </div>
              ) : null}
            </div>
          </div>
        </button>

        {/* Tier journey — mini badges below the card */}
        {tierList.length > 0 && (
          <div className="grid grid-cols-4 gap-2 mt-3">
            {tierList.map((tier) => {
              const isActive  = currentTier?.slug === tier.slug;
              const isReached = stamps >= tier.min_stamps;
              const tBg = TIER_BG[tier.slug] ?? 'from-gray-400 to-gray-500';
              const tRing = TIER_RING[tier.slug] ?? 'border-gray-300';
              return (
                <button key={tier.id} onClick={() => navigate('/tier')}
                  className={`flex flex-col items-center p-2.5 rounded-2xl border-2 transition-all active:scale-95 ${
                    isActive ? `bg-gradient-to-br ${tBg} ${tRing} shadow-md` :
                    isReached ? `${tRing} border-opacity-60 bg-white` : 'border-gray-100 bg-white'
                  }`}>
                  {isBadgeImage(tier.icon)
                    ? <img src={tier.icon} alt="" loading="lazy" className={`w-8 h-8 object-contain mb-1 ${!isReached && !isActive ? 'opacity-40 grayscale' : ''}`} />
                    : <span className="text-lg mb-1">{tier.icon}</span>}
                  <span className={`text-[11px] font-bold ${isActive ? 'text-white' : isReached ? 'text-gray-700' : 'text-gray-400'}`}>{tier.name}</span>
                  <span className={`text-[10px] mt-0.5 flex items-center gap-0.5 ${isActive ? 'text-white/80' : 'text-gray-400'}`}>
                    {!isReached && <Lock className="w-2.5 h-2.5" />}{tier.min_stamps}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Menu Items */}
      <div className="px-6 mb-8">
        <div className="rounded-2xl bg-white border border-gray-200 overflow-hidden">
          <MenuItem icon={History}  label={t('account.transactionHistory')} onClick={() => navigate('/transactions')} />
          <MenuItem icon={HelpCircle} label={t('account.howItWorks')} onClick={() => navigate('/how-it-works-guide')} />
          <MenuItem icon={Globe}    label={t('account.language')}           value={LOCALES.find((l) => l.code === locale)?.native} onClick={() => setShowLang(true)} />
          <MenuItem icon={FileText} label={t('account.terms')}              onClick={() => setShowTnC(true)} />
          <MenuItem icon={MessageSquare} label={t('account.feedback')}      onClick={() => setShowFeedback(true)} />
        </div>
      </div>

      {/* Language selector */}
      {showLang && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-end justify-center" onClick={() => setShowLang(false)}>
          <div
            className="bg-white rounded-t-3xl w-full max-w-lg px-6 pt-6"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 88px)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-gray-900 text-lg font-bold">{t('language.choose')}</h2>
              <button onClick={() => setShowLang(false)} className="p-2 rounded-full hover:bg-gray-100"><X className="w-5 h-5 text-gray-600" /></button>
            </div>
            <div className="space-y-2">
              {LOCALES.map((l) => (
                <button
                  key={l.code}
                  onClick={() => { setLocale(l.code); setShowLang(false); }}
                  className={`w-full flex items-center justify-between p-4 rounded-2xl border transition-colors ${
                    locale === l.code ? 'border-[#8215E8] bg-[#8215E8]/5' : 'border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <span className="text-gray-900 font-semibold">{l.native}</span>
                  {locale === l.code && <CheckCircle2 className="w-5 h-5 text-[#8215E8]" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* T&C Modal */}
      {showTnC && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center">
          <div className="bg-white rounded-t-3xl w-full max-w-lg max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h2 className="text-gray-900 text-xl font-bold">Terms & Conditions</h2>
              <button onClick={() => setShowTnC(false)} className="p-2 rounded-full hover:bg-gray-100"><X className="w-5 h-5 text-gray-600" /></button>
            </div>
            <div className="overflow-y-auto p-6 text-sm text-gray-700 space-y-4">
              <p className="font-semibold text-gray-900">DaboRewards Loyalty Program – Terms & Conditions</p>
              <p>By participating in the DaboRewards loyalty program, you agree to these terms. DaboRewards reserves the right to modify, suspend, or terminate the program at any time.</p>
              <p className="font-semibold">Points & Tokens</p>
              <p>Points, tokens, tickets, and stamps are non-transferable and have no cash value. Balances may expire after 12 months of account inactivity. DaboRewards reserves the right to adjust balances in case of fraud or system errors.</p>
              <p className="font-semibold">QR Code Scanning</p>
              <p>Each QR code may only be redeemed once. Fraudulent scanning or sharing of QR codes will result in account suspension. DaboRewards is not responsible for lost or damaged QR codes.</p>
              <p className="font-semibold">Campaigns & Prizes</p>
              <p>Campaign entry is subject to availability. Prize winners will be selected by random draw and notified via the app. Prizes are non-transferable and cannot be exchanged for cash.</p>
              <p className="font-semibold">Privacy</p>
              <p>Your personal data is collected and processed in accordance with Malaysian Personal Data Protection Act (PDPA) 2010. Location data is collected only with your consent for reward verification purposes.</p>
              <p className="font-semibold">Contact</p>
              <p>For queries, contact support@daborewards.com</p>
              <p className="text-gray-400 text-xs">Last updated: May 2026. Effective immediately.</p>
            </div>
            <div className="p-6 border-t border-gray-100">
              <button onClick={() => setShowTnC(false)} className="w-full py-3 rounded-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold">{t('common.close')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Logout */}
      <div className="px-6">
        <button onClick={handleLogout} className="w-full flex items-center justify-center gap-2 py-4 rounded-full bg-[#FC6868]/10 border border-[#FC6868]/30 text-[#FC6868] font-semibold">
          <LogOut className="w-5 h-5" />
          Logout
        </button>
      </div>

      {/* Brand footer */}
      <div className="flex flex-col items-center gap-2 pt-10 pb-10">
        <img src="/daborewards-logo.svg" alt="DaboRewards" className="h-12 w-auto" />
        <p className="text-gray-400 text-xs mt-1">DaboRewards v1.0.0</p>
        <p className="text-gray-400 text-xs">© 2026 DaboRewards. All rights reserved.</p>
      </div>
    </div>

    {/* Avatar picker — choose a Dabo expression or upload from gallery */}
    {avatarPickerOpen && (
      <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50" onClick={() => setAvatarPickerOpen(false)}>
        <div onClick={(e) => e.stopPropagation()} className="w-full md:max-w-lg bg-white rounded-t-3xl shadow-2xl p-6 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] animate-[slideUp_0.25s_ease-out]">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-gray-900 text-lg font-bold">{t('account.chooseAvatar')}</h3>
            <button onClick={() => setAvatarPickerOpen(false)} className="p-2 rounded-full hover:bg-gray-100"><X className="w-5 h-5 text-gray-500" /></button>
          </div>
          <div className="grid grid-cols-3 gap-3 mb-4">
            {EXPRESSION_AVATARS.map((src) => {
              const selected = avatarUrl === src;
              return (
                <button key={src} onClick={() => selectExpressionAvatar(src)}
                  className={`aspect-square rounded-2xl overflow-hidden bg-gradient-to-br from-[#F3ECFF] to-[#EADBFF] flex items-center justify-center ring-2 transition-all active:scale-95 ${selected ? 'ring-[#8215E8]' : 'ring-transparent'}`}>
                  <img src={src} alt="" className="w-full h-full object-contain p-1.5" />
                </button>
              );
            })}
          </div>
          <button onClick={() => fileInputRef.current?.click()} disabled={uploadingAvatar}
            className="w-full py-3.5 rounded-full bg-gray-100 text-gray-900 font-semibold flex items-center justify-center gap-2">
            {uploadingAvatar ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />} {t('account.uploadPhoto')}
          </button>
        </div>
      </div>
    )}

    {showFeedback && <FeedbackSheet onClose={() => setShowFeedback(false)} />}

    <FloatingGameButton />
    </PWAWrapper>
  );
}

function MenuItem({ icon: Icon, label, value, badge, onClick }: { icon: React.ElementType; label: string; value?: string; badge?: string; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="w-full flex items-center justify-between p-4 border-b border-gray-100 last:border-b-0 hover:bg-gray-50 transition-colors">
      <div className="flex items-center gap-3">
        <Icon className="w-5 h-5 text-gray-600" />
        <span className="text-gray-900 font-semibold">{label}</span>
        {badge && <span className="bg-[#4ADE80]/20 text-[#4ADE80] px-2 py-0.5 rounded-full text-xs font-semibold">{badge}</span>}
      </div>
      <div className="flex items-center gap-2">
        {value && <span className="text-gray-600 text-sm">{value}</span>}
        <ChevronRight className="w-5 h-5 text-gray-400" />
      </div>
    </button>
  );
}
