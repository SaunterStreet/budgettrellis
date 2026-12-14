import { project } from '@budgettrellis/config';
import {
  createContentTextProvider,
  generateArticle,
  generateBrief,
  runQa,
  blocksToPlainText,
  type Block,
} from '@budgettrellis/content-engine';
import { deriveConcepts, creativeHash } from '@budgettrellis/creative-engine';
import { getDb } from './index';
import { hashPassword, readingMinutes, slugify } from '@budgettrellis/shared';

/**
 * Seed the database with the BudgetTrellis project, admin user, taxonomy,
 * seed topics, and a realistic demo dataset produced by the REAL pipeline
 * (mock AI provider -> generation -> QA -> publication states).
 *
 * Demo analytics/revenue rows are flagged isDemo=true and must never be
 * displayed as production data.
 */

const db = getDb();

async function main(): Promise<void> {
  if (process.env['NODE_ENV'] === 'production' && !process.argv.includes('--admin-only'))
    throw new Error('Production seed requires --admin-only');
  if (
    (process.env['NODE_ENV'] === 'production' || process.argv.includes('--admin-only')) &&
    (!process.env['ADMIN_PASSWORD'] ||
      process.env['ADMIN_PASSWORD'] === 'change-me-please' ||
      process.env['ADMIN_PASSWORD'].length < 16)
  )
    throw new Error('Set a unique ADMIN_PASSWORD of at least 16 characters');
  console.log('Seeding BudgetTrellis...');

  // --- Project & settings ---------------------------------------------------
  const proj = await db.project.upsert({
    where: { key: project.key },
    update: { name: project.brandName, domain: project.domain, tagline: project.tagline },
    create: {
      key: project.key,
      name: project.brandName,
      domain: project.domain,
      tagline: project.tagline,
      locale: project.locale,
      timezone: project.timezone,
    },
  });
  await db.siteSetting.upsert({
    where: { projectId: proj.id },
    update: {},
    create: {
      projectId: proj.id,
      config: JSON.parse(
        JSON.stringify({
          planner: project.planner,
          ads: { enabled: false, provider: null },
          gaId: process.env['NEXT_PUBLIC_GA_ID'] ?? null,
        }),
      ),
    },
  });

  // --- Admin user & author ---------------------------------------------------
  const adminEmail = (process.env['ADMIN_EMAIL'] ?? 'admin@budgettrellis.com').trim().toLowerCase();
  const adminPassword = process.env['ADMIN_PASSWORD'] ?? 'change-me-please';
  if (adminPassword === 'change-me-please') {
    console.warn('[seed] Using default ADMIN_PASSWORD — change it before any real deployment.');
  }
  const user = await db.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      name: 'BudgetTrellis Admin',
      role: 'ADMIN',
      passwordHash: hashPassword(adminPassword),
    },
  });
  const author = await db.author.upsert({
    where: { key: 'budgettrellis-editorial' },
    update: {},
    create: {
      key: 'budgettrellis-editorial',
      name: 'BudgetTrellis Editorial Team',
      byline: 'BudgetTrellis Editorial Team',
      bio: 'BudgetTrellis is a small editorial team obsessed with making budgeting feel simple. Every number on this site is computed by our published calculators — never guessed.',
      userId: user.id,
    },
  });

  // --- Categories & boards ---------------------------------------------------
  const categoryBySlug = new Map<string, { id: string; name: string }>();
  for (const c of project.categories) {
    const row = await db.category.upsert({
      where: { projectId_slug: { projectId: proj.id, slug: c.slug } },
      update: { name: c.name, description: c.description },
      create: { projectId: proj.id, name: c.name, slug: c.slug, description: c.description },
    });
    categoryBySlug.set(c.slug, { id: row.id, name: row.name });
  }
  for (const b of project.boards) {
    await db.board.upsert({
      where: { projectId_slug: { projectId: proj.id, slug: b.slug } },
      update: { name: b.name, description: b.description },
      create: { projectId: proj.id, name: b.name, slug: b.slug, description: b.description },
    });
  }

  // --- Seed topics ------------------------------------------------------------
  // --admin-only: structural seed for production (no demo topics/articles/
  // pins/analytics). Everything below this flag is demo material.
  if (process.argv.includes('--admin-only')) {
    console.log(
      'Seed complete (admin-only): project, settings, admin, author, categories, boards.',
    );
    return;
  }
  const seedTopics: { title: string; category: string; keyword: string; priority: number }[] = [
    {
      title: 'How to Save $5,000 in a Year',
      category: 'saving-money',
      keyword: 'how to save 5000 in a year',
      priority: 1,
    },
    {
      title: '10 Expenses People Forget to Budget For',
      category: 'budgeting',
      keyword: 'expenses people forget to budget',
      priority: 2,
    },
    {
      title: 'How to Budget When Paid Every Two Weeks',
      category: 'paycheck-planning',
      keyword: 'biweekly budgeting',
      priority: 1,
    },
    {
      title: '$3,000 Savings Challenge',
      category: 'savings-challenges',
      keyword: '3000 savings challenge',
      priority: 1,
    },
    {
      title: '50/30/20 Budget Examples',
      category: 'budgeting',
      keyword: '50 30 20 budget examples',
      priority: 2,
    },
    {
      title: '15 Things to Stop Buying to Save Money',
      category: 'frugal-living',
      keyword: 'things to stop buying',
      priority: 2,
    },
    {
      title: 'How Much Emergency Fund Do You Need',
      category: 'emergency-funds',
      keyword: 'how much emergency fund',
      priority: 1,
    },
    {
      title: '30-Day No-Spend Challenge',
      category: 'savings-challenges',
      keyword: '30 day no spend challenge',
      priority: 2,
    },
    {
      title: 'How to Start Sinking Funds',
      category: 'sinking-funds',
      keyword: 'how to start sinking funds',
      priority: 2,
    },
    {
      title: 'Cheap Meal Ideas for Tight Budgets',
      category: 'cheap-living',
      keyword: 'cheap meal ideas',
      priority: 3,
    },
  ];
  const topicRows: {
    id: string;
    title: string;
    categoryId: string | null;
    categoryName: string;
  }[] = [];
  for (const t of seedTopics) {
    const cat = categoryBySlug.get(t.category);
    const row = await db.topic.upsert({
      where: { projectId_title: { projectId: proj.id, title: t.title } },
      update: { categoryId: cat?.id, primaryKeyword: t.keyword, priority: t.priority },
      create: {
        projectId: proj.id,
        title: t.title,
        categoryId: cat?.id ?? null,
        primaryKeyword: t.keyword,
        secondaryKeywords: [],
        searchIntent: 'informational',
        pinterestIntent: 'save-worthy practical reference',
        priority: t.priority,
        status: 'IDEA',
      },
    });
    topicRows.push({
      id: row.id,
      title: t.title,
      categoryId: cat?.id ?? null,
      categoryName: cat?.name ?? 'Budgeting',
    });
  }

  // --- Demo articles through the REAL pipeline --------------------------------
  if (process.env['GEMINI_API_KEY'])
    throw new Error('Demo seed must run with GEMINI_API_KEY unset');
  const provider = createContentTextProvider();
  const existingArticleCount = await db.article.count({ where: { projectId: proj.id } });

  const demoPlans: { topicTitle: string; status: 'PUBLISHED' | 'READY' | 'DRAFT' }[] = [
    { topicTitle: 'How to Save $5,000 in a Year', status: 'PUBLISHED' },
    { topicTitle: '$3,000 Savings Challenge', status: 'READY' },
    { topicTitle: 'How to Budget When Paid Every Two Weeks', status: 'DRAFT' },
  ];

  const createdArticles: { id: string; slug: string; title: string; status: string }[] = [];

  if (existingArticleCount === 0) {
    const allSlugs = new Set<string>();
    for (const plan of demoPlans) {
      const topic = topicRows.find((t) => t.title === plan.topicTitle);
      if (!topic) continue;
      const briefVars = {
        topicTitle: topic.title,
        categoryName: topic.categoryName,
        primaryKeyword: topic.title.toLowerCase(),
        secondaryKeywords: [] as string[],
        searchIntent: 'informational',
        pinterestIntent: 'save-worthy practical reference',
      };
      const { brief, meta: briefMeta } = await generateBrief(provider, project, briefVars);
      await db.contentBrief.upsert({
        where: { topicId: topic.id },
        update: {
          angle: brief.angle,
          outline: brief.outline,
          keywords: brief.keywords,
          wordTarget: brief.wordTarget,
        },
        create: {
          topicId: topic.id,
          angle: brief.angle,
          outline: brief.outline,
          keywords: brief.keywords,
          wordTarget: brief.wordTarget,
          promptVersion: briefMeta.promptVersion,
          generationMeta: JSON.parse(JSON.stringify(briefMeta)),
        },
      });
      await db.topic.update({ where: { id: topic.id }, data: { status: 'IN_PROGRESS' } });

      const { article, meta } = await generateArticle(provider, project, {
        topic: briefVars,
        brief,
        existingSlugs: allSlugs,
      });
      const slug = slugify(article.title);
      allSlugs.add(slug);

      const existingSlugs = new Set<string>();
      const existingTitles = new Set<string>();
      const others = await db.article.findMany({
        where: { projectId: proj.id },
        select: { slug: true, title: true, excerpt: true },
      });
      for (const o of others) {
        existingSlugs.add(o.slug);
        existingTitles.add(o.title.toLowerCase());
      }
      const qa = runQa(
        { ...article, slug },
        {
          existingSlugs,
          existingTitles,
          otherExcerpts: others.map((o) => ({ slug: o.slug, excerpt: o.excerpt })),
        },
      );

      const publishedAt = plan.status === 'PUBLISHED' ? daysAgo(6) : null;
      const created = await db.article.create({
        data: {
          projectId: proj.id,
          topicId: topic.id,
          categoryId: topic.categoryId,
          authorId: author.id,
          title: article.title,
          slug,
          status: plan.status,
          excerpt: article.excerpt,
          content: { blocks: article.blocks },
          seoTitle: article.seoTitle,
          seoDescription: article.seoDescription,
          readingMinutes: readingMinutes(blocksToPlainText(article.blocks as Block[])),
          publishedAt,
          generationMeta: JSON.parse(JSON.stringify(meta)),
          qaReport: JSON.parse(JSON.stringify(qa)),
          qaScore: qa.score,
        },
      });
      await db.articleRevision.create({
        data: {
          articleId: created.id,
          version: 1,
          content: { blocks: article.blocks },
          note: 'Generated draft v1',
        },
      });
      for (const claim of article.claims) {
        await db.articleSource.create({
          data: {
            articleId: created.id,
            claimType: claim.claimType,
            claim: claim.claim,
            url: claim.url,
            title: claim.title,
            status: claim.claimType === 'CALCULATED_FACT' ? 'VERIFIED' : 'UNVERIFIED',
            verifiedAt: claim.claimType === 'CALCULATED_FACT' ? new Date() : null,
          },
        });
      }
      await db.generationCost.create({
        data: {
          projectId: proj.id,
          provider: meta.provider,
          model: meta.model,
          operation: 'article.generate',
          articleId: created.id,
          inputTokens: meta.inputTokens ?? 0,
          outputTokens: meta.outputTokens ?? 0,
          estimatedCostUsd: meta.estimatedCostUsd ?? null,
        },
      });
      await db.topic.update({
        where: { id: topic.id },
        data: { status: plan.status === 'PUBLISHED' ? 'DONE' : 'IN_PROGRESS' },
      });
      createdArticles.push({ id: created.id, slug, title: created.title, status: plan.status });
      console.log(`  article [${plan.status}] ${slug} (QA score ${qa.score})`);
    }
  } else {
    const rows = await db.article.findMany({
      where: { projectId: proj.id },
      select: { id: true, slug: true, title: true, status: true },
    });
    createdArticles.push(...rows);
  }

  // --- Demo creatives & pins ---------------------------------------------------
  const published = createdArticles.filter((a) => a.status === 'PUBLISHED' || a.status === 'READY');
  if ((await db.creative.count({ where: { projectId: proj.id } })) === 0 && published.length > 0) {
    const article = published[0]!;
    const full = await db.article.findUnique({ where: { id: article.id } });
    const blocks = ((full?.content as { blocks?: Block[] } | null)?.blocks ?? []) as Block[];
    const items = blocks
      .filter((b) => b.type === 'heading' && b.level === 2)
      .map((b) => (b.type === 'heading' ? b.text : ''));
    const concepts = deriveConcepts({
      title: article.title,
      slug: article.slug,
      categoryName: 'Saving Money',
      articleItems: items,
    });
    const creatives = [];
    for (const spec of concepts.slice(0, 6)) {
      const c = await db.creative.create({
        data: {
          projectId: proj.id,
          articleId: article.id,
          templateKey: spec.templateKey,
          family: spec.family,
          hookType: spec.hookType,
          layout: spec.layout,
          headline: spec.headline,
          subtitle: spec.subtitle,
          cta: spec.cta,
          data: JSON.parse(JSON.stringify(spec.data)),
          contentHash: creativeHash(spec),
          status: 'APPROVED',
          generationMeta: JSON.parse(
            JSON.stringify({
              source: 'deriveConcepts',
              provider: 'deterministic',
              palette: spec.palette,
            }),
          ),
        },
      });
      creatives.push(c);
    }
    const boards = await db.board.findMany({ where: { projectId: proj.id } });
    const siteBase = process.env['NEXT_PUBLIC_SITE_URL'] ?? 'http://localhost:3000';
    // Ready queue for review
    for (const c of creatives.slice(0, 3)) {
      await db.pin.create({
        data: {
          projectId: proj.id,
          creativeId: c.id,
          articleId: article.id,
          boardId: boards[Math.floor(Math.random() * boards.length)]?.id,
          destinationUrl: `${siteBase}/article/${article.slug}`,
          title: c.headline,
          description: full?.seoDescription ?? c.subtitle,
          altText: `${c.headline} — BudgetTrellis saving money pin`,
          status: 'READY',
        },
      });
    }
    // Scheduled for today
    const sched = creatives[3];
    if (sched) {
      await db.pin.create({
        data: {
          projectId: proj.id,
          creativeId: sched.id,
          articleId: article.id,
          boardId: boards[0]?.id,
          destinationUrl: `${siteBase}/article/${article.slug}`,
          title: sched.headline,
          description: full?.seoDescription ?? sched.subtitle,
          altText: `${sched.headline} — BudgetTrellis pin`,
          status: 'SCHEDULED',
          scheduledFor: hoursFromNow(3),
        },
      });
    }
    // Historical published pins with demo analytics
    for (const c of creatives.slice(4, 6)) {
      const pin = await db.pin.create({
        data: {
          projectId: proj.id,
          creativeId: c.id,
          articleId: article.id,
          boardId: boards[1]?.id,
          destinationUrl: `${siteBase}/article/${article.slug}`,
          title: c.headline,
          description: full?.seoDescription ?? c.subtitle,
          altText: `${c.headline} — BudgetTrellis pin`,
          status: 'PUBLISHED',
          publishedAt: daysAgo(5),
        },
      });
      for (let d = 4; d >= 0; d--) {
        const impressions = 800 + Math.floor(Math.random() * 2500);
        await db.pinAnalyticsDaily.create({
          data: {
            pinId: pin.id,
            isDemo: true,
            date: daysAgoDate(d),
            impressions,
            saves: Math.floor(impressions * (0.008 + Math.random() * 0.012)),
            pinClicks: Math.floor(impressions * (0.004 + Math.random() * 0.006)),
            outboundClicks: Math.floor(impressions * (0.002 + Math.random() * 0.004)),
          },
        });
      }
    }
    console.log(`  creatives: ${creatives.length}, pins queued/published`);
  }

  // --- Demo experiment -----------------------------------------------------------
  if ((await db.experiment.count({ where: { projectId: proj.id } })) === 0) {
    await db.experiment.create({
      data: {
        projectId: proj.id,
        name: 'calculator-vs-checklist',
        hypothesis:
          'Calculator creatives earn a higher save rate than checklist creatives for goal-based articles.',
        dimension: 'creative_family',
        metric: 'save_rate',
        status: 'RUNNING',
      },
    });
  }

  // --- Demo analytics & revenue (CLEARLY FLAGGED) ---------------------------------
  if ((await db.analyticsDaily.count({ where: { projectId: proj.id, source: 'GA4' } })) === 0) {
    for (let d = 29; d >= 0; d--) {
      const sessions = 180 + Math.floor(Math.random() * 320);
      await db.analyticsDaily.create({
        data: {
          projectId: proj.id,
          date: daysAgoDate(d),
          source: 'GA4',
          isDemo: true,
          sessions,
          users: Math.round(sessions * 0.86),
          pageviews: Math.round(sessions * 1.4),
        },
      });
    }
    for (let d = 29; d >= 0; d--) {
      const pageviews = 250 + Math.floor(Math.random() * 450);
      await db.revenueDaily.create({
        data: {
          projectId: proj.id,
          date: daysAgoDate(d),
          provider: 'manual',
          revenueCents: Math.round(pageviews * (0.8 + Math.random() * 1.6)),
          pageviews,
          sessions: Math.round(pageviews * 0.7),
          isDemo: true,
        },
      });
    }
    await db.analyticsImport.create({
      data: {
        projectId: proj.id,
        filename: '(seed demo data)',
        source: 'GA4',
        rowsTotal: 30,
        rowsImported: 30,
        status: 'COMPLETED',
        columnMap: {},
        errors: [],
      },
    });
    console.log('  demo analytics + revenue (isDemo=true) for 30 days');
  }

  await db.auditLog.create({
    data: { userId: user.id, action: 'seed', entityType: 'project', entityId: proj.id },
  });

  const counts = {
    topics: await db.topic.count({ where: { projectId: proj.id } }),
    articles: await db.article.count({ where: { projectId: proj.id } }),
    creatives: await db.creative.count({ where: { projectId: proj.id } }),
    pins: await db.pin.count({ where: { projectId: proj.id } }),
  };
  console.log(`Seed complete: ${JSON.stringify(counts)}`);
  console.log(`Admin login: ${adminEmail} (password from ADMIN_PASSWORD env)`);
}

function daysAgo(n: number): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d;
}

function daysAgoDate(n: number): Date {
  const d = daysAgo(n);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function hoursFromNow(n: number): Date {
  return new Date(Date.now() + n * 3600_000);
}

main()
  .then(() => db.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await db.$disconnect();
    process.exit(1);
  });
