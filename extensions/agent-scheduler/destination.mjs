// Destination IDs are injected from the authenticated LibreChat turn, never from tool arguments.
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const agentId = /^agent_[A-Za-z0-9_-]{4,100}$/;

export function resolveDestination(choice, context, { fixedEnabled = false } = {}) {
  if (choice != null && choice !== 'new_chat' && choice !== 'current_chat') {
    throw new Error('Use current_chat or new_chat as the destination.');
  }
  if (choice === 'new_chat' || (choice == null && !fixedEnabled)) {
    return { destination: 'new_chat' };
  }
  if (!fixedEnabled) {
    throw new Error('Existing-chat delivery is unavailable. Ask whether a new chat is okay.');
  }
  if (!uuid.test(context?.conversationId ?? '') || !agentId.test(context?.agentId ?? '')) {
    throw new Error('This chat cannot be used as a schedule destination. Ask whether a new chat is okay.');
  }
  return { destination: 'current_chat', conversationId: context.conversationId, agentId: context.agentId };
}
