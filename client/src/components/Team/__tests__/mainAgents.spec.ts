import type { Agent } from 'librechat-data-provider';
import { filterMainAgents, getSubagentIds } from '../mainAgents';

const agent = (id: string, extra: Partial<Agent> = {}) => ({ id, name: id, ...extra }) as Agent;

describe('main agents', () => {
  it('hides agents that an enabled agent runs as subagents', () => {
    const agents = [
      agent('boss', { subagents: { enabled: true, agent_ids: ['helper'] } }),
      agent('helper'),
      agent('solo'),
    ];
    expect(filterMainAgents(agents).map((a) => a.id)).toEqual(['boss', 'solo']);
  });

  it('hides members of saved subagent teams', () => {
    const agents = [
      agent('boss', {
        subagents: {
          enabled: true,
          graphs: [
            {
              id: 'g',
              name: 'Team',
              agent_ids: ['a', 'b'],
              entry_agent_id: 'a',
              result_agent_id: 'b',
              edges: [],
            },
          ],
        },
      } as unknown as Partial<Agent>),
      agent('a'),
      agent('b'),
    ];
    expect([...getSubagentIds(agents)].sort()).toEqual(['a', 'b']);
  });

  it('keeps agents listed by an agent whose subagents are off', () => {
    const agents = [
      agent('boss', { subagents: { enabled: false, agent_ids: ['helper'] } }),
      agent('helper'),
    ];
    expect(filterMainAgents(agents)).toHaveLength(2);
  });

  it('keeps handoff targets and agents that only list themselves', () => {
    const agents = [
      agent('lead', {
        edges: [{ from: 'lead', to: 'other', edgeType: 'handoff' }] as Agent['edges'],
      }),
      agent('other'),
      agent('self', { subagents: { enabled: true, agent_ids: ['self'] } }),
    ];
    expect(filterMainAgents(agents).map((a) => a.id)).toEqual(['lead', 'other', 'self']);
  });
});
