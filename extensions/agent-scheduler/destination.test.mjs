import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveDestination } from './destination.mjs';

const chatA = 'f5cfaf83-3d54-5a8b-a964-f3efed1953a5';
const chatB = '750e28cc-7d69-5133-a5ef-a1006b3372dd';
const agentId = 'agent_test_fixture';

test('when same-chat delivery is enabled the default follows the current turn, not a prior chat', () => {
  for (const conversationId of [chatA, chatB]) {
    assert.deepEqual(resolveDestination(undefined, { conversationId, agentId }, { fixedEnabled: true }),
      { destination: 'current_chat', conversationId, agentId });
  }
});

test('an explicit new chat overrides an existing chat and needs no chat id', () => {
  assert.deepEqual(resolveDestination('new_chat', { conversationId: chatA, agentId }, { fixedEnabled: true }),
    { destination: 'new_chat' });
  assert.deepEqual(resolveDestination('new_chat'), { destination: 'new_chat' });
});

test('missing chat context and unavailable same-chat delivery do not fall back silently', () => {
  assert.throws(() => resolveDestination(undefined, {conversationId: 'new', agentId}, {fixedEnabled:true}),
    /cannot be used/);
  assert.throws(() => resolveDestination('current_chat', { conversationId: chatA, agentId }),
    /unavailable/);
  assert.throws(() => resolveDestination(chatB, { conversationId: chatA, agentId }, { fixedEnabled:true }),
    /Use current_chat or new_chat/);
});
