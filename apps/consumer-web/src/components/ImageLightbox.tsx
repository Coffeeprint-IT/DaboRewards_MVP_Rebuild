import { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * Lightweight fullscreen image viewer (overlay/modal).
 *
 * Reusable across the app (campaign banners, partner banners, reward art).
 * - Dark backdrop; click backdrop to close; dedicated close button; ESC closes.
 * - Locks background scroll while open (mobile + desktop).
 * - Image is object-contain → preserves aspect ratio, no crop/distortion,
 *   supports portrait & landscape, shows the full resolution provided.
 * - Pure UI: render conditionally from a parent state flag. No route change,
 *   no history entry, no new dependencies. Close just unmounts it.
 */
export function ImageLightbox({ src, alt = '', onClose }: { src: string; alt?: string; onClose: () => void }) {
  // ESC to close + lock background scroll while mounted.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt || 'Image preview'}
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-sm p-4 animate-in fade-in"
    >
      <button
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        aria-label="Close"
        className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
      >
        <X className="w-6 h-6" />
      </button>
      <img
        src={src}
        alt={alt}
        onClick={(e) => e.stopPropagation()}
        className="max-w-full max-h-[90vh] w-auto h-auto object-contain rounded-2xl shadow-2xl select-none"
      />
    </div>
  );
}
