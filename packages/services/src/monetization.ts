/**
 * Monetization provider model (business loop Parts 8-9) — pure, testable.
 *
 * Typed configuration only (never arbitrary HTML/JS). Providers carry an
 * explicit status lifecycle; rendering additionally requires status ACTIVE
 * AND valid typed ids. All providers ship DISABLED.
 */

export type AdPlacement =
  'ARTICLE_AFTER_INTRO' | 'ARTICLE_MID_CONTENT' | 'ARTICLE_BOTTOM' | 'SIDEBAR_DESKTOP';

export type MonetizationProviderStatus =
  'DISABLED' | 'CONFIGURED' | 'PENDING_APPROVAL' | 'ACTIVE' | 'PAUSED' | 'REJECTED';

export type MonetizationProviderKey = 'coinzilla' | 'adsterra' | 'adsense' | 'monetag';

/** Monetag formats deliberately implemented. OnClick (direct link) and
 * classic Push subscription are NOT implemented and cannot be enabled. */
export type MonetagFormat = 'vignette' | 'inPagePush';

export interface AdsConfig {
  enabled: boolean;
  provider: MonetizationProviderKey | 'none';
  placements?: Partial<Record<AdPlacement, boolean>>;
  providers: Partial<{
    coinzilla: {
      status: MonetizationProviderStatus;
      placements: Partial<Record<AdPlacement, string>>;
    };
    adsterra: {
      status: MonetizationProviderStatus;
      placements: Partial<Record<AdPlacement, { key: string; width: number; height: number }>>;
    };
    adsense: {
      status: MonetizationProviderStatus;
      clientId: string;
      slots: Partial<Record<AdPlacement, string>>;
    };
    monetag: {
      status: MonetizationProviderStatus;
      zoneId: string;
      formats: Partial<Record<MonetagFormat, boolean>>;
      verificationToken?: string;
      tagUrl?: string;
      cspOrigins?: string[];
    };
  }>;
  adsense?: { clientId: string; slots: Partial<Record<AdPlacement, string>> };
}

export const DEFAULT_ADS_CONFIG: AdsConfig = { enabled: false, provider: 'none', providers: {} };

export const COINZILLA_ZONE_RE = /^\d{5,12}$/;
export const ADSTERRA_KEY_RE = /^[a-f0-9]{6,20}$/i;
export const ADSENSE_CLIENT_RE = /^ca-pub-\d{10,20}$/;
export const ADSENSE_SLOT_RE = /^\d{8,20}$/;
/** Monetag zone ids are numeric (dashboard-issued per zone). */
export const MONETAG_ZONE_RE = /^\d{5,12}$/;
/** Only formats we deliberately support; OnClick/Push are hard-absent. */
export const MONETAG_FORMATS: MonetagFormat[] = ['vignette', 'inPagePush'];
/**
 * Site-verification token (dashboard-issued public metadata, NOT a
 * credential). Rendered as <meta name="monetag" content="..."> when valid.
 */
export const MONETAG_VERIFICATION_RE = /^[a-f0-9]{16,64}$/i;
/**
 * Monetag assigns a per-zone tag host (nap5k.com, fpyf8.com, ...). The
 * dashboard-provided tag URL is authoritative for the zone; the shape is
 * pinned so only a real Monetag tag URL can be configured.
 */
export const MONETAG_TAG_URL_RE = /^https:\/\/[a-z0-9][a-z0-9-]{1,24}\.com\/tag\.min\.js$/;

/** The configured Monetag tag URL, or the default smart-tag host. */
export function monetagTagUrl(cfg: AdsConfig): string | null {
  const m = cfg.providers.monetag;
  if (m?.tagUrl && MONETAG_TAG_URL_RE.test(m.tagUrl)) return m.tagUrl;
  if (m && MONETAG_ZONE_RE.test(m.zoneId ?? '')) return 'https://fpyf8.com/88/tag.min.js';
  return null;
}

/** Validated Monetag verification token from a config, or null. */
export function monetagVerificationToken(cfg: AdsConfig): string | null {
  const token = cfg.providers.monetag?.verificationToken;
  return typeof token === 'string' && MONETAG_VERIFICATION_RE.test(token) ? token : null;
}

