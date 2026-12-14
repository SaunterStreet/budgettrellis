import { publicMetadata } from '@/lib/public-metadata';
import type { Metadata } from 'next';
import { project } from '@budgettrellis/config';
import { ContactForm } from '@/components/public/ContactForm';
import { PageHero } from '@/components/public/PageHero';

export const metadata: Metadata = publicMetadata(
  'Contact',
  `Get in touch with the ${project.brandName} team.`,
  '/contact',
);

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6 lg:py-16">
      <PageHero
        eyebrow="Contact"
        title="Talk to a human"
        lede="Corrections, topic requests, partnership questions, or just a hello — we read everything and reply to most things."
      />
      <div className="mt-8">
        <ContactForm />
      </div>
      <p className="mt-6 text-sm text-fg-muted">
        Prefer email? Reach us at{' '}
        <a
          href={`mailto:${project.contactEmail}`}
          className="font-medium text-brand underline decoration-moss/30 underline-offset-2 hover:decoration-moss"
        >
          {project.contactEmail}
        </a>
        .
      </p>
    </div>
  );
}
