import { NavLink } from 'react-router-dom';
import { useLocalize } from '~/hooks';
import useUpdatesUnread from './useUpdatesUnread';

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
    isActive ? 'team-accent-text' : 'text-text-secondary'
  }`;

const icon = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

/** Phone navigation: Chats, Updates and You. Hidden from `md` up, and inside a chat. */
export default function TeamTabBar() {
  const localize = useLocalize();
  const unread = useUpdatesUnread();
  return (
    <nav
      aria-label={localize('com_team_title')}
      data-testid="team-tab-bar"
      className="border-border-light bg-surface-primary flex shrink-0 border-t px-1.5 pt-1.5 pb-5 md:hidden"
    >
      <NavLink to="/agents/team" className={tabClass}>
        <svg {...icon}>
          <path d="M4 5h16v11H9l-5 4z" />
        </svg>
        {localize('com_team_tab_chats')}
      </NavLink>
      <NavLink to="/agents/updates" className={tabClass}>
        <span className="relative">
          <svg {...icon}>
            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
            <path d="M10 20a2 2 0 0 0 4 0" />
          </svg>
          {unread > 0 && (
            <span className="team-dot-attention absolute -top-0.5 -right-0.5 size-2.5 rounded-full" />
          )}
        </span>
        {localize('com_team_tab_updates')}
      </NavLink>
      <NavLink to="/agents/you" className={tabClass}>
        <svg {...icon}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
        {localize('com_team_tab_you')}
      </NavLink>
    </nav>
  );
}
