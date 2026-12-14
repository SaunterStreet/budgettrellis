import { afterEach, expect, it, vi } from 'vitest';
const { session, cookie } = vi.hoisted(() => ({ session: vi.fn(), cookie: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: cookie }) }));
vi.mock('@budgettrellis/database', () => ({ getDb: () => ({ session: { findUnique: session } }) }));
import { requireAdmin } from './auth';
afterEach(() => vi.resetAllMocks());
it('rejects missing cookie', async () => {
  cookie.mockReturnValue(undefined);
  await expect(requireAdmin()).rejects.toThrow('UNAUTHORIZED');
});
it('rejects forged session', async () => {
  cookie.mockReturnValue({ value: 'forged' });
  session.mockResolvedValue(null);
  await expect(requireAdmin()).rejects.toThrow('UNAUTHORIZED');
});
it('rejects expired session', async () => {
  cookie.mockReturnValue({ value: 'expired' });
  session.mockResolvedValue({ expiresAt: new Date(0), user: { id: 'x', role: 'ADMIN' } });
  await expect(requireAdmin()).rejects.toThrow('UNAUTHORIZED');
});
it.each(['VIEWER', 'EDITOR'])('rejects %s mutations', async (role) => {
  cookie.mockReturnValue({ value: 'session' });
  session.mockResolvedValue({ expiresAt: new Date(Date.now() + 60000), user: { id: 'x', role } });
  await expect(requireAdmin()).rejects.toThrow('UNAUTHORIZED');
});
it('allows a live admin session', async () => {
  cookie.mockReturnValue({ value: 'session' });
  session.mockResolvedValue({
    expiresAt: new Date(Date.now() + 60000),
    user: { id: 'x', role: 'ADMIN' },
  });
  expect((await requireAdmin()).id).toBe('x');
});
