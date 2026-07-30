import { PWAWrapper } from '../components/PWAWrapper';
import { ArrowLeft, Gift, Lock, Loader2, Search, X } from 'lucide-react';
import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../i18n/LanguageContext';
import { categoryLabel } from '../lib/category';
import { getWallet, listRewardCatalog } from '@dabo/services';
import type { Wallet, RewardCatalogItem } from '@dabo/services';
import { RewardDetailSheet, RewardProviderChip } from '../components/RewardDetailSheet';

// Canonical category order mirrors the admin reward-catalog category list.
const CATEGORY_ORDER = ['Voucher', 'Gift Card', 'Food & Beverage', 'Health & Beauty', 'Lifestyle', 'Electronics', 'Other'];
const CATEGORY_GRADIENTS = [
  'from-[#FEBF46] to-[#F59E0B]',
  'from-[#8215E8] to-[#5B0EA6]',
  'from-[#FC6868] to-[#DC2626]',
  'from-[#4ADE80] to-[#16A34A]',
  'from-[#52B4F7] to-[#2563EB]',
];
const gradientFor = (i: number) => CATEGORY_GRADIENTS[i % CATEGORY_GRADIENTS.length];
function categoryRank(name: string): number {
  const i = CATEGORY_ORDER.findIndex((c) => c.toLowerCase() === name.toLowerCase());
  return i === -1 ? CATEGORY_ORDER.length : i;
}

export function RewardsCatalog() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useTranslation();
  const [wallet, setWallet]   = useState<Wallet | null>(null);
  const [catalog, setCatalog] = useState<RewardCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery]     = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [detail, setDetail]   = useState<RewardCatalogItem | null>(null);

  const refresh = () => {
    if (!user) return;
    getWallet(user.id).then(setWallet).catch(() => null);
    listRewardCatalog().then(setCatalog).catch(() => null);
  };

  useEffect(() => {
    if (!user) return;
    Promise.all([
      getWallet(user.id).then(setWallet),
      listRewardCatalog().then(setCatalog),
    ]).finally(() => setLoading(false));
  }, [user]);

  const categories = useMemo(() => {
    const set = new Set(catalog.map((r) => (r.category || 'Other').trim() || 'Other'));
    return Array.from(set).sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b));
  }, [catalog]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = catalog.filter((r) => {
      const cat = (r.category || 'Other').trim() || 'Other';
      if (activeCategory !== 'all' && cat !== activeCategory) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || (r.description ?? '').toLowerCase().includes(q);
    });
    const byCat = new Map<string, RewardCatalogItem[]>();
    for (const r of filtered) {
      const cat = (r.category || 'Other').trim() || 'Other';
      (byCat.get(cat) ?? byCat.set(cat, []).get(cat)!).push(r);
    }
    return Array.from(byCat.entries()).sort(([a], [b]) => categoryRank(a) - categoryRank(b) || a.localeCompare(b));
  }, [catalog, query, activeCategory]);

  const totalShown = grouped.reduce((n, [, items]) => n + items.length, 0);

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA] pb-10">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-6 pt-12 pb-4">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate(-1)} className="p-2 -ml-2 rounded-full hover:bg-gray-100">
              <ArrowLeft className="w-6 h-6 text-gray-700" />
            </button>
            <div>
              <h1 className="text-gray-900 text-2xl font-bold">{t('catalog.title')}</h1>
              <p className="text-gray-500 text-sm mt-0.5">{t('catalog.subtitle')}</p>
            </div>
          </div>

          {/* Search */}
          <div className="mt-4 relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('catalog.search')}
              className="w-full pl-11 pr-9 py-2.5 rounded-2xl border border-gray-200 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8215E8]/40 text-gray-900 text-sm"
            />
            {query && (
              <button onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-gray-200">
                <X className="w-4 h-4 text-gray-400" />
              </button>
            )}
          </div>

          {/* Category filter chips */}
          {categories.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1">
              <button
                onClick={() => setActiveCategory('all')}
                className={`flex-shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${activeCategory === 'all' ? 'bg-[#8215E8] text-white' : 'bg-gray-100 text-gray-600'}`}
              >
                {t('catalog.all')}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`flex-shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${activeCategory === cat ? 'bg-[#8215E8] text-white' : 'bg-gray-100 text-gray-600'}`}
                >
                  {categoryLabel(t, cat)}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
        ) : catalog.length === 0 ? (
          <div className="text-center py-16 text-gray-400">{t('catalog.noRewards')}</div>
        ) : totalShown === 0 ? (
          <div className="text-center py-16 text-gray-400">{t('catalog.noMatch', { query })}</div>
        ) : (
          <div className="px-5 py-5 space-y-7">
            {grouped.map(([category, items], gi) => (
              <section key={category}>
                <div className="flex items-center justify-between mb-3 px-1">
                  <h2 className="text-gray-900 text-lg font-bold">{categoryLabel(t, category)}</h2>
                  <span className="text-gray-400 text-xs font-semibold">{items.length}</span>
                </div>
                <div className="grid grid-cols-2 gap-3.5">
                  {items.map((reward) => {
                    const canAfford = (wallet?.points ?? 0) >= reward.points_required;
                    const inStock   = reward.stock_remaining > 0;
                    return (
                      <button
                        key={reward.id}
                        onClick={() => setDetail(reward)}
                        disabled={!inStock}
                        className={`group relative rounded-3xl overflow-hidden bg-white border border-gray-200/80 text-left w-full shadow-sm transition-all ${inStock ? 'hover:shadow-lg hover:border-[#8215E8]/30 active:scale-[0.98]' : 'opacity-70 cursor-not-allowed'}`}
                      >
                        <div className={`relative w-full aspect-[4/3] bg-gradient-to-br ${gradientFor(gi)} flex items-center justify-center`}>
                          {reward.image_url
                            ? <img src={reward.image_url} alt={reward.name} loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                            : <Gift className="w-10 h-10 text-white/90" />}
                          {!inStock
                            ? <span className="absolute top-2 right-2 bg-black/70 text-white text-[10px] px-2 py-0.5 rounded-full font-bold">{t('rewards.out')}</span>
                            : !canAfford && <span className="absolute top-2 right-2 bg-white/90 text-gray-500 rounded-full p-1"><Lock className="w-3 h-3" /></span>}
                        </div>
                        <div className="p-3">
                          <h3 className="text-gray-900 font-bold text-sm leading-tight line-clamp-1">{reward.name}</h3>
                          <div className="flex items-center justify-between mt-2.5">
                            {reward.points_required > 0 ? (
                              <span className="inline-flex items-baseline gap-1">
                                <span className={`text-base font-extrabold ${canAfford ? 'text-[#F59E0B]' : 'text-gray-400'}`}>{reward.points_required.toLocaleString()}</span>
                                <span className="text-gray-400 text-[10px] font-semibold">pts</span>
                              </span>
                            ) : (
                              <span className="text-base font-extrabold text-[#16A34A]">{t('rewards.free')}</span>
                            )}
                            {inStock && <span className="text-gray-400 text-[10px]">{reward.stock_remaining} {t('rewards.left')}</span>}
                          </div>
                          <div className="mt-2 pt-2 border-t border-gray-100">
                            <RewardProviderChip provider={reward.provider} />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {detail && (
        <RewardDetailSheet
          reward={detail}
          wallet={wallet}
          onClose={() => setDetail(null)}
          onRedeemed={refresh}
        />
      )}
    </PWAWrapper>
  );
}
