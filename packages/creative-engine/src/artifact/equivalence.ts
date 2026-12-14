/** Useful-value equivalence, independent of presentation, recipe and source row identity. */
import { artifactHash, type VisualArtifact } from './model';

const normalize = (value: unknown): unknown => {
  if (typeof value === 'string')
    return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, normalize(item)]),
    );
  return value;
};

/** Cadence labels/rounded representations do not make a savings calculation new value. */
export function artifactUsefulValueIdentity(artifact: VisualArtifact): string {
  const { facts, ...payload } = artifact.payload;
  const actionPayload = payload as typeof payload & {
    schedule?: { entries: { trigger: string; action: string }[] };
    process?: { steps: { label: string; detail: string }[] };
    checklist?: { items: { label: string; detail: string }[] };
  };
  const actions =
    actionPayload.schedule?.entries.map((item) => [item.trigger, item.action]) ??
    actionPayload.process?.steps.map((item) => [item.label, item.detail]) ??
    actionPayload.checklist?.items.map((item) => [item.label, item.detail]);
  const value = actions
    ? {
        usefulJob: 'source-actions',
        actions: actions
          .map(normalize)
          .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      }
    : artifact.kind === 'CALCULATION' && facts
      ? {
          operation: 'savings-contribution',
          goalCents: Math.round(facts.goalDollars * 100),
          months: facts.months,
          currency: facts.currency,
        }
      : { payload };
  return `useful-value@1:${artifactHash(normalize(value))}`;
}

function usefulJob(artifact: VisualArtifact): string | null {
  if (artifact.kind === 'CALCULATION') return 'contribution-planning';
  const worksheet = (
    artifact.payload as { worksheet?: { fields: { label: string; hint: string }[] } }
  ).worksheet;
  const labels = worksheet?.fields.map((field) => field.label.toLowerCase()).join(' ') ?? '';
  return /cost|goal|amount/.test(labels) &&
    /month|period|deadline/.test(labels) &&
    /transfer|contribution|save|set.aside/.test(labels)
    ? 'contribution-planning'
    : null;
}

export function equivalentLiveArtifact(
  candidate: VisualArtifact,
  candidateArticleId: string,
  existing: VisualArtifact,
  existingArticleId: string | null,
): boolean {
  // Within one article, changing the example amount does not mint another operation.
  // Across articles, a global family/concept identifier must never occupy all future value.
  if (candidateArticleId === existingArticleId) {
    const job = usefulJob(candidate);
    if (job && job === usefulJob(existing)) return true;
    // A shared source can support distinct questions (comparison vs decision).
    // Neither a family-level key nor source overlap alone proves value exhaustion.
  }
  return artifactUsefulValueIdentity(candidate) === artifactUsefulValueIdentity(existing);
}
