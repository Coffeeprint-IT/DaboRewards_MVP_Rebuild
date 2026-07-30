/**
 * QR Deep Link — /q/:serial
 *
 * Flow:
 *   1. Serial extracted from URL (/q/DABO-000001)
 *   2. User enters PIN  →  previewQR (anon OK)
 *   3. Reward preview shown
 *   4a. If user is logged in   →  "Claim Reward" button  →  claimQR  →  success
 *   4b. If not logged in       →  save pending claim to sessionStorage
 *                              →  navigate('/login', { state: { returnTo } })
 *                              →  after login redirect back here
 *                              →  auto-restore from sessionStorage  →  claim
 */

import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router';
import {
  KeyRound, Zap, Stamp, Ticket, Coins, CheckCircle2, XCircle,
  Loader2, ArrowLeft, QrCode, LogIn,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../i18n/LanguageContext';
import { normalizeQRCode } from '@dabo/utils';
import { previewQR, claimQR } from '@dabo/services';
import { captureLocation, refineLocationWithMerchant, recordScanHistory } from '@dabo/services';
import { MerchantGameSheet } from '../components/MerchantGameSheet';
import type { QRPreviewResult } from '@dabo/services';

// ─── Session-storage key for the pending claim ────────────────────────────────

const PENDING_KEY = 'dabo_pending_claim';

interface PendingClaim {
  serial:  string;
  pin:     string;
  preview: QRPreviewResult;
}

function savePending(p: PendingClaim) {
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(p));
}
function loadPending(serial: string): PendingClaim | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingClaim;
    // Only restore if it's for this same serial
    return p.serial === serial ? p : null;
  } catch {
    return null;
  }
}
function clearPending() {
  sessionStorage.removeItem(PENDING_KEY);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatLockTime(iso: string | null): string {
  if (!iso) return '';
  const mins = Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 60000));
  return mins > 0 ? `${mins} min${mins > 1 ? 's' : ''}` : 'soon';
}

type Step = 'pin' | 'preview' | 'claiming' | 'claimed' | 'error';

interface ErrorInfo { title: string; message: string; canRetry: boolean; }

// ─── Component ────────────────────────────────────────────────────────────────

