import { Outlet, useLocation } from 'react-router-dom';
import { TeamViewProvider } from './TeamViewContext';
import TeamSidebar from './TeamSidebar';
import TeamTabBar from './TeamTabBar';

/**
 * The shell of `/agents`. Wide screens: the navy sidebar on the left, the open chat or feed on
 * the right. Phones: one screen at a time, with Chats / Updates / You tabs under the lists.
 * The app's own sidebar is not drawn here (see `Root`): this one replaces it.
 */
export default function TeamLayout() {
  const { pathname } = useLocation();
  const inChat = /^\/agents\/agent_/.test(pathname);
  return (
    <TeamViewProvider>
      <div
        className="team-shell bg-surface-primary text-text-primary flex h-full w-full flex-col"
        data-testid="team-layout"
      >
        <div className="flex min-h-0 flex-1">
          <aside className="hidden md:block">
            <TeamSidebar />
          </aside>
          <main className="min-w-0 flex-1">
            <Outlet />
          </main>
        </div>
        {!inChat && <TeamTabBar />}
      </div>
    </TeamViewProvider>
  );
}
