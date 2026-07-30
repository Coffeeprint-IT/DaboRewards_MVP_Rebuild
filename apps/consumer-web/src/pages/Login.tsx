import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router';
import { Phone, ArrowRight, Loader2, ChevronLeft, User, Gift, PartyPopper } from 'lucide-react';
import { PWAWrapper } from '../components/PWAWrapper';
import {
  sendOTP, verifyOTP, isNewUser, registerUser, signOut,
  getReferralInvite, formatRewardParts,
} from '@dabo/services';
import type { ReferralInvite } from '@dabo/services';
import { captureReferral, getStoredReferral, clearReferral } from '../lib/referralSession';
import { toTitleCase, buildFullName } from '../lib/name';

type Step = 'phone' | 'otp' | 'profile';

// ─── Malaysia phone normaliser ────────────────────────────────────────────────
// Accepts any of:  0123456789 | 123456789 | 60123456789 | +60123456789
// Returns E.164:  +60123456789
export function normalizeMYPhone(raw: string): string {
  let d = raw.replace(/\D/g, '');           // strip non-digits
  if (d.startsWith('60')) d = d.slice(2);   // 60xxx → xxx
  if (d.startsWith('0'))  d = d.slice(1);   // 0xxx  → xxx
  return `+60${d}`;
}

// Validates that the local part is 7–9 digits (covers MY mobile + landline)
function isValidMYLocal(local: string): boolean {
  // Malaysian mobile subscriber numbers (after +60, leading 0 dropped) are
  // 9 digits (most prefixes, e.g. 12 3456789) or 10 digits (e.g. 011 prefixes
  // like 11 56788765). Accept both.
  return /^\d{9,10}$/.test(local);
}

/**
 * Unified onboarding wizard backing BOTH /login and /register?ref=CODE.
 *
 * Steps live in component state — there are no cross-route navigations during
 * onboarding, so nothing (including the referral) can be lost between screens:
 *   Phone → OTP → (new user) Profile → Home
 *                 (returning)      → Home
 *
 * The referral code is captured to sessionStorage on mount and survives the
 * OTP step, refresh and the back button. It is forwarded to register_new_user
 * which atomically creates the user + referral record + credits both sides +
 * notifications + acquisition source, before we redirect to Home.
 */
