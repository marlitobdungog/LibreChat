import { openStore } from './scheduler.mjs';
import { resolveDestination } from './destination.mjs';

export async function createAuthenticatedSchedule({
  userId, agentId, conversationId, input, newChatConfirmed, unattended, getConvo, env = process.env,
}) {
  const owner = env.AGENT_SCHEDULER_OWNER_ID;
  if (
    env.AGENT_SCHEDULER_PER_AGENT_ENABLED !== 'true' ||
    env.AGENT_SCHEDULER_FIXED_ENABLED !== 'true' ||
    !/^[a-f0-9]{24}$/.test(owner ?? '') ||
    owner !== userId ||
    unattended !== false ||
    !env.BRUNO_SCHEDULE_DB?.startsWith('/')
  ) {
    throw new Error('Scheduling is not available in this run.');
  }
  // Validate authenticated turn IDs even when the requested destination is a new chat.
  // Never take the agent, owner, or conversation ID from model-supplied input.
  const trusted = resolveDestination('current_chat', { agentId, conversationId }, { fixedEnabled: true });
  const chat = await getConvo(userId, trusted.conversationId);
  if (
    !chat || chat.isTemporary || chat.expiredAt || chat.isEventBound ||
    (chat.initial_agent_id ?? chat.agent_id) !== trusted.agentId
  ) {
    throw new Error('This chat is not eligible for scheduling.');
  }
  // Only the authenticated foreground turn can opt into a new chat.
  const destination = newChatConfirmed === true ? { destination: 'new_chat' } : trusted;
  const store = openStore(env.BRUNO_SCHEDULE_DB);
  try {
    return {
      ...store.schedule({
        prompt: input?.prompt, run_at: input?.run_at, cadence: input?.cadence,
        ...destination, agentId: trusted.agentId,
      }),
      destination: destination.destination,
    };
  } finally {
    store.close();
  }
}
