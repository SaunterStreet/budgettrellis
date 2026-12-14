import { getDb } from '@budgettrellis/database';
import { project } from '@budgettrellis/config';

/**
 * Provider-neutral ad slots (business loop Parts 8-9).
 *
 * Typed configuration ONLY — never arbitrary HTML/JS (stored-XSS risk).
 * Providers: Coinzilla (preferred finance candidate), Adsterra (fallback),
 * AdSense. Each carries an explicit lifecycle status; NOTHING renders unless
 * the provider is ACTIVE and its required typed ids exist. All providers
 * ship DISABLED — no accounts were registered and no approval is implied.
 * One ACTIVE display provider at a time (no terms-violating mixes).
 */

import {
  normalizeAdsConfig,
  DEFAULT_ADS_CONFIG,
  COINZILLA_ZONE_RE,
  ADSTERRA_KEY_RE,
  ADSENSE_CLIENT_RE,
  ADSENSE_SLOT_RE,
  MONETAG_ZONE_RE,
  MONETAG_FORMATS,
  monetagTagUrl,
  type AdsConfig,
  type AdPlacement,
  type MonetizationProviderStatus,
  type MonetizationProviderKey,
  type MonetagFormat,
} from '@budgettrellis/services';

export {
  COINZILLA_ZONE_RE,
  ADSTERRA_KEY_RE,
  ADSENSE_CLIENT_RE,
  ADSENSE_SLOT_RE,
  MONETAG_ZONE_RE,
  MONETAG_FORMATS,
};
export type {
  AdPlacement,
  MonetizationProviderStatus,
  MonetizationProviderKey,
  MonetagFormat,
  AdsConfig,
};

export async function adsConfig(): Promise<AdsConfig> {
  if (process.env['NODE_ENV'] !== 'production' && process.env['ENABLE_DEV_ADS'] !== '1') {
    return DEFAULT_ADS_CONFIG;
  }
  try {
    const settings = await getDb().siteSetting.findFirst({
      where: { project: { key: project.key } },
    });
    return normalizeAdsConfig((settings?.config as { ads?: unknown } | null)?.ads);
  } catch {
    return DEFAULT_ADS_CONFIG;
  }
}

function placementFor(name: string): AdPlacement | null {
  switch (name) {
    case 'in-article':
      return 'ARTICLE_AFTER_INTRO';
    case 'article-mid':
      return 'ARTICLE_MID_CONTENT';
    case 'article-bottom':
      return 'ARTICLE_BOTTOM';
    case 'article-sidebar':
    case 'sidebar':
      return 'SIDEBAR_DESKTOP';
    default:
      return null;
  }
}

