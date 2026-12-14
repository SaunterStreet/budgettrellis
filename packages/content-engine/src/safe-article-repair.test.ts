import { expect, it } from 'vitest';
import fixture from './fixtures/production-article-safe-repair.json';
import { runQa } from './qa';
import { type Block, type ArticleClaim } from './blocks';
import { certifiedBiweeklyRepair, BIWEEKLY_PROVEN_STATEMENT } from './safe-claim-repair';
import {
  canonicalArticleLinks,
  constrainGeneratedLinks,
  allArticleLinks,
  mapArticleText,
} from './internal-links';
import { stripInvalidLinksFromBlocks, validateQaRepairPatch } from './repair';
const article = fixture.article;
const blocks = article.content.blocks as Block[];
const links = canonicalArticleLinks(fixture.linkableArticles);
const slugs = new Set(links.map((l) => l.slug));
function qa(bs: Block[], claims = article.sources as unknown as ArticleClaim[]) {
  return runQa(
    {
      ...article,
      blocks: bs,
      claims: claims.map((c) => ({
        claimType: c.claimType,
        claim: c.claim,
        url: c.url ?? undefined,
      })),
    },
    { existingSlugs: slugs, publishedSlugs: slugs, existingTitles: new Set(), otherExcerpts: [] },
  );
}
it('reproduces exact production blockers including previously missed FAQ link; repairs without changing the source fixture', () => {
  const original = JSON.stringify(fixture);
  const before = qa(blocks);
  expect(before.checks.filter((c) => !c.passed).map((c) => c.id)).toEqual([
    'internal-links',
    'claims-sourced',
  ]);
  expect(before.checks.find((c) => c.id === 'internal-links')?.message).toContain(
    '/article/fifty-thirty-twenty-budget',
  );
  const proof = certifiedBiweeklyRepair(blocks, article.sources)!;
  expect(proof).not.toBeNull();
  expect(proof.proof).toMatchObject({
    weeks: 52,
    intervalWeeks: 2,
    paychecks: 26,
    additionalPaychecks: 2,
  });
  const clean = stripInvalidLinksFromBlocks(proof.blocks, slugs);
  expect(allArticleLinks(clean.blocks)).toEqual([]);
  expect(JSON.stringify(clean.blocks)).toContain('monthly savings plan');
  expect(JSON.stringify(clean.blocks)).not.toContain('common pay cycle');
  const claims = [
    ...article.sources.filter((s) => s.id !== proof.sourceId),
    { claimType: 'CALCULATED_FACT', claim: proof.claim },
  ];
  expect(qa(clean.blocks, claims as ArticleClaim[]).passed).toBe(true);
  expect(JSON.stringify(fixture)).toBe(original);
  expect(certifiedBiweeklyRepair(clean.blocks, article.sources)).toBeNull();
});
it.each([
  'totally invented claim',
  'Most people save faster with this plan.',
  'Biweekly pay is common and 52 / 2 = 27.',
])('never converts arbitrary external claims: %s', (claim) => {
  const sources = article.sources.map((s) =>
    s.claimType === 'SOURCE_REQUIRED_FACT' ? { ...s, claim } : s,
  );
  expect(certifiedBiweeklyRepair(blocks, sources)).toBeNull();
  expect(
    qa(blocks, sources as unknown as ArticleClaim[]).checks.find((c) => c.id === 'claims-sourced')
      ?.passed,
  ).toBe(false);
});
it('refuses wrong math, contradictory cadence, missing proof and unrecognized mixed assertions', () => {
  const wrong = structuredClone(blocks);
  const example = wrong.find((b) => b.type === 'example');
  if (example?.type === 'example' && example.check) example.check.expect.monthlyDollars = 999;
  expect(certifiedBiweeklyRepair(wrong, article.sources)).toBeNull();
  const noTable = blocks.filter((b) => b.type !== 'table');
  expect(certifiedBiweeklyRepair(noTable, article.sources)).toBeNull();
  const mixed = mapArticleText(blocks, (t) =>
    t.replace(
      'one of the most common pay cycles',
      'the most common pay cycle according to invented research',
    ),
  );
  expect(certifiedBiweeklyRepair(mixed, article.sources)).toBeNull();
  expect(BIWEEKLY_PROVEN_STATEMENT).not.toMatch(/https?:|research|common/);
});
const targets = [
  { title: 'Build an emergency fund', slug: 'emergency-fund', status: 'PUBLISHED' },
  { title: 'Monthly savings plan', slug: 'monthly-savings-plan', status: 'QA' },
];
it.each([
  '/article/invented-plausible-plan',
  '/article/monthly-savings-plan',
  '/article/emergency-fund?x=1',
  '/article/emergency-fund/',
  '//evil.test',
  '/article/%65mergency-fund',
  '/article/emergency fund',
])('rejects noncanonical/unpublished paths: %s', (path) => {
  const b: Block[] = [{ type: 'paragraph', text: `Read [emergency fund](${path}).` }];
  expect(allArticleLinks(constrainGeneratedLinks(b, canonicalArticleLinks(targets)))).toEqual([]);
});
it('accepts canonical relevant titles, removes unrelated targets, self links and empty allowlist links', () => {
  const valid: Block[] = [
    { type: 'paragraph', text: 'Read [emergency fund](/article/emergency-fund).' },
  ];
  const allow = canonicalArticleLinks(targets);
  expect(constrainGeneratedLinks(valid, allow)).toEqual(valid);
  expect(constrainGeneratedLinks(valid, [])[0]).toEqual({
    type: 'paragraph',
    text: 'Read emergency fund.',
  });
  expect(canonicalArticleLinks(targets, 'emergency-fund')).toEqual([]);
  expect(
    allArticleLinks(
      constrainGeneratedLinks(
        [{ type: 'paragraph', text: 'Read [monthly savings plan](/article/emergency-fund).' }],
        allow,
      ),
    ),
  ).toEqual([]);
});
it('scans and repairs every editorial block field, preserves calculator/source IDs, and remains idempotent', () => {
  const bad = '[read](/article/missing)';
  const bs: Block[] = [
    { type: 'faq', items: [{ q: bad, a: bad }] },
    { type: 'example', title: bad, body: bad, result: bad },
    { type: 'table', columns: [bad], rows: [[bad]], caption: bad },
    { type: 'image', src: '/keep.png', alt: bad, caption: bad },
    { type: 'callout', variant: 'info', title: bad, text: bad },
  ];
  const clean = stripInvalidLinksFromBlocks(bs, new Set());
  expect(allArticleLinks(bs).length).toBeGreaterThan(8);
  expect(allArticleLinks(clean.blocks)).toEqual([]);
  expect(clean.blocks[3]).toMatchObject({ src: '/keep.png', alt: 'read' });
  expect(stripInvalidLinksFromBlocks(clean.blocks, new Set()).changed).toBe(false);
});
it('replacement/field AI repairs cannot add internal links or fabricated citations', () => {
  const bs: Block[] = [{ type: 'callout', variant: 'info', text: 'Existing neutral text.' }];
  for (const text of ['Read [plan](/article/invented).', 'Research https://fake.test proves it.']) {
    expect(
      validateQaRepairPatch(
        {
          operation: 'replace_block',
          targetBlockIndex: 0,
          replacement: { ...bs[0], text },
          reason: 'fix',
        },
        { blocks: bs, protectedNumbers: [] },
      ).ok,
    ).toBe(false);
  }
});

