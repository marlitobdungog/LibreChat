import { latestChatId } from '../TeammateRoute';

describe('latestChatId', () => {
  it('opens the first row of a newest-first list', () => {
    expect(latestChatId([{ conversationId: 'newer' }, { conversationId: 'older' }])).toBe('newer');
  });

  it('is undefined when the teammate has no chats yet', () => {
    expect(latestChatId([])).toBeUndefined();
  });
});
