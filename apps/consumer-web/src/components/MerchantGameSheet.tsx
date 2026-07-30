import { useEffect, useRef, useState, useCallback } from 'react';
import { Gift, Sparkles, Coins, Ticket, Star, Loader2 } from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext';
import {
  getActiveMerchantGame, playMerchantGame,
  type ActiveMerchantGame, type MerchantGameWin,
} from '@dabo/services';

/**
 * Merchant-branded instant reward (scratch card v1). Self-contained: fetches the
 * merchant's active game; if none, immediately calls onDone so the normal scan
 * summary proceeds. The prize is drawn server-side up front and revealed by
 * scratching (predetermined-result pattern). ADDITIVE — never blocks or alters
 * the Dabo reward the user already earned.
 */
export function MerchantGameSheet({
  merchantId, qrSerial, onDone,
}: {
  merchantId: string;
  qrSerial?: string | null;
  onDone: () => void;
}) {
  const { t, locale } = useTranslation();
  const [game, setGame] = useState<ActiveMerchantGame | null>(null);
  const [win, setWin] = useState<MerchantGameWin | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'skip'>('loading');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scratching = useRef(false);
  const playStarted = useRef(false);

  const localized = (en: string, ms: string | null, zh: string | null) =>
    locale === 'ms' ? (ms || en) : locale === 'zh' ? (zh || en) : en;

  // 1. Look up the active game; draw the prize up front.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const g = await getActiveMerchantGame(merchantId);
        if (!alive) return;
        if (!g || !g.can_play || g.prizes.length === 0) { setPhase('skip'); onDone(); return; }
        setGame(g);
        if (!playStarted.current) {
          playStarted.current = true;
          const res = await playMerchantGame(g.id, qrSerial);
          if (!alive) return;
          if (res.result === 'played' && res.prize) { setWin(res.prize); setPhase('ready'); }
          else { setPhase('skip'); onDone(); }
        }
      } catch {
        if (alive) { setPhase('skip'); onDone(); }
      }
    })();
    return () => { alive = false; };
  }, [merchantId, qrSerial, onDone]);

  const isWin = win ? win.prize_type !== 'none' : false;

  const doReveal = useCallback(() => {
    if (revealed) return;
    setRevealed(true);
    const c = canvasRef.current;
    if (c) { const ctx = c.getContext('2d'); ctx?.clearRect(0, 0, c.width, c.height); }
  }, [revealed]);

  // 2. Paint the foil overlay once the card is ready.
  useEffect(() => {
    if (phase !== 'ready') return;
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const rect = c.getBoundingClientRect();
    c.width = rect.width; c.height = rect.height;
    const foil = game?.theme?.foil_color || '#C0A062';
    const grad = ctx.createLinearGradient(0, 0, c.width, c.height);
    grad.addColorStop(0, foil); grad.addColorStop(0.5, '#E8D9A8'); grad.addColorStop(1, foil);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦ ' + t('merchantGame.tapToReveal') + ' ✦', c.width / 2, c.height / 2);
  }, [phase, game, t]);

  const scratchAt = (clientX: number, clientY: number) => {
    const c = canvasRef.current;
    if (!c || revealed) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const rect = c.getBoundingClientRect();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(clientX - rect.left, clientY - rect.top, 24, 0, Math.PI * 2);
    ctx.fill();
    // Estimate cleared area; auto-complete past ~45%.
    const { width, height } = c;
    const img = ctx.getImageData(0, 0, width, height).data;
    let clear = 0;
    for (let i = 3; i < img.length; i += 4 * 40) if (img[i] === 0) clear++;
    if (clear / (img.length / (4 * 40)) > 0.45) doReveal();
  };

  if (phase === 'loading' || phase === 'skip') {
    return phase === 'loading' ? (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70">
        <Loader2 className="w-8 h-8 text-white animate-spin" />
      </div>
    ) : null;
  }

  const primary = game?.theme?.primary || '#8215E8';
  const accent = game?.theme?.accent || '#FEBF46';
  const prizeIcon =
    win?.prize_type === 'tokens' ? <Coins className="w-10 h-10" /> :
    win?.prize_type === 'tickets' ? <Ticket className="w-10 h-10" /> :
    win?.prize_type === 'points' ? <Star className="w-10 h-10" /> :
    <Gift className="w-10 h-10" />;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70">
      <div
        className="w-full md:max-w-lg bg-white rounded-t-3xl shadow-2xl p-6 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] animate-[slideUp_0.25s_ease-out]"
        style={{ borderTop: `4px solid ${accent}` }}
      >
        {/* Merchant game header */}
        <div className="text-center mb-4">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide" style={{ color: primary }}>
            {game?.merchant_logo
              ? <img src={game.merchant_logo} alt="" className="w-6 h-6 rounded-full object-contain bg-white ring-1 ring-gray-200 flex-shrink-0" />
              : <Sparkles className="w-4 h-4" />}
            {game ? localized(game.title, game.title_ms, game.title_zh) : t('merchantGame.gift')}
          </div>
          {!revealed && <p className="text-gray-500 text-sm mt-1">{t('merchantGame.scratchHint')}</p>}
        </div>

        {/* Scratch surface */}
        <div className="relative mx-auto mb-5 rounded-2xl overflow-hidden" style={{ width: '100%', height: 200, background: `linear-gradient(135deg, ${primary}14, ${accent}22)` }}>
          {/* Prize underneath */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
            <div className="w-20 h-20 rounded-2xl overflow-hidden flex items-center justify-center mb-2 shadow-md" style={{ background: `linear-gradient(135deg, ${accent}, ${primary})`, color: '#fff' }}>
              {win?.image_url ? <img src={win.image_url} alt="" className="w-full h-full object-cover" /> : prizeIcon}
            </div>
            <p className="font-extrabold text-lg text-gray-900 leading-tight">
              {win ? localized(win.label, win.label_ms, win.label_zh) : ''}
            </p>
            {isWin && win && win.prize_type !== 'voucher' && win.prize_amount > 0 && (
              <p className="text-sm font-bold mt-0.5" style={{ color: primary }}>
                +{win.prize_amount} {t(`wallet.${win.prize_type}`)}
              </p>
            )}
          </div>
          {/* Foil overlay (canvas) */}
          {!revealed && (
            <canvas
              ref={canvasRef}
              className="absolute inset-0 w-full h-full cursor-pointer touch-none"
              onPointerDown={(e) => { scratching.current = true; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); scratchAt(e.clientX, e.clientY); }}
              onPointerMove={(e) => { if (scratching.current) scratchAt(e.clientX, e.clientY); }}
              onPointerUp={() => { scratching.current = false; }}
              onPointerCancel={() => { scratching.current = false; }}
              onClick={(e) => { if (!revealed) scratchAt(e.clientX, e.clientY); }}
            />
          )}
        </div>

        {/* Prize preview — builds anticipation before scratching */}
        {!revealed && game && game.prizes.filter((p) => p.prize_type !== 'none').length > 0 && (
          <div className="mb-4">
            <p className="text-gray-400 text-[11px] font-bold uppercase tracking-wide text-center mb-2">{t('merchantGame.couldWin')}</p>
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 justify-center">
              {game.prizes.filter((p) => p.prize_type !== 'none').map((p) => (
                <div key={p.id} className="flex-shrink-0 w-16 text-center">
                  <div className="w-16 h-16 rounded-xl overflow-hidden flex items-center justify-center mb-1" style={{ background: `linear-gradient(135deg, ${accent}33, ${primary}22)` }}>
                    {p.image_url ? <img src={p.image_url} alt="" className="w-full h-full object-cover" /> : <Gift className="w-6 h-6" style={{ color: primary }} />}
                  </div>
                  <p className="text-[10px] text-gray-600 leading-tight line-clamp-2">{localized(p.label, p.label_ms, p.label_zh)}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Result line + continue */}
        {revealed ? (
          <>
            <p className="text-center font-bold text-gray-900 mb-1">
              {isWin ? t('merchantGame.congrats') : t('merchantGame.betterLuck')}
            </p>
            {isWin && win?.prize_type === 'voucher' && (
              <p className="text-center text-xs text-gray-500 mb-4">{t('merchantGame.viewInRewards')}</p>
            )}
            <button onClick={onDone} className="w-full py-3.5 rounded-full text-white font-bold shadow" style={{ background: `linear-gradient(90deg, ${accent}, ${primary})` }}>
              {t('merchantGame.continueLabel')}
            </button>
          </>
        ) : (
          <button onClick={doReveal} className="w-full py-3 rounded-full bg-gray-100 text-gray-500 text-sm font-semibold">
            {t('merchantGame.tapToReveal')}
          </button>
        )}
      </div>
    </div>
  );
}
