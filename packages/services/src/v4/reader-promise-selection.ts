/** The semantic gate is independent of topology, history and numeric richness.
 * Source binding alone is insufficient: every central member must be visible. */
import {
  ContentPlanError,
  assessArticlePromise,
  assessPlanPromise,
  deriveReaderPromise,
  legacyReaderPromise,
  normalizePromiseCopy,
  readContentPlan,
  readReaderPromise,
  type ReaderPromise,
  type PromiseFulfillment,
} from '@budgettrellis/content-engine';
import type { ArtifactArticle, VisualArtifact } from '../../../creative-engine/src/artifact/model';
import { artifactUtilityCopy } from '../../../creative-engine/src/artifact/standalone';

/** Legacy exact-count generators cannot certify the original central object.
 * Refuse before provider/image work; the supported Artifact selection runner
 * returns complete source-bound finals or its explicit honest zero. */
export function assertArtifactSelectionForPromisedPlan(article: { content: unknown }) {
  const rawPlan = (article.content as { contentPlan?: unknown } | null)?.contentPlan;
  if (rawPlan === undefined) return;
  const plan = readContentPlan(rawPlan);
  if (plan.readerPromise)
    throw new ContentPlanError(
      'READER_PROMISE: Use source-bound Artifact selection for this sealed reader promise; exact-count creative generation cannot certify its central utility.',
    );
}