export function Login() {
  const navigate       = useNavigate();
  const location       = useLocation();
  const [searchParams] = useSearchParams();

  // Where to go after a successful login. QRDeepLink passes returnTo='/q/:serial'
  // via navigation state when an unauthenticated user starts a claim. We persist
  // it to sessionStorage so it survives the multi-step OTP flow (and any reload),
  // and we ONLY honour QR deep links (so a sign-in from /account still opens Home).
  const RETURN_KEY = 'dabo_return_to';
  useEffect(() => {
    const fromState = (location.state as { returnTo?: string } | null)?.returnTo;
    if (fromState) sessionStorage.setItem(RETURN_KEY, fromState);
  }, [location.state]);

  function postLoginTarget(): string {
    const rt = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return rt && rt.startsWith('/q/') ? rt : '/';
  }

  const [step, setStep]       = useState<Step>('phone');
  const [local, setLocal]     = useState('');   // local part only
  const [otp, setOtp]         = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  // Set after OTP verification for a new user (needed by register_new_user).
  const [userId, setUserId]   = useState<string | null>(null);

  // Profile step fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName]   = useState('');
  const [dob, setDob]             = useState('');
  const [gender, setGender]       = useState<'male' | 'female' | 'prefer_not_to_say' | ''>('');
  const [email, setEmail]         = useState('');
  const [showErrors, setShowErrors] = useState(false);

  // Referral (persisted)
  const [refCode, setRefCode]   = useState<string | null>(null);
  const [invite, setInvite]     = useState<ReferralInvite | null>(null);

  const e164 = `+60${local.replace(/\D/g, '')}`;

  // ── Capture referral on mount (URL → sessionStorage → state) ────────────────
  useEffect(() => {
    const fromUrl = searchParams.get('ref');
    if (fromUrl) captureReferral(fromUrl);
    const stored = getStoredReferral();
    setRefCode(stored);
    if (stored) {
      getReferralInvite(stored)
        .then((inv) => { if (inv?.valid) setInvite(inv); })
        .catch(() => null);
    }
  }, [searchParams]);

  const refereeRewardText = invite
    ? formatRewardParts(invite.referee_points, invite.referee_tokens, invite.referee_tickets, invite.referee_stamps)
    : '';
  const showInvite = !!invite && invite.valid && invite.enabled;

  const handlePhoneChange = (raw: string) => {
    let cleaned = raw.replace(/\D/g, '');
    if (cleaned.startsWith('60') && cleaned.length > 9)  cleaned = cleaned.slice(2);
    if (cleaned.startsWith('0'))                          cleaned = cleaned.slice(1);
    setLocal(cleaned);
    setError('');
  };

  const handleSendOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isValidMYLocal(local)) {
      setError('Enter a valid Malaysian phone number (e.g. 12 3456789)');
      return;
    }
    setLoading(true);
    try {
      const result = await sendOTP(e164);
      if (result.error) throw result.error;
      setStep('otp');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send code');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!otp.trim()) return;
    setLoading(true);
    try {
      const result = await verifyOTP(e164, otp.trim());
      if (result.error || !result.user) throw result.error ?? new Error('Invalid code');

      const newUser = await isNewUser(result.user.id);
      if (newUser) {
        // Stay in the wizard — collect the profile inline (no route hop, no lost referral)
        setUserId(result.user.id);
        setStep('profile');
      } else {
        clearReferral();
        // Resume a pending QR claim if the user came from /q/:serial; otherwise
        // land on Home (a sign-in from a protected page like /account opens Home).
        navigate(postLoginTarget(), { replace: true });
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid code');
    } finally {
      setLoading(false);
    }
  };

  const firstErr  = firstName.trim() ? '' : 'First name is required';
  const lastErr   = lastName.trim()  ? '' : 'Last name is required';
  const dobErr    = dob              ? '' : 'Date of birth is required';
  const genderErr = gender           ? '' : 'Please select your gender';
  const profileValid = !firstErr && !lastErr && !dobErr && !genderErr;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileValid) { setShowErrors(true); return; }
    if (!userId) { setStep('phone'); return; }
    setLoading(true);
    setError('');
    try {
      const { error: regError } = await registerUser({
        userId,
        firstName:      toTitleCase(firstName),
        lastName:       toTitleCase(lastName),
        dateOfBirth:    dob || undefined,
        gender:         gender || undefined,
        email:          email.trim() || undefined,
        phone:          e164,
        referredByCode: refCode?.trim() || undefined,
      });
      if (regError) {
        setError(regError.message ?? 'Registration failed. Please try again.');
        return;
      }
      clearReferral();
      // New users resume a pending QR claim if present, else start on Home.
      navigate(postLoginTarget(), { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const fullNamePreview = buildFullName(firstName, lastName);

  // ── Shared "invited by" banner ──────────────────────────────────────────────
  const InviteBanner = showInvite ? (
    <div className="mx-6 mb-4 rounded-2xl border border-[#8215E8]/30 bg-gradient-to-r from-[#8215E8]/10 to-[#5B0EA6]/10 p-4">
      <div className="flex items-center gap-2 text-[#8215E8] font-semibold text-sm">
        <PartyPopper className="w-4 h-4" />
        <span>Invited by {toTitleCase(invite!.referrer_first_name ?? '')}</span>
        {invite!.referrer_phone_masked && (
          <span className="text-[#8215E8]/70 font-mono">({invite!.referrer_phone_masked})</span>
        )}
      </div>
      {refereeRewardText && (
        <p className="text-gray-600 text-xs mt-1">
          You'll receive <span className="font-semibold text-gray-800">{refereeRewardText}</span> when you join
        </p>
      )}
    </div>
  ) : null;

  return (
    <PWAWrapper>
      <div className="min-h-[100dvh] bg-gradient-to-br from-[#F3ECFF] to-[#FEFEFE] flex flex-col">
        {/* Back button */}
        <div className="px-4 pt-12">
          <button
            onClick={async () => {
              if (step === 'otp') { setStep('phone'); setOtp(''); setError(''); }
              else if (step === 'profile') {
                // User is Supabase-authenticated but has no users row yet.
                // Sign them out to prevent a ghost account, then go home.
                await signOut();
                navigate('/', { replace: true });
              } else {
                navigate('/');
              }
            }}
            className="flex items-center gap-1 text-gray-500 hover:text-gray-700 transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
            <span className="text-sm font-medium">Back</span>
          </button>
        </div>

        {/* Header */}
        <div className="p-6 pt-4 text-center">
          <div className={`w-20 h-20 mx-auto rounded-3xl flex items-center justify-center mb-5 shadow-lg ${
            step === 'profile'
              ? 'bg-gradient-to-br from-[#FEBF46] to-[#F59E0B]'
              : 'bg-gradient-to-br from-[#8215E8] to-[#5B0EA6]'
          }`}>
            {step === 'profile'
              ? <Gift className="w-10 h-10 text-white" />
              : <Phone className="w-10 h-10 text-white" />}
          </div>
          <h1 className="text-3xl font-bold text-gray-900">
            {step === 'profile' ? 'Welcome!' : 'DaboRewards'}
          </h1>
          <p className="text-gray-600 mt-2">
            {step === 'phone'   && 'Sign in or sign up to earn rewards'}
            {step === 'otp'     && 'Enter the code we sent you'}
            {step === 'profile' && 'Just a few details to finish'}
          </p>
        </div>

        {InviteBanner}

        {/* Card */}
        <div className="flex-1 px-6 flex flex-col">
          <div className="bg-white rounded-3xl p-8 shadow-xl border border-gray-100">

            {/* ── STEP 1: PHONE ───────────────────────────────────────────── */}
            {step === 'phone' && (
              <>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Enter your phone</h2>
                <p className="text-gray-500 text-sm mb-6">We'll send you a verification code</p>
                <form onSubmit={handleSendOTP} className="space-y-5">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">Phone Number</label>
                    <div className="flex rounded-2xl border border-gray-200 focus-within:ring-2 focus-within:ring-[#8215E8] overflow-hidden">
                      <span className="flex items-center px-4 bg-gray-50 border-r border-gray-200 text-gray-600 font-semibold text-lg select-none">+60</span>
                      <input
                        type="tel"
                        value={local}
                        onChange={(e) => handlePhoneChange(e.target.value)}
                        placeholder="12 3456789"
                        className="flex-1 px-4 py-3 focus:outline-none text-gray-900 text-lg bg-white"
                        required autoFocus inputMode="numeric" maxLength={10}
                      />
                    </div>
                    {local.length > 0 && (
                      <p className="text-xs text-gray-400 mt-1 pl-1">
                        Will send to: <span className="font-mono text-[#8215E8]">{e164}</span>
                      </p>
                    )}
                  </div>
                  {error && <p className="text-[#FC6868] text-sm">{error}</p>}
                  <button
                    type="submit"
                    disabled={loading || !isValidMYLocal(local)}
                    className="w-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white py-4 rounded-full font-bold text-lg flex items-center justify-center gap-2 shadow-lg disabled:opacity-60"
                  >
                    {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <><span>Send Code</span><ArrowRight className="w-5 h-5" /></>}
                  </button>
                </form>
              </>
            )}

            {/* ── STEP 2: OTP ─────────────────────────────────────────────── */}
            {step === 'otp' && (
              <>
                <button
                  onClick={() => { setStep('phone'); setOtp(''); setError(''); }}
                  className="flex items-center gap-1 text-gray-500 mb-4 text-sm"
                >
                  <ChevronLeft className="w-4 h-4" /> Change number
                </button>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Enter the code</h2>
                <p className="text-gray-500 text-sm mb-6">
                  Sent to <span className="font-mono font-semibold text-gray-700">{e164}</span>
                </p>
                <form onSubmit={handleVerifyOTP} className="space-y-5">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">Verification Code</label>
                    <input
                      type="text" inputMode="numeric" pattern="[0-9]*" maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      placeholder="000000"
                      className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8] text-gray-900 text-3xl tracking-[0.5em] text-center font-mono"
                      required autoFocus
                    />
                  </div>
                  {error && <p className="text-[#FC6868] text-sm">{error}</p>}
                  <button
                    type="submit" disabled={loading}
                    className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold text-lg flex items-center justify-center gap-2 shadow-lg disabled:opacity-60"
                    style={{ boxShadow: '0 8px 24px rgba(254, 191, 70, 0.4)' }}
                  >
                    {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Verify & Continue'}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleSendOTP(e as unknown as React.FormEvent)}
                    className="w-full text-[#8215E8] font-semibold text-sm"
                  >
                    Resend code
                  </button>
                </form>
              </>
            )}

            {/* ── STEP 3: PROFILE ─────────────────────────────────────────── */}
            {step === 'profile' && (
              <>
                <div className="bg-gradient-to-r from-[#8215E8]/10 to-[#5B0EA6]/10 border border-[#8215E8]/30 rounded-2xl p-4 text-center mb-6">
                  <p className="text-[#8215E8] font-semibold text-sm">
                    🎉 You'll get 1 free raffle ticket just for joining!
                  </p>
                </div>
                <h2 className="text-2xl font-bold text-gray-900 mb-6">Complete your profile</h2>
                <form onSubmit={handleRegister} className="space-y-5">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">First Name <span className="text-[#FC6868]">*</span></label>
                    <div className="relative">
                      <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <input
                        type="text"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        onBlur={() => setFirstName((v) => toTitleCase(v))}
                        placeholder="Adam Bin"
                        className={`w-full pl-12 pr-4 py-3 rounded-2xl border focus:outline-none focus:ring-2 focus:ring-[#8215E8] text-gray-900 ${showErrors && firstErr ? 'border-[#FC6868]' : 'border-gray-200'}`}
                        autoFocus
                      />
                    </div>
                    {showErrors && firstErr && <p className="text-[#FC6868] text-xs mt-1">{firstErr}</p>}
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">Last Name / Surname <span className="text-[#FC6868]">*</span></label>
                    <input
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      onBlur={() => setLastName((v) => toTitleCase(v))}
                      placeholder="Ali"
                      className={`w-full px-4 py-3 rounded-2xl border focus:outline-none focus:ring-2 focus:ring-[#8215E8] text-gray-900 ${showErrors && lastErr ? 'border-[#FC6868]' : 'border-gray-200'}`}
                    />
                    {showErrors && lastErr && <p className="text-[#FC6868] text-xs mt-1">{lastErr}</p>}
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">Full Name <span className="font-normal text-gray-400">(auto-generated)</span></label>
                    <input
                      type="text"
                      value={fullNamePreview}
                      readOnly tabIndex={-1}
                      placeholder="Adam Bin Ali"
                      className="w-full px-4 py-3 rounded-2xl border border-gray-200 bg-gray-100 text-gray-500 cursor-not-allowed focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">Date of Birth <span className="text-[#FC6868]">*</span></label>
                    <input
                      type="date"
                      value={dob}
                      max={new Date().toISOString().split('T')[0]}
                      onChange={(e) => setDob(e.target.value)}
                      className={`w-full px-4 py-3 rounded-2xl border focus:outline-none focus:ring-2 focus:ring-[#8215E8] text-gray-900 ${showErrors && dobErr ? 'border-[#FC6868]' : 'border-gray-200'}`}
                    />
                    {showErrors && dobErr && <p className="text-[#FC6868] text-xs mt-1">{dobErr}</p>}
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">Gender <span className="text-[#FC6868]">*</span></label>
                    <div className="grid grid-cols-3 gap-2">
                      {([['male', 'Male'], ['female', 'Female'], ['prefer_not_to_say', 'Rather not say']] as const).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setGender(value)}
                          className={`py-3 px-2 rounded-2xl border text-sm font-semibold transition-all ${gender === value ? 'border-[#8215E8] bg-[#8215E8]/10 text-[#8215E8]' : showErrors && genderErr ? 'border-[#FC6868] text-gray-700' : 'border-gray-200 text-gray-700'}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {showErrors && genderErr && <p className="text-[#FC6868] text-xs mt-1">{genderErr}</p>}
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      Email Address <span className="font-normal text-gray-400">(optional)</span>
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8] text-gray-900"
                    />
                  </div>

                  {/* Referral: read-only when arriving from a referral link */}
                  {refCode ? (
                    <div>
                      <label className="block text-sm font-semibold text-gray-700 mb-2">Referral Code</label>
                      <div className="w-full px-4 py-3 rounded-2xl border border-[#8215E8]/30 bg-[#8215E8]/5 text-[#8215E8] font-mono tracking-wider font-bold flex items-center justify-between">
                        <span>{refCode}</span>
                        {showInvite && <span className="text-xs font-sans font-normal text-[#8215E8]/70">Invited by {toTitleCase(invite!.referrer_first_name ?? '')}</span>}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-sm font-semibold text-gray-700 mb-2">
                        Referral Code <span className="font-normal text-gray-400">(optional)</span>
                      </label>
                      <input
                        type="text"
                        value={refCode ?? ''}
                        onChange={(e) => setRefCode(e.target.value.toUpperCase())}
                        placeholder="e.g. ABCD1234"
                        className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#8215E8] text-gray-900 font-mono tracking-wider"
                        maxLength={8}
                      />
                    </div>
                  )}

                  {error && <p className="text-[#FC6868] text-sm">{error}</p>}

                  <button
                    type="submit" disabled={loading}
                    className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold text-lg flex items-center justify-center gap-2 shadow-lg disabled:opacity-60"
                    style={{ boxShadow: '0 8px 24px rgba(254, 191, 70, 0.4)' }}
                  >
                    {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Create Account & Start Earning'}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-gray-500 py-8 px-6">
          By continuing you agree to our Terms & Privacy Policy
        </p>
      </div>
    </PWAWrapper>
  );
}
