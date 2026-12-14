import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  researchTopicEvidence,
  researchDocumentText,
  researchSourceUrls,
  validateResearchUrl,
  isPublicResearchAddress,
  MemoryResearchCache,
  FileResearchCache,
  type ResearchTransport,
  type ResearchResponse,
} from './research';
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const url = 'https://consumer.gov/your-money/making-budget';
const paragraph =
  'A planned contribution is a personal budget decision. If you have not transferred that amount, the plan does not establish that the funds have already been set aside. Record what you actually spend separately from what you plan to spend.';
const html = `<html><title>Budget guidance</title><header>Site navigation</header><main><h1>Planning and spending</h1><p>${paragraph}</p><script>Invented statement capabilities</script><aside>Contact us</aside><p>Use the amounts from your own records to compare your plan with your actual expenses. A record is evidence only for the fields and dates it actually includes; a label cannot create missing information.</p></main><footer>Site footer</footer></html>`;
const response = (
  body = html,
  statusCode = 200,
  headers: Record<string, string> = {},
): ResearchResponse => ({
  statusCode,
  headers: { 'content-type': 'text/html; charset=utf-8', ...headers },
  body: Buffer.from(body),
});
const resolve = vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]);
const input = {
  title: 'Compare planned and spent household money',
  readerPromise: 'Compare recorded expenses with the plan',
  explanatoryGaps: ['planned versus paid'],
};
const one = {
  proposedUrls: [url],
  policy: { maxUrls: 1, retries: 0 },
  cache: new MemoryResearchCache(),
  resolve,
};
beforeEach(() => {
  one.cache = new MemoryResearchCache();
  resolve.mockClear();
});

