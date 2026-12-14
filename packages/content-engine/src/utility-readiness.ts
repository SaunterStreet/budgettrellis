/**
 * Content intent + creative readiness: ONE authoritative contract.
 *
 * Intent (PINTEREST_ORIENTED | ARTIFACT_OPTIONAL) derives from the topic's
 * existing `pinterestIntent` field — an explicitly editorial/optional marker
 * means ARTIFACT_OPTIONAL; everything else in this Pinterest workflow is
 * Pinterest-oriented, which is also the conservative legacy default (every
 * historical article has been run through Find useful pins).
 *
 * Readiness is a PRE-APPROVAL workflow statement: does the plan contain real
 * canonical reader material worth presenting? It deliberately excludes
 * live-history occupancy (a selection-time concern) and visual QA (a
 * render-time concern). It never overrides article QA: a factually valid
 * article with no reader utility is UTILITY_INSUFFICIENT, not failed.
 */
import type { Block } from './blocks';
import { planHash } from './plan-contract';
import { assessPlanPromise, type ReaderPromise, type PromiseFulfillment } from './reader-promise';
import type { ContentPlan } from './content-plan';

export type ContentIntent = 'PINTEREST_ORIENTED' | 'ARTIFACT_OPTIONAL';

const EDITORIAL_MARKERS =
  /\b(?:editorial|essay|no utility|artifact[ -]optional|narrative|story only|explainer|history)\b/i;

export function contentIntent(pinterestIntent: string | null | undefined): ContentIntent {
  const value = (pinterestIntent ?? '').trim();
  if (value && EDITORIAL_MARKERS.test(value)) return 'ARTIFACT_OPTIONAL';
  return 'PINTEREST_ORIENTED';
}

export type ReadinessState =
  'READY' | 'UTILITY_INSUFFICIENT' | 'PRESENTATION_UNSUPPORTED' | 'ARTIFACT_OPTIONAL';

export interface CanonicalUtility {
  object: string;
  family:
    | 'CALCULATION'
    | 'WORKSHEET'
    | 'TRACKER'
    | 'ACTION_CHECKLIST'
    | 'REFERENCE'
    | 'DECISION'
    | 'COMPARISON';
  /** The concrete reader task, quoted from the source, for operator review. */
  evidence: string;
}

export interface CreativeReadiness {
  intent: ContentIntent;
  promiseFulfillment?: PromiseFulfillment;
  state: ReadinessState;
  canonicalUtilities: CanonicalUtility[];
  /** Utilities whose family has a certified presentation grammar today. */
  supportedUtilities: CanonicalUtility[];
  reasons: string[];
}

const SUPPORTED_FAMILIES = new Set<CanonicalUtility['family']>([
  'CALCULATION',
  'WORKSHEET',
  'TRACKER',
  'ACTION_CHECKLIST',
  'REFERENCE',
  'DECISION',
  'COMPARISON',
]);