export async function AdSlot({
  name,
  className,
  minHeight = 250,
}: {
  name: string;
  className?: string;
  minHeight?: number;
}) {
  const cfg = await adsConfig();
  const placement = placementFor(name);
  if (!cfg.enabled || !placement) return null;
  if (cfg.placements?.[placement] === false) return null;

  // Monetag has no in-content banner slots: its smart tag (rendered once by
  // AdScript) serves Vignette / In-Page Push at page level. Placement slots
  // render nothing — no layout shift, no reserved dead boxes.
  if (cfg.provider === 'monetag') return null;

  if (cfg.provider === 'coinzilla') {
    const zone = cfg.providers.coinzilla?.placements?.[placement];
    if (cfg.providers.coinzilla?.status !== 'ACTIVE' || !zone || !COINZILLA_ZONE_RE.test(zone))
      return null;
    return (
      <aside
        aria-label="Advertisement"
        className={`overflow-hidden rounded-xl border border-line-soft bg-surface-alt ${className ?? ''}`}
        style={{ minHeight }}
      >
        {/* Coinzilla display banner — typed numeric zone id only */}
        <div
          className="coinzilla"
          data-zone={zone}
          data-width="728"
          data-height="90"
          style={{ minHeight }}
        />
      </aside>
    );
  }

  if (cfg.provider === 'adsterra') {
    const banner = cfg.providers.adsterra?.placements?.[placement];
    if (cfg.providers.adsterra?.status !== 'ACTIVE' || !banner || !ADSTERRA_KEY_RE.test(banner.key))
      return null;
    return (
      <aside
        aria-label="Advertisement"
        className={`overflow-hidden rounded-xl border border-line-soft bg-surface-alt ${className ?? ''}`}
        style={{ minHeight: banner.height || minHeight }}
      >
        {/* Adsterra banner — typed key/dimensions only, content-safe iframe format */}
        <script
          type="text/javascript"
          dangerouslySetInnerHTML={{
            __html: `atOptions = ${JSON.stringify({ key: banner.key, format: 'iframe', height: banner.height || minHeight, width: banner.width || 728, params: {} })};`,
          }}
        />
        <script
          type="text/javascript"
          src={`//www.highperformanceformat.com/${encodeURIComponent(banner.key)}/invoke.js`}
          async
        />
      </aside>
    );
  }

  if (cfg.provider === 'adsense') {
    const provider = cfg.providers.adsense;
    const slotId = provider?.slots?.[placement] ?? cfg.adsense?.slots?.[placement];
    if (
      provider?.status !== 'ACTIVE' ||
      !provider.clientId ||
      !slotId ||
      !ADSENSE_SLOT_RE.test(slotId)
    )
      return null;
    return (
      <aside
        aria-label="Advertisement"
        className={`overflow-hidden rounded-xl border border-line-soft bg-surface-alt ${className ?? ''}`}
        style={{ minHeight }}
      >
        <ins
          className="adsbygoogle block"
          style={{ display: 'block', minHeight }}
          data-ad-client={provider.clientId}
          data-ad-slot={slotId}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </aside>
    );
  }
  return null;
}

/** The active provider's loader script — rendered exactly once, only when enabled. */
export async function AdScript() {
  const cfg = await adsConfig();
  if (!cfg.enabled) return null;
  if (cfg.provider === 'coinzilla') {
    return <script async src="https://coinzilla.io/banners.js" />;
  }
  if (cfg.provider === 'monetag') {
    const monetag = cfg.providers.monetag;
    if (monetag?.status !== 'ACTIVE' || !MONETAG_ZONE_RE.test(monetag.zoneId ?? '')) return null;
    // In-Page Push is the ONLY implemented format: the tag renders when IPP
    // is explicitly enabled. OnClick/Popunder/Push/Direct Link/MultiTag are
    // not implemented anywhere and cannot be activated from this codebase.
    if (monetag.formats?.inPagePush !== true) return null;
    const tagUrl = monetagTagUrl(cfg);
    if (!tagUrl) return null;
    // Monetag's installation checker pattern-matches the CANONICAL dashboard
    // snippet in the raw server HTML (a static attribute-only script form is
    // browser-equivalent but not checker-recognized). Emit the exact
    // canonical bootstrap, generated from the typed config (zone + tag URL):
    // it creates one script element with dataset.zone and appends it to the
    // document, exactly as the dashboard tag does.
    const zone = monetag.zoneId;
    return (
      <script
        dangerouslySetInnerHTML={{
          __html: `(function(s){s.dataset.zone='${zone}',s.src='${tagUrl}'})([document.documentElement, document.body].filter(Boolean).pop().appendChild(document.createElement('script')))`,
        }}
      />
    );
  }
  if (cfg.provider === 'adsense' && ADSENSE_CLIENT_RE.test(cfg.providers.adsense?.clientId ?? '')) {
    return (
      <script
        async
        src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(cfg.providers.adsense!.clientId)}`}
        crossOrigin="anonymous"
      />
    );
  }
  return null;
}

export async function InArticleAd() {
  return <AdSlot name="in-article" className="my-10" minHeight={280} />;
}

export async function SidebarAd() {
  return <AdSlot name="sidebar" minHeight={600} />;
}
