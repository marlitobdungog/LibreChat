import { Constants } from 'librechat-data-provider';
import type { MessageLink } from './window';
import { MESSAGE_WINDOW_SIZE, readMessageWindow, selectMessageWindow } from './window';

/** A conversation of questions (even) and answers (odd), each replying to the one before. */
function chain(length: number, prefix = 'm', root: string = Constants.NO_PARENT): MessageLink[] {
  return Array.from({ length }, (_, i) => ({
    messageId: `${prefix}${i}`,
    parentMessageId: i === 0 ? root : `${prefix}${i - 1}`,
    isCreatedByUser: i % 2 === 0,
  }));
}

describe('selectMessageWindow', () => {
  it('reads a short conversation whole', () => {
    expect(selectMessageWindow(chain(4), { size: 4 })).toBeNull();
    expect(selectMessageWindow([], { size: 4 })).toBeNull();
  });

  it('starts at the message that opens the newest page', () => {
    expect(selectMessageWindow(chain(10), { size: 4 })).toEqual({
      messageIds: ['m6', 'm7', 'm8', 'm9'],
      firstMessageId: 'm6',
    });
  });

  it('opens on the question when the page would start with its answer', () => {
    expect(selectMessageWindow(chain(10), { size: 3 })?.firstMessageId).toBe('m6');
  });

  it('reads only what an earlier page adds, down to the first message', () => {
    const links = chain(10);
    expect(selectMessageWindow(links, { size: 4, before: 'm6' })).toEqual({
      messageIds: ['m2', 'm3', 'm4', 'm5'],
      firstMessageId: 'm2',
    });
    expect(selectMessageWindow(links, { size: 4, before: 'm2' })).toEqual({
      messageIds: ['m0', 'm1'],
    });
    expect(selectMessageWindow(links, { size: 4, before: 'gone' })).toEqual({ messageIds: [] });
  });

  it('keeps the pages a client already has', () => {
    const links = chain(10);
    expect(selectMessageWindow(links, { size: 4, from: 'm2' })?.firstMessageId).toBe('m2');
    expect(selectMessageWindow(links, { size: 4, from: 'm0' })).toBeNull();
    expect(selectMessageWindow(links, { size: 4, from: 'gone' })?.firstMessageId).toBe('m6');
  });

  it('keeps every branch inside the page and leaves out those that fork before it', () => {
    const links = [
      ...chain(3),
      { messageId: 'early', parentMessageId: 'm0' },
      ...chain(10).slice(3),
      { messageId: 'late', parentMessageId: 'm8' },
    ];
    /** `early` is the newest answer to m0, so it is what the client would show there. */
    links.splice(3, 1);
    links.splice(1, 0, { messageId: 'early', parentMessageId: 'm0' });
    const page = selectMessageWindow(links, { size: 4 });
    expect(page?.messageIds).toEqual(['m6', 'm7', 'm8', 'm9', 'late']);
  });

  it('reaches back to the fork when the newest message is on another branch', () => {
    const links = chain(10);
    links.push({ messageId: 'fork', parentMessageId: 'm2', isCreatedByUser: false });
    links.push(...chain(8, 'f', 'fork'));
    links.push({ messageId: 'newest', parentMessageId: 'm9', isCreatedByUser: true });
    const page = selectMessageWindow(links, { size: 4 });
    expect(page?.firstMessageId).toBe('m2');
    expect(page?.messageIds).toContain('newest');
  });

  it('keeps an edited copy of the page’s first message beside it', () => {
    const links = [
      ...chain(10),
      { messageId: 'edited', parentMessageId: 'm5', isCreatedByUser: true },
    ];
    const page = selectMessageWindow(links, { size: 4, from: 'm6' });
    expect(page?.messageIds).toEqual(expect.arrayContaining(['m6', 'm9', 'edited']));
  });

  it('survives a loop in the stored parents', () => {
    const links = [
      ...chain(6),
      { messageId: 'a', parentMessageId: 'b' },
      { messageId: 'b', parentMessageId: 'a' },
    ];
    expect(selectMessageWindow(links, { size: 2 })).toBeNull();
  });
});

describe('readMessageWindow', () => {
  const scope = { conversationId: 'c', user: 'u' };
  const read = { select: '-secret', options: { ownership: 'o' } };

  function setup(length: number, enabled = true) {
    const rows = chain(length);
    const getMessages = jest.fn(
      async (filter: { messageId?: { $in: string[] } }): Promise<MessageLink[]> =>
        rows.filter((row) => filter.messageId?.$in.includes(row.messageId) ?? true),
    );
    const getAppConfig = jest.fn(async () => ({
      endpoints: { agents: { mainThread: { enabled } } },
    }));
    return { getMessages, getAppConfig, deps: { getMessages, getAppConfig } as never };
  }

  it('reads the content of the page only, for the same owner', async () => {
    const { deps, getMessages } = setup(200);
    const rows = await readMessageWindow({ query: {} }, scope, read, deps);
    expect(rows).toHaveLength(MESSAGE_WINDOW_SIZE);
    expect(rows[0]).toMatchObject({ messageId: 'm140', hasEarlier: true });
    expect(rows.slice(1).some((row) => row.hasEarlier)).toBe(false);
    expect(getMessages).toHaveBeenLastCalledWith(
      { ...scope, messageId: { $in: rows.map((row) => row.messageId) } },
      '-secret',
      { ownership: 'o' },
    );
  });

  it('answers with the messages before one', async () => {
    const { deps } = setup(100);
    const rows = await readMessageWindow({ query: { before: 'm40' } }, scope, read, deps);
    expect(rows.map((row) => row.messageId)).toEqual(chain(40).map((row) => row.messageId));
    expect(rows.some((row) => row.hasEarlier)).toBe(false);
  });

  it('ignores a parameter that is not a single id', async () => {
    const { deps } = setup(200);
    const rows = await readMessageWindow({ query: { from: { $ne: '' } } }, scope, read, deps);
    expect(rows).toHaveLength(MESSAGE_WINDOW_SIZE);
  });

  it('reads the whole conversation in one go while main threads are off', async () => {
    const { deps, getMessages } = setup(200, false);
    expect(await readMessageWindow({ query: {} }, scope, read, deps)).toHaveLength(200);
    expect(getMessages).toHaveBeenCalledTimes(1);
  });

  it('reads the whole conversation when the config cannot be read', async () => {
    const { deps, getAppConfig } = setup(200);
    getAppConfig.mockRejectedValueOnce(new Error('down'));
    expect(await readMessageWindow({ query: {} }, scope, read, deps)).toHaveLength(200);
  });
});