/** Family of one plan object, judged by structural evidence only. */
export function utilityOfObject(
  object: { id: string; block: Block },
  retainedSource = false,
): CanonicalUtility | null {
  const b = object.block as Record<string, unknown>;
  const evidenceOf = (text: unknown) =>
    typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, 90) : '';
  if (b.type === 'example' && b.check && typeof b.check === 'object') {
    const check = b.check as { kind?: unknown; inputs?: Record<string, unknown> };
    const supported = new Set([
      'savings-goal',
      'challenge-total',
      'emergency-fund',
      'fifty-thirty-twenty',
      'percent',
    ]);
    if (typeof check.kind === 'string' && supported.has(check.kind))
      return {
        object: object.id,
        family: 'CALCULATION',
        evidence: `${check.kind} ${JSON.stringify(check.inputs ?? {}).slice(0, 60)}`,
      };
    return null;
  }
  if (b.type === 'table' && Array.isArray(b.rows) && Array.isArray(b.columns)) {
    const columns = (b.columns as unknown[]).map(String);
    // Decision table: explicit condition → choice pairs (two outcomes).
    if (
      columns.length === 2 &&
      /^If$/i.test(columns[0] ?? '') &&
      /^Choose$/i.test(columns[1] ?? '')
    ) {
      const rows = (b.rows as unknown[])
        .map((row) => (Array.isArray(row) ? row.map(String) : null))
        .filter((row): row is string[] => row !== null && row.length === 2);
      const outcomes = new Set(rows.map((r) => r[1]!.trim().toLowerCase()));
      if (rows.length >= 2 && outcomes.size === 2)
        return {
          object: object.id,
          family: 'DECISION',
          evidence: `${rows.length} rules → ${[...outcomes].join(' / ')}`.slice(0, 90),
        };
      return null;
    }
    // Comparison table: dimension + two named alternatives.
    if (columns.length === 3 && String(b.caption ?? '').includes(' vs ')) {
      const rows = (b.rows as unknown[]).filter(
        (row) => Array.isArray(row) && row.length === 3 && String(row[0] ?? '').length >= 3,
      );
      if (rows.length >= 1)
        return {
          object: object.id,
          family: 'COMPARISON',
          evidence: `${columns[1]} vs ${columns[2]}: ${evidenceOf((rows[0] as unknown[])?.[0])}`,
        };
      return null;
    }
    const fields = (b.rows as unknown[])
      .map((row) => (Array.isArray(row) ? row.map(String) : null))
      .filter((row): row is string[] => row !== null && row.length === 2 && row[1] === '')
      .map((row) => row[0]!.trim())
      .filter((label) => label.length >= 2 && label.length <= 30);
    if (fields.length >= 2 && new Set(fields).size === fields.length)
      return {
        object: object.id,
        family: 'WORKSHEET',
        evidence: `fill-in fields: ${fields.join(', ')}`.slice(0, 90),
      };
    return null;
  }
  if (b.type === 'list' && Array.isArray(b.items)) {
    const items = (b.items as unknown[]).map(String).filter((x) => x.trim().length > 0);
    if (
      retainedSource &&
      items.length >= 2 &&
      items.length <= 5 &&
      items.every((s) => /^.{6,100}\?\s+If yes,\s+\S/.test(s))
    )
      return {
        object: object.id,
        family: 'DECISION',
        evidence: `${items.length} source questions: ${evidenceOf(items[0])}`,
      };
    if (
      retainedSource &&
      items.length >= 3 &&
      items.length <= 12 &&
      items.every((s) => {
        const end = s.search(/\s+—\s+|\.\s+/);
        return end > 3 && end <= 74 && !/[?\d$%]/.test(s.slice(0, end));
      })
    )
      return {
        object: object.id,
        family: 'REFERENCE',
        evidence: `${items.length} source categories: ${evidenceOf(items[0])}`,
      };
    const periodLed = items.filter((x) => /^(?:day|week)\s+\d+\s*[:.]/i.test(x.trim()));
    if (periodLed.length >= 3 && periodLed.length === items.length)
      return {
        object: object.id,
        family: 'TRACKER',
        evidence: `${periodLed.length} periods: ${evidenceOf(items[0])}`,
      };
    // Decision-shaped list: "When <condition>, <outcome>" rows with exactly
    // two distinct outcomes (prose decision rules recovered by augmentation).
    const whenRows = items
      .map((x) => /^(?:When|If)\s+(.{6,110}?),\s+([a-z][^,]{2,44})\.?$/i.exec(x.trim()))
      .filter((m): m is RegExpExecArray => m !== null);
    if (whenRows.length >= 2) {
      const outcomes = new Set(whenRows.map((m) => m[2]!.trim().toLowerCase()));
      if (outcomes.size === 2)
        return {
          object: object.id,
          family: 'DECISION',
          evidence: `${whenRows.length} rules → ${[...outcomes].join(' / ')}`.slice(0, 90),
        };
    }
    const verbLed = items.filter((x) => {
      const first =
        x
          .trim()
          .split(/\s+/)[0]
          ?.toLowerCase()
          .replace(/[^a-z]/g, '') ?? '';
      return ACTION_LED_VERBS.has(first);
    });
    if (items.length >= 2 && items.length <= 8 && verbLed.length >= Math.ceil(items.length / 2))
      return {
        object: object.id,
        family: 'ACTION_CHECKLIST',
        evidence: `${items.length} steps: ${evidenceOf(items[0])}`,
      };
    // Colon-labelled category groups ("Group A: ...") are a reference taxonomy.
    const labelled = items.filter((x) => /^[^:]{1,20}:\s*\S/.test(x));
    if (items.length >= 2 && items.length <= 6 && labelled.length === items.length)
      return {
        object: object.id,
        family: 'REFERENCE',
        evidence: `categories: ${evidenceOf(items[0])}`,
      };
    return null;
  }
  return null;
}

