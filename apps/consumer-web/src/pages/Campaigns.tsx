import { CampaignCard } from '@dabo/ui';
import { PWAWrapper } from '../components/PWAWrapper';
import { ArrowLeft, Ticket, Trophy, Users, Calendar, Loader2, Maximize2, Store } from 'lucide-react';
import { ImageLightbox } from '../components/ImageLightbox';
import { useNavigate, useParams } from 'react-router';
import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { listActiveCampaigns, getCampaign, enterCampaign, getUserCampaignEntries, getWallet, getCampaignPrizes } from '@dabo/services';
import type { Campaign, CampaignPrizeEntry } from '@dabo/services';
import { useTranslation } from '../i18n/LanguageContext';
import { unitLabel } from '../lib/amount';
import { RewardGuideButton } from '../components/RewardEcosystemSheet';

function daysUntil(d: string | null) { return d ? Math.max(0, Math.ceil((new Date(d).getTime() - Date.now()) / 86400000)) : 0; }

export function Campaigns() {
  const { id } = useParams();
  const navigate = useNavigate();

  // NOTI-5: pop history so Back returns to the actual referrer (e.g. the
  // Notifications page from a campaign-reminder tap) instead of always pushing
  // the Campaign Listing — which created a detail↔listing navigation loop.
  // Fall back to the listing only when there is no in-app history (deep link).
  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/campaigns');
  };

  if (id) return <CampaignDetail campaignId={id} onBack={goBack} />;

  return <CampaignList />;
}

function CampaignList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading]     = useState(true);

  useEffect(() => {
    listActiveCampaigns().then(setCampaigns).finally(() => setLoading(false));
  }, []);

  return (
    <PWAWrapper>
    <div className="min-h-screen bg-[#F8F9FA] pb-24">
      <div className="px-6 pt-12 pb-6">
        {/* MISSION-2: back button on the View All Campaigns screen */}
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-gray-600 mb-4 -ml-1 active:scale-95 transition-transform"
          aria-label={t('common.back')}
        >
          <ArrowLeft className="w-5 h-5" />
          <span className="text-sm font-medium">{t('common.back')}</span>
        </button>
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-gray-900 text-3xl font-bold">{t('campaigns.title')}</h1>
          <RewardGuideButton variant="chip" />
        </div>
        <p className="text-gray-600 mt-2">{t('campaigns.subtitle')}</p>
        <p className="text-gray-500 text-sm mt-1 leading-relaxed">{t('campaigns.explainer')}</p>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
      ) : campaigns.length === 0 ? (
        <div className="px-6 py-12 text-center text-gray-500">{t('campaigns.none')}</div>
      ) : (
        <div className="px-6 space-y-4">
          {campaigns.map((c) => (
            <CampaignCard
              key={c.id}
              title={c.title}
              banner={c.banner_url ?? ''}
              prize={c.prize?.name ?? 'Prize'}
              daysRemaining={daysUntil(c.end_date)}
              ticketsRequired={1}
              providerName={c.merchant?.name ?? null}
              providerLogo={c.merchant?.logo_url ?? null}
              onClick={() => navigate(`/campaigns/${c.id}`)}
            />
          ))}
        </div>
      )}
    </div>
    </PWAWrapper>
  );
}

