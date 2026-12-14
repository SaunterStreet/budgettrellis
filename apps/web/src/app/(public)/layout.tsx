import { SiteHeader } from '@/components/public/SiteHeader';
import { AdScript, adsConfig } from '@/components/public/AdSlot';
import { AdOverlayGuard } from '@/components/public/AdOverlayGuard';
import { AnalyticsIntegrations, ga4Configured } from '@/components/public/AnalyticsIntegrations';
import { SiteFooter } from '@/components/public/SiteFooter';
import { buildAdsCsp, monetagVerificationToken } from '@budgettrellis/services';

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  // CSP is built FROM the enabled ad configuration: the ACTIVE provider
  // contributes exactly its required origins; disabled => strict first-party.
  const [cfg, ga4] = await Promise.all([adsConfig(), ga4Configured()]);
  const csp = buildAdsCsp(cfg, { ga4Enabled: ga4 });
  // React hoists <meta> into <head>. The Monetag token is dashboard-issued
  // site-verification metadata (public by design, not a credential) and is
  // validated by MONETAG_VERIFICATION_RE before it reaches the page.
  const monetagToken = monetagVerificationToken(cfg);
  return (
    <div className="flex min-h-dvh flex-col">
      <meta http-equiv="Content-Security-Policy" content={csp} />
      {monetagToken ? <meta name="monetag" content={monetagToken} /> : null}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-brand-strong focus:px-4 focus:py-2 focus:text-page"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      <AdScript />
      <AdOverlayGuard />
      <AnalyticsIntegrations />
    </div>
  );
}