describe('actual-document research and cache', () => {
  it('persistent cache reuses a real document and refuses oversize or symlink entries before reading them', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'research-cache-proof-'));
    try {
      const cache = new FileResearchCache(directory),
        transport = vi.fn<ResearchTransport>(async () => response());
      await researchTopicEvidence(input, { ...one, cache, transport });
      expect(
        (await researchTopicEvidence(input, { ...one, cache, transport })).metrics.cacheHits,
      ).toBe(1);
      const path = join(directory, sha('research-html@2\n' + url) + '.json');
      await writeFile(path, 'x'.repeat(150_001));
      expect(await cache.get(url)).toBeNull();
      await rm(path);
      const target = join(directory, 'unrelated.json');
      await writeFile(target, '{"private":"unrelated"}');
      await symlink(target, path);
      expect(await cache.get(url)).toBeNull();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
  it('retains full main content and exact contiguous excerpts, preserving conditions and distinctions', async () => {
    const transport = vi.fn<ResearchTransport>(async () => response());
    const result = await researchTopicEvidence(input, {
      ...one,
      transport,
      now: () => Date.parse('2026-10-08T00:00:00Z'),
    });
    expect(result.status).toBe('FETCHED');
    expect(result.metrics.calls).toBe(1);
    const source = result.sources[0]!;
    expect(source.text).toContain(paragraph);
    expect(source.bodySha256).toBe(sha(html));
    expect(source.textSha256).toBe(sha(source.text));
    expect(source.authority).toBe('GOVERNMENT');
    expect(source.authorityIdentity).toBe('Federal Trade Commission — Consumer.gov');
    expect(source.freshness).toBe('EVERGREEN');
    expect(source.expiresAt).toBe('2026-11-07T00:00:00.000Z');
    expect(source.text).not.toMatch(/Site navigation|Site footer|Invented statement|Contact us/);
    for (const excerpt of source.excerpts) {
      expect(source.text.slice(excerpt.sourceStart, excerpt.sourceEnd)).toBe(excerpt.text);
      expect(excerpt.sha256).toBe(sha(excerpt.text));
    }
    expect(transport.mock.calls[0]![1].address).toEqual({ address: '93.184.216.34', family: 4 });
  });
  it('reuses actual documents but selects new excerpts for each topic, and rejects changed/expired cache bytes', async () => {
    const cache = new MemoryResearchCache(),
      transport = vi.fn<ResearchTransport>(async () => response());
    const now = () => Date.parse('2026-10-08T00:00:00Z');
    const first = await researchTopicEvidence(input, { ...one, cache, transport, now });
    const second = await researchTopicEvidence(
      { ...input, title: 'Record your actual expenses' },
      { ...one, cache, transport, now },
    );
    expect(second.metrics.cacheHits).toBe(1);
    expect(second.metrics.calls).toBe(0);
    expect(second.sources[0]!.textSha256).toBe(first.sources[0]!.textSha256);
    expect(transport).toHaveBeenCalledTimes(1);
    const cached = (await cache.get(url)) as { source: { text: string } };
    cached.source.text += ' A grocery list always identifies the payer.';
    const corrupt = { get: async () => cached, put: async () => {} };
    const refreshed = await researchTopicEvidence(input, {
      ...one,
      cache: corrupt,
      transport,
      now,
    });
    expect(refreshed.metrics.calls).toBe(1);
    expect(refreshed.sources[0]!.text).not.toContain('always identifies');
    const expired = await researchTopicEvidence(input, {
      ...one,
      cache,
      transport,
      now: () => Date.parse('2026-12-01T00:00:00Z'),
    });
    expect(expired.metrics.calls).toBe(1);
  });
  it('cannot reuse month-old evergreen evidence for a time-sensitive assertion', async () => {
    const cache = new MemoryResearchCache(),
      transport = vi.fn<ResearchTransport>(async () => response());
    await researchTopicEvidence(input, {
      ...one,
      cache,
      transport,
      now: () => Date.parse('2026-10-01T00:00:00Z'),
    });
    const result = await researchTopicEvidence(
      { ...input, timeSensitive: true },
      { ...one, cache, transport, now: () => Date.parse('2026-10-08T00:00:00Z') },
    );
    expect(result.metrics.calls).toBe(1);
    expect(result.sources[0]!.freshness).toBe('TIME_SENSITIVE');
    expect(result.sources[0]!.expiresAt).toBe('2026-10-09T00:00:00.000Z');
  });
  it('invalid expiry and stalled cache do not authorize or indefinitely delay research', async () => {
    const cache = new MemoryResearchCache(),
      transport = vi.fn<ResearchTransport>(async () => response());
    await researchTopicEvidence(input, { ...one, cache, transport });
    const stored = (await cache.get(url)) as { source: { expiresAt: string } };
    stored.source.expiresAt = 'not-a-date';
    const invalid = await researchTopicEvidence(input, {
      ...one,
      cache: { get: async () => stored, put: async () => {} },
      transport,
    });
    expect(invalid.metrics.calls).toBe(1);
    const stalled = await researchTopicEvidence(input, {
      ...one,
      cache: { get: async () => new Promise(() => {}), put: async () => {} },
      transport,
      policy: { maxUrls: 1, totalMs: 20 },
    });
    expect(stalled.metrics.latencyMs).toBeLessThan(250);
  });
  it('does not search for code-owned or explicitly complete explanatory knowledge', async () => {
    const transport = vi.fn<ResearchTransport>(async () => response());
    const result = await researchTopicEvidence(
      { ...input, explanatoryGaps: [] },
      { ...one, transport },
    );
    expect(result.status).toBe('NOT_NEEDED');
    expect(result.metrics.calls).toBe(0);
    expect(transport).not.toHaveBeenCalled();
  });
  it('URL ranking responds to broad concepts, not individual titles, without assuming coverage', () => {
    expect(
      researchSourceUrls({ title: 'Plan the timing of paycheck income and bills' })[0],
    ).toContain('financial-well-being');
    expect(researchSourceUrls({ title: 'Compare prices before a purchase' })[0]).toBe(
      'https://www.mymoney.gov/spend',
    );
    expect(
      researchSourceUrls({ title: 'Algebraic topology and knot classification' }),
    ).toHaveLength(0);
  });
  it('plural concepts retain the same broad coverage and purchases have independent primary authorities', () => {
    const plural = researchSourceUrls({ title: 'Compare purchase records and receipts' });
    expect(plural).toContain('https://consumer.ftc.gov/articles/online-shopping');
    expect(plural).toContain(
      'https://www.consumerfinance.gov/owning-a-home/prepare/assess-your-spending/',
    );
    const singular = researchSourceUrls({ title: 'Compare purchase record and receipt' });
    expect(plural).toEqual(singular);
    expect(plural.length).toBeGreaterThan(1);
    expect(validateResearchUrl('https://consumer.ftc.gov/articles/online-shopping').hostname).toBe(
      'consumer.ftc.gov',
    );
  });
  it('retains the owned main document rather than a preceding unrelated article teaser', () => {
    const teaser =
      '<article><h2>Unrelated news</h2><p>' + 'Unrelated narrative. '.repeat(20) + '</p></article>';
    const owned = researchDocumentText(
      Buffer.from('<title>Owned document</title>' + teaser + html),
      'text/html',
    );
    expect(owned.text).toContain(paragraph);
    expect(owned.text).not.toContain('Unrelated narrative');
    expect(owned.text).not.toContain('Unrelated news');
  });
  it('without main, requires an unambiguous article and refuses unrelated teaser collections', () => {
    const first =
      '<article><h2>Teaser</h2><p>' + 'Unrelated narrative. '.repeat(20) + '</p></article>';
    const owned = '<article><h1>Owned document</h1><p>' + paragraph + '</p></article>';
    expect(researchDocumentText(Buffer.from(first + owned), 'text/html').text).toContain(paragraph);
    expect(() => researchDocumentText(Buffer.from(first + first), 'text/html')).toThrow(
      'AMBIGUOUS_ARTICLE_CONTENT',
    );
  });
});

