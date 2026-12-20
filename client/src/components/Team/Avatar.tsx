import type { CSSProperties } from 'react';
import { agentColor, USER_COLOR } from './teamColors';
import type { TeammateStatus } from './useTeammateStatus';

export const initials = (name?: string | null) =>
  (name ?? '?')
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

const presenceClass = (status?: TeammateStatus) =>
  status?.state === 'needs_help' ? 'team-dot-attention' : 'team-dot-online';

type AvatarProps = {
  name?: string | null;
  /** What the colour comes from: the agent id, so a teammate keeps one colour everywhere. */
  colorKey?: string | null;
  src?: string;
  /** Pixel size of the circle. */
  size?: number;
  /** The reader's own avatar: a neutral colour. */
  isUser?: boolean;
  /** Draws the presence dot; its ring should match the surface behind the avatar. */
  presence?: TeammateStatus;
  showPresence?: boolean;
  ringClass?: string;
};

/** A teammate's round avatar: their picture, or an initial on their own colour. */
export default function Avatar({
  name,
  colorKey,
  src,
  size = 32,
  isUser = false,
  presence,
  showPresence = false,
  ringClass = 'border-surface-primary',
}: AvatarProps) {
  const dot = Math.max(8, Math.round(size / 3.2));
  return (
    <span
      aria-hidden="true"
      className="team-avatar relative inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={
        {
          '--avatar-size': `${size}px`,
          '--avatar-bg': isUser ? USER_COLOR : agentColor(colorKey ?? name),
        } as CSSProperties
      }
    >
      {src ? (
        <img src={src} alt="" className="size-full rounded-full object-cover" />
      ) : (
        initials(name)
      )}
      {showPresence && (
        <span
          className={`team-avatar-dot absolute -right-0.5 -bottom-0.5 rounded-full border-2 ${ringClass} ${presenceClass(presence)}`}
          style={{ '--avatar-dot': `${dot}px` } as CSSProperties}
        />
      )}
    </span>
  );
}
