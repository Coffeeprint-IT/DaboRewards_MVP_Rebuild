import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { Gift, X, CheckCircle2, Sparkles, Coins, Package, CalendarClock, FileText, Loader2, Repeat, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../i18n/LanguageContext';
import { categoryLabel } from '../lib/category';
import { redeemReward, hasVisitedMerchant } from '@dabo/services';
import type { Wallet, RewardCatalogItem } from '@dabo/services';

/** Provider chip — "Provided by <partner>" or the DaboRewards Exclusive badge.
 *  provider is populated once reward_catalog.merchant_id ships; until then every
 *  reward reads "DaboRewards Exclusive". Shared by the cards + the detail sheet. */
export function RewardProviderChip({ provider, dark = false }: { provider?: { name: string; logo_url: string | null } | null; dark?: boolean }) {
  const { t } = useTranslation();
  if (provider) {
    return (
      <span className={`inline-flex items-center gap-1.5 max-w-full ${dark ? 'text-white/90' : 'text-gray-500'}`}>
        {provider.logo_url
          ? <img src={provider.logo_url} alt="" className="w-4 h-4 rounded-full object-cover bg-white flex-shrink-0" />
          : <Package className="w-3.5 h-3.5 flex-shrink-0" />}
        <span className="text-[11px] font-semibold truncate">{t('rewards.providedBy', { name: provider.name })}</span>
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-1 ${dark ? 'text-white' : 'text-[#8215E8]'}`}>
      <Sparkles className="w-3.5 h-3.5 flex-shrink-0" />
      <span className="text-[11px] font-bold truncate">{t('rewards.exclusive')}</span>
    </span>
  );
}

function Row({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="w-8 h-8 rounded-lg bg-gray-50 flex items-center justify-center flex-shrink-0">{icon}</div>
      <span className="text-gray-500 text-sm flex-1">{label}</span>
      <span className="text-gray-900 text-sm font-bold text-right">{value}</span>
    </div>
  );
}

/**
 * Rich reward detail + redemption bottom sheet. Shared by the Rewards tab
 * preview and the full Reward Catalogue so both show the same premium view.
 */
export function RewardDetailSheet({
  reward, wallet, onClose, onRedeemed, onViewRewards,
}: {
  reward: RewardCatalogItem;
  wallet: Wallet | null;
  onClose: () => void;
  onRedeemed: () => void;
  /** Optional: handle the success CTA (e.g. switch to "My Rewards" tab).
   *  Falls back to navigating to /rewards. */
  onViewRewards?: () => void;
}) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [redeeming, setRedeeming]       = useState(false);
  const [redeemResult, setRedeemResult] = useState<'success' | 'insufficient_points' | 'out_of_stock' | 'limit_reached' | 'not_eligible' | 'error' | null>(null);

  const free  = reward.points_required === 0;
  const gated = !!reward.requires_partner_visit && !!reward.merchant_id;
  // null = checking; true/false = result. Non-gated rewards are always eligible.
  const [eligible, setEligible] = useState<boolean | null>(gated ? null : true);
  useEffect(() => {
    if (!gated || !user || !reward.merchant_id) { setEligible(true); return; }
    hasVisitedMerchant(user.id, reward.merchant_id).then(setEligible).catch(() => setEligible(true));
  }, [gated, user, reward.merchant_id]);

  const handleRedeem = async () => {
    if (!user) return;
    setRedeeming(true); setRedeemResult(null);
    try {
      const res = await redeemReward(user.id, reward.id);
      if (res.result === 'redeemed') { setRedeemResult('success'); onRedeemed(); }
      else if (res.result === 'insufficient_points') setRedeemResult('insufficient_points');
      else if (res.result === 'out_of_stock')         setRedeemResult('out_of_stock');
      else if (res.result === 'limit_reached')        setRedeemResult('limit_reached');
      else if (res.result === 'not_eligible')       { setRedeemResult('not_eligible'); setEligible(false); }
      else                                            setRedeemResult('error');
    } catch { setRedeemResult('error'); }
    finally { setRedeeming(false); }
  };

  const expiryText = (): string => {
    if (reward.expiry_type === 'days_after_redemption' && reward.expiry_days) return t('rewards.validDaysAfter', { n: reward.expiry_days });
    if ((reward.expiry_type === 'fixed_date' || reward.expiry_type === 'fixed_datetime') && reward.expiry_fixed_date) {
      return t('rewards.validUntil', { date: new Date(reward.expiry_fixed_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) });
    }
    return t('rewards.noExpiry');
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-lg bg-white rounded-t-3xl shadow-2xl max-h-[94vh] overflow-y-auto scrollbar-hide animate-[slideUp_0.25s_ease-out]"
      >
        {redeemResult === 'success' ? (
          <div className="text-center px-6 py-10">
            <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-10 h-10 text-green-500" />
            </div>
            <h3 className="text-gray-900 text-xl font-bold mb-2">{t('rewards.redeemed')}</h3>
            <p className="text-gray-600 text-sm mb-1"><strong>{reward.name}</strong> {t('rewards.hasBeenRedeemed')}</p>
            <p className="text-gray-400 text-sm mb-6">{t('rewards.pointsDeducted', { points: reward.points_required.toLocaleString() })}</p>
            <button onClick={() => { onClose(); onViewRewards ? onViewRewards() : navigate('/rewards'); }} className="w-full bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white py-4 rounded-full font-bold">
              {t('rewards.viewMyRewards')}
            </button>
          </div>
        ) : (
          <>
            {/* HERO */}
            <div className="relative w-full aspect-[16/10] bg-gradient-to-br from-[#FEBF46] to-[#F59E0B] flex items-center justify-center">
              {reward.image_url
                ? <img src={reward.image_url} alt={reward.name} className="absolute inset-0 w-full h-full object-cover" />
                : <Gift className="w-16 h-16 text-white/90" />}
              <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/30 to-transparent pointer-events-none" />
              <button onClick={onClose} className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/40 backdrop-blur text-white flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
              <span className="absolute bottom-3 left-4 bg-white/90 backdrop-blur text-gray-800 text-[11px] font-bold px-2.5 py-1 rounded-full">
                {categoryLabel(t, reward.category)}
              </span>
            </div>

            {/* INFO */}
            <div className="px-6 pt-4 pb-3">
              <div className="mb-2"><RewardProviderChip provider={reward.provider} /></div>
              <h3 className="text-gray-900 text-2xl font-extrabold leading-tight">{reward.name}</h3>
              {reward.description && <p className="text-gray-500 text-[15px] mt-1.5 leading-relaxed">{reward.description}</p>}

              <div className="mt-4 rounded-2xl border border-gray-100 divide-y divide-gray-100">
                <Row icon={<Coins className="w-4 h-4 text-[#F59E0B]" />} label={t('rewards.pointsRequired')} value={free ? t('rewards.free') : `${reward.points_required.toLocaleString()} pts`} />
                <Row icon={<Package className="w-4 h-4 text-[#52B4F7]" />} label={t('rewards.availability')} value={reward.stock_remaining > 0 ? `${reward.stock_remaining} ${t('rewards.left')}` : t('rewards.out')} />
                {reward.max_per_user ? (
                  <Row icon={<Repeat className="w-4 h-4 text-[#8215E8]" />} label={t('rewards.limitPerUser', { n: reward.max_per_user })} value="" />
                ) : null}
                {gated && reward.provider ? (
                  <Row icon={<Lock className="w-4 h-4 text-[#FC6868]" />} label={t('rewards.eligibility')} value={t('rewards.visitToUnlock', { partner: reward.provider.name })} />
                ) : null}
                <Row icon={<CalendarClock className="w-4 h-4 text-[#16A34A]" />} label={t('rewards.validity')} value={expiryText()} />
              </div>

              <div className="mt-4">
                <div className="flex items-center gap-2 mb-1.5">
                  <FileText className="w-4 h-4 text-gray-400" />
                  <span className="text-gray-700 text-sm font-bold">{t('rewards.terms')}</span>
                </div>
                <p className="text-gray-400 text-xs leading-relaxed">{t('rewards.termsDefault')}</p>
              </div>
            </div>

            {/* ACTION */}
            <div className="sticky bottom-0 bg-white border-t border-gray-100 px-6 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+16px)]">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-gray-500 text-sm">{t('rewards.currentPoints')}</span>
                <span className="text-gray-900 font-bold">{(wallet?.points ?? 0).toLocaleString()} pts</span>
              </div>
              {redeemResult === 'insufficient_points' && <p className="text-red-500 text-sm text-center mb-2 font-semibold">{t('rewards.notEnoughPoints')}</p>}
              {redeemResult === 'out_of_stock' && <p className="text-red-500 text-sm text-center mb-2 font-semibold">{t('rewards.outOfStock')}</p>}
              {redeemResult === 'limit_reached' && <p className="text-red-500 text-sm text-center mb-2 font-semibold">{t('rewards.limitReached')}</p>}
              {redeemResult === 'not_eligible' && <p className="text-red-500 text-sm text-center mb-2 font-semibold">{t('rewards.notEligible')}</p>}
              {redeemResult === 'error' && <p className="text-red-500 text-sm text-center mb-2 font-semibold">{t('rewards.somethingWrong')}</p>}

              {gated && eligible === false ? (
                <button disabled className="w-full bg-gray-100 text-gray-500 py-4 rounded-full font-bold text-[15px] flex items-center justify-center gap-2">
                  <Lock className="w-4 h-4" /> {t('rewards.visitToUnlock', { partner: reward.provider?.name ?? '' })}
                </button>
              ) : (
                <button
                  onClick={handleRedeem}
                  disabled={redeeming || eligible === null || reward.stock_remaining <= 0 || (wallet?.points ?? 0) < reward.points_required}
                  className="w-full bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white py-4 rounded-full font-bold text-lg flex items-center justify-center gap-2 disabled:opacity-60"
                  style={{ boxShadow: '0 8px 24px rgba(254,191,70,0.4)' }}
                >
                  {redeeming ? <Loader2 className="w-5 h-5 animate-spin" /> : free ? t('rewards.getItFree') : t('rewards.redeemFor', { points: reward.points_required.toLocaleString() })}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
