import type { Agent } from 'librechat-data-provider';
import { agentMCPServers } from '../useTeammateStatus';

const agent = (extra: Partial<Agent>) => ({ id: 'agent_x', ...extra }) as Agent;

describe('agentMCPServers', () => {
  it('reads the server names a list response carries', () => {
    expect(agentMCPServers(agent({ mcpServerNames: ['orbit'] }), [])).toEqual(['orbit']);
  });

  it('reads servers out of tool keys, including a whole-server selection', () => {
    expect(
      agentMCPServers(agent({ tools: ['list_events_mcp_orbit', 'sys__server__sys_mcp_docs'] }), [
        'orbit',
        'docs',
      ]).sort(),
    ).toEqual(['docs', 'orbit']);
  });

  it('has no servers for an agent that uses none', () => {
    expect(agentMCPServers(agent({ tools: ['web_search'] }), ['orbit'])).toEqual([]);
  });
});
