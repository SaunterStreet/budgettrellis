import { describe, it, expect, vi } from 'vitest';
vi.mock('@budgettrellis/database', () => ({
  getDb: () => ({ aiSettings: { findUnique: async () => ({ creativeV4: {} }) } }),
  Prisma: {},
}));
vi.mock('../ai-settings', () => ({ getRouting: vi.fn(), listProviderConfigs: vi.fn() }));
import { getV4Policy, withV4InvocationPolicy } from './settings';
import { v4PolicySchema } from './contracts';
describe('operator invocation policy isolation', () => {
  it('does not persist or leak enablement into a concurrent ordinary worker', async () => {
    const policy = v4PolicySchema.parse({
      grammar: true,
      director: true,
      critic: true,
      dailyUsd: 1,
      monthlyUsd: 1,
    });
    let release!: () => void;
    const waiting = new Promise<void>((r) => {
      release = r;
    });
    const run = withV4InvocationPolicy(policy, async () => {
      expect((await getV4Policy()).grammar).toBe(true);
      await waiting;
      expect((await getV4Policy()).critic).toBe(true);
    });
    expect((await getV4Policy()).grammar).toBe(false);
    release();
    await run;
    expect((await getV4Policy()).director).toBe(false);
  });
  it('restores parent scope after a nested phase and after failure', async () => {
    const outer = v4PolicySchema.parse({ grammar: true, director: true, critic: false });
    await withV4InvocationPolicy(outer, async () => {
      await expect(
        withV4InvocationPolicy({ ...outer, critic: true }, async () => {
          throw new Error('fixture');
        }),
      ).rejects.toThrow('fixture');
      expect((await getV4Policy()).critic).toBe(false);
    });
    expect((await getV4Policy()).grammar).toBe(false);
  });
  it('returns a copy and rejects unbounded repair policy', async () => {
    const policy = v4PolicySchema.parse({ grammar: true });
    await withV4InvocationPolicy(policy, async () => {
      const p = await getV4Policy();
      p.grammar = false;
      expect((await getV4Policy()).grammar).toBe(true);
    });
    expect(() =>
      withV4InvocationPolicy({ ...policy, maxRepairPasses: 99 }, async () => {}),
    ).toThrow();
  });
});
