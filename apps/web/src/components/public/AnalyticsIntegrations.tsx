import { getDb } from '@budgettrellis/database';
import { project } from '@budgettrellis/config';

/**
 * Optional measurement integrations (business loop Parts 6-7), driven by
 * SiteSetting.config.analytics — set in Admin → Settings, never secrets.
 *  - GA4: parallel comparison source; UTMs flow naturally.
 *  - Pinterest Tag: PageVisit only (content publisher — no ecommerce events).
 * Plain <script> elements: a failing third-party script cannot break article
 * rendering, and nothing loads unless configured.
 */

export interface AnalyticsIntegrationsConfig {
  ga4?: { measurementId?: string };
  pinterestTag?: { enabled?: boolean; tagId?: string };
}

const GA_RE = /^G-[A-Z0-9]{6,12}$/;
const TAG_RE = /^\d{10,20}$/;

import { Ga4RouteViews } from './Ga4RouteViews';

export async function analyticsIntegrations(): Promise<AnalyticsIntegrationsConfig> {
  try {
    const settings = await getDb().siteSetting.findFirst({
      where: { project: { key: project.key } },
    });
    const cfg = (settings?.config as { analytics?: AnalyticsIntegrationsConfig } | null)?.analytics;
    if (!cfg) return {};
    const ga4 =
      cfg.ga4?.measurementId && GA_RE.test(cfg.ga4.measurementId)
        ? { measurementId: cfg.ga4.measurementId }
        : undefined;
    const pinterestTag =
      cfg.pinterestTag?.enabled && cfg.pinterestTag?.tagId && TAG_RE.test(cfg.pinterestTag.tagId)
        ? { enabled: true, tagId: cfg.pinterestTag.tagId }
        : undefined;
    return { ga4, pinterestTag };
  } catch {
    return {};
  }
}

/** Whether a valid GA4 id is configured (DB or env) — used for CSP origins. */
export async function ga4Configured(): Promise<boolean> {
  const cfg = await analyticsIntegrations();
  if (cfg.ga4?.measurementId) return true;
  const envGa = process.env['NEXT_PUBLIC_GA_ID'];
  return Boolean(envGa && GA_RE.test(envGa));
}

export async function AnalyticsIntegrations() {
  const cfg = await analyticsIntegrations();
  const envGa = process.env['NEXT_PUBLIC_GA_ID'];
  const gaId = cfg.ga4?.measurementId ?? (envGa && GA_RE.test(envGa) ? envGa : null);

  return (
    <>
      {gaId ? (
        <>
          <script async src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} />
          <script
            dangerouslySetInnerHTML={{
              __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js', new Date());gtag('config', '${gaId}');`,
            }}
          />
          <Ga4RouteViews measurementId={gaId} />
        </>
      ) : null}
      {cfg.pinterestTag?.enabled && cfg.pinterestTag.tagId ? (
        <>
          <script
            type="text/javascript"
            dangerouslySetInnerHTML={{
              __html: `!function(e){if(!window.pintrk){window.pintrk=function(){window.pintrk.queue.push(Array.prototype.slice.call(arguments))};var n=window.pintrk;n.queue=[],n.version="3.0";var t=document.createElement("script");t.async=!0,t.src=e;var r=document.getElementsByTagName("script")[0];r.parentNode.insertBefore(t,r)}}("https://s.pinimg.com/ct/core.js");pintrk('load','${cfg.pinterestTag.tagId}');pintrk('page');`,
            }}
          />
          <noscript>
            <img
              height="1"
              width="1"
              style={{ display: 'none' }}
              alt=""
              src={`https://ct.pinterest.com/v3/?tid=${cfg.pinterestTag.tagId}&noscript=1`}
            />
          </noscript>
        </>
      ) : null}
    </>
  );
}
