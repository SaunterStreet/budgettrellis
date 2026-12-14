/** Bounded acquisition of real public explanatory documents. No AI, DB,
 * snippets or synthetic facts. Evidence sealing and sufficiency are owned by
 * the content package after ledger review, not by keyword matching here. */
import { createHash, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { isIP } from 'node:net';
import { mkdir, open, writeFile, rename, unlink } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';

export interface AcquiredEvidenceSource {
  url: string;
  title: string;
  authority: 'GOVERNMENT';
  authorityIdentity: string;
  freshness: 'EVERGREEN' | 'TIME_SENSITIVE';
  retrievedAt: string;
  expiresAt: string;
  bodySha256: string;
  textSha256: string;
  text: string;
  scopeTags: string[];
  excerpts: { text: string; sourceStart: number; sourceEnd: number; sha256: string }[];
}
export interface ResearchInput {
  title: string;
  primaryKeyword?: string;
  searchIntent?: string;
  notes?: string;
  readerPromise?: string;
  explanatoryGaps?: string[];
  timeSensitive?: boolean;
}
export interface ResearchAttempt {
  url: string;
  outcome: 'FETCHED' | 'CACHE_HIT' | 'HTTP_ERROR' | 'REJECTED' | 'RETRIEVAL_ERROR';
  statusCode?: number;
  latencyMs: number;
  bytes?: number;
  retry: number;
  errorCode?: string;
}
export interface ResearchAcquisition {
  status: 'FETCHED' | 'PARTIAL' | 'UNAVAILABLE' | 'NOT_NEEDED';
  sources: AcquiredEvidenceSource[];
  attempts: ResearchAttempt[];
  missingReasons: string[];
  metrics: {
    calls: number;
    cacheHits: number;
    retries: number;
    errors: number;
    latencyMs: number;
    totalChars: number;
  };
}
interface SourceResource {
  url: string;
  identity: string;
  tags: string[];
  terms: string[];
}
/** General explanatory resources, selected by concepts, never article titles. */
export const RESEARCH_RESOURCES: readonly SourceResource[] = [
  {
    url: 'https://consumer.gov/your-money/making-budget',
    identity: 'Federal Trade Commission — Consumer.gov',
    tags: ['US', 'budget', 'income', 'planned-versus-spent', 'spending', 'records'],
    terms: [
      'budget',
      'spending',
      'expense',
      'income',
      'cost',
      'money',
      'ledger',
      'household',
      'bill',
      'track',
      'plan',
    ],
  },
  {
    url: 'https://www.consumerfinance.gov/an-essential-guide-to-building-an-emergency-fund/',
    identity: 'Consumer Financial Protection Bureau',
    tags: ['US', 'savings', 'emergency', 'cash-flow', 'goals', 'transfers'],
    terms: [
      'saving',
      'savings',
      'fund',
      'emergency',
      'buffer',
      'goal',
      'contribution',
      'irregular',
      'reserve',
    ],
  },
  {
    url: 'https://www.mymoney.gov/spend',
    identity: 'Financial Literacy and Education Commission — MyMoney.gov',
    tags: ['US', 'spending', 'comparison', 'needs-wants', 'purchase'],
    terms: [
      'purchase',
      'buy',
      'borrow',
      'repair',
      'replace',
      'need',
      'want',
      'compare',
      'comparison',
      'price',
      'shopping',
      'cost',
      'equipment',
    ],
  },
  {
    url: 'https://consumer.ftc.gov/articles/online-shopping',
    identity: 'Federal Trade Commission — Consumer Advice',
    tags: ['US', 'online-purchase-context', 'comparison', 'purchase-records', 'total-cost'],
    terms: [
      'purchase',
      'shopping',
      'buy',
      'product',
      'price',
      'comparison',
      'compare',
      'receipt',
      'record',
      'cost',
      'seller',
    ],
  },
  {
    url: 'https://www.consumerfinance.gov/owning-a-home/prepare/assess-your-spending/',
    identity: 'Consumer Financial Protection Bureau',
    tags: ['US', 'spending', 'records', 'home-purchase-context', 'irregular-expenses'],
    terms: [
      'record',
      'receipt',
      'statement',
      'expense',
      'monthly',
      'irregular',
      'spending',
      'home',
      'cost',
    ],
  },
  {
    url: 'https://www.consumerfinance.gov/archive/blog/get-money-smart-25-tips-improve-your-financial-well-being/',
    identity: 'Consumer Financial Protection Bureau',
    tags: ['US', 'cash-flow', 'income-timing', 'bills', 'spending', 'goals'],
    terms: [
      'paycheck',
      'payday',
      'biweekly',
      'bill',
      'due',
      'timing',
      'cash',
      'flow',
      'weekly',
      'calendar',
      'income',
      'reset',
    ],
  },
  {
    url: 'https://www.consumerfinance.gov/consumer-tools/educator-tools/youth-financial-education/teach/activities/reflecting-needs-versus-wants/',
    identity: 'Consumer Financial Protection Bureau',
    tags: ['US', 'youth-education', 'needs-wants', 'classification'],
    terms: ['needs', 'wants', 'need', 'want', 'classify', 'classification', 'filter'],
  },
  {
    url: 'https://www.consumerfinance.gov/ask-cfpb/what-is-the-difference-between-credit-counseling-and-debt-settlement-debt-consolidation-or-credit-repair-en-1449/',
    identity: 'Consumer Financial Protection Bureau',
    tags: ['US', 'debt', 'credit-counseling', 'repayment', 'conditional-options'],
    terms: [
      'debt',
      'credit',
      'loan',
      'repayment',
      'repay',
      'interest',
      'consolidation',
      'counseling',
    ],
  },
  {
    url: 'https://www.consumerfinance.gov/archive/blog/behind-bills-three-steps-help-you-make-tough-choices-tight-moments/',
    identity: 'Consumer Financial Protection Bureau',
    tags: ['US', 'cash-flow-emergency', 'bills', 'debt', 'conditional-options'],
    terms: [
      'bill',
      'bills',
      'overdue',
      'debt',
      'creditor',
      'minimum',
      'priority',
      'payment',
      'cash',
      'shortfall',
    ],
  },
];
const AUTHORITIES: Record<string, string> = {
  'consumer.ftc.gov': 'Federal Trade Commission — Consumer Advice',
  'www.consumer.ftc.gov': 'Federal Trade Commission — Consumer Advice',
  'consumer.gov': 'Federal Trade Commission — Consumer.gov',
  'www.consumer.gov': 'Federal Trade Commission — Consumer.gov',
  'www.consumerfinance.gov': 'Consumer Financial Protection Bureau',
  'consumerfinance.gov': 'Consumer Financial Protection Bureau',
  'www.mymoney.gov': 'Financial Literacy and Education Commission — MyMoney.gov',
  'mymoney.gov': 'Financial Literacy and Education Commission — MyMoney.gov',
};
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const DAY = 86_400_000;
const PARSER = 'research-html@2';
interface CachedDocument {
  version: typeof PARSER;
  source: Omit<AcquiredEvidenceSource, 'excerpts'>;
}
export interface ResearchCache {
  get(url: string): Promise<unknown>;
  put(url: string, document: CachedDocument): Promise<void>;
}
export class MemoryResearchCache implements ResearchCache {
  private entries = new Map<string, CachedDocument>();
  async get(url: string) {
    const entry = this.entries.get(url);
    return entry ? structuredClone(entry) : null;
  }
  async put(url: string, document: CachedDocument) {
    this.entries.delete(url);
    this.entries.set(url, structuredClone(document));
    if (this.entries.size > 64) this.entries.delete(this.entries.keys().next().value!);
  }
}
/** Shared evergreen document cache. Only public retrieved text is persisted. */
export class FileResearchCache implements ResearchCache {
  constructor(private directory: string) {}
  private path(url: string) {
    return join(this.directory, `${sha(PARSER + '\n' + url)}.json`);
  }
  async get(url: string) {
    let handle: Awaited<ReturnType<typeof open>> | undefined;
    try {
      handle = await open(this.path(url), constants.O_RDONLY | constants.O_NOFOLLOW);
      if ((await handle.stat()).size > 150_000) return null;
      const buffer = Buffer.alloc(150_001);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      return bytesRead <= 150_000
        ? JSON.parse(buffer.subarray(0, bytesRead).toString('utf8'))
        : null;
    } catch {
      return null;
    } finally {
      await handle?.close();
    }
  }
  async put(url: string, document: CachedDocument) {
    await mkdir(this.directory, { recursive: true });
    const path = this.path(url),
      temporary = `${path}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(document), { flag: 'wx' });
      await rename(temporary, path);
    } finally {
      await unlink(temporary).catch(() => {});
    }
  }
}
const sharedCache = new MemoryResearchCache();

export function validateResearchUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw Error('UNSAFE_URL');
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    (url.port && url.port !== '443') ||
    !Object.hasOwn(AUTHORITIES, url.hostname) ||
    url.search ||
    url.pathname === '/' ||
    /(?:^|\/)(?:redirect|proxy|oauth|login|search)(?:\/|$)/i.test(url.pathname)
  )
    throw Error('UNSAFE_URL');
  url.hash = '';
  return url;
}
/** Reject IP literals, private/reserved addresses and IPv4-mapped IPv6. The
 * actual HTTPS connection uses this already-validated address (no DNS rebind). */
export function isPublicResearchAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    const [a = 0, b = 0, c = 0] = address.split('.').map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  if (family !== 6) return false;
  const [first = '', second = ''] = address.split(':');
  const a = parseInt(first, 16),
    b = parseInt(second || '0', 16);
  return (
    a >= 0x2000 &&
    a <= 0x3fff &&
    a !== 0x2002 &&
    !(a === 0x2001 && (b === 0 || b === 2 || b === 0xdb8 || (b >= 0x10 && b <= 0x2f)))
  );
}

export interface ResearchResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: Uint8Array;
}
export type ResearchTransport = (
  url: URL,
  options: { timeoutMs: number; maxBytes: number; address: { address: string; family: number } },
) => Promise<ResearchResponse>;
export const pinnedResearchTransport: ResearchTransport = (url, options) =>
  new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: 'GET',
        agent: false,
        headers: {
          Accept: 'text/html,text/plain;q=0.8',
          'Accept-Encoding': 'identity',
          'User-Agent': 'BudgetTrellis research/1 (+https://budgettrellis.com)',
        },
        lookup: (_host, settings, callback) =>
          callback(
            null,
            settings.all ? [options.address] : options.address.address,
            options.address.family,
          ),
        servername: url.hostname,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let bytes = 0;
        response.on('data', (chunk: Buffer) => {
          bytes += chunk.byteLength;
          if (bytes > options.maxBytes) {
            response.destroy(Error('BODY_LIMIT'));
            req.destroy(Error('BODY_LIMIT'));
          } else chunks.push(chunk);
        });
        response.on('error', reject);
        response.on('end', () => {
          const headers: Record<string, string> = {};
          for (const [name, value] of Object.entries(response.headers))
            if (typeof value === 'string') headers[name.toLowerCase()] = value;
          resolve({ statusCode: response.statusCode ?? 0, headers, body: Buffer.concat(chunks) });
        });
      },
    );
    const timer = setTimeout(() => req.destroy(Error('TIMEOUT')), options.timeoutMs);
    req.on('error', reject);
    req.on('close', () => clearTimeout(timer));
    req.end();
  });

function decodeEntities(text: string): string {
  const named: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    ndash: '–',
    mdash: '—',
    rsquo: '’',
    lsquo: '‘',
    rdquo: '”',
    ldquo: '“',
    hellip: '…',
  };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, key: string) => {
    if (!key.startsWith('#')) return named[key.toLowerCase()] ?? whole;
    const number =
      key[1]?.toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return Number.isInteger(number) && number > 0 && number <= 0x10ffff
      ? String.fromCodePoint(number)
      : whole;
  });
}
/** Retain actual article/main content, preserving paragraphs and qualifiers.
 * Site chrome, scripts, CSS, forms and embeds are not explanatory evidence. */
export function researchDocumentText(
  body: Uint8Array,
  contentType: string,
): { title: string; text: string } {
  if (
    !/^(?:text\/html|text\/plain)(?:;|$)/i.test(contentType) ||
    /charset=(?!["']?(?:utf-?8|us-ascii)\b)/i.test(contentType)
  )
    throw Error('CONTENT_TYPE');
  const html = new TextDecoder('utf-8', { fatal: true }).decode(body);
  if (/^text\/plain/i.test(contentType))
    return { title: 'Retrieved explanatory document', text: html.trim() };
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
  const articles = [...html.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)].map(
    (match) => match[1]!,
  );
  const headed = articles.filter((article) => /<h1\b/i.test(article));
  // The first article may be a navigation/news teaser before the document's
  // actual main element. Prefer main ownership; without main, require one
  // unambiguous article instead of attributing a teaser to the page title.
  const article = headed.length === 1 ? headed[0] : articles.length === 1 ? articles[0] : undefined;
  if (!main && !article)
    throw Error(articles.length ? 'AMBIGUOUS_ARTICLE_CONTENT' : 'NO_ARTICLE_CONTENT');
  const content = main ?? article!;
  const titleHtml =
    content.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ??
    html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ??
    '';
  const clean = (value: string) =>
    decodeEntities(
      value
        .replace(
          /<(script|style|noscript|nav|header|footer|form|aside|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi,
          '',
        )
        .replace(/<\/(?:p|li|h[1-6]|div|section|tr|dt|dd)>/gi, '\n\n')
        .replace(/<br\b[^>]*>/gi, '\n')
        .replace(/<[^>]*>/g, ' '),
    )
      .replace(/[\t\r ]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  const text = clean(content),
    title = clean(titleHtml).replace(/\s+/g, ' ').slice(0, 240);
  if (
    text.length < 180 ||
    /access denied|verify you are human|checking your browser|captcha/i.test(text)
  )
    throw Error('NO_EXPLANATORY_CONTENT');
  return { title: title || 'Retrieved explanatory document', text };
}

const tokens = (text: string) => {
  const words = text.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  // Match the same broad concept in singular/plural wording without guessing
  // topic importance or expanding an authority's substantive claim scope.
  return new Set(
    words.flatMap((word) => [
      word,
      ...(word.length > 4 && word.endsWith('s') && !word.endsWith('ss') ? [word.slice(0, -1)] : []),
    ]),
  );
};
function excerptRanges(text: string, input: ResearchInput) {
  const query = tokens(
    [
      input.title,
      input.primaryKeyword,
      input.readerPromise,
      input.searchIntent,
      input.notes,
      ...(input.explanatoryGaps ?? []),
    ]
      .filter(Boolean)
      .join(' '),
  );
  const paragraphs = [...text.matchAll(/[^\n]+(?:\n(?!\n)[^\n]+)*/g)].map((part) => ({
    text: part[0],
    start: part.index!,
    score: [...tokens(part[0])].filter((t) => query.has(t)).length,
  }));
  let excerptChars = 0;
  return paragraphs
    .filter((p) => p.text.length >= 60 && p.text.length <= 4000)
    .sort((a, b) => b.score - a.score || a.start - b.start)
    .filter((p) => {
      if (excerptChars + p.text.length > 4000) return false;
      excerptChars += p.text.length;
      return true;
    })
    .slice(0, 4)
    .sort((a, b) => a.start - b.start)
    .map((p) => ({
      text: p.text,
      sourceStart: p.start,
      sourceEnd: p.start + p.text.length,
      sha256: sha(p.text),
    }));
}
export function researchSourceUrls(input: ResearchInput): string[] {
  const query = tokens(
    [
      input.title,
      input.primaryKeyword,
      input.readerPromise,
      input.searchIntent,
      input.notes,
      ...(input.explanatoryGaps ?? []),
    ]
      .filter(Boolean)
      .join(' '),
  );
  const score = (source: SourceResource) =>
    source.terms.reduce((n, term) => n + (query.has(term) ? 1 : 0), 0);
  const financialTerms = new Set([
    'budget',
    'spending',
    'money',
    'expense',
    'cost',
    'income',
    'saving',
    'savings',
    'bill',
    'paycheck',
    'payday',
    'purchase',
    'price',
    'borrow',
    'debt',
    'bank',
    'contribution',
    'emergency',
    'fund',
    'financial',
    'credit',
    'repair',
  ]);
  if (
    ![...query].some(
      (term) => financialTerms.has(term) || financialTerms.has(term.replace(/s$/, '')),
    )
  )
    return [];
  return RESEARCH_RESOURCES.map((source, index) => ({ source, index, score: score(source) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((s) => s.source.url)
    .slice(0, 6);
}
function cacheSource(
  value: unknown,
  url: string,
  now: number,
  maxChars: number,
): CachedDocument | null {
  const document = value as CachedDocument | null;
  try {
    const source = document?.source;
    if (
      document?.version !== PARSER ||
      !source ||
      validateResearchUrl(source.url).href !== url ||
      source.text.length > maxChars ||
      source.text.length < 180 ||
      sha(source.text) !== source.textSha256 ||
      !/^[a-f0-9]{64}$/.test(source.bodySha256) ||
      source.authority !== 'GOVERNMENT' ||
      source.authorityIdentity !== AUTHORITIES[new URL(url).hostname] ||
      !Array.isArray(source.scopeTags) ||
      !source.scopeTags.every((s) => typeof s === 'string') ||
      Date.parse(source.retrievedAt) > now ||
      !Number.isFinite(Date.parse(source.retrievedAt)) ||
      !Number.isFinite(Date.parse(source.expiresAt)) ||
      !['EVERGREEN', 'TIME_SENSITIVE'].includes(source.freshness) ||
      Date.parse(source.expiresAt) <= now ||
      Date.parse(source.expiresAt) >
        Date.parse(source.retrievedAt) + (source.freshness === 'TIME_SENSITIVE' ? DAY : 30 * DAY)
    )
      return null;
    return document;
  } catch {
    return null;
  }
}
function code(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  return /^[A-Z_]+$/.test(message) ? message : 'NETWORK_ERROR';
}
async function bounded<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    promise,
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(Error('TIMEOUT')), timeoutMs);
    }),
  ]).finally(() => clearTimeout(timer!));
}

export async function researchTopicEvidence(
  input: ResearchInput,
  options: {
    cache?: ResearchCache;
    prior?: ResearchAcquisition;
    proposedUrls?: string[];
    now?: () => number;
    transport?: ResearchTransport;
    resolve?: (hostname: string) => Promise<{ address: string; family: number }[]>;
    policy?: {
      maxUrls?: number;
      maxSources?: number;
      maxCalls?: number;
      maxBodyBytes?: number;
      maxSourceChars?: number;
      maxTotalChars?: number;
      timeoutMs?: number;
      totalMs?: number;
      retries?: number;
    };
  } = {},
): Promise<ResearchAcquisition> {
  const now = options.now ?? Date.now,
    started = Date.now(),
    cache = options.cache ?? sharedCache;
  const limit = options.policy ?? {},
    clamp = (value: number | undefined, fallback: number, maximum: number) =>
      Math.max(1, Math.min(maximum, Math.trunc(value ?? fallback)));
  const maxUrls = clamp(limit.maxUrls, 6, 6),
    maxSources = clamp(limit.maxSources, 4, 4),
    maxCalls = clamp(limit.maxCalls, 8, 8);
  const maxBodyBytes = clamp(limit.maxBodyBytes, 600_000, 1_000_000),
    maxChars = clamp(limit.maxSourceChars, 24_000, 30_000),
    maxTotal = clamp(limit.maxTotalChars, 48_000, 80_000);
  const totalMs = clamp(limit.totalMs, 30_000, 60_000),
    timeoutMs = clamp(limit.timeoutMs, 7000, 15_000),
    maxRetries = Math.max(0, Math.min(1, limit.retries ?? 1));
  const result: ResearchAcquisition = {
    status: 'UNAVAILABLE',
    sources: [],
    attempts: [],
    missingReasons: [],
    metrics: { calls: 0, cacheHits: 0, retries: 0, errors: 0, latencyMs: 0, totalChars: 0 },
  };
  if (input.explanatoryGaps?.length === 0) {
    result.status = 'NOT_NEEDED';
    return result;
  }
  const urls = [...new Set([...(options.proposedUrls ?? []), ...researchSourceUrls(input)])].slice(
    0,
    maxUrls,
  );
  if (!urls.length) {
    result.missingReasons.push('No relevant authoritative explanatory resource was identified.');
    return result;
  }
  const previous = new Map(
    (options.prior?.sources ?? []).map((source) => [source.url, { version: PARSER, source }]),
  );
  for (const proposed of urls) {
    if (result.sources.length >= maxSources || Date.now() - started >= totalMs) break;
    let url: URL;
    try {
      url = validateResearchUrl(proposed);
    } catch {
      result.attempts.push({
        url: '[rejected source URL]',
        outcome: 'REJECTED',
        latencyMs: 0,
        retry: 0,
        errorCode: 'UNSAFE_URL',
      });
      result.metrics.errors++;
      continue;
    }
    const previousSource = cacheSource(previous.get(url.href), url.href, now(), maxChars);
    const cached =
      previousSource ??
      cacheSource(
        await bounded(
          cache.get(url.href),
          Math.max(1, Math.min(1000, totalMs - (Date.now() - started))),
        ).catch(() => null),
        url.href,
        now(),
        maxChars,
      );
    if (cached && (!input.timeSensitive || Date.parse(cached.source.retrievedAt) + DAY > now())) {
      const source = { ...cached.source, excerpts: excerptRanges(cached.source.text, input) };
      if (input.timeSensitive) {
        source.freshness = 'TIME_SENSITIVE';
        source.expiresAt = new Date(Date.parse(source.retrievedAt) + DAY).toISOString();
      }
      if (source.excerpts.length && result.metrics.totalChars + source.text.length <= maxTotal) {
        result.sources.push(source);
        result.metrics.totalChars += source.text.length;
        result.metrics.cacheHits++;
        result.attempts.push({ url: url.href, outcome: 'CACHE_HIT', latencyMs: 0, retry: 0 });
        continue;
      }
    }
    let redirects = 0,
      retries = 0;
    while (result.metrics.calls < maxCalls && Date.now() - started < totalMs) {
      const step = Date.now(),
        remaining = Math.max(1, Math.min(timeoutMs, totalMs - (step - started)));
      let response: ResearchResponse;
      try {
        const addresses = await bounded(
          (options.resolve ?? ((host) => lookup(host, { all: true })))(url.hostname),
          remaining,
        );
        if (
          !addresses.length ||
          addresses.some((a) => !isPublicResearchAddress(a.address) || isIP(a.address) !== a.family)
        )
          throw Error('UNSAFE_ADDRESS');
        result.metrics.calls++;
        response = await bounded(
          (options.transport ?? pinnedResearchTransport)(url, {
            timeoutMs: remaining,
            maxBytes: maxBodyBytes,
            address: addresses.find((address) => address.family === 4) ?? addresses[0]!,
          }),
          remaining,
        );
        if (response.body.byteLength > maxBodyBytes) throw Error('BODY_LIMIT');
      } catch (error) {
        result.attempts.push({
          url: url.href,
          outcome: 'RETRIEVAL_ERROR',
          latencyMs: Date.now() - step,
          retry: retries,
          errorCode: code(error),
        });
        result.metrics.errors++;
        break;
      }
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        result.attempts.push({
          url: url.href,
          outcome: 'HTTP_ERROR',
          statusCode: response.statusCode,
          latencyMs: Date.now() - step,
          bytes: response.body.byteLength,
          retry: retries,
          errorCode: 'REDIRECT',
        });
        try {
          if (++redirects > 2 || !response.headers.location) throw Error('REDIRECT_LIMIT');
          url = validateResearchUrl(new URL(response.headers.location, url).href);
        } catch (error) {
          result.metrics.errors++;
          result.missingReasons.push(code(error));
          break;
        }
        continue;
      }
      if (response.statusCode === 429 && retries < maxRetries && result.metrics.calls < maxCalls) {
        result.attempts.push({
          url: url.href,
          outcome: 'HTTP_ERROR',
          statusCode: 429,
          latencyMs: Date.now() - step,
          retry: retries,
          errorCode: 'RATE_LIMIT',
        });
        retries++;
        result.metrics.retries++;
        const pause = Math.min(1000, Math.max(0, totalMs - (Date.now() - started)));
        if (pause) await new Promise((resolve) => setTimeout(resolve, pause));
        continue;
      }
      if (response.statusCode !== 200) {
        result.attempts.push({
          url: url.href,
          outcome: 'HTTP_ERROR',
          statusCode: response.statusCode,
          latencyMs: Date.now() - step,
          retry: retries,
          errorCode: response.statusCode === 429 ? 'RATE_LIMIT' : 'HTTP_STATUS',
        });
        result.metrics.errors++;
        break;
      }
      try {
        if (
          response.headers['content-encoding'] &&
          response.headers['content-encoding'] !== 'identity'
        )
          throw Error('CONTENT_ENCODING');
        const parsed = researchDocumentText(response.body, response.headers['content-type'] ?? '');
        // Never cut a condition, sentence or paragraph merely to fit a budget.
        if (
          parsed.text.length > maxChars ||
          result.metrics.totalChars + parsed.text.length > maxTotal
        )
          throw Error('TEXT_LIMIT');
        const excerpts = excerptRanges(parsed.text, input);
        if (!excerpts.length) throw Error('NO_EXPLANATORY_CONTENT');
        const retrieved = now(),
          source: AcquiredEvidenceSource = {
            url: url.href,
            title: parsed.title,
            authority: 'GOVERNMENT',
            authorityIdentity: AUTHORITIES[url.hostname]!,
            freshness: input.timeSensitive ? 'TIME_SENSITIVE' : 'EVERGREEN',
            retrievedAt: new Date(retrieved).toISOString(),
            expiresAt: new Date(retrieved + (input.timeSensitive ? DAY : 30 * DAY)).toISOString(),
            bodySha256: sha(response.body),
            textSha256: sha(parsed.text),
            text: parsed.text,
            scopeTags: RESEARCH_RESOURCES.find((s) => s.url === url.href)?.tags ?? [
              'US',
              'proposed-official-source',
            ],
            excerpts,
          };
        result.sources.push(source);
        result.metrics.totalChars += source.text.length;
        result.attempts.push({
          url: url.href,
          outcome: 'FETCHED',
          statusCode: 200,
          latencyMs: Date.now() - step,
          bytes: response.body.byteLength,
          retry: retries,
        });
        await cache.put(source.url, { version: PARSER, source }).catch(() => {});
        break;
      } catch (error) {
        result.attempts.push({
          url: url.href,
          outcome: 'REJECTED',
          statusCode: 200,
          latencyMs: Date.now() - step,
          bytes: response.body.byteLength,
          retry: retries,
          errorCode: code(error),
        });
        result.metrics.errors++;
        break;
      }
    }
  }
  result.metrics.latencyMs = Date.now() - started;
  result.status = result.sources.length
    ? result.metrics.errors
      ? 'PARTIAL'
      : 'FETCHED'
    : 'UNAVAILABLE';
  if (!result.sources.length)
    result.missingReasons.push(
      'No authoritative full document could be retained within research limits.',
    );
  if (result.metrics.calls >= maxCalls)
    result.missingReasons.push('Research HTTP call budget exhausted.');
  if (Date.now() - started >= totalMs)
    result.missingReasons.push('Research elapsed-time budget exhausted.');
  return result;
}
