import { PWAWrapper } from '../components/PWAWrapper';
import {
  ArrowLeft, MapPin, Phone, Globe, Loader2, Search,
  Store, Building2, Navigation, CheckCircle2, MapPinned,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from '../i18n/LanguageContext';
import { formatDate, formatTime } from '../lib/datetime';
import { useAuth } from '../context/AuthContext';
import { getMerchantWithOutlets, recordPartnerVisit } from '@dabo/services';
import type { MerchantWithOutlets, ScanLocation } from '@dabo/services';
import { CHECKIN_ENABLED } from '../config/features';

function OutletCard({ outlet }: { outlet: ScanLocation }) {
  const mapsUrl = outlet.latitude && outlet.longitude
    ? `https://maps.google.com/?q=${outlet.latitude},${outlet.longitude}`
    : `https://maps.google.com/?q=${encodeURIComponent(`${outlet.name}, ${outlet.address}, ${outlet.city}`)}`;

  return (
    <div className="p-4 rounded-2xl bg-white border border-gray-200 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h4 className="text-gray-900 font-semibold text-sm">{outlet.name}</h4>
          <div className="flex items-start gap-1.5 text-gray-600 text-xs mt-1.5">
            <MapPin className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-[#8215E8]" />
            <span className="flex-1 leading-relaxed">{outlet.address}</span>
          </div>
          <p className="text-gray-400 text-xs mt-0.5 ml-5">{outlet.city}</p>
        </div>
        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#8215E8]/10 text-[#8215E8] text-xs font-semibold flex-shrink-0 hover:bg-[#8215E8]/20 transition-colors"
        >
          <Navigation className="w-3.5 h-3.5" />
          Map
        </a>
      </div>
    </div>
  );
}

export function PartnerDetail() {
  const { t }    = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { id }   = useParams<{ id: string }>();
  const [merchant,     setMerchant]     = useState<MerchantWithOutlets | null>(null);
  const [loading,      setLoading]      = useState(true);
  const [search,       setSearch]       = useState('');
  const [checkingIn,   setCheckingIn]   = useState(false);
  const [checkInMsg,   setCheckInMsg]   = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!id) return;
    getMerchantWithOutlets(id)
      .then(setMerchant)
      .finally(() => setLoading(false));
  }, [id]);

  const handleCheckIn = async () => {
    if (!user || !id) return;
    setCheckingIn(true);
    setCheckInMsg(null);
    try {
      const res = await recordPartnerVisit(user.id, id);
      if (res.result === 'checked_in') {
        setCheckInMsg({ ok: true, text: t('partners.checkInSuccess') });
      } else if (res.result === 'cooldown') {
        const dt = res.next_visit_at
          ? `${formatDate(res.next_visit_at)}, ${formatTime(res.next_visit_at)}`
          : '';
        setCheckInMsg({ ok: false, text: t('partners.checkInCooldownAt', { datetime: dt }) });
      } else {
        setCheckInMsg({ ok: false, text: t('partners.checkInNotFound') });
      }
    } catch {
      setCheckInMsg({ ok: false, text: t('partners.checkInFailed') });
    } finally {
      setCheckingIn(false);
    }
  };

  const filteredOutlets = useMemo(() => {
    if (!merchant) return [];
    const q = search.trim().toLowerCase();
    if (!q) return merchant.outlets;
    return merchant.outlets.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.address.toLowerCase().includes(q) ||
        o.city.toLowerCase().includes(q)
    );
  }, [merchant, search]);

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA] pb-8">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-6 pt-12 pb-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate(-1)}
              className="p-2 -ml-2 rounded-full hover:bg-gray-100 transition-colors"
            >
              <ArrowLeft className="w-6 h-6 text-gray-700" />
            </button>
            <div className="flex-1 min-w-0">
              {loading ? (
                <div className="h-7 w-48 bg-gray-100 rounded-xl animate-pulse" />
              ) : merchant ? (
                <>
                  <h1 className="text-gray-900 text-xl font-bold truncate">{merchant.name}</h1>
                  <p className="text-gray-500 text-sm capitalize">{merchant.name.split(' ')[0]} partner</p>
                </>
              ) : (
                <h1 className="text-gray-900 text-xl font-bold">{t('partners.notFound')}</h1>
              )}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" />
          </div>
        ) : !merchant ? (
          <div className="px-6 py-16 text-center">
            <Building2 className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500">{t('partners.notFoundMsg')}</p>
            <button
              onClick={() => navigate('/partners')}
              className="mt-4 px-6 py-2.5 rounded-full bg-[#8215E8] text-white text-sm font-semibold"
            >
              {t('partners.back')}
            </button>
          </div>
        ) : (
          <>
            {/* Partner info card */}
            <div className="px-6 pt-6 pb-4">
              <div className="rounded-3xl bg-white border border-gray-200 p-5 shadow-sm">
                <div className="flex items-start gap-4 mb-4">
                  <div className={`w-16 h-16 rounded-2xl flex-shrink-0 flex items-center justify-center overflow-hidden shadow-md ${merchant.logo_url ? 'bg-white' : 'bg-gradient-to-br from-[#8215E8] to-[#5B0EA6]'}`}>
                    {merchant.logo_url
                      ? <img src={merchant.logo_url} alt={merchant.name} className="w-full h-full object-cover" />
                      : <span className="text-white font-bold text-2xl">{merchant.name.charAt(0)}</span>
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <h2 className="text-gray-900 font-bold text-xl">{merchant.name}</h2>
                    {merchant.description && (
                      <p className="text-gray-500 text-sm mt-1 leading-relaxed">{merchant.description}</p>
                    )}
                    <p className="text-[#8215E8] text-xs font-semibold mt-1.5">{t('partners.relationship')}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  {merchant.phone && (
                    <a
                      href={`tel:${merchant.phone}`}
                      className="flex items-center gap-2.5 text-gray-600 text-sm hover:text-[#8215E8] transition-colors"
                    >
                      <Phone className="w-4 h-4 text-[#8215E8]" />
                      <span>{merchant.phone}</span>
                    </a>
                  )}
                  {merchant.website && (
                    <a
                      href={merchant.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2.5 text-[#8215E8] text-sm hover:underline"
                    >
                      <Globe className="w-4 h-4" />
                      <span className="truncate">{merchant.website.replace(/^https?:\/\//, '')}</span>
                    </a>
                  )}
                </div>

                {/* Outlet count badge */}
                <div className="mt-4 flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#8215E8]/8 border border-[#8215E8]/20">
                  <Store className="w-4 h-4 text-[#8215E8]" />
                  <span className="text-[#8215E8] font-semibold text-sm">
                    {merchant.outlets.length} outlet{merchant.outlets.length !== 1 ? 's' : ''} nationwide
                  </span>
                </div>

                {/* Check In button — advances partner_visit missions.
                    Hidden via CHECKIN_ENABLED until presence verification exists. */}
                {CHECKIN_ENABLED && user && (
                  <div className="mt-4">
                    <button
                      onClick={handleCheckIn}
                      disabled={checkingIn}
                      className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-gradient-to-r from-[#4ADE80] to-[#22C55E] text-white font-semibold shadow-sm disabled:opacity-60 transition-opacity"
                    >
                      {checkingIn
                        ? <Loader2 className="w-4 h-4 animate-spin" />
                        : <MapPinned className="w-4 h-4" />
                      }
                      {checkingIn ? 'Checking in…' : 'Check In Here'}
                    </button>
                    <p className="mt-2 text-gray-400 text-xs text-center leading-relaxed">{t('partners.checkInHint')}</p>
                    {checkInMsg && (
                      <div className={`mt-2 flex items-start gap-2 px-4 py-2.5 rounded-2xl text-sm font-medium ${
                        checkInMsg.ok
                          ? 'bg-green-50 border border-green-200 text-green-700'
                          : 'bg-orange-50 border border-orange-200 text-orange-700'
                      }`}>
                        {checkInMsg.ok && <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />}
                        <span>{checkInMsg.text}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Outlets section */}
            <div className="px-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-gray-900 font-bold text-base">{t('partners.outlets')}</h3>
                {filteredOutlets.length !== merchant.outlets.length && (
                  <span className="text-gray-500 text-xs">{filteredOutlets.length} {t('partners.of')} {merchant.outlets.length}</span>
                )}
              </div>

              {/* Search bar */}
              {merchant.outlets.length > 3 && (
                <div className="relative mb-4">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('partners.searchOutlets')}
                    className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200 bg-white text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#8215E8]/40"
                  />
                </div>
              )}

              {filteredOutlets.length === 0 ? (
                <div className="py-10 text-center text-gray-400">
                  <Store className="w-10 h-10 mx-auto mb-2 opacity-40" />
                  {search ? (
                    <p>{t('partners.noOutletsMatch', { query: search })}</p>
                  ) : (
                    <p>{t('partners.noOutlets')}</p>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredOutlets.map((outlet) => (
                    <OutletCard key={outlet.id} outlet={outlet} />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </PWAWrapper>
  );
}
