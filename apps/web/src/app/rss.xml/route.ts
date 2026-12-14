import { getDb } from '@budgettrellis/database';
import { project, siteUrl } from '@budgettrellis/config';

export const dynamic = 'force-dynamic';

function escXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function GET() {
  const base = siteUrl();
  let items: string;
  try {
    const articles = await getDb().article.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: { publishedAt: 'desc' },
      take: 30,
    });
    items = articles
      .map(
        (a) => `    <item>
      <title>${escXml(a.title)}</title>
      <link>${base}/article/${a.slug}</link>
      <guid isPermaLink="true">${base}/article/${a.slug}</guid>
      <description>${escXml(a.excerpt)}</description>
      <pubDate>${(a.publishedAt ?? a.createdAt).toUTCString()}</pubDate>
    </item>`,
      )
      .join('\n');
  } catch {
    items = '';
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escXml(project.brandName)} — ${escXml(project.tagline)}</title>
    <link>${base}</link>
    <description>Budgeting and money-saving guides for young adults.</description>
    <language>en-us</language>
    <atom:link href="${base}/rss.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { 'content-type': 'application/rss+xml; charset=utf-8' },
  });
}
