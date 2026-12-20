import { isSubagentsEnabled, isSubagentGraphsEnabled } from 'librechat-data-provider';
import type { Agent } from 'librechat-data-provider';

/**
 * Ids of agents that other agents run as subagents. An agent is a subagent when another agent
 * has subagents switched on and names it in `subagents.agent_ids` or in a team under
 * `subagents.graphs`. Handoff `edges` and the legacy `agent_ids` chain are not subagents, and
 * an agent naming itself (`allowSelf`) does not hide itself.
 */
export function getSubagentIds(agents: readonly Agent[]): Set<string> {
  const ids = new Set<string>();
  for (const agent of agents) {
    const config = agent.subagents;
    if (!config) {
      continue;
    }
    const named: string[] = [];
    if (isSubagentsEnabled(config)) {
      named.push(...(config.agent_ids ?? []));
    }
    if (isSubagentGraphsEnabled(config)) {
      for (const graph of config.graphs ?? []) {
        named.push(...graph.agent_ids);
      }
    }
    for (const id of named) {
      if (id !== agent.id) {
        ids.add(id);
      }
    }
  }
  return ids;
}

/** The agents worth showing as teammates: everything except those used as subagents. */
export function filterMainAgents<T extends Agent>(agents: readonly T[]): T[] {
  const subagents = getSubagentIds(agents);
  return agents.filter((agent) => !subagents.has(agent.id));
}
