import type { Metadata } from 'next';
import { project, siteUrl } from '@budgettrellis/config';

/** Each public page owns its canonical URL and matching social preview. */
export function publicMetadata(title: string, description: string, path: string): Metadata {
  const url = new URL(path, siteUrl()).toString();
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      title,
      description,
      url,
      siteName: project.brandName,
      images: [{ url: '/icon.png', width: 512, height: 512, alt: `${project.brandName} sprout` }],
    },
    twitter: { card: 'summary', title, description, images: ['/icon.png'] },
  };
}
