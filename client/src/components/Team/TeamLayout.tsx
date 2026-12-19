import { Outlet } from 'react-router-dom';
import { TeamViewProvider } from './TeamViewContext';
import TeamTabBar from './TeamTabBar';
import TeammateList from './TeammateList';

/**
 * The shell of `/agents`. Wide screens: teammates on the left, the open chat or list on the
 * right. Phones: one screen at a time (teammates, a chat, check-ins), with a tab bar below.
 */
export default function TeamLayout() {
  return (
    <TeamViewProvider>
      <div className="flex h-full w-full flex-col" data-testid="team-layout">
        <div className="flex min-h-0 flex-1">
          <aside className="border-border-light hidden w-64 shrink-0 border-r md:block">
            <TeammateList />
          </aside>
          <main className="min-w-0 flex-1">
            <Outlet />
          </main>
        </div>
        <TeamTabBar />
      </div>
    </TeamViewProvider>
  );
}