describe('bounded safe retrieval', () => {
  it.each([
    'http://consumer.gov/your-money/making-budget',
    'https://consumer.gov.evil.test/a',
    'https://consumer.gov@evil.test/a',
    'https://user:password@consumer.gov/a',
    'https://127.0.0.1/a',
    'https://[::1]/a',
    'https://consumer.gov:8443/a',
    'file:///etc/passwd',
    'https://consumer.gov/redirect/a',
    'https://consumer.gov/a?url=http://localhost',
  ])('rejects unsafe URL %s before retrieval', (value) => {
    expect(() => validateResearchUrl(value)).toThrow('UNSAFE_URL');
  });
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.2.3',
    '169.254.169.254',
    '100.64.1.1',
    '0.0.0.0',
    '192.0.2.1',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.1',
    '::1',
    'fc00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '2001:db8::1',
    '2001:0db8:0000::1',
    '2001:0000::1',
    '2001:0002::1',
    '192.88.99.1',
  ])('rejects private/reserved DNS address %s', (address) => {
    expect(isPublicResearchAddress(address)).toBe(false);
  });
  it('never records rejected URL credentials or query tokens in acquisition metadata', async () => {
    const result = await researchTopicEvidence(input, {
      ...one,
      proposedUrls: ['https://user:private-secret@consumer.gov/a?token=private-token'],
    });
    expect(result.sources).toHaveLength(0);
    expect(JSON.stringify(result)).not.toMatch(/private-secret|private-token|user:/);
  });
  it('pins only public resolved addresses and refuses a mixed or mismatched DNS set', async () => {
    const transport = vi.fn<ResearchTransport>(async () => response());
    const unsafe = await researchTopicEvidence(input, {
      ...one,
      transport,
      resolve: async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ],
    });
    expect(unsafe.status).toBe('UNAVAILABLE');
    expect(unsafe.attempts[0]!.errorCode).toBe('UNSAFE_ADDRESS');
    expect(transport).not.toHaveBeenCalled();
    await researchTopicEvidence(input, {
      ...one,
      transport,
      resolve: async () => [{ address: '93.184.216.34', family: 6 }],
    });
    expect(transport).not.toHaveBeenCalled();
  });
  it('revalidates redirects before network access and obeys call and redirect budgets', async () => {
    const transport = vi.fn<ResearchTransport>(async () =>
      response('', 302, { location: 'https://127.0.0.1/secret' }),
    );
    const result = await researchTopicEvidence(input, { ...one, transport });
    expect(result.status).toBe('UNAVAILABLE');
    expect(transport).toHaveBeenCalledTimes(1);
    const loop = vi.fn<ResearchTransport>(async () => response('', 302, { location: url }));
    const bounded = await researchTopicEvidence(input, {
      ...one,
      transport: loop,
      policy: { maxUrls: 1, maxCalls: 2 },
    });
    expect(bounded.metrics.calls).toBe(2);
    expect(loop).toHaveBeenCalledTimes(2);
    expect(bounded.missingReasons).toContain('Research HTTP call budget exhausted.');
  });
  it('backs off once for 429 and reports the actual calls, without treating the response as evidence', async () => {
    const transport = vi
      .fn<ResearchTransport>()
      .mockResolvedValueOnce(response('', 429))
      .mockResolvedValueOnce(response());
    const result = await researchTopicEvidence(input, {
      ...one,
      transport,
      policy: { maxUrls: 1, retries: 1 },
    });
    expect(result.metrics.calls).toBe(2);
    expect(result.metrics.retries).toBe(1);
    expect(result.attempts.map((a) => a.statusCode)).toEqual([429, 200]);
    expect(result.sources).toHaveLength(1);
  });
  it.each([
    { result: response('Search snippet: budget matters.'), reason: 'NO_ARTICLE_CONTENT' },
    { result: response(html, 200, { 'content-type': 'application/pdf' }), reason: 'CONTENT_TYPE' },
    { result: response(html, 200, { 'content-encoding': 'gzip' }), reason: 'CONTENT_ENCODING' },
    {
      result: response('<main><p>Verify you are human. ' + 'challenge '.repeat(30) + '</p></main>'),
      reason: 'NO_EXPLANATORY_CONTENT',
    },
  ])(
    'does not accept snippets, unsupported types, compressed or WAF responses ($reason)',
    async ({ result: raw, reason }) => {
      const result = await researchTopicEvidence(input, { ...one, transport: async () => raw });
      expect(result.sources).toHaveLength(0);
      expect(result.attempts[0]!.errorCode).toBe(reason);
    },
  );
  it('rejects oversize bodies/text without clipping their conditions or meaning', async () => {
    const bytes = await researchTopicEvidence(input, {
      ...one,
      transport: async () => response(),
      policy: { maxUrls: 1, maxBodyBytes: 100 },
    });
    expect(bytes.sources).toHaveLength(0);
    expect(bytes.attempts[0]!.errorCode).toBe('BODY_LIMIT');
    const chars = await researchTopicEvidence(input, {
      ...one,
      transport: async () => response(),
      policy: { maxUrls: 1, maxSourceChars: 200 },
    });
    expect(chars.sources).toHaveLength(0);
    expect(chars.attempts[0]!.errorCode).toBe('TEXT_LIMIT');
  });
  it('bounds a stalled DNS/transport and retains successful evidence when another source fails', async () => {
    const stalled = await researchTopicEvidence(input, {
      ...one,
      resolve: async () => new Promise(() => {}),
      policy: { maxUrls: 1, timeoutMs: 10, totalMs: 20 },
    });
    expect(stalled.status).toBe('UNAVAILABLE');
    expect(stalled.attempts[0]!.errorCode).toBe('TIMEOUT');
    const mixed = await researchTopicEvidence(input, {
      ...one,
      proposedUrls: [url, 'https://www.mymoney.gov/spend'],
      policy: { maxUrls: 2 },
      transport: async (target) =>
        target.hostname === 'consumer.gov' ? response() : response('', 503),
    });
    expect(mixed.status).toBe('PARTIAL');
    expect(mixed.sources).toHaveLength(1);
    expect(mixed.metrics.errors).toBe(1);
  });
  it('HTML normalization preserves Unicode and entity meaning with source offsets', () => {
    const parsed = researchDocumentText(
      Buffer.from(html.replace('personal budget', 'reader’s &quot;personal&quot; budget')),
      'text/html',
    );
    expect(parsed.text).toContain('reader’s "personal" budget');
    expect(() => researchDocumentText(Buffer.from('<main>bad</main>'), 'text/html')).toThrow(
      'NO_EXPLANATORY_CONTENT',
    );
  });
});
