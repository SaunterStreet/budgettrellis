import {
  readContentPlan,
  deriveReaderPromise,
  assessPlanPromise,
  articlePlanIssues,
  type TopicPromiseInput,
} from '@budgettrellis/content-engine';

/** A saved checkpoint is evidence, not a successful planning/writing label. */
export function briefLifecycleLabel(meta: unknown, topic?: TopicPromiseInput): string | null {
  if (!meta || typeof meta !== 'object') return null;
  const m = meta as Record<string, unknown>;
  const checkpoint = m.contentPlanCheckpoint as
    { plan?: unknown; written?: { content?: unknown } } | undefined;
  if (!checkpoint?.plan)
    return m.contentPackage ? 'Article package briefed; source verification pending' : null;
  try {
    const plan = readContentPlan(checkpoint.plan);
    const currentPromise = topic
      ? deriveReaderPromise(
          topic,
          plan.readerPromise?.origin ?? 'TOPIC',
          plan.readerPromise?.version,
        )
      : plan.readerPromise;
    if (
      plan.readerPromise &&
      currentPromise &&
      currentPromise.inputHash !== plan.readerPromise.inputHash
    )
      return 'Planning blocked: topic changed after source verification';
    const fulfillment = assessPlanPromise(plan, currentPromise);
    if (
      (checkpoint as { meta?: { sourcePackageReadiness?: { state: string } } }).meta
        ?.sourcePackageReadiness?.state === 'STRUCTURE_LIMIT'
    )
      return 'Source utility verified; compatible presentation unavailable';
    if (fulfillment.state !== 'FULFILLED') return 'Planning blocked: central utility incomplete';
    if (checkpoint.written?.content) {
      const issues = articlePlanIssues({
        id: plan.owner.articleId,
        content: checkpoint.written.content,
      });
      return issues.length
        ? 'Writing blocked: source or promise mismatch'
        : 'Article authored; QA and human review required';
    }
    return 'Central utility verified; writing pending';
  } catch {
    return 'Truth or provenance review required';
  }
}
