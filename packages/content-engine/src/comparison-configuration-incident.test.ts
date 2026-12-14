import { expect, it } from 'vitest';
import incident from './fixtures/development-plain21-comparison-configuration.json';
import { assembleSourceBrief } from './source-planning';
import { sourceInputRoleIssues } from './source-input-roles';
import { buildPlanningCatalog } from './plan-catalog';
import { compilePlanSelection, readContentPlan } from './content-plan';
import { project } from '@budgettrellis/config';
import type { BriefVariables } from './prompts';
import type { ReaderPromise } from './reader-promise';
import { generateBrief, type BriefOutput } from './index';
import type { TextGenerationProvider } from '@budgettrellis/ai';

const vars: BriefVariables = {
  readerPromise: incident.promise as ReaderPromise,
  topicTitle: incident.topic.title,
  primaryKeyword: incident.topic.primaryKeyword,
  secondaryKeywords: [],
  notes: incident.topic.notes,
  categoryName: 'Household',
  searchIntent: incident.topic.searchIntent,
  pinterestIntent: incident.topic.pinterestIntent,
  internalLinks: [],
  requireContentPackage: true,
  authoringVersion: 'article-skeleton@3',
};

it('the exact failed source still fails; an explicit reader-built configuration seals and rebuilds without a formula waiver', () => {
  const original = structuredClone(incident.response.data);
  const old = assembleSourceBrief(original, vars) as BriefOutput;
  expect(sourceInputRoleIssues(old, 'COMPARISON').join(' ')).toContain('formula');
  const configured = structuredClone(original);
  configured.centralSource.columns[2] = 'Formula-based Expense Spreadsheet';
  configured.centralSource.caption = configured.centralSource.columns.slice(1).join(' vs ');
  const brief = assembleSourceBrief(configured, vars) as BriefOutput;
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  expect(sourceInputRoleIssues(brief, 'COMPARISON')).toEqual([]);
  const context = {
    articleId: 'configuration-incident',
    projectId: 'fixture',
    topicId: 'topic',
    briefId: 'brief',
    topicTitle: incident.topic.title,
    brief,
    readerPromise: vars.readerPromise,
    internalLinks: [],
  };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  expect(readContentPlan(plan)).toEqual(plan);
  expect(plan.objects[0]!.block).toEqual(configured.centralSource);
  expect(configured.centralSource.rows).toEqual(original.centralSource.rows);
  expect(incident.response.data).toEqual(original);
});

it('the fresh source planner explicitly locates setup-dependent capabilities in the visible option heading', async () => {
  let prompt: { promptVersion?: string; prompt: string } | undefined;
  const data = structuredClone(incident.response.data);
  data.centralSource.columns[2] = 'Formula-based Expense Spreadsheet';
  data.centralSource.caption = data.centralSource.columns.slice(1).join(' vs ');
  const provider = {
    generateStructured: async (request: {
      task: string;
      promptVersion?: string;
      prompt: string;
    }) => {
      if (request.task === 'brief.generate') prompt = request;
      return {
        data: request.task === 'brief.source-review' ? { issue: null } : data,
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: request.promptVersion,
          timestamp: 'now',
        },
      };
    },
  } as unknown as TextGenerationProvider;
  await generateBrief(provider, project, vars);
  expect(prompt!.promptVersion).toBe('brief-source-design@24');
  expect(prompt!.prompt).toContain(
    'Stating reader-built formulas in a cell does not configure a generic spreadsheet heading',
  );
});
