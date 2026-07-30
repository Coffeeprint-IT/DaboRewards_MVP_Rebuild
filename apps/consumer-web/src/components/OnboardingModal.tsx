import { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../i18n/LanguageContext';
import { CURRENCIES } from '../data/rewardGuide';
import { needsOnboarding, completeOnboarding } from '@dabo/services';
import { Sparkles, ScanLine, Wallet, Trophy, ArrowRight, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/**
 * First-run onboarding (FIX #2/#3/#9). A lightweight, dismissible 4-card intro
 * shown ONCE to a genuinely new account, after registration completes.
 *
 * Account-tied, not device-tied — the root-cause fix for the bug where a second
 * new account on the same device never saw onboarding. State lives in
 * users.onboarded_at (see needsOnboarding/completeOnboarding); a brand-new
 * account always has it null and sees onboarding exactly once.
 *
 * Never interrupts the auth wizard:
 *   - Hidden on /login and /register (the registration form lives there).
 *   - needsOnboarding() also requires a COMPLETED profile, so it can't fire
 *     between OTP verification and profile submission.
 *   - Re-evaluated on every route change, so it appears the moment the new user
 *     lands on their post-registration target (Home or a pending QR claim).
 */
const AUTH_ROUTES = new Set(['/login', '/register']);

interface Slide {
  icon:  LucideIcon;
  color: string;
  bg:    string;
  titleKey: string;
  bodyKey:  string;
  /** When true, render the 4-currency grid below the body. */
  currencies?: boolean;
  /** Optional mascot image rendered in the icon badge instead of the lucide icon. */
  image?: string;
}

const SLIDES: Slide[] = [
  { icon: Sparkles, color: '#8215E8', bg: '#F3ECFF', titleKey: 'onboarding.s1Title', bodyKey: 'onboarding.s1Body', image: '/mascot/face-4.png' },
  { icon: ScanLine, color: '#52B4F7', bg: '#EFF8FF', titleKey: 'onboarding.s2Title', bodyKey: 'onboarding.s2Body' },
  { icon: Wallet,   color: '#16A34A', bg: '#ECFDF3', titleKey: 'onboarding.s3Title', bodyKey: 'onboarding.s3Body', currencies: true },
  { icon: Trophy,   color: '#FC6868', bg: '#FFF0F0', titleKey: 'onboarding.s4Title', bodyKey: 'onboarding.s4Body' },
];

export function OnboardingModal() {
  const { user, loading } = useAuth();
  const { t } = useTranslation();
  const location = useLocation();
  const [show, setShow] = useState(false);
  const [resolvedFor, setResolvedFor] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [fabHidden, setFabHidden] = useState(false);
  const [done, setDone] = useState(false); // onboarding marked complete in the DB this session

  // Draggable floating button. `fabPos` null = default anchored position
  // (bottom-right); once dragged it becomes absolute {x,y} (viewport px),
  // remembered per-device so it stays where the user put it.
  const fabRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const [fabPos, setFabPos] = useState<{ x: number; y: number } | null>(() => {
    try { const s = localStorage.getItem('dabo_onboard_fab_pos'); return s ? JSON.parse(s) : null; }
    catch { return null; }
  });

  const onAuthRoute = AUTH_ROUTES.has(location.pathname);

  // Persist the dragged position; keep it on-screen on resize / orientation change.
  useEffect(() => {
    if (!fabPos) return;
    try { localStorage.setItem('dabo_onboard_fab_pos', JSON.stringify(fabPos)); } catch { /* ignore */ }
  }, [fabPos]);
  useEffect(() => {
    const clamp = () => setFabPos((p) => {
      if (!p) return p;
      const el = fabRef.current; const w = el?.offsetWidth ?? 64; const h = el?.offsetHeight ?? 64; const m = 8;
      return {
        x: Math.max(m, Math.min(window.innerWidth  - w - m, p.x)),
        y: Math.max(m, Math.min(window.innerHeight - h - m, p.y)),
      };
    });
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, []);

  // Hiding the floating button is intentionally NOT persisted: it's a soft
  // "not now". It comes back on the next app open / login. Reset whenever the
  // auth identity changes (login, account switch) so a fresh login shows it
  // again — a full reload re-mounts this component, which also resets it.
  useEffect(() => { setFabHidden(false); }, [user?.id]);

  // Resolve once per account: a brand-new account opens the modal; an account
  // that already onboarded skips straight to the (re-openable) floating button.
  // Never fires during the auth wizard (hidden on /login, /register).
  useEffect(() => {
    if (loading || !user || onAuthRoute) return;
    if (resolvedFor === user.id) return; // already settled for this account
    let active = true;
    needsOnboarding(user.id)
      .then((needs) => { if (!active) return; setResolvedFor(user.id); setShow(needs); setDone(!needs); })
      .catch(() => { /* never block the app on this */ });
    return () => { active = false; };
  }, [user, loading, location.pathname, onAuthRoute, resolvedFor]);

  if (loading || !user || onAuthRoute) return null;

  const completeIfNeeded = () => {
    if (done) return;            // only the first dismissal writes to the DB
    setDone(true);
    completeOnboarding().catch(() => { /* best-effort; UI already advanced */ });
  };
  const closeModal = () => { setShow(false); completeIfNeeded(); };
  const openModal  = () => { setI(0); setShow(true); };
  const dismissFab = () => { setFabHidden(true); }; // soft hide; returns next app open / login

  // ── Drag handlers (pointer events → works for touch + mouse). A small move
  //    threshold distinguishes a drag from a tap so tapping still opens the guide.
  const onDragStart = (e: React.PointerEvent) => {
    const el = fabRef.current; if (!el) return;
    const r = el.getBoundingClientRect();
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, moved: false };
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  const onDragMove = (e: React.PointerEvent) => {
    const d = dragRef.current; if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.abs(dx) < 5 && Math.abs(dy) < 5) return; // below tap threshold
    d.moved = true;
    const el = fabRef.current; const w = el?.offsetWidth ?? 64; const h = el?.offsetHeight ?? 64; const m = 8;
    setFabPos({
      x: Math.max(m, Math.min(window.innerWidth  - w - m, d.ox + dx)),
      y: Math.max(m, Math.min(window.innerHeight - h - m, d.oy + dy)),
    });
  };
  const onDragEnd = (e: React.PointerEvent) => {
    const d = dragRef.current; dragRef.current = null;
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (d && !d.moved) openModal(); // it was a tap, not a drag
  };

  const resolved = resolvedFor === user.id;

  // ── Floating re-open button — shown after the modal is dismissed, until the
  //    user hides it with its own ✕ (then it stays gone for this account). ──
  if (!show) {
    if (!resolved || fabHidden) return null;
    return (
      <div
        ref={fabRef}
        className={`fixed z-[60] ${fabPos ? '' : 'right-4 bottom-24'}`}
        style={fabPos ? { left: fabPos.x, top: fabPos.y } : undefined}
      >
        <div className="relative">
          <button
            onPointerDown={onDragStart}
            onPointerMove={onDragMove}
            onPointerUp={onDragEnd}
            aria-label={t('onboarding.replay')}
            style={{ touchAction: 'none' }}
            className="w-16 h-16 flex items-center justify-center cursor-grab active:cursor-grabbing active:scale-95 transition-transform"
          >
            <img src="/mascot/face-4.png" alt="" draggable={false} className="w-full h-full object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.28)]" />
          </button>
          <button
            onClick={dismissFab}
            aria-label={t('onboarding.hideGuide')}
            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-gray-900 text-white border-2 border-white flex items-center justify-center shadow active:scale-95 transition-transform"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  }

  // ── Onboarding modal (4 cards) ──
  const close = closeModal;
  const last  = i === SLIDES.length - 1;
  const slide = SLIDES[i];
  const Icon  = slide.icon;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-5" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

      <div className="relative w-full md:max-w-[400px] bg-white rounded-3xl shadow-2xl overflow-hidden">
        {/* Skip */}
        <button onClick={close} className="absolute top-3 right-3 z-10 p-2 rounded-full hover:bg-gray-100 text-gray-400">
          <X className="w-5 h-5" />
        </button>

        <div className="px-6 pt-10 pb-6 text-center">
          {slide.image
            ? <img src={slide.image} alt="" className="mx-auto w-44 h-44 object-contain -mt-2 -mb-3 drop-shadow-[0_8px_14px_rgba(0,0,0,0.18)]" />
            : (
              <div className="mx-auto w-16 h-16 rounded-2xl flex items-center justify-center mb-5" style={{ backgroundColor: slide.bg }}>
                <Icon className="w-8 h-8" style={{ color: slide.color }} />
              </div>
            )}
          <h2 className="text-gray-900 text-2xl font-extrabold leading-tight">{t(slide.titleKey)}</h2>
          <p className="text-gray-500 text-[15px] mt-2.5 leading-relaxed">{t(slide.bodyKey)}</p>

          {slide.currencies && (
            <div className="grid grid-cols-2 gap-2.5 mt-5 text-left">
              {CURRENCIES.map(({ key, icon: CIcon, color, bg }) => (
                <div key={key} className="rounded-2xl border border-gray-200 p-3">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-1.5" style={{ backgroundColor: bg }}>
                    <CIcon className="w-4 h-4" style={{ color }} />
                  </div>
                  <p className="text-gray-900 font-bold text-[13px] leading-tight">{t(`guide.${key}.name`)}</p>
                  <p className="text-gray-500 text-[11px] leading-tight mt-0.5">{t(`guide.${key}.tagline`)}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dots + CTA */}
        <div className="px-6 pb-6">
          <div className="flex items-center justify-center gap-1.5 mb-4">
            {SLIDES.map((_, idx) => (
              <button
                key={idx}
                aria-label={`Slide ${idx + 1}`}
                onClick={() => setI(idx)}
                className={`rounded-full transition-all ${idx === i ? 'bg-[#8215E8] w-5 h-2' : 'bg-gray-200 w-2 h-2'}`}
              />
            ))}
          </div>

          {last ? (
            <button onClick={close} className="w-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white rounded-full py-3.5 font-semibold text-[15px] shadow-lg shadow-[#8215E8]/25">
              {t('onboarding.start')}
            </button>
          ) : (
            <button onClick={() => setI((n) => Math.min(SLIDES.length - 1, n + 1))} className="w-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white rounded-full py-3.5 font-semibold text-[15px] shadow-lg shadow-[#8215E8]/25 flex items-center justify-center gap-2">
              {t('onboarding.next')} <ArrowRight className="w-4 h-4" />
            </button>
          )}

          {!last && (
            <button onClick={close} className="w-full text-gray-400 text-sm font-medium mt-2 py-1">{t('onboarding.skip')}</button>
          )}
        </div>
      </div>
    </div>
  );
}
