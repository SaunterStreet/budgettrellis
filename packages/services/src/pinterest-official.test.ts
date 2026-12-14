import { describe, expect, it } from 'vitest';
import { zonedTimeToUtc, zonedWeekday } from '@budgettrellis/shared';
import { buildSchedule, DEFAULT_SLOT_CONFIG } from './publishing';
import {
  buildAdsCsp,
  DEFAULT_ADS_CONFIG,
  normalizeAdsConfig,
  MONETAG_ZONE_RE,
  MONETAG_TAG_URL_RE,
  monetagVerificationToken,
  monetagTagUrl,
  type AdsConfig,
} from './monetization';
import { PINTEREST_SCOPES, signOAuthState, verifyOAuthState } from './pinterest-client';
import { pinDestinationUrl, parseAttribution, newCreativePublicId } from './attribution';

const ET = 'America/New_York';

describe('scheduler timezone/DST (Section 19)', () => {
  it('maps wall-clock hours through the zone (EDT vs EST), not a fixed offset', () => {
    expect(zonedTimeToUtc('2026-07-15', 12, 0, ET).toISOString()).toBe('2026-07-15T16:00:00.000Z'); // EDT = UTC-4
    expect(zonedTimeToUtc('2026-01-15', 12, 0, ET).toISOString()).toBe('2026-01-15T17:00:00.000Z'); // EST = UTC-5
  });

  it('weekday is evaluated in the zone, not UTC', () => {
    // 2026-07-15 00:30 ET is 2026-07-15 in ET but 07-15 in UTC too; use an hour where dates split.
    expect(zonedWeekday('2026-09-21', 12, ET)).toBe(1); // Monday
    expect(zonedWeekday('2026-09-20', 12, ET)).toBe(0); // Sunday
  });

  it('buildSchedule produces zone-correct slots across the DST boundary', () => {
    const meta = new Map([
      ['p1', { articleId: 'a1', boardSlug: null, family: 'INFOGRAPHIC' }],
      ['p2', { articleId: 'a2', boardSlug: null, family: 'INFOGRAPHIC' }],
    ]);
    // Start just before US fall-back (2026-11-01).
    const start = new Date('2026-10-30T20:00:00Z');
    const slots = buildSchedule(['p1', 'p2'], meta, start, DEFAULT_SLOT_CONFIG);
    expect(slots).toHaveLength(2);
    const ordered = [...slots].sort(
      (a: { scheduledFor: Date }, b: { scheduledFor: Date }) => +a.scheduledFor - +b.scheduledFor,
    );
    for (const s of ordered) {
      const hourEt = Number(
        new Intl.DateTimeFormat('en-US', { timeZone: ET, hour: 'numeric', hour12: false }).format(
          s.scheduledFor,
        ),
      );
      expect(DEFAULT_SLOT_CONFIG.hours).toContain(
        hourEt % 24 === 0 ? 0 : hourEt === 24 ? 0 : hourEt,
      );
    }
    // After fall-back (2026-11-01 02:00 ET), the first eligible slot is
    // Sunday 20:00 ET = 2026-11-02T01:00Z (EST, UTC-5). Under the old fixed
    // UTC+4 bug this would have drifted an hour (and two in winter).
    const afterDst = buildSchedule(
      ['p1'],
      meta,
      new Date('2026-11-02T00:00:00Z'),
      DEFAULT_SLOT_CONFIG,
    );
    expect(afterDst[0]!.scheduledFor.toISOString()).toBe('2026-11-02T01:00:00.000Z');
    const etHour = Number(
      new Intl.DateTimeFormat('en-US', { timeZone: ET, hour: 'numeric', hour12: false }).format(
        afterDst[0]!.scheduledFor,
      ),
    );
    expect(etHour).toBe(20);
  });
});

