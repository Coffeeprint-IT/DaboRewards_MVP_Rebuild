import { PWAWrapper } from '../components/PWAWrapper';
import { ArrowLeft, MapPin, Phone, Globe, Store, ChevronRight, Loader2, Search } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from '../i18n/LanguageContext';
import { listMerchants } from '@dabo/services';
import type { Merchant } from '@dabo/services';

export function Partners() {
  const { t } = useTranslation();
  const navigate  = useNavigate();
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');

  useEffect(() => {
    listMerchants().then(setMerchants).finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() =>
    merchants.filter((m) =>
      m.name.toLowerCase().includes(search.toLowerCase()) ||
      (m.address ?? '').toLowerCase().includes(search.toLowerCase())
    ),
    [merchants, search]
  );

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA]">
        {/* Header */}
        <div className="bg-white border-b border-gray-100 px-6 pt-12 pb-4">
          <div className="flex items-center gap-4 mb-4">
            <button
              onClick={() => navigate(-1)}
              className="p-2 -ml-2 rounded-full hover:bg-gray-100 transition-colors"
            >
              <ArrowLeft className="w-5 h-5 text-gray-700" />
            </button>
            <div>
              <h1 className="text-gray-900 text-2xl font-bold">{t('partners.title')}</h1>
              {!loading && (
                <p className="text-gray-500 text-sm">
                  {merchants.length} partner{merchants.length !== 1 ? 's' : ''}
                </p>
              )}
            </div>
          </div>

          {/* Search — only shown when there are enough partners */}
          {!loading && merchants.length > 3 && (
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('partners.search')}
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-gray-50 border border-gray-100 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8215E8]/40"
              />
            </div>
          )}
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-16 text-center text-gray-400">
            {merchants.length === 0
              ? t('partners.none')
              : t('partners.noMatch', { query: search })}
          </div>
        ) : (
          <div className="px-4 py-4 space-y-3">
            {filtered.map((m) => (
              <button
                key={m.id}
                onClick={() => navigate(`/partners/${m.id}`)}
                className="w-full bg-white rounded-3xl border border-gray-100 shadow-sm text-left overflow-hidden hover:border-[#8215E8]/30 hover:shadow-md active:scale-[0.99] transition-all"
              >
                {/* Top: logo + name + arrow */}
                <div className="flex items-center gap-4 px-5 pt-5 pb-3">
                  <div className={`w-14 h-14 rounded-2xl flex-shrink-0 overflow-hidden flex items-center justify-center ${m.logo_url ? 'bg-white' : 'bg-gradient-to-br from-[#8215E8] to-[#5B0EA6]'}`}>
                    {m.logo_url
                      ? <img src={m.logo_url} alt={m.name} className="w-full h-full object-cover" />
                      : <span className="text-white text-xl font-bold">{m.name.charAt(0).toUpperCase()}</span>
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-gray-900 font-bold text-base leading-tight truncate">{m.name}</h3>
                    {m.description && (
                      <p className="text-gray-400 text-xs mt-0.5 line-clamp-2 leading-relaxed">{m.description}</p>
                    )}
                  </div>
                  <ChevronRight className="w-5 h-5 text-gray-300 flex-shrink-0" />
                </div>

                {/* Middle: location / phone / website — stacked for readability */}
                {(m.address || m.phone || m.website) && (
                  <div className="px-5 pb-4 space-y-1.5">
                    {m.address && (
                      <div className="flex items-start gap-2 text-gray-500 text-sm">
                        <MapPin className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-[#8215E8]" />
                        <span className="line-clamp-2 leading-relaxed">{m.address}</span>
                      </div>
                    )}
                    {m.phone && (
                      <div className="flex items-center gap-2 text-gray-500 text-sm">
                        <Phone className="w-3.5 h-3.5 flex-shrink-0 text-[#8215E8]" />
                        <span>{m.phone}</span>
                      </div>
                    )}
                    {m.website && (
                      <div className="flex items-center gap-2 text-sm">
                        <Globe className="w-3.5 h-3.5 flex-shrink-0 text-[#8215E8]" />
                        {/* Truncate scheme + www, cap width so long URLs never overflow */}
                        <span className="text-[#8215E8] truncate" style={{ maxWidth: '220px' }}>
                          {m.website.replace(/^https?:\/\/(www\.)?/, '')}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Bottom: View Outlets CTA — always visible, contained inside card */}
                <div className="border-t border-gray-50 px-5 py-3 flex items-center gap-2 bg-[#F8F9FA]">
                  <Store className="w-4 h-4 text-[#8215E8]" />
                  <span className="text-[#8215E8] text-sm font-semibold flex-1">{t('partners.viewOutlets')}</span>
                  <ChevronRight className="w-4 h-4 text-[#8215E8]" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </PWAWrapper>
  );
}