function CampaignDetail({ campaignId, onBack }: { campaignId: string; onBack: () => void }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [campaign, setCampaign]       = useState<Campaign | null>(null);
  const [tickets, setTickets]         = useState(0);
  const [myEntries, setMyEntries]     = useState(0);
  const [entering, setEntering]       = useState(false);
  const [entered, setEntered]         = useState(false);
  const [ticketsToUse, setTicketsToUse] = useState(1);
  const [error, setError]             = useState('');
  const [loading, setLoading]         = useState(true);
  const [campaignPrizes, setCampaignPrizes] = useState<CampaignPrizeEntry[]>([]);
  const [bannerOpen, setBannerOpen]   = useState(false); // fullscreen banner preview

  useEffect(() => {
    if (!user) return;
    Promise.all([
      getCampaign(campaignId).then(setCampaign),
      getCampaignPrizes(campaignId).then(setCampaignPrizes),
      getWallet(user.id).then((w) => setTickets(w?.tickets ?? 0)),
      getUserCampaignEntries(user.id).then((entries) => {
        const e = entries.filter((x) => x.campaign_id === campaignId);
        setMyEntries(e.reduce((sum, x) => sum + (x.tickets_used ?? 1), 0));
      }).catch(() => { /* ignore — no prior entries is fine */ }),
    ]).finally(() => setLoading(false));
  }, [user, campaignId]);

  // Max tickets this user can still enter = min(wallet tickets, campaign cap - already entered)
  const maxCanEnter = Math.max(0,
    Math.min(
      tickets,
      (campaign?.max_tickets_per_user ?? 999) - myEntries
    )
  );

  const handleEnter = async () => {
    if (!user || !campaign || maxCanEnter < 1) return;
    const count = Math.min(ticketsToUse, maxCanEnter);
    setEntering(true);
    setError('');
    try {
      const res = await enterCampaign(user.id, campaignId, count);
      const resultCode = (res as { result?: string }).result ?? '';
      if (resultCode === 'entered') {
        setTickets((t) => t - count);
        setMyEntries((e) => e + count);
        setEntered(true);
      } else if (resultCode === 'insufficient_tickets') {
        setError(t('campaigns.notEnoughTickets'));
      } else if (resultCode === 'campaign_expired' || resultCode === 'campaign_not_active') {
        setError(t('campaigns.ended'));
      } else if (resultCode === 'ticket_cap_exceeded') {
        setError(t('campaigns.maxReached'));
      } else if (resultCode === 'campaign_not_found') {
        setError(t('campaigns.notFound'));
      } else {
        // Unknown result but no error thrown — treat as success
        setTickets((t) => t - count);
        setMyEntries((e) => e + count);
        setEntered(true);
      }
    } catch (e: unknown) {
      const msg = (e as { message?: string })?.message ?? '';
      setError(msg || t('campaigns.failedEnter'));
    } finally {
      setEntering(false);
    }
  };

  if (loading) {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" />
        </div>
      </PWAWrapper>
    );
  }

  if (!campaign) {
    return (
      <PWAWrapper>
        <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center gap-4">
          <p className="text-gray-600">{t('campaigns.notFound')}</p>
          <button onClick={onBack} className="text-[#8215E8] font-semibold">{t('common.goBack')}</button>
        </div>
      </PWAWrapper>
    );
  }

  const prize = campaign.prize;
  const canEnter = maxCanEnter >= 1 && !entered;

  return (
    <PWAWrapper>
    <div className="min-h-screen bg-[#F8F9FA] pb-32">
      <div className="px-6 pt-12 pb-6">
        <button onClick={onBack} className="flex items-center gap-2 text-gray-600 mb-4">
          <ArrowLeft className="w-5 h-5" />
          <span>{t('common.back')}</span>
        </button>

        {/* Provider — partner running this campaign, above the banner (no card) */}
        {campaign.merchant && (
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full overflow-hidden bg-white flex items-center justify-center flex-shrink-0 shadow-sm">
              {campaign.merchant.logo_url
                ? <img src={campaign.merchant.logo_url} alt="" className="w-full h-full object-contain" />
                : <Store className="w-5 h-5 text-[#8215E8]" />}
            </div>
            <span className="text-gray-700 text-sm font-semibold">{t('campaigns.broughtBy')} {campaign.merchant.name}</span>
          </div>
        )}
      </div>

      {/* Banner — tap to view full image (only when a banner image exists) */}
      <div className="px-6 mb-6">
        <div
          className={`relative h-48 rounded-3xl overflow-hidden ${campaign.banner_url ? 'cursor-zoom-in' : ''}`}
          onClick={campaign.banner_url ? () => setBannerOpen(true) : undefined}
          role={campaign.banner_url ? 'button' : undefined}
          aria-label={campaign.banner_url ? `View ${campaign.title} banner` : undefined}
        >
          {campaign.banner_url ? (
            <img src={campaign.banner_url} alt={campaign.title} className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#8215E8] to-[#5B0EA6]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
          {campaign.banner_url && (
            <div className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center">
              <Maximize2 className="w-4 h-4 text-white" />
            </div>
          )}
          <div className="absolute bottom-6 left-6 right-6 pointer-events-none">
            <h1 className="text-white text-2xl font-bold">{campaign.title}</h1>
            {campaign.end_date && (
              <div className="flex items-center gap-2 mt-2">
                <Calendar className="w-4 h-4 text-[#FC6868]" />
                <span className="text-[#FC6868] font-semibold">{daysUntil(campaign.end_date)} days remaining</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Prizes — multi-prize when campaign_prizes rows exist, fallback to single prize */}
      {(campaignPrizes.length > 0 || prize) && (
        <div className="px-6 mb-6 space-y-2.5">
          {campaignPrizes.length > 0 ? campaignPrizes.map((cp, i) => (
            <div
              key={cp.id}
              className={`rounded-2xl p-4 border-2 ${
                i === 0
                  ? 'bg-gradient-to-br from-[#FEBF46]/20 to-[#F59E0B]/10 border-[#FEBF46]'
                  : 'bg-white border-gray-200'
              }`}
              style={i === 0 ? { boxShadow: '0 6px 20px rgba(254, 191, 70, 0.25)' } : {}}
            >
              <div className="flex items-center gap-2 mb-1.5">
                <Trophy className={`w-5 h-5 ${i === 0 ? 'text-[#FEBF46]' : 'text-gray-400'}`} />
                <h2 className="text-gray-700 text-sm font-bold">{cp.rank_label}</h2>
                {cp.quantity > 1 && (
                  <span className="ml-auto text-xs font-semibold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
                    ×{cp.quantity} winners
                  </span>
                )}
              </div>
              <div className={`font-bold leading-tight ${i === 0 ? 'text-[#FEBF46] text-2xl' : 'text-gray-900 text-xl'}`}>
                {cp.prize.name}
              </div>
              {cp.prize.description && (
                <p className="text-gray-600 text-sm mt-0.5">{cp.prize.description}</p>
              )}
            </div>
          )) : prize && (
            <div className="rounded-2xl bg-gradient-to-br from-[#FEBF46]/20 to-[#F59E0B]/10 border-2 border-[#FEBF46] p-4" style={{ boxShadow: '0 6px 20px rgba(254, 191, 70, 0.25)' }}>
              <div className="flex items-center gap-2 mb-1.5">
                <Trophy className="w-5 h-5 text-[#FEBF46]" />
                <h2 className="text-gray-700 text-sm font-bold">{t('campaigns.grandPrize')}</h2>
              </div>
              <div className="text-[#FEBF46] text-2xl font-bold leading-tight">{prize.name}</div>
              {prize.description && <p className="text-gray-600 text-sm mt-0.5">{prize.description}</p>}
            </div>
          )}
        </div>
      )}

      {/* Entry section — rendered per campaign_type */}
      {(!campaign.campaign_type || campaign.campaign_type === 'raffle') ? (
        /* ── Raffle: ticket info + stepper ── */
        <div className="px-6 mb-6">
          <div className="rounded-2xl bg-white border border-gray-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm mb-1">{t('campaigns.entryRequirement')}</p>
                <div className="flex items-center gap-2">
                  <Ticket className="w-5 h-5 text-[#8215E8]" />
                  <span className="text-gray-900 font-bold text-lg">{`1 ${unitLabel(t, 'tickets')}`}</span>
                </div>
                <p className="text-gray-500 text-xs mt-1">
                  {t('campaigns.maximumEntries')} <span className="font-semibold text-gray-700">{campaign?.max_tickets_per_user ?? t('campaigns.unlimited')}</span>
                </p>
              </div>
              <div className="text-right">
                <p className="text-gray-600 text-sm mb-1">{t('campaigns.yourTickets')}</p>
                <span className="text-[#52B4F7] font-bold text-lg">{tickets}</span>
              </div>
            </div>
            {/* Ticket stepper — only shown when there are available tickets */}
            {canEnter && maxCanEnter > 1 && (
              <div className="border-t border-gray-100 pt-4">
                <p className="text-gray-600 text-sm mb-3">{t('campaigns.howManyTickets')}</p>
                <div className="flex items-center gap-4">
                  <button
                    onClick={() => setTicketsToUse((v) => Math.max(1, v - 1))}
                    className="w-10 h-10 rounded-full bg-gray-100 text-gray-700 font-bold text-lg flex items-center justify-center hover:bg-gray-200 transition-colors"
                  >−</button>
                  <div className="flex-1 text-center">
                    <span className="text-gray-900 text-2xl font-bold">{Math.min(ticketsToUse, maxCanEnter)}</span>
                    <p className="text-gray-500 text-xs mt-0.5">{t('campaigns.ofAvailable', { n: maxCanEnter })}</p>
                  </div>
                  <button
                    onClick={() => setTicketsToUse((v) => Math.min(maxCanEnter, v + 1))}
                    className="w-10 h-10 rounded-full bg-gray-100 text-gray-700 font-bold text-lg flex items-center justify-center hover:bg-gray-200 transition-colors"
                  >+</button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ── Other campaign types: generic info panel ── */
        <div className="px-6 mb-6">
          <div className="rounded-2xl bg-white border border-gray-200 p-5">
            <p className="text-gray-600 text-sm">
              This is a <span className="font-semibold text-gray-900 capitalize">{campaign.campaign_type.replace(/_/g, ' ')}</span> campaign. Tap below to participate.
            </p>
          </div>
        </div>
      )}

      {/* My entries */}
      {myEntries > 0 && (
        <div className="px-6 mb-6">
          <div className="rounded-2xl bg-[#8215E8]/10 border border-[#8215E8]/30 p-4 flex items-center gap-3">
            <Users className="w-5 h-5 text-[#8215E8]" />
            <span className="text-[#8215E8] font-semibold">{t('campaigns.youHaveEntries', { n: myEntries, entryWord: myEntries === 1 ? t('campaigns.entry') : t('campaigns.entries') })}</span>
          </div>
        </div>
      )}

      {entered && (
        <div className="px-6 mb-6">
          <div className="rounded-2xl bg-green-50 border border-green-200 p-4 text-green-700 font-semibold text-center">{t('campaigns.entrySubmitted')}</div>
        </div>
      )}

      {error && (
        <div className="px-6 mb-6">
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-red-700 text-sm font-semibold text-center">{error}</div>
        </div>
      )}

      {/* Description */}
      {campaign.description && (
        <div className="px-6 mb-8">
          <h2 className="text-gray-900 text-lg font-bold mb-3">{t('campaigns.about')}</h2>
          <div className="rounded-2xl bg-white border border-gray-200 p-5">
            <p className="text-gray-700 text-sm leading-relaxed">{campaign.description}</p>
          </div>
        </div>
      )}

      {/* Enter button */}
      <div className="fixed bottom-20 left-0 right-0 px-6 pb-6">
        <button
          onClick={handleEnter}
          disabled={!canEnter || entering}
          className={`w-full py-5 rounded-full font-bold text-lg transition-all flex items-center justify-center gap-2 ${
            canEnter && !entering
              ? 'bg-gradient-to-r from-[#FEBF46] to-[#F59E0B] text-white'
              : 'bg-gray-100 text-gray-400 cursor-not-allowed'
          }`}
          style={{ boxShadow: canEnter && !entering ? '0 8px 24px rgba(254, 191, 70, 0.4)' : 'none' }}
        >
          {entering && <Loader2 className="w-5 h-5 animate-spin" />}
          {entering ? t('campaigns.entering') : maxCanEnter < 1 ? (tickets < 1 ? t('campaigns.noTickets') : t('campaigns.maxReached')) : entered ? t('campaigns.entered') : t('campaigns.enterWith', { n: Math.min(ticketsToUse, maxCanEnter), unit: unitLabel(t, 'tickets') })}
        </button>
      </div>
    </div>

    {/* Fullscreen banner preview (UI-only; closes back to this same page) */}
    {bannerOpen && campaign.banner_url && (
      <ImageLightbox src={campaign.banner_url} alt={campaign.title} onClose={() => setBannerOpen(false)} />
    )}
    </PWAWrapper>
  );
}