describe('OAuth state verification (Section 2)', () => {
  it('minimum scopes only', () => {
    expect([...PINTEREST_SCOPES]).toEqual([
      'pins:read',
      'pins:write',
      'boards:read',
      'user_accounts:read',
    ]);
  });
  it('accepts the exact signed state and rejects tampering/mismatch/absence', () => {
    process.env['PINTEREST_APP_SECRET'] = 'test-secret';
    const state = 'abc123';
    const signed = signOAuthState(state);
    expect(verifyOAuthState(signed, state)).toBe(true);
    expect(verifyOAuthState(signed, 'other')).toBe(false);
    expect(verifyOAuthState(signOAuthState('other'), state)).toBe(false);
    expect(verifyOAuthState(undefined, state)).toBe(false);
    expect(verifyOAuthState(signed, undefined)).toBe(false);
    // Wrong secret invalidates old signatures.
    process.env['PINTEREST_APP_SECRET'] = 'changed';
    expect(verifyOAuthState(signed, state)).toBe(false);
    delete process.env['PINTEREST_APP_SECRET'];
  });
});

describe('Monetag typed provider + CSP (Sections 10-12)', () => {
  const monetagActive = (over: Partial<AdsConfig['providers']['monetag']> = {}): AdsConfig => ({
    enabled: true,
    provider: 'monetag',
    providers: {
      monetag: { status: 'ACTIVE', zoneId: '123456', formats: { inPagePush: true }, ...over },
    },
  });

  it('zone ids are numeric; activation requires a zone AND an enabled format', () => {
    expect(MONETAG_ZONE_RE.test('123456')).toBe(true);
    expect(MONETAG_ZONE_RE.test('abc')).toBe(false);
    expect(normalizeAdsConfig(monetagActive()).provider).toBe('monetag');
    expect(normalizeAdsConfig(monetagActive({ zoneId: 'nope' })).provider).toBe('none');
    expect(normalizeAdsConfig(monetagActive({ formats: {} })).provider).toBe('none');
    expect(normalizeAdsConfig(monetagActive({ status: 'PAUSED' })).provider).toBe('none');
  });

  it('CSP: disabled config stays strict first-party; no ad origins leak (CDN beacon only)', () => {
    const csp = buildAdsCsp(DEFAULT_ADS_CONFIG);
    expect(csp).toContain("default-src 'self'");
    expect(csp).not.toContain('fpyf8');
    expect(csp).not.toContain('nap5k');
    expect(csp).not.toContain('coinzilla');
    expect(csp).not.toContain('googlesyndication');
    // Cloudflare injects its insights beacon at the CDN; pinned exactly.
    expect(csp).toContain('https://static.cloudflareinsights.com');
    expect(csp).toContain("frame-src 'none'");
  });

  it('CSP: active monetag adds exactly the tag origin; other providers stay out', () => {
    const csp = buildAdsCsp(normalizeAdsConfig(monetagActive()));
    expect(csp).toContain('https://fpyf8.com');
    expect(csp).not.toContain('coinzilla');
    expect(csp).not.toContain('highperformanceformat');
    expect(csp).not.toContain('googlesyndication');
    // No wildcards.
    expect(csp).not.toContain('*');
  });

  it('CSP: each provider contributes only its own origins', () => {
    const adsense = buildAdsCsp(
      normalizeAdsConfig({
        enabled: true,
        provider: 'adsense',
        providers: {
          adsense: {
            status: 'ACTIVE',
            clientId: 'ca-pub-1234567890',
            slots: { ARTICLE_AFTER_INTRO: '12345678' },
          },
        },
      }),
    );
    expect(adsense).toContain('pagead2.googlesyndication.com');
    expect(adsense).not.toContain('fpyf8.com');
    const withGa = buildAdsCsp(DEFAULT_ADS_CONFIG, { ga4Enabled: true });
    expect(withGa).toContain('googletagmanager.com');
    expect(withGa).not.toContain('fpyf8.com');
  });

  it('IPP-only activation: inPagePush renders, vignette-only or no formats do not activate', () => {
    const ipp = (formats: Partial<Record<'vignette' | 'inPagePush', boolean>>): AdsConfig => ({
      enabled: true,
      provider: 'monetag',
      providers: { monetag: { status: 'ACTIVE', zoneId: '11854948', formats } },
    });
    expect(normalizeAdsConfig(ipp({ inPagePush: true })).provider).toBe('monetag');
    expect(normalizeAdsConfig(ipp({ vignette: true })).provider).toBe('none');
    expect(normalizeAdsConfig(ipp({})).provider).toBe('none');
    expect(normalizeAdsConfig(ipp({ vignette: true, inPagePush: true })).enabled).toBe(true); // config may hold both; rendering gates on IPP
  });

  it('tag URL: operator zone host (nap5k.com) is used as-is; garbage falls back or drops', () => {
    expect(MONETAG_TAG_URL_RE.test('https://nap5k.com/tag.min.js')).toBe(true);
    expect(MONETAG_TAG_URL_RE.test('https://fpyf8.com/88/tag.min.js')).toBe(false); // pinned shape: zone-specific tag hosts only
    expect(MONETAG_TAG_URL_RE.test('https://evil.example/path.js')).toBe(false);
    const withTag = (tagUrl?: string): AdsConfig => ({
      enabled: true,
      provider: 'monetag',
      providers: {
        monetag: { status: 'ACTIVE', zoneId: '11854948', formats: { inPagePush: true }, tagUrl },
      },
    });
    expect(monetagTagUrl(withTag('https://nap5k.com/tag.min.js'))).toBe(
      'https://nap5k.com/tag.min.js',
    );
    expect(monetagTagUrl(withTag(undefined))).toBe('https://fpyf8.com/88/tag.min.js'); // default host when only a zone is set
    expect(monetagTagUrl(withTag('javascript:alert(1)'))).toBe('https://fpyf8.com/88/tag.min.js');
  });

  it('CSP: Monetag origins = tag host (script) + evidence-based family (connect/img/frame)', () => {
    const cfg = normalizeAdsConfig({
      enabled: true,
      provider: 'monetag',
      providers: {
        monetag: {
          status: 'ACTIVE',
          zoneId: '11854948',
          formats: { inPagePush: true },
          tagUrl: 'https://nap5k.com/tag.min.js',
          cspOrigins: ['https://my.rtmark.net', 'https://jhnwr.com'],
        },
      },
    });
    const csp = buildAdsCsp(cfg);
    expect(csp).toMatch(/script-src [^;]*https:\/\/nap5k\.com/);
    expect(csp).not.toMatch(/script-src [^;]*rtmark/); // script loading stays pinned to the tag host
    expect(csp).toContain('https://my.rtmark.net');
    expect(csp).toContain('https://jhnwr.com');
    expect(csp).not.toContain('*');
    // Without evidence origins: only the tag host appears.
    const lean = buildAdsCsp(
      normalizeAdsConfig({
        enabled: true,
        provider: 'monetag',
        providers: {
          monetag: {
            status: 'ACTIVE',
            zoneId: '11854948',
            formats: { inPagePush: true },
            tagUrl: 'https://nap5k.com/tag.min.js',
          },
        },
      }),
    );
    expect(lean).toContain('nap5k.com');
    expect(lean).not.toContain('rtmark');
  });

  it('rotating creative policy: monetag widens img/connect to https: scheme, script-src stays pinned', () => {
    const cfg = normalizeAdsConfig({
      enabled: true,
      provider: 'monetag',
      providers: {
        monetag: {
          status: 'ACTIVE',
          zoneId: '11854948',
          formats: { inPagePush: true },
          tagUrl: 'https://nap5k.com/tag.min.js',
          cspOrigins: ['https://my.rtmark.net', 'https://jhnwr.com'],
        },
      },
    });
    const csp = buildAdsCsp(cfg);
    const directives = Object.fromEntries(csp.split('; ').map((d) => [d.split(' ')[0], d]));
    // Rotating ad images: any SECURE image host is allowed; insecure is not.
    expect(directives['img-src']).toContain('https:');
    expect(directives['img-src']).not.toContain('*');
    // The tag preloads creatives via fetch (production console evidence).
    expect(directives['connect-src']).toContain('https:');
    expect(directives['connect-src']).not.toContain('*');
    // Script execution stays exactly pinned — Monetag cannot run arbitrary
    // third-party scripts because its images rotate.
    expect(directives['script-src']).toBe(
      "script-src 'self' 'unsafe-inline' https://nap5k.com https://static.cloudflareinsights.com",
    ); // GA origins join only when ga4 is enabled
    expect(directives['script-src']).not.toMatch(/\shttps:(\s|$)/); // no scheme-source token
    expect(directives['script-src']).not.toContain('unsafe-eval');
    // Non-monetag configs never gain the scheme breadth.
    const adsense = buildAdsCsp(
      normalizeAdsConfig({
        enabled: true,
        provider: 'adsense',
        providers: {
          adsense: {
            status: 'ACTIVE',
            clientId: 'ca-pub-1234567890',
            slots: { ARTICLE_AFTER_INTRO: '12345678' },
          },
        },
      }),
    );
    expect(adsense).not.toMatch(/(?:img|connect)-src [^;]*\shttps:(\s|$)/);
  });

  it('GA4 CSP origins appear only when enabled', () => {
    const ga = buildAdsCsp(DEFAULT_ADS_CONFIG, { ga4Enabled: true });
    expect(ga).toContain('googletagmanager.com');
    expect(ga).toContain('google-analytics.com');
    expect(buildAdsCsp(DEFAULT_ADS_CONFIG)).not.toContain('googletagmanager');
  });

  it('verification token: valid hex passes through, garbage is dropped (never rendered)', () => {
    const withToken = (token: unknown): AdsConfig => ({
      enabled: false,
      provider: 'none',
      providers: {
        monetag: {
          status: 'DISABLED',
          zoneId: '',
          formats: {},
          verificationToken: token as string | undefined,
        },
      },
    });
    // Works while the provider is any status — verification is not activation.
    expect(monetagVerificationToken(withToken('512958221715e32075c8caa6103e9eb1'))).toBe(
      '512958221715e32075c8caa6103e9eb1',
    );
    expect(monetagVerificationToken(withToken('<script>alert(1)</script>'))).toBeNull();
    expect(monetagVerificationToken(withToken('short'))).toBeNull();
    expect(monetagVerificationToken(withToken(42))).toBeNull();
    expect(monetagVerificationToken(DEFAULT_ADS_CONFIG)).toBeNull();
  });

  it('verification meta adds no CSP origins (strict policy unchanged)', () => {
    const withToken = normalizeAdsConfig({
      enabled: false,
      provider: 'none',
      providers: {
        monetag: {
          status: 'DISABLED',
          zoneId: '',
          formats: {},
          verificationToken: '512958221715e32075c8caa6103e9eb1',
        },
      },
    });
    const csp = buildAdsCsp(withToken);
    expect(csp).toBe(buildAdsCsp(DEFAULT_ADS_CONFIG));
    expect(csp).not.toContain('fpyf8');
  });

  it('garbage config degrades to fully disabled (no render output possible)', () => {
    expect(
      normalizeAdsConfig({
        enabled: true,
        provider: 'monetag',
        providers: {
          monetag: { status: 'ACTIVE', zoneId: '<script>', formats: { vignette: true } },
        },
      }).enabled,
    ).toBe(false);
  });
});