export function QRDeepLink() {
  const { t } = useTranslation();
  const { serial }  = useParams<{ serial: string }>();
  const navigate    = useNavigate();
  const { user }    = useAuth();

  const [step,        setStep]        = useState<Step>('pin');
  const [pin,         setPin]         = useState('');
  const [preview,     setPreview]     = useState<QRPreviewResult | null>(null);
  const [claimResult, setClaimResult] = useState<{ tokens: number; stamps: number } | null>(null);
  const [gameOverlay, setGameOverlay] = useState<{ merchantId: string; qrSerial: string } | null>(null);
  const [errorInfo,   setErrorInfo]   = useState<ErrorInfo | null>(null);
  const [loading,     setLoading]     = useState(false);

  // normalizeQRCode handles: full HTTPS URL, /q/... path, numeric-only, full DABO-XXXX-XXXX serial
  const qrSerial = normalizeQRCode(serial ?? '') ?? (serial ?? '').toUpperCase();

  // ── Restore pending claim after login ──────────────────────────────────────
  useEffect(() => {
    if (!user || !qrSerial) return;

    const pending = loadPending(qrSerial);
    if (pending) {
      clearPending();
      setPin(pending.pin);
      setPreview(pending.preview);
      setStep('preview');
    }
  }, [user, qrSerial]);

  // ── PIN submit → previewQR ─────────────────────────────────────────────────
  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim() || pin.length !== 6) return;
    setLoading(true);
    try {
      const result = await previewQR(qrSerial, pin);
      if (result.result === 'success') {
        setPreview(result);
        setStep('preview');
      } else {
        handlePreviewError(result);
      }
    } catch {
      setErrorInfo({ title: t('qr.connError'), message: t('qr.couldNotReach'), canRetry: true });
      setStep('error');
    } finally {
      setLoading(false);
    }
  };

  const handlePreviewError = (r: QRPreviewResult) => {
    if (r.result === 'locked') {
      setErrorInfo({ title: t('qr.locked'), message: `Too many wrong attempts. Try again in ${formatLockTime(r.locked_until)}.`, canRetry: false });
    } else if (r.result === 'wrong_pin') {
      setErrorInfo({ title: t('qr.wrongPin'), message: `Incorrect PIN. ${r.attempts_remaining ?? '?'} attempt${(r.attempts_remaining ?? 0) !== 1 ? 's' : ''} remaining.`, canRetry: true });
    } else if (r.result === 'already_used') {
      setErrorInfo({ title: t('qr.alreadyRedeemed'), message: t('qr.alreadyClaimedMsg'), canRetry: false });
    } else if (r.result === 'not_found' || r.result === 'inactive') {
      setErrorInfo({ title: t('qr.notFound'), message: t('qrflow.notExistInactive'), canRetry: false });
    } else {
      setErrorInfo({ title: t('qr.error'), message: t('qr.somethingWrong'), canRetry: true });
    }
    setStep('error');
  };

  // ── Claim — if not logged in, redirect to login first ─────────────────────
  const handleClaim = async () => {
    if (!preview || preview.result !== 'success') return;

    if (!user) {
      // Save state so we can restore after login
      savePending({ serial: qrSerial, pin, preview });
      navigate('/login', { state: { returnTo: `/q/${qrSerial}` } });
      return;
    }

    setStep('claiming');
    try {
      const result = await claimQR(user.id, qrSerial, pin);
      if (result.result === 'success') {
        const tokensEarned = result.tokens_earned ?? 0;
        const stampsEarned = result.stamps_earned ?? 0;
        setClaimResult({ tokens: tokensEarned, stamps: stampsEarned });
        if (preview.merchant_id) setGameOverlay({ merchantId: preview.merchant_id, qrSerial: qrSerial });
        setStep('claimed');

        // Fire-and-forget: location + scan history
        void (async () => {
          try {
            const raw = await captureLocation();
            const loc = await refineLocationWithMerchant(raw, preview.merchant_id);
            const locationSource =
              loc.source === 'none' && (preview.merchant_id || preview.merchant_name)
                ? 'merchant_only'
                : loc.source;
            await recordScanHistory({
              user_id:              user.id,
              qr_serial:            qrSerial,
              merchant_id:          preview.merchant_id   ?? null,
              merchant_name:        preview.merchant_name ?? null,
              campaign_id:          preview.campaign_id   ?? null,
              campaign_title:       preview.campaign_title ?? null,
              token_reward:         tokensEarned,
              stamp_reward:         stampsEarned,
              location_source:      locationSource,
              lat:                  loc.lat      ?? null,
              lng:                  loc.lng      ?? null,
              accuracy:             loc.accuracy ?? null,
              city:                 loc.city     ?? null,
              state:                loc.state    ?? null,
              country:              loc.country  ?? null,
              location_captured_at: loc.captured_at,
            });
          } catch { /* silent */ }
        })();
      } else {
        handlePreviewError(result as unknown as QRPreviewResult);
      }
    } catch {
      setErrorInfo({ title: t('qr.claimFailed'), message: t('qr.couldNotClaim'), canRetry: true });
      setStep('error');
    }
  };

  // ─── PIN Entry step ──────────────────────────────────────────────────────

  if (step === 'pin') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#F3ECFF] to-[#FEFEFE] flex flex-col">
        {/* Navbar */}
        <nav className="flex items-center justify-between p-5">
          <button onClick={() => navigate('/')} className="flex items-center gap-1.5 text-gray-500 text-sm">
            <ArrowLeft className="w-4 h-4" /> Home
          </button>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center">
              <QrCode className="w-4 h-4 text-white" />
            </div>
            <span className="text-gray-900 font-bold text-sm">{t('qr.brand')}</span>
          </div>
        </nav>

        <div className="flex-1 flex flex-col items-center justify-center px-6">
          <div className="w-full max-w-md">
            {/* QR serial display */}
            <div className="text-center mb-8">
              <div className="w-16 h-16 rounded-2xl bg-[#8215E8]/10 flex items-center justify-center mx-auto mb-4">
                <KeyRound className="w-8 h-8 text-[#8215E8]" />
              </div>
              <h1 className="text-gray-900 text-2xl font-bold">{t('qr.enterPin')}</h1>
              <p className="text-gray-500 mt-2 text-sm">{t('qrflow.scratchFoil')}</p>
              <div className="mt-3 inline-flex items-center gap-2 bg-white border border-gray-200 rounded-2xl px-4 py-2">
                <QrCode className="w-4 h-4 text-[#8215E8]" />
                <span className="font-mono text-gray-700 text-sm">{qrSerial}</span>
              </div>
            </div>

            <div className="bg-white rounded-3xl p-8 shadow-xl border border-gray-100">
              <form onSubmit={handlePinSubmit} className="space-y-5">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">{t('qrflow.pinLabel')}</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-full py-4 rounded-2xl border border-gray-200 text-gray-900 text-3xl tracking-[0.5em] text-center font-mono focus:outline-none focus:ring-2 focus:ring-[#8215E8]"
                    required
                    autoFocus
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading || pin.length !== 6}
                  className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold text-lg flex items-center justify-center gap-2 disabled:opacity-60"
                  style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : t('qr.checkPin')}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ─── Preview step ────────────────────────────────────────────────────────

  if (step === 'preview' && preview) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center px-6">
        <div className="w-full max-w-md">
          {/* Success icon */}
          <div className="flex justify-center mb-8">
            <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#4ADE80] to-[#22C55E] flex items-center justify-center" style={{ boxShadow: '0 8px 32px rgba(74,222,128,0.4)' }}>
              <CheckCircle2 className="w-12 h-12 text-white" />
            </div>
          </div>
          <h1 className="text-gray-900 text-2xl font-bold text-center mb-2">{t('qr.validTitle')}</h1>
          <p className="text-gray-600 text-center mb-2">{t('qr.youllEarn')}</p>
          <p className="text-gray-400 text-center text-sm mb-8 font-mono">{qrSerial}</p>

          {/* Reward preview card */}
          <div className="rounded-3xl bg-white border border-gray-200 p-6 mb-5">
            <div className="space-y-4">
              {(preview.token_reward ?? 0) > 0 && (
                <div className="flex items-center justify-between p-4 rounded-2xl bg-[#8215E8]/10 border border-[#8215E8]/30">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#8215E8]/20 flex items-center justify-center"><Zap className="w-5 h-5 text-[#8215E8]" /></div>
                    <span className="text-gray-900 font-semibold">Token{preview.token_reward !== 1 ? 's' : ''}</span>
                  </div>
                  <span className="text-[#8215E8] text-xl font-bold">+{preview.token_reward}</span>
                </div>
              )}
              {(preview.stamp_reward ?? 0) > 0 && (
                <div className="flex items-center justify-between p-4 rounded-2xl bg-[#52B4F7]/10 border border-[#52B4F7]/30">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#52B4F7]/20 flex items-center justify-center"><Stamp className="w-5 h-5 text-[#52B4F7]" /></div>
                    <span className="text-gray-900 font-semibold">Stamp{preview.stamp_reward !== 1 ? 's' : ''}</span>
                  </div>
                  <span className="text-[#52B4F7] text-xl font-bold">+{preview.stamp_reward}</span>
                </div>
              )}
              {(preview.points_reward ?? 0) > 0 && (
                <div className="flex items-center justify-between p-4 rounded-2xl bg-[#16A34A]/10 border border-[#16A34A]/30">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#16A34A]/15 flex items-center justify-center"><Coins className="w-5 h-5 text-[#16A34A]" /></div>
                    <span className="text-gray-900 font-semibold">Point{(preview.points_reward ?? 0) !== 1 ? 's' : ''}</span>
                  </div>
                  <span className="text-[#16A34A] text-xl font-bold">+{preview.points_reward}</span>
                </div>
              )}
              {preview.campaign_title ? (
                <div className="flex items-center justify-between p-4 rounded-2xl bg-[#FC6868]/10 border border-[#FC6868]/30">
                  <div className="flex items-center">
                    <div className="w-10 h-10 rounded-xl bg-[#FC6868]/20 flex items-center justify-center mr-3"><Ticket className="w-5 h-5 text-[#FC6868]" /></div>
                    <div>
                      <p className="text-gray-900 font-semibold text-sm">{t('qr.campaignEntry')}</p>
                      <p className="text-gray-500 text-xs mt-0.5">{preview.campaign_title}</p>
                    </div>
                  </div>
                  <span className="text-[#FC6868] text-xl font-bold flex-shrink-0">+{Math.max(preview.ticket_reward ?? 1, 1)}</span>
                </div>
              ) : (preview.ticket_reward ?? 0) > 0 && (
                <div className="flex items-center justify-between p-4 rounded-2xl bg-[#FC6868]/10 border border-[#FC6868]/30">
                  <div className="flex items-center">
                    <div className="w-10 h-10 rounded-xl bg-[#FC6868]/20 flex items-center justify-center mr-3"><Ticket className="w-5 h-5 text-[#FC6868]" /></div>
                    <span className="text-gray-900 font-semibold">Ticket{(preview.ticket_reward ?? 0) !== 1 ? 's' : ''}</span>
                  </div>
                  <span className="text-[#FC6868] text-xl font-bold flex-shrink-0">+{preview.ticket_reward}</span>
                </div>
              )}
              {preview.merchant_name && (
                <div className="text-center text-gray-500 text-sm pt-1">{t('qrflow.from')} <strong>{preview.merchant_name}</strong></div>
              )}
            </div>
          </div>

          {/* CTA — differs by auth state */}
          {user ? (
            <>
              <button
                onClick={handleClaim}
                className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold text-lg mb-3"
                style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}
              >
                Claim Reward
              </button>
              <button
                onClick={() => { setStep('pin'); setPin(''); setPreview(null); }}
                className="w-full bg-gray-100 border border-gray-200 text-gray-900 py-4 rounded-full font-bold"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <div className="mb-4 p-3.5 rounded-2xl bg-[#8215E8]/8 border border-[#8215E8]/20 text-center">
                <p className="text-[#8215E8] text-sm font-semibold">{t('qr.signInToClaim')}</p>
                <p className="text-gray-500 text-xs mt-0.5">{t('qrflow.freeAccount')}</p>
              </div>
              {/* Single CTA — login and registration are the same phone+OTP flow,
                  so two buttons only confused users (FIX #1). */}
              <button
                onClick={handleClaim}
                className="w-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white py-4 rounded-full font-bold text-lg flex items-center justify-center gap-2 mb-3"
                style={{ boxShadow: '0 8px 24px rgba(130, 21, 232,0.4)' }}
              >
                <LogIn className="w-5 h-5" />
                {t('qrflow.loginRegisterClaim')}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // ─── Claiming spinner ───────────────────────────────────────────────────

  if (step === 'claiming') {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-16 h-16 text-[#8215E8] animate-spin mx-auto mb-4" />
          <p className="text-gray-600 font-semibold">{t('qrflow.claiming')}</p>
        </div>
      </div>
    );
  }

  // ─── Claimed success ─────────────────────────────────────────────────────

  if (step === 'claimed' && claimResult) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center px-6">
        <div className="w-full max-w-md text-center">
          <div className="flex justify-center mb-8">
            <div className="w-32 h-32 rounded-full bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center" style={{ boxShadow: '0 16px 48px rgba(130, 21, 232,0.5)' }}>
              <CheckCircle2 className="w-16 h-16 text-white" />
            </div>
          </div>
          <h1 className="text-gray-900 text-3xl font-bold mb-2">{t('qr.claimed')}</h1>
          <p className="text-gray-600 mb-8">{t('qr.claimedMsg')}</p>

          <div className="rounded-3xl bg-white border border-gray-200 p-6 mb-4">
            <div className="space-y-4">
              {claimResult.tokens > 0 && (
                <div className="flex items-center justify-center gap-3 text-[#8215E8]">
                  <Zap className="w-6 h-6" />
                  <span className="font-bold text-2xl">+{claimResult.tokens} Token{claimResult.tokens !== 1 ? 's' : ''}</span>
                </div>
              )}
              {claimResult.stamps > 0 && (
                <div className="flex items-center justify-center gap-3 text-[#52B4F7]">
                  <Stamp className="w-6 h-6" />
                  <span className="font-bold text-2xl">+{claimResult.stamps} Stamp{claimResult.stamps !== 1 ? 's' : ''}</span>
                </div>
              )}
              {(preview?.points_reward ?? 0) > 0 && (
                <div className="flex items-center justify-center gap-3 text-[#16A34A]">
                  <Coins className="w-6 h-6" />
                  <span className="font-bold text-2xl">+{preview?.points_reward} Point{(preview?.points_reward ?? 0) !== 1 ? 's' : ''}</span>
                </div>
              )}
              {preview?.campaign_title ? (
                <div className="flex items-center justify-center gap-2 text-[#FC6868] px-2">
                  <Ticket className="w-6 h-6 flex-shrink-0" />
                  <span className="font-bold text-base leading-tight">{t('qr.campaignEntry')}: {preview.campaign_title}</span>
                </div>
              ) : (preview?.ticket_reward ?? 0) > 0 && (
                <div className="flex items-center justify-center gap-3 text-[#FC6868]">
                  <Ticket className="w-6 h-6" />
                  <span className="font-bold text-2xl">+{preview?.ticket_reward} Ticket{(preview?.ticket_reward ?? 0) !== 1 ? 's' : ''}</span>
                </div>
              )}
            </div>
          </div>

          <div className="bg-[#4ADE80]/10 border border-[#4ADE80]/30 rounded-2xl p-4 mb-6">
            <p className="text-[#22C55E] text-sm font-semibold">✓ {t('qrflow.markedUsed')}</p>
          </div>

          <button
            onClick={() => navigate('/rewards')}
            className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold text-lg mb-3"
            style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}
          >
            {t('qrflow.viewWallet')}
          </button>
          <button
            onClick={() => navigate('/')}
            className="w-full bg-gray-100 border border-gray-200 text-gray-900 py-4 rounded-full font-bold"
          >
            {t('qrflow.backHome')}
          </button>
        </div>
        {/* Merchant instant-reward game, shown over the summary (additive to Dabo reward) */}
        {gameOverlay && (
          <MerchantGameSheet
            merchantId={gameOverlay.merchantId}
            qrSerial={gameOverlay.qrSerial}
            onDone={() => setGameOverlay(null)}
          />
        )}
      </div>
    );
  }

  // ─── Error state ─────────────────────────────────────────────────────────

  if (step === 'error' && errorInfo) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center px-6">
        <div className="w-full max-w-md text-center">
          <div className="flex justify-center mb-8">
            <div className="w-24 h-24 rounded-full bg-[#FC6868]/10 border-4 border-[#FC6868]/50 flex items-center justify-center">
              <XCircle className="w-12 h-12 text-[#FC6868]" />
            </div>
          </div>
          <h1 className="text-gray-900 text-2xl font-bold mb-2">{errorInfo.title}</h1>
          <p className="text-gray-600 mb-8">{errorInfo.message}</p>
          {errorInfo.canRetry ? (
            <>
              <button
                onClick={() => { setStep('pin'); setErrorInfo(null); setPin(''); }}
                className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold mb-3"
                style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}
              >
                Try Again
              </button>
              <button
                onClick={() => navigate('/')}
                className="w-full bg-gray-100 border border-gray-200 text-gray-900 py-4 rounded-full font-bold"
              >
                Back to Home
              </button>
            </>
          ) : (
            <button
              onClick={() => navigate('/')}
              className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold"
              style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}
            >
              Back to Home
            </button>
          )}
        </div>
      </div>
    );
  }

  return null;
}
