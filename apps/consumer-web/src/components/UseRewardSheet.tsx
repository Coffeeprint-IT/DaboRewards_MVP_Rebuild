import { useState } from 'react';
import { X, Gift, Store, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext';
import { useReward } from '@dabo/services';
import type { RedemptionEntry } from '@dabo/services';
import { SlideToConfirm } from './SlideToConfirm';
import { categoryLabel } from '../lib/category';
import { formatDate, formatTime } from '../lib/datetime';

/**
 * "Use Now" confirmation sheet (Grab Pay-Bill style). Shows the reward + merchant
 * branding + code, and a slide-to-confirm that marks the reward used server-side.
 * Keeps the reward's visual identity across confirm → success.
 */
export function UseRewardSheet({
  redemption, onClose, onUsed,
}: {
  redemption: RedemptionEntry;
  onClose: () => void;
  onUsed: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [usedAt, setUsedAt] = useState<string | null>(null);
  const [error, setError] = useState('');

  const r = redemption;
  const providerName = r.merchant_name ?? 'DaboRewards';

  const confirm = async () => {
    if (busy || done) return;
    setBusy(true); setError('');
    try {
      const res = await useReward(r.id);
      if (res.result === 'used') { setUsedAt(res.used_at); setDone(true); onUsed(); }
      else if (res.result === 'already_used') setError(t('rewards.alreadyUsedErr'));
      else if (res.result === 'expired') setError(t('rewards.expiredMsg'));
      else setError(t('rewards.somethingWrong'));
    } catch { setError(t('rewards.somethingWrong')); }
    finally { setBusy(false); }
  };

  /* Shared reward identity block — reused on the confirm + success screens so the
     image never disappears mid-journey. */
  const RewardIdentity = ({ big = false }: { big?: boolean }) => (
    <div className={`flex items-center gap-4 ${big ? 'flex-col text-center' : ''}`}>
      <div className={`${big ? 'w-28 h-28' : 'w-20 h-20'} rounded-2xl overflow-hidden flex items-center justify-center flex-shrink-0 bg-gradient-to-br from-[#FEBF46] to-[#F59E0B] shadow-md`}>
        {r.reward_image ? <img src={r.reward_image} alt="" className="w-full h-full object-cover" /> : <Gift className={`${big ? 'w-12 h-12' : 'w-9 h-9'} text-white`} />}
      </div>
      <div className={`${big ? '' : 'flex-1'} min-w-0`}>
        <h4 className="text-gray-900 font-bold text-xl leading-tight">{r.reward_name}</h4>
        {r.reward_category && (
          <span className="inline-block mt-2 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#8215E8]/10 text-[#8215E8]">
            {categoryLabel(t, r.reward_category)}
          </span>
        )}
        <div className={`flex items-center gap-1.5 mt-2 ${big ? 'justify-center' : ''}`}>
          <div className="w-5 h-5 rounded-full overflow-hidden bg-white ring-1 ring-gray-200 flex items-center justify-center flex-shrink-0">
            {r.merchant_logo ? <img src={r.merchant_logo} alt="" className="w-full h-full object-contain" /> : <Store className="w-3 h-3 text-[#8215E8]" />}
          </div>
          <span className="text-gray-500 text-xs font-semibold">{t('rewards.providedBy', { name: providerName })}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-lg bg-white rounded-t-3xl shadow-2xl p-6 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] animate-[slideUp_0.25s_ease-out]"
      >
        {done ? (
          <div className="text-center py-2">
            <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-11 h-11 text-green-500" />
            </div>
            <h3 className="text-gray-900 text-xl font-extrabold mb-5">{t('rewards.markedUsed')}</h3>

            <div className="mb-5"><RewardIdentity big /></div>

            <div className="inline-flex flex-col items-center gap-0.5 mb-6">
              <span className="text-gray-400 text-xs font-semibold uppercase tracking-wide">{t('rewards.usedOn')}</span>
              <span className="text-gray-700 text-sm font-bold">
                {usedAt ? `${formatDate(usedAt)} · ${formatTime(usedAt)}` : '—'}
              </span>
            </div>

            <button onClick={onClose} className="w-full py-3.5 rounded-full bg-gray-900 text-white font-semibold">
              {t('rewards.backToRewards')}
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-gray-900 text-lg font-bold">{t('rewards.useTitle')}</h3>
              <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-100"><X className="w-5 h-5 text-gray-600" /></button>
            </div>

            <div className="mb-5"><RewardIdentity /></div>

            {/* Code */}
            <div className="rounded-2xl border-2 border-dashed border-[#8215E8]/30 bg-[#8215E8]/5 p-4 text-center mb-4">
              <p className="text-gray-500 text-[11px] font-semibold uppercase tracking-wide mb-1">{t('rewards.redemptionCode')}</p>
              <p className="text-gray-900 font-mono font-extrabold text-xl tracking-widest">{r.redemption_code ?? '—'}</p>
            </div>

            {/* Strong warning */}
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 mb-4">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-amber-900 text-[13px] font-bold leading-snug">{t('rewards.useWarning')}</p>
                  <p className="text-amber-700/90 text-xs leading-snug mt-1">{t('rewards.useWarning2')}</p>
                </div>
              </div>
            </div>

            {error && <p className="text-red-500 text-sm text-center mb-3 font-semibold">{error}</p>}

            <SlideToConfirm label={t('rewards.slideToUse')} onConfirm={confirm} busy={busy} done={done} />
          </>
        )}
      </div>
    </div>
  );
}
