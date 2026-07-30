/**
 * RewardChips — renders a "·"-separated reward detail string (e.g.
 * "+1 Token · +1 Stamp · +2 Points · +1 Ticket" or "−1 Ticket") as wrapped,
 * colour-coded pills instead of one long line. Keeps multi-reward activity rows
 * tidy: positive amounts read green, deductions red.
 *
 * Shared by the Notifications "Recent Activity" feed and the Rewards page
 * recent-activity list so both look identical.
 */
export function RewardChips({ detail, className = '' }: { detail: string; className?: string }) {
  const parts = detail.split('·').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return null;
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {parts.map((p, i) => {
        const negative = p.startsWith('-') || p.startsWith('−'); // - or −
        return (
          <span
            key={i}
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
              negative ? 'bg-red-50 text-red-500' : 'bg-green-50 text-green-600'
            }`}
          >
            {p}
          </span>
        );
      })}
    </div>
  );
}
