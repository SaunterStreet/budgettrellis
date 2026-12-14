import { expect, it } from 'vitest';
import incident from './fixtures/development-plain30-phase-context.json';
import { readContentPlan } from './content-plan';
import { reviewFreshSourceUtility } from './source-utility-review';
import type { BriefVariables } from './prompts';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
it('named-member rejection is bound to literal source and cannot rewrite the source or forge evidence', async () => {
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@32';
  const b = brief.contentPackage!.centralSource!.block;
  if (b.type !== 'list') throw Error('fixture');
  const quote = b.items[4]!; // Exact retained order-confirmation/packing-slip member.
  const vars: BriefVariables = {
    readerPromise: old.readerPromise,
    authoringVersion: 'article-skeleton@3' as const,
    requireContentPackage: true,
    topicTitle: old.topicTitle,
    categoryName: 'Budgeting',
    searchIntent: 'informational',
    pinterestIntent: 'PINTEREST_ORIENTED',
    primaryKeyword: old.topicTitle,
    secondaryKeywords: [],
    internalLinks: [],
  };
  const requests: TextGenerationRequest[] = [];
  const api = (literal: string) =>
    ({
      name: 'fixture',
      configured: true,
      generateStructured: async (r: TextGenerationRequest) => {
        requests.push(r);
        return {
          data: {
            issue: {
              kind: 'UNSUPPORTED_PROPERTY',
              quote: literal,
              reason:
                'This member does not establish that the adjacent document is a receipt promised by the original title.',
            },
          },
          meta: {
            provider: 'fixture',
            model: 'fixture',
            promptVersion: r.promptVersion,
            timestamp: 'now',
          },
        };
      },
    }) as TextGenerationProvider;
  const before = JSON.stringify(brief);
  const result = await reviewFreshSourceUtility(api(quote), brief, vars);
  expect(result.issues.join(' ')).toContain(quote);
  expect(requests).toHaveLength(1);
  expect(requests[0]!.promptVersion).toBe('source-utility-review@18');
  expect(JSON.stringify(brief)).toBe(before);
  await expect(
    reviewFreshSourceUtility(api('FORGED FOREIGN DOCUMENT MEMBER'), brief, vars),
  ).rejects.toThrow('binding');
  expect(JSON.stringify(brief)).toBe(before);
});

it('a literal supporting-task recap receives one bounded rejection without editing the valid primary object', async () => {
  const { default: incident } = await import('./fixtures/development-plain31-thin-support.json');
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@32';
  const support = brief.contentPackage!.secondarySources![0]!.block;
  if (support.type !== 'table') throw Error('fixture');
  const quote = support.rows[0]![1]!,
    before = JSON.stringify(brief);
  let calls = 0;
  const api = {
    name: 'fixture',
    configured: true,
    generateStructured: async (r: TextGenerationRequest) => {
      calls++;
      return {
        data: {
          issue: {
            kind: 'INSUFFICIENT_SUPPORT',
            quote,
            reason:
              'This supporting row repeats the original filing task without additional source-specific contents or use material.',
          },
        },
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: r.promptVersion,
          timestamp: 'now',
        },
      };
    },
  } as TextGenerationProvider;
  const result = await reviewFreshSourceUtility(api, brief, {
    readerPromise: old.readerPromise,
    authoringVersion: 'article-skeleton@3',
    requireContentPackage: true,
    topicTitle: old.topicTitle,
    categoryName: 'Budgeting',
    searchIntent: 'informational',
    pinterestIntent: 'PINTEREST_ORIENTED',
    primaryKeyword: old.topicTitle,
    secondaryKeywords: [],
    internalLinks: [],
  });
  expect(result.issues.join(' ')).toContain('INSUFFICIENT_SUPPORT');
  expect(calls).toBe(1);
  expect(JSON.stringify(brief)).toBe(before);
});
