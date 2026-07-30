import { useState, useRef, useEffect } from 'react';
import jsQR from 'jsqr';
import { QrCode, CheckCircle2, XCircle, Zap, Stamp, Ticket, Coins, ArrowLeft, Loader2, KeyRound, Hash, LogIn } from 'lucide-react';
import { PWAWrapper } from '../components/PWAWrapper';
import { useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../i18n/LanguageContext';
import { checkQRExists, previewQR, claimQR, captureLocation, refineLocationWithMerchant, recordScanHistory, getMerchant } from '@dabo/services';
import type { QRPreviewResult } from '@dabo/services';
import { normalizeQRCode } from '@dabo/utils';
import { MerchantGameSheet } from '../components/MerchantGameSheet';

type FlowState = 'scan' | 'validating' | 'pin-entry' | 'preview' | 'claiming' | 'claimed' | 'error';

interface ErrorInfo { title: string; message: string; canRetry: boolean; }

function formatLockTime(iso: string | null): string {
  if (!iso) return '';
  const mins = Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 60000));
  return mins > 0 ? `${mins} min${mins > 1 ? 's' : ''}` : 'soon';
}

export function ScanFlow() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [flowState, setFlowState] = useState<FlowState>('scan');
  const [qrCode, setQrCode]       = useState('');
  const [pin, setPin]             = useState('');
  const [preview, setPreview]     = useState<QRPreviewResult | null>(null);
  const [claimResult, setClaimResult] = useState<{ tokens: number; stamps: number } | null>(null);
  // Merchant instant-reward game overlay (shown over the claimed summary, dismisses to reveal it)
  const [gameOverlay, setGameOverlay] = useState<{ merchantId: string; qrSerial: string } | null>(null);
  const [merchantLogo, setMerchantLogo] = useState<string | null>(null);
  const [errorInfo, setErrorInfo] = useState<ErrorInfo | null>(null);
  const [loading, setLoading]     = useState(false);
  // Stores only the digits the user has typed (max 8)
  const [manualDigits, setManualDigits] = useState('');

  // Formats digits into display value: '' → 'DABO-', '1234' → 'DABO-1234', '12345' → 'DABO-1234-5'
  const formatManualDisplay = (digits: string): string => {
    if (!digits) return '';
    if (digits.length <= 4) return `DABO-${digits}`;
    return `DABO-${digits.slice(0, 4)}-${digits.slice(4)}`;
  };

  // Full canonical code for submission — only valid when 8 digits entered
  const manualCode = manualDigits.length === 8
    ? `DABO-${manualDigits.slice(0, 4)}-${manualDigits.slice(4)}`
    : '';

  // Camera scanning: native BarcodeDetector (Chrome/Android) with jsQR fallback (iOS/Firefox)
  const videoRef   = useRef<HTMLVideoElement>(null);
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const streamRef  = useRef<MediaStream | null>(null);
  const rafRef     = useRef<number>(0);
  // Camera supported if getUserMedia exists — works on iOS Safari, Chrome, Firefox
  const [cameraSupported, setCameraSupported] = useState(false);
  const [cameraActive, setCameraActive]       = useState(false);
  const [cameraError, setCameraError]         = useState('');
  // Flashlight / torch (only available on some Android devices via the camera track)
  const [torchSupported, setTorchSupported]   = useState(false);
  const [torchOn, setTorchOn]                 = useState(false);

  useEffect(() => {
    const supported = !!(navigator.mediaDevices?.getUserMedia);
    setCameraSupported(supported);
    // Auto-start camera on page load if supported.
    // Use a short defer so the video element is in the DOM before we attach the stream.
    if (supported) {
      const t = setTimeout(() => startCamera(), 100);
      return () => { clearTimeout(t); stopCamera(); };
    }
    return () => stopCamera();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const startCamera = async () => {
    setCameraError('');

    // ── Permissions API preflight check ──────────────────────────────────────
    // When a user has previously denied camera access, getUserMedia() throws
    // NotAllowedError IMMEDIATELY without ever showing the permission dialog.
    // We detect this upfront and show clear reset instructions instead of a
    // confusing "permission denied" message that implies the user did something wrong.
    if (navigator.permissions) {
      try {
        const perm = await navigator.permissions.query({ name: 'camera' as PermissionName });
        if (perm.state === 'denied') {
          setCameraError(
            'Camera access is blocked in your browser.\n' +
            'To fix this:\n' +
            '  1. Click the lock/info icon in the address bar\n' +
            '  2. Find "Camera" and change it to "Allow"\n' +
            '  3. Reload the page\n\n' +
            'Or enter the QR serial number manually below.'
          );
          return;
        }
        // state === 'prompt' → getUserMedia will show the permission dialog (normal flow)
        // state === 'granted' → getUserMedia will proceed immediately (normal flow)
      } catch {
        // Permissions API doesn't support 'camera' query in all browsers — proceed anyway
      }
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      // Detect torch support (Android Chrome exposes `torch` in track capabilities)
      try {
        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean };
        setTorchSupported(!!caps?.torch);
      } catch {
        setTorchSupported(false);
      }
      setTorchOn(false);
      setCameraActive(true);
      scanLoop();
    } catch (err: unknown) {
      const e = err as { name?: string; message?: string };
      if (e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError') {
        // Permission was denied in the dialog — show reset instructions
        setCameraError(
          'Camera access was denied.\n' +
          'To enable it: click the lock icon in the address bar → set Camera to "Allow" → reload.\n\n' +
          'You can still enter the serial number manually below.'
        );
      } else if (e?.name === 'NotFoundError' || e?.name === 'DevicesNotFoundError') {
        setCameraError(t('scan.noCamera'));
      } else {
        setCameraError('Could not start camera. Use manual entry below.');
      }
    }
  };

  const stopCamera = () => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
    setTorchSupported(false);
    setTorchOn(false);
  };

  // Toggle the camera flashlight (torch). No-op / graceful failure where unsupported.
  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] } as unknown as MediaTrackConstraints);
      setTorchOn(next);
    } catch {
      setTorchSupported(false);  // device refused — hide the control
    }
  };

  const scanLoop = () => {
    const detect = async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) {
        rafRef.current = requestAnimationFrame(detect);
        return;
      }

      try {
        if ('BarcodeDetector' in window) {
          // ── Native BarcodeDetector (Chrome 83+, Android WebView) ──────────
          // @ts-ignore
          const detector = new BarcodeDetector({ formats: ['qr_code'] });
          const codes = await detector.detect(video);
          if (codes.length > 0) {
            stopCamera();
            handleCodeDetected((codes[0].rawValue as string).trim().toUpperCase());
            return;
          }
        } else {
          // ── jsQR fallback (iOS Safari, Firefox, Samsung Internet) ─────────
          const canvas = canvasRef.current;
          if (canvas && video.videoWidth > 0) {
            canvas.width  = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (code) {
                stopCamera();
                handleCodeDetected(code.data.trim().toUpperCase());
                return;
              }
            }
          }
        }
      } catch { /* detection frame error — continue */ }

      rafRef.current = requestAnimationFrame(detect);
    };

    rafRef.current = requestAnimationFrame(detect);
  };

  // ── Restore pending claim after login redirect ──────────────────────────────
  // When an unauthenticated user clicks "Login to Claim", we store the QR code
  // and PIN in sessionStorage and send them to /login. After successful auth,
  // /login redirects back here. On remount, this effect picks up the stored
  // claim and auto-runs preview → claim so the user lands on the success screen.
  useEffect(() => {
    if (!user) return; // wait until auth resolves
    const stored = sessionStorage.getItem('pendingClaim');
    if (!stored) return;
    try {
      const { qrCode: storedCode, pin: storedPin } = JSON.parse(stored) as { qrCode: string; pin: string };
      sessionStorage.removeItem('pendingClaim'); // consume immediately — one shot
      if (!storedCode || !storedPin) return;
      setQrCode(storedCode);
      setPin(storedPin);
      setFlowState('claiming');
      // Re-run preview then immediately claim (PIN already validated pre-login)
      let pendingMerchantId: string | null = null;
      previewQR(storedCode, storedPin, user.id).then((result) => {
        if (result.result === 'success') {
          setPreview(result);
          pendingMerchantId = result.merchant_id ?? null;
          return claimQR(user.id, storedCode, storedPin);
        }
        // Code was already used or became inactive between login and return
        const msg =
          result.result === 'already_used' ? 'This QR code was already claimed.' :
          result.result === 'locked'       ? 'Too many wrong attempts. Code is locked.' :
          'This QR code is no longer valid.';
        setErrorInfo({ title: t('scan.claimFailed'), message: msg, canRetry: false });
        setFlowState('error');
        return null;
      }).then((claimRes) => {
        if (!claimRes) return;
        if (claimRes.result === 'success') {
          setClaimResult({
            tokens: typeof claimRes.tokens_earned === 'number' ? claimRes.tokens_earned : 0,
            stamps: claimRes.stamps_earned ?? 0,
          });
          if (pendingMerchantId) setGameOverlay({ merchantId: pendingMerchantId, qrSerial: storedCode });
          setFlowState('claimed');
        } else {
          setErrorInfo({ title: t('scan.claimFailed'), message: t('scan.couldNotClaim'), canRetry: true });
          setFlowState('error');
        }
      }).catch(() => {
        setErrorInfo({ title: t('scan.connError'), message: t('scan.couldNotReach'), canRetry: true });
        setFlowState('error');
      });
    } catch { /* malformed sessionStorage entry — ignore */ }
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCodeDetected = async (raw: string) => {
    // normalizeQRCode handles: full URL, bare /q/... path, numeric-only, and full DABO-XXXX-XXXX
    const code = normalizeQRCode(raw);
    if (!code) {
      setErrorInfo({ title: t('scan.invalidTitle'), message: t('scan.invalidMsg'), canRetry: true });
      setFlowState('error');
      return;
    }
    setQrCode(code);
    setFlowState('validating');
    try {
      const lookup = await checkQRExists(code);
      if (!lookup.exists || lookup.status === 'not_found') {
        setErrorInfo({ title: t('scan.notFound'), message: 'This QR code does not exist. Please check the serial and try again.', canRetry: true });
        setFlowState('error');
      } else if (lookup.status === 'used') {
        setErrorInfo({ title: t('scan.alreadyRedeemed'), message: t('scan.alreadyClaimed'), canRetry: false });
        setFlowState('error');
      } else if (lookup.status === 'inactive') {
        setErrorInfo({ title: t('scan.inactive'), message: t('scan.noLongerValid'), canRetry: false });
        setFlowState('error');
      } else {
        setFlowState('pin-entry');
      }
    } catch {
      // On network error, fall through to pin-entry — DB will catch it there
      setFlowState('pin-entry');
    }
  };

  const handleManualEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleCodeDetected(manualCode.trim());
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim() || pin.length !== 6) return;
    setLoading(true);
    try {
      // Pass user.id so the DB applies the tier multiplier and returns actual_token_reward
      const result = await previewQR(qrCode, pin, user?.id);
      setPreview(result);
      if (result.result === 'success') {
        setFlowState('preview');
      } else {
        handlePreviewError(result);
      }
    } catch (err) {
      const msg = (err as { message?: string })?.message ?? 'Could not reach the server.';
      setErrorInfo({ title: t('scan.connError'), message: msg, canRetry: true });
      setFlowState('error');
    } finally {
      setLoading(false);
    }
  };

  // Fetch the merchant logo for the validation/claimed screens (non-blocking).
  useEffect(() => {
    const mid = preview?.merchant_id;
    if (!mid) { setMerchantLogo(null); return; }
    getMerchant(mid).then((m) => setMerchantLogo(m?.logo_url ?? null)).catch(() => setMerchantLogo(null));
  }, [preview?.merchant_id]);

  const handlePreviewError = (r: QRPreviewResult) => {
    if (r.result === 'locked') {
      setErrorInfo({ title: t('scan.locked'), message: `Too many wrong attempts. Try again in ${formatLockTime(r.locked_until)}.`, canRetry: false });
    } else if (r.result === 'wrong_pin') {
      setErrorInfo({ title: t('scan.wrongPin'), message: `Incorrect PIN. ${r.attempts_remaining ?? '?'} attempt${(r.attempts_remaining ?? 0) !== 1 ? 's' : ''} remaining.`, canRetry: true });
    } else if (r.result === 'already_used') {
      setErrorInfo({ title: t('scan.alreadyRedeemed'), message: t('scan.alreadyClaimed'), canRetry: false });
    } else if (r.result === 'not_found' || r.result === 'inactive') {
      setErrorInfo({ title: t('scan.notFound'), message: t('scan.notExist'), canRetry: false });
    } else {
      setErrorInfo({ title: t('scan.error'), message: t('scan.somethingWrong'), canRetry: true });
    }
    setFlowState('error');
  };

  const handleClaim = async () => {
    if (!user || !preview || preview.result !== 'success') return;
    setFlowState('claiming');
    try {
      const result = await claimQR(user.id, qrCode, pin);
      if (result.result === 'success') {
        // tokens_earned is numeric from DB — supports decimals (e.g. 1.5)
        const tokensEarned = typeof result.tokens_earned === 'number' ? result.tokens_earned : 0;
        const stampsEarned = result.stamps_earned ?? 0;
        setClaimResult({ tokens: tokensEarned, stamps: stampsEarned });
        if (preview.merchant_id) setGameOverlay({ merchantId: preview.merchant_id, qrSerial: qrCode });
        setFlowState('claimed');

        // ── Fire-and-forget: location capture + scan history ──────────────
        // Non-blocking. Claim is already confirmed — history is analytics only.
        // PDPA-compliant: location is optional; no consent gate blocks the claim.
        void (async () => {
          try {
            const raw = await captureLocation();
            // Prefer the merchant outlet over misleading IP geolocation (mobile
            // carriers route through KL). GPS is left untouched.
            const loc = await refineLocationWithMerchant(raw, preview.merchant_id);

            // Upgrade to 'merchant_only' if everything else failed but merchant known
            const locationSource =
              loc.source === 'none' && (preview.merchant_id || preview.merchant_name)
                ? 'merchant_only'
                : loc.source;

            await recordScanHistory({
              user_id:              user.id,
              qr_serial:            qrCode,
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
          } catch { /* silent — never surface analytics errors to the user */ }
        })();
      } else if (result.result === 'wallet_error') {
        setErrorInfo({ title: t('scan.walletError'), message: t('scan.couldNotClaim'), canRetry: true });
        setFlowState('error');
      } else if (result.result === 'unauthorized') {
        setErrorInfo({ title: t('scan.sessionExpired'), message: t('scan.sessionMsg'), canRetry: false });
        setFlowState('error');
      } else {
        handlePreviewError(result as unknown as QRPreviewResult);
      }
    } catch (e: unknown) {
      const msg = (e as { message?: string })?.message ?? '';
      setErrorInfo({
        title: t('scan.claimFailed'),
        message: msg ? `Error: ${msg}` : 'Could not claim the reward. Please try again.',
        canRetry: true,
      });
      setFlowState('error');
    }
  };

  const reset = () => {
    setFlowState('scan'); setQrCode(''); setPin(''); setPreview(null);
    setClaimResult(null); setErrorInfo(null); setManualDigits(''); setGameOverlay(null);
    if (!cameraActive && cameraSupported) startCamera();
  };

  // ── Scan state ──────────────────────────────────────────────────────────────
  if (flowState === 'scan') {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex flex-col">
          <div className="p-6 pt-12">
            <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-gray-600 mb-6"><ArrowLeft className="w-5 h-5" /><span>{t('scan.back')}</span></button>
            <h1 className="text-gray-900 text-2xl font-bold text-center">{t('scan.title')}</h1>
            <p className="text-gray-600 text-center mt-2">{t('scan.position')}</p>
          </div>

          {/* Scanner */}
          <div className="flex-1 flex items-center justify-center px-6">
            <div className="relative w-full max-w-sm">
              {/* min-height prevents box collapsing to 0 when aspect-ratio CSS unsupported */}
              <div className="relative aspect-square rounded-3xl overflow-hidden border-4 border-[#8215E8]" style={{ minHeight: '280px', boxShadow: '0 0 0 4px rgba(130, 21, 232,0.2), 0 8px 32px rgba(130, 21, 232,0.3)' }}>
                {/* Video is always rendered in DOM so videoRef is ready before startCamera runs */}
                <video
                  ref={videoRef}
                  className={`absolute inset-0 w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                  playsInline muted autoPlay
                />
                {/* Hidden canvas used by jsQR fallback on iOS/Firefox */}
                <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

                {/* Overlay shown while camera is loading / unavailable */}
                {!cameraActive && (
                  <>
                    <div className="absolute inset-0 bg-gradient-to-br from-[#8215E8]/10 to-transparent" />
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4">
                      <QrCode className="w-24 h-24 text-[#8215E8]/20" />
                      {cameraError ? (
                        // Use whitespace-pre-line so \n instructions render correctly
                        <p className="text-center text-xs text-red-500 font-medium whitespace-pre-line leading-relaxed">{cameraError}</p>
                      ) : (
                        <p className="text-center text-sm text-gray-400">{t('qrflow.startingCamera')}</p>
                      )}
                    </div>
                  </>
                )}
                <div className="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#FEBF46] to-transparent" style={{ animation: 'scan 2s ease-in-out infinite' }} />

                {/* Flashlight / torch toggle (Android devices that expose the capability) */}
                {cameraActive && torchSupported && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    aria-pressed={torchOn}
                    aria-label={torchOn ? t('scan.torchOff') : t('scan.torchOn')}
                    className={`absolute top-3 right-3 w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-sm transition-colors ${
                      torchOn ? 'bg-[#FEBF46] text-white' : 'bg-black/40 text-white'
                    }`}
                  >
                    <Zap className="w-5 h-5" fill={torchOn ? 'currentColor' : 'none'} />
                  </button>
                )}
              </div>
              <div className="absolute top-0 left-0 w-8 h-8 border-l-4 border-t-4 border-[#FEBF46] rounded-tl-3xl" />
              <div className="absolute top-0 right-0 w-8 h-8 border-r-4 border-t-4 border-[#FEBF46] rounded-tr-3xl" />
              <div className="absolute bottom-0 left-0 w-8 h-8 border-l-4 border-b-4 border-[#FEBF46] rounded-bl-3xl" />
              <div className="absolute bottom-0 right-0 w-8 h-8 border-r-4 border-b-4 border-[#FEBF46] rounded-br-3xl" />
            </div>
          </div>

          {/* Camera button + manual entry */}
          <div className="p-6 space-y-4">
            {cameraSupported && !cameraActive && (
              <button onClick={startCamera} className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold" style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}>
                {cameraError ? t('scan.retryCamera') : t('scan.openCamera')}
              </button>
            )}
            <form onSubmit={handleManualEntry} className="space-y-3">
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatManualDisplay(manualDigits)}
                  onChange={(e) => {
                    // Extract only digits from whatever the user typed or pasted
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 8);
                    setManualDigits(digits);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Backspace') {
                      e.preventDefault();
                      setManualDigits((d) => d.slice(0, -1));
                    }
                  }}
                  placeholder="DABO-1234-5678"
                  className="w-full px-4 py-3.5 rounded-2xl bg-white border border-gray-200 text-gray-900 font-mono text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-[#8215E8]/50 placeholder:text-gray-400 placeholder:tracking-widest"
                />
                {manualDigits.length > 0 && manualDigits.length < 8 && (
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-gray-400">
                    {manualDigits.length}/8
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={manualDigits.length < 8}
                className="w-full bg-gray-100 border border-gray-300 text-gray-900 py-4 rounded-full font-bold disabled:opacity-40"
              >
                {t('scan.enterManual')}
              </button>
            </form>
          </div>
          <style>{`@keyframes scan { 0%, 100% { top:0; } 50% { top: calc(100% - 4px); } }`}</style>
        </div>
      </PWAWrapper>
    );
  }

  // ── Validating serial ───────────────────────────────────────────────────────
  if (flowState === 'validating') {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
          <div className="text-center">
            <Loader2 className="w-16 h-16 text-[#8215E8] animate-spin mx-auto mb-4" />
            <p className="text-gray-600 font-semibold">{t('qrflow.checkingQr')}</p>
            <p className="text-gray-400 text-sm mt-1 font-mono">{qrCode}</p>
          </div>
        </div>
      </PWAWrapper>
    );
  }

  // ── PIN Entry ───────────────────────────────────────────────────────────────
  if (flowState === 'pin-entry') {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex flex-col">
          <div className="p-6 pt-12">
            <button onClick={() => setFlowState('scan')} className="flex items-center gap-2 text-gray-600 mb-6"><ArrowLeft className="w-5 h-5" /><span>{t('scan.back')}</span></button>
            <h1 className="text-gray-900 text-2xl font-bold text-center">{t('qrflow.enterPin')}</h1>
            <p className="text-gray-500 text-center text-sm mt-2">{t('qrflow.scratchFoil')}</p>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center px-6">
            <div className="bg-white rounded-3xl p-8 w-full max-w-md shadow border border-gray-100">
              <div className="flex items-center gap-2 bg-gray-50 rounded-2xl px-4 py-2 mb-6">
                <QrCode className="w-4 h-4 text-[#8215E8]" />
                <span className="text-gray-600 text-sm font-mono">{qrCode}</span>
              </div>
              <form onSubmit={handlePinSubmit} className="space-y-5">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">{t('qrflow.pinLabel')}</label>
                  <div className="relative">
                    <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="000000"
                      className="w-full pl-12 pr-4 py-4 rounded-2xl border border-gray-200 text-gray-900 text-2xl tracking-[0.5em] text-center font-mono focus:outline-none focus:ring-2 focus:ring-[#8215E8]"
                      required
                      autoFocus
                    />
                  </div>
                </div>
                <button type="submit" disabled={loading || pin.length !== 6} className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold text-lg flex items-center justify-center gap-2 disabled:opacity-60" style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}>
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : t('qrflow.checkPin')}
                </button>
              </form>
            </div>
          </div>
        </div>
      </PWAWrapper>
    );
  }

  // ── Reward Preview ──────────────────────────────────────────────────────────
  if (flowState === 'preview' && preview) {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center px-6">
          <div className="w-full max-w-md">
            <div className="flex justify-center mb-8">
              <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#4ADE80] to-[#22C55E] flex items-center justify-center" style={{ boxShadow: '0 8px 32px rgba(74,222,128,0.4)' }}>
                <CheckCircle2 className="w-12 h-12 text-white" />
              </div>
            </div>
            <h1 className="text-gray-900 text-2xl font-bold text-center mb-2">{t('qrflow.validTitle')}</h1>
            <p className="text-gray-600 text-center mb-2">{t('qrflow.youllEarn')}</p>
            <p className="text-gray-400 text-center text-sm mb-8 font-mono">{qrCode}</p>

            <div className="rounded-3xl bg-white border border-gray-200 p-6 mb-6">
              <div className="space-y-4">
                {(preview.actual_token_reward ?? preview.token_reward ?? 0) > 0 && (() => {
                  // Show actual_token_reward (includes tier multiplier).
                  // Falls back to token_reward for compatibility with old function signature.
                  const displayTokens = preview.actual_token_reward ?? preview.token_reward ?? 0;
                  const tokenLabel = Number.isInteger(displayTokens)
                    ? displayTokens.toString()
                    : displayTokens.toFixed(1);
                  return (
                    <div className="flex items-center justify-between p-4 rounded-2xl bg-[#8215E8]/10 border border-[#8215E8]/30">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#8215E8]/20 flex items-center justify-center">
                          <Zap className="w-5 h-5 text-[#8215E8]" />
                        </div>
                        <span className="text-gray-900 font-semibold">Token{displayTokens !== 1 ? 's' : ''}</span>
                      </div>
                      <span className="text-[#8215E8] text-xl font-bold">+{tokenLabel}</span>
                    </div>
                  );
                })()}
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
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#FC6868]/20 flex items-center justify-center"><Ticket className="w-5 h-5 text-[#FC6868]" /></div>
                      <div>
                        <p className="text-gray-900 font-semibold text-sm">{t('qrflow.campaignEntry')}</p>
                        <p className="text-gray-500 text-xs mt-0.5">{preview.campaign_title}</p>
                      </div>
                    </div>
                    <span className="text-[#FC6868] text-xl font-bold flex-shrink-0">+{Math.max(preview.ticket_reward ?? 1, 1)}</span>
                  </div>
                ) : (preview.ticket_reward ?? 0) > 0 && (
                  <div className="flex items-center justify-between p-4 rounded-2xl bg-[#FC6868]/10 border border-[#FC6868]/30">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#FC6868]/20 flex items-center justify-center"><Ticket className="w-5 h-5 text-[#FC6868]" /></div>
                      <span className="text-gray-900 font-semibold">Ticket{(preview.ticket_reward ?? 0) !== 1 ? 's' : ''}</span>
                    </div>
                    <span className="text-[#FC6868] text-xl font-bold">+{preview.ticket_reward}</span>
                  </div>
                )}
                {preview.merchant_name && (
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {merchantLogo && <img src={merchantLogo} alt="" className="w-6 h-6 rounded-full object-contain bg-white ring-1 ring-gray-200" />}
                    <span className="text-gray-500 text-sm">from {preview.merchant_name}</span>
                  </div>
                )}
              </div>
            </div>

            {user ? (
              <button onClick={handleClaim} className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold text-lg mb-3" style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}>
                Claim Reward
              </button>
            ) : (
              <button
                onClick={() => {
                  sessionStorage.setItem('pendingClaim', JSON.stringify({ qrCode, pin }));
                  navigate('/login', { state: { returnTo: '/scan' } });
                }}
                className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold text-lg mb-3 flex items-center justify-center gap-2"
                style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}
              >
                <LogIn className="w-5 h-5" />
                {t('qrflow.loginRegisterClaim')}
              </button>
            )}
            <button onClick={reset} className="w-full bg-gray-100 border border-gray-200 text-gray-900 py-4 rounded-full font-bold">
              Cancel
            </button>
          </div>
        </div>
      </PWAWrapper>
    );
  }

  // ── Claiming ────────────────────────────────────────────────────────────────
  if (flowState === 'claiming') {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
          <div className="text-center">
            <Loader2 className="w-16 h-16 text-[#8215E8] animate-spin mx-auto mb-4" />
            <p className="text-gray-600 font-semibold">{t('qrflow.claiming')}</p>
          </div>
        </div>
      </PWAWrapper>
    );
  }

  // ── Claimed ─────────────────────────────────────────────────────────────────
  if (flowState === 'claimed' && claimResult) {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center px-6">
          <div className="w-full max-w-md text-center">
            <div className="flex justify-center mb-8">
              <div className="w-32 h-32 rounded-full bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center" style={{ boxShadow: '0 16px 48px rgba(130, 21, 232,0.5)' }}>
                <CheckCircle2 className="w-16 h-16 text-white" />
              </div>
            </div>
            <h1 className="text-gray-900 text-3xl font-bold mb-2">{t('qrflow.claimed')}</h1>
            <p className="text-gray-600 mb-8">{t('qrflow.claimedMsg')}</p>
            <div className="rounded-3xl bg-white border border-gray-200 p-6 mb-6">
              <div className="space-y-4">
                {claimResult.tokens > 0 && (
                  <div className="flex items-center justify-center gap-3 text-[#8215E8]">
                    <Zap className="w-6 h-6" />
                    {/* Display decimal tokens exactly — e.g. 1.5 for Scout tier */}
                    <span className="font-bold text-2xl">
                      +{Number.isInteger(claimResult.tokens) ? claimResult.tokens : claimResult.tokens.toFixed(1)} Token{claimResult.tokens !== 1 ? 's' : ''}
                    </span>
                  </div>
                )}
                {claimResult.tokens > 0 && claimResult.stamps > 0 && <div className="w-16 h-0.5 bg-gray-100 mx-auto" />}
                {claimResult.stamps > 0 && (
                  <div className="flex items-center justify-center gap-3 text-[#52B4F7]">
                    <Stamp className="w-6 h-6" />
                    <span className="font-bold text-2xl">+{claimResult.stamps} Stamp{claimResult.stamps !== 1 ? 's' : ''}</span>
                  </div>
                )}
                {(preview?.points_reward ?? 0) > 0 && (
                  <>
                    <div className="w-16 h-0.5 bg-gray-100 mx-auto" />
                    <div className="flex items-center justify-center gap-3 text-[#16A34A]">
                      <Coins className="w-6 h-6" />
                      <span className="font-bold text-2xl">+{preview?.points_reward} Point{(preview?.points_reward ?? 0) !== 1 ? 's' : ''}</span>
                    </div>
                  </>
                )}
                {preview?.campaign_title ? (
                  <>
                    <div className="w-16 h-0.5 bg-gray-100 mx-auto" />
                    <div className="flex items-center justify-center gap-2 text-[#FC6868] px-2">
                      <Ticket className="w-6 h-6 flex-shrink-0" />
                      <span className="font-bold text-base leading-tight">{t('qrflow.campaignEntry')}: {preview.campaign_title}</span>
                    </div>
                  </>
                ) : (preview?.ticket_reward ?? 0) > 0 && (
                  <>
                    <div className="w-16 h-0.5 bg-gray-100 mx-auto" />
                    <div className="flex items-center justify-center gap-3 text-[#FC6868]">
                      <Ticket className="w-6 h-6" />
                      <span className="font-bold text-2xl">+{preview?.ticket_reward} Ticket{(preview?.ticket_reward ?? 0) !== 1 ? 's' : ''}</span>
                    </div>
                  </>
                )}
              </div>
            </div>
            <div className="bg-[#4ADE80]/10 border border-[#4ADE80]/30 rounded-2xl p-4 mb-8">
              <p className="text-[#4ADE80] text-sm font-semibold">✓ {t('qrflow.markedUsed')}</p>
            </div>
            {/* View My Wallet → Account page, scrolled to the Wallet Card section */}
            <button onClick={() => navigate('/account?section=wallet')} className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold text-lg mb-3" style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}>
              {t('qrflow.viewWallet')}
            </button>
            <button onClick={reset} className="w-full bg-gray-100 border border-gray-200 text-gray-900 py-4 rounded-full font-bold">
              {t('qrflow.scanAnother')}
            </button>
          </div>
        </div>
        {/* Merchant instant-reward game, shown over the summary (additive to Dabo reward) */}
        {gameOverlay && (
          <MerchantGameSheet
            merchantId={gameOverlay.merchantId}
            qrSerial={gameOverlay.qrSerial}
            onDone={() => setGameOverlay(null)}
          />
        )}
      </PWAWrapper>
    );
  }

  // ── Error ───────────────────────────────────────────────────────────────────
  if (flowState === 'error' && errorInfo) {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center px-6">
          <div className="w-full max-w-md text-center">
            <div className="flex justify-center mb-8">
              <div className="w-24 h-24 rounded-full bg-[#FC6868]/10 border-4 border-[#FC6868]/50 flex items-center justify-center" style={{ boxShadow: '0 8px 32px rgba(252,104,104,0.3)' }}>
                <XCircle className="w-12 h-12 text-[#FC6868]" />
              </div>
            </div>
            <h1 className="text-gray-900 text-2xl font-bold mb-2">{errorInfo.title}</h1>
            <p className="text-gray-600 mb-8">{errorInfo.message}</p>
            {errorInfo.canRetry ? (
              <>
                <button onClick={() => { setFlowState(qrCode ? 'pin-entry' : 'scan'); setErrorInfo(null); setPin(''); }} className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold mb-3" style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}>
                  Try Again
                </button>
                <button onClick={reset} className="w-full bg-gray-100 border border-gray-200 text-gray-900 py-4 rounded-full font-bold">{t('qrflow.scanDifferent')}</button>
              </>
            ) : (
              <button onClick={reset} className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold" style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}>
                {t('qrflow.scanAnotherCode')}
              </button>
            )}
          </div>
        </div>
      </PWAWrapper>
    );
  }

  return null;
}
