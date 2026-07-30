/**
 * TierBadge — renders a loyalty tier's visual.
 *
 * The tier's `icon` field holds EITHER a legacy emoji (e.g. "🌱") OR an image
 * URL pointing at an uploaded badge asset. This single-field design needs no DB
 * migration (the `icon` text column already exists everywhere) and stays fully
 * backward compatible: existing emoji tiers keep working, and Admin can later
 * attach real badge images with zero schema changes.
 */
type BadgeSize = 'sm' | 'md' | 'lg';

const BOX: Record<BadgeSize, string>   = { sm: 'w-9 h-9', md: 'w-16 h-16', lg: 'w-20 h-20' };
const ROUND: Record<BadgeSize, string> = { sm: 'rounded-xl', md: 'rounded-2xl', lg: 'rounded-3xl' };
const EMOJI: Record<BadgeSize, string> = { sm: 'text-lg', md: 'text-2xl', lg: 'text-4xl' };

/** True when a tier `icon` value is an image reference (URL) rather than an emoji. */
export function isBadgeImage(icon?: string | null): boolean {
  return !!icon && /^(https?:\/\/|\/)/.test(icon.trim());
}

export interface TierBadgeProps {
  /** The tier's icon value — emoji or image URL. */
  icon?: string | null;
  name?: string;
  /** Tailwind gradient classes (e.g. "from-gray-400 to-gray-500") for the emoji box. */
  gradient?: string;
  size?: BadgeSize;
}

export function TierBadge({ icon, name, gradient = 'from-gray-400 to-gray-500', size = 'md' }: TierBadgeProps) {
  if (isBadgeImage(icon)) {
    return (
      <img
        src={icon!.trim()}
        alt={name ? `${name} badge` : 'Tier badge'}
        loading="lazy"
        className={`${BOX[size]} object-contain drop-shadow-md`}
      />
    );
  }
  return (
    <div className={`${BOX[size]} ${ROUND[size]} bg-gradient-to-br ${gradient} flex items-center justify-center ${EMOJI[size]} shadow-md`}>
      {icon || '🏅'}
    </div>
  );
}
