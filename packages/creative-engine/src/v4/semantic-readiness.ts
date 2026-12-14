import { ARTIFACT_TEMPLATE, renderArtifactSpec } from '../artifact/spec';
import { artifactHeadlinePromiseIssues } from '../artifact/standalone';
import type { VisualArtifact } from '../artifact/model';
import { createHash } from 'node:crypto';
import type { CreativeFactSheet } from '../facts';
import type { CreativeSpec } from '../types';
import { goldenFamily, renderGoldenSpec } from './golden-recipes';
import { renderConceptSpec } from './concept/renderer';
import { CONCEPT_SEMANTIC_CONTRACTS, conceptContractKeyFor } from './concept/semantic';
import {
  GOLDEN_SEMANTIC_CONTRACTS,
  SEMANTIC_VERSION,
  semanticPromiseSchema,
  type SemanticCadence,
  type SemanticManifest,
  type SemanticPromise,
  type RecipeSemanticContract,
} from './semantic-model';
export type SemanticReason =
  | 'MISSING_SUPPORTING_CONTEXT'
  | 'INTENT_CADENCE_MISMATCH'
  | 'INTENT_RECIPE_MISMATCH'
  | 'REFERENCE_TOO_THIN'
  | 'MISSING_REQUIRED_FACT'
  | 'MISSING_SEMANTIC_ROLE'
  | 'CLAIM_NOT_RENDERED'
  | 'RENDERED_FACT_NOT_BOUND'
  | 'PROCESS_WITHOUT_STEPS'
  | 'DECISION_WITHOUT_BRANCHES'
  | 'COMPARISON_WITHOUT_ALTERNATIVES'
  | 'INVALID_EQUATION'
  | 'UNSUPPORTED_ACTUAL_PROGRESS'
  | 'INVALID_SEMANTIC_PROMISE';
export interface SemanticIssue {
  code: SemanticReason;
  message: string;
}
export interface SemanticReadiness {
  repairMode: 'COPY' | 'LAYOUT' | null;
  applicable: boolean;
  status: 'PASS' | 'BLOCKED';
  version: string;
  promise: SemanticPromise | null;
  manifest: SemanticManifest | null;
  issues: SemanticIssue[];
  advisories: string[];
  identity: string;
}
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** Explicit cadence tokens only; this is a contradiction check, not NLP classification. */
export function explicitCadences(text: string): SemanticCadence[] {
  const found: SemanticCadence[] = [];
  let rest = text.toLowerCase();
  const rules: [SemanticCadence, RegExp][] = [
    [
      'TWICE_MONTHLY',
      /\b(?:twice[ -](?:a[ -])?month(?:ly)?|semi[ -]?monthly|24[ -](?:paychecks|periods|paydays))\b/g,
    ],
    [
      'BIWEEKLY',
      /\b(?:bi[ -]?weekly|every[ -](?:two|2)[ -]weeks|per[ -]paycheck|26[ -](?:paychecks|periods|paydays))\b/g,
    ],
    ['MONTHLY', /\b(?:monthly|each month|per month|every month)\b/g],
    ['WEEKLY', /\b(?:weekly|each week|per week|every week)\b/g],
    ['DAILY', /\b(?:daily|each day|per day|every day)\b/g],
  ];
  for (const [cadence, re] of rules) {
    if (re.test(rest)) found.push(cadence);
    rest = rest.replace(re, '');
  }
  return found;
}
/** Compatibility reader for persisted v2 directions, without rewriting historical specs.
 * New Director v3 requests require a typed promise. Context fact ids are not retroactively
 * treated as claims that every fact was rendered (v2 never promised that).
 */