export function articleReaderPromise(article: ArtifactArticle, override?: ReaderPromise) {
  const plan =
    article.content.contentPlan === undefined ? null : readContentPlan(article.content.contentPlan);
  const promise = plan?.readerPromise
    ? readReaderPromise(plan.readerPromise)
    : override
      ? readReaderPromise(override)
      : plan
        ? legacyReaderPromise(plan)
        : deriveReaderPromise({ title: article.title });
  const missing: PromiseFulfillment = {
    state: 'MISSING',
    objectIds: [],
    objects: [],
    reasons: ['No sealed canonical source plan.'],
  };
  return {
    plan,
    promise,
    planFulfillment: plan ? assessPlanPromise(plan, promise) : missing,
    articleFulfillment: plan
      ? assessArticlePromise(plan, article.content.blocks, promise)
      : missing,
  };
}
const families: Record<ReaderPromise['kind'], VisualArtifact['kind'][]> = {
  COUNTED_LIST: ['CHECKLIST', 'ACTION_CHECKLIST', 'COMPARISON'],
  CHECKLIST: ['ACTION_CHECKLIST', 'PROCESS'],
  DECISION_RULE: ['DECISION', 'ACTION_CHECKLIST'],
  COMPARISON: ['COMPARISON'],
  CATEGORY_SET: ['CHECKLIST', 'COMPARISON', 'ACTION_CHECKLIST'],
  WORKSHEET: ['WORKSHEET'],
  TRACKER: ['TRACKER'],
  CALCULATION: ['CALCULATION'],
  SCHEDULE: ['SCHEDULE', 'TRACKER'],
  CHALLENGE: ['SCHEDULE', 'TRACKER', 'CALCULATION'],
  STEP_PROCESS: ['ACTION_CHECKLIST', 'PROCESS'],
  REFERENCE: ['CHECKLIST', 'COMPARISON'],
  ARTIFACT_OPTIONAL: [],
  AMBIGUOUS: [],
};
export function artifactPromiseTier(
  artifact: VisualArtifact,
  article: ArtifactArticle,
  override?: ReaderPromise,
) {
  const { plan, promise, articleFulfillment } = articleReaderPromise(article, override);
  const reasons: string[] = [];
  if (promise.kind === 'ARTIFACT_OPTIONAL')
    return {
      tier: 'OPTIONAL' as const,
      central: false,
      objectIds: [],
      reasons: ['No artifact promise; zero is valid.'],
    };
  if (articleFulfillment.state !== 'FULFILLED') reasons.push(...articleFulfillment.reasons);
  if (!families[promise.kind].includes(artifact.kind))
    reasons.push(`Presentation payload does not supply ${promise.kind}.`);
  if (
    promise.kind === 'DECISION_RULE' &&
    artifact.kind === 'ACTION_CHECKLIST' &&
    artifact.payload.utilityRole !== 'QUESTION_FILTER'
  )
    reasons.push('Actions are not a decision/filter.');
  const ids = artifact.payload.planSource?.objectIds ?? [];
  const centralIds = articleFulfillment.objectIds.filter((id) => ids.includes(id));
  if (!centralIds.length)
    reasons.push('Artifact is not bound to a complete central canonical object.');
  const p = artifact.payload;
  const visible = normalizePromiseCopy(
    [
      ...artifactUtilityCopy(artifact),
      ...(p.tracker?.entries ?? []).map((e) => `${p.tracker!.periodLabel} ${e.period} ${e.label}`),
    ].join(' '),
  );
  const supplies = (text: string) => visible.includes(normalizePromiseCopy(text));
  const completeIds = centralIds.filter((id) => {
    const o = plan!.objects.find((o) => o.id === id)!;
    const b = o.block;
    if (b.type === 'list')
      return b.items.every((item, index) => {
        const ordinal = plan?.readerPromise
          ? /^Step\s+(\d+)\s*[:.]\s*(.+)$/i.exec(item.trim())
          : null;
        if (ordinal && Number(ordinal[1]) === index + 1) return supplies(ordinal[2]!);
        const choice =
          promise.kind === 'DECISION_RULE'
            ? /^(?:choose|pick|select|go with|opt for|keep|try)\s+([a-z][a-z\s'-]{1,22}?)\s+when\s+(.{8,180})$/i.exec(
                item.trim(),
              )
            : null;
        return choice ? supplies(choice[1]!) && supplies(choice[2]!) : supplies(item);
      });
    if (b.type === 'table') {
      const worksheet = b.rows.every((r) => r.length === 2 && r[1] === '');
      return (worksheet ? b.rows.map((r) => r[0]!) : [...b.columns, ...b.rows.flat()])
        .filter((s) => s.trim() && !/^(?:If|Choose|Dimension)$/i.test(s))
        .every(supplies);
    }
    // Source-operation validation checks exact operands, outputs and cadence;
    // a derived blank worksheet cannot satisfy a calculation promise.
    if (b.type === 'example' && b.check)
      return Boolean(p.sourceOperation || p.challenge || p.expenseLabel || p.checkedCalculation);
    return false;
  });
  if (centralIds.length && !completeIds.length)
    reasons.push(
      'Not all central members/conditions/fields are visible; article continuation cannot supply them.',
    );
  const completeGroup = (
    articleFulfillment.objectSets ?? articleFulfillment.objectIds.map((id) => [id])
  ).some((set) => set.every((id) => completeIds.includes(id)));
  if (!completeGroup && !reasons.length)
    reasons.push('Artifact omits part of the complete canonical source group.');
  const central = reasons.length === 0 && completeGroup;
  return {
    tier: central ? ('CENTRAL' as const) : ('PERIPHERAL' as const),
    central,
    objectIds: completeIds,
    reasons: [...new Set(reasons)],
  };
}

export function promiseSelectionDiagnostic(article: ArtifactArticle, override?: ReaderPromise) {
  const r = articleReaderPromise(article, override);
  return {
    promiseId: r.promise.id,
    kind: r.promise.kind,
    subject: r.promise.subject,
    cardinality: r.promise.cardinality,
    planState: r.planFulfillment.state,
    articleState: r.articleFulfillment.state,
    centralObjectIds: r.articleFulfillment.objectIds,
    reasons: [...new Set([...r.planFulfillment.reasons, ...r.articleFulfillment.reasons])].slice(
      0,
      8,
    ),
  };
}
