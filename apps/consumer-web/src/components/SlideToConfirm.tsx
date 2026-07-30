import { useRef, useState } from 'react';
import { ChevronsRight, Check, Loader2 } from 'lucide-react';

/**
 * Grab-style "slide to confirm" control. The user must intentionally drag the
 * knob to the far right to trigger onConfirm — prevents accidental taps.
 */
export function SlideToConfirm({
  label, onConfirm, busy = false, done = false,
}: {
  label: string;
  onConfirm: () => void;
  busy?: boolean;
  done?: boolean;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: number; active: boolean } | null>(null);
  const [x, setX] = useState(0);
  const KNOB = 48;
  const maxX = () => Math.max(0, (trackRef.current?.offsetWidth ?? 320) - KNOB - 8);

  const onDown = (e: React.PointerEvent) => {
    if (busy || done) return;
    drag.current = { start: e.clientX - x, active: true };
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current?.active) return;
    setX(Math.min(maxX(), Math.max(0, e.clientX - drag.current.start)));
  };
  const onUp = (e: React.PointerEvent) => {
    if (!drag.current?.active) return;
    drag.current.active = false;
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (x >= maxX() - 4) { setX(maxX()); onConfirm(); } else setX(0);
  };

  const atEnd = done || x >= maxX() - 4;
  const progress = maxX() ? x / maxX() : 0;

  return (
    <div
      ref={trackRef}
      className="relative h-14 rounded-full overflow-hidden select-none bg-gradient-to-r from-[#FEBF46] to-[#F59E0B]"
      style={{ touchAction: 'none', boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}
    >
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-12">
        <span className={`text-white font-bold text-[15px] tracking-wide ${busy || done ? '' : 'animate-pulse'}`} style={{ opacity: 1 - progress * 0.9 }}>
          {busy ? '…' : done ? '' : label}
        </span>
      </div>
      <div
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        className="absolute top-1 left-1 h-12 w-12 rounded-full bg-white shadow-md flex items-center justify-center cursor-grab active:cursor-grabbing"
        style={{ transform: `translateX(${x}px)`, transition: drag.current?.active ? 'none' : 'transform 0.2s ease-out' }}
      >
        {busy ? <Loader2 className="w-5 h-5 text-[#F59E0B] animate-spin" />
          : atEnd ? <Check className="w-5 h-5 text-[#16A34A]" />
          : <ChevronsRight className="w-5 h-5 text-[#F59E0B]" />}
      </div>
    </div>
  );
}
