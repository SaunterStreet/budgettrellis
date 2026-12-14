import { describe, expect, it } from 'vitest';
import type { ProjectConfig } from '@budgettrellis/config';
import {
  PLACEHOLDER_PATTERNS,
  claimStillPresent,
  classifyQaCheck,
  extractProtectedNumbers,
  findBlockForClaim,
  findBlocksMatching,
  introducesNewExternalUrl,
  isAllowedInternalLink,
  containsUnsafeMarkup,
  numberPresentInText,
  qaRepairPatchSchema,
  recomputeExampleChecks,
  relevelHeadings,
  stripInvalidLinksFromBlocks,
  validateQaRepairPatch,
} from './repair';
import type { Block } from './blocks';
import { buildQaRepairPrompt } from './prompts';

/**
 * QA Repair Loop pure logic: taxonomy, patch schema, patch validation
 * (safety + protected values), claim-content matching, deterministic
 * repairs, and the versioned prompt.
 */

const paragraph = (text: string): Block => ({ type: 'paragraph', text });

const ARTICLE: Block[] = [
  { type: 'heading', level: 2, text: 'How to Save $5,000 in a Year' },
  paragraph(
    'A $5,000 goal breaks down to about $416.67 per month, $192.31 per biweekly paycheck, or $96.15 per week.',
  ),
  paragraph('Many savers prefer accounts that earn interest—compare options before picking one.'),
  {
    type: 'example',
    title: 'Monthly breakdown',
    body: 'Saving $5,000 over 12 months means setting aside a fixed amount each month.',
    check: {
      kind: 'savings-goal',
      inputs: { goalDollars: 5000, months: 12 },
      expect: { monthlyDollars: 416.67 },
    },
  },
];

const PROTECTED = extractProtectedNumbers(ARTICLE);

describe('issue taxonomy', () => {
  it('classifies the source-required claim check as SOURCE_REQUIRED and AI-repairable', () => {
    const cls = classifyQaCheck('claims-sourced');
    expect(cls.category).toBe('SOURCE_REQUIRED');
    expect(cls.aiRepairable).toBe(true);
    expect(cls.sourceRequired).toBe(true);
  });

  it('classifies deterministic checks as non-AI', () => {
    for (const id of ['calculations', 'internal-links', 'heading-hierarchy', 'slug-valid']) {
      const cls = classifyQaCheck(id);
      expect(cls.category).toBe('DETERMINISTIC_REPAIR');
      expect(cls.aiRepairable).toBe(false);
    }
  });

  it('classifies editorial checks as safe AI repairs', () => {
    for (const id of [
      'placeholder-text',
      'generation-artifacts',
      'duplicate-headings',
      'image-alt',
      'description-present',
    ]) {
      expect(classifyQaCheck(id).aiRepairable).toBe(true);
    }
  });

  it('fails safe to HUMAN_ONLY for unknown check ids', () => {
    const cls = classifyQaCheck('some-new-check');
    expect(cls.category).toBe('HUMAN_ONLY');
    expect(cls.aiRepairable).toBe(false);
  });
});

