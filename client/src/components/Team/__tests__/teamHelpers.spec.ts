import type { TMessage } from 'librechat-data-provider';
import { agentColor } from '../teamColors';
import { buildDayLabels } from '../useTeamMessages';
import { formatWhen } from '../useTeammateActivity';

const message = (messageId: string, createdAt: string) => ({ messageId, createdAt }) as TMessage;

describe('team helpers', () => {
  it('gives a teammate the same colour every time', () => {
    expect(agentColor('agent_abc')).toBe(agentColor('agent_abc'));
    expect(agentColor('agent_abc')).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('puts a day divider only on the first message of each day', () => {
    const labels = buildDayLabels(
      [
        message('a', '2026-12-18T09:00:00'),
        message('b', '2026-12-18T10:00:00'),
        message('c', '2026-12-19T09:00:00'),
      ],
      (value) => value.slice(0, 10),
    );
    expect([...labels.keys()]).toEqual(['a', 'c']);
    expect(labels.get('c')).toBe('2026-12-19');
  });

  it('dates a row by time today and by name or day before', () => {
    const now = new Date();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
    expect(formatWhen(yesterday, 'Yesterday')).toBe('Yesterday');
    expect(formatWhen(undefined, 'Yesterday')).toBe('');
    expect(formatWhen(now, 'Yesterday')).toMatch(/\d/);
  });
});