describe('UTM identity (Sections 7-8)', () => {
  it('destination URL is deterministic from the public id', () => {
    const publicId = newCreativePublicId();
    const url = pinDestinationUrl({
      base: 'https://example.com',
      slug: 'my-article',
      creativePublicId: publicId,
    });
    expect(url).toBe(
      `https://example.com/article/my-article?utm_source=pinterest&utm_medium=organic&utm_campaign=pinterest-organic&utm_content=${publicId}`,
    );
    const again = pinDestinationUrl({
      base: 'https://example.com/',
      slug: 'my-article',
      creativePublicId: publicId,
    });
    expect(again).toBe(url);
  });

  it('attribution parses only pinterest-sourced landings (strict allowlist)', () => {
    const params = new URLSearchParams(
      'utm_source=pinterest&utm_medium=organic&utm_campaign=pinterest-organic&utm_content=abc123',
    );
    expect(parseAttribution(params)).toEqual({
      source: 'pinterest',
      medium: 'organic',
      campaign: 'pinterest-organic',
      content: 'abc123',
    });
    expect(parseAttribution(new URLSearchParams('utm_source=google'))).toBeNull();
    expect(parseAttribution(new URLSearchParams())).toBeNull();
  });

  it('public ids are short, charset-safe, and not sequential db ids', () => {
    const ids = new Set(Array.from({ length: 50 }, () => newCreativePublicId()));
    expect(ids.size).toBeGreaterThan(40);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]{10}$/);
  });
});
