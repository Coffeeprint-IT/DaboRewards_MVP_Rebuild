import type { NotificationEntry } from '@dabo/services';

/**
 * Client-side unread-notification tracking — PER TAB (NOTI-1).
 *
 * The backend has no per-notification read flag — the feed is derived from the
 * `analytics` table (see services/notifications.ts). So "unread" is computed by
 * comparing each notification's created_at against a per-user "last opened"
 * timestamp persisted in localStorage.
 *
 * The Notifications page has TWO tabs ("Notifications" = account events,
 * "Recent Activity" = earn/spend events). Each tab tracks its own last-seen
 * marker, so viewing one tab does NOT clear the other tab's unread state.
 * The Home bell badge shows the SUM of both tabs' unread counts.
 *
 * Kept deliberately tiny: a couple of localStorage reads + an array filter, no
 * timers, no polling — cheap on low-end devices.
 */

export type NotifScope = 'notif' | 'recent';

// Per-tab event sets — mirror NOTIF_ONLY / RECENT_ONLY in pages/Notifications.tsx.
export const NOTIF_TAB_TYPES = new Set([
  'referral', 'login', 'reward_redemption',
]);
export const RECENT_TAB_TYPES = new Set([
  'spin', 'mission_complete', 'mission', 'qr_claim', 'claim', 'daily_claim', 'campaign_entry', 'reward_redemption', 'partner_visit', 'login', 'referral',
]);

// Union of both tabs — kept for callers that need "any notification event".
export const NOTIF_EVENT_TYPES = new Set([...NOTIF_TAB_TYPES, ...RECENT_TAB_TYPES]);

function typesFor(scope: NotifScope): Set<string> {
  return scope === 'notif' ? NOTIF_TAB_TYPES : RECENT_TAB_TYPES;
}

// 'notif' keeps the legacy key so existing users aren't flooded after upgrade.
const key = (userId: string, scope: NotifScope) =>
  scope === 'notif' ? `dabo:notifSeen:${userId}` : `dabo:recentSeen:${userId}`;

/** Epoch ms the user last opened the given tab (0 if never). */
export function getScopeLastSeen(userId: string, scope: NotifScope): number {
  try {
    const raw = localStorage.getItem(key(userId, scope));
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

/** Mark the given tab's notifications as seen (called when that tab is shown). */
export function markScopeSeen(userId: string, scope: NotifScope): void {
  try {
    localStorage.setItem(key(userId, scope), String(Date.now()));
  } catch {
    /* storage unavailable (private mode) — degrade silently */
  }
}

/** Count unread entries for a single tab (events newer than that tab's marker). */
export function countScopeUnread(entries: NotificationEntry[], userId: string, scope: NotifScope): number {
  const types = typesFor(scope);
  const lastSeen = getScopeLastSeen(userId, scope);
  return entries.reduce((n, e) => {
    if (!types.has(e.event_type)) return n;
    return new Date(e.created_at).getTime() > lastSeen ? n + 1 : n;
  }, 0);
}

/** Bell badge total = unread across BOTH tabs (NOTI-1: bell = sum). */
export function countUnread(entries: NotificationEntry[], userId: string): number {
  return countScopeUnread(entries, userId, 'notif') + countScopeUnread(entries, userId, 'recent');
}
