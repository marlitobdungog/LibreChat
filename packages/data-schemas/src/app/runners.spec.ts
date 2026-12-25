import { loadRunnersConfig } from './service';

jest.mock('~/config/winston', () => ({
  warn: jest.fn(),
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
}));

describe('loadRunnersConfig', () => {
  it('is off with the design doc defaults when absent', () => {
    expect(loadRunnersConfig({})).toMatchObject({
      enabled: false,
      userCanCreate: false,
      defaultModel: { model: 'claude-haiku-5-5' },
      limits: { maxCostPerRun: 0.05, timeoutSec: 120, idleMinutes: 15 },
    });
  });

  it('reads an admin block', () => {
    const cfg = loadRunnersConfig({ runners: { enabled: true, allowedTriggers: ['idle'] } });
    expect(cfg.enabled).toBe(true);
    expect(cfg.allowedTriggers).toEqual(['idle']);
  });

  it('falls back to disabled on an invalid block', () => {
    expect(
      loadRunnersConfig({ runners: { enabled: true, allowedTriggers: ['bogus'] } } as never)
        .enabled,
    ).toBe(false);
  });
});
