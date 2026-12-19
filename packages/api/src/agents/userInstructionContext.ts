import { stripAgentIdSuffix, isEphemeralAgentId } from 'librechat-data-provider';
import { formatAgentUserInstructions } from './context';

type UserInstructionRow = { instruction: string };
type Scope = { userId: string; tenantId?: string; agentId: string };

/** Read current standing instructions for one primary agent on each run preparation. */
export async function loadAgentUserInstructionContext({
  userId,
  tenantId,
  agentId,
  primaryAgentId,
  removalAgentId,
  listAgentUserInstructions,
}: {
  userId?: string | null;
  tenantId?: string | null;
  agentId?: string;
  primaryAgentId?: string;
  removalAgentId?: string;
  listAgentUserInstructions: (scope: Scope) => Promise<UserInstructionRow[]>;
}): Promise<string | undefined> {
  if (
    !userId ||
    !agentId ||
    !primaryAgentId ||
    agentId !== primaryAgentId ||
    isEphemeralAgentId(primaryAgentId)
  ) {
    return undefined;
  }
  const rows = await listAgentUserInstructions({
    userId,
    ...(tenantId ? { tenantId } : {}),
    agentId: stripAgentIdSuffix(primaryAgentId),
  });
  const saved = formatAgentUserInstructions(rows.map(({ instruction }) => instruction));
  if (removalAgentId !== agentId) return saved;
  const notice =
    'App event: The user removed one or more saved instructions for this agent. Apply only the saved instructions currently listed. Earlier messages remain conversation history. Honor fresh explicit requests when appropriate.';
  return saved ? [notice, saved].join('\n\n') : notice;
}
