import { proseUnitRepetitionIssues } from './prose-unit-repetition';
import { z } from 'zod';
import type { ContentPlan } from './content-plan';
import { packageProseIssues } from './content-package';
import { narrativeTruthIssues } from './narrative-truth';
import { sourceScopeIssues } from './narrative-semantics';
import {
  narrativeBatchSchema,
  slotTextIssues,
  type NarrativeSlot,
  type NarrativeContent,
} from './article-skeleton';

export interface NarrativeBatchReview {
  valid: NarrativeContent;
  failed: Record<string, { boundary: 'SCHEMA' | 'NARRATIVE'; reasons: string[] }>;
}
const envelope = z.object({ slots: z.array(z.unknown()).max(32) }).strict();

/** Validate slots independently so one bad paragraph cannot discard valid
 * neighboring work. No document structure or source copy is accepted here. */
export function reviewNarrativeBatch(
  raw: unknown,
  requested: readonly NarrativeSlot[],
  plan: ContentPlan,
  preserved: NarrativeContent = {},
): NarrativeBatchReview {
  const result: NarrativeBatchReview = { valid: {}, failed: {} };
  const top = envelope.safeParse(raw);
  if (!top.success) {
    for (const slot of requested)
      result.failed[slot.id] = {
        boundary: 'SCHEMA',
        reasons: ['Invalid narrative response envelope.'],
      };
    return result;
  }
  const idOf = (entry: unknown) =>
    entry && typeof entry === 'object' && 'id' in entry ? String(entry.id) : null;
  const allowed = new Set(requested.map((s) => s.id));
  if (top.data.slots.some((entry) => !allowed.has(idOf(entry) ?? ''))) {
    for (const slot of requested)
      result.failed[slot.id] = {
        boundary: 'SCHEMA',
        reasons: ['Response contains an unrequested slot identity.'],
      };
    return result;
  }
  for (const slot of requested) {
    const entries = top.data.slots.filter((entry) => idOf(entry) === slot.id);
    if (entries.length !== 1) {
      result.failed[slot.id] = {
        boundary: 'SCHEMA',
        reasons: ['Slot must be returned exactly once.'],
      };
      continue;
    }
    const parsed = narrativeBatchSchema([slot]).safeParse({ slots: entries });
    if (!parsed.success) {
      result.failed[slot.id] = {
        boundary: 'SCHEMA',
        reasons: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      };
      continue;
    }
    const paragraphs = parsed.data.slots[0]!.paragraphs;
    const main =
      slot.prosePart === 'CONTEXT' && slot.paragraphSlotId
        ? (result.valid[slot.paragraphSlotId + '.main'] ??
          preserved[slot.paragraphSlotId + '.main'])
        : undefined;
    const scopeParagraphs = main ? [main.concat(paragraphs).join(' ')] : paragraphs;
    const issues = [
      ...slotTextIssues(slot, paragraphs),
      ...(main ? proseUnitRepetitionIssues(main.join(' '), paragraphs.join(' '), plan) : []),
      ...(Boolean(plan.briefSnapshot.contentPackage?.narrativeOutput) &&
      paragraphs.some(
        (p) => p.trim().startsWith('{') || p.trim().startsWith('[') || /^\s*"[\s\S]*"\s*$/.test(p),
      )
        ? ['Return the plain paragraph itself, without a JSON or quoted-string wrapper.']
        : []),
      ...narrativeTruthIssues(scopeParagraphs, plan, slot),
      ...sourceScopeIssues(scopeParagraphs, plan),
      ...(paragraphs.some((p) => /\[code-owned quantity\]/i.test(p))
        ? ['Internal quantitative context marker leaked into reader prose.']
        : []),
      ...packageProseIssues(
        scopeParagraphs.map((text) => ({ type: 'paragraph', text })),
        plan,
      ),
    ];
    if (issues.length)
      result.failed[slot.id] = { boundary: 'NARRATIVE', reasons: [...new Set(issues)] };
    else result.valid[slot.id] = paragraphs;
  }
  return result;
}
