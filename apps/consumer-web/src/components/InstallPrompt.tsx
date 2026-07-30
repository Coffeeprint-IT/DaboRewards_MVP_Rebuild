import { useState, useEffect } from 'react';
import { Download, X } from 'lucide-react';

// Non-standard browser event — typed locally so we avoid any external dep
interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

const DISMISSED_KEY = 'dabo_pwa_install_dismissed';

/**
 * A2HS (Add-to-Home-Screen) install banner.
 *
 * Shows a non-blocking bottom banner when the browser fires
 * `beforeinstallprompt`. Permanently hidden once the user dismisses it
 * or accepts the native install prompt.
 *
 * Renders nothing on browsers that don't support PWA install (iOS Safari,
 * Firefox, etc.) or when the app is already running in standalone mode.
 */
export function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Already installed (standalone / fullscreen PWA mode)
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      ('standalone' in window.navigator && (window.navigator as { standalone?: boolean }).standalone === true);

    if (isStandalone) return;

    // User previously dismissed permanently
    if (localStorage.getItem(DISMISSED_KEY)) return;

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      // Small delay so the prompt doesn't pop up before the page settles
      setTimeout(() => setVisible(true), 3000);
    };

    window.addEventListener('beforeinstallprompt', handler);

    // Hide banner once the app is installed via any means
    const installedHandler = () => {
      setVisible(false);
      setDeferredPrompt(null);
    };
    window.addEventListener('appinstalled', installedHandler);

    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', installedHandler);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      localStorage.setItem(DISMISSED_KEY, '1');
    }
    setVisible(false);
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    localStorage.setItem(DISMISSED_KEY, '1');
    setVisible(false);
  };

  if (!visible || !deferredPrompt) return null;

  return (
    // Sits above BottomNav (which is h-16 = 64px + safe area inset)
    <div
      className="fixed bottom-20 left-4 right-4 z-50 animate-in slide-in-from-bottom-4 duration-300"
      role="dialog"
      aria-label="Install DaboRewards app"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-gray-100 p-4 flex items-center gap-4">
        {/* Brand icon */}
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex-shrink-0 flex items-center justify-center">
          <Download className="w-6 h-6 text-white" />
        </div>

        {/* Text */}
        <div className="flex-1 min-w-0">
          <p className="text-gray-900 font-bold text-sm">Add to Home Screen</p>
          <p className="text-gray-500 text-xs truncate">Scan &amp; earn rewards faster</p>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleInstall}
            className="bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white text-xs font-bold px-4 py-2 rounded-full"
          >
            Install
          </button>
          <button
            onClick={handleDismiss}
            className="p-1.5 text-gray-400 hover:text-gray-600 rounded-full"
            aria-label="Dismiss install prompt"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
