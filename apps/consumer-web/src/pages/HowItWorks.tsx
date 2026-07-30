import { useNavigate } from 'react-router';
import { QrCode, ArrowRight, ChevronLeft } from 'lucide-react';
import { HOW_IT_WORKS_STEPS as STEPS } from '../data/howItWorksSteps';

export function HowItWorks() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-white font-sans">
      {/* ── Navbar ─────────────────────────────────────────────────────────── */}
      <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur border-b border-gray-100">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <button onClick={() => navigate('/')} className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center">
              <QrCode className="w-5 h-5 text-white" />
            </div>
            <span className="text-gray-900 font-extrabold text-xl tracking-tight">DaboRewards</span>
          </button>
          <button
            onClick={() => navigate('/register')}
            className="bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-semibold text-sm px-5 py-2.5 rounded-xl shadow-md"
          >
            Sign Up Free
          </button>
        </div>
      </nav>

      {/* ── Hero ───────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#F3ECFF] via-[#FAF7FF] to-white pt-16 pb-20 px-6">
        <div className="absolute top-0 right-0 w-96 h-96 bg-[#8215E8]/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3" />
        <div className="relative max-w-3xl mx-auto text-center">
          <button
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1 text-gray-500 hover:text-gray-700 transition-colors mb-6"
          >
            <ChevronLeft className="w-5 h-5" />
            <span className="text-sm font-medium">Back to home</span>
          </button>
          <h1 className="text-4xl md:text-6xl font-extrabold text-gray-900 leading-tight mb-5">How It Works</h1>
          <p className="text-lg text-gray-600 max-w-xl mx-auto leading-relaxed">
            Five simple steps to start scanning, earning, and winning rewards at your favourite merchants across Malaysia.
          </p>
        </div>
      </section>

      {/* ── Steps ──────────────────────────────────────────────────────────── */}
      <section className="py-20 px-6 bg-white">
        <div className="max-w-3xl mx-auto space-y-6">
          {STEPS.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.n}
                className="relative flex items-start gap-5 rounded-3xl border border-gray-100 p-6 md:p-8 hover:border-[#8215E8]/20 hover:shadow-lg transition-all"
              >
                <div
                  className="flex-shrink-0 w-14 h-14 rounded-2xl flex items-center justify-center"
                  style={{ backgroundColor: s.bg }}
                >
                  <Icon className="w-7 h-7" style={{ color: s.color }} />
                </div>
                <div className="flex-1">
                  <div className="text-sm font-bold tracking-widest mb-1" style={{ color: s.color }}>STEP {s.n}</div>
                  <h3 className="text-gray-900 font-bold text-xl mb-2">{s.title}</h3>
                  <p className="text-gray-600 leading-relaxed">{s.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── CTA ────────────────────────────────────────────────────────────── */}
      <section className="py-24 px-6 bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-8 left-8 w-48 h-48 rounded-full bg-white blur-2xl" />
          <div className="absolute bottom-8 right-8 w-64 h-64 rounded-full bg-[#FEBF46] blur-2xl" />
        </div>
        <div className="relative max-w-2xl mx-auto text-center text-white">
          <div className="w-20 h-20 rounded-3xl bg-white/20 flex items-center justify-center mx-auto mb-6">
            <QrCode className="w-10 h-10 text-white" />
          </div>
          <h2 className="text-3xl md:text-4xl font-extrabold mb-5">Ready to start earning?</h2>
          <p className="text-white/80 text-lg mb-10 max-w-md mx-auto">
            It's free, fast, and rewarding. Join thousands of Malaysians already earning rewards.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              onClick={() => navigate('/register')}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-[#FEBF46] text-gray-900 font-bold text-lg px-10 py-4 rounded-full shadow-xl"
            >
              Create Free Account
              <ArrowRight className="w-5 h-5" />
            </button>
            <button
              onClick={() => navigate('/partners')}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-white/15 border border-white/30 text-white font-bold text-lg px-10 py-4 rounded-full hover:bg-white/25 transition-colors"
            >
              Browse Partners
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
