import { Outlet, useLocation } from 'react-router-dom';
import { TeamViewProvider } from './TeamViewContext';
import TeamSidebar from './TeamSidebar';
import TeamTabBar from './TeamTabBar';
import { ResizeHandle, useResizableWidth } from './useResizableWidth';
import { useLocalize } from '~/hooks';

/**
 * The shell of `/agents`. Wide screens: the navy sidebar on the left, the open chat or feed on
 * the right. Phones: one screen at a time, with Chats / Updates / You tabs under the lists.
 * The app's own sidebar is not drawn here (see `Root`): this one replaces it.
 */
export default function TeamLayout() {
  const { pathname } = useLocation();
  const localize = useLocalize();
  const sidebar = useResizableWidth({
    storageKey: 'team:sidebarWidth',
    defaultWidth: 280,
    min: 220,
    max: 420,
    edge: 'right',
  });
  const inChat = /^\/agents\/agent_/.test(pathname);
  return (
    <TeamViewProvider>
      <div
        className="team-shell bg-surface-primary text-text-primary flex h-full w-full flex-col"
        data-testid="team-layout"
      >
        <div className="flex min-h-0 flex-1">
          <aside
            className="relative hidden shrink-0 md:block"
            style={{ width: sidebar.width }}
            data-testid="team-sidebar-column"
          >
            <TeamSidebar />
            <ResizeHandle
              edge="right"
              label={localize('com_team_resize_sidebar')}
              dragging={sidebar.dragging}
              props={sidebar.handleProps}
              testId="team-sidebar-resize"
            />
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
