import { describe, expect, it } from 'vitest';
import { articlePlanIssues, type ContentPlan } from './content-plan';
import sinking from '../../creative-engine/src/artifact/fixtures/production-sinkingfund-plan.json';

type Article = {
  id: string;
  title: string;
  content: { contentPlan: ContentPlan; blocks: unknown[] };
};
const article = sinking as unknown as Article;

describe('quantitative binding: the exact sinking-fund production regression', () => {
  it('the retained article with compound rounded+ratio paragraphs and a summary table now binds fully', () => {
    expect(articlePlanIssues(article)).toEqual([]);
  });

  it('every flagged value maps to a canonical calculation or a certified rounding of one', () => {
    // blocks 34/37 (compound fact paragraphs) and 57 (summary table) must be
    // present and are covered by articlePlanIssues above; assert the exact
    // blocks still exist so the fixture stays the production shape.
    const blocks = article.content.blocks as Record<string, unknown>[];
    expect(String(blocks[34]!.text)).toContain('$120');
    expect(String(blocks[34]!.text)).toContain('10%');
    expect(String(blocks[37]!.text)).toContain('$416.67');
    expect(String(blocks[37]!.text)).toContain('8.33%');
    expect(blocks[57]).toMatchObject({ type: 'table' });
  });

  it('a tampered table cell is rejected, not whitelisted', () => {
    const mutated = structuredClone(article);
    const table = mutated.content.blocks[57] as unknown as { rows: string[][] };
    table.rows[0]![3] = '$999';
    expect(articlePlanIssues(mutated).join(' ')).toContain(
      'does not restate a verified calculation',
    );
  });

  it('a table row restating an UNVERIFIED calculation is rejected', () => {
    const mutated = structuredClone(article);
    const table = mutated.content.blocks[57] as unknown as { rows: string[][] };
    table.rows.push(['Made up', '$100', '5', '$20']);
    expect(articlePlanIssues(mutated).join(' ')).toContain(
      'does not restate a verified calculation',
    );
  });

  it('a table row whose monthly cell rounds differently than whole-dollar is rejected', () => {
    const mutated = structuredClone(article);
    const table = mutated.content.blocks[57] as unknown as { rows: string[][] };
    // $416.67 -> $417 is certified; $416 is not (rounds to 417).
    table.rows[2]![3] = '$416';
    expect(articlePlanIssues(mutated).join(' ')).toContain(
      'does not restate a verified calculation',
    );
  });

  it('a digit-bearing row label is rejected', () => {
    const mutated = structuredClone(article);
    const table = mutated.content.blocks[57] as unknown as { rows: string[][] };
    table.rows[0]![0] = '2 car repairs';
    expect(articlePlanIssues(mutated).join(' ')).toContain('label carries a quantity');
  });

  it('a paragraph merely NEAR a canonical amount (conflicting restatement) stays blocked', () => {
    const mutated = structuredClone(article);
    const blocks = mutated.content.blocks as unknown as Record<string, unknown>[];
    blocks.push({
      type: 'paragraph',
      text: 'A typical goal is about $450 per month for most savers.',
    });
    expect(articlePlanIssues(mutated).join(' ')).toMatch(
      /Prose asserts|UNBOUND_QUANTITATIVE_PROPOSITION|CANONICAL_CALCULATION_CONFLICT/,
    );
  });
});
