import { useState } from 'react';
import { PWAWrapper } from '../components/PWAWrapper';
import { Trophy, Zap, Coins, Ticket, Sparkles, History } from 'lucide-react';

interface SpinResult {
  type: 'points' | 'tokens' | 'tickets';
  amount: number;
}

export function Game() {
  const [isSpinning, setIsSpinning] = useState(false);
  const [result, setResult] = useState<SpinResult | null>(null);
  const [spinsLeft, setSpinsLeft] = useState(3);

  const prizes = [
    { label: '100 Points', color: '#FEBF46' },
    { label: '1 Token', color: '#9A4EF9' },
    { label: '50 Points', color: '#FEBF46' },
    { label: '1 Ticket', color: '#FC6868' },
    { label: '200 Points', color: '#FEBF46' },
    { label: '2 Tokens', color: '#9A4EF9' },
    { label: '500 Points', color: '#FEBF46' },
    { label: '5 Tokens', color: '#9A4EF9' },
  ];

  const handleSpin = () => {
    if (spinsLeft <= 0) return;

    setIsSpinning(true);
    setResult(null);

    setTimeout(() => {
      const randomResult: SpinResult = {
        type: Math.random() > 0.5 ? 'points' : Math.random() > 0.5 ? 'tokens' : 'tickets',
        amount: Math.floor(Math.random() * 500) + 50,
      };
      setResult(randomResult);
      setIsSpinning(false);
      setSpinsLeft((prev) => prev - 1);
    }, 3000);
  };

  return (
    <PWAWrapper>
    <div className="min-h-screen bg-[#F8F9FA] pb-24">
      {/* Header */}
      <div className="px-6 pt-12 pb-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-gray-900 text-3xl font-bold">Spin & Win</h1>
            <p className="text-gray-600 mt-2">Try your luck!</p>
          </div>
          <div className="text-right">
            <div className="text-gray-600 text-sm">Spins Left</div>
            <div className="text-[#FEBF46] text-2xl font-bold">{spinsLeft}</div>
          </div>
        </div>
      </div>

      {/* Wheel */}
      <div className="px-6 mb-8">
        <div className="relative aspect-square max-w-sm mx-auto">
          {/* Wheel Container */}
          <div
            className={`relative w-full h-full rounded-full transition-transform duration-3000 ${
              isSpinning ? 'animate-spin' : ''
            }`}
            style={{
              background: 'conic-gradient(from 0deg, #FEBF46 0deg 45deg, #9A4EF9 45deg 90deg, #FEBF46 90deg 135deg, #FC6868 135deg 180deg, #FEBF46 180deg 225deg, #9A4EF9 225deg 270deg, #FEBF46 270deg 315deg, #9A4EF9 315deg 360deg)',
              boxShadow: '0 16px 48px rgba(154, 78, 249, 0.4)',
            }}
          >
            {/* Center Circle */}
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-24 h-24 rounded-full bg-[#F8F9FA] border-4 border-gray-300 flex items-center justify-center">
                <Trophy className="w-12 h-12 text-[#FEBF46]" />
              </div>
            </div>

            {/* Prize Labels */}
            {prizes.map((prize, i) => {
              const angle = (i * 360) / prizes.length;
              return (
                <div
                  key={i}
                  className="absolute top-1/2 left-1/2 origin-left"
                  style={{
                    transform: `rotate(${angle}deg) translateX(100px)`,
                  }}
                >
                  <div
                    className="text-[#F8F9FA] text-xs font-bold whitespace-nowrap"
                    style={{
                      transform: `rotate(${-angle}deg)`,
                    }}
                  >
                    {prize.label}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pointer */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-4">
            <div
              className="w-8 h-12 bg-gradient-to-b from-[#FEBF46] to-[#F59E0B]"
              style={{
                clipPath: 'polygon(50% 100%, 0 0, 100% 0)',
                boxShadow: '0 4px 16px rgba(254, 191, 70, 0.5)',
              }}
            />
          </div>
        </div>
      </div>

      {/* Result Popup */}
      {result && !isSpinning && (
        <div className="px-6 mb-8">
          <div
            className="rounded-3xl bg-gradient-to-br from-[#9A4EF9]/20 to-[#6B2CC7]/10 border-2 border-[#9A4EF9] p-8 text-center animate-bounce"
            style={{
              boxShadow: '0 16px 48px rgba(154, 78, 249, 0.4)',
            }}
          >
            <Sparkles className="w-12 h-12 text-[#FEBF46] mx-auto mb-4" />
            <h2 className="text-gray-900 text-2xl font-bold mb-2">Congratulations!</h2>
            <p className="text-gray-600 mb-4">You won</p>
            <div className="text-[#FEBF46] text-4xl font-bold">
              {result.type === 'points' && <Coins className="w-8 h-8 inline mr-2" />}
              {result.type === 'tokens' && <Zap className="w-8 h-8 inline mr-2" />}
              {result.type === 'tickets' && <Ticket className="w-8 h-8 inline mr-2" />}
              {result.amount} {result.type}
            </div>
          </div>
        </div>
      )}

      {/* Spin Button */}
      <div className="px-6 mb-8">
        <button
          onClick={handleSpin}
          disabled={isSpinning || spinsLeft <= 0}
          className={`w-full py-5 rounded-full font-bold text-lg transition-all ${
            isSpinning || spinsLeft <= 0
              ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
              : 'bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-[#F8F9FA]'
          }`}
          style={{
            boxShadow: isSpinning || spinsLeft <= 0 ? 'none' : '0 8px 24px rgba(254, 191, 70, 0.4)',
          }}
        >
          {isSpinning ? 'Spinning...' : spinsLeft <= 0 ? 'No Spins Left' : 'SPIN (1 Token)'}
        </button>

        {spinsLeft <= 0 && (
          <p className="text-center text-gray-600 text-sm mt-4">
            Complete missions to earn more spins!
          </p>
        )}
      </div>

      {/* History */}
      <div className="px-6 pb-8">
        <h2 className="text-gray-900 text-lg font-bold mb-4 flex items-center gap-2">
          <History className="w-5 h-5 text-[#52B4F7]" />
          Recent Wins
        </h2>
        <div className="space-y-3">
          {[
            { prize: '200 Points', time: '2 mins ago', icon: Coins, color: '#FEBF46' },
            { prize: '1 Token', time: '1 hour ago', icon: Zap, color: '#9A4EF9' },
            { prize: '500 Points', time: '3 hours ago', icon: Coins, color: '#FEBF46' },
          ].map((entry, i) => {
            const Icon = entry.icon;
            return (
              <div
                key={i}
                className="flex items-center justify-between p-4 rounded-2xl bg-white border border-gray-200"
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center"
                    style={{ backgroundColor: `${entry.color}20` }}
                  >
                    <Icon className="w-5 h-5" style={{ color: entry.color }} />
                  </div>
                  <span className="text-gray-900 font-semibold">{entry.prize}</span>
                </div>
                <span className="text-gray-400 text-sm">{entry.time}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
    </PWAWrapper>
  );
}
