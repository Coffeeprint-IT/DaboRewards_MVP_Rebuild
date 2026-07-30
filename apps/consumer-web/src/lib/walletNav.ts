import type { NavigateFunction } from 'react-router';

/**
 * Single source of truth for where each wallet tile leads.
 *
 * Tapping a balance tile (Home / Rewards / Account) routes through here, so the
 * destination for "Points", "Tokens", etc. is configured in ONE place instead
 * of being hardcoded per page. Each entry is a route plus an optional `section`
 * id; when set, the destination page smooth-scrolls to `#<section>` via
 * useSectionScroll, e.g. Points → Rewards page → Reward Catalogue, and Tokens →
 * Missions page → Games hub (future-proof for Scratch / Lucky Draw / etc.).
 */
export type WalletType = 'points' | 'tokens' | 'tickets' | 'stamps';

export interface WalletDestination {
  path:     string;
  /** Element id to smooth-scroll to on arrival (passed as ?section=). */
  section?: string;
}

export const WALLET_DESTINATIONS: Record<WalletType, WalletDestination> = {
  points:  { path: '/rewards',   section: 'reward-catalog' }, // → Reward Catalogue
  tokens:  { path: '/mission',   section: 'games' },          // → Games hub (not a single game)
  tickets: { path: '/campaigns' },                            // → Campaigns
  stamps:  { path: '/tier' },                                 // → Loyalty Tier
};

/** Build the URL (with ?section=) for a wallet tile. */
export function walletHref(type: WalletType): string {
  const d = WALLET_DESTINATIONS[type];
  return d.section ? `${d.path}?section=${d.section}` : d.path;
}

/** Navigate to a wallet tile's configured destination. */
export function walletNavigate(navigate: NavigateFunction, type: WalletType): void {
  navigate(walletHref(type));
}
