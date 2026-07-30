import { useNavigate } from 'react-router';
import { WifiOff, RefreshCw } from 'lucide-react';

/**
 * /offline — shown by the service worker when a navigation request
 * cannot be fulfilled from cache and the network is unavailable.
 * Also reachable as a normal React route for testing or manual navigation.
 */
export function Offline() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#F3ECFF] to-[#FEFEFE] flex flex-col items-center justify-center px-6">
      {/* Icon */}
      <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-[#8215E8]/20 to-[#5B0EA6]/10 flex items-center justify-center mb-8">
        <WifiOff className="w-12 h-12 text-[#8215E8]" />
      </div>

      {/* Copy */}
      <h1 className="text-3xl font-bold text-gray-900 text-center mb-3">
        You're offline
      </h1>
      <p className="text-gray-600 text-center text-base max-w-xs leading-relaxed mb-10">
        Check your internet connection and try again. Your earned rewards are safe.
      </p>

      {/* Actions */}
      <div className="w-full max-w-xs space-y-3">
        <button
          onClick={() => window.location.reload()}
          className="w-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white py-4 rounded-full font-bold text-base flex items-center justify-center gap-2 shadow-lg"
        >
          <RefreshCw className="w-5 h-5" />
          Try again
        </button>
        <button
          onClick={() => navigate('/')}
          className="w-full bg-white text-[#8215E8] border border-[#8215E8]/30 py-4 rounded-full font-semibold text-base"
        >
          Go to home
        </button>
      </div>

      {/* Brand */}
      <p className="text-gray-400 text-xs mt-12">DaboRewards</p>
    </div>
  );
}
