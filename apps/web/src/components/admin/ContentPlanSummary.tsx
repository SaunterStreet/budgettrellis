import {
  readContentPlan,
  deriveReaderPromise,
  legacyReaderPromise,
  assessPlanPromise,
  assessArticlePromise,
  type TopicPromiseInput,
  packageContractIssues,
} from '@budgettrellis/content-engine';

export function ContentPlanSummary({
  content,
  status,
  qa,
  repair,
  topic,
  selectedUtilities,
  creativeOutcome,
}: {
  content: unknown;
  status: string;
  qa?: unknown;
  repair?: unknown;
  topic?: TopicPromiseInput;
  selectedUtilities?: { objectIds: string[]; reason: string }[];
  creativeOutcome?: { terminalState?: string; escalation?: string } | null;
}) {
  const raw =
    content && typeof content === 'object'
      ? 'contentPlan' in content
        ? content.contentPlan
        : undefined
      : undefined;
  if (raw === undefined) return null;
  try {
    const plan = readContentPlan(raw);
    const promise =
      plan.readerPromise ?? (topic ? deriveReaderPromise(topic) : legacyReaderPromise(plan));
    const planFulfillment = assessPlanPromise(plan, promise);
    const blocks =
      content && typeof content === 'object' && 'blocks' in content && Array.isArray(content.blocks)
        ? content.blocks
        : [];
    const articleFulfillment = assessArticlePromise(plan, blocks, promise);
    const passed = qa && typeof qa === 'object' && 'passed' in qa && qa.passed === true;
    const approved = ['READY', 'PUBLISHED'].includes(status);
    const packageIssues = packageContractIssues(plan.briefSnapshot, promise);
    const packaged = !!plan.briefSnapshot.contentPackage;
    const authoringBlocker =
      planFulfillment.state !== 'FULFILLED'
        ? 'Planning: the central source utility is incomplete.'
        : articleFulfillment.state !== 'FULFILLED'
          ? 'Writing: the article does not preserve its complete central utility.'
          : !passed
            ? 'Article QA: review the reported quality or truth failures.'
            : null;
    return (
      <section
        className="rounded-xl border border-line-soft bg-surface p-4 text-sm"
        aria-label="Article workflow"
      >
        <p className="font-semibold">
          Reader promise → brief → content plan{' '}
          {planFulfillment.state === 'FULFILLED' ? 'ready' : 'needs central utility'} → article
          generated → {passed ? 'QA passed' : 'QA review'} →{' '}
          {approved ? 'human approved' : 'human approval pending'} → useful pins
        </p>
        <p className="mt-1 text-fg-muted">
          {plan.objects.length} source objects retained for this article and its useful pins.
          {repair ? ' Repair history is preserved.' : ''}
        </p>
        <dl className="mt-3 grid gap-1" aria-label="Reader promise fulfillment">
          <div>
            <dt className="inline font-semibold">Reader promise: </dt>
            <dd className="inline">
              {promise.kind} · {promise.subject}
              {promise.cardinality !== null ? ` · ${promise.cardinality} complete members` : ''}
            </dd>
          </div>
          <div>
            <dt className="inline font-semibold">Brief fulfillment: </dt>
            <dd className="inline">
              {packaged
                ? packageIssues.length
                  ? 'Needs package review'
                  : planFulfillment.state
                : 'Legacy brief — assessed from retained source'}
            </dd>
          </div>
          <div>
            <dt className="inline font-semibold">Plan fulfillment: </dt>
            <dd className="inline">{planFulfillment.state}</dd>
          </div>
          <div>
            <dt className="inline font-semibold">Article fulfillment: </dt>
            <dd className="inline">{articleFulfillment.state}</dd>
          </div>
          <div>
            <dt className="inline font-semibold">Central utility: </dt>
            <dd className="inline">
              {plan.objects
                .filter((o) => planFulfillment.objectIds.includes(o.id))
                .map((o) => o.name)
                .join('; ') || 'Missing — no peripheral object counts as fulfillment.'}
            </dd>
          </div>
          {selectedUtilities !== undefined && selectedUtilities.length === 0 ? (
            <div>
              <dt className="inline font-semibold">Selected utility: </dt>
              <dd className="inline">None — no current source-bound utility selected.</dd>
            </div>
          ) : null}
          {(selectedUtilities ?? []).map((selected, i) => (
            <div key={i}>
              <dt className="inline font-semibold">Selected utility: </dt>
              <dd className="inline">
                {plan.objects
                  .filter((o) => selected.objectIds.includes(o.id))
                  .map((o) => o.name)
                  .join('; ') || 'No canonical binding'}{' '}
                · {selected.reason}
              </dd>
            </div>
          ))}
        </dl>
        {authoringBlocker ? <p className="mt-2 text-warn">{authoringBlocker}</p> : null}
        {creativeOutcome ? (
          <p className="mt-2 text-fg-muted">
            <strong>Creative outcome: </strong>
            {(
              {
                SUCCESS: 'Selected for human review',
                HISTORY_OCCUPIED: 'History: central utilities already have live creatives',
                RECOVERABLE_ZERO: 'Presentation: no QA-clean representation',
                CONTENT_UTILITY_INSUFFICIENT: 'Planning or writing: central promise incomplete',
                HARD_BLOCK: 'Truth or provenance blocked',
                ARTIFACT_POOR: 'Editorial: no artifact required',
              } as Record<string, string>
            )[creativeOutcome.terminalState ?? 'UNKNOWN'] ?? 'Review required'}
            {creativeOutcome.escalation ? ` · ${creativeOutcome.escalation}` : ''}
          </p>
        ) : selectedUtilities !== undefined &&
          selectedUtilities.length === 0 &&
          !authoringBlocker ? (
          <p className="mt-2 text-fg-muted">
            Creative outcome: No current selection. Run details distinguish presentation, history
            and provider failures.
          </p>
        ) : null}
        {articleFulfillment.reasons.length ? (
          <p className="mt-2 text-warn">{[...new Set(articleFulfillment.reasons)].join(' ')}</p>
        ) : null}
        <details className="mt-2 text-xs text-fg-muted">
          <summary className="cursor-pointer">Source information and provenance</summary>
          <p>
            Plan {plan.id.slice(0, 12)} · {plan.wordTarget} word target
          </p>
          <ul>
            {plan.objects.map((o) => (
              <li key={o.id}>
                {o.name} ·{' '}
                {o.verification === 'MATH_VERIFIED'
                  ? 'calculation checked'
                  : 'source-authored guidance'}{' '}
                · <code>{o.id.slice(0, 12)}</code>
              </li>
            ))}
          </ul>
          <p>
            Source-authored guidance is not verification of external empirical claims. Human
            approval is required.
          </p>
        </details>
      </section>
    );
  } catch {
    return (
      <p className="text-sm text-danger-warm" role="alert">
        Content plan needs review. Approval and useful pins remain blocked.
      </p>
    );
  }
}
