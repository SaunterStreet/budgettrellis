import { publicMetadata } from '@/lib/public-metadata';
import type { Metadata } from 'next';
import { project } from '@budgettrellis/config';
import { PageHero } from '@/components/public/PageHero';

export const metadata: Metadata = publicMetadata(
  'Privacy policy',
  `How ${project.brandName} handles your data.`,
  '/privacy',
);

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
      <PageHero eyebrow="Legal" title="Privacy policy" />
      <div className="prose prose-sm mt-10 max-w-none text-fg">
        <p>
          <em>Last updated: September 2026</em>
        </p>
        <h2>The short version</h2>
        <p>
          You can read every article, use every calculator, and download every tracker without an
          account. We collect as little as technically possible.
        </p>
        <h2>What we collect</h2>
        <ul>
          <li>
            <strong>First-party visit measurement.</strong> When you arrive from Pinterest or
            another link, we set one anonymous first-party cookie (<code>bt_anon</code>, a random
            id, 180 days) to count article views, scroll depth and engaged time. It contains no
            name, email, or identity data, is used only to understand which content helps people,
            and is never shared with advertisers.
          </li>
          <li>
            <strong>Google Analytics 4.</strong> Public pages load Google Analytics 4 (measurement
            id G-VH6XET21EW) so we can see audience and acquisition patterns. Google processes data
            under its own policies and may set its own cookies (<em>_ga*</em>). We do not send
            Google any personal information you give us.
          </li>
          <li>
            <strong>Pinterest analytics integration.</strong> We connect to the official Pinterest
            API using OAuth with read-focused scopes (e.g. <code>pins:read</code>,{' '}
            <code>boards:read</code>, <code>user_accounts:read</code>). The connection lets us read
            our own account, boards, Pins, and each Pin&apos;s organic performance metrics
            (impressions, saves, clicks) so we can see which content helps people. Access and
            refresh tokens are encrypted at rest on our server, are never sent to your browser, and
            never appear in logs. Disconnecting removes them. Pinterest processes data under{' '}
            <a
              href="https://policy.pinterest.com/en/privacy-policy"
              rel="noopener noreferrer nofollow"
            >
              Pinterest&apos;s privacy policy
            </a>
            .
          </li>
          <li>
            <strong>Contact form.</strong> If you write to us, we keep your name, email, and message
            to reply and keep records.
          </li>
          <li>
            <strong>Server logs.</strong> Standard web-server logs (IP, URL, timestamp) retained
            briefly for security and debugging.
          </li>
        </ul>
        <h2>Advertising</h2>
        <p>
          Public pages include <strong>Monetag</strong> in-page push advertising (an ad banner that
          appears within the page; it never asks for browser notification permission and we do not
          use pop-unders, interstitials that hijack navigation, or direct links). Monetag and its
          advertisers may set cookies or similar technologies to serve and measure ads under{' '}
          <a href="https://monetag.com/privacy-policy/" rel="noopener noreferrer nofollow">
            Monetag&apos;s privacy policy
          </a>
          . Our pages set a strict Content-Security-Policy that limits which Monetag origins may
          load. Ad blocking works normally and never breaks article content.
        </p>
        <h2>What we never do</h2>
        <ul>
          <li>Sell your personal data.</li>
          <li>Use browser fingerprinting or cross-site tracking of our own.</li>
          <li>Require an account to read content.</li>
          <li>Send you email you didn&apos;t ask for.</li>
        </ul>
        <h2>Your rights</h2>
        <p>
          Depending on your jurisdiction (including California and the EU), you may request access
          to, correction of, or deletion of your personal data. Contact us at{' '}
          <a href={`mailto:${project.contactEmail}`}>{project.contactEmail}</a> and we will respond
          promptly.
        </p>
      </div>
    </div>
  );
}
