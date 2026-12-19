import { isNewChatPath, newChatPathFrom, chatPathFrom } from '../chatPaths';

describe('chat paths', () => {
  it('recognises a new chat in the standard and team views only', () => {
    expect(isNewChatPath('/c/new')).toBe(true);
    expect(isNewChatPath('/agents/agent_abc/c/new')).toBe(true);
    expect(isNewChatPath('/c/abc')).toBe(false);
    expect(isNewChatPath('/agents/Productivity/c/new')).toBe(false);
  });

  it('keeps the view when naming or resetting a chat', () => {
    expect(chatPathFrom('/c/new', 'id1')).toBe('/c/id1');
    expect(chatPathFrom('/agents/agent_abc/c/new', 'id1')).toBe('/agents/agent_abc/c/id1');
    expect(chatPathFrom('/agents/agent_abc/c/old', 'id1')).toBe('/agents/agent_abc/c/id1');
    expect(chatPathFrom('/search', 'id1')).toBe('/c/id1');
    expect(newChatPathFrom('/agents/agent_abc/c/new')).toBe('/agents/agent_abc/c/new');
    expect(newChatPathFrom('/c/xyz')).toBe('/c/new');
  });
});
