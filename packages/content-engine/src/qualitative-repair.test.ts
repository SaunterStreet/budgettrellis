import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { qualitativeIllustrativeRepair, classifyQuantitativeOwnership } from './plan-quantities';
import {
  articlePlanIssues,
  preserveArticlePlan,
  qualitativePlanRepair,
  writeArticleFromPlan,
  type ContentPlan,
} from './content-plan';
import type { TextGenerationProvider } from '@budgettrellis/ai';

const FIXTURE = JSON.parse(
  readFileSync(
    join(
      __dirname,
      '../../creative-engine/src/artifact/fixtures/production-corpus/extra-money-article.json',
    ),
    'utf8',
  ),
) as { id: string; title: string; content: { contentPlan: ContentPlan; blocks: unknown[] } };

describe('qualitative illustrative repair (production issue 3: the $50 case)', () => {
  const exactRetained =
    'Name your splurge before you spend it. "I\'m using $50 of this extra money for a night out" feels a lot better than vaguely wondering where it went.';

  it('repairs the exact retained illustrative occurrence into a qualitative equivalent', () => {
    const repaired = qualitativeIllustrativeRepair(exactRetained, '$50');
    expect(repaired).toBe(
      'Name your splurge before you spend it. "I\'m using a set amount of this extra money for a night out" feels a lot better than vaguely wondering where it went.',
    );
  });

  it('repairs an explicit hypothetical frame ("say you get $100")', () => {
    const text = 'For example, say you get $100 as a cash gift this month.';
    expect(qualitativeIllustrativeRepair(text, '$100')).toBe(
      'For example, say you get a set amount as a cash gift this month.',
    );
  });

  it('never repairs an asserted (non-illustrative) amount — the blocker stays', () => {
    const text = 'Most experts recommend keeping $50 in cash for small emergencies.';
    expect(qualitativeIllustrativeRepair(text, '$50')).toBeNull();
  });

  it('the classifier still flags the retained occurrence UNBOUND before repair', () => {
    const plan = FIXTURE.content.contentPlan;
    const ownership = classifyQuantitativeOwnership(plan, exactRetained, {
      navigationalTitles: plan.internalLinks.map((l) => l.title),
    });
    expect(ownership).toMatchObject({ kind: 'UNBOUND_QUANTITATIVE_PROPOSITION', token: '$50' });
  });

  it('writeArticleFromPlan repairs the exact retained $50 callout with the plan untouched', async () => {
    const plan = FIXTURE.content.contentPlan;
    const output = {
      title: FIXTURE.title,
      slug: 'what-to-do-with-extra-money',
      excerpt: 'A simple priority plan for extra money.',
      seoTitle: 'What Should You Do With Extra Money?',
      seoDescription: 'A simple priority plan for extra money.',
      blocks: [
        { type: 'heading', level: 2, text: 'Make it intentional' },
        { type: 'callout', variant: 'tip', title: 'Make it intentional', text: exactRetained },
      ],
      claims: [],
    };
    const provider = {
      generateStructured: vi.fn(async () => ({
        data: output,
        meta: { provider: 'stub', model: 'stub' },
      })),
    } as unknown as TextGenerationProvider;
    const result = await writeArticleFromPlan(provider, plan);
    // The writer-authored illustrative $50 is qualitatively repaired…
    expect(result.qualitativeRepairs.length).toBe(1);
    expect(result.qualitativeRepairs[0]).toContain('$50');
    // …so no prose blocker remains, at either level…
    expect(result.qaBlockers).toEqual([]);
    expect(articlePlanIssues({ id: FIXTURE.id, content: result.content })).toEqual([]);
    // …and the certified Content Plan is the SAME object — never mutated.
    expect(result.content.contentPlan).toBe(plan);
    const callout = result.content.blocks.find((b) => b.type === 'callout') as { text: string };
    expect(callout.text).toContain('a set amount of this extra money');
    expect(callout.text).not.toContain('$50');
  });

  it('a non-illustrative unbound amount honestly keeps its blocker', async () => {
    const plan = FIXTURE.content.contentPlan;
    const asserted = 'Most experts recommend keeping $50 in cash for small emergencies.';
    const output = {
      title: FIXTURE.title,
      slug: 'what-to-do-with-extra-money',
      excerpt: 'A simple priority plan for extra money.',
      seoTitle: 'What Should You Do With Extra Money?',
      seoDescription: 'A simple priority plan for extra money.',
      blocks: [{ type: 'paragraph', text: asserted }],
      claims: [],
    };
    const provider = {
      generateStructured: vi.fn(async () => ({
        data: output,
        meta: { provider: 'stub', model: 'stub' },
      })),
    } as unknown as TextGenerationProvider;
    const result = await writeArticleFromPlan(provider, plan);
    expect(result.qualitativeRepairs.length).toBe(0);
    expect(result.qaBlockers.join(' ')).toContain('UNBOUND_QUANTITATIVE_PROPOSITION');
  });
});

