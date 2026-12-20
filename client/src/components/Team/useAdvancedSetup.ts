import { useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { sidebarPresentationAtom, resolveSidebarPresentation } from '~/store/sidebarPresentation';
import { activePanelAtom } from '~/Providers/ActivePanelContext';
import { useGetStartupConfig } from '~/data-provider';

/**
 * Where "Advanced setup" goes. Workspace mode has an agents page that takes the agent in its
 * address. Panel mode (the default) has no such page: `/workspace/*` sends it to a new chat, so
 * the setup is the agents panel of the sidebar, opened over a chat with that agent selected.
 */
export default function useAdvancedSetup(agentId?: string) {
  const preference = useAtomValue(sidebarPresentationAtom);
  const setActivePanel = useSetAtom(activePanelAtom);
  const { data: config } = useGetStartupConfig();
  const isWorkspace =
    resolveSidebarPresentation(preference, config?.interface?.sidebarPresentation) === 'workspace';
  const encoded = agentId ? encodeURIComponent(agentId) : null;
  const onClick = useCallback(() => {
    if (!isWorkspace) {
      setActivePanel('agents');
    }
  }, [isWorkspace, setActivePanel]);
  const to = isWorkspace
    ? `/workspace/agents${encoded ? `?agent=${encoded}` : ''}`
    : `/c/new${encoded ? `?agent_id=${encoded}` : ''}`;
  return { to, onClick };
}
