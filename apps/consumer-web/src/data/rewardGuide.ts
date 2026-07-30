import { Gift, Gamepad2, Ticket, Stamp } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/**
 * Single source of truth for the DaboRewards "reward ecosystem" explainer.
 *
 * The blind usability test showed first-time users do not understand what
 * Points / Tokens / Tickets / Stamps are or how they connect. This module
 * defines each currency ONCE (icon + colour + i18n keys) so every surface that
 * educates the user — the first-run onboarding modal, the reusable
 * RewardEcosystemSheet, and any inline helper — tells the SAME, CORRECT story.
 *
 * Copy is intentionally verified against the real mechanics in code:
 *   • POINTS  → redemption currency  (reward_catalog.points_required → redeem_reward)
 *   • TOKENS  → games               (Spin & Win costs 1 token)
 *   • TICKETS → campaign entries
 *   • STAMPS  → loyalty progress    (drives tier → token multiplier)
 * Text itself lives in i18n under the `guide.*` namespace (EN/MS/ZH).
 */
export type CurrencyKey = 'points' | 'tokens' | 'tickets' | 'stamps';

export interface CurrencyGuide {
  key:   CurrencyKey;
  icon:  LucideIcon;
  color: string;
  bg:    string;
}

/** Order matters: presented as "earn → spend" flow (stamps & tokens earned by
 *  scanning come first conceptually, but we lead with the redemption currency
 *  users care about most). Kept stable for the onboarding grid + sheet. */
export const CURRENCIES: CurrencyGuide[] = [
  { key: 'points',  icon: Gift,     color: '#16A34A', bg: '#ECFDF3' },
  { key: 'tokens',  icon: Gamepad2, color: '#8215E8', bg: '#F3ECFF' },
  { key: 'tickets', icon: Ticket,   color: '#FC6868', bg: '#FFF0F0' },
  { key: 'stamps',  icon: Stamp,    color: '#52B4F7', bg: '#EFF8FF' },
];