const ACTION_LED_VERBS = new Set([
  'open',
  'list',
  'mark',
  'group',
  'create',
  'use',
  'split',
  'set',
  'assign',
  'pay',
  'schedule',
  'move',
  'transfer',
  'log',
  'review',
  'write',
  'subtract',
  'repeat',
  'track',
  'choose',
  'check',
  'keep',
  'compare',
  'add',
  'remove',
  'avoid',
  'consider',
  'start',
  'adjust',
  'record',
  'confirm',
  'calculate',
  'prioritize',
  'build',
  'decide',
  'put',
  'save',
  'cover',
  'swap',
  'replace',
  'deposit',
  'withdraw',
  'automate',
  'rebuild',
]);

export function creativeReadiness(
  plan: unknown,
  intent: ContentIntent = 'PINTEREST_ORIENTED',
  promiseOverride?: ReaderPromise,
): CreativeReadiness {
  const objects =
    (plan as { objects?: { id: string; block: Block }[] } | null | undefined)?.objects ?? [];
  const canonicalUtilities: CanonicalUtility[] = [];
  const retained =
    (plan as { briefSnapshot?: { retainedSources?: { blockHash: string }[] } })?.briefSnapshot
      ?.retainedSources ?? [];
  for (const o of objects) {
    const utility = utilityOfObject(
      o,
      retained.some((r) => r.blockHash === planHash(o.block)),
    );
    if (utility) canonicalUtilities.push(utility);
  }
  const supportedUtilities = canonicalUtilities.filter((u) => SUPPORTED_FAMILIES.has(u.family));
  const reasons: string[] = [];
  const sealed = plan as ContentPlan | undefined;
  if (sealed && (sealed.readerPromise || promiseOverride)) {
    const promise = sealed.readerPromise ?? promiseOverride!;
    const promiseFulfillment = assessPlanPromise(sealed, promise);
    return {
      intent,
      state:
        promise.kind === 'ARTIFACT_OPTIONAL'
          ? 'ARTIFACT_OPTIONAL'
          : promiseFulfillment.state === 'FULFILLED'
            ? 'READY'
            : 'UTILITY_INSUFFICIENT',
      canonicalUtilities,
      supportedUtilities,
      promiseFulfillment,
      reasons: promiseFulfillment.reasons,
    };
  }
  if (intent === 'ARTIFACT_OPTIONAL') {
    return {
      intent,
      state: 'ARTIFACT_OPTIONAL',
      canonicalUtilities,
      supportedUtilities,
      reasons: canonicalUtilities.length
        ? ['Editorial intent; any retained utility is optional.']
        : ['Editorial intent; no reader utility is required.'],
    };
  }
  if (canonicalUtilities.length === 0) {
    reasons.push(
      'No canonical reader utility was retained (nothing to do, decide, track, fill in, calculate, follow or reference).',
    );
    return {
      intent,
      state: 'UTILITY_INSUFFICIENT',
      canonicalUtilities,
      supportedUtilities,
      reasons,
    };
  }
  if (supportedUtilities.length === 0) {
    reasons.push(
      'Reader utilities exist but none has a certified presentation grammar under current contracts.',
    );
    return {
      intent,
      state: 'PRESENTATION_UNSUPPORTED',
      canonicalUtilities,
      supportedUtilities,
      reasons,
    };
  }
  return { intent, state: 'READY', canonicalUtilities, supportedUtilities, reasons: [] };
}
