import type { Mission } from '@dabo/services';

/**
 * Mission information architecture (UAT-4).
 *
 * Single source of truth for how missions are split into the four display
 * categories, the priority order they render in, and per-category metadata
 * (i18n label key + accent colour). Shared by the Mission page carousels and
 * the per-category "View All" page so they never diverge.
 */
export type MissionCategory = 'campaign' | 'daily' | 'weekly' | 'special';

/** Priority order — Campaign first (drives ticket spend & engagement). */
export const CATEGORY_ORDER: MissionCategory[] = ['campaign', 'daily', 'weekly', 'special'];

export const CATEGORY_META: Record<MissionCategory, { labelKey: string; color: string }> = {
  campaign: { labelKey: 'mission.campaignMissions', color: '#8215E8' },
  daily:    { labelKey: 'mission.dailyMissions',    color: '#FEBF46' },
  weekly:   { labelKey: 'mission.weeklyMissions',   color: '#52B4F7' },
  special:  { labelKey: 'mission.specialMissions',  color: '#FC6868' },
};

/** Which category a single mission belongs to. */
export function categoryOf(m: Mission): MissionCategory {
  if (m.conditions.length > 0 || m.period_type === 'campaign_repeatable' || m.period_type === 'campaign') return 'campaign';
  if (m.period_type === 'daily')  return 'daily';
  if (m.period_type === 'weekly') return 'weekly';
  return 'special'; // one_time, referral, partner, anything else
}

/** Bucket all missions into the four categories. */
export function bucketMissions(missions: Mission[]): Record<MissionCategory, Mission[]> {
  const out: Record<MissionCategory, Mission[]> = { campaign: [], daily: [], weekly: [], special: [] };
  for (const m of missions) out[categoryOf(m)].push(m);
  return out;
}