export function semanticPromiseFor(spec: CreativeSpec, direction?: unknown): SemanticPromise {
  const d = (direction ?? {}) as Record<string, unknown>;
  if (d['promise'] !== undefined) return semanticPromiseSchema.parse(d['promise']);
  const family = goldenFamily(spec.templateKey);
  const contract = family ? GOLDEN_SEMANTIC_CONTRACTS[family] : undefined;
  const patterns: Record<string, SemanticPromise['kind']> = {
    number: 'EDITORIAL',
    question: 'EDITORIAL',
    sequence: 'PROCESS',
    checklist: 'CHECKLIST',
    reference: 'REFERENCE',
    comparison: 'COMPARISON',
    decision: 'DECISION',
    equation: 'EQUATION',
    progress: 'PROGRESS',
    timeline: 'PROGRESS',
  };
  const kind = patterns[String(d['informationPattern'])] ?? contract?.kinds[0] ?? 'EDITORIAL';
  const explicit = explicitCadences(spec.headline + ' ' + String(d['creativeIntent'] ?? ''));
  const ids = Array.isArray(d['supportingFactIds']) ? (d['supportingFactIds'] as string[]) : [];
  const cadenceFacts = ids
    .filter((id) => id.endsWith('_target'))
    .map((id) => id.replace('_target', '').toUpperCase() as SemanticCadence);
  const cadence: SemanticCadence = ['DECISION', 'COMPARISON'].includes(kind)
    ? 'MIXED_ALTERNATIVES'
    : (explicit[0] ??
      (cadenceFacts.length === 1 ? cadenceFacts[0]! : (contract?.cadences[0] ?? 'UNSPECIFIED')));
  return {
    kind,
    cadence,
    factIds: [],
    ...(kind === 'PROGRESS' ? { progress: 'ILLUSTRATIVE' as const } : {}),
  };
}
export function semanticFacts(facts: CreativeFactSheet | null): Record<string, number> {
  if (!facts) return {};
  return {
    annual_goal: facts.goalDollars,
    ...Object.fromEntries(
      facts.targets.map((t) => [`${t.cadence.toLowerCase()}_target`, t.amount]),
    ),
  };
}
export function validateSemanticPromise(
  promise: SemanticPromise,
  contract: RecipeSemanticContract,
  facts: Readonly<Record<string, unknown>>,
  headline = '',
): SemanticIssue[] {
  const issues: SemanticIssue[] = [];
  const add = (code: SemanticReason, message: string) => issues.push({ code, message });
  if (!contract.kinds.includes(promise.kind))
    add(
      'INTENT_RECIPE_MISMATCH',
      `This recipe cannot communicate a ${promise.kind.toLowerCase()} promise. ${contract.summary}`,
    );
  if (!contract.cadences.includes(promise.cadence))
    add(
      'INTENT_CADENCE_MISMATCH',
      `The creative promises ${promise.cadence === 'BIWEEKLY' ? 'a per-paycheck breakdown (every two weeks)' : promise.cadence.toLowerCase().replaceAll('_', ' ')} but this recipe communicates ${contract.cadences.join(' / ').toLowerCase().replaceAll('_', ' ')}. ${contract.summary}`,
    );
  for (const id of new Set([...contract.requiredFacts, ...promise.factIds]))
    if (!(id in facts))
      add('MISSING_REQUIRED_FACT', `The current article does not establish ${id}.`);
  if (promise.kind === 'REFERENCE' && contract.referenceValues < 2)
    add(
      'REFERENCE_TOO_THIN',
      'This recipe cannot provide the two meaningful values required by a reference promise.',
    );
  const spoken = explicitCadences(headline);
  if (
    spoken.some(
      (c) =>
        !contract.cadences.includes(c) ||
        (promise.cadence !== 'MIXED_ALTERNATIVES' && promise.cadence !== c),
    )
  )
    add(
      'INTENT_CADENCE_MISMATCH',
      `Headline cadence (${spoken.join(', ')}) contradicts the promise or the rendered recipe cadence (${contract.cadences.join(', ')}).`,
    );
  if (promise.kind === 'PROGRESS' && promise.progress !== 'ILLUSTRATIVE')
    add(
      'UNSUPPORTED_ACTUAL_PROGRESS',
      'This article supplies a savings plan, not observed personal progress. Milestones must remain illustrative.',
    );
  return issues;
}
/** Post-compose checks consume actual emitted nodes. Never consume a stored PASS stamp. */
export function validateSemanticManifest(
  promise: SemanticPromise,
  manifest: SemanticManifest,
  facts: CreativeFactSheet | null,
  contractOverride?: RecipeSemanticContract,
): SemanticIssue[] {
  const contract =
    contractOverride ??
    (GOLDEN_SEMANTIC_CONTRACTS as Partial<Record<string, RecipeSemanticContract>>)[manifest.family];
  if (!contract)
    return [
      { code: 'INTENT_RECIPE_MISMATCH', message: 'Recipe has no reviewed semantic contract.' },
    ];
  const issues = validateSemanticPromise(promise, contract, semanticFacts(facts));
  const add = (code: SemanticReason, message: string) => issues.push({ code, message });
  const nodes = manifest.nodes;
  const byRole = (role: string) => nodes.filter((n) => n.role === role);
  for (const [role, count] of Object.entries(contract.roles))
    if (byRole(role).length < count!) {
      const code: SemanticReason =
        role === 'CONTEXT'
          ? 'MISSING_SUPPORTING_CONTEXT'
          : role === 'STEP'
            ? 'PROCESS_WITHOUT_STEPS'
            : role === 'BRANCH'
              ? 'DECISION_WITHOUT_BRANCHES'
              : 'MISSING_SEMANTIC_ROLE';
      add(
        code,
        `Rendered ${role.toLowerCase()} regions: ${byRole(role).length}; required: ${count}.`,
      );
    }
  const values = semanticFacts(facts);
  for (const n of nodes.filter((n) => n.factId))
    if (
      !(n.factId! in values) ||
      n.value === undefined ||
      !Number.isFinite(n.value) ||
      !Number.isFinite(values[n.factId!]) ||
      Math.abs(n.value - values[n.factId!]!) > 0.000001
    )
      add(
        'RENDERED_FACT_NOT_BOUND',
        `Rendered ${n.regions.join('/')} does not match the current article fact ${n.factId}.`,
      );
  for (const n of nodes.filter((n) => n.role === 'CONTRIBUTION' || n.role === 'OPERAND')) {
    if (!n.cadence || !explicitCadences(n.text).includes(n.cadence))
      add(
        'INTENT_CADENCE_MISMATCH',
        `The visible contribution label in ${n.regions.join('/')} does not express its bound cadence ${n.cadence}.`,
      );
  }
  if (
    manifest.family === 'STEP_SEQUENCE' &&
    byRole('STEP')
      .map((n) => n.text.split(' / ')[0])
      .join(',') !== '01,02,03'
  )
    add('PROCESS_WITHOUT_STEPS', 'The rendered process needs an ordered 01–02–03 progression.');
  if (
    manifest.family === 'RECEIPT_BREAKDOWN' &&
    !byRole('CONTEXT').some((n) => n.text.includes('12 MONTHLY DEPOSITS'))
  )
    add('INTENT_CADENCE_MISMATCH', 'The receipt must declare its twelve monthly deposits.');
  const renderedFacts = new Set(nodes.flatMap((n) => (n.factId ? [n.factId] : [])));
  for (const id of promise.factIds)
    if (!renderedFacts.has(id))
      add('CLAIM_NOT_RENDERED', `Promised fact ${id} is absent from the rendered body.`);
  // A computed ledger total is a useful reference value, even when cent rounding
  // means it is not numerically identical to the annual goal.
  const richness = renderedFacts.size + (byRole('TOTAL').length ? 1 : 0);
  if (promise.kind === 'REFERENCE' && richness < 2)
    add(
      'REFERENCE_TOO_THIN',
      'A reference promises at least two meaningful article-bound values; this body contains only one or none. Use an editorial promise or a richer recipe.',
    );
  if (promise.kind === 'PROCESS' && byRole('STEP').length < 2)
    add('PROCESS_WITHOUT_STEPS', 'A process needs at least two rendered ordered actions.');
  if (promise.kind === 'COMPARISON' && byRole('BRANCH').length < 2)
    add('COMPARISON_WITHOUT_ALTERNATIVES', 'A comparison needs two rendered alternatives.');
  if (byRole('BRANCH').length) {
    const labels = byRole('BRANCH').map((n) => n.text.split(' / ')[0]);
    if (new Set(labels).size < 2 || byRole('QUESTION').length !== 1)
      add(
        'DECISION_WITHOUT_BRANCHES',
        'A decision needs a question and distinct labeled outcomes.',
      );
    for (const n of byRole('BRANCH')) {
      const target = facts?.targets.find((t) => t.cadence === n.cadence);
      if (
        !target ||
        !n.text.includes(`${target.periods} transfers`) ||
        !explicitCadences(n.text).includes(n.cadence!)
      )
        add(
          'DECISION_WITHOUT_BRANCHES',
          'A branch label, contribution and period count must describe the same cadence.',
        );
    }
  }
  if (byRole('LEDGER_ROW').length) {
    const months = [
      'JAN',
      'FEB',
      'MAR',
      'APR',
      'MAY',
      'JUN',
      'JUL',
      'AUG',
      'SEP',
      'OCT',
      'NOV',
      'DEC',
    ];
    if (byRole('LEDGER_ROW').some((n, i) => n.text.split(' / ')[0] !== months[i]))
      add('INTENT_CADENCE_MISMATCH', 'A monthly ledger must contain distinct JAN–DEC periods.');
    const total = byRole('LEDGER_ROW').reduce((n, r) => n + Math.round((r.value ?? NaN) * 100), 0);
    if (Math.round((byRole('TOTAL')[0]?.value ?? NaN) * 100) !== total)
      add('INVALID_EQUATION', 'Ledger total does not equal its actual rounded deposits.');
  }
  if (promise.kind === 'EQUATION') {
    const amount = byRole('OPERAND')[0]?.value,
      result = byRole('RESULT')[0]?.value;
    const multiplier = byRole('PERIOD_COUNT')[0]?.text.trim();
    const periods = facts?.targets.find((t) => t.cadence === 'MONTHLY')?.periods;
    if (
      amount === undefined ||
      result === undefined ||
      !periods ||
      multiplier !== `× ${periods}` ||
      Math.round(amount * 100) * periods !== Math.round(result * 100)
    )
      add(
        'INVALID_EQUATION',
        'Equation must show rounded contribution × actual period count = its exact cent sum.',
      );
  }
  return issues;
}
export function validateCreativeSemanticReadiness(
  spec: CreativeSpec,
  facts: CreativeFactSheet | null,
  direction?: unknown,
): SemanticReadiness {
  if (spec.templateKey === ARTIFACT_TEMPLATE) {
    try {
      const render = renderArtifactSpec(spec);
      const issues: SemanticIssue[] = artifactHeadlinePromiseIssues(
        spec.data.artifact as VisualArtifact,
        spec.headline,
      ).map(() => ({
        code: 'CLAIM_NOT_RENDERED',
        message:
          'PROMISED_ITEM_COUNT_MISMATCH: the numbered headline requires matching visible reader items.',
      }));
      return {
        applicable: true,
        status: issues.length ? 'BLOCKED' : 'PASS',
        version: 'artifact-semantic@1',
        promise: null,
        manifest: render.manifest,
        issues,
        advisories: [
          'Source-bound information and destination verified; usefulness still requires human review.',
        ],
        repairMode: issues.length ? 'COPY' : null,
        identity: hash({ spec, version: 'artifact-semantic@1' }),
      };
    } catch {
      return {
        applicable: true,
        status: 'BLOCKED',
        version: 'artifact-semantic@1',
        promise: null,
        manifest: null,
        issues: [
          {
            code: 'RENDERED_FACT_NOT_BOUND',
            message:
              'The artifact or its continuation does not match its checked article snapshot.',
          },
        ],
        advisories: [],
        repairMode: 'COPY',
        identity: hash({ spec, version: 'artifact-semantic@1' }),
      };
    }
  }
  const family = goldenFamily(spec.templateKey);
  const applicable =
    Boolean(family) ||
    spec.templateKey.startsWith('v4.') ||
    spec.data.grammarVersion === 'layout-grammar@v4';
  let promise: SemanticPromise | null = null,
    manifest: SemanticManifest | null = null;
  let issues: SemanticIssue[] = [];
  if (applicable) {
    try {
      promise = semanticPromiseFor(spec, direction);
      if (spec.templateKey.startsWith('v4.3.')) {
        // V4.3 concept creatives: the design-plan renderer emits the manifest
        // and the topology contract supplies the reviewed vocabulary. The same
        // validators run — concept creatives get no semantic discount.
        const render = renderConceptSpec(spec);
        const contract =
          CONCEPT_SEMANTIC_CONTRACTS[
            conceptContractKeyFor(String((spec.data as { topology?: string }).topology ?? ''))
          ];
        if (!contract)
          issues.push({
            code: 'INTENT_RECIPE_MISMATCH',
            message: 'No semantic contract for this concept topology.',
          });
        else {
          issues = validateSemanticPromise(promise, contract, semanticFacts(facts), spec.headline);
          issues.push(...validateSemanticManifest(promise, render.manifest, facts, contract));
        }
      } else if (!family || !GOLDEN_SEMANTIC_CONTRACTS[family])
        issues.push({
          code: 'INTENT_RECIPE_MISMATCH',
          message: 'No semantic contract for this recipe.',
        });
      else {
        issues = validateSemanticPromise(
          promise,
          GOLDEN_SEMANTIC_CONTRACTS[family]!,
          semanticFacts(facts),
          spec.headline,
        );
        manifest = renderGoldenSpec(spec).semanticManifest;
        issues.push(...validateSemanticManifest(promise, manifest, facts));
      }
    } catch {
      issues.push({
        code: 'INVALID_SEMANTIC_PROMISE',
        message:
          'Semantic promise or composed payload is invalid; review the current recipe and article facts.',
      });
    }
  }
  issues = issues.filter(
    (x, i, all) => all.findIndex((y) => y.code === x.code && y.message === x.message) === i,
  );
  return {
    repairMode: issues[0] ? semanticRepairMode(issues[0].code) : null,
    applicable,
    status: issues.length ? 'BLOCKED' : 'PASS',
    version: SEMANTIC_VERSION,
    promise,
    manifest,
    issues,
    advisories: manifest?.nodes.some((n) => n.specificity === 'GENERIC_ACTION')
      ? [
          'Checklist actions are general guidance; article specificity and usefulness require editorial review.',
        ]
      : [],
    identity: hash({ spec, facts, promise, manifest, version: SEMANTIC_VERSION }),
  };
}
export function semanticRepairMode(code: SemanticReason): 'COPY' | 'LAYOUT' {
  return [
    'MISSING_SUPPORTING_CONTEXT',
    'REFERENCE_TOO_THIN',
    'CLAIM_NOT_RENDERED',
    'INVALID_SEMANTIC_PROMISE',
  ].includes(code)
    ? 'COPY'
    : 'LAYOUT';
}

/** Compact provider/UI context; no HTML, private article or repeated node prose. */
export function semanticSummary(result: SemanticReadiness) {
  return {
    version: result.version,
    promise: result.promise,
    roles: result.manifest?.nodes.reduce<Record<string, number>>((counts, n) => {
      counts[n.role] = (counts[n.role] ?? 0) + 1;
      return counts;
    }, {}),
    facts: [...new Set(result.manifest?.nodes.flatMap((n) => (n.factId ? [n.factId] : [])) ?? [])],
    cadences: result.manifest?.cadences,
    advisories: result.advisories,
  };
}
