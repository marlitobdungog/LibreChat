import { NavLink, useLocation } from 'react-router-dom';
import { useLocalize } from '~/hooks';

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `flex flex-1 items-center justify-center py-3 text-sm ${
    isActive ? 'font-semibold' : 'text-text-secondary'
  }`;

/** Phone navigation: the three places of the team view. Hidden from `md` up. */
export default function TeamTabBar() {
  const localize = useLocalize();
  const { pathname } = useLocation();
  const inChat = /^\/agents\/agent_/.test(pathname);
  return (
    <nav
      aria-label={localize('com_team_title')}
      data-testid="team-tab-bar"
      className="border-border-light flex shrink-0 border-t md:hidden"
    >
      <NavLink to="/agents/team" className={tabClass}>
        {localize('com_team_tab_team')}
      </NavLink>
      <NavLink to="/agents" end className={() => tabClass({ isActive: inChat })}>
        {localize('com_team_tab_chat')}
      </NavLink>
      <NavLink to="/agents/updates" className={tabClass}>
        {localize('com_team_updates_title')}
      </NavLink>
    </nav>
  );
}
