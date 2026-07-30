/**
 * Consumer feature flags.
 *
 * CHECKIN_ENABLED — the merchant "Check In Here" flow and partner_visit missions
 * are temporarily HIDDEN while we design proper presence verification. Today
 * there is no GPS / geofence / distance check (see the check-in security audit),
 * so a user can check in from anywhere and farm partner_visit mission rewards.
 *
 * Nothing is deleted — this only hides UI:
 *   • PartnerDetail hides the "Check In Here" button + helper text.
 *   • The Mission page filters out partner_visit missions (so their rewards
 *     can't be claimed) via isPartnerVisitMission().
 *
 * To RE-ENABLE later: set CHECKIN_ENABLED = true. The record_partner_visit RPC,
 * the partner_visit mission rows, and all related data remain intact untouched.
 */
export const CHECKIN_ENABLED = false;

/** True if a mission is a partner-visit (check-in) mission — single action_type
 *  or any of its composite conditions. */
export function isPartnerVisitMission(m: {
  action_type?: string;
  conditions?: { action_type: string }[];
}): boolean {
  if (m.action_type === 'partner_visit') return true;
  return (m.conditions ?? []).some((c) => c.action_type === 'partner_visit');
}
