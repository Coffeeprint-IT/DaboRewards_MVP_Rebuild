import { useEffect } from 'react';
import { useSearchParams } from 'react-router';

/**
 * Smooth-scrolls to the element whose id matches the `?section=` query param.
 *
 * Pages opt in by calling useSectionScroll([ready]) and giving their target
 * sections an `id`. This powers the deep-link/scroll behaviour for wallet tiles
 * (Points → #reward-catalog, Tokens → #games) and the Daily Streak reminder
 * (→ #daily-streak) from a single reusable place.
 *
 * Pass a readiness flag (e.g. !loading) in `deps` so the scroll runs again once
 * the section has actually rendered. Works inside the desktop phone-frame scroll
 * container and the mobile window alike (scrollIntoView walks to the nearest
 * scrollable ancestor).
 */
export function useSectionScroll(deps: ReadonlyArray<unknown> = []): void {
  const [params] = useSearchParams();
  const section = params.get('section');

  useEffect(() => {
    if (!section) return;
    const raf = requestAnimationFrame(() => {
      const el = document.getElementById(section);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, ...deps]);
}