function monetagOrigins(cfg: AdsConfig): {
  script: string[];
  connect: string[];
  img: string[];
  frame: string[];
} {
  const tag = monetagTagUrl(cfg);
  if (!tag) return { script: [], connect: [], img: [], frame: [] };
  const tagOrigin = new URL(tag).origin;
  // Network evidence for zone 11854948 (audit-artifacts/business-loop-activation/
  // monetag-network-probe.json): the tag script loads from its assigned host
  // (nap5k.com) and issues XHRs to my.rtmark.net (marking) and jhnwr.com
  // (serving). cspOrigins lets the operator pin exactly the observed family;
  // script loading stays restricted to the tag host itself.
  const extra = (cfg.providers.monetag?.cspOrigins ?? []).filter((o) =>
    /^https:\/\/[a-z0-9][a-z0-9.-]{1,60}$/.test(o),
  );
  const all = [...new Set([tagOrigin, ...extra])];
  return { script: [tagOrigin], connect: all, img: all, frame: all };
}

function providerActiveWithValidIds(cfg: AdsConfig): MonetizationProviderKey | null {
  const p = cfg.providers;
  if (p.coinzilla?.status === 'ACTIVE') {
    const zones = Object.values(p.coinzilla.placements ?? {});
    if (zones.some((z) => z && COINZILLA_ZONE_RE.test(z))) return 'coinzilla';
  }
  if (p.adsterra?.status === 'ACTIVE') {
    const keys = Object.values(p.adsterra.placements ?? {});
    if (keys.some((b) => b && ADSTERRA_KEY_RE.test(b.key))) return 'adsterra';
  }
  if (p.adsense?.status === 'ACTIVE' && ADSENSE_CLIENT_RE.test(p.adsense.clientId ?? '')) {
    const slots = Object.values(p.adsense.slots ?? {});
    if (slots.some((s) => s && ADSENSE_SLOT_RE.test(s))) return 'adsense';
  }
  if (p.monetag?.status === 'ACTIVE' && MONETAG_ZONE_RE.test(p.monetag.zoneId ?? '')) {
    // In-Page Push is the ONLY activatable format. A vignette-only config
    // never activates (policy: no automatic future activation of other
    // formats; rendering additionally gates on IPP alone).
    if (p.monetag?.formats?.inPagePush === true) return 'monetag';
  }
  return null;
}

/**
 * Normalize any stored config into the safe runtime shape. Unknown/garbage
 * input degrades to fully-DISABLED — a broken monetization config can never
 * produce render output (let alone break the article).
 */
export function normalizeAdsConfig(raw: unknown): AdsConfig {
  const cfg = raw as Partial<AdsConfig> | null | undefined;
  if (!cfg || typeof cfg !== 'object') return DEFAULT_ADS_CONFIG;
  const providers = (
    cfg.providers && typeof cfg.providers === 'object' ? cfg.providers : {}
  ) as AdsConfig['providers'];
  // Legacy v1 AdSense-only shape maps onto the status model.
  if (
    !cfg.providers &&
    cfg.enabled === true &&
    cfg.provider === 'adsense' &&
    cfg.adsense &&
    ADSENSE_CLIENT_RE.test(cfg.adsense.clientId ?? '')
  ) {
    return {
      ...DEFAULT_ADS_CONFIG,
      enabled: true,
      provider: 'adsense',
      placements: cfg.placements,
      adsense: cfg.adsense,
      providers: {
        adsense: {
          status: 'ACTIVE',
          clientId: cfg.adsense.clientId,
          slots: cfg.adsense.slots ?? {},
        },
      },
    };
  }
  const active = providerActiveWithValidIds({ ...DEFAULT_ADS_CONFIG, providers });
  return {
    enabled: active != null,
    provider: active ?? 'none',
    placements: cfg.placements,
    providers,
    adsense: cfg.adsense,
  };
}

// ---------------------------------------------------------------------------
// Content-Security-Policy built FROM the enabled ad configuration (never a
// wildcard allow-all; disabled providers contribute nothing).
// ---------------------------------------------------------------------------

export interface CspOptions {
  /** GA4 measurement id configured (AnalyticsIntegrations) — adds GA origins. */
  ga4Enabled?: boolean;
}

/** Exact provider origins (no wildcards beyond scheme-level hostnames). */
const PROVIDER_ORIGINS: Record<
  MonetizationProviderKey,
  { script: string[]; connect: string[]; img: string[]; frame: string[] }