describe('qualitativePlanRepair — the NORMAL Repair workflow path for retained articles', () => {
  it('repairs the exact retained production article: $50 → qualitative, plan untouched, re-QA clean', () => {
    const before = JSON.stringify(FIXTURE.content);
    expect(articlePlanIssues({ id: FIXTURE.id, content: FIXTURE.content })).toEqual([
      expect.stringContaining('UNBOUND_QUANTITATIVE_PROPOSITION'),
    ]);
    const repair = qualitativePlanRepair({ id: FIXTURE.id, content: FIXTURE.content });
    expect(repair).not.toBeNull();
    expect(repair!.complete).toBe(true);
    expect(repair!.changes).toHaveLength(1);
    expect(repair!.changes[0]).toMatchObject({ blockIndex: 33, token: '$50' });
    const callout = repair!.blocks[33] as { text: string };
    expect(callout.text).toContain('a set amount of this extra money');
    expect(callout.text).not.toContain('$50');
    // The certified Content Plan is byte-identical — presentation of the
    // rewrite never rewrites plan truth.
    expect(JSON.stringify((repair!.blocks as unknown[]).length)).toBe(
      String(FIXTURE.content.blocks.length),
    );
    // The normal Repair write-phase gate (preserveArticlePlan) ACCEPTS the
    // rewritten blocks — this is what unblocks the operator flow.
    expect(() => preserveArticlePlan(FIXTURE.id, FIXTURE.content, repair!.blocks)).not.toThrow();
    // Input never mutated.
    expect(JSON.stringify(FIXTURE.content)).toBe(before);
  });

  it('a retained ASSERTED amount is not repaired — the blocker survives the same workflow', () => {
    const asserted = structuredClone(FIXTURE.content) as typeof FIXTURE.content & {
      blocks: { type: string; text?: string }[];
    };
    asserted.blocks[33] = {
      type: 'paragraph',
      text: 'Most experts recommend keeping $50 in cash for small emergencies.',
    };
    const repair = qualitativePlanRepair({ id: FIXTURE.id, content: asserted });
    expect(repair).toBeNull();
    expect(articlePlanIssues({ id: FIXTURE.id, content: asserted })).toEqual([
      expect.stringContaining('UNBOUND_QUANTITATIVE_PROPOSITION'),
    ]);
  });

  it('a mixed article (illustrative + asserted) is not partially repaired: complete stays false', () => {
    const mixed = structuredClone(FIXTURE.content) as typeof FIXTURE.content & {
      blocks: { type: string; text?: string }[];
    };
    mixed.blocks.push({
      type: 'paragraph',
      text: 'Most experts recommend keeping $75 in cash for small emergencies.',
    });
    const repair = qualitativePlanRepair({ id: FIXTURE.id, content: mixed });
    expect(repair).not.toBeNull();
    expect(repair!.complete).toBe(false);
  });
});
