import { useMemo } from 'react';
import { splitMCPToolKey } from 'librechat-data-provider';
import type { Agent } from 'librechat-data-provider';
import { useMCPConnectionStatusQuery } from '~/data-provider/Tools/queries';
import { getMCPConnectionView } from '~/hooks/MCP/connection';

export type TeammateStatus = {
  /** `needs_help` when a server the agent uses must be signed in again or fixed. */
  state: 'active' | 'needs_help';
  /** The MCP servers behind `needs_help`. */
  servers: string[];
};

const NEEDS_HELP = new Set(['needs_authorization', 'needs_configuration', 'error', 'failed']);

/** The MCP servers an agent's tools come from. */
export function agentMCPServers(agent: Agent, knownServers: readonly string[]): string[] {
  /* The list response carries the server names only; the tools are left out of it. */
  const servers = new Set<string>(agent.mcpServerNames ?? []);
  for (const tool of agent.tools ?? []) {
    const [, server] = splitMCPToolKey(tool, knownServers);
    if (server) {
      servers.add(server);
    }
  }
  return [...servers];
}

/** Worked out in the browser from the MCP connection status the app already reads. */
export function useTeammateStatuses(teammates: Agent[]): Record<string, TeammateStatus> {
  const { data } = useMCPConnectionStatusQuery();
  const connectionStatus = data?.connectionStatus;
  return useMemo(() => {
    const known = Object.keys(connectionStatus ?? {});
    const result: Record<string, TeammateStatus> = {};
    for (const agent of teammates) {
      const servers = agentMCPServers(agent, known).filter((server) => {
        const view = getMCPConnectionView(connectionStatus?.[server]);
        return NEEDS_HELP.has(view.state);
      });
      result[agent.id] = { state: servers.length > 0 ? 'needs_help' : 'active', servers };
    }
    return result;
  }, [teammates, connectionStatus]);
}
