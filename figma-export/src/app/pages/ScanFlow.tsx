import { useState } from 'react';
import { QrCode, CheckCircle2, XCircle, Zap, Stamp, ArrowLeft } from 'lucide-react';
import { PWAWrapper } from '../components/PWAWrapper';
import { useNavigate } from 'react-router';

type FlowState = 'scanning' | 'success' | 'login-required' | 'claimed' | 'already-redeemed';

export function ScanFlow() {
  const navigate = useNavigate();
  const [flowState, setFlowState] = useState<FlowState>('scanning');
  const [qrCode] = useState('QR-' + Math.random().toString(36).substr(2, 9));

  // Simulate QR scan
  const handleScan = (isUsed: boolean) => {
    if (isUsed) {
      setFlowState('already-redeemed');
    } else {
      setFlowState('success');
    }
  };

  const handleLogin = () => {
    // Simulate login and claim
    setTimeout(() => {
      setFlowState('claimed');
    }, 500);
  };

  const handleDone = () => {
    navigate('/');
  };

  if (flowState === 'scanning') {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex flex-col">
          {/* Header */}
          <div className="p-6 pt-12">
            <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-gray-600 mb-6">
              <ArrowLeft className="w-5 h-5" />
              <span>Back</span>
            </button>
            <h1 className="text-gray-900 text-2xl font-bold text-center">Scan QR Code</h1>
            <p className="text-gray-600 text-center mt-2">Position QR code in the frame</p>
          </div>

          {/* Scanner Frame */}
          <div className="flex-1 flex items-center justify-center px-6">
            <div className="relative w-full max-w-sm">
              <div
                className="relative aspect-square rounded-3xl overflow-hidden border-4 border-[#9A4EF9]"
                style={{
                  boxShadow: '0 0 0 4px rgba(154, 78, 249, 0.2), 0 8px 32px rgba(154, 78, 249, 0.3)',
                }}
              >
                <div className="absolute inset-0 bg-gradient-to-br from-[#9A4EF9]/10 to-transparent" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <QrCode className="w-32 h-32 text-white/20" />
                </div>

                {/* Scanning Line Animation */}
                <div
                  className="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#FEBF46] to-transparent"
                  style={{
                    animation: 'scan 2s ease-in-out infinite',
                  }}
                />
              </div>

              {/* Corner Brackets */}
              <div className="absolute top-0 left-0 w-8 h-8 border-l-4 border-t-4 border-[#FEBF46] rounded-tl-3xl" />
              <div className="absolute top-0 right-0 w-8 h-8 border-r-4 border-t-4 border-[#FEBF46] rounded-tr-3xl" />
              <div className="absolute bottom-0 left-0 w-8 h-8 border-l-4 border-b-4 border-[#FEBF46] rounded-bl-3xl" />
              <div className="absolute bottom-0 right-0 w-8 h-8 border-r-4 border-b-4 border-[#FEBF46] rounded-br-3xl" />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="p-6 space-y-3">
            <button
              onClick={() => handleScan(false)}
              className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-[#F8F9FA] py-4 rounded-full font-bold"
              style={{
                boxShadow: '0 8px 24px rgba(254, 191, 70, 0.4)',
              }}
            >
              Simulate Valid QR Scan
            </button>
            <button
              onClick={() => handleScan(true)}
              className="w-full bg-gray-100 border border-gray-300 text-gray-900 py-4 rounded-full font-bold"
            >
              Simulate Used QR Code
            </button>
          </div>

          <style>{`
            @keyframes scan {
              0%, 100% { top: 0; }
              50% { top: calc(100% - 4px); }
            }
          `}</style>
        </div>
      </PWAWrapper>
    );
  }

  if (flowState === 'success') {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center px-6">
          <div className="w-full max-w-md">
            {/* Success Icon */}
            <div className="flex justify-center mb-8 animate-bounce-in">
              <div
                className="w-24 h-24 rounded-full bg-gradient-to-br from-[#4ADE80] to-[#22C55E] flex items-center justify-center"
                style={{
                  boxShadow: '0 8px 32px rgba(74, 222, 128, 0.4)',
                }}
              >
                <CheckCircle2 className="w-12 h-12 text-gray-900" />
              </div>
            </div>

            <h1 className="text-gray-900 text-2xl font-bold text-center mb-2">QR Scanned Successfully!</h1>
            <p className="text-gray-600 text-center mb-2">Great! Here's what you'll earn:</p>
            <p className="text-gray-400 text-center text-sm mb-8">Code: {qrCode}</p>

            {/* Reward Preview */}
            <div
              className="rounded-3xl bg-white backdrop-blur-sm border border-gray-200 p-6 mb-8 animate-slide-up"
              style={{
                // shadow-sm,
              }}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-2xl bg-[#9A4EF9]/10 border border-[#9A4EF9]/30 transform transition-transform hover:scale-105">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#9A4EF9]/20 flex items-center justify-center">
                      <Zap className="w-5 h-5 text-[#9A4EF9]" />
                    </div>
                    <span className="text-gray-900 font-semibold">Token</span>
                  </div>
                  <span className="text-[#9A4EF9] text-xl font-bold">+1</span>
                </div>

                <div className="flex items-center justify-between p-4 rounded-2xl bg-[#52B4F7]/10 border border-[#52B4F7]/30 transform transition-transform hover:scale-105">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#52B4F7]/20 flex items-center justify-center">
                      <Stamp className="w-5 h-5 text-[#52B4F7]" />
                    </div>
                    <span className="text-gray-900 font-semibold">Stamp</span>
                  </div>
                  <span className="text-[#52B4F7] text-xl font-bold">+1</span>
                </div>
              </div>
            </div>

            <div className="bg-[#FEBF46]/10 border border-[#FEBF46]/30 rounded-2xl p-4 mb-6">
              <p className="text-[#FEBF46] text-center text-sm font-semibold">
                ⚠️ Login required to claim your reward
              </p>
              <p className="text-gray-600 text-center text-xs mt-2">
                This QR code is single-use globally. Once claimed, no other user can use it.
              </p>
            </div>

            <div className="space-y-3">
              <button
                onClick={handleLogin}
                className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-[#F8F9FA] py-4 rounded-full font-bold text-lg transform transition-transform active:scale-95"
                style={{
                  boxShadow: '0 8px 24px rgba(254, 191, 70, 0.4)',
                }}
              >
                Login to Claim
              </button>
              <button
                onClick={() => navigate('/account')}
                className="w-full bg-gray-100 border border-gray-300 text-gray-900 py-4 rounded-full font-bold transform transition-transform active:scale-95"
              >
                Register New Account
              </button>
            </div>
          </div>

          <style>{`
            @keyframes bounce-in {
              0% { transform: scale(0); }
              50% { transform: scale(1.1); }
              100% { transform: scale(1); }
            }
            @keyframes slide-up {
              from { opacity: 0; transform: translateY(20px); }
              to { opacity: 1; transform: translateY(0); }
            }
            .animate-bounce-in {
              animation: bounce-in 0.6s cubic-bezier(0.68, -0.55, 0.265, 1.55);
            }
            .animate-slide-up {
              animation: slide-up 0.4s ease-out;
            }
          `}</style>
        </div>
      </PWAWrapper>
    );
  }

  if (flowState === 'claimed') {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center px-6">
          <div className="w-full max-w-md text-center">
            <div className="flex justify-center mb-8 animate-bounce-in">
              <div
                className="w-32 h-32 rounded-full bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7] flex items-center justify-center relative"
                style={{
                  boxShadow: '0 16px 48px rgba(154, 78, 249, 0.5)',
                }}
              >
                <CheckCircle2 className="w-16 h-16 text-gray-900" />
                {/* Confetti effect */}
                <div className="absolute inset-0 animate-pulse">
                  <div className="absolute top-0 left-1/2 w-2 h-2 bg-[#FEBF46] rounded-full animate-confetti-1" />
                  <div className="absolute top-0 left-1/2 w-2 h-2 bg-[#52B4F7] rounded-full animate-confetti-2" />
                  <div className="absolute top-0 left-1/2 w-2 h-2 bg-[#FC6868] rounded-full animate-confetti-3" />
                </div>
              </div>
            </div>

            <h1 className="text-gray-900 text-3xl font-bold mb-2">Reward Claimed!</h1>
            <p className="text-gray-600 mb-8">Your rewards have been added to your wallet</p>

            <div
              className="rounded-3xl bg-white backdrop-blur-sm border border-gray-200 p-6 mb-8"
              style={{
                // shadow-sm,
              }}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-center gap-3 text-[#9A4EF9]">
                  <Zap className="w-6 h-6" />
                  <span className="font-bold text-2xl">+1 Token</span>
                </div>
                <div className="w-16 h-0.5 bg-gray-100 mx-auto" />
                <div className="flex items-center justify-center gap-3 text-[#52B4F7]">
                  <Stamp className="w-6 h-6" />
                  <span className="font-bold text-2xl">+1 Stamp</span>
                </div>
              </div>
            </div>

            <div className="bg-[#4ADE80]/10 border border-[#4ADE80]/30 rounded-2xl p-4 mb-8">
              <p className="text-[#4ADE80] text-sm font-semibold">
                ✓ This QR code is now marked as used globally
              </p>
              <p className="text-gray-600 text-xs mt-1">No other user can claim this reward</p>
            </div>

            <button
              onClick={handleDone}
              className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-[#F8F9FA] py-4 rounded-full font-bold text-lg mb-3 transform transition-transform active:scale-95"
              style={{
                boxShadow: '0 8px 24px rgba(254, 191, 70, 0.4)',
              }}
            >
              View My Wallet
            </button>
            <button
              onClick={() => setFlowState('scanning')}
              className="w-full bg-gray-100 border border-gray-300 text-gray-900 py-4 rounded-full font-bold transform transition-transform active:scale-95"
            >
              Scan Another QR
            </button>
          </div>

          <style>{`
            @keyframes confetti-1 {
              0% { transform: translate(-50%, 0) rotate(0deg); opacity: 1; }
              100% { transform: translate(-100px, 100px) rotate(180deg); opacity: 0; }
            }
            @keyframes confetti-2 {
              0% { transform: translate(-50%, 0) rotate(0deg); opacity: 1; }
              100% { transform: translate(50px, 120px) rotate(-180deg); opacity: 0; }
            }
            @keyframes confetti-3 {
              0% { transform: translate(-50%, 0) rotate(0deg); opacity: 1; }
              100% { transform: translate(100px, 90px) rotate(270deg); opacity: 0; }
            }
            .animate-confetti-1 { animation: confetti-1 1s ease-out infinite; }
            .animate-confetti-2 { animation: confetti-2 1.2s ease-out infinite; animation-delay: 0.1s; }
            .animate-confetti-3 { animation: confetti-3 1.1s ease-out infinite; animation-delay: 0.2s; }
          `}</style>
        </div>
      </PWAWrapper>
    );
  }

  if (flowState === 'already-redeemed') {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center px-6">
          <div className="w-full max-w-md text-center">
            <div className="flex justify-center mb-8 animate-shake">
              <div
                className="w-24 h-24 rounded-full bg-[#FC6868]/10 border-4 border-[#FC6868]/50 flex items-center justify-center"
                style={{
                  boxShadow: '0 8px 32px rgba(252, 104, 104, 0.3)',
                }}
              >
                <XCircle className="w-12 h-12 text-[#FC6868]" />
              </div>
            </div>

            <h1 className="text-gray-900 text-2xl font-bold mb-2">Already Redeemed</h1>
            <p className="text-gray-600 mb-8">This QR code has already been claimed</p>

            <div
              className="rounded-3xl bg-white border border-gray-200 p-8 mb-8"
              style={{
                // shadow-sm,
              }}
            >
              <QrCode className="w-20 h-20 text-white/10 mx-auto mb-4" />
              <div className="bg-[#FC6868]/10 border border-[#FC6868]/30 rounded-xl p-3">
                <p className="text-[#FC6868] text-sm font-semibold">Global Single-Use QR</p>
                <p className="text-gray-600 text-xs mt-1">
                  Each QR code can only be claimed once by any user
                </p>
              </div>
            </div>

            <button
              onClick={() => setFlowState('scanning')}
              className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-[#F8F9FA] py-4 rounded-full font-bold mb-3 transform transition-transform active:scale-95"
              style={{
                boxShadow: '0 8px 24px rgba(254, 191, 70, 0.4)',
              }}
            >
              Scan Another QR Code
            </button>
            <button
              onClick={() => navigate('/')}
              className="w-full bg-gray-100 border border-gray-300 text-gray-900 py-4 rounded-full font-bold transform transition-transform active:scale-95"
            >
              Back to Home
            </button>
          </div>

          <style>{`
            @keyframes shake {
              0%, 100% { transform: translateX(0); }
              25% { transform: translateX(-10px); }
              75% { transform: translateX(10px); }
            }
            .animate-shake {
              animation: shake 0.4s ease-in-out;
            }
          `}</style>
        </div>
      </PWAWrapper>
    );
  }

  return null;
}
