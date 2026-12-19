import { Navigate, useLocation } from 'react-router-dom';
import { useTeammates } from './useTeammates';
import { useLocalize } from '~/hooks';

const LAST_KEY = 'team:lastAgentId';

export const rememberTeammate = (agentId: string) => {
  try {
    localStorage.setItem(LAST_KEY, agentId);
  } catch {
    /* storage unavailable: the first teammate opens instead */
  }
};

/** `/agents`: opens the teammate you last talked to, else the first one. */
export default function TeamHome() {
  const { search } = useLocation();
  const { teammates, isLoading } = useTeammates();
  const localize = useLocalize();
  /* An old marketplace link (`/agents?mine=1`, `/agents?q=…`) still lands on the marketplace. */
  const params = new URLSearchParams(search);
  if (params.has('mine') || params.has('q')) {
    return <Navigate to={`/workspace/marketplace${search}`} replace />;
  }
  if (isLoading) {
    return null;
  }
  let last: string | null = null;
  try {
    last = localStorage.getItem(LAST_KEY);
  } catch {
    last = null;
  }
  const target = teammates.find((agent) => agent.id === last) ?? teammates[0];
  if (!target) {
    return <p className="text-text-secondary p-6">{localize('com_team_no_teammates_create')}</p>;
  }
  return <Navigate to={`/agents/${target.id}`} replace />;
}
