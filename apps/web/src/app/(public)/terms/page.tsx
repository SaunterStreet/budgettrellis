import { publicMetadata } from '@/lib/public-metadata';
import type { Metadata } from 'next';
import { project } from '@budgettrellis/config';
import { PageHero } from '@/components/public/PageHero';

export const metadata: Metadata = publicMetadata(
  'Terms of use',
  `Terms for using ${project.brandName}.`,
  '/terms',
);

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
      <PageHero eyebrow="Legal" title="Terms of use" />
      <div className="prose prose-sm mt-10 max-w-none text-fg">
        <p>
          <em>Last updated: September 2026</em>
        </p>
        <h2>Acceptance</h2>
        <p>
          By using {project.domain} you agree to these terms. If you don&apos;t agree, please
          don&apos;t use the site.
        </p>
        <h2>Educational use only</h2>
        <p>
          All content is provided for general educational purposes. It is not professional
          financial, tax, legal, or investment advice, and it is not tailored to your situation. See
          the <a href="/disclaimer">financial disclaimer</a>.
        </p>
        <h2>Intellectual property</h2>
        <p>
          Articles, calculators, graphics, and downloadable trackers are owned by{' '}
          {project.brandName}. You may print and use them personally; you may not republish, resell,
          or scrape them wholesale without written permission. Brief quotations with a link are
          welcome and encouraged.
        </p>
        <h2>Prohibited misuse</h2>
        <p>
          Don&apos;t attack the site or its infrastructure, attempt to access other users&apos;
          data, scrape at volumes that degrade service, or use the content to mislead others into
          thinking generic educational material is personal advice. Automated access to public pages
          (RSS, search crawlers) is welcome; automated bulk copying is not.
        </p>
        <h2>Third-party services</h2>
        <p>
          The site links to and integrates third-party services — Pinterest (where we publish Pins
          and read our own Pin analytics), Google Analytics 4 (audience measurement), and an in-page
          advertising provider. Those services operate under their own terms and privacy policies;
          we don&apos;t control them and aren&apos;t responsible for their behavior.
        </p>
        <h2>Availability</h2>
        <p>
          We aim for reliability but don&apos;t promise uninterrupted access. Content may change or
          be removed without notice.
        </p>
        <h2>Contact</h2>
        <p>
          Questions about these terms:{' '}
          <a href={`mailto:${project.contactEmail}`}>{project.contactEmail}</a>.
        </p>
        <h2>No warranty</h2>
        <p>
          The site and its tools are provided &quot;as is&quot; without warranties of any kind.
          Calculations are illustrative estimates; verify figures that matter to you.
        </p>
        <h2>Limitation of liability</h2>
        <p>
          To the maximum extent permitted by law, {project.brandName} is not liable for damages
          arising from use of the site or reliance on its content.
        </p>
        <h2>Changes</h2>
        <p>
          We may update these terms; material changes will be reflected in the date above. Continued
          use after changes means acceptance.
        </p>
      </div>
    </div>
  );
}