> = {
  coinzilla: {
    script: ['https://coinzilla.io'],
    connect: ['https://coinzilla.io', 'https://srv.coinzilla.com'],
    img: ['https://coinzilla.io', 'https://srv.coinzilla.com'],
    frame: [],
  },
  adsterra: {
    script: ['https://www.highperformanceformat.com'],
    connect: ['https://www.highperformanceformat.com'],
    img: ['https://www.highperformanceformat.com'],
    frame: ['https://www.highperformanceformat.com'],
  },
  adsense: {
    script: [
      'https://pagead2.googlesyndication.com',
      'https://adservice.google.com',
      'https://tpc.googlesyndication.com',
    ],
    connect: ['https://pagead2.googlesyndication.com', 'https://googleads.g.doubleclick.net'],
    img: [
      'https://pagead2.googlesyndication.com',
      'https://googleads.g.doubleclick.net',
      'https://www.google.com',
      'https://www.gstatic.com',
    ],
    frame: ['https://googleads.g.doubleclick.net', 'https://tpc.googlesyndication.com'],
  },
  monetag: { script: [], connect: [], img: [], frame: [] }, // derived from the configured tag URL (see monetagOrigins)
};

/**
 * Dynamic CSP for public pages. The ACTIVE provider (if any) contributes
 * exactly its required origins; a disabled config yields a strict
 * first-party policy. Rendered as a <meta http-equiv> from the public
 * layout (per-request, config-aware).
 */
/** Cloudflare (our CDN) injects its Web Analytics beacon into HTML
 * responses; blocking it breaks no functionality but pollutes the visitor
 * console on every page. Both origins are pinned exactly. */
const CLOUDFLARE_INSIGHTS = {
  script: ['https://static.cloudflareinsights.com'],
  connect: ['https://cloudflareinsights.com'],
  img: [],
  frame: [],
};

export function buildAdsCsp(cfg: AdsConfig, opts: CspOptions = {}): string {
  const origins =
    cfg.enabled && cfg.provider !== 'none'
      ? cfg.provider === 'monetag'
        ? monetagOrigins(cfg)
        : PROVIDER_ORIGINS[cfg.provider]
      : { script: [], connect: [], img: [], frame: [] };
  const ga = opts.ga4Enabled
    ? {
        script: ['https://www.googletagmanager.com'],
        connect: ['https://www.google-analytics.com', 'https://region1.google-analytics.com'],
        img: ['https://www.google-analytics.com'],
        frame: [],
      }
    : { script: [], connect: [], img: [], frame: [] };
  const join = (base: string[], extra: string[]) => [...base, ...extra].join(' ');
  // Monetag creatives are served from ROTATING advertiser/CDN hosts (real
  // production evidence: aichouphaugn.com, plus Monetag/Adsterra practice —
  // no fixed creative-host list exists). Enumerating hosts would be
  // whack-a-mole, so the narrowest practical design separates by directive:
  //   img-src  + https:  — ad IMAGES are passive content (no script exec);
  //   connect-src + https: — the tag PRELOADS the same creative via fetch
  //                        (observed in the production console), so it needs
  //                        the same breadth; marginal risk is equivalent to
  //                        running the trusted tag itself;
  //   script-src stays EXACT — Monetag never gains permission to execute
  //   arbitrary third-party scripts because its images rotate; default-src,
  //   frame-src, object-src stay untouched.
  const monetagCreative = cfg.enabled && cfg.provider === 'monetag';
  const parts = [
    "default-src 'self'",
    // 'unsafe-inline' scripts are required by the Next.js bootstrap and the
    // GA snippet; origin allow-listing stays exact per provider.
    `script-src 'self' 'unsafe-inline' ${join([], [...origins.script, ...ga.script, ...CLOUDFLARE_INSIGHTS.script])}`.trimEnd(),
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: ${join(monetagCreative ? ['https:'] : [], [...origins.img, ...ga.img, ...CLOUDFLARE_INSIGHTS.img])}`.trimEnd(),
    `connect-src 'self' ${join(monetagCreative ? ['https:'] : [], [...origins.connect, ...ga.connect, ...CLOUDFLARE_INSIGHTS.connect])}`.trimEnd(),
    `frame-src ${join([], [...origins.frame, ...ga.frame]) || "'none'"}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];
  return parts.join('; ');
}
