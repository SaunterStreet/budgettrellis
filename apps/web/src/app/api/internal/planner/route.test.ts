import { afterEach, expect, it, vi } from 'vitest';
const { plan } = vi.hoisted(() => ({ plan: vi.fn(async () => ({ created: 0, slots: [] })) }));
vi.mock('@budgettrellis/services', () => ({ planDailyQueue: plan }));
vi.mock('@budgettrellis/queue', () => ({ enqueue: vi.fn() }));
import { POST } from './route';
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it.each([undefined, 'Bearer wrong'])(
  'checks bearer inside handler without middleware',
  async (authorization) => {
    vi.stubEnv('INTERNAL_API_TOKEN', 'audit-token');
    const response = await POST(
      new Request('http://localhost/api/internal/planner', {
        method: 'POST',
        headers: authorization ? { authorization } : {},
        body: '{"action":"plan-pins"}',
      }),
    );
    expect(response.status).toBe(401);
    expect(plan).not.toHaveBeenCalled();
  },
);
it('allows valid bearer and rejects malformed JSON', async () => {
  vi.stubEnv('INTERNAL_API_TOKEN', 'audit-token');
  const request = (body: string) =>
    new Request('http://localhost/api/internal/planner', {
      method: 'POST',
      headers: { authorization: 'Bearer audit-token' },
      body,
    });
  expect((await POST(request('broken'))).status).toBe(400);
  expect((await POST(request('{"action":"plan-pins"}'))).status).toBe(200);
  expect(plan).toHaveBeenCalledOnce();
});
