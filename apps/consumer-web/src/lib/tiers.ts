import type { TierConfig } from '@dabo/services';

/** Highest tier whose min_stamps threshold the user has reached. */
export function currentTierOf(stamps: number, tiers: TierConfig[]): TierConfig | null {
  if (!tiers.length) return null;
  for (let i = tiers.length - 1; i >= 0; i--) if (stamps >= tiers[i].min_stamps) return tiers[i];
  return tiers[0];
}

/** Lowest tier the user has NOT yet reached (null if already at the top tier). */
export function nextTierOf(stamps: number, tiers: TierConfig[]): TierConfig | null {
  for (const tier of tiers) if (stamps < tier.min_stamps) return tier;
  return null;
}
