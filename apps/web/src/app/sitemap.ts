import type { MetadataRoute } from 'next';
import { getDb } from '@budgettrellis/database';
import { CALCULATORS } from '@budgettrellis/finance';
import { siteUrl } from '@budgettrellis/config';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const staticPages: MetadataRoute.Sitemap = [
    { url: base, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/articles`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/calculators`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${base}/about`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${base}/contact`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${base}/privacy`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${base}/terms`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${base}/disclaimer`, changeFrequency: 'yearly', priority: 0.3 },
  ];

  try {
    if (!process.env['DATABASE_URL']) throw new Error('DATABASE_URL not set — static sitemap only');
    const db = getDb();
    const [articles, categories] = await Promise.all([
      db.article.findMany({
        where: { status: 'PUBLISHED' },
        select: { slug: true, updatedAt: true },
        orderBy: { publishedAt: 'desc' },
      }),
      db.category.findMany({
        where: { project: { key: 'budgettrellis' } },
        select: { slug: true },
      }),
    ]);
    return [
      ...staticPages,
      ...categories.map((c) => ({
        url: `${base}/category/${c.slug}`,
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      })),
      ...CALCULATORS.map((c) => ({
        url: `${base}${c.path}`,
        changeFrequency: 'monthly' as const,
        priority: 0.8,
      })),
      ...articles.map((a) => ({
        url: `${base}/article/${a.slug}`,
        lastModified: a.updatedAt,
        changeFrequency: 'weekly' as const,
        priority: 0.8,
      })),
    ];
  } catch {
    return staticPages;
  }
}
