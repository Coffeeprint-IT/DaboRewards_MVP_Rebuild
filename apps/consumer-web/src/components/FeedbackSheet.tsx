import { useState } from 'react';
import { X, Star, CheckCircle2, Loader2 } from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext';
import { submitFeedback } from '@dabo/services';

/** Bottom sheet for submitting in-app feedback (rating + category + message). */
export function FeedbackSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [rating, setRating] = useState(0);
  const [category, setCategory] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const CATEGORIES = [
    { key: 'general', label: t('feedback.catGeneral') },
    { key: 'bug', label: t('feedback.catBug') },
    { key: 'idea', label: t('feedback.catIdea') },
    { key: 'reward', label: t('feedback.catReward') },
  ];

  const submit = async () => {
    if (busy || !message.trim()) return;
    setBusy(true); setError('');
    try {
      await submitFeedback(message.trim(), rating || null, category || null);
      setDone(true);
    } catch {
      setError(t('feedback.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full md:max-w-lg bg-white rounded-t-3xl shadow-2xl p-6 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] animate-[slideUp_0.25s_ease-out]">
        {done ? (
          <div className="text-center py-6">
            <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-10 h-10 text-green-500" />
            </div>
            <h3 className="text-gray-900 text-xl font-bold mb-1">{t('feedback.thanksTitle')}</h3>
            <p className="text-gray-500 text-sm mb-6">{t('feedback.thanksBody')}</p>
            <button onClick={onClose} className="w-full py-3.5 rounded-full bg-gray-900 text-white font-semibold">{t('common.done')}</button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-gray-900 text-lg font-bold">{t('feedback.title')}</h3>
              <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-100"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <p className="text-gray-500 text-sm mb-4">{t('feedback.subtitle')}</p>

            {/* Rating */}
            <div className="flex items-center justify-center gap-2 mb-4">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => setRating(n)} className="p-1 active:scale-90 transition-transform">
                  <Star className={`w-8 h-8 ${n <= rating ? 'text-[#FEBF46] fill-[#FEBF46]' : 'text-gray-300'}`} />
                </button>
              ))}
            </div>

            {/* Category */}
            <div className="flex flex-wrap gap-2 mb-4">
              {CATEGORIES.map((c) => (
                <button key={c.key} onClick={() => setCategory(category === c.key ? '' : c.key)}
                  className={`px-3 py-1.5 rounded-full text-sm font-semibold transition-colors ${category === c.key ? 'bg-[#8215E8] text-white' : 'bg-gray-100 text-gray-600'}`}>
                  {c.label}
                </button>
              ))}
            </div>

            {/* Message */}
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t('feedback.placeholder')}
              rows={4}
              className="w-full rounded-2xl border border-gray-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#8215E8]/40 resize-none mb-3"
            />

            {error && <p className="text-red-500 text-sm text-center mb-3 font-semibold">{error}</p>}

            <button onClick={submit} disabled={busy || !message.trim()}
              className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white font-bold disabled:opacity-50 flex items-center justify-center gap-2">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} {t('feedback.submit')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
