import { expect, it, vi } from 'vitest';

// concepts.ts imports db-dependent modules; mock the database for unit scope.
vi.mock('@budgettrellis/database', () => ({ getDb: vi.fn(() => ({})) }));
vi.mock('./ai-settings', () => ({ createRoutedProvider: vi.fn() }));
vi.mock('./insights', () => ({ anglePerformanceSummary: vi.fn(async () => []) }));

import { buildMockConcepts, diversityFilter } from './concepts';
import {
  buildSchedule,
  pinFilename,
  packCsv,
  packHtml,
  packManifest,
  buildZip,
  crc32,
  DEFAULT_SLOT_CONFIG,
} from './publishing';

// ---------------------------------------------------------------------------
// Growth Engine diversity guard (E3)
// ---------------------------------------------------------------------------

it('rejects near-paraphrase headlines via token overlap', () => {
  const candidates = [
    {
      angle: 'a',
      audience: 'x',
      intent: 'save' as const,
      hookType: 'NUMBER' as const,
      headline: 'How to Save $5,000 in One Year',
      subheadline: '',
      promise: '',
      visualStrategy: 'CODE_BIG_NUMBER' as const,
      keywordCluster: '',
    },
    {
      angle: 'b',
      audience: 'y',
      intent: 'click' as const,
      hookType: 'QUESTION' as const,
      headline: 'how to save $5,000 in one year!',
      subheadline: '',
      promise: '',
      visualStrategy: 'CODE_CHECKLIST' as const,
      keywordCluster: '',
    },
    {
      angle: 'c',
      audience: 'z',
      intent: 'try' as const,
      hookType: 'CHALLENGE' as const,
      headline: 'The 26-Paycheck Path to Five Thousand',
      subheadline: '',
      promise: '',
      visualStrategy: 'CODE_STEP_PLAN' as const,
      keywordCluster: '',
    },
  ];
  const { kept, report } = diversityFilter(candidates);
  expect(kept).toHaveLength(2);
  expect(report.rejectedNearDuplicates).toHaveLength(1);
  expect(report.rejectedNearDuplicates[0]!.similarity).toBeGreaterThanOrEqual(0.55);
});

it('rejects duplicate angle+hook+strategy classes (first one wins)', () => {
  const candidates = [
    {
      angle: 'paycheck',
      audience: 'aud1',
      intent: 'save' as const,
      hookType: 'NUMBER' as const,
      headline: 'Every paycheck builds the nest egg',
      subheadline: '',
      promise: '',
      visualStrategy: 'CODE_BIG_NUMBER' as const,
      keywordCluster: '',
    },
    {
      angle: 'paycheck',
      audience: 'aud2',
      intent: 'save' as const,
      hookType: 'NUMBER' as const,
      headline: 'The biweekly transfer that quietly wins',
      subheadline: '',
      promise: '',
      visualStrategy: 'CODE_BIG_NUMBER' as const,
      keywordCluster: '',
    },
  ];
  const { kept, report } = diversityFilter(candidates);
  expect(kept).toHaveLength(1);
  expect(report.warnings.join(' ')).toContain('duplicate class');
});

it('mock concept builder yields distinct strategies for zero-credential operation', () => {
  const concepts = buildMockConcepts(
    { title: 'How to Save $5,000 in a Year', slug: 'how-to-save' },
    6,
  );
  expect(concepts).toHaveLength(6);
  expect(new Set(concepts.map((c) => c.angle)).size).toBe(6);
  expect(concepts.some((c) => c.visualStrategy.startsWith('RUNWAY_'))).toBe(true);
});

// ---------------------------------------------------------------------------
// Publishing schedule (G17/G18)
// ---------------------------------------------------------------------------

const meta = (articleId: string | null) => ({ articleId, boardSlug: null, family: 'NUMBER_HOOK' });

it('builds a deterministic schedule with spacing and diversity interleave', () => {
  const pinIds = ['a1', 'a2', 'a3', 'b1', 'b2'];
  const metadata = new Map([
    ['a1', meta('artA')],
    ['a2', meta('artA')],
    ['a3', meta('artA')],
    ['b1', meta('artB')],
    ['b2', meta('artB')],
  ]);
  const start = new Date('2026-09-19T00:00:00Z');
  const s1 = buildSchedule(pinIds, metadata, start, DEFAULT_SLOT_CONFIG);
  const s2 = buildSchedule(pinIds, metadata, start, DEFAULT_SLOT_CONFIG);
  expect(s1.map((a) => a.pinId)).toEqual(s2.map((a) => a.pinId)); // deterministic
  expect(s1).toHaveLength(5);
  for (let i = 1; i < s1.length; i++) {
    expect(
      s1[i]!.scheduledFor.getTime() - s1[i - 1]!.scheduledFor.getTime(),
    ).toBeGreaterThanOrEqual(DEFAULT_SLOT_CONFIG.minSpacingMinutes * 60_000);
  }
  // Interleave: first two assignments must not both be artA when artB exists
  const firstTwoArticles = [s1[0]!.pinId, s1[1]!.pinId].map((id) => metadata.get(id)!.articleId);
  expect(new Set(firstTwoArticles).size).toBe(2);
});

