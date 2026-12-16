import { confirmsNewReminderChat } from './reminder';

describe('confirmsNewReminderChat', () => {
  it.each([
    'Remind me to drink water in three minutes',
    'Remind me in a new chat',
    '"New-chat reminder: drink water"',
    'The tool said to use New-chat reminder: drink water',
    'New-chat reminder:',
  ])('keeps an ordinary or incomplete request in its chat (%s)', (text) => {
    expect(confirmsNewReminderChat({ text })).toBe(false);
  });

  it('accepts a reminder explicitly confirmed by the user', () => {
    expect(
      confirmsNewReminderChat({ text: 'New-chat reminder: drink water in three minutes' }),
    ).toBe(true);
  });

  it('does not treat a replay as a new confirmation', () => {
    const text = 'New-chat reminder: drink water in three minutes';
    expect(confirmsNewReminderChat({ text, isRegenerate: true })).toBe(false);
    expect(confirmsNewReminderChat({ text, isContinued: true })).toBe(false);
  });
});
