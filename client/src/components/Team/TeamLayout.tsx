import { Outlet } from 'react-router-dom';
import { TeamViewProvider } from './TeamViewContext';
import TeammateList from './TeammateList';

/** The shell of `/agents`: teammates on the left, the open chat or list on the right. */
export default function TeamLayout() {
  return (
    <TeamViewProvider>
      <div className="flex h-full w-full" data-testid="team-layout">
        <aside className="border-border-light hidden w-64 shrink-0 border-r md:block">
          <TeammateList />
        </aside>
        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
    </TeamViewProvider>
  );
}