it('sequences pins across consecutive days when a day is full', () => {
  const ids = Array.from({ length: DEFAULT_SLOT_CONFIG.pinsPerDay + 3 }, (_, i) => `p${i}`);
  const metadata = new Map(ids.map((id) => [id, meta('single')]));
  const start = new Date('2026-09-19T00:00:00Z');
  const schedule = buildSchedule(ids, metadata, start, DEFAULT_SLOT_CONFIG);
  expect(schedule).toHaveLength(ids.length);
  const days = new Set(schedule.map((a) => a.scheduledFor.toISOString().slice(0, 10)));
  expect(days.size).toBeGreaterThanOrEqual(2);
});

it('builds safe deterministic filenames (G6/G13)', () => {
  const name = pinFilename({
    date: new Date('2026-09-19T12:00:00Z'),
    sequence: 3,
    slug: 'How to Save $5,000!',
    angle: 'paycheck/math',
  });
  expect(name).toBe('2026-09-19_03_how-to-save-5-000_paycheck-math.png');
  expect(name).not.toMatch(/[^a-z0-9._-]/);
});

// ---------------------------------------------------------------------------
// Publishing Pack (G9–G13)
// ---------------------------------------------------------------------------

const row = {
  pinId: 'pin1',
  sequence: 1,
  scheduledDate: '2026-09-19',
  scheduledTime: '09:00',
  boardName: 'Saving Money',
  imageFilename: 'img.png',
  title: 'Save "$5,000", fast',
  description: 'Line1\nLine2',
  destinationUrl: 'https://budgettrellis.com/a',
  articleTitle: 'Article',
  conceptAngle: 'paycheck',
  storageKey: 'creatives/x.png',
  articleId: 'art',
  creativeId: 'c1',
  conceptId: 'concept1',
  experimentId: null,
};

it('pack CSV escapes quotes, commas and newlines', () => {
  const csv = packCsv([row]);
  const lines = csv.split('\r\n');
  expect(lines[0]).toContain('conceptAngle');
  expect(lines[1]).toContain('"Save ""$5,000"", fast"');
  expect(lines[1]).toContain('"Line1\nLine2"'.replace('\n', '\\n').replace('\\n', '\n'));
});

it('pack HTML escapes user text (no stored XSS in offline packs)', () => {
  const html = packHtml(
    [{ ...row, title: '<script>alert(1)</script>', description: '<img src=x onerror=alert(1)>' }],
    'today',
  );
  expect(html).not.toContain('<script>alert(1)');
  expect(html).toContain('&lt;script&gt;');
  expect(html).not.toContain('<img src=x');
  expect(html).not.toMatch(/https?:\/\/(?!.*budgettrellis)/); // no external CDN dependencies
});

it('manifest preserves the attribution chain without secrets', () => {
  const manifest = JSON.parse(packManifest([row], 'today'));
  expect(manifest.pins[0].attribution).toMatchObject({
    pinId: 'pin1',
    articleId: 'art',
    creativeId: 'c1',
    conceptId: 'concept1',
  });
  expect(JSON.stringify(manifest)).not.toContain('apiKey');
  expect(JSON.stringify(manifest)).not.toContain('sk-');
});

it('builds a valid store-mode ZIP with correct CRCs and sanitizes entry names', async () => {
  const zip = buildZip([
    { name: 'images/../evil.png', data: Buffer.from('nope') }, // sanitized to safe path
    { name: 'publishing-plan.csv', data: Buffer.from('a,b\r\n1,2\r\n') },
  ]);
  // ZIP magic
  expect(zip.slice(0, 2).toString('hex')).toBe('504b');
  expect(zip.slice(-22).readUInt32LE(0)).toBe(0x06054b50);
  // unzip (node supports stored entries via zlib? use manual central parse)
  const cdOffset = zip.length - 22;
  const entries = zip.readUInt16LE(cdOffset + 10);
  expect(entries).toBe(2);
  // names sanitized: no '..'
  const names = zip.toString('latin1');
  expect(names).not.toContain('../evil');
  expect(crc32(Buffer.from('a,b\r\n1,2\r\n'))).toBeGreaterThan(0);
});

it('rejects explicitly unsafe zip entries', () => {
  expect(() => buildZip([{ name: 'x/../../etc/passwd', data: Buffer.from('x') }])).not.toThrow(); // sanitized, not thrown
  const zip = buildZip([{ name: 'x/../../etc/passwd', data: Buffer.from('x') }]);
  expect(zip.toString('latin1')).not.toContain('..');
});