describe('patch schema', () => {
  it('accepts a well-formed paragraph text patch', () => {
    const parsed = qaRepairPatchSchema.safeParse({
      operation: 'replace_paragraph_text',
      targetBlockIndex: 2,
      text: 'If you want your savings to earn interest, compare savings account options before choosing one.',
      reason: 'Removed the unsupported population-level claim.',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects malformed patches (unknown operation, missing reason)', () => {
    expect(qaRepairPatchSchema.safeParse({ operation: 'delete_article' }).success).toBe(false);
    expect(
      qaRepairPatchSchema.safeParse({
        operation: 'replace_paragraph_text',
        targetBlockIndex: 0,
        text: 'x'.repeat(40),
      }).success,
    ).toBe(false);
  });

  it('has no operation that can touch publication or approval state', () => {
    // The allowed operations are exactly the five editing ops — nothing else
    // validates, by construction of the discriminated union.
    const ops = qaRepairPatchSchema.options.map((o) => o.shape['operation'].value);
    expect(ops.sort()).toEqual([
      'replace_block',
      'replace_excerpt',
      'replace_heading_text',
      'replace_paragraph_text',
      'replace_seo_description',
    ]);
  });
});

describe('patch validation', () => {
  const ctx = { blocks: ARTICLE, protectedNumbers: PROTECTED };

  it('accepts a neutralizing rewrite of the claim paragraph', () => {
    const result = validateQaRepairPatch(
      {
        operation: 'replace_paragraph_text',
        targetBlockIndex: 2,
        text: 'If you want your savings to earn interest, compare savings account options before choosing one.',
        reason: 'Neutralized unsupported population claim.',
      },
      ctx,
    );
    expect(result.ok).toBe(true);
  });

  it('rejects a wrong block id', () => {
    const result = validateQaRepairPatch(
      {
        operation: 'replace_paragraph_text',
        targetBlockIndex: 99,
        text: 'x'.repeat(40),
        reason: 'r',
      },
      ctx,
    );
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toContain('does not exist');
  });

  it('rejects patches against deterministic example blocks', () => {
    const result = validateQaRepairPatch(
      {
        operation: 'replace_block',
        targetBlockIndex: 3,
        replacement: { ...ARTICLE[3]! },
        reason: 'r',
      },
      ctx,
    );
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toContain('deterministic');
  });

  it('rejects a block type change', () => {
    const result = validateQaRepairPatch(
      {
        operation: 'replace_block',
        targetBlockIndex: 2,
        replacement: { type: 'list', ordered: false, items: ['a', 'b'] },
        reason: 'r',
      },
      ctx,
    );
    expect(result.ok).toBe(false);
  });

  it('rejects raw HTML and script content', () => {
    const result = validateQaRepairPatch(
      {
        operation: 'replace_paragraph_text',
        targetBlockIndex: 2,
        text: 'Nice paragraph <script>alert(1)</script> with html <b>bold</b> content here.',
        reason: 'r',
      },
      ctx,
    );
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toContain('markup');
  });

  it('rejects a fabricated external source URL', () => {
    const result = validateQaRepairPatch(
      {
        operation: 'replace_paragraph_text',
        targetBlockIndex: 2,
        text: 'Savers prefer high-yield accounts according to https://studies.example.com/report.',
        reason: 'r',
      },
      ctx,
    );
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toContain('link/URL');
  });

  it('rejects a newly invented internal link', () => {
    const result = validateQaRepairPatch(
      {
        operation: 'replace_paragraph_text',
        targetBlockIndex: 2,
        text: 'Compare [savings accounts](/article/how-to-open-a-savings-account) before choosing one for your money.',
        reason: 'r',
      },
      ctx,
    );
    expect(result.ok).toBe(false);
  });

  it('rejects removing a protected financial value from the target text', () => {
    const result = validateQaRepairPatch(
      {
        operation: 'replace_paragraph_text',
        targetBlockIndex: 1,
        text: 'A $5,000 goal breaks down into monthly pieces you can automate each payday without thinking.',
        reason: 'r',
      },
      ctx,
    );
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toContain('protected');
  });

  it('accepts keeping the protected values in the target text', () => {
    const result = validateQaRepairPatch(
      {
        operation: 'replace_paragraph_text',
        targetBlockIndex: 1,
        text: 'A $5,000 goal breaks down to about $416.67 per month, $192.31 per biweekly paycheck, or $96.15 per week — pick the cadence that matches your pay schedule.',
        reason: 'Clarified cadence wording.',
      },
      ctx,
    );
    expect(result.ok).toBe(true);
  });

  it('rejects changing an image source when patching alt text', () => {
    const blocks: Block[] = [{ type: 'image', src: '/media/photo.jpg', alt: 'x' }];
    const result = validateQaRepairPatch(
      {
        operation: 'replace_block',
        targetBlockIndex: 0,
        replacement: {
          type: 'image',
          src: 'https://evil.example/pic.png',
          alt: 'A person saving money',
        },
        reason: 'r',
      },
      { blocks, protectedNumbers: [] },
    );
    expect(result.ok).toBe(false);
  });

  it('rejects heading level changes', () => {
    const blocks: Block[] = [{ type: 'heading', level: 2, text: 'Budget basics' }];
    const result = validateQaRepairPatch(
      {
        operation: 'replace_block',
        targetBlockIndex: 0,
        replacement: { type: 'heading', level: 3, text: 'Budget basics' },
        reason: 'r',
      },
      { blocks, protectedNumbers: [] },
    );
    expect(result.ok).toBe(false);
  });
});

describe('protected values', () => {
  it('derives protected numbers from example checks and calculated claims', () => {
    expect(PROTECTED).toContain(416.67);
    expect(PROTECTED).toContain(5000);
    const withClaim = extractProtectedNumbers(ARTICLE, ['$1,200 over two years']);
    expect(withClaim).toContain(1200);
  });

  it('detects numbers with word boundaries and comma variants', () => {
    expect(numberPresentInText(416.67, 'about $416.67 per month')).toBe(true);
    expect(numberPresentInText(416.67, 'about $416.675 per month')).toBe(false);
    expect(numberPresentInText(5000, 'a $5,000 goal')).toBe(true);
    expect(numberPresentInText(416.67, 'the value 416.67 applies')).toBe(true);
    expect(numberPresentInText(96.15, 'no match here')).toBe(false);
  });
});

describe('claim ↔ content matching', () => {
  it('finds the block a claim came from', () => {
    const idx = findBlockForClaim('Many savers prefer accounts that earn interest', ARTICLE);
    expect(idx).toBe(2);
  });

  it('reports a claim present while its text remains', () => {
    expect(claimStillPresent('Many savers prefer accounts that earn interest', ARTICLE)).toBe(true);
  });

  it('reports a claim removed once the wording no longer matches', () => {
    const repaired = ARTICLE.map((b, i) =>
      i === 2
        ? paragraph(
            'If you want your savings to earn interest, compare savings account options before choosing one.',
          )
        : b,
    );
    expect(claimStillPresent('Many savers prefer accounts that earn interest', repaired)).toBe(
      false,
    );
  });

  it('keeps a claim present when a sentence still substantially contains it', () => {
    expect(claimStillPresent('compare options before picking one', ARTICLE)).toBe(true);
  });
});

describe('deterministic repairs', () => {
  it('strips invalid internal links while preserving anchor text', () => {
    const published = new Set(['how-to-budget']);
    const { blocks, changed } = stripInvalidLinksFromBlocks(
      [
        paragraph(
          'See [our guide](/article/does-not-exist), [budgeting](/article/how-to-budget) and [calculators](/calculators).',
        ),
      ],
      published,
    );
    expect(changed).toBe(true);
    expect(blocks[0]).toEqual(
      paragraph(
        'See our guide, [budgeting](/article/how-to-budget) and [calculators](/calculators).',
      ),
    );
  });

  it('recognizes the internal-link whitelist', () => {
    const published = new Set(['how-to-budget']);
    expect(isAllowedInternalLink('/calculators', published)).toBe(true);
    expect(isAllowedInternalLink('/article/how-to-budget', published)).toBe(true);
    expect(isAllowedInternalLink('/article/does-not-exist', published)).toBe(false);
    expect(isAllowedInternalLink('https://external.example', published)).toBe(false);
  });

  it('re-levels skipped heading hierarchy', () => {
    const { blocks, changed } = relevelHeadings([
      { type: 'heading', level: 2, text: 'A' },
      { type: 'heading', level: 4, text: 'B' } as unknown as Block,
    ]);
    expect(changed).toBe(true);
    expect(blocks[1]).toEqual({ type: 'heading', level: 3, text: 'B' });
  });

  it('recomputes example check expectations from inputs', () => {
    const wrong: Block[] = [
      {
        type: 'example',
        title: 't',
        body: 'b',
        check: {
          kind: 'savings-goal',
          inputs: { goalDollars: 5000, months: 12 },
          expect: { monthlyDollars: 999 },
        },
      },
    ];
    const { blocks, changed } = recomputeExampleChecks(wrong);
    expect(changed).toBe(true);
    expect(
      (blocks[0] as Extract<Block, { type: 'example' }>).check?.expect['monthlyDollars'],
    ).toBeCloseTo(416.67, 2);
  });

  it('locates placeholder blocks', () => {
    const idx = findBlocksMatching(
      [paragraph('normal'), paragraph('TODO: finish this section')],
      PLACEHOLDER_PATTERNS,
    );
    expect(idx).toEqual([1]);
  });
});

describe('text safety helpers', () => {
  it('flags markup and new URLs', () => {
    expect(containsUnsafeMarkup('<img src=x>')).toBe(true);
    expect(containsUnsafeMarkup('plain text only')).toBe(false);
    expect(introducesNewExternalUrl('see https://a.example/x', 'see')).toBe(true);
    expect(introducesNewExternalUrl('see https://a.example/x', 'see https://a.example/x')).toBe(
      false,
    );
  });
});

describe('qa-repair@v1 prompt', () => {
  const project = {
    brandName: 'BudgetTrellis',
    domain: 'budgettrellis.com',
    audience: 'us',
    tone: ['warm'],
  } as unknown as ProjectConfig;

  it('is versioned and carries the editor-not-author contract', () => {
    const req = buildQaRepairPrompt(project, {
      articleTitle: 'How to Save $5,000 in a Year',
      issueId: 'claims-sourced',
      issueMessage: '1 source-required claim(s) lack a URL',
      sourceRequired: true,
      targetKind: 'block',
      targetBlockIndex: 2,
      targetJson: JSON.stringify(ARTICLE[2]),
      previousHeading: 'How to Save $5,000 in a Year',
      protectedNumbers: PROTECTED,
      allowedOperations: ['replace_paragraph_text', 'replace_block'],
    });
    expect(req.promptVersion).toBe('qa-repair@v3');
    expect(req.task).toBe('qa.repair');
    expect(req.system).toContain('EDITOR, not a new author');
    expect(req.system).toContain('PREFER REMOVING the unsupported assertion');
    expect(req.system).toContain('NEVER invent a citation');
    expect(req.prompt).toContain('targetBlockIndex": 2');
    expect(req.prompt).toContain('416.67');
  });

  it('omits source-removal instructions for non-source issues', () => {
    const req = buildQaRepairPrompt(project, {
      articleTitle: 'T',
      issueId: 'placeholder-text',
      issueMessage: 'Placeholder text found',
      sourceRequired: false,
      targetKind: 'block',
      targetBlockIndex: 0,
      targetJson: '{}',
      protectedNumbers: [],
      allowedOperations: ['replace_paragraph_text'],
    });
    expect(req.system).not.toContain('PREFER REMOVING');
  });
});
