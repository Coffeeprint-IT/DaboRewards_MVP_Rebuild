import { useState, useEffect } from 'react';
import { useTranslation } from '../i18n/LanguageContext';
import { unitLabel } from '../lib/amount';
import { PWAWrapper } from '../components/PWAWrapper';
import { Zap, Coins, Ticket, Sparkles, History, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { spinWheel, getSpinSegments, getUserSpinHistory, getWallet } from '@dabo/services';
import type { SpinSegment, SpinHistoryEntry } from '@dabo/services';
import { RewardGuideButton } from '../components/RewardEcosystemSheet';

function rewardIcon(type: string) {
  if (type === 'tokens')  return Zap;
  if (type === 'tickets') return Ticket;
  return Coins;
}

function rewardColor(type: string) {
  if (type === 'tokens')  return '#8215E8';
  if (type === 'tickets') return '#FC6868';
  return '#FEBF46';
}

/** Choose legible label ink for a given segment colour: dark ink on light brand
 *  tones (amber/orchid), white on deep purple. Keeps the wheel on-brand and
 *  readable regardless of which brand colour a segment uses. */
function readableInk(hex: string | null): { color: string; shadow: string } {
  const h = (hex || '').replace('#', '');
  if (h.length < 6) return { color: '#FFFFFF', shadow: '0 1px 3px rgba(0,0,0,0.5)' };
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  // Only the light amber needs dark ink; deep purple, red and blue read white.
  return lum > 0.65
    ? { color: '#2A0A4A', shadow: '0 1px 1px rgba(255,255,255,0.45)' }
    : { color: '#FFFFFF', shadow: '0 1px 3px rgba(0,0,0,0.5)' };
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60)   return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)    return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function Game() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [isSpinning, setIsSpinning]     = useState(false);
  const [spinDeg, setSpinDeg]           = useState(0);
  const [result, setResult]             = useState<{ reward_type: string; reward_amount: number } | null>(null);
  const [tokens, setTokens]             = useState<number | null>(null);
  const [segments, setSegments]         = useState<SpinSegment[]>([]);
  const [history, setHistory]           = useState<SpinHistoryEntry[]>([]);
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState('');

  useEffect(() => {
    if (!user) return;
    Promise.all([
      getSpinSegments().then(setSegments),
      getUserSpinHistory(user.id, 5).then(setHistory),
      getWallet(user.id).then((w) => setTokens(w?.tokens ?? 0)),
    ]).finally(() => setLoading(false));
  }, [user]);

  const handleSpin = async () => {
    if (!user || isSpinning || tokens === null || tokens < 1) return;
    setIsSpinning(true);
    setResult(null);
    setError('');

    try {
      // ── Step 1: Ask the server for the winning segment FIRST ──────────────
      // This ensures the visual wheel always lands on the segment that was
      // actually awarded — no more mismatch between visual and reward.
      const res = await spinWheel(user.id);

      if (res.result === 'insufficient_tokens') {
        setError(t('game.errNoTokens'));
        setIsSpinning(false);
        return;
      }
      if (res.result === 'no_segments') {
        setError(t('game.errNoPrizes'));
        setIsSpinning(false);
        return;
      }

      // ── Step 2: Find the index of the winning segment ────────────────────
      // Match by the unique segment_id returned by the backend (labels are not
      // unique — duplicate labels would land the pointer on the wrong slice).
      // Fall back to label only if the backend didn't supply an id.
      const numSegs  = segments.length || 8;
      const segAngle = 360 / numSegs;
      let winningIndex = 0; // default to first segment if lookup fails
      if (segments.length > 0) {
        let idx = -1;
        if (res.segment_id)    idx = segments.findIndex((s) => s.id === res.segment_id);
        if (idx < 0 && res.segment_label) idx = segments.findIndex((s) => s.label === res.segment_label);
        if (idx >= 0) winningIndex = idx;
      }

      // ── Step 3: Compute rotation so the pointer lands at the winning segment centre
      //
      // The pointer is at the top (0°). After total rotation R, the segment
      // visible under the pointer is at conic-gradient angle (360 - R%360)%360.
      // We need: (360 - newSpinDeg%360)%360 = segCenter
      //   ⟹  newSpinDeg % 360 = (360 - segCenter) % 360
      //
      // newSpinDeg = spinDeg + 5×360 + delta
      // (spinDeg + delta) % 360 = (360 - segCenter) % 360
      // delta = ((360 - segCenter) - spinDeg%360 + 720) % 360
      //
      // Bug that was here: rotToAlign ignored spinDeg, so every spin after
      // the first one landed on the wrong segment visually.
      const segCenter  = winningIndex * segAngle + segAngle / 2;
      const rotToAlign = ((360 - segCenter % 360) - (spinDeg % 360) + 720) % 360;
      // Add 5 full rotations for visual spin effect, then land exactly on winner
      setSpinDeg(spinDeg + 5 * 360 + rotToAlign);

      // ── Step 4: Reveal result after the 3.2 s CSS transition ─────────────
      setTimeout(() => {
        if (res.reward_type && res.reward_amount != null) {
          setResult({ reward_type: res.reward_type, reward_amount: res.reward_amount });
        }
        getWallet(user.id).then((w) => setTokens(w?.tokens ?? 0)).catch(() => null);
        getUserSpinHistory(user.id, 5).then(setHistory).catch(() => null);
        setIsSpinning(false);
      }, 3200);

    } catch (e: unknown) {
      // Refresh wallet — token may or may not have been debited before the error
      getWallet(user.id).then((w) => setTokens(w?.tokens ?? 0)).catch(() => null);
      const msg = e instanceof Error ? e.message : '';
      if (msg.includes('unauthorized')) {
        setError(t('game.errSession'));
      } else if (msg.includes('no_active_spin_segments') || msg.includes('no_segments')) {
        setError(t('game.errNoPrizes'));
      } else if (msg.includes('insufficient')) {
        setError(t('game.errNoTokens'));
      } else {
        setError(t('game.errFailed'));
      }
      setIsSpinning(false);
    }
  };

  const numSegments = segments.length || 8;
  const segmentAngle = 360 / numSegments;

  const conicParts = segments.length > 0
    ? segments.map((s, i) => {
        const start = i * segmentAngle;
        const end   = start + segmentAngle;
        return `${s.color} ${start}deg ${end}deg`;
      }).join(', ')
    : 'from-[#FEBF46] to-[#8215E8]';

  return (
    <PWAWrapper>
    <div className="min-h-screen bg-[#F8F9FA] pb-24">
      {/* Header */}
      <div className="px-6 pt-12 pb-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-gray-900 text-3xl font-bold">{t('game.title')}</h1>
              <RewardGuideButton variant="icon" />
            </div>
            <p className="text-gray-600 mt-2">{t('game.tryLuck')}</p>
          </div>
          <div className="text-right">
            <div className="text-gray-500 text-sm">{t('game.tokens')}</div>
            {loading ? (
              <Loader2 className="w-6 h-6 text-[#8215E8] animate-spin ml-auto mt-1" />
            ) : (
              <div className="text-[#8215E8] text-2xl font-bold">
                {tokens === null ? 0 : Number.isInteger(tokens) ? tokens : tokens.toFixed(1)}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Wheel */}
      <div className="px-6 mb-8">
        <div className="relative aspect-square max-w-sm mx-auto">
          {/* Premium gold rim — a metallic frame that gives the wheel weight */}
          <div
            className="absolute -inset-2 rounded-full"
            style={{
              background: 'conic-gradient(from 90deg, #FFE08A, #E0A317, #FFF0C2, #C98A12, #FFE08A, #E0A317, #FFF0C2, #C98A12, #FFE08A)',
              boxShadow: '0 24px 60px rgba(130,21,232,0.30), inset 0 0 0 2px rgba(255,255,255,0.35)',
            }}
          />

          {/* Carnival rim bulbs — alternating gold/red lights for a fairground,
              "win big" feel. Static (don't rotate); sit on the gold rim edge. */}
          {Array.from({ length: 16 }).map((_, i) => {
            const ang = (i / 16) * 2 * Math.PI - Math.PI / 2;
            const x = 50 + 50.5 * Math.cos(ang);
            const y = 50 + 50.5 * Math.sin(ang);
            const red = i % 2 === 0;
            return (
              <span
                key={`bulb-${i}`}
                className="absolute z-[5] rounded-full"
                style={{
                  left: `${x}%`, top: `${y}%`, width: 7, height: 7,
                  transform: 'translate(-50%, -50%)',
                  background: red ? '#FF5E5E' : '#FFE9A8',
                  boxShadow: red
                    ? '0 0 6px 1px rgba(255,94,94,0.9)'
                    : '0 0 6px 1px rgba(255,210,90,0.9)',
                }}
              />
            );
          })}

          {/* Rotating wheel */}
          <div
            className="relative w-full h-full rounded-full overflow-hidden"
            style={{
              background: segments.length > 0
                ? `conic-gradient(${conicParts})`
                : 'conic-gradient(from 0deg, #8215E8 0deg 51deg, #CE6EF4 51deg 102deg, #FFC033 102deg 154deg, #8215E8 154deg 205deg, #CE6EF4 205deg 257deg, #FFC033 257deg 308deg, #CE6EF4 308deg 360deg)',
              transform: `rotate(${spinDeg}deg)`,
              transition: isSpinning ? 'transform 3.2s cubic-bezier(0.17, 0.67, 0.12, 0.99)' : 'none',
              boxShadow: 'inset 0 0 0 4px rgba(255,255,255,0.85), inset 0 0 50px rgba(0,0,0,0.22)',
            }}
          >
            {/* Segment labels */}
            {segments.map((s, i) => {
              const angle = i * segmentAngle + segmentAngle / 2;
              const rad = (angle - 90) * (Math.PI / 180);
              const r = 36;
              const x = 50 + r * Math.cos(rad);
              const y = 50 + r * Math.sin(rad);
              // Flip labels on the lower half so none read upside-down (FIX #4).
              const textAngle = angle > 90 && angle < 270 ? angle + 180 : angle;
              // Pick legible text per segment: dark ink on light brand colours
              // (amber/orchid), white on the deep purple. Brand-consistent.
              const ink = readableInk(s.color);
              return (
                <div
                  key={s.id}
                  className="absolute font-extrabold whitespace-nowrap"
                  style={{
                    color: ink.color,
                    left: `${x}%`,
                    top:  `${y}%`,
                    transform: `translate(-50%, -50%) rotate(${textAngle}deg)`,
                    fontSize: '10px',
                    lineHeight: 1,
                    letterSpacing: '0.01em',
                    textShadow: ink.shadow,
                  }}
                >
                  {s.reward_amount} {unitLabel(t, s.reward_type)}
                </div>
              );
            })}
          </div>

          {/* Glossy top sheen — static (does not rotate) for a glass-like finish */}
          <div
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{ background: 'radial-gradient(125% 80% at 50% -8%, rgba(255,255,255,0.40), rgba(255,255,255,0) 46%)' }}
          />

          {/* Center medallion — branded hub: Dabo mascot on a gold-ringed
              amethyst disc. The mascot's white finish pops against the purple,
              and the gold ring keeps the premium frame. */}
          <div className="absolute inset-0 flex items-center justify-center">
            <button
              type="button"
              onClick={handleSpin}
              disabled={isSpinning || loading || (tokens ?? 0) < 1}
              aria-label={t('game.spinCost')}
              className="relative w-[28%] h-[28%] rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-90 disabled:cursor-not-allowed"
              style={{
                background: 'radial-gradient(circle at 35% 28%, #C994F7, #8215E8 55%, #5B0EA6)',
                boxShadow: '0 10px 22px rgba(130,21,232,0.50), inset 0 2px 6px rgba(255,255,255,0.45), 0 0 0 5px #FFD86B, 0 0 0 7px #E0A317',
              }}
            >
              <img
                src="/mascot/face-6.png"
                alt="Dabo"
                draggable={false}
                className="w-[82%] h-[82%] object-contain select-none pointer-events-none"
                style={{ filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.30))' }}
              />
            </button>
          </div>

          {/* Pointer — premium gold gem with a crisp highlight */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-2 z-20">
            <div
              className="w-7 h-10"
              style={{
                background: 'linear-gradient(180deg, #FFF0C2 0%, #FFC033 45%, #E0A317 100%)',
                clipPath: 'polygon(50% 100%, 0 0, 100% 0)',
                boxShadow: '0 6px 14px rgba(0,0,0,0.32)',
                filter: 'drop-shadow(0 0 1px rgba(255,255,255,0.7))',
              }}
            />
          </div>
        </div>
      </div>

      {/* Result */}
      {result && !isSpinning && (
        <div className="px-6 mb-5">
          <div className="rounded-3xl p-5 text-center text-white" style={{ background: 'linear-gradient(135deg, #8215E8 0%, #6A11BC 60%, #5B0EA6 100%)', boxShadow: '0 18px 44px rgba(130,21,232,0.45)' }}>
            <div className="flex items-center justify-center gap-2 mb-1">
              <Sparkles className="w-6 h-6 text-[#FFC033]" />
              <h2 className="text-white text-xl font-extrabold">{t('game.congrats')}</h2>
            </div>
            <p className="text-white/80 text-sm mb-3">{t('game.youWon')}</p>
            <div className="inline-flex items-center gap-2 bg-white/15 rounded-full px-5 py-2 text-[#FFC033] text-2xl font-extrabold backdrop-blur-sm">
              {(() => { const Icon = rewardIcon(result.reward_type); return <Icon className="w-6 h-6" />; })()}
              {result.reward_amount} {unitLabel(t, result.reward_type)}
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="px-6 mb-6">
          <div className="rounded-2xl bg-red-50 border border-red-200 px-5 py-4 text-red-700 text-sm font-semibold text-center">{error}</div>
        </div>
      )}

      {/* Spin Button — premium brand CTA */}
      <div className="px-6 mb-8">
        <button
          onClick={handleSpin}
          disabled={isSpinning || loading || (tokens ?? 0) < 1}
          className={`w-full py-5 rounded-full font-extrabold text-lg tracking-wide transition-all flex items-center justify-center gap-2.5 ${
            isSpinning || loading || (tokens ?? 0) < 1
              ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
              : 'text-white active:scale-[0.99]'
          }`}
          style={
            isSpinning || loading || (tokens ?? 0) < 1
              ? { boxShadow: 'none' }
              : {
                  background: 'linear-gradient(135deg, #9A3CF0 0%, #8215E8 50%, #5B0EA6 100%)',
                  boxShadow: '0 12px 28px rgba(130,21,232,0.45), inset 0 1px 0 rgba(255,255,255,0.30)',
                }
          }
        >
          {!isSpinning && (tokens ?? 0) >= 1 && <Sparkles className="w-5 h-5 text-[#FFC033]" />}
          {isSpinning ? t('game.spinning') : (tokens ?? 0) < 1 ? t('game.notEnough') : t('game.spinCost')}
        </button>
        {(tokens ?? 0) < 1 && !loading && (
          <p className="text-center text-gray-500 text-sm mt-4">{t('game.earnTokens')}</p>
        )}
      </div>

      {/* History */}
      <div className="px-6 pb-8">
        <h2 className="text-gray-900 text-lg font-bold mb-4 flex items-center gap-2">
          <History className="w-5 h-5 text-[#52B4F7]" />
          {t('game.recentSpins')}
        </h2>
        {history.length === 0 ? (
          <p className="text-gray-400 text-sm text-center py-4">{t('game.noSpins')}</p>
        ) : (
          <div className="space-y-3">
            {history.map((entry) => {
              const Icon  = rewardIcon(entry.reward_type);
              const color = rewardColor(entry.reward_type);
              return (
                <div key={entry.id} className="flex items-center justify-between p-4 rounded-2xl bg-white border border-gray-200">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: `${color}20` }}>
                      <Icon className="w-5 h-5" style={{ color }} />
                    </div>
                    <span className="text-gray-900 font-semibold">{entry.reward_amount} {unitLabel(t, entry.reward_type)}</span>
                  </div>
                  <span className="text-gray-400 text-sm">{timeAgo(entry.spun_at)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
    </PWAWrapper>
  );
}
