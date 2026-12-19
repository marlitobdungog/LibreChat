import { createContext, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

type TeamView = {
  /** True inside `/agents`: chats read like messages, not like a debugging console. */
  active: boolean;
  /** Tool steps, thinking and other technical parts are shown when this is on. */
  showDetails: boolean;
  setShowDetails: (show: boolean) => void;
};

const TeamViewContext = createContext<TeamView>({
  active: false,
  showDetails: false,
  setShowDetails: () => undefined,
});

export function TeamViewProvider({ children }: { children: ReactNode }) {
  const [showDetails, setShowDetails] = useState(false);
  const value = useMemo(() => ({ active: true, showDetails, setShowDetails }), [showDetails]);
  return <TeamViewContext.Provider value={value}>{children}</TeamViewContext.Provider>;
}

export const useTeamView = () => useContext(TeamViewContext);

/** Whether technical details (tool steps, thinking) should be left out of a chat. */
export const useHideDetails = () => {
  const { active, showDetails } = useTeamView();
  return active && !showDetails;
};