import { generateArticle, generateBrief } from './index';
import { project } from '@budgettrellis/config';
import type { TextGenerationProvider } from '@budgettrellis/ai';
it('initial generation and briefs cannot retain invented links, without regeneration', async () => {
  let calls = 0;
  const raw = {
    ...article,
    blocks,
    claims: article.sources.map((s) => ({ claimType: s.claimType, claim: s.claim })),
  };
  const provider: TextGenerationProvider = {
    name: 'fixture',
    configured: true,
    generateText: async () => {
      throw new Error('not used');
    },
    generateStructured: async <T>() => {
      calls++;
      return {
        data: raw as T,
        meta: {
          provider: 'fixture',
          model: 'offline',
          promptVersion: 'test',
          timestamp: '2026-09-28',
        },
      };
    },
  };
  const topic = {
    topicTitle: article.title,
    categoryName: 'Saving',
    primaryKeyword: 'savings',
    secondaryKeywords: [],
    searchIntent: 'informational',
    pinterestIntent: 'save',
  };
  const result = await generateArticle(provider, project, {
    topic,
    brief: { angle: 'A useful plan', outline: [], keywords: [], wordTarget: 900, claims: [] },
    existingSlugs: new Set(),
    internalLinks: [],
  });
  expect(allArticleLinks(result.article.blocks)).toEqual([]);
  expect(calls).toBe(1);
  const briefProvider: TextGenerationProvider = {
    ...provider,
    generateStructured: async <T>() => ({
      data: {
        angle: 'An actionable plan',
        outline: [
          {
            heading: 'Savings',
            points: ['Read [missing](/article/made-up).'],
            blockTypes: ['paragraph'],
          },
        ],
        keywords: [],
        wordTarget: 900,
        claims: [],
      } as T,
      meta: {
        provider: 'fixture',
        model: 'offline',
        promptVersion: 'test',
        timestamp: '2026-09-28',
      },
    }),
  };
  const brief = await generateBrief(briefProvider, project, { ...topic, internalLinks: [] });
  expect(brief.brief.outline[0]?.points).toEqual(['Read missing.']);
});
it('rejects contradictory cadence evidence and self links at QA time', () => {
  const conflicting = structuredClone(blocks);
  const table = conflicting.find((b) => b.type === 'table' && b.columns[0] === 'Cadence');
  if (table?.type === 'table') table.rows.push(['Biweekly', '27', '$1', 'wrong']);
  expect(certifiedBiweeklyRepair(conflicting, article.sources)).toBeNull();
  const self = qa([{ type: 'paragraph', text: `[this article](/article/${article.slug})` }]);
  expect(self.checks.find((c) => c.id === 'internal-links')?.passed).toBe(false);
});
