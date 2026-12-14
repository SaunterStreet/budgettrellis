import { expect, it } from 'vitest';
import { designCases } from '../../../content-engine/src/fixtures/designed-package';
import { extractVisualArtifacts } from './model';
import { packageInformationDesignIssues } from './package-presentation';
import type { RenderQaReport } from '../renderer';
const report = (region: string, lines: number, width: number, height = 180) =>
  ({
    fontFit: [{ region, lines, width, text: 100, fontPx: 44, attempts: 1, passed: true, height }],
  }) as unknown as RenderQaReport;
it('fit alone does not accept a dense narrow category panel; a wider presentation may pass', () => {
  const a = extractVisualArtifacts(designCases.categories().article)[0]!;
  expect(packageInformationDesignIssues(a, report('category0', 3, 370))).toEqual([
    'feed-reading-density',
  ]);
  expect(packageInformationDesignIssues(a, report('category0', 2, 800, 90))).toEqual([
    'feed-reading-density',
  ]);
  expect(packageInformationDesignIssues(a, report('category0', 1, 800))).toEqual([]);
  expect(packageInformationDesignIssues(a, report('category0', 2, 800))).toEqual([
    'feed-reading-density',
  ]);
  a.payload.articleWriting = 'WHOLE_ARTICLE';
  expect(packageInformationDesignIssues(a, report('category0', 2, 800))).toEqual([]);
  a.payload.items = Array.from({ length: 12 }, () => a.payload.items![0]!);
  expect(packageInformationDesignIssues(a, report('category0', 2, 800))).toEqual([
    'feed-reading-density',
  ]);
});
it('ordered action cards must be readable at a glance, even when all lines fit', () => {
  const a = extractVisualArtifacts(designCases.steps().article)[0]!;
  expect(packageInformationDesignIssues(a, report('step0', 3, 740))).toEqual([
    'feed-reading-density',
  ]);
  expect(packageInformationDesignIssues(a, report('step0', 2, 740))).toEqual([]);
});
it('meaning definitions cannot become dense narrow paragraphs', () => {
  const a = extractVisualArtifacts(designCases.reference().article)[0]!;
  expect(packageInformationDesignIssues(a, report('detail0', 4, 370))).toEqual([
    'feed-reading-density',
  ]);
  expect(packageInformationDesignIssues(a, report('detail0', 2, 800))).toEqual([]);
});
it('old reports and legacy artifacts retain their historical policy', () => {
  const a = extractVisualArtifacts(designCases.categories().article)[0]!;
  delete a.payload.sourceDesign;
  expect(packageInformationDesignIssues(a, report('category0', 8, 370))).toEqual([]);
});
