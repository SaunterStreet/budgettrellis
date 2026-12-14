/** Visible source copy, rather than hidden artifact metadata, must carry a
 * future package's reference meanings and period labels. Historical renders
 * retain their original contracts; this never changes canonical members. */
import { readContentPlan } from '../../../content-engine/src/content-plan';
import { sealedArtifactUtility } from './package-role';
import type { ArtifactArticle, VisualArtifact } from './model';
import type { RenderQaReport } from '../renderer';
import { packagePurposeVisible } from './package-purpose';
const normalized = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Actual browser line boxes distinguish fit from fast comprehension. The
 * complete source stays untouched; a dense attempt can try a wider grammar.
 * This is a bounded information-design check, not human approval. */
export function packageInformationDesignIssues(
  artifact: VisualArtifact,
  report: RenderQaReport,
): string[] {
  if (artifact.payload.sourceDesign !== 'PACKAGE') return [];
  const fits = report.fontFit ?? [];
  const crowded = fits.filter((f) => {
    if (!f.passed || f.lines === undefined) return false;
    if (/^condition\d+$/.test(f.region) && artifact.payload.branches) return f.lines > 3;
    if (/^category\d+$/.test(f.region)) {
      const rows = artifact.payload.items?.length ?? 0;
      // A tall full-width row can carry two intact lines. The previous
      // source-count shortcut treated that expanded row like the old tight
      // single-line register. Keep tight/dense rows blocked; require actual
      // measured fit, the readable floor and sufficient vertical allocation.
      const roomyTwoLines =
        artifact.payload.articleWriting === 'WHOLE_ARTICLE' &&
        rows <= 8 &&
        f.width >= 700 &&
        f.fontPx >= 44 &&
        f.height >= f.fontPx * 2.55;
      return f.lines > (f.width < 500 ? 2 : rows >= 7 ? (roomyTwoLines ? 2 : 1) : 3);
    }
    if (/^step\d+$/.test(f.region) && artifact.payload.actionOrder === 'ORDERED')
      return f.lines > 2;
    if (/^detail\d+$/.test(f.region) && artifact.payload.reference)
      return f.lines > (f.width < 500 ? 2 : 3);
    return false;
  });
  return crowded.length ? ['feed-reading-density'] : [];
}
export function packagePresentationIssues(
  artifact: VisualArtifact,
  article: ArtifactArticle,
  visibleTexts: readonly string[],
): string[] {
  if (article.content.contentPlan === undefined) return [];
  const plan = readContentPlan(article.content.contentPlan);
  if (!plan.briefSnapshot.contentPackage) return [];
  const visible = normalized(visibleTexts.join(' ')),
    issues: string[] = [];
  const objects = plan.objects.filter((o) => artifact.payload.planSource?.objectIds.includes(o.id));
  const utility = sealedArtifactUtility(artifact, article);
  const secondary = utility?.role === 'SECONDARY';
  if (
    ['article-skeleton@2', 'article-skeleton@3'].includes(
      plan.briefSnapshot.contentPackage.authoringVersion ?? '',
    ) &&
    artifact.payload.checkedCalculation?.kind === 'percent'
  ) {
    const labels = artifact.payload.calculationLabels;
    if (!labels || Object.values(labels).some((s) => !visible.includes(normalized(s))))
      issues.push('PACKAGE_CALCULATION_INPUT_MEANING_NOT_VISIBLE');
  }
  if ((!secondary && plan.readerPromise?.kind === 'REFERENCE') || artifact.payload.reference) {
    const meanings = objects
      .flatMap((o) =>
        o.block.type === 'list'
          ? o.block.items.map((x) =>
              x
                .split(/\s+[—–]\s+|:\s+/)
                .slice(1)
                .join(' '),
            )
          : o.block.type === 'table'
            ? o.block.rows.map((r) => r.slice(1).join(' '))
            : [],
      )
      .filter((x) => x.trim().length > 0);
    if (!meanings.length || meanings.some((x) => !visible.includes(normalized(x))))
      issues.push('PACKAGE_REFERENCE_MEANING_NOT_VISIBLE');
  }
  if (!secondary && plan.readerPromise?.periodRequirement && artifact.payload.tracker) {
    const periods = objects.flatMap((o) =>
      o.block.type === 'list'
        ? o.block.items.flatMap((x) => x.match(/^\s*((?:day|week|month)\s+\d+)\s*:/i)?.[1] ?? [])
        : [],
    );
    if (
      periods.length !== plan.readerPromise.periodRequirement.count ||
      periods.some((x) => !visible.includes(normalized(x)))
    )
      issues.push('PACKAGE_PERIOD_NOT_VISIBLE');
  }

  if (plan.briefSnapshot.contentPackage.version === 'content-package@2') {
    if (
      !packagePurposeVisible(
        secondary ? utility.label : plan.briefSnapshot.contentPackage.centralUtilityName,
        visibleTexts,
      )
    )
      issues.push('PACKAGE_PURPOSE_NOT_VISIBLE');
    const cells = objects
      .flatMap((o) =>
        o.block.type === 'list'
          ? o.block.items
          : o.block.type === 'table'
            ? o.block.rows.flat()
            : [],
      )
      .filter((s) => s.trim());
    if (cells.some((s) => !visible.includes(normalized(s))))
      issues.push('PACKAGE_SOURCE_MEMBER_NOT_VISIBLE');
    if (
      artifact.payload.decisionInstructions &&
      !visible.includes(normalized(artifact.payload.decisionInstructions))
    )
      issues.push('PACKAGE_DECISION_EVALUATION_NOT_VISIBLE');
    if (
      artifact.payload.record &&
      artifact.payload.record.columns.some((s) => !visible.includes(normalized(s)))
    )
      issues.push('PACKAGE_RECORD_FIELD_NOT_VISIBLE');
    if (!secondary && plan.readerPromise?.periodRequirement && artifact.payload.record) {
      const periods = artifact.payload.record.rows.map((r) => r[0]!);
      if (
        periods.length !== plan.readerPromise.periodRequirement.count ||
        periods.some((s) => !visible.includes(normalized(s)))
      )
        issues.push('PACKAGE_PERIOD_NOT_VISIBLE');
    }
  }
  return issues;
}
