import { PWAWrapper } from '../components/PWAWrapper';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { listActiveMissions, getUserMissionProgress, getUserConditionProgress } from '@dabo/services';
import type { Mission, MissionProgress, MissionConditionProgress } from '@dabo/services';
import { useTranslation } from '../i18n/LanguageContext';
import { CompositeMissionCard, LegacyMissionCard } from '../components/MissionCards';
import { categoryOf, CATEGORY_META, CATEGORY_ORDER, type MissionCategory } from '../lib/missionBuckets';

/** "View All" page for a single mission category — full vertical list. */
export function MissionCategory() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useTranslation();
  const { category } = useParams();
  const cat = (CATEGORY_ORDER.includes(category as MissionCategory) ? category : 'campaign') as MissionCategory;

  const [missions, setMissions]         = useState<Mission[]>([]);
  const [progress, setProgress]         = useState<MissionProgress[]>([]);
  const [condProgress, setCondProgress] = useState<MissionConditionProgress[]>([]);
  const [loading, setLoading]           = useState(true);

  const loadData = useCallback(() => {
    if (!user) return;
    Promise.all([
      listActiveMissions().then(setMissions),
      getUserMissionProgress(user.id).then(setProgress),
      getUserConditionProgress(user.id).then(setCondProgress),
    ]).finally(() => setLoading(false));
  }, [user]);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); }, []);

  const list = missions.filter((m) => categoryOf(m) === cat);

  return (
    <PWAWrapper>
      <div className="min-h-screen bg-[#F8F9FA]">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-6 pt-12 pb-4">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate(-1)} className="p-2 -ml-2 rounded-full hover:bg-gray-100" aria-label={t('common.back')}>
              <ArrowLeft className="w-6 h-6 text-gray-700" />
            </button>
            <div>
              <h1 className="text-gray-900 text-2xl font-bold">{t(CATEGORY_META[cat].labelKey)}</h1>
              {!loading && <p className="text-gray-500 text-sm mt-0.5">{list.length}</p>}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
        ) : list.length === 0 ? (
          <div className="px-6 py-16 text-center text-gray-500">{t('mission.noneInCategory')}</div>
        ) : (
          <div className="px-6 py-6 space-y-3">
            {list.map((m) => (
              m.conditions.length > 0
                ? <CompositeMissionCard key={m.id} mission={m} condProgress={condProgress.filter((cp) => cp.mission_id === m.id)} />
                : <LegacyMissionCard key={m.id} mission={m} progress={progress.find((p) => p.mission_id === m.id)} showTime={cat === 'daily' || cat === 'weekly'} />
            ))}
          </div>
        )}
      </div>
    </PWAWrapper>
  );
}
